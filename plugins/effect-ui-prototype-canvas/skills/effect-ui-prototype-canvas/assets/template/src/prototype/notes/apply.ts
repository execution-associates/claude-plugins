import type { Note, Op } from "./protocol.ts"

// The one place a change is applied, used by the local store and by the
// Durable Object, so both keep notes the same way.
//
// Returns the stored note, `null` if it was deleted, or `undefined` if the
// op changed nothing (a reply to a note that's gone).
export const applyOp = (
  get: (id: string) => Note | undefined,
  op: Op,
  ctx: { readonly now: number; readonly nextPin: () => number }
): Note | null | undefined => {
  switch (op.k) {
    case "delete":
      return get(op.id) === undefined ? undefined : null
    case "reply": {
      const note = get(op.id)
      if (note?.kind !== "comment") return undefined
      return { ...note, thread: [...note.thread, { ...op.entry, at: ctx.now }], updatedAt: ctx.now }
    }
    case "status": {
      const note = get(op.id)
      if (note?.kind !== "comment") return undefined
      const { status: _drop, ...rest } = note
      return op.status === null ? { ...rest, updatedAt: ctx.now } : { ...note, status: { ...op.status, at: ctx.now }, updatedAt: ctx.now }
    }
    case "upsert": {
      const prev = get(op.note.id)
      const note = { ...op.note, updatedAt: ctx.now }
      if (note.kind === "comment") {
        // Keep the pin number already stored; assign one to a new comment.
        const n = prev?.kind === "comment" ? prev.n : ctx.nextPin()
        // A full upsert would drop a reply that raced it; keep the longer thread.
        const thread = prev?.kind === "comment" && prev.thread.length > note.thread.length ? prev.thread : note.thread
        const status = note.status ?? (prev?.kind === "comment" ? prev.status : undefined)
        return { ...note, n, thread, ...(status ? { status } : {}) }
      }
      return note
    }
  }
}
