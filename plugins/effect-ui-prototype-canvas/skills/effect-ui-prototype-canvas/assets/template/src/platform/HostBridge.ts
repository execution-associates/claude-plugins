import { ColorScheme, DesignSystemId } from "#domain/Settings"
import { Context, Effect, Layer, Option, Schema, Stream } from "effect"

// The prototype shell runs the app in device frames (iframes) and talks to
// each one with postMessage. Inside a frame, this service is the app's view
// of that channel: what the toolbar asks for, and a way to say where the
// app navigated. Outside the prototype it does nothing, so the shipped app
// carries the same root component with no prototype code paths.

const source = "effect-ui-proto"

// Sent by the shell to a frame.
export const HostRequest = Schema.TaggedUnion({
  Appearance: { designSystem: DesignSystemId, colorScheme: ColorScheme },
  Navigate: { path: Schema.String }
})

// Also sent by the shell, but handled by the bridge itself: the frame's
// simulated safe areas (notch, home indicator), as CSS variables.
export const FrameInsets = Schema.TaggedUnion({
  Insets: { top: Schema.Number, right: Schema.Number, bottom: Schema.Number, left: Schema.Number }
})
export type FrameInsets = typeof FrameInsets.Type
export type HostRequest = typeof HostRequest.Type

// Sent by a frame to the shell.
export const FrameReport = Schema.TaggedUnion({
  Navigated: { frameId: Schema.String, path: Schema.String }
})
export type FrameReport = typeof FrameReport.Type

export const post = (target: Window, message: HostRequest | FrameInsets | FrameReport) =>
  target.postMessage({ source, message }, "*")

export const listen = <S extends Schema.Top>(
  schema: S,
  target: Window = window
): Stream.Stream<S["Type"]> => {
  const decode = Schema.decodeUnknownOption(schema as unknown as Schema.Codec<S["Type"], unknown>)
  return Stream.fromEventListener<MessageEvent>(target, "message").pipe(
    Stream.map((event) => event.data?.source === source ? decode(event.data.message) : Option.none()),
    Stream.filter(Option.isSome),
    Stream.map((some) => some.value)
  )
}

export class HostBridge extends Context.Service<HostBridge, {
  readonly requests: Stream.Stream<HostRequest>
  reportRoute(path: string): Effect.Effect<void>
}>()("app/HostBridge") {
  static readonly layerFrame = (frameId: string) =>
    Layer.succeed(HostBridge, HostBridge.of({
      requests: listen(HostRequest).pipe(
        // Insets never reach the app: they are the frame's, not a setting.
        Stream.merge(
          listen(FrameInsets).pipe(
            Stream.tap(({ bottom, left, right, top }) =>
              Effect.sync(() => {
                const style = document.documentElement.style
                style.setProperty("--safe-top", `${top}px`)
                style.setProperty("--safe-right", `${right}px`)
                style.setProperty("--safe-bottom", `${bottom}px`)
                style.setProperty("--safe-left", `${left}px`)
              })
            ),
            Stream.drain
          )
        )
      ),
      reportRoute: (path) => Effect.sync(() => post(window.parent, FrameReport.cases.Navigated.make({ frameId, path })))
    }))

  static readonly layerNone = Layer.succeed(HostBridge, HostBridge.of({
    requests: Stream.never,
    reportRoute: () => Effect.void
  }))
}
