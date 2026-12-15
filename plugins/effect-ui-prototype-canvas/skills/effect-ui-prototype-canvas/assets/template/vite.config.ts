import { DevToolsVite } from "@effect/ui-devtools/node"
import { defineConfig } from "vite"
import { viteSingleFile } from "vite-plugin-singlefile"

// Two builds from one codebase:
//   --mode app        index.html     -> dist/app        (any static host, or a
//                                                        native wrapper)
//   --mode prototype  prototype.html -> dist/prototype  (one self-contained HTML file:
//                                                        an artifact or a gist)
// `vite` (dev) serves both pages plus the workbench at /__workbench/.
export default defineConfig(({ command, mode }) => ({
  // A single file has no base at all, and a native wrapper serves from its
  // own scheme, so every URL is relative.
  base: "./",
  server: { host: "0.0.0.0", port: 5173 },
  plugins: [
    command === "serve" &&
    DevToolsVite.plugin({
      workbench: { cases: "/src/**/*.cases.ts", setup: "/src/styles/index.css" }
    }),
    mode === "prototype" && viteSingleFile()
  ],
  build: mode === "prototype"
    ? {
      outDir: "dist/prototype",
      rollupOptions: { input: "prototype.html" }
    }
    : { outDir: "dist/app" }
}))
