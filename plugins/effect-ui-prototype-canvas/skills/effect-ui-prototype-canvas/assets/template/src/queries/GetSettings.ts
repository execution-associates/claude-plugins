import { Settings, SettingsTag } from "#domain/Settings"
import { Query } from "@effect/ui"
import { Effect } from "effect"
import { Native } from "../platform/Native.ts"

// Settings are the user's, persisted on the device. They are read as a
// query, so the Model never holds a copy: a save invalidates the tag and
// every reader re-renders with the stored value.
export class GetSettings extends Query.Service<GetSettings>()("settings/GetSettings", {
  success: Settings,
  staleTime: "1 hour",
  tags: [SettingsTag]
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const native = yield* Native
      return () => native.loadSettings
    })
  )
}
