import { Cause, Option } from "effect"

// The sentence to show for a failed query: the typed error's reason when
// there is one, a generic line for a defect.
export const reasonOf = (cause: Cause.Cause<{ readonly reason?: string }>): string =>
  Option.match(Cause.findErrorOption(cause), {
    onSome: (error) => error.reason ?? "The request failed.",
    onNone: () => "Something went wrong."
  })
