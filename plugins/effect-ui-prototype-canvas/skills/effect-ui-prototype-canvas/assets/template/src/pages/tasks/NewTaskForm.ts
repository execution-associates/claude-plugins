import { NewTask, Priority, TasksTag, type Task } from "#domain/Task"
import { Command, Component, UiSchema, Validation } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Field, fieldValidationProps, Input, ToggleGroup } from "@effect/ui-kit"
import { Effect, Layer, Option, Schema } from "effect"
import { Task as TaskSchema } from "#domain/Task"
import { Workspace } from "../../platform/Workspace.ts"

const Rule = Validation.Rule

export const NewTaskValidation = Validation.make({
  title: {
    required: "Give the task a title",
    rules: [Rule.minLength(3, "At least 3 characters")]
  },
  notes: {},
  priority: { value: Priority }
}, { mode: "onSubmit" })

export const NewTaskFormMessage = UiSchema.TaggedEnum({
  UpdatedTitle: { value: Schema.String },
  BlurredTitle: {},
  UpdatedNotes: { value: Schema.String },
  ToggledPriority: { value: Schema.Array(Schema.String) },
  SubmittedForm: {},
  ClickedCancel: {},
  SucceededCreateTask: { task: TaskSchema },
  FailedCreateTask: { reason: Schema.String }
})

export const NewTaskFormEvents = UiSchema.TaggedEnum({
  Created: { task: TaskSchema },
  Cancelled: {}
})

export class CreateTask extends Command.Service<CreateTask>()("tasks/CreateTask", {
  args: { task: NewTask },
  success: NewTaskFormMessage,
  invalidates: () => [TasksTag]
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function*() {
      const ws = yield* Workspace
      return ({ task }) =>
        ws.createTask(task).pipe(
          Effect.match({
            onSuccess: (task: Task) => NewTaskFormMessage.SucceededCreateTask({ task }),
            onFailure: (error) => NewTaskFormMessage.FailedCreateTask({ reason: error.reason })
          })
        )
    })
  )
}

const priorities: ReadonlyArray<{ readonly value: Priority; readonly label: string }> = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" }
]

// The form is its own component, mounted fresh each time the sheet opens
// (the page changes its key), so a half-typed draft never leaks into the
// next one. It owns the validation state and the create Command, and tells
// the page only what happened.
export const NewTaskFormNoDeps = Html.component({
  name: "NewTaskForm",
  model: Schema.Struct({ form: NewTaskValidation.State, submitting: Schema.Boolean }),
  message: NewTaskFormMessage,
  events: NewTaskFormEvents,
  restore: false
}).make({
  init: () => ({
    form: NewTaskValidation.init({ title: "", notes: "", priority: "normal" }),
    submitting: false
  }),
  update: {
    UpdatedTitle: ($, { value }) => $.evolve({ form: (f) => NewTaskValidation.change(f, "title", value) }),
    BlurredTitle: ($) => $.evolve({ form: (f) => NewTaskValidation.blur(f, "title") }),
    UpdatedNotes: ($, { value }) => $.evolve({ form: (f) => NewTaskValidation.change(f, "notes", value) }),
    ToggledPriority: ($, { value }) => {
      const next = priorities.find((p) => p.value === value[0])
      return next === undefined
        ? $.model
        : $.evolve({ form: (f) => NewTaskValidation.change(f, "priority", next.value) })
    },
    SubmittedForm: ($) => {
      if ($.model.submitting) return $.model
      const form = NewTaskValidation.submit($.model.form)
      return Option.match(NewTaskValidation.validate(form).value, {
        onNone: () => $.evolve({ form }),
        onSome: (task) => $.evolve({ form, submitting: true }).run(CreateTask.make({ task }))
      })
    },
    ClickedCancel: ($) => $.emit(NewTaskFormEvents.Cancelled()),
    SucceededCreateTask: ($, { task }) => $.evolve({ submitting: false }).emit(NewTaskFormEvents.Created({ task })),
    FailedCreateTask: ($, { reason }) =>
      $.evolve({ submitting: false, form: (f) => NewTaskValidation.reject(f, { title: [reason] }) })
  },
  view: (h, model) => {
    const { fields } = NewTaskValidation.validate(model.form)
    const title = fields.title
    return h.form.class("sheet-form").attrs({ "aria-label": "New task", novalidate: "" })
      .on("submit", NewTaskFormMessage.SubmittedForm()).children(
        Field(h, {
          key: "title",
          props: { ...fieldValidationProps(title), disabled: model.submitting },
          view: (field) =>
            field.root(h.div.class("field")).children(
              field.label(h.label.class("field-label")).children("Title"),
              Input(h, {
                element: field.control(h.input),
                props: { value: title.value },
                onUpdate: ({ value }) => NewTaskFormMessage.UpdatedTitle({ value })
              }).class("input").attrs({ placeholder: "What needs doing?", autocomplete: "off", enterkeyhint: "done" })
                .on("blur", NewTaskFormMessage.BlurredTitle()),
              title._tag === "Invalid" && field.error(h.p.class("field-error"))?.children(title.errors[0])
            )
        }),
        h.label.class("field").children(
          h.span.class("field-label").children("Notes"),
          h.textarea.class("input textarea").attrs({ rows: "3", placeholder: "Optional" })
            .value(fields.notes.value)
            .on("input", ({ value }) => NewTaskFormMessage.UpdatedNotes({ value }))
        ),
        h.div.class("field").children(
          h.span.class("field-label").attr("id", "priority-label").children("Priority"),
          ToggleGroup(h, {
            props: { value: [fields.priority.value], items: priorities.map(({ value }) => ({ value })) },
            onEmit: { Toggled: ({ value }) => NewTaskFormMessage.ToggledPriority({ value }) },
            view: (toggleGroup) =>
              toggleGroup.root(h.div.class("segmented").attr("aria-labelledby", "priority-label")).children(
                priorities.map(({ label, value }) =>
                  toggleGroup.item({ element: h.button.class("segment").key(value).attr("data-priority", value), value })
                    .children(label)
                )
              )
          })
        ),
        h.div.class("sheet-actions").children(
          h.button.class("button button-quiet").attr("type", "button")
            .on("click", NewTaskFormMessage.ClickedCancel()).children("Cancel"),
          h.button.class("button button-primary").attr("type", "submit").disabled(model.submitting)
            .children(model.submitting ? "Adding…" : "Add task")
        )
      )
  }
})

export const NewTaskForm = NewTaskFormNoDeps.pipe(
  Component.provide(CreateTask.layer.pipe(Layer.provide(Workspace.layerHttp)))
)
