import { cloudflare } from "@cloudflare/vite-plugin"
import { defineConfig } from "vite"

// `cf dev` runs Vite with Cloudflare's plugin, which loads
// cloudflare.config.ts and runs the Worker and its Durable Object in workerd.
// public/ holds the prototype page (copied from the app's single-file build).
// That page has no Vite client, so a rebuild never reloads it: the board
// announces the build and each page offers a reload.
export default defineConfig({
  plugins: [cloudflare()]
})
