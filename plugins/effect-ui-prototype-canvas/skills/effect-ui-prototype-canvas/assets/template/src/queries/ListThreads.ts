import { ApiError } from "#domain/Api"
import { ThreadSummary, ThreadsTag } from "#domain/Thread"
import { Query } from "@effect/ui"
import { Effect, Schema } from "effect"
import { Workspace } from "../platform/Workspace.ts"

export class ListThreads extends Query.Service<ListThreads>()("inbox/ListThreads", {
  success: Schema.Array(ThreadSummary),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [ThreadsTag]
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const ws = yield* Workspace
      return () => ws.threads
    })
  )
}
