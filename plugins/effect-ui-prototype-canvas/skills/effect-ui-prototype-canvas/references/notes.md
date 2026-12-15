# Notes on the canvas

The starter's canvas has an annotation layer: sticky notes, pinned comments
with threads, freehand ink and arrows. It needs no server and no account: in
any build, notes live in the person's browser. That is the default, and it
works wherever the single HTML file opens: a claude.ai artifact, a file, a gist.

A live board (everyone sees the same notes at once, and a Claude session can
take part) is a separate, optional step: `references/live-board.md`. Use it
only when the environment has an authenticated Cloudflare CLI and isb.

## What the person does

- **Annotate** in the toolbar opens the tools: Move (V), Sticky (N),
  Comment (C), Pen (P), Arrow (A); Esc leaves a tool, Delete removes the
  selection, Ctrl/Cmd+Z undoes. A colour row sits beside the tools.
- A comment dropped on a screen remembers the element under it (a CSS
  selector and a readable label, found by probing the live frame), so it
  still means "this button" when the layout changes.
- In a screen's open view, **◉ Comment** arms the next tap inside the live
  app to place a comment there.
- **☰** opens the notes panel: open, resolved and all notes, grouped by the
  canvas's rows. Its footer has **Copy for Claude**, **Copy JSON** and
  **Import**.
- **Hide notes** hides the layer without deleting anything.

The first time someone writes a note, the canvas asks their name.

## Getting the feedback back (any environment)

Ask the person to press **Copy for Claude** and paste it into the
conversation. The paste looks like this:

```markdown
## Prototype feedback: 3 open

### Tasks (`/tasks`, iphone)
- [ ] ◉1 on `.app-bar-actions .icon-button` (Add task button): Make this bigger (Sam) / Agreed (Ana)
- [ ] Sticky at 40,300px: Empty state needs an illustration (Sam)

### Canvas
- [ ] Arrow from Tasks to Settings (Ana)
```

Each heading is a screen from `src/prototype/screens.ts` (its label, route,
device, and scenario or steps when the screen uses them), so you know which
state the person was looking at. The selector points at the element; the
label is what the person saw. Resolved comments are left out.

Work through it like a review: make the changes, rebuild
(`pnpm build:prototype`), look at the result, republish, and say which
items you handled and which you left (with why). The person resolves the
comments as they check the new version.

**Copy JSON** and **Import** carry the notes themselves (`{ version: 1,
notes: [...] }`): between browsers, to a teammate, or into the repo as a file
you read. Import merges by note id.

## Where notes are kept

- In the browser's `localStorage`, under keys named after the board id
  (`VITE_BOARD_ID` at build time; the starter's default is `prototype`). Give
  each prototype its own id, so two prototypes on one origin don't share notes.
- Publishing a new version on the same address usually keeps them: the
  origin and the board id are unchanged.
- Some hosts block storage in sandboxed frames. Then notes last until the
  page reloads, and the panel's status line says so ("Only on this page
  until it reloads"); tell the person to **Copy JSON** before closing it.

## The code

`src/prototype/notes/` in the starter:

- `protocol.ts`: note types (sticky, comment, stroke, arrow), anchors (on the
  canvas, or on a screen with an optional element target), ops, and the
  live-board messages.
- `apply.ts`: applying an op, shared with the live board's server so both
  agree.
- `store.ts`: the notes, undo, local persistence; when the build is a board
  build, the socket to the board.
- `board.ts`: the layer on the canvas, the tools, popovers, the panel and the
  exports.
- `probe.ts`: runs inside each frame to name the element under a point.
- `mounts.ts`: how the Elm-style shell mounts and reports the layer.

The layer is plain DOM inside the canvas's scaled content (so notes pan and
zoom with the screens) plus chrome fixed outside it. The shell's Model holds
only the toolbar state (annotate on, tool, colour, panel, counts); the notes
themselves live in the store.

When you change the canvas's rows or screen ids, notes anchored to a removed
screen move to the panel's Canvas group; they are not lost.
