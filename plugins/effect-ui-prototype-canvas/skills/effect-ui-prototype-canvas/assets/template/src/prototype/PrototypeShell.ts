import { ColorScheme, DesignSystemId, designSystems } from "#domain/Settings"
import { Mount, UiSchema } from "@effect/ui"
import { Html, HtmlSubscription } from "@effect/ui/html"
import { ToggleGroup } from "@effect/ui-kit"
import { Effect, Queue, Schema, Stream } from "effect"
import { post } from "../platform/HostBridge.ts"
import { type Device, deviceById } from "./devices.ts"
import { allScreens, canvasRows as rows, type Screen } from "./screens.ts"
import { getTemplate } from "./template.ts"
import "./notes/notes.css"
import { SWATCHES, TOOLS } from "./notes/board.ts"
import { NotesCanvas, NotesChrome, NotesFocus, ToolId } from "./notes/mounts.ts"

// A Stitch-style canvas: every screen of the app laid out in rows, each the
// real app in an iframe. The canvas scrolls like a page; screens are
// static there, and tapping one opens it full size and live.

export interface FrameConfig {
  readonly frameId: string
  readonly path: string
  readonly scenario: Screen["scenario"]
  readonly designSystem: DesignSystemId
  readonly colorScheme: ColorScheme
  readonly insets: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }
  readonly steps: Screen["steps"]
  readonly specimen?: DesignSystemId | undefined
}

const GAP = 72
const LABEL_H = 44
const ROW_HEAD = 108
const ROW_GAP = 96
const PAD = 64

export const sizeOf = (screen: Screen) => {
  const device = deviceById(screen.device)
  const landscape = screen.landscape === true && device.rotates
  return {
    device,
    width: landscape ? device.height : device.width,
    height: landscape ? device.width : device.height,
    insets: landscape ? device.landscape : device.portrait
  }
}

const rowWidth = (row: (typeof rows)[number]) =>
  row.screens.reduce((sum, s) => sum + sizeOf(s).width, 0) + GAP * (row.screens.length - 1)
const rowHeight = (row: (typeof rows)[number]) =>
  ROW_HEAD + LABEL_H + Math.max(...row.screens.map((s) => sizeOf(s).height))

const contentWidth = PAD * 2 + Math.max(...rows.map(rowWidth))
const contentHeight = PAD * 2 + rows.reduce((sum, row) => sum + rowHeight(row), 0) + ROW_GAP * (rows.length - 1)

const srcdocFor = (config: FrameConfig) =>
  getTemplate().replace(
    /<head>/i,
    `<head><script>window.__PROTO_FRAME__=${JSON.stringify(config).replace(/</g, "\\u003c")}</script>`
  )

// One mount per artboard iframe. It loads the frame only once it scrolls
// near the viewport (a canvas of 19 apps would otherwise boot all at once),
// and sends later design-system and scheme changes over postMessage so the
// screen keeps its state.
const LiveFrame = Mount.makeStream(
  "LiveFrame",
  { args: { frameId: Schema.String, screenId: Schema.String, designSystem: DesignSystemId, colorScheme: ColorScheme } },
  (node: HTMLIFrameElement, args, changes) => {
    const screen = allScreens.find((s) => s.id === args.screenId)!
    // A specimen keeps its own design system; it follows only the scheme.
    const pin = (a: typeof args) => (screen.specimen === undefined ? a : { ...a, designSystem: screen.specimen })
    let latest = pin(args)
    let started = false
    const start = () => {
      if (started) return
      started = true
      node.srcdoc = srcdocFor({
        frameId: latest.frameId,
        path: screen.path,
        scenario: screen.scenario ?? "normal",
        designSystem: latest.designSystem,
        colorScheme: latest.colorScheme,
        insets: sizeOf(screen).insets,
        steps: screen.steps ?? [],
        specimen: screen.specimen
      })
    }
    const sendAppearance = () => {
      const w = node.contentWindow
      if (w && started) post(w, { _tag: "Appearance", designSystem: latest.designSystem, colorScheme: latest.colorScheme })
    }
    const whenVisible = Stream.callback<never>(() =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const io = new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) start()
          }, { rootMargin: "600px" })
          io.observe(node)
          return io
        }),
        (io) => Effect.sync(() => io.disconnect())
      )
    )
    const onLoad = Stream.fromEventListener(node, "load").pipe(Stream.tap(() => Effect.sync(sendAppearance)), Stream.drain)
    const onChange = changes.pipe(Stream.tap((next) => Effect.sync(() => { latest = pin(next); sendAppearance() })), Stream.drain)
    return Stream.mergeAll([whenVisible, onLoad, onChange], { concurrency: "unbounded" })
  }
)

// Reports the canvas viewport's size, for "fit" and the open screen's scale.
const MeasureViewport = Mount.makeStream(
  "MeasureViewport",
  {},
  (node: HTMLElement) =>
    Stream.callback<{ readonly width: number; readonly height: number }>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const ro = new ResizeObserver(() => Queue.offerUnsafe(queue, { width: node.clientWidth, height: node.clientHeight }))
          ro.observe(node)
          return ro
        }),
        (ro) => Effect.sync(() => ro.disconnect())
      )
    )
)

export const ShellMessage = UiSchema.TaggedEnum({
  ToggledDesignSystem: { value: Schema.Array(Schema.String) },
  ClickedScheme: {},
  ClickedZoomIn: {},
  ClickedZoomOut: {},
  ClickedFit: {},
  ClickedScreen: { id: Schema.String },
  ClickedClose: {},
  ClickedPrevious: {},
  ClickedNext: {},
  PressedKey: { key: Schema.String },
  MeasuredViewport: { width: Schema.Number, height: Schema.Number },
  // Notes
  ClickedAnnotate: {},
  PickedTool: { tool: ToolId },
  PickedColor: { index: Schema.Number },
  ClickedNotes: {},
  ClickedHideNotes: {},
  ClickedFocusComment: {},
  NotesReported: {
    annotate: Schema.optional(Schema.Boolean),
    tool: Schema.optional(ToolId),
    panel: Schema.optional(Schema.Boolean),
    focusArmed: Schema.optional(Schema.Boolean),
    count: Schema.optional(Schema.Number),
    status: Schema.optional(Schema.String),
    here: Schema.optional(Schema.Number),
    agent: Schema.optional(Schema.String)
  }
})
type ShellMessage = typeof ShellMessage.Type

const ZOOMS = [0.15, 0.2, 0.25, 0.33, 0.4, 0.5, 0.67, 0.8, 1]
const clampZoom = (z: number) => Math.min(1, Math.max(0.12, z))
// A first view that shows a couple of phone screens on a phone and most of
// the main flow on a laptop.
const initialZoom = (width: number) =>
  clampZoom(width < 700 ? (width - 40) / (402 * 2 + GAP) : (width - 2 * PAD) / (402 * 5 + GAP * 4))

const Model = Schema.Struct({
  designSystem: DesignSystemId,
  colorScheme: ColorScheme,
  zoom: Schema.Number,
  viewport: Schema.Struct({ width: Schema.Number, height: Schema.Number }),
  focused: Schema.NullOr(Schema.String),
  annotate: Schema.Boolean,
  tool: ToolId,
  color: Schema.Number,
  panel: Schema.Boolean,
  hidden: Schema.Boolean,
  focusArmed: Schema.Boolean,
  notesCount: Schema.Number,
  notesStatus: Schema.String,
  notesHere: Schema.Number,
  notesAgent: Schema.String
})
type Model = typeof Model.Type

const step = ($: { readonly model: Model }, by: number) => {
  const i = allScreens.findIndex((s) => s.id === $.model.focused)
  const next = allScreens.at((i + by + allScreens.length) % allScreens.length)
  return next?.id ?? null
}

export const PrototypeShell = Html.component({
  name: "PrototypeShell",
  model: Model,
  message: ShellMessage
}).make({
  init: () => ({
    designSystem: "soft" as DesignSystemId,
    colorScheme: "light" as ColorScheme,
    zoom: 0,
    viewport: { width: 0, height: 0 },
    focused: null,
    annotate: false,
    tool: "move" as const,
    color: 0,
    panel: false,
    hidden: false,
    focusArmed: false,
    notesCount: 0,
    notesStatus: "local",
    notesHere: 1,
    notesAgent: ""
  }),
  update: {
    ToggledDesignSystem: ($, { value }) => {
      const id = DesignSystemId.literals.find((d) => d === value[0])
      return id === undefined ? $.model : $.evolve({ designSystem: id })
    },
    ClickedScheme: ($) => $.evolve({ colorScheme: (c) => (c === "dark" ? "light" : "dark") }),
    ClickedZoomIn: ($) => $.evolve({ zoom: (z) => ZOOMS.find((s) => s > z + 0.001) ?? 1 }),
    ClickedZoomOut: ($) => $.evolve({ zoom: (z) => [...ZOOMS].reverse().find((s) => s < z - 0.001) ?? 0.15 }),
    ClickedFit: ($) => $.evolve({ zoom: clampZoom(($.model.viewport.width - 32) / contentWidth) }),
    ClickedScreen: ($, { id }) => $.evolve({ focused: id }),
    ClickedClose: ($) => $.evolve({ focused: null, focusArmed: false }),
    ClickedPrevious: ($) => $.evolve({ focused: step($, -1) }),
    ClickedNext: ($) => $.evolve({ focused: step($, 1) }),
    PressedKey: ($, { key }) =>
      $.model.focused === null
        ? $.model
        : key === "Escape"
        ? ($.model.focusArmed ? $.evolve({ focusArmed: false }) : $.evolve({ focused: null }))
        : key === "ArrowRight"
        ? $.evolve({ focused: step($, 1) })
        : key === "ArrowLeft"
        ? $.evolve({ focused: step($, -1) })
        : $.model,
    MeasuredViewport: ($, viewport) =>
      $.evolve({ viewport, zoom: (z) => (z === 0 ? initialZoom(viewport.width) : z) }),
    ClickedAnnotate: ($) => $.evolve({ annotate: (a) => !a, tool: "move" as const, hidden: false }),
    PickedTool: ($, { tool }) => $.evolve({ tool, annotate: true }),
    PickedColor: ($, { index }) => $.evolve({ color: index }),
    ClickedNotes: ($) => $.evolve({ panel: (p) => !p }),
    ClickedHideNotes: ($) => $.evolve({ hidden: (h) => !h }),
    ClickedFocusComment: ($) => $.evolve({ focusArmed: (a) => !a }),
    NotesReported: ($, r) => ({
      ...$.model,
      ...(r.annotate !== undefined ? { annotate: r.annotate } : {}),
      ...(r.tool !== undefined ? { tool: r.tool } : {}),
      ...(r.panel !== undefined ? { panel: r.panel } : {}),
      ...(r.focusArmed !== undefined ? { focusArmed: r.focusArmed } : {}),
      ...(r.count !== undefined ? { notesCount: r.count } : {}),
      ...(r.status !== undefined ? { notesStatus: r.status } : {}),
      ...(r.here !== undefined ? { notesHere: r.here } : {}),
      ...(r.agent !== undefined ? { notesAgent: r.agent } : {})
    })
  },
  subscriptions: ({ model }) => [
    model.focused !== null &&
    HtmlSubscription.onDocument("keydown", ({ key }) =>
      key === "Escape" || key === "ArrowLeft" || key === "ArrowRight" ? ShellMessage.PressedKey({ key }) : undefined)
  ],
  view: (h, model) => {
    const zoom = model.zoom === 0 ? 0.3 : model.zoom

    const frame = (screen: Screen, frameId: string, device: Device, width: number, height: number) =>
      h.div.class("proto-device", `cutout-${device.cutout}`, width > height && "is-landscape").style({
        width: `${width}px`,
        height: `${height}px`,
        borderRadius: `${device.radius}px`
      }).children(
        h.iframe.key(frameId).attrs({ title: screen.label, loading: "lazy" }).onMount(
          LiveFrame({ frameId, screenId: screen.id, designSystem: model.designSystem, colorScheme: model.colorScheme })
        ),
        device.cutout !== "none" && h.span.class("proto-cutout").attr("aria-hidden", "true")
      )

    const artboard = (screen: Screen) => {
      const { device, height, width } = sizeOf(screen)
      return h.figure.class("artboard").key(screen.id).children(
        h.figcaption.class("artboard-label").children(
          h.span.class("artboard-name").children(screen.label),
          h.span.class("artboard-meta").children(`${width}×${height}`)
        ),
        h.div.class("artboard-body").attr("data-screen", screen.id).children(
          frame(screen, `canvas-${screen.id}`, device, width, height),
          h.button.class("artboard-shield").attrs({ type: "button", "aria-label": `Open ${screen.label}` })
            .on("click", ShellMessage.ClickedScreen({ id: screen.id }))
        )
      )
    }

    const focused = allScreens.find((s) => s.id === model.focused)
    const overlay = focused === undefined ? null : (() => {
      const { device, height, width } = sizeOf(focused)
      const scale = Math.min(1, (model.viewport.width - 24) / width, (model.viewport.height - 132) / height)
      const index = allScreens.indexOf(focused)
      return h.div.class("focus").attrs({ role: "dialog", "aria-label": focused.label }).children(
        h.header.class("focus-bar").children(
          h.button.class("pill-button").attrs({ type: "button", "aria-label": "Back to canvas" })
            .on("click", ShellMessage.ClickedClose()).children("✕"),
          h.div.class("focus-title").children(
            h.strong(focused.label),
            h.span(`${index + 1} of ${allScreens.length} · live, tap around`)
          ),
          h.button.class("pill-button", model.focusArmed && "is-on").attrs({ type: "button", "aria-pressed": String(model.focusArmed) })
            .on("click", ShellMessage.ClickedFocusComment()).children(model.focusArmed ? "Tap the screen…" : "◉ Comment"),
          h.button.class("pill-button").attrs({ type: "button", "aria-label": "Previous screen" })
            .on("click", ShellMessage.ClickedPrevious()).children("‹"),
          h.button.class("pill-button").attrs({ type: "button", "aria-label": "Next screen" })
            .on("click", ShellMessage.ClickedNext()).children("›")
        ),
        h.div.class("focus-stage").children(
          h.div.class("focus-scaler").key(`focus-${focused.id}`).style({
            width: `${width * scale}px`,
            height: `${height * scale}px`
          }).children(
            h.div.style({ transform: `scale(${scale})`, transformOrigin: "0 0", width: `${width}px`, height: `${height}px`, position: "relative" })
              .children(
                frame(focused, `focus-${focused.id}`, device, width, height),
                h.div.class("focus-notes").key(`notes-${focused.id}`).onMount(
                  NotesFocus({ screenId: focused.id, scale, armed: model.focusArmed }).pipe(Mount.map(() => ShellMessage.ClickedClose()))
                )
              )
          )
        )
      )
    })()

    return h.div.class("proto").children(
      h.main.class("canvas").attr("aria-label", "Screens").onMount(
        MeasureViewport({}).pipe(Mount.map((size) => ShellMessage.MeasuredViewport(size)))
      ).children(
        h.div.class("canvas-sizer").style({ width: `${contentWidth * zoom}px`, height: `${contentHeight * zoom}px` })
          .children(
            h.div.class("canvas-content").style({
              width: `${contentWidth}px`,
              height: `${contentHeight}px`,
              transform: `scale(${zoom})`
            }).children(
              rows.map((row) =>
                h.section.class("canvas-row").key(row.id).children(
                  h.header.class("row-head").children(h.h2(row.title), h.p(row.note)),
                  h.div.class("row-boards").children(row.screens.map(artboard))
                )
              ),
              h.div.class("notes-layer").key("notes-layer").onMount(
                NotesCanvas({
                  annotate: model.annotate,
                  tool: model.tool,
                  color: model.color,
                  zoom,
                  hidden: model.hidden,
                  panel: model.panel
                }).pipe(Mount.map((r) =>
                  ShellMessage.NotesReported({
                    annotate: r.annotate,
                    tool: r.tool,
                    panel: r.panel,
                    focusArmed: r.focusArmed,
                    count: r.count,
                    status: r.status,
                    here: r.here,
                    agent: r.agent
                  })
                ))
              )
            )
          )
      ),
      h.nav.class("toolbar").attr("aria-label", "Canvas controls").children(
        h.span.class("toolbar-brand").children("Effect UI Patterns"),
        ToggleGroup(h, {
          props: { value: [model.designSystem], items: designSystems.map((d) => ({ value: d.id })) },
          onEmit: { Toggled: ({ value }) => ShellMessage.ToggledDesignSystem({ value }) },
          view: (toggleGroup) =>
            toggleGroup.root(h.div.class("seg").attr("aria-label", "Design system")).children(
              designSystems.map((d) => toggleGroup.item({ element: h.button.class("seg-item").key(d.id), value: d.id }).children(d.label))
            )
        }),
        h.button.class("pill-button").attrs({ type: "button", "aria-label": "Toggle light and dark" })
          .on("click", ShellMessage.ClickedScheme()).children(model.colorScheme === "dark" ? "☾" : "☀"),
        h.div.class("zoom").children(
          h.button.class("pill-button").attrs({ type: "button", "aria-label": "Zoom out" }).on("click", ShellMessage.ClickedZoomOut()).children("−"),
          h.span.class("zoom-value").children(`${Math.round(zoom * 100)}%`),
          h.button.class("pill-button").attrs({ type: "button", "aria-label": "Zoom in" }).on("click", ShellMessage.ClickedZoomIn()).children("+"),
          h.button.class("pill-button fit").attrs({ type: "button" }).on("click", ShellMessage.ClickedFit()).children("Fit")
        ),
        h.button.class("pill-button", model.annotate && "is-on").attrs({ type: "button", "aria-pressed": String(model.annotate) })
          .on("click", ShellMessage.ClickedAnnotate()).children(model.annotate ? "Done" : "✎ Annotate"),
        h.button.class("pill-button", model.panel && "is-on").attrs({ type: "button", "aria-label": `Notes, ${model.notesCount} open` })
          .on("click", ShellMessage.ClickedNotes()).children(
            "☰",
            model.notesCount > 0 && h.span.class("toolbar-count").children(String(model.notesCount)),
            model.notesStatus === "live" && model.notesHere > 1 && h.span.class("tool-key").children(`${model.notesHere} here`)
          ),
        model.notesAgent !== "" &&
          h.span.class("agent-chip").attrs({ title: `${model.notesAgent} is listening: write @${model.notesAgent} in a comment` })
            .children(`✦ ${model.notesAgent}`),
        h.button.class("pill-button").attrs({ type: "button", "aria-label": model.hidden ? "Show notes" : "Hide notes", title: model.hidden ? "Show notes" : "Hide notes" })
          .on("click", ShellMessage.ClickedHideNotes()).children(model.hidden ? "◌" : "◍")
      ),
      model.annotate && h.nav.class("toolstrip").attr("aria-label", "Annotation tools").children(
        TOOLS.map((t) =>
          h.button.class("pill-button", model.tool === t.id && "is-on").key(t.id)
            .attrs({ type: "button", "aria-pressed": String(model.tool === t.id), title: `${t.label} (${t.key.toUpperCase()})` })
            .on("click", ShellMessage.PickedTool({ tool: t.id }))
            .children(t.icon, h.span.class("tool-label").children(` ${t.label}`), h.span.class("tool-key").children(t.key.toUpperCase()))
        ),
        h.span.class("sep"),
        SWATCHES.map((s, i) =>
          h.button.class("swatch", model.color === i && "is-on").key(`c${i}`)
            .attrs({ type: "button", "aria-label": `Color ${i + 1}`, style: `background:${model.tool === "sticky" ? s.paper : s.ink}` })
            .on("click", ShellMessage.PickedColor({ index: i }))
        )
      ),
      overlay,
      h.div.class("notes-chrome").key("notes-chrome").onMount(NotesChrome({}))
    )
  }
})

