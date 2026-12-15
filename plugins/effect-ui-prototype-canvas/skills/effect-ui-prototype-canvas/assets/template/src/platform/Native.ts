import type { DeviceInfo } from "#domain/Device"
import { defaultSettings, Settings } from "#domain/Settings"
import { Effect, Layer, Schema } from "effect"
import { Context } from "effect"

// What the app needs from the device, as one service. Components never touch
// a device API: Commands and Queries capture this service, and the entry
// module picks the implementation. That keeps every component runnable in a
// browser, a prototype frame and a test, and makes a native wrapper (such as
// Capacitor) one more Layer here rather than a change to any component.
export type HapticKind = "tap" | "select" | "success" | "warning"

export class Native extends Context.Service<Native, {
  haptic(kind: HapticKind): Effect.Effect<void>
  readonly deviceInfo: Effect.Effect<DeviceInfo>
  readonly loadSettings: Effect.Effect<Settings>
  saveSettings(settings: Settings): Effect.Effect<void>
}>()("app/Native") {
  // A plain browser: settings in localStorage, haptics as vibration where the
  // browser has it. Storage can throw (private mode, a sandboxed frame), so
  // every call is quiet and falls back to the defaults.
  static readonly layerBrowser = Layer.sync(Native, () => {
    const key = "settings"
    const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Settings))
    // The service keeps the haptics preference so callers don't have to
    // thread it through every Command.
    let hapticsOn = defaultSettings.haptics
    const pattern: Record<HapticKind, number | Array<number>> = { tap: 8, select: 5, success: [10, 40, 10], warning: [30, 50, 30] }
    const read = () => {
      try {
        return localStorage.getItem(key)
      } catch {
        return null
      }
    }
    return Native.of({
      haptic: (kind) =>
        Effect.sync(() => {
          if (hapticsOn && typeof navigator.vibrate === "function") navigator.vibrate(pattern[kind])
        }),
      deviceInfo: Effect.sync(() => ({
        platform: "web",
        model: navigator.userAgent.split(") ")[0]?.split("(")[1] ?? "Browser",
        osVersion: "n/a",
        isNative: false
      })),
      loadSettings: Effect.sync(() => {
        const value = read()
        const settings = value === null ? defaultSettings : decode(value).pipe((o) => o._tag === "Some" ? o.value : defaultSettings)
        hapticsOn = settings.haptics
        return settings
      }),
      saveSettings: (settings) =>
        Effect.sync(() => {
          hapticsOn = settings.haptics
          try {
            localStorage.setItem(key, JSON.stringify(settings))
          } catch {
            // Not persisted; the session keeps it.
          }
        })
    })
  })

  // For prototype frames and tests: nothing persists, nothing buzzes, and
  // the device is whatever the frame says it is.
  static readonly layerMemory = (options: { readonly settings?: Settings; readonly device?: DeviceInfo } = {}) =>
    Layer.sync(Native, () => {
      let settings = options.settings ?? defaultSettings
      return Native.of({
        haptic: () => Effect.void,
        deviceInfo: Effect.succeed(options.device ?? { platform: "web", model: "Prototype frame", osVersion: "n/a", isNative: false }),
        loadSettings: Effect.sync(() => settings),
        saveSettings: (next) => Effect.sync(() => { settings = next })
      })
    })
}
