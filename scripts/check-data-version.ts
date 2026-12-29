/**
 * CI guard: if the committed catalog under `apps/web/public/data/` changed but
 * `meta.json`'s `generatedAt` did NOT, fail.
 *
 * The catalog is served `immutable, max-age=1yr` and cache-busted via
 * `?v=<generatedAt>` (vite.config.ts `dataVersion()`). `build:items` writes a
 * fresh `generatedAt` every run, so a full `data:refresh` is always safe and
 * the weekly cron never trips this. The footgun is a *hand-edit* to the catalog
 * (a quick data fix) that forgets to bump `generatedAt` — clients then keep the
 * stale bytes forever under the unchanged URL. Run `bun run data:stamp` to fix.
 *
 * Compares against the merge-base of `$DATA_VERSION_BASE` (default
 * `origin/main`) and HEAD, so a stale branch is judged on its own changes
 * only. CI sets the base to the pre-push SHA on pushes to main.
 */

import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { CATALOG_FILES } from "@arsenyx/shared/warframe/catalog-files"

import { CATALOG_DIR as DATA } from "./build/paths"
import { forkPoint, git, REPO_ROOT } from "./lib/repo"

const FORK = forkPoint("check-data-version", process.env.DATA_VERSION_BASE)
if (!FORK) process.exit(0)

// Did any catalog file change, ignoring the two build-stamp files that move
// every run on their own (meta carries the version; _report is telemetry)?
const dataChanged =
  git([
    "diff",
    "--quiet",
    FORK,
    "--",
    DATA,
    `:(exclude)${DATA}/${CATALOG_FILES.meta}`,
    `:(exclude)${DATA}/${CATALOG_FILES.report}`,
  ]).status !== 0

if (!dataChanged) {
  console.log("✓ check-data-version — no catalog changes to gate.")
  process.exit(0)
}

const baseShow = git(["show", `${FORK}:${DATA}/${CATALOG_FILES.meta}`])
const baseGen =
  baseShow.status === 0
    ? (JSON.parse(baseShow.stdout) as { generatedAt?: string }).generatedAt
    : undefined
const curGen = (
  JSON.parse(
    readFileSync(resolve(REPO_ROOT, DATA, CATALOG_FILES.meta), "utf8"),
  ) as {
    generatedAt?: string
  }
).generatedAt

if (baseGen === curGen) {
  console.error(
    `✗ check-data-version — ${DATA}/ changed but meta.json generatedAt is ` +
      `unchanged (${curGen}). The catalog is cached immutably under ` +
      `?v=<generatedAt>, so clients would never see this change. ` +
      `Run \`bun run data:stamp\`.`,
  )
  process.exit(1)
}

console.log(
  `✓ check-data-version — catalog change carries a fresh generatedAt ` +
    `(${baseGen} → ${curGen}).`,
)
