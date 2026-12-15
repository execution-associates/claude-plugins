import { Schema } from "effect"

export const Person = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  role: Schema.String,
  team: Schema.String,
  email: Schema.String,
  // A missing photo is the usual case; the avatar falls back to initials.
  photo: Schema.NullOr(Schema.String)
})
export type Person = typeof Person.Type

export const initials = (name: string): string =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toUpperCase()).join("")
