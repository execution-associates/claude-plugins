import { Schema } from "effect"

// What the native layer reports about the device. On the web the platform
// is "web" and the model is the browser's user agent family.
export const DeviceInfo = Schema.Struct({
  platform: Schema.String,
  model: Schema.String,
  osVersion: Schema.String,
  isNative: Schema.Boolean
})
export type DeviceInfo = typeof DeviceInfo.Type
