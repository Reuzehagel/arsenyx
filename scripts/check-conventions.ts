/**
 * CI guard for the repo rules that used to live only in CLAUDE.md:
 * - pattern rules in scripts/lib/conventions.ts (each concern through its owner)
 * - no npm/yarn/pnpm lockfile (Bun only)
 * - no apps/api/.dev.vars (it silently overrides .env in wrangler dev)
 * - index.html has no static <title>/<meta description> (Worker + route head own them)
 * - vendored apps/web/src/components/ui/ files are never edited (override via className)
 * - a schema.prisma change ships a migration SQL file
 * - every file rendering a <SelectValue> passes `items` to its <Select>
 * - every link-rendered <Button> passes nativeButton={false} (lib/native-button.ts)
 * - no disable comment for a React hook dependency rule in apps/web/src
 */

import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

import { CONVENTION_RULES, findConventionViolations } from "./lib/conventions"
import { findNativeButtonOffenders } from "./lib/native-button"
import { forkPoint, git, REPO_ROOT, sourceFiles } from "./lib/repo"

const errors: string[] = []

for (const root of new Set(CONVENTION_RULES.map((r) => r.root))) {
  for (const { abs, file } of sourceFiles(root)) {
    for (const v of findConventionViolations(file, readFileSync(abs, "utf8")))
      errors.push(`${file}:${v.line}\n  ${v.rule.why}`)
  }
}

// A silenced hook-deps rule hides a stale closure. Restructure instead:
// useEffectEvent for mount-once or latest-value reads, or adjust state during
// render (https://react.dev/learn/you-might-not-need-an-effect).
const HOOK_DEPS_DISABLE =
  /(eslint|oxlint)-disable.*\b(exhaustive-deps|exhaustive-effect-dependencies|memo-dependencies)\b/
for (const { abs, file } of sourceFiles("apps/web/src")) {
  const src = readFileSync(abs, "utf8")
  // Base UI's SelectValue shows the raw value ("null", "__none__") unless the
  // Select gets items={[{ value, label }]}.
  if (src.includes("<SelectValue") && !/\bitems=/.test(src))
    errors.push(
      `${file}\n  Pass items={[{ value, label }]} to <Select>: without it SelectValue renders the raw value.`,
    )
  for (const line of findNativeButtonOffenders(src))
    errors.push(
      `${file}:${line}\n  Add nativeButton={false} to a <Button> that renders a link: without it Base UI logs an error on every render and announces the link as a button.`,
    )
  src.split("\n").forEach((line, i) => {
    if (HOOK_DEPS_DISABLE.test(line))
      errors.push(
        `${file}:${i + 1}\n  Don't silence hook dependency rules: use useEffectEvent for a value the effect reads but shouldn't re-run on, or adjust state during render instead of in an effect.`,
      )
  })
}

for (const lock of ["package-lock.json", "yarn.lock", "pnpm-lock.yaml"])
  if (existsSync(resolve(REPO_ROOT, lock)))
    errors.push(
      `${lock}\n  Bun workspaces only: use bun, never npm/npx/yarn/pnpm.`,
    )

if (existsSync(resolve(REPO_ROOT, "apps/api/.dev.vars")))
  errors.push(
    "apps/api/.dev.vars\n  Delete it: wrangler dev reads apps/api/.env, and a .dev.vars file suppresses it entirely.",
  )

const indexHtml = readFileSync(
  resolve(REPO_ROOT, "apps/web/index.html"),
  "utf8",
).replace(/<!--[\s\S]*?-->/g, "")
if (/<title>|<meta\s+name=["']description["']/i.test(indexHtml))
  errors.push(
    "apps/web/index.html\n  No static <title>/<meta description>: the Worker and each route's head() emit them, a third copy goes stale.",
  )

const fork = forkPoint("check:conventions")
if (fork) {
  const gitOut = (args: string[]) => git(args).stdout.trim()
  const migrations = "apps/api/scripts/migrations"
  const schemaEdits = gitOut([
    "diff",
    "-U0",
    fork,
    "--",
    "apps/api/prisma/schema.prisma",
  ])
    .split("\n")
    .filter((l) => /^[+-](?![+-])/.test(l) && !/^[+-]\s*(\/\/.*)?$/.test(l))
  if (
    schemaEdits.length > 0 &&
    !gitOut([
      "diff",
      "--name-only",
      "--diff-filter=AM",
      fork,
      "--",
      migrations,
    ]) &&
    !gitOut(["ls-files", "--others", "--exclude-standard", migrations])
  )
    errors.push(
      `apps/api/prisma/schema.prisma\n  A schema change ships an idempotent SQL file in ${migrations}/: prod is migrated by hand before merge, and \`prisma db push\` alone drops the search trigger.`,
    )

  const uiEdits = gitOut([
    "diff",
    "--name-only",
    "--diff-filter=MR",
    fork,
    "--",
    "apps/web/src/components/ui",
  ])
  for (const f of uiEdits.split("\n").filter(Boolean))
    errors.push(
      `${f}\n  Don't edit vendored shadcn components: override with className at the call site.`,
    )
}

if (errors.length > 0) {
  for (const e of errors) console.error(`✗ ${e}`)
  console.error(`\n${errors.length} repo convention violation(s).`)
  process.exit(1)
}

console.log("✓ repo conventions hold")
