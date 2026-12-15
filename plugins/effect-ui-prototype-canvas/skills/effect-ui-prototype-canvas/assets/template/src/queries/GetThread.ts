import { Thread, ThreadNotFound, ThreadsTag } from "#domain/Thread"
import { Query } from "@effect/ui"
import { Effect, Schema } from "effect"
import { Workspace } from "../platform/Workspace.ts"

export class GetThread extends Query.Service<GetThread>()("inbox/GetThread", {
  args: { id: Schema.String },
  success: Thread,
  error: ThreadNotFound,
  staleTime: "30 seconds",
  tags: [ThreadsTag]
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const ws = yield* Workspace
      return ({ id }) => ws.thread(id)
    })
  )
}
