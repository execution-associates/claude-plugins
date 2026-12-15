# Effect UI essentials

Verified against a `@effect/ui` preview build (late 2026, Effect 4.1). The
package's own `AGENTS.md` wins wherever this disagrees.

## Contents

1. Install
2. A component
3. Queries, commands, optimistic writes
4. Kit components
5. Routing
6. Testing
7. Naming
8. Sharp edges

## 1. Install

```jsonc
// package.json
"dependencies": {
  "@effect/ui": "https://pkg.pr.new/Effect-TS/ui/@effect/ui@<sha>",
  "@effect/ui-kit": "https://pkg.pr.new/Effect-TS/ui/@effect/ui-kit@<sha>",
  "effect": "4.x"
},
"devDependencies": {
  "@effect/ui-devtools": "https://pkg.pr.new/Effect-TS/ui/@effect/ui-devtools@<sha>",
  "@effect/platform-node": "4.x",   // undeclared peer of the devtools Vite plugin
  "@effect/vitest": "4.x", "vite": "^8", "vite-plugin-singlefile": "^2", "vitest": "^4", "happy-dom": "*"
},
"imports": { "#domain/*": "./src/domain/*.ts", "#queries/*": "./src/queries/*.ts", "#components/*": "./src/components/*.ts" }
```

tsconfig: `strict`, `exactOptionalPropertyTypes`, `allowImportingTsExtensions`,
`moduleResolution: NodeNext`, `lib: ["ES2023","DOM","DOM.Iterable"]`.

Vite: `base: "./"`; in dev add `DevToolsVite.plugin({ workbench: { cases: "/src/**/*.cases.ts" } })`
from `@effect/ui-devtools/node`; for the prototype build add `viteSingleFile()`.

## 2. A component

```ts
export const PeoplePageMessage = UiSchema.TaggedEnum({
  UpdatedSearch: { value: Schema.String },
  ClickedRetry: {}
})

export const PeoplePageNoDeps = Html.component({
  name: "PeoplePage",
  model: Schema.Struct({ q: Schema.String }),
  message: PeoplePageMessage,
  queries: {
    people: { query: SearchPeople, debounce: "250 millis", args: ({ model }) => ({ q: model.q.trim() }) }
  }
}).make({
  init: () => ({ q: "" }),
  update: {
    UpdatedSearch: ($, { value }) => $.evolve({ q: value }),
    ClickedRetry: ($) => $.run(RetrySearch.make({ q: $.model.q.trim() }))
  },
  view: (h, model) =>
    AsyncResult.match(h.queries.people, {
      onInitial: () => Loading(h),
      onFailure: ({ cause }) => ErrorState(h, { reason: reasonOf(cause), onRetry: PeoplePageMessage.ClickedRetry() }),
      onSuccess: ({ value, waiting }) => h.ul.attr("aria-busy", String(waiting)).children(value.map(row))
    })
})

// Pages provide their own domain Layers; the entry provides HttpClient.
export const PeoplePage = PeoplePageNoDeps.pipe(
  Component.provide(Layer.mergeAll(SearchPeople.layer, RetrySearch.layer).pipe(Layer.provide(Api.layerHttp)))
)
```

- Services are read with `yield*` inside `Effect.gen`; there is no `.asEffect()`.
- `init` may run Commands: `init: ($) => $.set({}).run(MarkRead.make({ id: $.props.id }))`.
- Children are arrays: `children: [a, b]`, never a single element where `View.Children` is expected.

## 3. Queries, commands, optimistic writes

```ts
export class ListTasks extends Query.Service<ListTasks>()("tasks/ListTasks", {
  success: Schema.Array(Task), error: ApiError, staleTime: "30 seconds", tags: [TasksTag]
}) {
  static readonly layer = this.toLayer(Effect.gen(function*() {
    const api = yield* Api
    return () => api.tasks
  }))
}

export class SetTaskDone extends Command.Service<SetTaskDone>()("tasks/SetTaskDone", {
  args: { id: Schema.String, done: Schema.Boolean },
  success: TasksPageMessage,
  invalidates: () => [TasksTag],
  optimistic: ({ done, id }) => [ListTasks.patchAll((ts) => ts.map((t) => t.id === id ? { ...t, done } : t))]
}) {
  static readonly layer = this.toLayer(Effect.gen(function*() {
    const api = yield* Api
    return ({ done, id }) => api.setDone(id, done).pipe(Effect.match({
      onSuccess: () => TasksPageMessage.SucceededSetTaskDone(),
      onFailure: (e) => TasksPageMessage.FailedSetTaskDone({ reason: e.reason })
    }))
  }))
}
```

- `staleTime` is required on `Query.Service`.
- Give list queries a typed error (`ApiError`) so a page can show an error
  state with Retry instead of failing the component.
- Retry = a silent command that invalidates: `invalidates: ({ q }) => [SearchPeople.entry({ q })]`,
  body `Effect.succeed(() => Effect.void)`.
- A command with `success` must return a message on every path (use
  `Effect.match`). Purely side-effecting commands (haptics) omit `success`.
- Settings are a query too: one save invalidates the tag and every reader
  re-renders; nobody keeps a copy in a Model.
- Toasts: any descendant of `ToastProvider` posts with
  `$.send(ToastProvider, { _tag: "RequestedAdd", toast: { id, title, type } })`.

## 4. Kit components

Headless: you draw the markup, the kit owns behaviour, focus, ARIA and
`data-*` state. Patterns that type-check:

```ts
ToggleGroup(h, {
  props: { value: [model.filter], items: filters.map(({ value }) => ({ value })) },
  onEmit: { Toggled: ({ value }) => Msg.ToggledFilter({ value }) },   // single-select emits [] on re-press: keep current
  view: (toggleGroup) => toggleGroup.root(h.div.class("segmented")).children(
    filters.map(({ label, value }) => toggleGroup.item({ element: h.button.class("segment").key(value), value }).children(label)))
})

Checkbox(h, { key: task.id, props: { checked: task.done },
  onEmit: { Toggled: ({ checked }) => Msg.ToggledTask({ id: task.id, done: checked }) },
  view: (checkbox) => checkbox.root(h.button.class("checkbox")).children(checkbox.indicator(h.span)) })

Switch(h, { props: { checked }, onToggle: ({ checked }) => Msg.ToggledHaptics({ checked }),   // view function: no key, onToggle not onEmit
  view: (parts) => parts.root(h.button.class("switch")).children(parts.thumb(h.span.class("switch-thumb"))) })

Drawer(h, {                                   // bottom sheet
  props: { open: model.sheetOpen, virtualKeyboard: true },
  onEmit: { RequestedClose: () => Msg.RequestedCloseSheet(), RequestedOpen: () => undefined,
            Settled: () => undefined, Snapped: () => undefined },        // every event must be mapped
  view: (drawer) => h.div(drawer.portal(h.dialog.class("sheet"))?.children(   // portal is undefined while closed: wrap it
    drawer.backdrop(h.div.class("sheet-backdrop")),
    drawer.viewport(h.div.class("sheet-viewport")).children(
      drawer.popup(h.div.class("sheet-popup")).children(drawer.content(h.div).children(/* form */)))))
})

AlertDialog(h, { props: { open: model.deleting !== null },
  onEmit: { RequestedClose: () => Msg.RequestedCloseDelete(), RequestedOpen: () => undefined, Settled: () => undefined },
  view: (d) => h.div(d.portal(h.dialog.class("alert"))?.children(d.popup(h.div).children(
    d.title(h.h2).children("Delete this task?"), d.close(h.button).children("Keep")))) })

VirtualList(h, { props: { count: rows.length, itemSize: 84 },
  view: (list) => list.viewport(h.div.class("scroller")).children(list.list(h.ul).children(
    list.items.map((i) => list.item({ element: h.li.key(rows[i]!.id), index: i }).children(/* row */)))) })
```

Style hooks: `data-pressed`, `data-checked`, `data-invalid`, `data-open`,
`data-starting-style` / `data-ending-style` (enter/exit transitions),
`data-swiping`, `--drawer-swipe-movement-y`, `--drawer-swipe-progress`,
`--drawer-keyboard-inset`.

## 5. Routing

```ts
export const AppRoute = Route.union({
  Inbox: Route.make("/"),
  Thread: Route.make("/inbox/:id", { params: { id: Schema.String } }),
  Settings: Route.make("/settings"),
  NotFound: Route.make("/*")
})
```

Root keeps `route` in its Model, initialised from `Router.props(AppRoute)` and
updated by `Router.subscription(AppRoute, model.route, (route) => Msg.ChangedRoute({ route }))`.
Routers: `BrowserRouter.layerHash` for static hosting and native wrappers (Capacitor),
`Router.memory({ routes, url })` for srcdoc frames and tests. Build links and
pushes from route values (`AppRoute.Thread({ params: { id } })`), never strings.

## 6. Testing

```ts
const story = yield* Story.make(NewTaskFormNoDeps, {})
story.send(Msg.SubmittedForm())                       // commands are recorded, not run
story.resolve(CreateTask, Msg.SucceededCreateTask({ task })).emitted(Events.Created({ task }))
```

`Case.make(Component, { empty: {...}, invalid: { messages: [...] } })` in
`*.cases.ts` names states for Play tests and the dev workbench.

## 7. Naming (from the package guide)

Messages are past-tense facts with the cause first (`ClickedAdd`,
`UpdatedTitle`, `SucceededDeleteTask`); commands are imperatives
(`DeleteTask`); a parent's message for a child event names the child
(`RequestedCloseSheet`). No `Set*` messages, no no-op messages.

## 8. Sharp edges

| Symptom | Cause | Fix |
| --- | --- | --- |
| A mount's requirements are `any`; `Effect.runFork(Layer.launch(...))` won't type-check | A view function typed a parameter as `View.Children<M>` (erases requirements) | Make it a generic: `<M, C extends View.Children<M>, A extends View.Children<M> = []>` |
| `InvalidUrl` on every request inside a prototype frame | srcdoc iframes have no base URL | The fake `HttpClient` prepends its own origin |
| `vite build` can't find `@effect/platform-node` | Undeclared peer of the devtools plugin | Add it as a dev dependency |
| `onEmit` refused with "missing properties" | Every event must be mapped | Map unused ones to `() => undefined` |
| Drawer/dialog `view` refused: `undefined` not assignable | `portal(...)` is `undefined` while closed | `h.div(drawer.portal(...)?.children(...))` |
| `Component.noop` refused from a command with `success` | Success commands must send a message | Add a fact message and `Effect.match` |
| Toast stack renders in the top-left corner | The viewport is a popover with UA `inset: 0; margin: auto` | Set `top`, `right`, `bottom`, `left` explicitly |
| Empty field shows "required" before the user did anything | Validation `mode: "onBlur"` and focus moved | `mode: "onSubmit"` |
| `filterMap` type error on Stream | v4 `filterMap` takes `Result`, not `Option` | `Stream.map(f)`, `Stream.filter(Option.isSome)`, `Stream.map(o => o.value)` |
| `queue.offerUnsafe` missing | It's a module function | `Queue.offerUnsafe(queue, value)` |
