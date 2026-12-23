/**
 * CI guard: imports only point at layers that change less than the importer.
 * The rules (and why each exists) live in scripts/lib/layering.ts.
 */

import { readFileSync } from "node:fs"

import { findLayerViolations } from "./lib/layering"
import { sourceFiles } from "./lib/repo"

const ROOTS = [
  "apps/web/src",
  "apps/api/src",
  "apps/api/scripts",
  "packages/shared/src",
  "data/curated",
]
let count = 0
for (const root of ROOTS) {
  for (const { abs, file } of sourceFiles(root)) {
    for (const v of findLayerViolations(file, readFileSync(abs, "utf8"))) {
      count++
      console.error(
        `✗ ${v.file}:${v.line} imports ${v.target}\n  ${v.rule.why}`,
      )
    }
  }
}

if (count > 0) {
  console.error(
    `\n${count} import(s) break the layering in scripts/lib/layering.ts.`,
  )
  process.exit(1)
}

console.log("✓ every import points at a more stable layer")
