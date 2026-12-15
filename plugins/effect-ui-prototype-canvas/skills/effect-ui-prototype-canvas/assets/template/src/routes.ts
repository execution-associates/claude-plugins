import { Route } from "@effect/ui"
import { Schema } from "effect"

// One union for the whole app. Pages build links with `AppRoute.print`,
// never by hand, so a renamed path is a type error, not a dead link.
export const AppRoute = Route.union({
  Inbox: Route.make("/"),
  Thread: Route.make("/inbox/:id", { params: { id: Schema.String } }),
  Tasks: Route.make("/tasks"),
  People: Route.make("/people"),
  Settings: Route.make("/settings"),
  NotFound: Route.make("/*")
})
export type AppRoute = typeof AppRoute.Type
