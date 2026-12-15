# effect-ui-prototype-canvas

A skill for prototyping an app's UI as a canvas of live screens, like Google
Stitch or a Figma page, in one self-contained HTML file. Every screen is the
real app built with [Effect UI](https://github.com/Effect-TS/ui) and
`@effect/ui-kit`, running against a mock API, so moving to production means
swapping one Layer. Includes a runnable starter app (canvas shell, screen
catalogue, mock API, design-system specimens), references on the Effect UI
API and its sharp edges, and notes on the canvas: stickies, pinned comments,
ink and arrows, handed back to Claude with one button.

Optionally, where the Cloudflare CLI and isb are available, the canvas can be
a live board: a Worker and Durable Object behind Cloudflare Access, shared
notes, and a sandboxed Claude Code session on the board that answers when
addressed, changes the prototype and ships it.

## Install

```
/plugin install effect-ui-prototype-canvas --marketplace execution-associates/claude-plugins
```
