import type { Step } from "./screens.ts"

// Runs a screen's setup steps inside its own frame, once the app has drawn
// what each step needs. Plain DOM on purpose: this is prototype tooling,
// not app code, and it never ships in the Capacitor build.
const waitFor = async (selector: string, nth: number, timeout = 4000) => {
  const start = performance.now()
  while (performance.now() - start < timeout) {
    const el = document.querySelectorAll<HTMLElement>(selector)[nth]
    if (el) return el
    await new Promise((r) => setTimeout(r, 60))
  }
  return undefined
}

export const runSteps = async (steps: ReadonlyArray<Step>) => {
  for (const step of steps) {
    const el = await waitFor(step.selector, step.kind === "click" ? step.nth ?? 0 : 0)
    if (!el) return
    if (step.kind === "click") el.click()
    else {
      const input = el as HTMLInputElement
      input.value = step.text
      input.dispatchEvent(new Event("input", { bubbles: true }))
    }
    await new Promise((r) => setTimeout(r, 350))
  }
}
