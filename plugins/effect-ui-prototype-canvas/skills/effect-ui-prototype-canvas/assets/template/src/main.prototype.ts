// The prototype's entry module. One HTML file plays two roles:
//
// - Opened directly, it's the canvas: every screen of the app, Stitch-style.
// - Loaded inside an artboard (window.__PROTO_FRAME__ set), it's the app,
//   wired to the fake API, an in-memory router and in-memory settings.
//
// Both roles provide only platform Layers. The App component is the same
// one main.app.ts mounts in the app build.
import "./prototype/prototype.css"
import { defaultSettings } from "#domain/Settings"
import { Router } from "@effect/ui"
import { BrowserHost } from "@effect/ui/html"
import { Effect, Layer } from "effect"
import { App } from "./App.ts"
import { HostBridge } from "./platform/HostBridge.ts"
import * as MockApi from "./platform/MockApi.ts"
import { Native } from "./platform/Native.ts"
import { type FrameConfig, PrototypeShell } from "./prototype/PrototypeShell.ts"
import { runSteps } from "./prototype/script.ts"
import { Specimen } from "./prototype/Specimen.ts"
import { installFrameProbe } from "./prototype/notes/probe.ts"
import { setTemplate } from "./prototype/template.ts"
import { AppRoute } from "./routes.ts"

declare global {
  interface Window {
    __PROTO_FRAME__?: FrameConfig
  }
}

// Read before anything renders: the untouched document, which each artboard
// loads as its srcdoc. In the single-file build it holds the whole app.
setTemplate("<!doctype html>\n" + document.documentElement.outerHTML)
const root = document.getElementById("app")!
const frame = window.__PROTO_FRAME__

if (frame) {
  // The simulated device's notch and home indicator.
  const style = document.documentElement.style
  for (const side of ["top", "right", "bottom", "left"] as const) style.setProperty(`--safe-${side}`, `${frame.insets[side]}px`)
}

const Main = frame?.specimen
  ? BrowserHost.mount(Specimen, { designSystem: frame.specimen, colorScheme: frame.colorScheme }, root).pipe(
    Layer.provide(HostBridge.layerFrame(frame.frameId))
  )
  : frame
  ? BrowserHost.mount(App, Router.props(AppRoute), root).pipe(
    Layer.provide([
      // A srcdoc frame has no URL to route on, so the route lives in memory.
      Router.memory({ routes: AppRoute, url: frame.path }),
      MockApi.layer(frame.scenario ?? "normal"),
      Native.layerMemory({
        settings: { ...defaultSettings, designSystem: frame.designSystem, colorScheme: frame.colorScheme },
        device: { platform: "web", model: "Prototype frame", osVersion: "n/a", isNative: false }
      }),
      HostBridge.layerFrame(frame.frameId)
    ])
  )
  : BrowserHost.mount(PrototypeShell, {}, root)

Layer.launch(Main).pipe(Effect.runFork)
if (frame?.steps && frame.steps.length > 0) void runSteps(frame.steps)
// Comments ask the frame which element sits under a tap.
if (frame) installFrameProbe()
