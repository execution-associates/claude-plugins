import { Story } from "@effect/ui/testing"
import { assert, describe, it } from "@effect/vitest"
import { Effect } from "effect"
import { CreateTask, NewTaskFormEvents, NewTaskFormMessage, NewTaskFormNoDeps } from "./NewTaskForm.ts"

// A Story runs `update` with no DOM and no services: Commands are recorded,
// not run, and the test resolves them with the message the body would send.
describe("NewTaskForm", () => {
  it.effect("refuses an empty title, then creates and reports the task", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(NewTaskFormNoDeps, {})

      story.send(NewTaskFormMessage.SubmittedForm())
      assert.isFalse(story.model.submitting)
      assert.isTrue(story.model.form.submitted)

      story.send(NewTaskFormMessage.UpdatedTitle({ value: "Ship it" }))
      story.send(NewTaskFormMessage.ToggledPriority({ value: ["high"] }))
      story.send(NewTaskFormMessage.SubmittedForm())
      assert.isTrue(story.model.submitting)

      const task = { id: "k9", title: "Ship it", notes: "", priority: "high" as const, done: false }
      story.resolve(CreateTask, NewTaskFormMessage.SucceededCreateTask({ task }))
        .emitted(NewTaskFormEvents.Created({ task }))
      assert.isFalse(story.model.submitting)
    }))
})
