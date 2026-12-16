import { expect, test } from "vitest"
import { notesEvents } from "./lasso.ts"
import type { Comment } from "./protocol.ts"

const pin: Comment = {
  kind: "comment", id: "task", n: 1, resolved: false, author: "Sam", at: 0, updatedAt: 0,
  anchor: { kind: "screen", screenId: "tasks", x: 10, y: 20 }, thread: []
}

test("one event includes the clipboard text and only open comment ids", () => {
  expect(notesEvents("Review", [pin, { ...pin, id: "done", n: 2, resolved: true }]))
    .toEqual([{ text: "Review", ids: { 1: "task" } }])
  expect(notesEvents("a".repeat(7000), [])).toHaveLength(1)
})

test("numbered parts survive lasso string limits, JSON escaping and multibyte text", () => {
  const text = '𐐀中\n"\\'.repeat(3000)
  const pins = Array.from({ length: 600 }, (_, n) => ({ ...pin, n, id: `comment-${n}` }))
  const events = notesEvents(text, pins)
  expect(events.length).toBeGreaterThan(1)
  events.forEach((event, i) => {
    expect(event.part).toBe(i + 1)
    expect(event.of).toBe(events.length)
    expect(new TextEncoder().encode(JSON.stringify(event)).length).toBeLessThanOrEqual(8192)
    if (Array.isArray(event.text)) expect(event.text.length).toBeLessThanOrEqual(50)
  })
  const chunks = events.flatMap((event) => event.text)
  expect(chunks.every((chunk) => Array.from(chunk).length <= 500)).toBe(true)
  expect(chunks.join("")).toBe(text)
  expect(Object.assign({}, ...events.map((event) => event.ids)))
    .toEqual(Object.fromEntries(pins.map((note) => [note.n, note.id])))
})
