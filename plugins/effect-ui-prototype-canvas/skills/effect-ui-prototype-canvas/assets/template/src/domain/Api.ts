import { Schema } from "effect"

// Any request the backend refused or that never arrived. Lists use it as
// their query error so a page can show "couldn't load" with a retry,
// instead of failing the component.
export class ApiError extends Schema.TaggedError<ApiError>()("ApiError", { reason: Schema.String }) {}
