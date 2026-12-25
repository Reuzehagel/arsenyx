/**
 * Writes src/routeTree.gen.ts without bundling: the TanStack router plugin
 * generates it as soon as Vite resolves its config. Run by `bun run gen`.
 *
 * Loading the config takes ~2s, so it only runs when something under
 * src/routes is newer than the tree.
 */

import { existsSync, readdirSync, statSync, utimesSync } from "node:fs"
import { join, resolve } from "node:path"

const WEB = resolve(import.meta.dirname, "..")
const ROUTES = join(WEB, "src/routes")
const TREE = join(WEB, "src/routeTree.gen.ts")

const mtime = (path: string) => statSync(path).mtimeMs
const isFresh = () => {
  if (!existsSync(TREE)) return false
  const written = mtime(TREE)
  // Folders count too: a deleted route only changes its folder's time.
  return [
    ROUTES,
    ...readdirSync(ROUTES, { recursive: true, encoding: "utf8" }).map((f) =>
      join(ROUTES, f),
    ),
  ].every((path) => mtime(path) <= written)
}

if (!isFresh()) {
  const { resolveConfig } = await import("vite")
  // The plugin logs a generator error and carries on, which would leave the old
  // tree looking fresh.
  let failed = false
  const logError = console.error
  console.error = (...args) => {
    failed = true
    logError(...args)
  }
  await resolveConfig({ root: WEB }, "build")
  if (failed) process.exit(1)
  // The plugin skips the write when the content is unchanged, which would leave
  // the tree older than its inputs for good.
  const now = new Date()
  utimesSync(TREE, now, now)
}
