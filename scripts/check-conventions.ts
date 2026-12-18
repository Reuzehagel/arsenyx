/**
 * CI guard for the repo rules that used to live only in CLAUDE.md:
 * - pattern rules in scripts/lib/conventions.ts (each concern through its owner)
 * - no npm/yarn/pnpm lockfile (Bun only)
 * - no apps/api/.dev.vars (it silently overrides .env in wrangler dev)
 * - index.html has no static <title>/<meta description> (Worker + route head own them)
 * - vendored apps/web/src/components/ui/ files are never edited (override via className)
 * - a schema.prisma change ships a migration SQL file
 * - every file rendering a <SelectValue> passes `items` to its <Select>
 * - no disable comment for a React hook dependency rule in apps/web/src
 */

import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, relative, resolve } from "node:path"

import { CONVENTION_RULES, findConventionViolations } from "./lib/conventions"

const REPO_ROOT = resolve(import.meta.dirname, "..")
// ui/ is vendored shadcn; edits to it are caught by the git check below.
const SKIP = new Set(["node_modules", "generated", "ui"])
const errors: string[] = []

function* sourceFiles(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue
    const p = join(dir, e.name)
    if (e.isDirectory()) yield* sourceFiles(p)
    else if (/\.tsx?$/.test(e.name)) yield p
  }
}

for (const root of new Set(CONVENTION_RULES.map((r) => r.root))) {
  for (const abs of sourceFiles(resolve(REPO_ROOT, root))) {
    const file = relative(REPO_ROOT, abs).replaceAll("\\", "/")
    for (const v of findConventionViolations(file, readFileSync(abs, "utf8")))
      errors.push(`${file}:${v.line}\n  ${v.rule.why}`)
  }
}

// Base UI's SelectValue shows the raw value ("null", "__none__") unless the
// Select gets items={[{ value, label }]}.
for (const abs of sourceFiles(resolve(REPO_ROOT, "apps/web/src"))) {
  const src = readFileSync(abs, "utf8")
  if (src.includes("<SelectValue") && !/\bitems=/.test(src))
    errors.push(
      `${relative(REPO_ROOT, abs)}\n  Pass items={[{ value, label }]} to <Select>: without it SelectValue renders the raw value.`,
    )
}

// A silenced hook-deps rule hides a stale closure. Restructure instead:
// useEffectEvent for mount-once or latest-value reads, or adjust state during
// render (https://react.dev/learn/you-might-not-need-an-effect).
const HOOK_DEPS_DISABLE =
  /(eslint|oxlint)-disable.*\b(exhaustive-deps|exhaustive-effect-dependencies|memo-dependencies)\b/
for (const abs of sourceFiles(resolve(REPO_ROOT, "apps/web/src"))) {
  readFileSync(abs, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (HOOK_DEPS_DISABLE.test(line))
        errors.push(
          `${relative(REPO_ROOT, abs)}:${i + 1}\n  Don't silence hook dependency rules: use useEffectEvent for a value the effect reads but shouldn't re-run on, or adjust state during render instead of in an effect.`,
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

// Edits to vendored shadcn files, relative to where this branch left main.
const base = Bun.spawnSync(["git", "merge-base", "origin/main", "HEAD"], {
  cwd: REPO_ROOT,
})
if (base.exitCode === 0) {
  const fork = base.stdout.toString().trim()
  const git = (args: string[]) =>
    Bun.spawnSync(["git", ...args], { cwd: REPO_ROOT })
      .stdout.toString()
      .trim()
  const migrations = "apps/api/scripts/migrations"
  const schemaEdits = git([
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
    !git(["diff", "--name-only", "--diff-filter=AM", fork, "--", migrations]) &&
    !git(["ls-files", "--others", "--exclude-standard", migrations])
  )
    errors.push(
      `apps/api/prisma/schema.prisma\n  A schema change ships an idempotent SQL file in ${migrations}/: prod is migrated by hand before merge, and \`prisma db push\` alone drops the search trigger.`,
    )

  const diff = Bun.spawnSync(
    [
      "git",
      "diff",
      "--name-only",
      "--diff-filter=MR",
      base.stdout.toString().trim(),
      "--",
      "apps/web/src/components/ui",
    ],
    { cwd: REPO_ROOT },
  )
  for (const f of diff.stdout.toString().split("\n").filter(Boolean))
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
