// Notes on the prototype canvas: the data and the wire protocol. Plain types
// with no imports, shared by the canvas and the Worker's Durable Object.

// Where a note sits. A screen anchor is in that screen's own CSS pixels
// (its top-left is 0,0), so the note follows the screen when rows reflow.
export type Anchor =
  | { readonly kind: "canvas"; readonly x: number; readonly y: number }
  | {
    readonly kind: "screen"
    readonly screenId: string
    readonly x: number
    readonly y: number
    readonly target?: Target | undefined
  }

// The element a comment was dropped on, as the frame reported it.
export interface Target {
  readonly selector: string
  readonly label: string
}

export interface Entry {
  readonly author: string
  readonly text: string
  readonly at: number
  // Written by an agent (Claude) rather than a person.
  readonly agent?: boolean | undefined
}

interface Base {
  readonly id: string
  readonly author: string
  readonly at: number
  readonly updatedAt: number
  readonly agent?: boolean | undefined
}

// What an agent is doing about a thread, shown as a chip on it.
export interface ThreadStatus {
  readonly state: "looking" | "working" | "done" | "blocked"
  readonly text?: string | undefined
  // The build that has the change, once done.
  readonly build?: string | undefined
  readonly by: string
  readonly at: number
}

export interface Sticky extends Base {
  readonly kind: "sticky"
  readonly anchor: Anchor
  readonly w: number
  readonly h: number
  readonly color: string
  readonly text: string
}

export interface Comment extends Base {
  readonly kind: "comment"
  readonly anchor: Anchor
  // Pin number, assigned by whoever stores it first (the Durable Object
  // when live), so two people never get the same one.
  readonly n: number
  readonly resolved: boolean
  readonly thread: ReadonlyArray<Entry>
  readonly status?: ThreadStatus | undefined
}

export interface Stroke extends Base {
  readonly kind: "stroke"
  readonly anchor: Anchor
  // Points relative to the anchor.
  readonly points: ReadonlyArray<readonly [number, number]>
  readonly color: string
  readonly width: number
}

export interface Arrow extends Base {
  readonly kind: "arrow"
  readonly from: Anchor
  readonly to: Anchor
  readonly color: string
}

export type Note = Sticky | Comment | Stroke | Arrow

// A change. Upserts replace the whole note (the later one wins); replies
// append, so two people answering at once both land.
export type Op =
  | { readonly k: "upsert"; readonly note: Note }
  | { readonly k: "delete"; readonly id: string }
  | { readonly k: "reply"; readonly id: string; readonly entry: Entry }
  | { readonly k: "status"; readonly id: string; readonly status: ThreadStatus | null }

export interface Peer {
  readonly id: string
  readonly name: string
  readonly color: string
  readonly x?: number | undefined
  readonly y?: number | undefined
  readonly editing?: string | undefined
  readonly agent?: boolean | undefined
}

export type ClientMessage =
  | { readonly t: "hello"; readonly name: string; readonly agent?: boolean | undefined }
  // A new build of the prototype is live; open pages offer a reload.
  | { readonly t: "build"; readonly build: string }
  | { readonly t: "op"; readonly op: Op }
  | { readonly t: "presence"; readonly x?: number | undefined; readonly y?: number | undefined; readonly editing?: string | undefined }

export type ServerMessage =
  // On connect: who you are, everyone here, and every live note.
  | {
    readonly t: "welcome"
    readonly you: { readonly id: string; readonly name: string; readonly verified: boolean }
    readonly peers: ReadonlyArray<Peer>
    readonly notes: ReadonlyArray<Note>
    readonly build?: string | undefined
  }
  | { readonly t: "build"; readonly build: string }
  | { readonly t: "note"; readonly note: Note }
  | { readonly t: "gone"; readonly id: string }
  | { readonly t: "peer"; readonly peer: Peer }
  | { readonly t: "left"; readonly id: string }

export interface NotesDoc {
  readonly version: 1
  readonly notes: ReadonlyArray<Note>
}

export const PEER_COLORS = ["#e5484d", "#3e63dd", "#30a46c", "#f76b15", "#8e4ec6", "#0090ff", "#d6409f", "#ad7f58"]
export const NOTE_COLORS = ["#ffe58a", "#ffc2d1", "#b8f0c8", "#bfe0ff"]
export const INK_COLORS = ["#e5484d", "#3e63dd", "#30a46c", "#18181b"]
