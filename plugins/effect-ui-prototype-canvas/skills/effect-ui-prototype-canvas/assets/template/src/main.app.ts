// The app's entry module: any static host, or a native wrapper. It
// provides only platform Layers. Which backend is the one decision here:
// with VITE_API_URL set it's the real API over fetch, without it the
// in-memory fake. No component knows which.
import { Router } from "@effect/ui"
import { BrowserHost, BrowserRouter } from "@effect/ui/html"
import { Effect, Layer } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { App } from "./App.ts"
import { HostBridge } from "./platform/HostBridge.ts"
import * as MockApi from "./platform/MockApi.ts"
import { Native } from "./platform/Native.ts"
import { AppRoute } from "./routes.ts"

const apiUrl = import.meta.env.VITE_API_URL as string | undefined

const Http = apiUrl
  ? Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function*() {
      return (yield* HttpClient.HttpClient).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl(apiUrl)))
    })
  ).pipe(Layer.provide(FetchHttpClient.layer))
  : MockApi.layer("normal")

const Main = Layer.suspend(() =>
  BrowserHost.mount(App, Router.props(AppRoute), document.getElementById("app")!)
).pipe(
  Layer.provide([
    // Hash routes: a native wrapper serves from its own scheme and a static
    // host has no rewrites, so the path stays "/" and the route lives in #.
    BrowserRouter.layerHash({ routes: AppRoute }),
    Http,
    Native.layerBrowser,
    HostBridge.layerNone
  ])
)

Layer.launch(Main).pipe(Effect.runFork)
