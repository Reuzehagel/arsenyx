import { describe, expect, it } from "vitest"

import type { SavedBuildData, SavedVariant } from "./build-data"
import type { PlacedShard } from "./types"
import {
  getVariants,
  linkVariants,
  newVariantSeed,
  resolveVariantMode,
  selectVariant,
} from "./variants"

describe("selectVariant", () => {
  it("falls back to the first variant for a non-finite index", () => {
    const data: SavedBuildData = {
      version: 1,
      variants: [
        { id: "a", label: "A", slots: {}, arcanes: [] },
        { id: "b", label: "B", slots: {}, arcanes: [], operatorAmp: "x" },
      ],
    }
    expect(selectVariant(data, Number.NaN).operatorAmp).toBeUndefined()
    expect(selectVariant(data, 9).operatorAmp).toBe("x")
  })
})

describe("variant mode: per-variant forma + shards", () => {
  const madurai = { "normal-0": "madurai" } as const
  const naramon = { "normal-0": "naramon" } as const
  const crimson = { color: "crimson", stat: "Ability Strength" } as PlacedShard
  const v = (id: string, extra: Partial<SavedVariant> = {}): SavedVariant => ({
    id,
    label: id,
    slots: {},
    arcanes: [],
    ...extra,
  })

  it("copies the legacy top-level forma onto every variant on load", () => {
    const data: SavedBuildData = {
      formaPolarities: madurai,
      variants: [v("a", { shards: [] }), v("b", { shards: [] })],
    }
    expect(getVariants(data).map((x) => x.formaPolarities)).toEqual([
      madurai,
      madurai,
    ])
    expect(selectVariant(data, 1).formaPolarities).toEqual(madurai)
  })

  it("infers linked for legacy builds unless variants already differ", () => {
    const same = { variants: [v("a"), v("b")], formaPolarities: madurai }
    expect(resolveVariantMode(same)).toBe("linked")
    const diffShards = {
      ...same,
      variants: [v("a", { shards: [crimson] }), v("b", { shards: [] })],
    }
    expect(resolveVariantMode(diffShards)).toBe("independent")
    expect(resolveVariantMode({ ...diffShards, variantMode: "linked" })).toBe(
      "linked",
    )
  })

  // Sirius & Orion share Archon Shards; each Son has its own forma
  // (wiki: Sirius_&_Orion/Abilities/Passive).
  it("linkVariants copies shards to all, forma only within the same form", () => {
    const variants = [
      v("a", { formaPolarities: naramon, shards: [crimson] }),
      v("b", { formaPolarities: madurai, shards: [] }),
      v("c", { formaPolarities: madurai, shards: [], formIndex: 1 }),
    ]
    const linked = linkVariants(variants, 0)
    expect(linked.map((x) => x.formaPolarities)).toEqual([
      naramon,
      naramon,
      madurai,
    ])
    expect(linked.map((x) => x.shards)).toEqual([
      [crimson],
      [crimson],
      [crimson],
    ])
    // Already linked → same reference, so callers can detect "no change".
    expect(linkVariants(linked, 0)).toBe(linked)
  })

  it("infers linked for a twin-frame build whose forms differ only in forma", () => {
    const data: SavedBuildData = {
      variantMode: undefined,
      variants: [
        v("a", { formaPolarities: naramon, shards: [crimson] }),
        v("b", { formaPolarities: madurai, shards: [crimson], formIndex: 1 }),
      ],
    }
    expect(resolveVariantMode(data)).toBe("linked")
  })

  it("seeds a new variant per mode", () => {
    const src = v("a", { formaPolarities: naramon, shards: [crimson] })
    const other = v("o", { formaPolarities: madurai, formIndex: 1 })
    expect(newVariantSeed("independent", [src], src, 0)).toEqual({
      formaPolarities: {},
      shards: [],
    })
    expect(newVariantSeed("linked", [src], src, 0)).toEqual({
      formaPolarities: naramon,
      shards: [crimson],
    })
    // Another twin-frame form shares the shards but has its own forma: that
    // form's existing set, or none when the form has no variants yet.
    expect(newVariantSeed("linked", [src, other], src, 1)).toEqual({
      formaPolarities: madurai,
      shards: [crimson],
    })
    expect(newVariantSeed("linked", [src], src, 1)).toEqual({
      formaPolarities: {},
      shards: [crimson],
    })
  })

  it("re-links a linked build re-saved by a client from before per-variant forma", () => {
    // That client rebuilt the active variant ("a") without formaPolarities,
    // mirrored its live forma and shards at the top level, and passed "b" and
    // the other form's "c" through with stale copies.
    const data: SavedBuildData = {
      formaPolarities: naramon,
      shards: [crimson],
      variants: [
        v("a", { shards: [crimson] }),
        v("b", { formaPolarities: madurai, shards: [] }),
        v("c", { formaPolarities: madurai, shards: [], formIndex: 1 }),
      ],
    }
    const variants = getVariants(data)
    expect(variants.map((x) => x.formaPolarities)).toEqual([
      naramon,
      naramon,
      madurai,
    ])
    expect(variants.map((x) => x.shards)).toEqual([
      [crimson],
      [crimson],
      [crimson],
    ])
    expect(resolveVariantMode(data)).toBe("linked")
  })
})
