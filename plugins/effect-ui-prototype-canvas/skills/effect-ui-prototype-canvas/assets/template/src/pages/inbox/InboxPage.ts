import { ThreadsTag, type ThreadSummary } from "#domain/Thread"
import { ListThreads } from "#queries/ListThreads"
import { Command, Component, Router, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { ToggleGroup, VirtualList } from "@effect/ui-kit"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { EmptyState, ErrorState, Loading, Screen } from "#components/Screen"
import { Icon } from "#components/Icon"
import { reasonOf } from "#components/reason"
import { Workspace } from "../../platform/Workspace.ts"
import { AppRoute } from "../../routes.ts"
import { formatTime } from "./format.ts"
import { ThreadDetail } from "./ThreadDetail.ts"

const InboxFilter = Schema.Literals(["all", "unread", "starred"])
type InboxFilter = typeof InboxFilter.Type

export const InboxPageMessage = UiSchema.TaggedEnum({
  ClickedThread: { id: Schema.String },
  RequestedBackThread: {},
  ToggledFilter: { value: Schema.Array(Schema.String) },
  ClickedRetry: {}
})

// "Retry" is a Command whose whole job is to invalidate: the query refetches.
export class RefreshThreads extends Command.Service<RefreshThreads>()("inbox/RefreshThreads", {
  invalidates: () => [ThreadsTag]
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void))
}

const filters: ReadonlyArray<{ readonly value: InboxFilter; readonly label: string }> = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "starred", label: "Starred" }
]

const keep = (filter: InboxFilter) => (thread: ThreadSummary) =>
  filter === "all" ? true : filter === "unread" ? thread.unread : thread.starred

// One page for two routes, `/` and `/inbox/:id`. The root keys it the same
// for both, so opening a thread keeps the list's filter and scroll. CSS
// decides the layout: a stack on a phone, a split view from 768px up.
export const InboxPageNoDeps = Html.component({
  name: "InboxPage",
  props: Schema.Struct({ selectedId: Schema.NullOr(Schema.String) }),
  model: Schema.Struct({ filter: InboxFilter }),
  message: InboxPageMessage,
  queries: { threads: { query: ListThreads, args: () => ({}) } }
}).make({
  init: () => ({ filter: "all" as InboxFilter }),
  update: {
    ClickedThread: ($, { id }) =>
      $.run(Router.push(AppRoute, AppRoute.Thread({ params: { id } })).pipe(Command.asNoop)),
    RequestedBackThread: ($) => $.run(Router.push(AppRoute, AppRoute.Inbox()).pipe(Command.asNoop)),
    // A single-select toggle group reports [] when the pressed item is
    // pressed again; keep the current filter then.
    ToggledFilter: ($, { value }) => {
      const next = InboxFilter.literals.find((f) => f === value[0])
      return next === undefined ? $.model : $.evolve({ filter: next })
    },
    ClickedRetry: ($) => $.run(RefreshThreads.make())
  },
  view: (h, model) => {
    const selectedId = h.props.selectedId
    const list = AsyncResult.match(h.queries.threads, {
      onInitial: () => Loading(h, "Loading inbox"),
      onFailure: ({ cause }) =>
        ErrorState(h, {
          title: "Couldn't load your inbox",
          reason: reasonOf(cause),
          onRetry: InboxPageMessage.ClickedRetry()
        }),
      onSuccess: ({ value }) => {
        const threads = value.filter(keep(model.filter))
        return threads.length === 0
          ? EmptyState(h, {
            title: model.filter === "all" ? "Inbox zero" : `No ${model.filter} conversations`,
            body: model.filter === "all" ? "New conversations land here." : "Try another filter."
          })
          : VirtualList(h, {
            props: { count: threads.length, itemSize: 84 },
            view: (virtualList) =>
              virtualList.viewport(h.div.class("scroller")).children(
                virtualList.list(h.ul.class("rows")).children(
                  virtualList.items.map((index) => {
                    const thread = threads[index]!
                    return virtualList.item({ element: h.li.class("row-item").key(thread.id), index }).children(
                      h.button
                        .class("row thread-row", thread.unread && "is-unread", thread.id === selectedId && "is-selected")
                        .attrs({ type: "button", "aria-current": thread.id === selectedId ? "true" : "false" })
                        .on("click", InboxPageMessage.ClickedThread({ id: thread.id }))
                        .children(
                          h.span.class("unread-dot").attr("aria-label", thread.unread ? "Unread" : ""),
                          h.span.class("row-main").children(
                            h.span.class("row-top").children(
                              h.span.class("row-title").children(thread.from),
                              thread.starred && h.span.class("row-star").children(Icon(h, "star")),
                              h.time.class("row-meta").attr("datetime", thread.sentAt).children(formatTime(thread.sentAt))
                            ),
                            h.span.class("row-subject").children(thread.subject),
                            h.span.class("row-preview").children(thread.preview)
                          )
                        )
                    )
                  })
                )
              )
          })
      }
    })

    const unread = AsyncResult.isSuccess(h.queries.threads)
      ? h.queries.threads.value.filter((t) => t.unread).length
      : 0

    return h.div.class("split", selectedId !== null && "has-selection").children(
      h.div.class("split-list").children(
        Screen(h, {
          title: "Inbox",
          subtitle: unread > 0 ? `${unread} unread` : undefined,
          children: [
            ToggleGroup(h, {
              props: { value: [model.filter], items: filters.map(({ value }) => ({ value })) },
              onEmit: { Toggled: ({ value }) => InboxPageMessage.ToggledFilter({ value }) },
              view: (toggleGroup) =>
                toggleGroup.root(h.div.class("segmented").attr("aria-label", "Filter")).children(
                  filters.map(({ label, value }) =>
                    toggleGroup.item({ element: h.button.class("segment").key(value), value }).children(label)
                  )
                )
            }),
            list
          ]
        })
      ),
      h.div.class("split-detail").children(
        selectedId === null
          ? h.div.class("split-placeholder").children(
            EmptyState(h, { title: "No conversation selected", body: "Pick one from the list." })
          )
          : ThreadDetail(h, {
            key: selectedId,
            props: { id: selectedId },
            onEmit: { RequestedBack: () => InboxPageMessage.RequestedBackThread() }
          })
      )
    )
  }
})

export const InboxPage = InboxPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(ListThreads.layer, RefreshThreads.layer).pipe(Layer.provide(Workspace.layerHttp))
  )
)
