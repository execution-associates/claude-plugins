import { defaultSettings, Settings, SettingsTag } from "#domain/Settings"
import { GetSettings } from "#queries/GetSettings"
import { Command, Component, Router, Subscription, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { ToastProvider } from "@effect/ui-kit"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Icon, type IconName } from "#components/Icon"
import { InboxPage } from "./pages/inbox/InboxPage.ts"
import { PeoplePage } from "./pages/people/PeoplePage.ts"
import { SettingsPage } from "./pages/settings/SettingsPage.ts"
import { TasksPage } from "./pages/tasks/TasksPage.ts"
import { Haptic } from "./platform/Haptic.ts"
import { HostBridge, HostRequest } from "./platform/HostBridge.ts"
import { Native } from "./platform/Native.ts"
import { AppRoute } from "./routes.ts"

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  ClickedTab: { route: AppRoute },
  ReceivedHostRequest: { request: HostRequest }
})

// Tells the prototype shell where this frame navigated (a no-op in the app).
export class ReportRoute extends Command.Service<ReportRoute>()("app/ReportRoute", {
  args: { path: Schema.String }
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const bridge = yield* HostBridge
      return ({ path }) => bridge.reportRoute(path)
    })
  )
}

// The toolbar's design system and scheme are written as the user's
// settings, so the Settings page shows what the toolbar picked.
export class ApplyHostAppearance extends Command.Service<ApplyHostAppearance>()("app/ApplyHostAppearance", {
  args: { settings: Settings },
  invalidates: () => [SettingsTag],
  optimistic: ({ settings }) => [GetSettings.patchAll(() => settings)]
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const native = yield* Native
      return ({ settings }) => native.saveSettings(settings)
    })
  )
}

const tabs: ReadonlyArray<{
  readonly label: string
  readonly icon: IconName
  readonly route: AppRoute
  readonly match: ReadonlyArray<AppRoute["_tag"]>
}> = [
  { label: "Inbox", icon: "inbox", route: AppRoute.Inbox(), match: ["Inbox", "Thread"] },
  { label: "Tasks", icon: "tasks", route: AppRoute.Tasks(), match: ["Tasks"] },
  { label: "People", icon: "people", route: AppRoute.People(), match: ["People"] },
  { label: "Settings", icon: "settings", route: AppRoute.Settings(), match: ["Settings"] }
]

export const AppNoDeps = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: AppMessage,
  queries: { settings: { query: GetSettings, args: () => ({}) } }
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }).run(ReportRoute.make({ path: AppRoute.print(route) })),
    ClickedTab: ($, { route }) =>
      $.run(Router.push(AppRoute, route).pipe(Command.asNoop)).run(Haptic.make({ kind: "select" })),
    ReceivedHostRequest: ($, { request }) => {
      const current = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value : defaultSettings
      return HostRequest.match(request, {
        Appearance: ({ colorScheme, designSystem }) =>
          $.run(ApplyHostAppearance.make({ settings: { ...current, designSystem, colorScheme } })),
        Navigate: ({ path }) =>
          path === AppRoute.print($.model.route) ? $.model : Option.match(AppRoute.parse(path), {
            onNone: () => $.model,
            onSome: (route) => $.run(Router.push(AppRoute, route).pipe(Command.asNoop))
          })
      })
    }
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
    Subscription.make(
      "host",
      Stream.unwrap(Effect.gen(function*() {
        return (yield* HostBridge).requests
      })).pipe(
        Stream.map((request) => AppMessage.ReceivedHostRequest({ request }))
      )
    )
  ],
  view: (h, { route }) => {
    const settings = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value : defaultSettings

    const page = AppRoute.match(route, {
      // One key for both inbox routes: the list survives opening a thread.
      Inbox: () => InboxPage(h, { key: "inbox", props: { selectedId: null } }),
      Thread: ({ params }) => InboxPage(h, { key: "inbox", props: { selectedId: params.id } }),
      Tasks: () => TasksPage(h, { key: "tasks" }),
      People: () => PeoplePage(h, { key: "people" }),
      Settings: () => SettingsPage(h, { key: "settings" }),
      NotFound: () => InboxPage(h, { key: "inbox", props: { selectedId: null } })
    })

    // Design tokens hang off these attributes; see src/styles.
    return h.div.class("app").attrs({
      "data-ds": settings.designSystem,
      "data-scheme": settings.colorScheme,
      "data-density": settings.compact ? "compact" : "comfortable",
      "data-route": route._tag
    }).children(
      ToastProvider(h, {
        props: { timeout: 3200, limit: 3 },
        onEmit: { Dismissed: () => undefined },
        view: (toastProvider) =>
          h.div.class("shell").children(
            h.nav.class("tabs").attr("aria-label", "Sections").children(
              h.div.class("tabs-brand").children("Patterns"),
              tabs.map((tab) => {
                const active = tab.match.includes(route._tag)
                return h.button.class("tab", active && "is-active").key(tab.label)
                  .attrs({ type: "button", "aria-current": active ? "page" : "false" })
                  .on("click", AppMessage.ClickedTab({ route: tab.route }))
                  .children(Icon(h, tab.icon), h.span.class("tab-label").children(tab.label))
              })
            ),
            h.main.class("content").children(page),
            toastProvider.viewport(h.div.class("toasts")).children(
              ...toastProvider.toasts.map((toast) =>
                toastProvider.root({ element: h.div.class("toast").attr("data-type", toast.type ?? "info"), toast })
                  .children(
                    h.span.class("toast-title").children(toast.title ?? ""),
                    toastProvider.close({ element: h.button.class("icon-button toast-close").attr("aria-label", "Dismiss"), toast })
                      .children(Icon(h, "close"))
                  )
              )
            )
          )
      })
    )
  }
})

// The root provides what every page shares: the settings query, the haptic
// Command and the bridge Commands. Platform services (HttpClient, Native,
// HostBridge, Router) are left for the entry module.
export const App = AppNoDeps.pipe(
  Component.provide(Layer.mergeAll(GetSettings.layer, Haptic.layer, ReportRoute.layer, ApplyHostAppearance.layer))
)
