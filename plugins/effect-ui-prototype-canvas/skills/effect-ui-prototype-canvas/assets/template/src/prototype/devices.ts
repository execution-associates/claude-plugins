import { Schema } from "effect"

// Viewport sizes and safe-area insets in CSS pixels, portrait first. The
// frame is a real iframe at this size, so media queries, `dvh` and
// `env()`-style insets behave as they would on the device.
export const DeviceId = Schema.Literals(["iphone", "iphone-se", "android", "ipad", "desktop", "sheet"])
export type DeviceId = typeof DeviceId.Type

export interface Insets {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

export interface Device {
  readonly id: DeviceId
  readonly label: string
  readonly width: number
  readonly height: number
  readonly portrait: Insets
  readonly landscape: Insets
  readonly radius: number
  readonly cutout: "island" | "punch" | "none"
  readonly rotates: boolean
}

const none: Insets = { top: 0, right: 0, bottom: 0, left: 0 }

export const devices: ReadonlyArray<Device> = [
  {
    id: "iphone", label: "iPhone 17 Pro", width: 402, height: 874,
    portrait: { top: 62, right: 0, bottom: 34, left: 0 }, landscape: { top: 0, right: 62, bottom: 21, left: 62 },
    radius: 56, cutout: "island", rotates: true
  },
  {
    id: "iphone-se", label: "iPhone SE", width: 375, height: 667,
    portrait: { top: 20, right: 0, bottom: 0, left: 0 }, landscape: none,
    radius: 0, cutout: "none", rotates: true
  },
  {
    id: "android", label: "Pixel 10", width: 412, height: 915,
    portrait: { top: 32, right: 0, bottom: 24, left: 0 }, landscape: { top: 0, right: 0, bottom: 24, left: 32 },
    radius: 38, cutout: "punch", rotates: true
  },
  {
    id: "ipad", label: "iPad mini", width: 744, height: 1133,
    portrait: { top: 24, right: 0, bottom: 20, left: 0 }, landscape: { top: 24, right: 0, bottom: 20, left: 0 },
    radius: 22, cutout: "none", rotates: true
  },
  {
    id: "desktop", label: "Desktop", width: 1280, height: 800,
    portrait: none, landscape: none, radius: 10, cutout: "none", rotates: false
  },
  // Not a device: the page a design-system specimen is drawn on.
  {
    id: "sheet", label: "Specimen", width: 560, height: 1460,
    portrait: none, landscape: none, radius: 18, cutout: "none", rotates: false
  }
]

export const deviceById = (id: DeviceId): Device => devices.find((d) => d.id === id) ?? devices[0]!
