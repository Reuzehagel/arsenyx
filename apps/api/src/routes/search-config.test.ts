import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { describe, expect, it } from "vitest"

const read = (p: string) =>
  readFileSync(resolve(import.meta.dirname, p), "utf8")
const configs = (src: string, fn: string) =>
  new Set(
    [...src.matchAll(new RegExp(`${fn}\\('(\\w+)'`, "g"))].map((m) => m[1]),
  )

// The trigger and the query must stem with the same config, or search
// silently stops matching.
describe("full-text search config", () => {
  it("the trigger migration and the list search agree", () => {
    const trigger = configs(
      read("../../scripts/migrations/2026-08-04_build_search_vector.sql"),
      "to_tsvector",
    )
    const query = configs(read("_build-list.ts"), "to_tsquery")
    expect(query.size).toBe(1)
    expect([...trigger]).toEqual([...query])
  })
})
