import { DeviceInfo } from "#domain/Device"
import { Query } from "@effect/ui"
import { Effect } from "effect"
import { Native } from "../platform/Native.ts"

export class GetDeviceInfo extends Query.Service<GetDeviceInfo>()("settings/GetDeviceInfo", {
  success: DeviceInfo,
  staleTime: "1 hour"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const native = yield* Native
      return () => native.deviceInfo
    })
  )
}
