import { ApiError } from "#domain/Api"
import { Task, TasksTag } from "#domain/Task"
import { Query } from "@effect/ui"
import { Effect, Schema } from "effect"
import { Workspace } from "../platform/Workspace.ts"

export class ListTasks extends Query.Service<ListTasks>()("tasks/ListTasks", {
  success: Schema.Array(Task),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [TasksTag]
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const ws = yield* Workspace
      return () => ws.tasks
    })
  )
}
