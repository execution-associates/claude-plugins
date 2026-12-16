import type { Note } from "./protocol.ts"

type Payload = { text: string | string[]; ids: Record<string, string>; part?: number; of?: number }
type Reply = { type: string; ids?: string[]; text?: string }

export interface Page {
  emit(name: "notes", data: Payload): unknown
  on(name: "message", fn: (message: Reply) => void): void
}

// Lasso trims each string to 500 code points and each array to 50 entries.
// Measure escaped JSON, including pin ids and room for both part numbers.
export function notesEvents(markdown: string, notes: Iterable<Note>): Payload[] {
  const encoder = new TextEncoder()
  const parts: Payload[] = []
  let chunks: string[] = []
  let ids: Record<string, string> = {}
  const full = () => encoder.encode(JSON.stringify({ text: chunks, ids, part: 999999, of: 999999 })).length > 8192
  const flush = () => {
    parts.push({ text: chunks.length === 1 ? chunks[0]! : chunks, ids })
    chunks = []
    ids = {}
  }
  for (const chunk of markdown.match(/.{1,500}/gsu) ?? []) {
    chunks.push(chunk)
    if (full()) {
      chunks.pop()
      flush()
      chunks.push(chunk)
    }
  }
  for (const note of notes) {
    if (note.kind !== "comment" || note.resolved) continue
    if (Array.from(note.id).length > 500) throw new Error("Comment id too long")
    ids[note.n] = note.id
    if (full()) {
      delete ids[note.n]
      flush()
      ids[note.n] = note.id
    }
  }
  flush()
  return parts.length === 1 ? parts : parts.map((data, i) => ({ ...data, part: i + 1, of: parts.length }))
}
