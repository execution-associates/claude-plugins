import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Icon } from "./Icon.ts"

// The frame every page sits in: a bar with a title (and a back button on
// pushed screens), then the page's own scroll area. Plain view functions,
// so they cost nothing at runtime and carry no state.

export const Screen = <M, C extends View.Children<M>, A extends View.Children<M> = []>(h: Html.H<M>, options: {
  readonly title: string
  readonly subtitle?: string | undefined
  readonly onBack?: M | undefined
  readonly actions?: A | undefined
  readonly children: C
}) =>
  h.section.class("screen").children(
    h.header.class("app-bar").children(
      options.onBack !== undefined &&
        h.button.class("icon-button back").attrs({ type: "button", "aria-label": "Back" })
          .on("click", options.onBack).children(Icon(h, "back")),
      h.div.class("app-bar-titles").children(
        h.h1.class("app-bar-title").children(options.title),
        options.subtitle !== undefined && h.p.class("app-bar-subtitle").children(options.subtitle)
      ),
      h.div.class("app-bar-actions").children(options.actions ?? [])
    ),
    h.div.class("screen-body").children(options.children)
  )

export const Loading = <M>(h: Html.H<M>, label: string) =>
  h.div.class("state state-loading").attrs({ role: "status", "aria-live": "polite" }).children(
    h.div.class("skeleton").children(
      [0, 1, 2, 3, 4].map((i) => h.div.class("skeleton-row").key(String(i)))
    ),
    h.span.class("visually-hidden").children(label)
  )

export const EmptyState = <M>(h: Html.H<M>, options: {
  readonly title: string
  readonly body: string
  readonly action?: { readonly label: string; readonly onPress: M } | undefined
}) =>
  h.div.class("state state-empty").children(
    h.p.class("state-title").children(options.title),
    h.p.class("state-body").children(options.body),
    options.action !== undefined &&
      h.button.class("button").attr("type", "button").on("click", options.action.onPress)
        .children(options.action.label)
  )

export const ErrorState = <M>(h: Html.H<M>, options: {
  readonly title: string
  readonly reason: string
  readonly onRetry: M
}) =>
  h.div.class("state state-error").attr("role", "alert").children(
    h.p.class("state-title").children(options.title),
    h.p.class("state-body").children(options.reason),
    h.button.class("button").attr("type", "button").on("click", options.onRetry).children(
      Icon(h, "refresh"),
      "Try again"
    )
  )

export const Section = <M, C extends View.Children<M>>(h: Html.H<M>, options: {
  readonly title: string
  readonly footer?: string | undefined
  readonly children: C
}) =>
  h.section.class("group").children(
    h.h2.class("group-title").children(options.title),
    h.div.class("group-body").children(options.children),
    options.footer !== undefined && h.p.class("group-footer").children(options.footer)
  )
