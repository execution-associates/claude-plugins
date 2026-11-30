# The software keyboard in a Capacitor iOS app

## What iOS does

With Capacitor's defaults (no Keyboard plugin, web view scrolling on):

1. The keyboard slides up over the web view. `window.innerHeight` and the
   layout viewport do not change.
2. `visualViewport.height` shrinks, and WKWebView scrolls the document so the
   focused field is visible (`visualViewport.offsetTop` grows).
3. `position: fixed` elements stay attached to the layout viewport, which is
   now partly under the keyboard, and they move with that scroll.

So a bottom sheet is covered (step 1). If you lift it by the keyboard height
(`innerHeight - visualViewport.height`, or a library's inset variable), the
lift adds to the scroll from step 2 and it overshoots: the sheet's top leaves
the screen and a blank band appears above the keyboard.

## Options, ranked

| Approach | Result in the app | Notes |
| --- | --- | --- |
| `Keyboard.resize: "native"` + `ios.scrollEnabled: false` | Web view shrinks to the space above the keyboard; fixed bottom UI sits on it; no page pan | Recommended. Screens must scroll in their own containers. `dvh` and `innerHeight` follow the keyboard |
| `Keyboard.resize: "body"` | Plugin sets the body's height | Works for simple pages; fights layouts that size to `100dvh` |
| `Keyboard.resize: "none"` + your own `visualViewport` math | You position everything | Must account for `offsetTop` (the pan) as well as height, on every iOS version. Fragile |
| A UI kit's keyboard tracking alone (e.g. Drawer `virtualKeyboard`) | Double-counts with iOS's pan inside WKWebView | Good in mobile Safari; keep it, but resize the web view in the app |

## Checklist for every form

- Inputs `font-size >= 16px` (no zoom on focus).
- The sheet or form scrolls internally (`max-height` plus `overflow-y: auto`)
  so a long form still reaches its last field on a small phone.
- The primary action is reachable with the keyboard up, either inside the
  visible part of the sheet or via the keyboard's return key
  (`enterkeyhint="done"` and submit on Enter).
- Remove bottom safe-area padding while the keyboard covers the home
  indicator: `max(0px, var(--safe-bottom) - var(--keyboard-inset, 0px))`.
- Check on the smallest supported phone with the keyboard up (XCUITest in
  the Simulator, see SKILL.md section 6), then on a device.
