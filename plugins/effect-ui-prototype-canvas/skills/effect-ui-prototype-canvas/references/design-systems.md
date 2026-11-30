# Design systems on one markup

## Tokens

Scope each system on the app root: `.app[data-ds="soft"] { --ds-bg: light-dark(#f2f2f6, #000); ... }`.
A useful minimum set:

- Color: `--ds-bg`, `--ds-surface`, `--ds-surface-2`, `--ds-text`, `--ds-muted`,
  `--ds-line`, `--ds-accent`, `--ds-accent-text`, `--ds-accent-soft`,
  `--ds-danger`, `--ds-success`, `--ds-bar-bg`, `--ds-bar-blur`
- Type: `--ds-font-body`, `--ds-font-display`, `--ds-font-label`,
  `--ds-title-size`, `--ds-title-weight`, `--ds-title-style`,
  `--ds-label-transform`, `--ds-label-tracking`
- Shape: `--ds-radius-s|m|l`, `--ds-radius-button`, `--ds-radius-fab`,
  `--ds-shadow`, `--ds-icon-stroke`, `--ds-list-gap`

Scheme: `.app[data-scheme="system"] { color-scheme: light dark }`,
`light`, `dark`; all colors through `light-dark()`.

Structural CSS (layout, spacing, kit states) names no color or font. Per-system
differences that tokens can't express (a list drawn as cards versus hairline
rules) go in small `.app[data-ds="x"] .row { ... }` overrides.

## Make the systems actually different

Three blue-on-white variants teach nothing. Vary shape, type and density, not
just hue. Example trio that reads distinctly side by side:

| System | Character |
| --- | --- |
| Soft | System font, 12–16 px radii, translucent bars, inset grouped lists |
| Bold | Tonal surfaces, pill buttons, heavy type, filled FAB, card lists |
| Editorial | Serif display, mono labels in caps, square corners, hairline rules, no shadows |

## Specimen sheet

A static component mounted in a frame with its own system. Sections:

1. Name and one-line character
2. Color: swatches for every color token, labelled
3. Type: display title, body, label/meta
4. Actions: primary, default, quiet, danger buttons; a segmented control
5. Inputs: filled, invalid with error text; switch on and off
6. Lists: two rows, one done
7. Feedback and surfaces: a toast, a sheet sample

Draw it with the app's classes and static `data-*` attributes
(`data-pressed`, `data-checked`, `data-invalid`) instead of live kit
components, so it renders instantly and can't drift from the app. It follows
light/dark from the toolbar but never the toolbar's design system.
