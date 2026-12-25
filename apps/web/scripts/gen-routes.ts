/**
 * Writes src/routeTree.gen.ts without bundling: the TanStack router plugin
 * generates it as soon as Vite resolves its config. Run by `just gen-routes`.
 */

import { resolve } from "node:path"

import { resolveConfig } from "vite"

// The plugin logs a generator error and carries on, which would leave the old
// tree looking fresh.
let failed = false
const logError = console.error
console.error = (...args) => {
  failed = true
  logError(...args)
}

await resolveConfig({ root: resolve(import.meta.dirname, "..") }, "build")
if (failed) process.exit(1)
