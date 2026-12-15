import { Mount } from "@effect/ui"
import { Effect, Queue, Schema, Stream } from "effect"
import { board, type BoardReport, type Tool } from "./board.ts"

// The shell's three hooks into the notes board. The board owns its DOM; the
// shell passes what the toolbar says and hears back what changed (a tool
// picked with a key, the panel closed, the live count).

export const ToolId = Schema.Literals(["move", "sticky", "comment", "pen", "arrow"])

const shellArgs = {
  annotate: Schema.Boolean,
  tool: ToolId,
  color: Schema.Number,
  zoom: Schema.Number,
  hidden: Schema.Boolean,
  panel: Schema.Boolean
}

export const NotesCanvas = Mount.makeStream(
  "NotesCanvas",
  { args: shellArgs },
  (node: HTMLElement, args, changes) => {
    const set = (a: typeof args) => board.setShell({ ...a, tool: a.tool as Tool })
    const attach = Stream.callback<BoardReport>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          set(args)
          const detach = board.attachCanvas(node)
          const off = board.onReport((report) => Queue.offerUnsafe(queue, report))
          return () => {
            off()
            detach()
          }
        }),
        (cleanup) => Effect.sync(cleanup)
      )
    )
    const onChange = changes.pipe(Stream.tap((a) => Effect.sync(() => set(a))), Stream.drain)
    return Stream.mergeAll([attach, onChange], { concurrency: "unbounded" })
  }
)

export const NotesChrome = Mount.makeStream(
  "NotesChrome",
  {},
  (node: HTMLElement) =>
    Stream.callback<never>(() =>
      Effect.acquireRelease(Effect.sync(() => board.attachChrome(node)), (detach) => Effect.sync(detach))
    )
)

export const NotesFocus = Mount.makeStream(
  "NotesFocus",
  { args: { screenId: Schema.String, scale: Schema.Number, armed: Schema.Boolean } },
  (node: HTMLElement, args, changes) => {
    const attach = Stream.callback<never>(() =>
      Effect.acquireRelease(
        Effect.sync(() => board.attachFocus(node, args.screenId, args.scale, args.armed)),
        (detach) => Effect.sync(detach)
      )
    )
    const onChange = changes.pipe(
      Stream.tap((a) => Effect.sync(() => board.updateFocus(a.screenId, a.scale, a.armed))),
      Stream.drain
    )
    return Stream.mergeAll([attach, onChange], { concurrency: "unbounded" })
  }
)
