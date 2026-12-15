import { applyOp } from "./apply.ts"
import type { ClientMessage, Note, NotesDoc, Op, Peer, ServerMessage } from "./protocol.ts"

// Keeps the board's notes. Changes apply here first, so the canvas never
// waits, then go to the board's Durable Object when this is the board build
// (`build:notes` sets VITE_BOARD_LIVE) served by its Worker. Every other
// build (a file, a claude.ai artifact, a gist) is local to this browser and
// never opens a socket.

export type Status = "local" | "connecting" | "live" | "reconnecting"

const storage = {
  get: <A>(key: string, fallback: A): A => {
    try {
      const raw = localStorage.getItem(key)
      return raw === null ? fallback : (JSON.parse(raw) as A)
    } catch {
      return fallback
    }
  },
  set: (key: string, value: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Storage may be missing or full in a sandboxed frame; the board still works for this visit.
    }
  }
}

// Whether notes outlive this page: some hosts block storage in sandboxed frames.
const canPersist = (() => {
  try {
    localStorage.setItem("proto-notes:probe", "1")
    localStorage.removeItem("proto-notes:probe")
    return true
  } catch {
    return false
  }
})()

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export class NotesStore {
  readonly notes = new Map<string, Note>()
  readonly peers = new Map<string, Peer>()
  me: { id: string; name: string; verified: boolean }
  status: Status
  readonly persistent = canPersist
  // The newest build the board has heard of (an agent announces it after a change).
  build: string | undefined

  private readonly listeners = new Set<() => void>()
  private queue: Array<Op>
  private socket: WebSocket | undefined
  private everLive = false
  private retry = 0
  private undoStack: Array<{ readonly id: string; readonly before: Note | undefined }> = []
  private readonly keys: { readonly notes: string; readonly queue: string; readonly name: string }

  readonly board: string

  constructor(board: string) {
    this.board = board
    this.keys = { notes: `proto-notes:${board}:notes`, queue: `proto-notes:${board}:queue`, name: "proto-notes:name" }
    for (const note of storage.get<Array<Note>>(this.keys.notes, [])) this.notes.set(note.id, note)
    this.queue = storage.get<Array<Op>>(this.keys.queue, [])
    this.me = { id: uid(), name: storage.get(this.keys.name, ""), verified: false }
    this.status = this.canGoLive() ? "connecting" : "local"
    if (this.canGoLive()) this.connect()
  }

  // Subscribers are told something changed; they read what they need.
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  newId = uid

  setName(name: string) {
    this.me = { ...this.me, name }
    storage.set(this.keys.name, name)
    this.sendRaw({ t: "hello", name })
    this.emit()
  }

  // Apply a change here and send it on. `undoable` records what to put back.
  apply(op: Op, undoable = true) {
    if (undoable && (op.k === "upsert" || op.k === "delete")) {
      const id = op.k === "upsert" ? op.note.id : op.id
      this.undoStack.push({ id, before: this.notes.get(id) })
      if (this.undoStack.length > 100) this.undoStack.shift()
    }
    this.applyLocal(op)
    if (this.socket?.readyState === WebSocket.OPEN) this.sendRaw({ t: "op", op })
    else if (this.canGoLive()) {
      this.queue.push(op)
      storage.set(this.keys.queue, this.queue)
    }
    this.emit()
  }

  undo() {
    const last = this.undoStack.pop()
    if (last === undefined) return
    this.apply(last.before === undefined ? { k: "delete", id: last.id } : { k: "upsert", note: last.before }, false)
  }

  presence(p: { x?: number | undefined; y?: number | undefined; editing?: string | undefined }) {
    this.sendRaw({ t: "presence", ...p })
  }

  exportDoc(): NotesDoc {
    return { version: 1, notes: [...this.notes.values()] }
  }

  importDoc(doc: NotesDoc) {
    for (const note of doc.notes) this.apply({ k: "upsert", note }, false)
  }

  // Agents on the board now (Claude sessions listening through a channel).
  agents() {
    return [...this.peers.values()].filter((p) => p.agent === true)
  }

  private canGoLive() {
    return import.meta.env.VITE_BOARD_LIVE === "1" && typeof location !== "undefined" &&
      (location.protocol === "http:" || location.protocol === "https:")
  }

  private nextPin = () =>
    1 + Math.max(0, ...[...this.notes.values()].map((n) => (n.kind === "comment" ? n.n : 0)))

  private applyLocal(op: Op) {
    const result = applyOp((id) => this.notes.get(id), op, { now: Date.now(), nextPin: this.nextPin })
    if (result === undefined) return
    if (result === null) this.notes.delete(op.k === "upsert" ? op.note.id : op.id)
    else this.notes.set(result.id, result)
    this.persist()
  }

  private persist() {
    storage.set(this.keys.notes, [...this.notes.values()])
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }

  private sendRaw(message: ClientMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message))
  }

  private setStatus(status: Status) {
    if (this.status !== status) {
      this.status = status
      this.emit()
    }
  }

  private connect() {
    const scheme = location.protocol === "https:" ? "wss" : "ws"
    let socket: WebSocket
    try {
      socket = new WebSocket(`${scheme}://${location.host}/api/board/${encodeURIComponent(this.board)}`)
    } catch {
      this.setStatus("local")
      return
    }
    this.socket = socket
    socket.addEventListener("open", () => {
      this.retry = 0
      socket.send(JSON.stringify({ t: "hello", name: this.me.name } satisfies ClientMessage))
    })
    socket.addEventListener("message", (event) => {
      let message: ServerMessage
      try {
        message = JSON.parse(String(event.data)) as ServerMessage
      } catch {
        return
      }
      this.receive(message)
    })
    socket.addEventListener("close", () => {
      this.socket = undefined
      this.peers.clear()
      this.setStatus(this.everLive ? "reconnecting" : "local")
      // Keep trying: the Worker may be starting, or the laptop just woke up.
      const delay = Math.min(30_000, 1000 * 2 ** this.retry++)
      setTimeout(() => this.connect(), delay)
    })
  }

  private receive(message: ServerMessage) {
    switch (message.t) {
      case "welcome": {
        this.everLive = true
        // The server's notes replace ours; what we changed offline goes again.
        this.notes.clear()
        for (const note of message.notes) this.notes.set(note.id, note)
        this.peers.clear()
        for (const peer of message.peers) if (peer.id !== message.you.id) this.peers.set(peer.id, peer)
        this.me = { id: message.you.id, name: message.you.verified ? message.you.name : this.me.name, verified: message.you.verified }
        const pending = this.queue
        this.queue = []
        storage.set(this.keys.queue, [])
        for (const op of pending) {
          this.applyLocal(op)
          this.sendRaw({ t: "op", op })
        }
        this.persist()
        this.build = message.build
        this.status = "live"
        break
      }
      case "build":
        this.build = message.build
        break
      case "note":
        this.notes.set(message.note.id, message.note)
        this.persist()
        break
      case "gone":
        this.notes.delete(message.id)
        this.persist()
        break
      case "peer":
        if (message.peer.id !== this.me.id) this.peers.set(message.peer.id, message.peer)
        break
      case "left":
        this.peers.delete(message.id)
        break
    }
    this.emit()
  }
}
