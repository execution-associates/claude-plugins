import { Effect, Layer, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import * as fixtures from "./fixtures.ts"

// A fake backend behind the real HttpClient interface. The app's services
// can't tell it from the network: they build the same requests and decode
// the same JSON. Swap it for FetchHttpClient and nothing else changes.

// What the fake should pretend. The prototype shell lets reviewers flip
// these to see loading, empty and error states without touching code.
export const Scenario = Schema.Literals(["normal", "slow", "empty", "failing", "loading"])
export type Scenario = typeof Scenario.Type

export const scenarios: ReadonlyArray<{ readonly id: Scenario; readonly label: string }> = [
  { id: "normal", label: "Normal" },
  { id: "slow", label: "Slow 3G" },
  { id: "empty", label: "Empty" },
  { id: "failing", label: "Errors" },
  { id: "loading", label: "Loading" }
]

// "loading" never answers, to pin a screen in its loading state.
const latency: Record<Scenario, number> = { normal: 250, slow: 2200, empty: 250, failing: 400, loading: 1e9 }

const json = (body: unknown, status = 200) => Response.json(body, { status })

export const layer = (scenario: Scenario = "normal") =>
  Layer.sync(HttpClient.HttpClient, () => {
    // Writes go to this copy, so a session can add and delete tasks; a
    // reload starts over.
    const empty = scenario === "empty"
    const threads = new Map(empty ? [] : fixtures.threads.map((t) => [t.id, { ...t }]))
    const tasks = new Map(empty ? [] : fixtures.tasks.map((t) => [t.id, { ...t }]))
    let nextTask = tasks.size + 1

    const route = (method: string, path: string, url: URL, body: unknown): Response => {
      if (scenario === "failing") return json({ error: "Service unavailable" }, 503)
      let m: RegExpMatchArray | null
      if (method === "GET" && path === "/api/threads") {
        return json([...threads.values()].map(({ messages: _, ...summary }) => summary))
      }
      if (method === "GET" && (m = path.match(/^\/api\/threads\/([^/]+)$/))) {
        const thread = threads.get(m[1]!)
        return thread ? json(thread) : json({ error: "Not found" }, 404)
      }
      if (method === "POST" && (m = path.match(/^\/api\/threads\/([^/]+)\/read$/))) {
        const thread = threads.get(m[1]!)
        if (thread) thread.unread = false
        return json({})
      }
      if (method === "GET" && path === "/api/tasks") return json([...tasks.values()])
      if (method === "POST" && path === "/api/tasks") {
        const input = body as { title: string; notes: string; priority: "low" | "normal" | "high" }
        if (input.title.toLowerCase().includes("fail")) return json({ error: "Rejected" }, 422)
        const task = { id: `k${nextTask++}`, done: false, ...input }
        tasks.set(task.id, task)
        return json(task, 201)
      }
      if (method === "PATCH" && (m = path.match(/^\/api\/tasks\/([^/]+)$/))) {
        const task = tasks.get(m[1]!)
        if (!task) return json({ error: "Not found" }, 404)
        Object.assign(task, body as object)
        return json(task)
      }
      if (method === "DELETE" && (m = path.match(/^\/api\/tasks\/([^/]+)$/))) {
        tasks.delete(m[1]!)
        return json({})
      }
      if (method === "GET" && path === "/api/people") {
        if (empty) return json([])
        const q = (url.searchParams.get("q") ?? "").toLowerCase()
        return json(fixtures.people.filter((p) => `${p.name} ${p.role} ${p.team}`.toLowerCase().includes(q)))
      }
      return json({ error: `No route for ${method} ${path}` }, 404)
    }

    return HttpClient.make((request, url) =>
      Effect.gen(function*() {
        yield* Effect.sleep(latency[scenario])
        const body = request.body._tag === "Uint8Array"
          ? JSON.parse(new TextDecoder().decode(request.body.body))
          : undefined
        return HttpClientResponse.fromWeb(request, route(request.method, url.pathname, url, body))
      })
    ).pipe(
      // Requests are relative ("/api/..."). A srcdoc frame or a file has no
      // base URL to resolve them against, so the fake gives itself an origin.
      HttpClient.mapRequest(HttpClientRequest.prependUrl("https://mock.invalid"))
    )
  })
