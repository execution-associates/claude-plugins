import { allScreens, canvasRows } from "../screens.ts"
import { askFrame, disarmFrame } from "./probe.ts"
import type { Anchor, Arrow, Comment, Note, NotesDoc, Sticky, Stroke, Target } from "./protocol.ts"
import { notesEvents, type Page } from "./lasso.ts"
import { NotesStore, type Status } from "./store.ts"

// The notes layer of the prototype canvas, written as plain DOM. It runs
// pointer-heavy tools (a pen samples every move), so it owns its nodes and
// the shell only tells it which tool is picked and how far it is zoomed.
//
// Three places draw notes:
// - the canvas layer, inside the zoomed content, so notes pan and zoom with
//   the screens;
// - the chrome: the thread popover, the notes panel and the name prompt,
//   fixed on top (a fixed element inside a transformed parent would scroll);
// - the opened screen, which shows that screen's comment pins.

export type Tool = "move" | "sticky" | "comment" | "pen" | "arrow"
export const TOOLS: ReadonlyArray<{ readonly id: Tool; readonly label: string; readonly key: string; readonly icon: string }> = [
  { id: "move", label: "Move", key: "v", icon: "↖" },
  { id: "sticky", label: "Sticky", key: "n", icon: "▤" },
  { id: "comment", label: "Comment", key: "c", icon: "◉" },
  { id: "pen", label: "Pen", key: "p", icon: "✎" },
  { id: "arrow", label: "Arrow", key: "a", icon: "↗" }
]

export interface ShellState {
  readonly annotate: boolean
  readonly tool: Tool
  readonly color: number
  readonly zoom: number
  readonly hidden: boolean
  readonly panel: boolean
}

// Set at build time; a page older than the board's newest build offers a reload.
const BUILD_ID = (import.meta.env.VITE_BUILD_ID as string | undefined) || undefined

const STATUS_LABEL = { looking: "looking", working: "working", done: "done", blocked: "needs you" } as const

export interface BoardReport {
  readonly annotate?: boolean | undefined
  readonly tool?: Tool | undefined
  readonly panel?: boolean | undefined
  readonly focusArmed?: boolean | undefined
  readonly count?: number | undefined
  readonly status?: Status | undefined
  readonly here?: number | undefined
  readonly agent?: string | undefined
}

const BOARD_ID = (import.meta.env.VITE_BOARD_ID as string | undefined) || "prototype"

const STICKY_COLORS = ["#ffe58a", "#ffc2d1", "#b8f0c8", "#bfe0ff"]
const INK_COLORS = ["#e5484d", "#3e63dd", "#30a46c", "#18181b"]
export const SWATCHES = INK_COLORS.map((ink, i) => ({ ink, paper: STICKY_COLORS[i]! }))

const SVG = "http://www.w3.org/2000/svg"

// The Clipboard API exists only on secure pages (https, localhost); a plain
// http address, such as a dev server on the LAN, gets the older copy command.
const copyText = async (text: string) => {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Refused (no user gesture, or a sandbox); try the fallback.
  }
  const area = document.createElement("textarea")
  area.value = text
  area.setAttribute("readonly", "")
  area.style.cssText = "position:fixed;top:0;left:0;opacity:0"
  document.body.append(area)
  area.select()
  let ok = false
  try {
    ok = document.execCommand("copy")
  } catch {
    ok = false
  }
  area.remove()
  return ok
}

// Keeps a drag going when the pointer leaves the element. Throws for a
// pointer the browser no longer tracks; the drag still works without it.
const capturePointer = (node: Element, pointerId: number) => {
  try {
    node.setPointerCapture(pointerId)
  } catch {
    // Not capturable; fine.
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; text?: string; attrs?: Record<string, string> } = {},
  ...children: Array<Node | null | undefined | false>
) => {
  const node = document.createElement(tag)
  if (props.class) node.className = props.class
  if (props.text !== undefined) node.textContent = props.text
  for (const [k, v] of Object.entries(props.attrs ?? {})) node.setAttribute(k, v)
  for (const child of children) if (child) node.append(child)
  return node
}

const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const node = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  return node
}

const ago = (at: number) => {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000))
  if (s < 45) return "just now"
  if (s < 3600) return `${Math.round(s / 60)}m`
  if (s < 86400) return `${Math.round(s / 3600)}h`
  return new Date(at).toLocaleDateString()
}

// A smooth path through sampled points: quadratic curves through midpoints.
const pathFor = (points: ReadonlyArray<readonly [number, number]>, ox: number, oy: number) => {
  if (points.length === 0) return ""
  const p = points.map(([x, y]) => [x + ox, y + oy] as const)
  if (p.length < 3) return `M${p[0]![0]},${p[0]![1]} ` + p.map(([x, y]) => `L${x},${y}`).join(" ")
  let d = `M${p[0]![0]},${p[0]![1]}`
  for (let i = 1; i < p.length - 1; i++) {
    const [x, y] = p[i]!
    const [nx, ny] = p[i + 1]!
    d += ` Q${x},${y} ${(x + nx) / 2},${(y + ny) / 2}`
  }
  const last = p[p.length - 1]!
  return d + ` L${last[0]},${last[1]}`
}

const arrowHead = (x1: number, y1: number, x2: number, y2: number, size = 26) => {
  const a = Math.atan2(y2 - y1, x2 - x1)
  const l = [x2 - size * Math.cos(a - 0.45), y2 - size * Math.sin(a - 0.45)]
  const r = [x2 - size * Math.cos(a + 0.45), y2 - size * Math.sin(a + 0.45)]
  return `M${l[0]},${l[1]} L${x2},${y2} L${r[0]},${r[1]}`
}

interface Rect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

class Board {
  readonly store = new NotesStore(BOARD_ID)
  shell: ShellState = { annotate: false, tool: "move", color: 0, zoom: 0.3, hidden: false, panel: false }

  private readonly reporters = new Set<(report: BoardReport) => void>()
  private layer: HTMLElement | undefined
  private ink: SVGSVGElement | undefined
  private items: HTMLElement | undefined
  private peersEl: HTMLElement | undefined
  private capture: HTMLElement | undefined
  private chrome: HTMLElement | undefined
  private focus: { root: HTMLElement; screenId: string; scale: number; frame: () => HTMLIFrameElement | null } | undefined
  private selected: string | undefined
  // The popover: a stored comment, or a draft one not yet sent.
  private open: { id: string; pinEl: () => Element | null } | undefined
  private draft: Comment | undefined
  private filter: "open" | "resolved" | "all" = "open"
  private nodes = new Map<string, HTMLElement | SVGElement>()
  private lastPresence = 0
  private namePrompt: Promise<string> | undefined

  private readonly page = (window as Window & { lasso?: Page }).lasso
  private notice = ""
  private sending = false
  private sentAt: number[] = []

  constructor() {
    this.page?.on("message", (message) => {
      if (message?.type !== "handled") return
      if (Array.isArray(message.ids)) {
        for (const id of message.ids) {
          const note = this.store.notes.get(id)
          if (note?.kind !== "comment" || note.resolved) continue
          this.store.apply({ k: "upsert", note: { ...note, resolved: true } })
          if (this.open?.id === id) this.closeThread()
        }
      }
      this.notice = (typeof message.text === "string" && message.text.trim().slice(0, 200)) || "Claude handled your feedback."
      this.renderChrome()
    })
    this.store.subscribe(() => {
      this.render()
      this.report(this.summary())
    })
  }

  // --- shell wiring ---------------------------------------------------------

  onReport(fn: (report: BoardReport) => void) {
    this.reporters.add(fn)
    fn(this.summary())
    return () => this.reporters.delete(fn)
  }

  private report(report: BoardReport) {
    for (const fn of this.reporters) fn(report)
  }

  setShell(next: ShellState) {
    const prev = this.shell
    this.shell = next
    if (prev.tool !== next.tool || prev.annotate !== next.annotate) this.selected = undefined
    if (!next.annotate && this.draft) this.closeThread()
    this.render()
  }

  private summary(): BoardReport {
    return {
      count: this.openCount(),
      status: this.store.status,
      here: this.store.peers.size + 1,
      agent: this.store.agents()[0]?.name ?? ""
    }
  }

  private askAgent = false

  private openCount() {
    let n = 0
    for (const note of this.store.notes.values()) if (!(note.kind === "comment" && note.resolved)) n++
    return n
  }

  // --- geometry -------------------------------------------------------------

  private screenRects(): Map<string, Rect> {
    const rects = new Map<string, Rect>()
    if (!this.layer) return rects
    const base = this.layer.getBoundingClientRect()
    const z = this.shell.zoom
    for (const body of this.layer.parentElement!.querySelectorAll<HTMLElement>(".artboard-body[data-screen]")) {
      const device = body.querySelector(".proto-device") ?? body
      const r = device.getBoundingClientRect()
      rects.set(body.dataset.screen!, { x: (r.left - base.left) / z, y: (r.top - base.top) / z, w: r.width / z, h: r.height / z })
    }
    return rects
  }

  private toCanvas(e: { clientX: number; clientY: number }) {
    const base = this.layer!.getBoundingClientRect()
    return { x: (e.clientX - base.left) / this.shell.zoom, y: (e.clientY - base.top) / this.shell.zoom }
  }

  private resolve(anchor: Anchor, rects = this.screenRects()) {
    if (anchor.kind === "canvas") return { x: anchor.x, y: anchor.y }
    const r = rects.get(anchor.screenId)
    return r ? { x: r.x + anchor.x, y: r.y + anchor.y } : undefined
  }

  private screenAt(x: number, y: number, rects = this.screenRects()) {
    for (const [screenId, r] of rects) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { screenId, r }
    return undefined
  }

  private anchorAt(x: number, y: number, target?: Target): Anchor {
    const hit = this.screenAt(x, y)
    return hit
      ? { kind: "screen", screenId: hit.screenId, x: Math.round(x - hit.r.x), y: Math.round(y - hit.r.y), target }
      : { kind: "canvas", x: Math.round(x), y: Math.round(y) }
  }

  // --- canvas layer ---------------------------------------------------------

  attachCanvas(layer: HTMLElement) {
    this.layer = layer
    layer.replaceChildren()
    this.ink = svg("svg", { class: "notes-ink" }) as SVGSVGElement
    this.capture = el("div", { class: "notes-capture" })
    this.items = el("div", { class: "notes-items" })
    this.peersEl = el("div", { class: "notes-peers" })
    layer.append(this.ink, this.capture, this.items, this.peersEl)

    const scroller = layer.closest(".canvas")
    const onCapture = (e: PointerEvent) => this.startTool(e)
    const onMove = (e: PointerEvent) => this.sendPresence(e)
    const onLeave = () => this.store.presence({})
    const onKey = (e: KeyboardEvent) => this.onKey(e)
    const onScroll = () => this.placePopover()
    this.capture.addEventListener("pointerdown", onCapture)
    scroller?.addEventListener("pointermove", onMove as EventListener)
    scroller?.addEventListener("pointerleave", onLeave)
    scroller?.addEventListener("scroll", onScroll, { passive: true })
    document.addEventListener("keydown", onKey)
    window.addEventListener("resize", onScroll)
    this.nodes.clear()
    this.render()
    return () => {
      scroller?.removeEventListener("pointermove", onMove as EventListener)
      scroller?.removeEventListener("pointerleave", onLeave)
      scroller?.removeEventListener("scroll", onScroll)
      document.removeEventListener("keydown", onKey)
      window.removeEventListener("resize", onScroll)
      this.layer = undefined
      this.nodes.clear()
    }
  }

  private sendPresence(e: PointerEvent) {
    if (this.store.status !== "live" || !this.layer) return
    const now = performance.now()
    if (now - this.lastPresence < 50) return
    this.lastPresence = now
    const { x, y } = this.toCanvas(e)
    this.store.presence({ x: Math.round(x), y: Math.round(y), editing: this.editingId() })
  }

  private editingId() {
    const active = document.activeElement as HTMLElement | null
    return active?.closest<HTMLElement>("[data-note]")?.dataset.note
  }

  private onKey(e: KeyboardEvent) {
    const typing = e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]")
    if (e.key === "Escape") {
      if (this.open) return this.closeThread()
      if (this.shell.annotate && this.shell.tool !== "move") return this.report({ tool: "move" })
      if (this.selected) {
        this.selected = undefined
        return this.render()
      }
      return
    }
    if (typing) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault()
      return this.store.undo()
    }
    if (!this.shell.annotate || e.metaKey || e.ctrlKey || e.altKey) return
    if ((e.key === "Delete" || e.key === "Backspace") && this.selected) {
      e.preventDefault()
      this.store.apply({ k: "delete", id: this.selected })
      this.selected = undefined
      return
    }
    const tool = TOOLS.find((t) => t.key === e.key.toLowerCase())
    if (tool) this.report({ tool: tool.id })
  }

  private async startTool(e: PointerEvent) {
    if (!this.layer || e.button !== 0) return
    const tool = this.shell.tool
    const start = this.toCanvas(e)
    const swatch = SWATCHES[this.shell.color] ?? SWATCHES[0]!
    if (tool === "pen" || tool === "arrow") {
      e.preventDefault()
      capturePointer(this.capture!, e.pointerId)
      const live = svg("path", { class: "ink-live", stroke: swatch.ink, "stroke-width": tool === "pen" ? 6 : 6, fill: "none" })
      this.ink!.append(live)
      const points: Array<[number, number]> = [[start.x, start.y]]
      const move = (ev: PointerEvent) => {
        const p = this.toCanvas(ev)
        if (tool === "pen") {
          const last = points[points.length - 1]!
          if (Math.hypot(p.x - last[0], p.y - last[1]) < 3) return
          points.push([p.x, p.y])
          live.setAttribute("d", pathFor(points, 0, 0))
        } else {
          points[1] = [p.x, p.y]
          live.setAttribute("d", `M${start.x},${start.y} L${p.x},${p.y} ` + arrowHead(start.x, start.y, p.x, p.y))
        }
      }
      const up = async () => {
        this.capture!.removeEventListener("pointermove", move)
        this.capture!.removeEventListener("pointerup", up)
        this.capture!.removeEventListener("pointercancel", up)
        live.remove()
        const name = await this.ensureName()
        const base = { id: this.store.newId(), author: name, at: Date.now(), updatedAt: Date.now() }
        if (tool === "pen") {
          if (points.length < 2) return
          const anchor = this.anchorAt(start.x, start.y)
          const origin = this.resolve(anchor)!
          const rel = points.map(([x, y]) => [Math.round((x - origin.x) * 10) / 10, Math.round((y - origin.y) * 10) / 10] as const)
          this.store.apply({ k: "upsert", note: { ...base, kind: "stroke", anchor, points: rel, color: swatch.ink, width: 6 } satisfies Stroke })
        } else {
          const end = points[1]
          if (!end || Math.hypot(end[0] - start.x, end[1] - start.y) < 20) return
          this.store.apply({
            k: "upsert",
            note: { ...base, kind: "arrow", from: this.anchorAt(start.x, start.y), to: this.anchorAt(end[0], end[1]), color: swatch.ink } satisfies Arrow
          })
        }
      }
      this.capture!.addEventListener("pointermove", move)
      this.capture!.addEventListener("pointerup", up)
      this.capture!.addEventListener("pointercancel", up)
      return
    }
    if (tool === "sticky") {
      const name = await this.ensureName()
      const note: Sticky = {
        id: this.store.newId(),
        kind: "sticky",
        anchor: this.anchorAt(start.x, start.y),
        w: 360,
        h: 220,
        color: swatch.paper,
        text: "",
        author: name,
        at: Date.now(),
        updatedAt: Date.now()
      }
      this.store.apply({ k: "upsert", note })
      this.report({ tool: "move" })
      requestAnimationFrame(() => (this.nodes.get(note.id)?.querySelector("textarea") as HTMLTextAreaElement | null)?.focus())
      return
    }
    if (tool === "comment") {
      const hit = this.screenAt(start.x, start.y)
      let target: Target | undefined
      if (hit) {
        const frame = this.layer.parentElement!.querySelector<HTMLIFrameElement>(`.artboard-body[data-screen="${hit.screenId}"] iframe`)
        const answer = await askFrame(
          frame?.contentWindow,
          { _tag: "NotesProbe", req: this.store.newId(), x: start.x - hit.r.x, y: start.y - hit.r.y },
          "NotesProbed",
          400
        )
        target = answer?.target
      }
      const name = await this.ensureName()
      this.startDraft(this.anchorAt(start.x, start.y, target), name)
      this.report({ tool: "move" })
    }
  }

  private startDraft(anchor: Anchor, author: string, pinEl?: (id: string) => Element | null) {
    this.draft = {
      id: this.store.newId(),
      kind: "comment",
      anchor,
      n: 0,
      resolved: false,
      thread: [],
      author,
      at: Date.now(),
      updatedAt: Date.now()
    }
    const id = this.draft.id
    this.open = { id, pinEl: () => (pinEl ? pinEl(id) : this.nodes.get(id) ?? null) }
    this.render()
  }

  // Keyed render: nodes are reused, so a sticky being typed in keeps focus.
  render() {
    this.renderCanvas()
    this.renderFocus()
    this.renderChrome()
  }

  private renderCanvas() {
    if (!this.layer || !this.ink || !this.items || !this.capture || !this.peersEl) return
    const { annotate, hidden, tool, zoom } = this.shell
    this.layer.dataset.tool = annotate ? tool : "off"
    this.layer.classList.toggle("is-hidden", hidden)
    this.layer.style.setProperty("--z", String(zoom))
    this.layer.style.setProperty("--inv", String(1 / zoom))
    const rects = this.screenRects()
    const seen = new Set<string>()
    const notes = [...this.store.notes.values()]
    if (this.draft) notes.push(this.draft)

    for (const note of notes) {
      seen.add(note.id)
      switch (note.kind) {
        case "stroke": {
          const at = this.resolve(note.anchor, rects)
          let g = this.nodes.get(note.id) as SVGGElement | undefined
          if (!g) {
            g = svg("g", { "data-note": note.id }) as SVGGElement
            g.append(svg("path", { class: "ink-hit" }), svg("path", { class: "ink-line", fill: "none" }))
            g.addEventListener("pointerdown", (e) => this.select(e, note.id))
            this.ink.append(g)
            this.nodes.set(note.id, g)
          }
          const d = at ? pathFor(note.points, at.x, at.y) : ""
          g.children[0]!.setAttribute("d", d)
          g.children[1]!.setAttribute("d", d)
          g.children[1]!.setAttribute("stroke", note.color)
          g.children[1]!.setAttribute("stroke-width", String(note.width))
          g.classList.toggle("is-selected", this.selected === note.id)
          break
        }
        case "arrow": {
          const a = this.resolve(note.from, rects)
          const b = this.resolve(note.to, rects)
          let g = this.nodes.get(note.id) as SVGGElement | undefined
          if (!g) {
            g = svg("g", { "data-note": note.id }) as SVGGElement
            g.append(svg("path", { class: "ink-hit" }), svg("path", { class: "ink-line", fill: "none", "stroke-width": 6 }))
            g.addEventListener("pointerdown", (e) => this.select(e, note.id))
            this.ink.append(g)
            this.nodes.set(note.id, g)
          }
          const d = a && b ? `M${a.x},${a.y} L${b.x},${b.y} ` + arrowHead(a.x, a.y, b.x, b.y) : ""
          g.children[0]!.setAttribute("d", d)
          g.children[1]!.setAttribute("d", d)
          g.children[1]!.setAttribute("stroke", note.color)
          g.classList.toggle("is-selected", this.selected === note.id)
          break
        }
        case "sticky":
          this.renderSticky(note, rects)
          break
        case "comment":
          this.renderPin(note, rects)
          break
      }
    }
    for (const [id, node] of this.nodes) {
      if (!seen.has(id)) {
        node.remove()
        this.nodes.delete(id)
      }
    }

    // Other people's cursors.
    this.peersEl.replaceChildren(
      ...[...this.store.peers.values()].filter((p) => p.x !== undefined && p.y !== undefined).map((p) => {
        const cursor = el("div", { class: "peer", attrs: { style: `left:${p.x}px;top:${p.y}px;--c:${p.color}` } },
          el("span", { class: "peer-arrow" }),
          el("span", { class: "peer-name", text: p.name || "Guest" }))
        return cursor
      })
    )
  }

  private select(e: Event, id: string) {
    if (!this.shell.annotate || this.shell.tool !== "move") return
    e.stopPropagation()
    this.selected = id
    this.render()
  }

  private renderSticky(note: Sticky, rects: Map<string, Rect>) {
    const at = this.resolve(note.anchor, rects)
    let node = this.nodes.get(note.id) as HTMLElement | undefined
    if (!node) {
      const area = el("textarea", { attrs: { "aria-label": "Sticky note", placeholder: "Write a note…" } })
      const grip = el("div", { class: "sticky-grip" }, el("span", { class: "sticky-author" }), el("span", { class: "sticky-lock" }))
      const resize = el("div", { class: "sticky-resize", attrs: { "aria-hidden": "true" } })
      node = el("div", { class: "note-sticky", attrs: { "data-note": note.id } }, grip, area, resize)
      let timer: ReturnType<typeof setTimeout> | undefined
      const save = () => {
        const current = this.store.notes.get(note.id)
        if (current?.kind === "sticky" && current.text !== area.value) {
          this.store.apply({ k: "upsert", note: { ...current, text: area.value } }, false)
        }
      }
      area.addEventListener("input", () => {
        clearTimeout(timer)
        timer = setTimeout(save, 350)
      })
      area.addEventListener("focus", () => this.store.presence({ editing: note.id }))
      area.addEventListener("blur", () => {
        clearTimeout(timer)
        save()
        this.store.presence({})
        const current = this.store.notes.get(note.id)
        // An empty note nobody typed in goes away.
        if (current?.kind === "sticky" && current.text.trim() === "" && area.value.trim() === "") {
          this.store.apply({ k: "delete", id: note.id }, false)
        }
      })
      node.addEventListener("pointerdown", (e) => {
        if (this.shell.annotate && this.shell.tool === "move") {
          this.selected = note.id
          this.renderCanvas()
        }
        if ((e.target as HTMLElement).closest(".sticky-grip")) this.drag(e, note.id, "move")
        else if ((e.target as HTMLElement).closest(".sticky-resize")) this.drag(e, note.id, "resize")
      })
      this.items!.append(node)
      this.nodes.set(note.id, node)
    }
    node.style.display = at ? "" : "none"
    if (at) {
      node.style.left = `${at.x}px`
      node.style.top = `${at.y}px`
    }
    node.style.width = `${note.w}px`
    node.style.height = `${note.h}px`
    node.style.background = note.color
    node.classList.toggle("is-selected", this.selected === note.id)
    const area = node.querySelector("textarea")!
    if (document.activeElement !== area && area.value !== note.text) area.value = note.text
    area.readOnly = !this.shell.annotate
    node.querySelector(".sticky-author")!.textContent = (note.agent ? "✦ " : "") + (note.author || "Guest")
    const editor = [...this.store.peers.values()].find((p) => p.editing === note.id)
    const lock = node.querySelector<HTMLElement>(".sticky-lock")!
    lock.textContent = editor ? `${editor.name || "Someone"} is typing` : ""
    lock.style.color = editor?.color ?? ""
  }

  private drag(e: PointerEvent, id: string, mode: "move" | "resize") {
    if (!this.shell.annotate) return
    e.preventDefault()
    e.stopPropagation()
    const node = this.nodes.get(id) as HTMLElement
    const note = this.store.notes.get(id)
    if (note?.kind !== "sticky") return
    const origin = this.toCanvas(e)
    const start = this.resolve(note.anchor)!
    const target = e.currentTarget as HTMLElement
    capturePointer(target, e.pointerId)
    let last = origin
    const move = (ev: PointerEvent) => {
      last = this.toCanvas(ev)
      const dx = last.x - origin.x
      const dy = last.y - origin.y
      if (mode === "move") {
        node.style.left = `${start.x + dx}px`
        node.style.top = `${start.y + dy}px`
      } else {
        node.style.width = `${Math.max(180, note.w + dx)}px`
        node.style.height = `${Math.max(120, note.h + dy)}px`
      }
    }
    const up = () => {
      target.removeEventListener("pointermove", move)
      target.removeEventListener("pointerup", up)
      const dx = last.x - origin.x
      const dy = last.y - origin.y
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return
      const current = this.store.notes.get(id)
      if (current?.kind !== "sticky") return
      this.store.apply({
        k: "upsert",
        note: mode === "move"
          ? { ...current, anchor: this.anchorAt(start.x + dx, start.y + dy) }
          : { ...current, w: Math.round(Math.max(180, note.w + dx)), h: Math.round(Math.max(120, note.h + dy)) }
      })
    }
    target.addEventListener("pointermove", move)
    target.addEventListener("pointerup", up)
  }

  private renderPin(note: Comment, rects: Map<string, Rect>) {
    const at = this.resolve(note.anchor, rects)
    let node = this.nodes.get(note.id) as HTMLElement | undefined
    if (!node) {
      node = el("button", { class: "note-pin", attrs: { type: "button", "data-note": note.id, "data-pin": note.id } })
      node.addEventListener("click", (e) => {
        e.stopPropagation()
        this.openThread(note.id, () => this.nodes.get(note.id) ?? null)
      })
      this.items!.append(node)
      this.nodes.set(note.id, node)
    }
    node.style.display = at ? "" : "none"
    if (at) {
      node.style.left = `${at.x}px`
      node.style.top = `${at.y}px`
    }
    node.textContent = note.n > 0 ? String(note.n) : "•"
    node.setAttribute("aria-label", `Comment ${note.n}${note.resolved ? " (resolved)" : ""}`)
    node.classList.toggle("is-resolved", note.resolved)
    node.classList.toggle("is-open", this.open?.id === note.id)
    if (note.status && !note.resolved) node.dataset.status = note.status.state
    else delete node.dataset.status
  }

  // --- the opened screen ----------------------------------------------------

  attachFocus(root: HTMLElement, screenId: string, scale: number, armed: boolean) {
    const frame = () => root.parentElement?.querySelector("iframe") ?? null
    this.focus = { root, screenId, scale, frame }
    this.setFocusArmed(armed)
    this.render()
    return () => {
      disarmFrame(frame()?.contentWindow)
      if (this.focus?.root === root) this.focus = undefined
    }
  }

  updateFocus(screenId: string, scale: number, armed: boolean) {
    if (!this.focus) return
    this.focus = { ...this.focus, screenId, scale }
    this.setFocusArmed(armed)
    this.render()
  }

  private armedReq: string | undefined
  private async setFocusArmed(armed: boolean) {
    const win = this.focus?.frame()?.contentWindow
    if (!armed) {
      if (this.armedReq) disarmFrame(win)
      this.armedReq = undefined
      return
    }
    if (this.armedReq) return
    const req = this.store.newId()
    this.armedReq = req
    const picked = await askFrame(win, { _tag: "NotesArm", req }, "NotesPicked", 5 * 60_000)
    if (this.armedReq !== req) return
    this.armedReq = undefined
    this.report({ focusArmed: false })
    if (!picked || !this.focus) return
    const name = await this.ensureName()
    const root = this.focus.root
    this.startDraft(
      { kind: "screen", screenId: this.focus.screenId, x: Math.round(picked.x), y: Math.round(picked.y), target: picked.target },
      name,
      (id) => root.querySelector(`[data-pin="${id}"]`)
    )
  }

  private renderFocus() {
    const focus = this.focus
    if (!focus) return
    const comments = [...this.store.notes.values(), ...(this.draft ? [this.draft] : [])].filter(
      (n): n is Comment => n.kind === "comment" && n.anchor.kind === "screen" && n.anchor.screenId === focus.screenId && !this.shell.hidden
    )
    focus.root.style.setProperty("--inv", String(1 / focus.scale))
    focus.root.replaceChildren(
      ...comments.map((note) => {
        const pin = el("button", {
          class: `note-pin${note.resolved ? " is-resolved" : ""}${this.open?.id === note.id ? " is-open" : ""}`,
          text: note.n > 0 ? String(note.n) : "•",
          attrs: { type: "button", "data-pin": note.id, style: `left:${note.anchor.x}px;top:${(note.anchor as { y: number }).y}px` }
        })
        pin.addEventListener("click", (e) => {
          e.stopPropagation()
          this.openThread(note.id, () => focus.root.querySelector(`[data-pin="${note.id}"]`))
        })
        return pin
      })
    )
  }

  // --- chrome: popover, panel, name prompt ----------------------------------

  attachChrome(root: HTMLElement) {
    this.chrome = root
    this.render()
    return () => {
      if (this.chrome === root) this.chrome = undefined
    }
  }

  private openThread(id: string, pinEl: () => Element | null) {
    if (this.draft && this.draft.id !== id) this.draft = undefined
    this.open = { id, pinEl }
    this.render()
  }

  private closeThread() {
    this.open = undefined
    this.draft = undefined
    this.render()
  }

  private where(anchor: Anchor) {
    if (anchor.kind === "canvas") return "Canvas"
    const screen = allScreens.find((s) => s.id === anchor.screenId)
    return screen ? `${screen.label} · ${screen.path}` : anchor.screenId
  }

  private renderChrome() {
    const root = this.chrome
    if (!root) return
    const keepFocus = root.querySelector<HTMLTextAreaElement>(".pop textarea")
    const draftText = keepFocus?.value ?? ""
    const hadFocus = keepFocus !== null && document.activeElement === keepFocus
    root.replaceChildren(
      this.renderBuildBanner() ?? "",
      this.renderPopover(draftText) ?? "",
      this.shell.panel ? this.renderPanel() : "",
      this.renderNamePrompt() ?? ""
    )
    if (hadFocus) root.querySelector<HTMLTextAreaElement>(".pop textarea")?.focus()
    this.placePopover()
  }

  private renderBuildBanner() {
    const latest = this.store.build
    if (!BUILD_ID || !latest || latest === BUILD_ID) return null
    const reload = el("button", { class: "pop-send", text: "Reload", attrs: { type: "button" } })
    reload.addEventListener("click", () => location.reload())
    return el("div", { class: "build-banner", attrs: { role: "status" } },
      el("span", { text: `A new version is live (build ${latest}).` }), reload)
  }

  private renderPopover(draftText: string) {
    if (!this.open) return null
    const note = this.draft?.id === this.open.id ? this.draft : this.store.notes.get(this.open.id)
    if (note?.kind !== "comment") return null
    const isDraft = note === this.draft
    const area = el("textarea", { attrs: { placeholder: isDraft ? "Add a comment…" : "Reply…", rows: "2", "aria-label": "Comment" } })
    area.value = draftText
    const send = el("button", { class: "pop-send", text: isDraft ? "Comment" : "Reply", attrs: { type: "button" } })
    const agent = this.store.agents()[0]
    const submit = async () => {
      let text = area.value.trim()
      if (!text) return
      if (agent && this.askAgent && !new RegExp(`@${agent.name}\\b`, "i").test(text)) text = `@${agent.name} ${text}`
      const author = await this.ensureName()
      // Clear first: applying re-renders the popover, which keeps whatever is typed.
      area.value = ""
      if (isDraft) {
        this.store.apply({ k: "upsert", note: { ...note, thread: [{ author, text, at: Date.now() }] } })
        this.draft = undefined
      } else {
        this.store.apply({ k: "reply", id: note.id, entry: { author, text, at: Date.now() } }, false)
      }
    }
    send.addEventListener("click", submit)
    area.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault()
        void submit()
      }
    })
    const actions = isDraft
      ? el("div", { class: "pop-actions" }, el("span"), send)
      : el(
        "div",
        { class: "pop-actions" },
        (() => {
          const b = el("button", { class: "pop-link", text: note.resolved ? "↺ Reopen" : "✓ Resolve", attrs: { type: "button" } })
          b.addEventListener("click", () => {
            this.store.apply({ k: "upsert", note: { ...note, resolved: !note.resolved } })
            if (!note.resolved) this.closeThread()
          })
          return b
        })(),
        (() => {
          const b = el("button", { class: "pop-link danger", text: "Delete", attrs: { type: "button" } })
          b.addEventListener("click", () => {
            this.store.apply({ k: "delete", id: note.id })
            this.closeThread()
          })
          return b
        })(),
        send
      )
    const close = el("button", { class: "pop-close", text: "✕", attrs: { type: "button", "aria-label": "Close" } })
    close.addEventListener("click", () => this.closeThread())
    const target = note.anchor.kind === "screen" ? note.anchor.target : undefined
    const pop = el(
      "section",
      { class: "pop", attrs: { role: "dialog", "aria-label": `Comment ${note.n}` } },
      el("header", { class: "pop-head" },
        el("div", {},
          el("strong", { text: isDraft ? "New comment" : `◉ ${note.n} · ${this.where(note.anchor)}` }),
          target ? el("div", { class: "pop-target", text: `on ${target.label}` }) : null,
          note.status
            ? el("div", { class: `pop-status is-${note.status.state}` },
              el("span", { text: `✦ ${note.status.by} · ${STATUS_LABEL[note.status.state]}${note.status.build ? ` · build ${note.status.build}` : ""}` }),
              note.status.text ? el("span", { class: "pop-status-text", text: note.status.text }) : null)
            : null),
        close),
      el("div", { class: "pop-thread" },
        ...note.thread.map((entry) =>
          el("div", { class: `pop-entry${entry.agent ? " is-agent" : ""}` },
            el("div", { class: "pop-meta" }, el("b", { text: (entry.agent ? "✦ " : "") + (entry.author || "Guest") }), el("span", { text: ` · ${ago(entry.at)}` })),
            el("p", { text: entry.text })))),
      area,
      agent ? this.renderAskToggle(agent.name) : null,
      actions
    )
    if (isDraft) requestAnimationFrame(() => area.focus())
    pop.addEventListener("pointerdown", (e) => e.stopPropagation())
    return pop
  }

  private renderAskToggle(name: string) {
    const toggle = el("button", {
      class: `ask-toggle${this.askAgent ? " is-on" : ""}`,
      text: `✦ Ask ${name}`,
      attrs: { type: "button", "aria-pressed": String(this.askAgent), title: `Address this to ${name}, who is listening` }
    })
    toggle.addEventListener("click", () => {
      this.askAgent = !this.askAgent
      this.renderChrome()
    })
    return toggle
  }

  private placePopover() {
    const pop = this.chrome?.querySelector<HTMLElement>(".pop")
    if (!pop || !this.open) return
    const pin = this.open.pinEl()
    if (!pin) return
    const r = pin.getBoundingClientRect()
    const w = pop.offsetWidth
    const h = pop.offsetHeight
    // Keep clear of the notes panel when it is open.
    const panel = this.chrome?.querySelector<HTMLElement>(".panel")
    const vw = panel ? panel.getBoundingClientRect().left : window.innerWidth
    const vh = window.innerHeight
    let left = r.right + 10
    if (left + w > vw - 8) left = Math.max(8, r.left - w - 10)
    const top = Math.min(Math.max(8, r.top - 12), vh - h - 8)
    pop.style.left = `${left}px`
    pop.style.top = `${top}px`
  }

  private async sendNotes() {
    if (!this.page || this.sending) return
    this.sending = true
    try {
      const events = notesEvents(this.markdown(), this.store.notes.values())
      for (const event of events) {
        // Stay within the Page's rolling minute even across repeated clicks.
        this.sentAt = this.sentAt.filter((at) => Date.now() - at < 60000)
        if (this.sentAt.length >= 60) {
          this.notice = `Waiting to send part ${event.part ?? 1} of ${events.length}. Keep this Page open.`
          this.renderChrome()
          await new Promise((resolve) => setTimeout(resolve, this.sentAt[0]! + 61000 - Date.now()))
        }
        this.sentAt.push(Date.now())
        if (await this.page.emit("notes", event) === false) throw new Error("Send failed")
      }
      this.notice = events.length === 1 ? "Sent to Claude." : `Sent to Claude in ${events.length} parts.`
    } catch {
      this.notice = "Couldn’t send all notes. Try Copy for Claude."
    } finally {
      this.sending = false
      this.renderChrome()
    }
  }

  private renderPanel() {
    const notes = [...this.store.notes.values()]
    const shown = notes.filter((n) =>
      this.filter === "all" ? true : this.filter === "resolved" ? n.kind === "comment" && n.resolved : !(n.kind === "comment" && n.resolved)
    )
    const counts = {
      open: notes.filter((n) => !(n.kind === "comment" && n.resolved)).length,
      resolved: notes.filter((n) => n.kind === "comment" && n.resolved).length,
      all: notes.length
    }
    const tab = (id: typeof this.filter, label: string) => {
      const b = el("button", { class: `tab${this.filter === id ? " is-on" : ""}`, text: `${label} ${counts[id]}`, attrs: { type: "button" } })
      b.addEventListener("click", () => {
        this.filter = id
        this.renderChrome()
      })
      return b
    }
    const screenOf = (n: Note) => {
      const a = n.kind === "arrow" ? n.from : n.anchor
      return a.kind === "screen" ? a.screenId : undefined
    }
    const groups = [
      ...canvasRows.map((row) => ({ title: row.title, items: shown.filter((n) => row.screens.some((s) => s.id === screenOf(n))) })),
      { title: "Canvas", items: shown.filter((n) => screenOf(n) === undefined || !allScreens.some((s) => s.id === screenOf(n))) }
    ].filter((g) => g.items.length > 0)

    const item = (n: Note) => {
      const icon = n.kind === "comment" ? `◉${n.n}` : n.kind === "sticky" ? "▤" : n.kind === "stroke" ? "✎" : "↗"
      const anchor = n.kind === "arrow" ? n.from : n.anchor
      const title = n.kind === "comment" && anchor.kind === "screen" && anchor.target
        ? `${this.where(anchor).split(" · ")[0]} · ${anchor.target.label}`
        : this.where(anchor).split(" · ")[0]!
      const text = n.kind === "comment" ? (n.thread[0]?.text ?? "") : n.kind === "sticky" ? n.text || "(empty)" : n.kind === "stroke" ? "Drawing" : "Arrow"
      const replies = n.kind === "comment" && n.thread.length > 1 ? ` · ${n.thread.length - 1} repl${n.thread.length === 2 ? "y" : "ies"}` : ""
      const b = el("button", { class: `panel-item${n.kind === "comment" && n.resolved ? " is-resolved" : ""}`, attrs: { type: "button" } },
        el("span", { class: "panel-icon", text: icon }),
        el("span", { class: "panel-body" },
          el("span", { class: "panel-where", text: title }),
          el("span", { class: "panel-text", text }),
          el("span", {
            class: "panel-meta",
            text: `${n.agent ? "✦ " : ""}${n.author || "Guest"} · ${ago(n.at)}${replies}` +
              (n.kind === "comment" && n.status && !n.resolved ? ` · ✦ ${STATUS_LABEL[n.status.state]}` : "")
          })))
      b.addEventListener("click", () => this.reveal(n.id))
      return b
    }

    const copy = (label: string, make: () => string) => {
      const b = el("button", { class: "panel-action", text: label, attrs: { type: "button" } })
      b.addEventListener("click", async () => {
        b.textContent = (await copyText(make())) ? "Copied" : "Copy blocked"
        setTimeout(() => (b.textContent = label), 1500)
      })
      return b
    }
    const file = el("input", { attrs: { type: "file", accept: "application/json,.json", hidden: "" } }) as HTMLInputElement
    file.addEventListener("change", async () => {
      const f = file.files?.[0]
      if (!f) return
      try {
        const doc = JSON.parse(await f.text()) as NotesDoc
        if (doc.version === 1 && Array.isArray(doc.notes)) this.store.importDoc(doc)
      } catch {
        // Not a notes file; nothing to import.
      }
      file.value = ""
    })
    const importButton = el("button", { class: "panel-action", text: "Import", attrs: { type: "button" } })
    importButton.addEventListener("click", () => file.click())

    const close = el("button", { class: "pop-close", text: "✕", attrs: { type: "button", "aria-label": "Close notes" } })
    close.addEventListener("click", () => this.report({ panel: false }))

    const status = this.store.status
    const listening = this.store.agents().map((a) => a.name)
    const statusText = status === "live"
      ? `● Live · ${this.store.peers.size + 1} here${listening.length ? ` · ✦ ${listening.join(", ")} listening` : ""}`
      : status === "connecting"
      ? "◌ Connecting…"
      : status === "reconnecting"
      ? "◌ Reconnecting…"
      : this.store.persistent
      ? this.page ? "○ Saved for you in lasso" : "○ Only in this browser"
      : "○ Only on this page until it reloads: Copy JSON to keep them"

    const nameButton = el("button", { class: "panel-me", text: this.store.me.name || "Set your name", attrs: { type: "button" } })
    if (!this.store.me.verified) nameButton.addEventListener("click", () => void this.ensureName(true))
    else nameButton.disabled = true

    const feedback = copy("Copy for Claude", () => this.markdown())
    const send = el("button", { class: "panel-action panel-send", text: "Send to Claude", attrs: { type: "button" } })
    send.disabled = this.sending || !counts.open
    send.addEventListener("click", () => void this.sendNotes())
    return el("aside", { class: "panel", attrs: { "aria-label": "Notes" } },
      el("header", { class: "panel-head" }, el("strong", { text: "Notes" }), nameButton, close),
      el("div", { class: "panel-tabs" }, tab("open", "Open"), tab("resolved", "Resolved"), tab("all", "All")),
      el("div", { class: "panel-list" },
        ...(groups.length === 0
          ? [el("p", { class: "panel-empty", text: "Nothing here yet. Turn on Annotate and drop a comment on a screen." })]
          : groups.map((g) => el("section", {}, el("h3", { text: g.title }), ...g.items.map(item))))),
      el("footer", { class: "panel-foot" },
        this.page ? el("div", { class: "panel-row" }, send, feedback) : feedback,
        this.page && this.notice ? el("div", { class: "panel-status", text: this.notice, attrs: { role: "status" } }) : null,
        el("div", { class: "panel-row" }, copy("Copy JSON", () => JSON.stringify(this.store.exportDoc(), null, 2)), importButton, file),
        el("div", { class: `panel-status is-${status}`, text: statusText })))
  }

  // Scroll the canvas to a note and open it.
  private reveal(id: string) {
    const note = this.store.notes.get(id)
    if (!note || !this.layer) return
    const at = this.resolve(note.kind === "arrow" ? note.from : note.anchor)
    const scroller = this.layer.closest<HTMLElement>(".canvas")
    if (at && scroller) {
      const z = this.shell.zoom
      scroller.scrollTo({ left: at.x * z - scroller.clientWidth / 2, top: at.y * z - scroller.clientHeight / 2, behavior: "smooth" })
    }
    if (note.kind === "comment") {
      this.openThread(id, () => this.nodes.get(id) ?? null)
      setTimeout(() => this.placePopover(), 400)
    } else {
      this.selected = id
      this.render()
    }
  }

  private nameResolve: ((name: string) => void) | undefined
  private ensureName(force = false): Promise<string> {
    if (this.store.me.verified || (this.store.me.name && !force)) return Promise.resolve(this.store.me.name)
    if (!this.namePrompt) {
      this.namePrompt = new Promise((resolve) => (this.nameResolve = resolve))
      this.renderChrome()
    }
    return this.namePrompt
  }

  private renderNamePrompt() {
    if (!this.namePrompt) return null
    const input = el("input", { attrs: { type: "text", placeholder: "Your name", "aria-label": "Your name", autocomplete: "name" } }) as HTMLInputElement
    input.value = this.store.me.name
    const finish = (name: string) => {
      this.store.setName(name)
      const resolve = this.nameResolve
      this.namePrompt = undefined
      this.nameResolve = undefined
      this.renderChrome()
      resolve?.(name)
    }
    const form = el("form", { class: "name-card" },
      el("strong", { text: "What should notes call you?" }),
      el("p", { text: "Shown next to your notes and comments." }),
      input,
      el("div", { class: "pop-actions" }, el("span"), el("button", { class: "pop-send", text: "Continue", attrs: { type: "submit" } })))
    form.addEventListener("submit", (e) => {
      e.preventDefault()
      finish(input.value.trim() || "Guest")
    })
    requestAnimationFrame(() => input.focus())
    return el("div", { class: "name-scrim" }, form)
  }

  // --- hand-off -------------------------------------------------------------

  markdown() {
    const notes = [...this.store.notes.values()].filter((n) => !(n.kind === "comment" && n.resolved))
    const byScreen = new Map<string, Array<Note>>()
    for (const n of notes) {
      const a = n.kind === "arrow" ? n.from : n.anchor
      const key = a.kind === "screen" ? a.screenId : ""
      byScreen.set(key, [...(byScreen.get(key) ?? []), n])
    }
    const line = (n: Note) => {
      switch (n.kind) {
        case "comment": {
          const t = n.anchor.kind === "screen" ? n.anchor.target : undefined
          const on = t ? ` on \`${t.selector}\` (${t.label})` : n.anchor.kind === "screen" ? ` at ${n.anchor.x},${n.anchor.y}px` : ""
          return `- [ ] ◉${n.n}${on}: ` + n.thread.map((e) => `${e.text} (${e.author || "Guest"})`).join(" / ")
        }
        case "sticky":
          return `- [ ] Sticky${n.anchor.kind === "screen" ? ` at ${n.anchor.x},${n.anchor.y}px` : ""}: ${n.text.replace(/\n+/g, " ")} (${n.author || "Guest"})`
        case "stroke":
          return `- [ ] Drawing${n.anchor.kind === "screen" ? ` around ${n.anchor.x},${n.anchor.y}px` : ""} (${n.author || "Guest"}): look at this area.`
        case "arrow":
          return `- [ ] Arrow from ${this.where(n.from).split(" · ")[0]} to ${this.where(n.to).split(" · ")[0]} (${n.author || "Guest"})`
      }
    }
    const sections: Array<string> = []
    for (const screen of allScreens) {
      const list = byScreen.get(screen.id)
      if (!list) continue
      sections.push(`### ${screen.label} (\`${screen.path}\`, ${screen.device}${screen.scenario ? `, scenario ${screen.scenario}` : ""}${screen.steps?.length ? ", after steps" : ""})\n` + list.map(line).join("\n"))
    }
    const loose = [...byScreen.entries()].filter(([k]) => k === "" || !allScreens.some((s) => s.id === k)).flatMap(([, v]) => v)
    if (loose.length) sections.push("### Canvas\n" + loose.map(line).join("\n"))
    return `## Prototype feedback: ${notes.length} open\n\n` + sections.join("\n\n") + "\n"
  }
}

export const board = new Board()
