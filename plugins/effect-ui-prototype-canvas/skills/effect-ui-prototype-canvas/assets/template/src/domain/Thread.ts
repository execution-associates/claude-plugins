import { Query } from "@effect/ui"
import { Schema } from "effect"

// An inbox conversation. The list shows the summary fields; the detail adds
// the messages.
export const ThreadSummary = Schema.Struct({
  id: Schema.String,
  from: Schema.String,
  subject: Schema.String,
  preview: Schema.String,
  sentAt: Schema.String,
  unread: Schema.Boolean,
  starred: Schema.Boolean
})
export type ThreadSummary = typeof ThreadSummary.Type

export const ThreadMessage = Schema.Struct({
  id: Schema.String,
  from: Schema.String,
  body: Schema.String,
  sentAt: Schema.String
})
export type ThreadMessage = typeof ThreadMessage.Type

export const Thread = Schema.Struct({
  ...ThreadSummary.fields,
  messages: Schema.Array(ThreadMessage)
})
export type Thread = typeof Thread.Type

export class ThreadNotFound
  extends Schema.TaggedError<ThreadNotFound>()("ThreadNotFound", { id: Schema.String })
{}

export const ThreadsTag = Query.Tag("threads")
