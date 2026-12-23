/** Repo root, git and source-tree helpers the scripts share. */

import { spawnSync } from "node:child_process"
import { readdirSync } from "node:fs"
import { join, relative, resolve } from "node:path"

export const REPO_ROOT = resolve(import.meta.dirname, "../..")

export function git(args: string[]) {
  return spawnSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" })
}

/**
 * The commit this branch forked from `explicitBase` (default origin/main), so
 * a check judges only the branch's own changes. Null when origin/main isn't
 * fetched: a local run skips. An explicit base, or CI, wants enforcement, so
 * there a missing ref exits 1.
 */
export function forkPoint(check: string, explicitBase?: string): string | null {
  const base = explicitBase ?? "origin/main"
  const mergeBase = git(["merge-base", base, "HEAD"])
  if (mergeBase.status === 0) return mergeBase.stdout.trim()
  if (explicitBase || process.env.CI) {
    console.error(
      `✗ ${check} — no merge-base between '${base}' and HEAD. Ensure the ref ` +
        `is fetched (e.g. actions/checkout fetch-depth: 0).`,
    )
    process.exit(1)
  }
  console.log(`${check} — base ref '${base}' not found; skipping.`)
  return null
}

const SKIP_DIRS = new Set(["node_modules", "generated", "ui"])

/** Every .ts/.tsx file under `root` (repo-relative), minus generated code and
 *  the vendored components/ui. */
export function* sourceFiles(
  root: string,
): Generator<{ abs: string; file: string }> {
  for (const e of readdirSync(resolve(REPO_ROOT, root), {
    withFileTypes: true,
  })) {
    if (SKIP_DIRS.has(e.name)) continue
    const abs = join(REPO_ROOT, root, e.name)
    const file = relative(REPO_ROOT, abs).replaceAll("\\", "/")
    if (e.isDirectory()) yield* sourceFiles(file)
    else if (/\.tsx?$/.test(e.name)) yield { abs, file }
  }
}
