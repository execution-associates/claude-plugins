import { Query } from "@effect/ui"
import { Schema } from "effect"

// The design systems the app can wear. Each is a set of CSS tokens in
// src/styles/ds-*.css; the markup never changes between them.
export const DesignSystemId = Schema.Literals(["soft", "bold", "editorial"])
export type DesignSystemId = typeof DesignSystemId.Type

export const designSystems: ReadonlyArray<{
  readonly id: DesignSystemId
  readonly label: string
  readonly blurb: string
}> = [
  { id: "soft", label: "Soft", blurb: "Rounded, translucent, system type" },
  { id: "bold", label: "Bold", blurb: "Tonal fills, pills, big type" },
  { id: "editorial", label: "Editorial", blurb: "Hairlines, square, serif + mono" }
]

export const ColorScheme = Schema.Literals(["system", "light", "dark"])
export type ColorScheme = typeof ColorScheme.Type

export const Settings = Schema.Struct({
  designSystem: DesignSystemId,
  colorScheme: ColorScheme,
  haptics: Schema.Boolean,
  compact: Schema.Boolean
})
export type Settings = typeof Settings.Type

export const defaultSettings: Settings = {
  designSystem: "soft",
  colorScheme: "system",
  haptics: true,
  compact: false
}

export const SettingsTag = Query.Tag("settings")
