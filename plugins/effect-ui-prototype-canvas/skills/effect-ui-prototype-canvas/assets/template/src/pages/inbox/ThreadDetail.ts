import { ThreadsTag } from "#domain/Thread"
import { GetThread } from "#queries/GetThread"
import { Command, Component, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Avatar } from "@effect/ui-kit"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { initials } from "#domain/Person"
import { EmptyState, Loading, Screen } from "#components/Screen"
import { Workspace } from "../../platform/Workspace.ts"
import { formatTime } from "./format.ts"

export const ThreadDetailMessage = UiSchema.TaggedEnum({ ClickedBack: {} })
export const ThreadDetailEvents = UiSchema.TaggedEnum({ RequestedBack: {} })

// Opening a thread marks it read. The Command is silent: its only effect
// that the UI sees is the invalidation, which refetches the list and clears
// the unread dot.
export class MarkThreadRead extends Command.Service<MarkThreadRead>()("inbox/MarkThreadRead", {
  args: { id: Schema.String },
  invalidates: () => [ThreadsTag]
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const ws = yield* Workspace
      return ({ id }) => ws.markRead(id).pipe(Effect.ignore)
    })
  )
}

export const ThreadDetailNoDeps = Html.component({
  name: "ThreadDetail",
  props: Schema.Struct({ id: Schema.String }),
  model: Schema.Struct({}),
  message: ThreadDetailMessage,
  events: ThreadDetailEvents,
  queries: { thread: { query: GetThread, args: ({ props }) => ({ id: props.id }) } }
}).make({
  init: ($) => $.set({}).run(MarkThreadRead.make({ id: $.props.id })),
  update: {
    ClickedBack: ($) => $.emit(ThreadDetailEvents.RequestedBack())
  },
  view: (h) =>
    AsyncResult.match(h.queries.thread, {
      onInitial: () => Screen(h, { title: "", onBack: ThreadDetailMessage.ClickedBack(), children: [Loading(h, "Loading conversation")] }),
      onFailure: () =>
        Screen(h, {
          title: "Not found",
          onBack: ThreadDetailMessage.ClickedBack(),
          children: [EmptyState(h, { title: "This conversation is gone", body: "It may have been deleted." })]
        }),
      onSuccess: ({ value: thread }) =>
        Screen(h, {
          title: thread.subject,
          subtitle: `${thread.messages.length} messages`,
          onBack: ThreadDetailMessage.ClickedBack(),
          children: [h.ol.class("messages").children(
            thread.messages.map((message) =>
              h.li.class("message").key(message.id).children(
                Avatar(h, {
                  key: message.id,
                  props: {},
                  view: (avatar) =>
                    avatar.root(h.span.class("avatar")).children(
                      avatar.fallback(h.span.class("avatar-fallback"))?.children(initials(message.from))
                    )
                }),
                h.div.class("message-body").children(
                  h.p.class("message-meta").children(
                    h.strong(message.from),
                    h.time.attr("datetime", message.sentAt).children(formatTime(message.sentAt))
                  ),
                  h.p(message.body)
                )
              )
            )
          )]
        })
    })
})

export const ThreadDetail = ThreadDetailNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(GetThread.layer, MarkThreadRead.layer).pipe(Layer.provide(Workspace.layerHttp))
  )
)
