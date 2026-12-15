# The mock API and the one swap point

## Layers by entry module

| Layer | Canvas frame (`main.prototype.ts`) | Real app (`main.app.ts`) |
| --- | --- | --- |
| Router | `Router.memory({ routes, url: frame.path })` | `BrowserRouter.layerHash({ routes })` |
| HttpClient | `MockApi.layer(frame.scenario)` | `FetchHttpClient` + base URL if `VITE_API_URL`, else `MockApi.layer("normal")` |
| Native (haptics, prefs, device) | in-memory | `Native.layerBrowser` (localStorage, vibration), or a native wrapper's Layer |
| HostBridge | listens to the shell over postMessage | no-op |

Everything else (pages, queries, commands, the `Api` service) is identical.

## The service only knows URLs and Schemas

```ts
export class Api extends Context.Service<Api, {
  readonly tasks: Effect.Effect<ReadonlyArray<Task>, ApiError>
  createTask(task: NewTask): Effect.Effect<Task, TaskWriteError>
}>()("app/Api") {
  static readonly layerHttp = Layer.effect(Api, Effect.gen(function*() {
    const client = (yield* HttpClient.HttpClient).pipe(
      HttpClient.mapRequestInput(HttpClientRequest.prependUrl("/api")),
      HttpClient.filterStatusOk)
    return Api.of({
      tasks: client.get("/tasks").pipe(
        Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Array(Task))),
        Effect.mapError((e) => new ApiError({ reason: e.message }))),
      createTask: (task) => HttpClientRequest.post("/tasks").pipe(
        HttpClientRequest.bodyJsonUnsafe(task), client.execute,
        Effect.flatMap(HttpClientResponse.schemaBodyJson(Task)),
        Effect.mapError((e) => new TaskWriteError({ reason: e.message })))
    })
  }))
}
```

## The fake

```ts
export const Scenario = Schema.Literals(["normal", "slow", "empty", "failing", "loading"])
const latency = { normal: 250, slow: 2200, empty: 250, failing: 400, loading: 1e9 }

export const layer = (scenario = "normal") => Layer.sync(HttpClient.HttpClient, () => {
  const tasks = new Map(scenario === "empty" ? [] : fixtures.tasks.map((t) => [t.id, { ...t }]))
  const route = (method: string, path: string, url: URL, body: unknown): Response => {
    if (scenario === "failing") return Response.json({ error: "Service unavailable" }, { status: 503 })
    if (method === "GET" && path === "/api/tasks") return Response.json([...tasks.values()])
    // ... one branch per endpoint; return 404 for anything else
  }
  return HttpClient.make((request, url) => Effect.gen(function*() {
    yield* Effect.sleep(latency[scenario])
    const body = request.body._tag === "Uint8Array" ? JSON.parse(new TextDecoder().decode(request.body.body)) : undefined
    return HttpClientResponse.fromWeb(request, route(request.method, url.pathname, url, body))
  })).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("https://mock.invalid")))
})
```

- Writes mutate the in-memory copy, so a session can add and delete; a reload
  starts over.
- Add a deliberate failure path (for example, a title containing "fail" is
  rejected with 422) so error toasts and rollbacks can be demonstrated.
- Keep fixtures deterministic (fixed "now", seeded names) so screenshots and
  reviews are stable.
