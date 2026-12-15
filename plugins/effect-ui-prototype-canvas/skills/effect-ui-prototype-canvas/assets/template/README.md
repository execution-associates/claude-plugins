# Canvas starter

A small, complete Effect UI app (inbox, tasks, people, settings) with its
prototype canvas, design-system specimens and notes layer. It installs,
type checks, tests and builds as it is:

```sh
pnpm install
pnpm check            # tsc --noEmit
pnpm test             # vitest
pnpm build:prototype  # dist/prototype/prototype.html, one self-contained file
pnpm dev              # both pages, plus the case workbench at /__workbench/
```

Make it the person's app by replacing, in this order:

- `src/domain/`: their schemas, plus `Settings.ts` (design systems, scheme).
- `src/platform/fixtures.ts` and `MockApi.ts`: their endpoints and data.
- `src/queries/`, `src/pages/`, `src/routes.ts`, `src/App.ts`.
- `src/prototype/screens.ts`: their rows. Keep the design-systems row last.
- `src/prototype/Specimen.ts` and `src/styles/`: their classes and tokens.

Keep `src/prototype/` (shell, notes, frame entry) and `src/platform/HostBridge.ts`.
`VITE_BOARD_ID` names the notes board (default `prototype`); set one per
prototype. A live board is an optional add-on: `references/live-board.md`.
