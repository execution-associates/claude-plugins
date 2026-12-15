import { ApiError } from "#domain/Api"
import { Person } from "#domain/Person"
import { Query } from "@effect/ui"
import { Effect, Schema } from "effect"
import { Workspace } from "../platform/Workspace.ts"

export class SearchPeople extends Query.Service<SearchPeople>()("people/SearchPeople", {
  args: { q: Schema.String },
  success: Schema.Array(Person),
  error: ApiError,
  staleTime: "1 minute"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const ws = yield* Workspace
      return ({ q }) => ws.searchPeople(q)
    })
  )
}
