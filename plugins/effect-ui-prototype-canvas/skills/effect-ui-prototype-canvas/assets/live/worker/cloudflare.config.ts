import { defineConfig, exports } from "cf/config"
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" }

// Serves the prototype (public/index.html, copied from the app's single-file
// build) and each board's live channel at /api/board/<id>.
//
// No accountId here on purpose: pick the account when deploying, with
// CLOUDFLARE_ACCOUNT_ID or `cf deploy --profile <name>`. Same for the
// hostname: set PROTO_DOMAIN (e.g. notes-demo.example.com) at deploy time.
const domain = process.env.PROTO_DOMAIN

export default defineConfig({
  worker: {
    name: process.env.PROTO_WORKER_NAME ?? "proto-notes",
    compatibilityDate: "2026-12-01",
    entrypoint,
    // Reachable only through its custom domain, which Cloudflare Access
    // guards: a workers.dev or preview address would skip Access, and the
    // Worker trusts Access's identity header to name authors.
    workersDev: false,
    previewUrls: false,
    assets: {
      runWorkerFirst: ["/api/*"]
    },
    exports: {
      Board: exports.durableObject({ storage: "sqlite" })
    },
    ...(domain ? { domains: [domain] } : {})
  }
})
