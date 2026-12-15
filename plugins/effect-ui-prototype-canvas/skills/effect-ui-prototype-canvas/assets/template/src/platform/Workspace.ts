import { ApiError } from "#domain/Api"
import { Person } from "#domain/Person"
import { NewTask, Task, TaskWriteError } from "#domain/Task"
import { Thread, ThreadNotFound, ThreadSummary } from "#domain/Thread"
import { Context, Effect, Layer, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"

// Every byte the UI reads or writes goes through this service. Queries and
// Commands capture it; components never name it. It only knows URLs and
// Schemas, so the same code talks to the real backend (FetchHttpClient) or
// to the in-memory fake (MockApi): the entry module picks the HttpClient.
export class Workspace extends Context.Service<Workspace, {
  readonly threads: Effect.Effect<ReadonlyArray<ThreadSummary>, ApiError>
  thread(id: string): Effect.Effect<Thread, ThreadNotFound>
  markRead(id: string): Effect.Effect<void, ApiError>
  readonly tasks: Effect.Effect<ReadonlyArray<Task>, ApiError>
  createTask(task: NewTask): Effect.Effect<Task, TaskWriteError>
  setDone(id: string, done: boolean): Effect.Effect<Task, TaskWriteError>
  deleteTask(id: string): Effect.Effect<void, TaskWriteError>
  searchPeople(q: string): Effect.Effect<ReadonlyArray<Person>, ApiError>
}>()("app/Workspace") {
  static readonly layerHttp = Layer.effect(
    Workspace,
    Effect.gen(function*() {
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.mapRequestInput(HttpClientRequest.prependUrl("/api")),
        HttpClient.filterStatusOk
      )
      const json = <S extends Schema.Top>(schema: S) => HttpClientResponse.schemaBodyJson(schema)
      const apiError = (cause: { readonly message: string }) => new ApiError({ reason: cause.message })
      const writeError = (cause: { readonly message: string }) => new TaskWriteError({ reason: cause.message })

      return Workspace.of({
        threads: client.get("/threads").pipe(
          Effect.flatMap(json(Schema.Array(ThreadSummary))),
          Effect.mapError(apiError)
        ),
        thread: (id) =>
          client.get(`/threads/${id}`).pipe(
            Effect.flatMap(json(Thread)),
            Effect.mapError(() => new ThreadNotFound({ id }))
          ),
        markRead: (id) =>
          client.execute(HttpClientRequest.post(`/threads/${id}/read`)).pipe(
            Effect.asVoid,
            Effect.mapError(apiError)
          ),
        tasks: client.get("/tasks").pipe(
          Effect.flatMap(json(Schema.Array(Task))),
          Effect.mapError(apiError)
        ),
        createTask: (task) =>
          HttpClientRequest.post("/tasks").pipe(
            HttpClientRequest.bodyJsonUnsafe(task),
            client.execute,
            Effect.flatMap(json(Task)),
            Effect.mapError(writeError)
          ),
        setDone: (id, done) =>
          HttpClientRequest.patch(`/tasks/${id}`).pipe(
            HttpClientRequest.bodyJsonUnsafe({ done }),
            client.execute,
            Effect.flatMap(json(Task)),
            Effect.mapError(writeError)
          ),
        deleteTask: (id) =>
          client.execute(HttpClientRequest.delete(`/tasks/${id}`)).pipe(
            Effect.asVoid,
            Effect.mapError(writeError)
          ),
        searchPeople: (q) =>
          client.get("/people", { urlParams: { q } }).pipe(
            Effect.flatMap(json(Schema.Array(Person))),
            Effect.mapError(apiError)
          )
      })
    })
  )
}
