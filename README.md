# Execution Associates plugins for Claude Code

A Claude Code plugin marketplace. It lists:

| Plugin | What it does |
| --- | --- |
| [`lasso`](plugins/lasso) | lasso's mod: Claude Code's questions and permission prompts become asks in lasso's Inbox, from any machine, and an agent lasso runs gets its own tools (`ask_user`, `close_self`, `open_file`). It needs nothing set: it finds lasso on its machine, else uses the lasso connector, and does nothing where there is neither. |
| [`effect-ui-prototype-canvas`](plugins/effect-ui-prototype-canvas) | A skill: prototype an app as a Stitch-style canvas of live Effect UI screens in one HTML file, against a mock API that swaps for the real one. |
| [`capacitor-ios`](plugins/capacitor-ios) | A skill: ship a web app to iOS with Capacitor, including the keyboard-over-bottom-sheet fix, command-line signing and TestFlight, and a Simulator UI test. |

## Add the marketplace

In claude.ai: **Plugins › Add › Add marketplace › Add from a repository**, enter `execution-associates/claude-plugins`, then install the plugins you want from it.

In Claude Code, at the prompt:

```
/plugin marketplace add execution-associates/claude-plugins
/plugin install lasso --marketplace execution-associates/claude-plugins
```

From a shell:

```
claude plugin marketplace add execution-associates/claude-plugins
claude plugin install lasso --marketplace execution-associates/claude-plugins
```

`claude plugin update lasso` picks up a new version.

## Where the code lives

This repository is a published copy. Each plugin's source of truth is its own project (lasso's mod is `next/mod` in lasso's repository), and a script there syncs it here and bumps its version. Changes made here directly are overwritten by the next publish, so send them to the project instead.

## License

MIT, per plugin (see each `plugin.json`).
