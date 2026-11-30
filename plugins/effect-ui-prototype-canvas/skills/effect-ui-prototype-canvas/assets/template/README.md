# Canvas starter

Copied from a working Effect UI app. Paths assume the layout in SKILL.md.

Adapt before building:

- `src/prototype/screens.ts`: your rows, routes, scenarios and steps.
- `src/platform/MockApi.ts`: your endpoints and `fixtures.ts` (not included).
- Imports from `#domain/Settings` (`designSystems`, `DesignSystemId`,
  `ColorScheme`, `defaultSettings`): provide these in your domain, or inline them.
- `src/main.prototype.ts`: mount your `App` and routes; provide your `Native`
  (or drop it) and keep the frame/shell branch and the template capture.
- `src/prototype/Specimen.ts`: an example drawn with the sample app's CSS
  classes (`.button`, `.segment`, `.switch`...). Rewrite with your classes.
- `vite.config.ts`: `--mode prototype` builds `prototype.html` into one file.
