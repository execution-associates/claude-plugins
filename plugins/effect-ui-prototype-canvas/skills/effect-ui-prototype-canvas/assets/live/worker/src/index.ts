import { DurableObject } from "cloudflare:workers"
import { applyOp } from "../../src/prototype/notes/apply.ts"
import { type ClientMessage, type Note, PEER_COLORS, type Peer, type ServerMessage } from "../../src/prototype/notes/protocol.ts"

// One Durable Object per board. It keeps the notes in its SQLite storage,
// applies every change in the order it arrives (so the later edit of a note
// wins and replies never collide), and relays presence: who is here, where
// their cursor is, which sticky they are typing in. Sockets use the
// hibernation API, so an idle board costs nothing.

interface Attachment extends Peer {
  readonly verified: boolean
}

export class Board extends DurableObject {
  private readonly sql: SqlStorage

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never)
    this.sql = ctx.storage.sql
    this.sql.exec("CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, json TEXT NOT NULL, updated INTEGER NOT NULL)")
    this.sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)")
    this.sql.exec("CREATE TABLE IF NOT EXISTS info (k TEXT PRIMARY KEY, v TEXT NOT NULL)")
  }

  override async fetch(request: Request): Promise<Response> {
    const verifiedName = request.headers.get("X-Notes-Verified-Name")
    const pair = new WebSocketPair()
    const [client, server] = [pair[0], pair[1]]
    const others = this.peers()
    const used = new Set(others.map((p) => p.color))
    const me: Attachment = {
      id: crypto.randomUUID().slice(0, 8),
      name: verifiedName ?? "",
      verified: verifiedName !== null,
      color: PEER_COLORS.find((c) => !used.has(c)) ?? PEER_COLORS[others.length % PEER_COLORS.length]!
    }
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment(me)
    this.send(server, {
      t: "welcome",
      you: { id: me.id, name: me.name, verified: me.verified },
      peers: others,
      notes: this.all(),
      build: this.info("build")
    })
    this.broadcast({ t: "peer", peer: this.peerOf(me) }, server)
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    let message: ClientMessage
    try {
      message = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data)) as ClientMessage
    } catch {
      return
    }
    const me = ws.deserializeAttachment() as Attachment
    switch (message.t) {
      case "hello": {
        // A verified identity (Cloudflare Access) keeps its name; the agent flag
        // only changes the badge, never what the connection may do.
        const next: Attachment = { ...me, name: me.verified ? me.name : String(message.name ?? "").slice(0, 60), agent: message.agent === true }
        ws.serializeAttachment(next)
        this.broadcast({ t: "peer", peer: this.peerOf(next) })
        return
      }
      case "build": {
        // The newest build of the prototype; pages that are older offer a reload.
        const build = String(message.build ?? "").slice(0, 80)
        if (!build) return
        this.sql.exec("INSERT INTO info (k, v) VALUES ('build', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", build)
        this.broadcast({ t: "build", build })
        return
      }
      case "presence": {
        const next: Attachment = { ...me, x: message.x, y: message.y, editing: message.editing }
        ws.serializeAttachment(next)
        this.broadcast({ t: "peer", peer: this.peerOf(next) }, ws)
        return
      }
      case "op": {
        const op = message.op
        // A verified identity (Cloudflare Access) is the author, whatever the client says.
        if (me.verified) {
          if (op.k === "upsert" && op.note.at > Date.now() - 5000) (op.note as { author: string }).author = me.name
          if (op.k === "reply") (op.entry as { author: string }).author = me.name
          if (op.k === "status") (op.status as { by: string }).by = me.name
        }
        const result = applyOp((id) => this.get(id), op, { now: Date.now(), nextPin: () => this.nextPin() })
        if (result === undefined) return
        if (result === null) {
          const id = op.k === "upsert" ? op.note.id : op.id
          this.sql.exec("DELETE FROM notes WHERE id = ?", id)
          this.broadcast({ t: "gone", id })
        } else {
          this.sql.exec(
            "INSERT INTO notes (id, json, updated) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated = excluded.updated",
            result.id,
            JSON.stringify(result),
            result.updatedAt
          )
          this.broadcast({ t: "note", note: result })
        }
        return
      }
    }
  }

  override async webSocketClose(ws: WebSocket) {
    this.leave(ws)
  }

  override async webSocketError(ws: WebSocket) {
    this.leave(ws)
  }

  private leave(ws: WebSocket) {
    const me = ws.deserializeAttachment() as Attachment | null
    if (me) this.broadcast({ t: "left", id: me.id }, ws)
    try {
      ws.close(1000)
    } catch {
      // Already closed.
    }
  }

  private get(id: string): Note | undefined {
    const row = this.sql.exec<{ json: string }>("SELECT json FROM notes WHERE id = ?", id).toArray()[0]
    return row ? (JSON.parse(row.json) as Note) : undefined
  }

  private all(): Array<Note> {
    return this.sql.exec<{ json: string }>("SELECT json FROM notes ORDER BY updated").toArray().map((r) => JSON.parse(r.json) as Note)
  }

  private info(k: string): string | undefined {
    return this.sql.exec<{ v: string }>("SELECT v FROM info WHERE k = ?", k).toArray()[0]?.v
  }

  private nextPin(): number {
    const row = this.sql.exec<{ v: number }>("SELECT v FROM meta WHERE k = 'pin'").toArray()[0]
    const next = (row?.v ?? 0) + 1
    this.sql.exec("INSERT INTO meta (k, v) VALUES ('pin', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", next)
    return next
  }

  private peerOf(a: Attachment): Peer {
    return { id: a.id, name: a.name, color: a.color, x: a.x, y: a.y, editing: a.editing, agent: a.agent }
  }

  private peers(): Array<Peer> {
    return this.ctx.getWebSockets().map((ws) => ws.deserializeAttachment() as Attachment | null).filter((a): a is Attachment => a !== null).map((a) => this.peerOf(a))
  }

  private send(ws: WebSocket, message: ServerMessage) {
    try {
      ws.send(JSON.stringify(message))
    } catch {
      // The socket closed under us; webSocketClose cleans up.
    }
  }

  private broadcast(message: ServerMessage, except?: WebSocket) {
    const text = JSON.stringify(message)
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue
      try {
        ws.send(text)
      } catch {
        // Closing; skip.
      }
    }
  }
}

const BOARD_PATH = /^\/api\/board\/([A-Za-z0-9._-]{1,80})$/

export default {
  async fetch(request, _env, ctx) {
    const url = new URL(request.url)
    const match = BOARD_PATH.exec(url.pathname)
    if (!match) return new Response("Not found", { status: 404 })
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket", { status: 426 })
    }
    // Behind Cloudflare Access, the signed-in email names the author. Without
    // Access, nothing is verified and people pick a display name.
    const headers = new Headers(request.headers)
    headers.delete("X-Notes-Verified-Name")
    const email = request.headers.get("Cf-Access-Authenticated-User-Email")
    if (email) headers.set("X-Notes-Verified-Name", email)
    const boards = (ctx as unknown as { exports: { Board: DurableObjectNamespace<Board> } }).exports.Board
    return boards.getByName(match[1]!).fetch(new Request(request, { headers }))
  }
} satisfies ExportedHandler
