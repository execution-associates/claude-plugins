# Canvas shell walkthrough

Files in `assets/template/src/prototype/`:

| File | Role |
| --- | --- |
| `screens.ts` | The canvas as data: rows of screens (device, route, scenario, steps, or `specimen`) |
| `devices.ts` | Viewport sizes and safe-area insets per device, plus the specimen "sheet" |
| `PrototypeShell.ts` | The shell component: rows, artboards, toolbar, open-screen overlay |
| `script.ts` | Runs a screen's steps inside its frame (wait for selector, click or type) |
| `template.ts` | Holds the page's own HTML, captured before render, used as each frame's srcdoc |
| `prototype.css` | Shell styles, all under `.proto` |
| `../platform/HostBridge.ts` | postMessage protocol between shell and frames |
| `notes/` | The annotation layer and its store (`references/notes.md`) |
| `../main.prototype.ts` | Entry: shell when opened directly, app (or specimen) inside a frame |

## Adapting the template

The template is a whole app that builds as it is; adapt it in place rather
than copying pieces into another project.

1. Replace `screens.ts` with the app's routes and states. Prefer stable
   selectors for steps (an `aria-label`, a class on the trigger).
2. Point `designSystems` (imported from the app's domain) at the app's list.
3. In `main.prototype.ts`, mount the app's root with the app's routes and
   providers; keep the `__PROTO_FRAME__` branch and the template capture.
4. Make sure the app's root sets `data-ds` and `data-scheme` from settings,
   and that settings can be changed over the bridge (the template's
   `Appearance` request).

## How a frame starts

1. The shell renders `<iframe>` with a `LiveFrame` mount (no `srcdoc` yet).
2. An IntersectionObserver (600 px margin) sees it; the mount sets `srcdoc`
   to the captured HTML with `<script>window.__PROTO_FRAME__ = {...}</script>`
   injected after `<head>` (escape `<` in the JSON).
3. The frame's entry sets the inset CSS variables, mounts the app with the
   frame's route and scenario, then runs `steps`.
4. Later toolbar changes arrive as `Appearance` messages; the mount posts
   them on change and again on `load`.

The capture happens at module start (`document.documentElement.outerHTML`),
before anything renders, so it contains only the empty mount point and the
inline bundle.

## Gotchas

- Same-origin access into frames can fail inside sandboxed artifact hosts
  (both sides are opaque origins). Keep shell-to-frame traffic on
  `postMessage` and run steps inside the frame.
- Fixed elements inside a frame (tab bars, FABs, toasts) are fixed to the
  frame's viewport, which is what you want.
- On the canvas, frames are pictures: `pointer-events: none` on the iframe and
  a transparent button above it. Interaction happens in the open-screen view.
- Twenty frames of a 550 kB app is fine on a laptop and acceptable on a phone
  only because loading is lazy. Don't preload.
