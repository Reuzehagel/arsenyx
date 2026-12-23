/**
 * CI guard: a PR that changes the web app must add a changelog entry
 * (`apps/web/src/data/changelog.ts`), or carry the `no-changelog` label for
 * changes players can't see (refactors, tests, tooling).
 *
 * Compares against `$CHANGELOG_BASE` (default `origin/main`). The workflow
 * sets `SKIP_CHANGELOG=true` when the label is present. A missing base ref
 * skips locally and fails in CI, like check:data-version.
 */

import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { forkPoint, git, REPO_ROOT } from "./lib/repo"

const CHANGELOG = "apps/web/src/data/changelog.ts"

if (process.env.SKIP_CHANGELOG === "true") {
  console.log(
    "✓ check:changelog — skipped (SKIP_CHANGELOG / no-changelog label).",
  )
  process.exit(0)
}

// To the working tree, plus untracked files, so a local run before committing
// sees the same change set CI will. CI's tree is clean, so there it equals
// `${base}...HEAD`.
const mergeBase = forkPoint("check:changelog", process.env.CHANGELOG_BASE)
if (!mergeBase) process.exit(0)
const lines = (args: string[]) => git(args).stdout.split("\n").filter(Boolean)
const changed = [
  ...new Set([
    ...lines(["diff", "--name-only", mergeBase]),
    ...lines(["ls-files", "--others", "--exclude-standard"]),
  ]),
]

const appChanges = changed.filter(
  (f) =>
    (f.startsWith("apps/web/src/") || f.startsWith("apps/web/worker/")) &&
    !/\.test\.tsx?$/.test(f) &&
    !f.endsWith(".snap.txt") &&
    f !== CHANGELOG,
)

if (appChanges.length === 0) {
  console.log("✓ check:changelog — no web app changes to gate.")
  process.exit(0)
}

if (changed.includes(CHANGELOG)) {
  // The entry must land in the newest (top) date block: work rebased from an
  // old branch keeps its old date and sinks mid-list, where no one reads it.
  const dateLines = readFileSync(resolve(REPO_ROOT, CHANGELOG), "utf8")
    .split("\n")
    .flatMap((l, i) => (/^\s*date: "/.test(l) ? [i + 1] : []))
  const topEnd = dateLines[1] ?? Infinity
  const added = git(["diff", "-U0", mergeBase, "--", CHANGELOG])
    .stdout.split("\n")
    .flatMap((l) => {
      const m = /^@@ [^+]*\+(\d+)(?:,(\d+))? @@/.exec(l)
      if (!m) return []
      const start = Number(m[1])
      const count = m[2] === undefined ? 1 : Number(m[2])
      return Array.from({ length: count }, (_, k) => start + k)
    })
  if (added.some((n) => n < topEnd)) {
    console.log("✓ check:changelog — changelog entry included.")
    process.exit(0)
  }
  console.error(
    `✗ check:changelog — ${CHANGELOG} changed, but nothing was added to the ` +
      `newest date block at the top. Move the entry into a block dated today.`,
  )
  process.exit(1)
}

console.error(
  `✗ check:changelog — this PR changes the web app but not ${CHANGELOG}:\n` +
    appChanges.map((f) => `    ${f}`).join("\n") +
    `\n  Add an entry at the top (plain, player-facing wording). If players ` +
    `can't see the change, run with SKIP_CHANGELOG=true and label the PR no-changelog.`,
)
process.exit(1)
