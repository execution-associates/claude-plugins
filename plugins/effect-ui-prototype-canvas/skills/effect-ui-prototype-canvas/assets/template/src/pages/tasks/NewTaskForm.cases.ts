import { Case } from "@effect/ui/testing"
import * as MockApi from "../../platform/MockApi.ts"
import { NewTaskForm, NewTaskFormMessage } from "./NewTaskForm.ts"

// Named states for the dev workbench (/__workbench/NewTaskForm/<key>) and
// for Play tests. Designers can open each one directly while `vite` runs.
export const NewTaskFormCases = Case.make(NewTaskForm, {
  empty: { layer: MockApi.layer("normal") },
  invalid: { messages: [NewTaskFormMessage.SubmittedForm()], layer: MockApi.layer("normal") },
  filled: {
    messages: [
      NewTaskFormMessage.UpdatedTitle({ value: "Review the sheet gesture" }),
      NewTaskFormMessage.ToggledPriority({ value: ["high"] })
    ],
    layer: MockApi.layer("normal")
  },
  serverRejects: {
    messages: [NewTaskFormMessage.UpdatedTitle({ value: "This will fail" }), NewTaskFormMessage.SubmittedForm()],
    layer: MockApi.layer("normal")
  }
})
