import { type Task, TaskFilter, TasksTag } from "#domain/Task"
import { ListTasks } from "#queries/ListTasks"
import { Command, Component, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { AlertDialog, Checkbox, Drawer, ToastProvider, ToggleGroup } from "@effect/ui-kit"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Icon } from "#components/Icon"
import { reasonOf } from "#components/reason"
import { EmptyState, ErrorState, Loading, Screen } from "#components/Screen"
import { Haptic } from "../../platform/Haptic.ts"
import { Workspace } from "../../platform/Workspace.ts"
import { NewTaskForm } from "./NewTaskForm.ts"

export const TasksPageMessage = UiSchema.TaggedEnum({
  ToggledFilter: { value: Schema.Array(Schema.String) },
  ToggledTask: { id: Schema.String, done: Schema.Boolean },
  SucceededSetTaskDone: {},
  FailedSetTaskDone: { reason: Schema.String },
  ClickedAdd: {},
  RequestedCloseSheet: {},
  CreatedTask: { title: Schema.String },
  CancelledNewTask: {},
  ClickedDelete: { id: Schema.String },
  RequestedCloseDeleteDialog: {},
  ClickedConfirmDelete: {},
  SucceededDeleteTask: { title: Schema.String },
  FailedDeleteTask: { reason: Schema.String },
  ClickedRetry: {}
})

// Optimistic: the patch flips the checkbox in the cached list the moment
// the Command is issued. If the write fails the patch is dropped, the list
// refetches, and the box flips back on its own.
export class SetTaskDone extends Command.Service<SetTaskDone>()("tasks/SetTaskDone", {
  args: { id: Schema.String, done: Schema.Boolean },
  success: TasksPageMessage,
  invalidates: () => [TasksTag],
  optimistic: ({ done, id }) => [
    ListTasks.patchAll((tasks) => tasks.map((task) => task.id === id ? { ...task, done } : task))
  ]
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const ws = yield* Workspace
      return ({ done, id }) =>
        ws.setDone(id, done).pipe(
          Effect.match({
            onSuccess: () => TasksPageMessage.SucceededSetTaskDone(),
            onFailure: (error) => TasksPageMessage.FailedSetTaskDone({ reason: error.reason })
          })
        )
    })
  )
}

export class DeleteTask extends Command.Service<DeleteTask>()("tasks/DeleteTask", {
  args: { id: Schema.String, title: Schema.String },
  success: TasksPageMessage,
  invalidates: () => [TasksTag],
  optimistic: ({ id }) => [ListTasks.patchAll((tasks) => tasks.filter((task) => task.id !== id))]
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const ws = yield* Workspace
      return ({ id, title }) =>
        ws.deleteTask(id).pipe(
          Effect.match({
            onSuccess: () => TasksPageMessage.SucceededDeleteTask({ title }),
            onFailure: (error) => TasksPageMessage.FailedDeleteTask({ reason: error.reason })
          })
        )
    })
  )
}

export class RefreshTasks extends Command.Service<RefreshTasks>()("tasks/RefreshTasks", {
  invalidates: () => [TasksTag]
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void))
}

const filters: ReadonlyArray<{ readonly value: TaskFilter; readonly label: string }> = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "done", label: "Done" }
]

const toast = (title: string, type: "success" | "error") => ({
  _tag: "RequestedAdd" as const,
  toast: { id: `${type}-${title}-${Math.random().toString(36).slice(2, 7)}`, title, type }
})

export const TasksPageNoDeps = Html.component({
  name: "TasksPage",
  model: Schema.Struct({
    filter: TaskFilter,
    sheetOpen: Schema.Boolean,
    // Bumped on every open, as the form's key: a fresh form each time.
    drafts: Schema.Number,
    deleting: Schema.NullOr(Schema.Struct({ id: Schema.String, title: Schema.String }))
  }),
  message: TasksPageMessage,
  queries: { tasks: { query: ListTasks, args: () => ({}) } },
  restore: (model) => ({ ...model, sheetOpen: false, deleting: null })
}).make({
  init: () => ({ filter: "all" as TaskFilter, sheetOpen: false, drafts: 0, deleting: null }),
  update: {
    ToggledFilter: ($, { value }) => {
      const next = filters.find((f) => f.value === value[0])
      return next === undefined ? $.model : $.evolve({ filter: next.value }).run(Haptic.make({ kind: "select" }))
    },
    ToggledTask: ($, { done, id }) =>
      $.run(SetTaskDone.make({ id, done })).run(Haptic.make({ kind: done ? "success" : "tap" })),
    // The refetch from `invalidates` already shows the stored value.
    SucceededSetTaskDone: ($) => $.model,
    FailedSetTaskDone: ($, { reason }) => $.send(ToastProvider, toast(`Couldn't update: ${reason}`, "error")),
    ClickedAdd: ($) => $.evolve({ sheetOpen: true, drafts: (n) => n + 1 }).run(Haptic.make({ kind: "tap" })),
    RequestedCloseSheet: ($) => $.evolve({ sheetOpen: false }),
    CancelledNewTask: ($) => $.evolve({ sheetOpen: false }),
    CreatedTask: ($, { title }) =>
      $.evolve({ sheetOpen: false }).send(ToastProvider, toast(`Added “${title}”`, "success"))
        .run(Haptic.make({ kind: "success" })),
    ClickedDelete: ($, { id }) => {
      const task = AsyncResult.isSuccess($.queries.tasks) ? $.queries.tasks.value.find((t) => t.id === id) : undefined
      return task === undefined ? $.model : $.evolve({ deleting: { id, title: task.title } }).run(Haptic.make({ kind: "warning" }))
    },
    RequestedCloseDeleteDialog: ($) => $.evolve({ deleting: null }),
    ClickedConfirmDelete: ($) =>
      $.model.deleting === null ? $.model : $.evolve({ deleting: null }).run(DeleteTask.make($.model.deleting)),
    SucceededDeleteTask: ($, { title }) => $.send(ToastProvider, toast(`Deleted “${title}”`, "success")),
    FailedDeleteTask: ($, { reason }) => $.send(ToastProvider, toast(`Couldn't delete: ${reason}`, "error")),
    ClickedRetry: ($) => $.run(RefreshTasks.make())
  },
  view: (h, model) => {
    const row = (task: Task) =>
      h.li.class("row task-row", task.done && "is-done").key(task.id).attr("data-priority", task.priority).children(
        Checkbox(h, {
          key: task.id,
          props: { checked: task.done },
          onEmit: { Toggled: ({ checked }) => TasksPageMessage.ToggledTask({ id: task.id, done: checked }) },
          view: (checkbox) =>
            h.label.class("task-check").children(
              checkbox.root(h.button.class("checkbox")).children(
                checkbox.indicator(h.span.class("checkbox-indicator")).children(Icon(h, "check"))
              ),
              h.span.class("row-main").children(
                h.span.class("row-title").children(task.title),
                task.notes !== "" && h.span.class("row-preview").children(task.notes)
              )
            )
        }),
        h.span.class("priority-badge").children(task.priority),
        h.button.class("icon-button").attrs({ type: "button", "aria-label": `Delete ${task.title}` })
          .on("click", TasksPageMessage.ClickedDelete({ id: task.id })).children(Icon(h, "trash"))
      )

    const body = AsyncResult.match(h.queries.tasks, {
      onInitial: () => Loading(h, "Loading tasks"),
      onFailure: ({ cause }) =>
        ErrorState(h, { title: "Couldn't load tasks", reason: reasonOf(cause), onRetry: TasksPageMessage.ClickedRetry() }),
      onSuccess: ({ value }) => {
        const shown = value.filter((t) => model.filter === "all" || (model.filter === "done") === t.done)
        return shown.length === 0
          ? EmptyState(h, {
            title: value.length === 0 ? "Nothing to do" : "Nothing here",
            body: value.length === 0 ? "Add a task with the + button." : "Try another filter.",
            action: value.length === 0 ? { label: "Add a task", onPress: TasksPageMessage.ClickedAdd() } : undefined
          })
          : h.ul.class("rows card-list").children(shown.map(row))
      }
    })

    const open = AsyncResult.isSuccess(h.queries.tasks) ? h.queries.tasks.value.filter((t) => !t.done).length : 0

    return h.div.class("page").children(
      Screen(h, {
        title: "Tasks",
        subtitle: AsyncResult.isSuccess(h.queries.tasks) ? `${open} open` : undefined,
        actions: [
          h.button.class("icon-button").attrs({ type: "button", "aria-label": "New task" })
            .on("click", TasksPageMessage.ClickedAdd()).children(Icon(h, "plus"))
        ],
        children: [
          ToggleGroup(h, {
            props: { value: [model.filter], items: filters.map(({ value }) => ({ value })) },
            onEmit: { Toggled: ({ value }) => TasksPageMessage.ToggledFilter({ value }) },
            view: (toggleGroup) =>
              toggleGroup.root(h.div.class("segmented").attr("aria-label", "Filter")).children(
                filters.map(({ label, value }) =>
                  toggleGroup.item({ element: h.button.class("segment").key(value), value }).children(label)
                )
              )
          }),
          body
        ]
      }),
      h.button.class("fab").attrs({ type: "button", "aria-label": "New task" })
        .on("click", TasksPageMessage.ClickedAdd()).children(Icon(h, "plus")),
      // A bottom sheet: swipe down or tap the backdrop to dismiss. Its open
      // state is the page's; the Drawer only asks to close.
      // `virtualKeyboard`: the sheet rides above the software keyboard (it
      // publishes --drawer-keyboard-inset) and scrolls the focused field into
      // view. Without it, iOS puts the keyboard over the form.
      Drawer(h, {
        props: { open: model.sheetOpen, virtualKeyboard: true },
        onEmit: {
          RequestedClose: () => TasksPageMessage.RequestedCloseSheet(),
          RequestedOpen: () => undefined,
          Settled: () => undefined,
          Snapped: () => undefined
        },
        view: (drawer) =>
          h.div.class("sheet-host").children(drawer.portal(h.dialog.class("sheet"))?.children(
            drawer.backdrop(h.div.class("sheet-backdrop")),
            drawer.viewport(h.div.class("sheet-viewport")).children(
              drawer.popup(h.div.class("sheet-popup")).children(
                h.div.class("sheet-handle").attr("aria-hidden", "true"),
                drawer.content(h.div.class("sheet-content")).children(
                  h.h2.class("sheet-title").children("New task"),
                  model.sheetOpen &&
                    NewTaskForm(h, {
                      key: String(model.drafts),
                      onEmit: {
                        Created: ({ task }) => TasksPageMessage.CreatedTask({ title: task.title }),
                        Cancelled: () => TasksPageMessage.CancelledNewTask()
                      }
                    })
                )
              )
            )
          ))
      }),
      AlertDialog(h, {
        props: { open: model.deleting !== null },
        onEmit: {
          RequestedClose: () => TasksPageMessage.RequestedCloseDeleteDialog(),
          RequestedOpen: () => undefined,
          Settled: () => undefined
        },
        view: (alertDialog) =>
          h.div.class("alert-host").children(alertDialog.portal(h.dialog.class("alert"))?.children(
            alertDialog.popup(h.div.class("alert-popup")).children(
              alertDialog.title(h.h2.class("alert-title")).children("Delete this task?"),
              h.p.class("alert-body").children(model.deleting === null ? "" : `“${model.deleting.title}” will be gone for good.`),
              h.div.class("alert-actions").children(
                alertDialog.close(h.button.class("button button-quiet")).children("Keep"),
                h.button.class("button button-danger").attr("type", "button")
                  .on("click", TasksPageMessage.ClickedConfirmDelete()).children("Delete")
              )
            )
          ))
      })
    )
  }
})

export const TasksPage = TasksPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(ListTasks.layer, SetTaskDone.layer, DeleteTask.layer, RefreshTasks.layer).pipe(
      Layer.provide(Workspace.layerHttp)
    )
  )
)
