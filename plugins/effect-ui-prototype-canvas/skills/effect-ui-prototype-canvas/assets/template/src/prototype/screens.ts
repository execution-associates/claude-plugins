import type { DesignSystemId } from "#domain/Settings"
import type { Scenario } from "../platform/MockApi.ts"
import type { DeviceId } from "./devices.ts"

// The canvas, as data. Each screen is the real app started at a route, on a
// device, against a fake-API scenario, then nudged into a state by a few
// scripted steps (tap this, type that). Add a screen here and it appears on
// the canvas; nothing else changes.

export type Step =
  | { readonly kind: "click"; readonly selector: string; readonly nth?: number }
  | { readonly kind: "type"; readonly selector: string; readonly text: string }

export interface Screen {
  readonly id: string
  readonly label: string
  readonly device: DeviceId
  readonly landscape?: boolean
  readonly path: string
  readonly scenario?: Scenario
  readonly steps?: ReadonlyArray<Step>
  // A specimen sheet for one design system instead of an app screen. It
  // keeps its own system whatever the toolbar says.
  readonly specimen?: DesignSystemId
}

export interface Row {
  readonly id: string
  readonly title: string
  readonly note: string
  readonly screens: ReadonlyArray<Screen>
}

// The "+" lives in the app bar in every design system; Bold and Editorial
// also show a floating button, so steps use the bar's.
const addTask: Step = { kind: "click", selector: ".app-bar-actions .icon-button" }

export const rows: ReadonlyArray<Row> = [
  {
    id: "flow",
    title: "Main flow",
    note: "iPhone 17 Pro · 402×874",
    screens: [
      { id: "inbox", label: "Inbox", device: "iphone", path: "/" },
      { id: "thread", label: "Conversation", device: "iphone", path: "/inbox/t2" },
      { id: "tasks", label: "Tasks", device: "iphone", path: "/tasks" },
      { id: "new-task", label: "New task sheet", device: "iphone", path: "/tasks", steps: [addTask] },
      {
        id: "new-task-invalid",
        label: "New task · validation",
        device: "iphone",
        path: "/tasks",
        steps: [addTask, { kind: "click", selector: ".sheet-form button[type=submit]" }]
      },
      {
        id: "delete-task",
        label: "Delete confirmation",
        device: "iphone",
        path: "/tasks",
        steps: [{ kind: "click", selector: ".task-row .icon-button", nth: 1 }]
      },
      { id: "people", label: "People", device: "iphone", path: "/people" },
      {
        id: "people-search",
        label: "People · search",
        device: "iphone",
        path: "/people",
        steps: [{ kind: "type", selector: ".search-input", text: "mobile" }]
      },
      { id: "settings", label: "Settings", device: "iphone", path: "/settings" }
    ]
  },
  {
    id: "states",
    title: "States",
    note: "Loading, empty and error, from the fake API's scenarios",
    screens: [
      { id: "inbox-loading", label: "Inbox · loading", device: "iphone", path: "/", scenario: "loading" },
      { id: "inbox-empty", label: "Inbox · empty", device: "iphone", path: "/", scenario: "empty" },
      { id: "inbox-error", label: "Inbox · error", device: "iphone", path: "/", scenario: "failing" },
      { id: "tasks-empty", label: "Tasks · empty", device: "iphone", path: "/tasks", scenario: "empty" },
      {
        id: "people-none",
        label: "People · no match",
        device: "iphone",
        path: "/people",
        steps: [{ kind: "type", selector: ".search-input", text: "zzz" }]
      },
      { id: "se-inbox", label: "Inbox · iPhone SE", device: "iphone-se", path: "/" }
    ]
  },
  {
    id: "large",
    title: "Larger screens",
    note: "Side rail and split view from 768px",
    screens: [
      { id: "ipad-inbox", label: "iPad · inbox split view", device: "ipad", landscape: true, path: "/inbox/t2" },
      { id: "ipad-tasks", label: "iPad · tasks", device: "ipad", landscape: true, path: "/tasks" },
      { id: "desktop-inbox", label: "Desktop · inbox", device: "desktop", path: "/inbox/t5" },
      { id: "desktop-settings", label: "Desktop · settings", device: "desktop", path: "/settings" }
    ]
  },
  // Last, so the canvas opens on the app; the comparison is there for whoever scrolls to it.
  {
    id: "design-systems",
    title: "Design systems",
    note: "Tokens and controls side by side. The toolbar picks which one the screens above wear.",
    screens: [
      { id: "ds-soft", label: "Soft", device: "sheet", path: "/", specimen: "soft" },
      { id: "ds-bold", label: "Bold", device: "sheet", path: "/", specimen: "bold" },
      { id: "ds-editorial", label: "Editorial", device: "sheet", path: "/", specimen: "editorial" }
    ]
  }
]

export const canvasRows: ReadonlyArray<Row> = rows

export const allScreens: ReadonlyArray<Screen> = canvasRows.flatMap((row) => row.screens)
