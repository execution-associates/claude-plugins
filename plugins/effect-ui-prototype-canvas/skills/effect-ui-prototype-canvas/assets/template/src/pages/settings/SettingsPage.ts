import { ColorScheme, defaultSettings, Settings, SettingsTag } from "#domain/Settings"
import { GetDeviceInfo } from "#queries/GetDeviceInfo"
import { GetSettings } from "#queries/GetSettings"
import { Command, Component, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Switch, ToggleGroup } from "@effect/ui-kit"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Screen, Section } from "#components/Screen"
import { Haptic } from "../../platform/Haptic.ts"
import { Native } from "../../platform/Native.ts"

export const SettingsPageMessage = UiSchema.TaggedEnum({
  ToggledColorScheme: { value: Schema.Array(Schema.String) },
  ToggledHaptics: { checked: Schema.Boolean },
  ToggledCompact: { checked: Schema.Boolean },
  ClickedTestHaptic: {}
})

// Saving invalidates the settings tag; the root reads the same query, so
// the whole app re-themes from one write. No component keeps a copy.
export class SaveSettings extends Command.Service<SaveSettings>()("settings/SaveSettings", {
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

const colorSchemes: ReadonlyArray<{ readonly value: ColorScheme; readonly label: string }> = [
  { value: "system", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" }
]

const patterns: ReadonlyArray<readonly [string, string]> = [
  ["Inbox", "Query + VirtualList, list/detail that becomes a split view at 768px, mark-as-read via invalidation"],
  ["Tasks", "Optimistic Commands, bottom-sheet Drawer with a validated form, AlertDialog confirm, toasts"],
  ["People", "Debounced query driven by the Model, stale results kept while loading, Avatar fallback"],
  ["Settings", "Settings as a query, one write updates the whole app, native bridge as an Effect service"]
]

export const SettingsPageNoDeps = Html.component({
  name: "SettingsPage",
  model: Schema.Struct({}),
  message: SettingsPageMessage,
  queries: {
    settings: { query: GetSettings, args: () => ({}) },
    device: { query: GetDeviceInfo, args: () => ({}) }
  }
}).make({
  init: () => ({}),
  update: ($, message) => {
    const current = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value : defaultSettings
    const save = (patch: Partial<Settings>) =>
      $.run(SaveSettings.make({ settings: { ...current, ...patch } })).run(Haptic.make({ kind: "select" }))
    return SettingsPageMessage.match(message, {
      ToggledColorScheme: ({ value }) => {
        const scheme = ColorScheme.literals.find((c) => c === value[0])
        return scheme === undefined ? $.model : save({ colorScheme: scheme })
      },
      ToggledHaptics: ({ checked }) => save({ haptics: checked }),
      ToggledCompact: ({ checked }) => save({ compact: checked }),
      ClickedTestHaptic: () => $.run(Haptic.make({ kind: "success" }))
    })
  },
  view: (h) => {
    const settings = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value : defaultSettings

    const settingSwitch = (label: string, hint: string, checked: boolean, onToggle: (checked: boolean) => typeof SettingsPageMessage.Type) =>
      Switch(h, {
        props: { checked },
        onToggle: ({ checked }) => onToggle(checked),
        view: (parts) =>
          h.label.class("setting").children(
            h.span.class("setting-text").children(
              h.span.class("setting-label").children(label),
              h.span.class("setting-hint").children(hint)
            ),
            parts.root(h.button.class("switch")).children(parts.thumb(h.span.class("switch-thumb")))
          )
      })

    return Screen(h, {
      title: "Settings",
      children: [
        Section(h, {
          title: "Appearance",
          children: [
            ToggleGroup(h, {
              key: "scheme",
              props: { value: [settings.colorScheme], items: colorSchemes.map(({ value }) => ({ value })) },
              onEmit: { Toggled: ({ value }) => SettingsPageMessage.ToggledColorScheme({ value }) },
              view: (toggleGroup) =>
                toggleGroup.root(h.div.class("segmented").attr("aria-label", "Color scheme")).children(
                  colorSchemes.map(({ label, value }) =>
                    toggleGroup.item({ element: h.button.class("segment").key(value), value }).children(label)
                  )
                )
            }),
            settingSwitch("Compact rows", "Tighter lists for more on screen", settings.compact, (checked) =>
              SettingsPageMessage.ToggledCompact({ checked }))
          ]
        }),
        Section(h, {
          title: "Feedback",
          footer: "Haptics vibrate where the browser supports it.",
          children: [
            settingSwitch("Haptics", "A light tap on toggles and saves", settings.haptics, (checked) =>
              SettingsPageMessage.ToggledHaptics({ checked })),
            h.button.class("button").attr("type", "button").on("click", SettingsPageMessage.ClickedTestHaptic())
              .children("Test haptic")
          ]
        }),
        Section(h, {
          title: "Device",
          children: [
            AsyncResult.match(h.queries.device, {
              onInitial: () => h.p.class("setting-hint").children("Reading device…"),
              onFailure: () => h.p.class("setting-hint").children("Device info unavailable."),
              onSuccess: ({ value }) =>
                h.dl.class("facts").children(
                  h.dt("Platform"), h.dd(value.isNative ? `${value.platform} (native)` : value.platform),
                  h.dt("Model"), h.dd(value.model),
                  h.dt("OS"), h.dd(value.osVersion)
                )
            })
          ]
        }),
        Section(h, {
          title: "Patterns in this app",
          children: [
            h.dl.class("facts patterns").children(
              patterns.flatMap(([name, what]) => [h.dt.key(`${name}-t`).children(name), h.dd.key(`${name}-d`).children(what)])
            )
          ]
        })
      ]
    })
  }
})

export const SettingsPage = SettingsPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(GetSettings.layer, GetDeviceInfo.layer, SaveSettings.layer)
  )
)
