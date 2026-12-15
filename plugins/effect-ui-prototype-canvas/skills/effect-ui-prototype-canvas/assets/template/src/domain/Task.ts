import { Query } from "@effect/ui"
import { Schema } from "effect"

export const Priority = Schema.Literals(["low", "normal", "high"])
export type Priority = typeof Priority.Type

export const Task = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  notes: Schema.String,
  priority: Priority,
  done: Schema.Boolean
})
export type Task = typeof Task.Type

// What the "new task" form sends. The server assigns the id.
export const NewTask = Schema.Struct({
  title: Schema.String,
  notes: Schema.String,
  priority: Priority
})
export type NewTask = typeof NewTask.Type

export const TaskFilter = Schema.Literals(["all", "open", "done"])
export type TaskFilter = typeof TaskFilter.Type

export class TaskWriteError
  extends Schema.TaggedError<TaskWriteError>()("TaskWriteError", { reason: Schema.String })
{}

export const TasksTag = Query.Tag("tasks")
