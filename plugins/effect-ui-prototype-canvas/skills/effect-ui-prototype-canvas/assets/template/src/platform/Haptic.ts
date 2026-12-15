import { Command } from "@effect/ui"
import { Effect, Schema } from "effect"
import { Native } from "./Native.ts"

// A silent Command (no `success`), so any component can issue it next to
// its real work: `$.run(SaveThing.make(...), Haptic.make({ kind: "tap" }))`.
// On the web and in tests the Native layer makes it a no-op.
export class Haptic extends Command.Service<Haptic>()("platform/Haptic", {
  args: { kind: Schema.Literals(["tap", "select", "success", "warning"]) }
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const native = yield* Native
      return ({ kind }) => native.haptic(kind)
    })
  )
}
