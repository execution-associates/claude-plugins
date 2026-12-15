import { initials, type Person } from "#domain/Person"
import { SearchPeople } from "#queries/SearchPeople"
import { Command, Component, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Avatar, Input } from "@effect/ui-kit"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Icon } from "#components/Icon"
import { reasonOf } from "#components/reason"
import { EmptyState, ErrorState, Loading, Screen } from "#components/Screen"
import { Workspace } from "../../platform/Workspace.ts"

export const PeoplePageMessage = UiSchema.TaggedEnum({
  UpdatedSearch: { value: Schema.String },
  ClickedClear: {},
  ClickedRetry: {}
})

// Retrying invalidates exactly the entry that failed: the search for this text.
export class RetrySearch extends Command.Service<RetrySearch>()("people/RetrySearch", {
  args: { q: Schema.String },
  invalidates: ({ q }) => [SearchPeople.entry({ q })]
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void))
}

// The query's args come from the Model, and `debounce` waits for typing to
// pause. While new results load, the old ones stay up with `waiting: true`,
// so the list dims instead of flashing empty.
export const PeoplePageNoDeps = Html.component({
  name: "PeoplePage",
  model: Schema.Struct({ q: Schema.String }),
  message: PeoplePageMessage,
  queries: {
    people: {
      query: SearchPeople,
      debounce: "250 millis",
      args: ({ model }) => ({ q: model.q.trim() })
    }
  }
}).make({
  init: () => ({ q: "" }),
  update: {
    UpdatedSearch: ($, { value }) => $.evolve({ q: value }),
    ClickedClear: ($) => $.evolve({ q: "" }),
    // A query never retries by itself; the user asks for it.
    ClickedRetry: ($) => $.run(RetrySearch.make({ q: $.model.q.trim() }))
  },
  view: (h, model) => {
    const card = (person: Person) =>
      h.li.class("row person-row").key(person.id).children(
        Avatar(h, {
          key: person.id,
          props: person.photo === null ? {} : { src: person.photo },
          view: (avatar) =>
            avatar.root(h.span.class("avatar").attr("data-team", person.team)).children(
              avatar.image(h.img.attr("alt", "")),
              avatar.fallback(h.span.class("avatar-fallback"))?.children(initials(person.name))
            )
        }),
        h.span.class("row-main").children(
          h.span.class("row-title").children(person.name),
          h.span.class("row-preview").children(`${person.role} · ${person.team}`)
        )
      )

    return Screen(h, {
      title: "People",
      children: [
        h.div.class("search").attr("role", "search").children(
          Icon(h, "search"),
          Input(h, {
            props: { value: model.q },
            onUpdate: ({ value }) => PeoplePageMessage.UpdatedSearch({ value })
          }).class("search-input").attrs({
            type: "search",
            placeholder: "Search by name, role or team",
            "aria-label": "Search people",
            enterkeyhint: "search"
          }),
          model.q !== "" &&
            h.button.class("icon-button").attrs({ type: "button", "aria-label": "Clear search" })
              .on("click", PeoplePageMessage.ClickedClear()).children(Icon(h, "close"))
        ),
        AsyncResult.match(h.queries.people, {
          onInitial: () => Loading(h, "Searching"),
          onFailure: ({ cause }) =>
            ErrorState(h, { title: "Search failed", reason: reasonOf(cause), onRetry: PeoplePageMessage.ClickedRetry() }),
          onSuccess: ({ value, waiting }) =>
            value.length === 0
              ? EmptyState(h, {
                title: model.q === "" ? "No one here yet" : `No one matches “${model.q}”`,
                body: model.q === "" ? "People in your workspace show up here." : "Check the spelling or try a team name."
              })
              : h.div.children(
                h.p.class("result-count").attr("aria-live", "polite").children(
                  `${value.length} ${value.length === 1 ? "person" : "people"}`
                ),
                h.ul.class("rows card-list").attr("aria-busy", String(waiting)).children(value.map(card))
              )
        })
      ]
    })
  }
})

export const PeoplePage = PeoplePageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(SearchPeople.layer, RetrySearch.layer).pipe(Layer.provide(Workspace.layerHttp))
  )
)
