import { designSystems, type DesignSystemId } from "#domain/Settings"
import { Subscription, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Schema, Stream } from "effect"
import { HostBridge, HostRequest } from "../platform/HostBridge.ts"
import { Icon } from "#components/Icon"

// A design-system specimen: one sheet that shows a system's tokens and its
// controls, side by side with the others on the canvas. It is built from the
// same CSS classes and data attributes as the app (`.button`, `.segment
// [data-pressed]`, `.switch[data-checked]`...), so a specimen can't drift
// from the screens. It is static on purpose: the kit components' behavior
// is the same in every system; only their look changes.

const swatches = [
  ["Background", "--ds-bg"],
  ["Surface", "--ds-surface"],
  ["Surface 2", "--ds-surface-2"],
  ["Text", "--ds-text"],
  ["Muted", "--ds-muted"],
  ["Line", "--ds-line"],
  ["Accent", "--ds-accent"],
  ["Accent soft", "--ds-accent-soft"],
  ["Danger", "--ds-danger"],
  ["Success", "--ds-success"]
] as const

export const Specimen = Html.component({
  name: "Specimen",
  props: Schema.Struct({ designSystem: Schema.String, colorScheme: Schema.String }),
  model: Schema.Struct({ colorScheme: Schema.String }),
  message: UiSchema.TaggedEnum({ ReceivedHostRequest: { request: HostRequest } })
}).make({
  init: ($) => ({ colorScheme: $.props.colorScheme }),
  update: {
    ReceivedHostRequest: ($, { request }) =>
      request._tag === "Appearance" ? $.evolve({ colorScheme: request.colorScheme }) : $.model
  },
  subscriptions: () => [
    Subscription.make(
      "host",
      Stream.unwrap(Effect.gen(function*() {
        return (yield* HostBridge).requests
      })).pipe(Stream.map((request) => ({ _tag: "ReceivedHostRequest" as const, request })))
    )
  ],
  view: (h, model) => {
    const ds = designSystems.find((d) => d.id === h.props.designSystem) ?? designSystems[0]!
    return h.div.class("app specimen").attrs({
      "data-ds": ds.id as DesignSystemId,
      "data-scheme": model.colorScheme,
      "data-density": "comfortable"
    }).children(
      h.header.class("specimen-head").children(
        h.p.class("specimen-kicker").children("Design system"),
        h.h1.class("app-bar-title").children(ds.label),
        h.p.class("specimen-blurb").children(ds.blurb)
      ),
      h.section.class("specimen-block").children(
        h.h2.class("group-title").children("Color"),
        h.div.class("specimen-swatches").children(
          swatches.map(([label, token]) =>
            h.div.class("specimen-swatch").key(token).children(
              h.span.class("specimen-chip").style({ background: `var(${token})` }),
              h.span.class("specimen-swatch-label").children(label)
            )
          )
        )
      ),
      h.section.class("specimen-block").children(
        h.h2.class("group-title").children("Type"),
        h.p.class("app-bar-title specimen-display").children("Display title"),
        h.p.class("specimen-body").children("Body text sits at 16 px and carries most of what people read."),
        h.p.class("app-bar-subtitle").children("Label and meta text")
      ),
      h.section.class("specimen-block").children(
        h.h2.class("group-title").children("Actions"),
        h.div.class("specimen-row").children(
          h.button.class("button button-primary").attr("type", "button").children("Primary"),
          h.button.class("button").attr("type", "button").children("Default"),
          h.button.class("button button-quiet").attr("type", "button").children("Quiet"),
          h.button.class("button button-danger").attr("type", "button").children("Delete")
        ),
        h.div.class("specimen-row").children(
          h.div.class("segmented").children(
            h.button.class("segment").attrs({ type: "button", "data-pressed": "" }).children("All"),
            h.button.class("segment").attr("type", "button").children("Open"),
            h.button.class("segment").attr("type", "button").children("Done")
          )
        )
      ),
      h.section.class("specimen-block").children(
        h.h2.class("group-title").children("Inputs"),
        h.label.class("field").children(
          h.span.class("field-label").children("Title"),
          h.input.class("input").attrs({ value: "Review the sheet gesture", readonly: "" })
        ),
        h.label.class("field").children(
          h.span.class("field-label").children("Title"),
          h.input.class("input").attrs({ placeholder: "What needs doing?", "data-invalid": "", readonly: "" }),
          h.p.class("field-error").children("Give the task a title")
        ),
        h.div.class("setting").children(
          h.span.class("setting-text").children(
            h.span.class("setting-label").children("Haptics"),
            h.span.class("setting-hint").children("Switch, on")
          ),
          h.span.class("switch").attr("data-checked", "").children(h.span.class("switch-thumb"))
        ),
        h.div.class("setting").children(
          h.span.class("setting-text").children(
            h.span.class("setting-label").children("Compact rows"),
            h.span.class("setting-hint").children("Switch, off")
          ),
          h.span.class("switch").children(h.span.class("switch-thumb"))
        )
      ),
      h.section.class("specimen-block").children(
        h.h2.class("group-title").children("Lists"),
        h.ul.class("rows card-list").children(
          h.li.class("row task-row").attr("data-priority", "high").key("a").children(
            h.span.class("checkbox").children(),
            h.span.class("row-main").children(
              h.span.class("row-title").children("Export illustrations at 3x"),
              h.span.class("row-preview").children("Empty states for inbox and tasks")
            ),
            h.span.class("priority-badge").children("high")
          ),
          h.li.class("row task-row is-done").attr("data-priority", "normal").key("b").children(
            h.span.class("checkbox").attr("data-checked", "").children(
              h.span.class("checkbox-indicator").children(Icon(h, "check"))
            ),
            h.span.class("row-main").children(h.span.class("row-title").children("Write release notes")),
            h.span.class("priority-badge").children("normal")
          )
        )
      ),
      h.section.class("specimen-block").children(
        h.h2.class("group-title").children("Feedback and surfaces"),
        h.div.class("toast specimen-toast").attr("data-type", "success").children(
          h.span.class("toast-title").children("Added “Prototype the sheet”")
        ),
        h.div.class("sheet-popup specimen-sheet").children(
          h.div.class("sheet-handle"),
          h.p.class("sheet-title").children("Bottom sheet"),
          h.p.class("specimen-body").children("Corner radius, elevation and edge come from the system.")
        )
      )
    )
  }
})
