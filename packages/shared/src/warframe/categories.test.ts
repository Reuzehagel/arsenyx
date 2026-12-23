import { describe, expect, it } from "vitest"

import { getCategoryLabel, isValidCategory } from "./categories"

describe("isValidCategory", () => {
  it("rejects unknown values and Object.prototype keys", () => {
    // The Set backing rejects prototype members that a plain-object `in` /
    // index lookup would accept — guarding the worker's route matching and the
    // label lookup from `?category=constructor`-style junk.
    for (const junk of [
      "",
      "all",
      "frames",
      "constructor",
      "toString",
      "valueOf",
      "hasOwnProperty",
      "__proto__",
    ]) {
      expect(isValidCategory(junk)).toBe(false)
    }
  })
})

describe("getCategoryLabel", () => {
  it("echoes unknown ids unchanged, including prototype keys", () => {
    expect(getCategoryLabel("mystery")).toBe("mystery")
    // Would return the inherited `Object` constructor with a bare index lookup.
    expect(getCategoryLabel("constructor")).toBe("constructor")
    expect(getCategoryLabel("toString")).toBe("toString")
  })
})
