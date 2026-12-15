import type { Target } from "./protocol.ts"

// Comments name the element they point at, so feedback says "the Due date
// button", not "somewhere near the top". The shell can't reach into a frame
// (both sides can be opaque origins in a sandboxed host), so it asks over
// postMessage and the frame answers.

const source = "effect-ui-proto"

type Request =
  | { readonly _tag: "NotesProbe"; readonly req: string; readonly x: number; readonly y: number }
  | { readonly _tag: "NotesArm"; readonly req: string }
  | { readonly _tag: "NotesDisarm" }

type Reply =
  | { readonly _tag: "NotesProbed"; readonly req: string; readonly target: Target | undefined }
  | { readonly _tag: "NotesPicked"; readonly req: string; readonly x: number; readonly y: number; readonly target: Target | undefined }

const cssEscape = (value: string) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value.replace(/["\\]/g, "\\$&"))

const INTERACTIVE = "button, a, input, select, textarea, label, [role], [aria-label], li, h1, h2, h3, img"

// A selector an agent can grep for: an aria-label or id when there is one,
// else a short class path.
const selectorFor = (el: Element): string => {
  const label = el.getAttribute("aria-label")
  if (label) return `${el.tagName.toLowerCase()}[aria-label="${label.replace(/"/g, "\\\"")}"]`
  if (el.id) return `#${cssEscape(el.id)}`
  const parts: Array<string> = []
  let node: Element | null = el
  while (node && node !== document.body && parts.length < 3) {
    const classes = [...node.classList].slice(0, 2).map((c) => `.${cssEscape(c)}`).join("")
    let part = node.tagName.toLowerCase() + classes
    const parent: Element | null = node.parentElement
    if (parent) {
      const same = [...parent.children].filter((c) => c.tagName === node!.tagName && c.className === node!.className)
      if (same.length > 1) part += `:nth-of-type(${[...parent.children].filter((c) => c.tagName === node!.tagName).indexOf(node) + 1})`
    }
    parts.unshift(part)
    if (node.getAttribute("aria-label") || node.id) break
    node = parent
  }
  return parts.join(" > ")
}

const labelFor = (el: Element): string => {
  const aria = el.getAttribute("aria-label")
  const text = (aria ?? (el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim()
  const kind = el.getAttribute("role") ?? el.tagName.toLowerCase()
  return text ? `${kind} "${text.length > 40 ? text.slice(0, 39) + "…" : text}"` : kind
}

const targetAt = (x: number, y: number): Target | undefined => {
  const hit = document.elementFromPoint(x, y)
  if (!hit || hit === document.documentElement || hit === document.body) return undefined
  const el = hit.closest(INTERACTIVE) ?? hit
  return { selector: selectorFor(el), label: labelFor(el) }
}

const reply = (message: Reply) => window.parent.postMessage({ source, message }, "*")

// Runs inside a frame. Answers probes, and while armed takes the next tap
// for a comment instead of passing it to the app.
export const installFrameProbe = () => {
  let armed: { req: string; stop: () => void } | undefined
  window.addEventListener("message", (event) => {
    if (event.data?.source !== source) return
    const message = event.data.message as Request
    switch (message?._tag) {
      case "NotesProbe":
        reply({ _tag: "NotesProbed", req: message.req, target: targetAt(message.x, message.y) })
        break
      case "NotesArm": {
        armed?.stop()
        const swallow = (e: Event) => {
          e.preventDefault()
          e.stopPropagation()
        }
        const pick = (e: PointerEvent) => {
          swallow(e)
          const req = message.req
          stop()
          reply({ _tag: "NotesPicked", req, x: e.clientX, y: e.clientY, target: targetAt(e.clientX, e.clientY) })
        }
        const stop = () => {
          window.removeEventListener("pointerdown", pick, true)
          // The click that follows the pointerdown must not reach the app either.
          setTimeout(() => window.removeEventListener("click", swallow, true), 400)
          document.documentElement.style.cursor = ""
          armed = undefined
        }
        window.addEventListener("pointerdown", pick, true)
        window.addEventListener("click", swallow, true)
        document.documentElement.style.cursor = "crosshair"
        armed = { req: message.req, stop }
        break
      }
      case "NotesDisarm":
        armed?.stop()
        break
    }
  })
}

// Shell side: ask a frame something and wait briefly for the answer. A frame
// that hasn't loaded yet just doesn't answer.
export const askFrame = <T extends Reply["_tag"]>(
  win: Window | null | undefined,
  request: Request,
  answer: T,
  timeoutMs: number
): Promise<Extract<Reply, { _tag: T }> | undefined> =>
  new Promise((resolve) => {
    if (!win) return resolve(undefined)
    const req = "req" in request ? request.req : ""
    const done = (value: Extract<Reply, { _tag: T }> | undefined) => {
      window.removeEventListener("message", onMessage)
      clearTimeout(timer)
      resolve(value)
    }
    const onMessage = (event: MessageEvent) => {
      const message = event.data?.source === source ? event.data.message : undefined
      if (message?._tag === answer && message.req === req) done(message)
    }
    const timer = setTimeout(() => done(undefined), timeoutMs)
    window.addEventListener("message", onMessage)
    win.postMessage({ source, message: request }, "*")
  })

export const disarmFrame = (win: Window | null | undefined) =>
  win?.postMessage({ source, message: { _tag: "NotesDisarm" } satisfies Request }, "*")
