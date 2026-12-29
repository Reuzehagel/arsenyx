import type {
  SavedBuildData,
  SavedVariant,
} from "@arsenyx/shared/warframe/build-data"
import { describe, expect, it } from "vitest"

import { BUILD_WIDE_GUIDE } from "@/lib/guide"

import { mergeImportIntoBuild, variantOwnsGuide } from "./resync"

const mod = (name: string) =>
  ({
    "normal-0": { mod: { name }, rank: 5 },
  }) as unknown as SavedVariant["slots"]

const imported: SavedBuildData = {
  version: 1,
  slots: mod("New"),
  arcanes: [],
  formaPolarities: { "normal-0": "madurai" },
  hasReactor: true,
} as SavedBuildData

describe("mergeImportIntoBuild", () => {
  it("replaces a single-variant build's loadout and keeps build-wide fields", () => {
    const saved = {
      version: 1,
      slots: mod("Old"),
      arcanes: [],
      formaPolarities: {},
      hasReactor: false,
      shards: [{ color: "red", stat: "x" }],
    } as unknown as SavedBuildData
    const out = mergeImportIntoBuild(saved, imported, 0)
    expect(out.slots).toBe(imported.slots)
    expect(out.formaPolarities).toEqual({ "normal-0": "madurai" })
    expect(out.hasReactor).toBe(false)
    expect(out.shards).toEqual(saved.shards)
    expect(out.variants).toBeUndefined()
  })

  it("updates only the chosen variant and keeps its label and guide", () => {
    const v = (id: string, name: string): SavedVariant =>
      ({
        id,
        label: id,
        slots: mod(name),
        arcanes: [],
        shards: [],
        formaPolarities: {},
        guideDescription: `${id} guide`,
      }) as SavedVariant
    const saved = {
      version: 1,
      variantMode: "independent",
      variants: [v("a", "Old A"), v("b", "Old B")],
    } as unknown as SavedBuildData
    const out = mergeImportIntoBuild(saved, imported, 1)
    expect(out.variants?.[1]).toMatchObject({
      id: "b",
      guideDescription: "b guide",
      slots: imported.slots,
    })
    expect(out.variants?.[0]).toBe(saved.variants?.[0])
    expect(out.slots).toBe(imported.slots)

    const withGuide = mergeImportIntoBuild(saved, imported, 1, "OF guide")
    expect(withGuide.variants?.[1].guideDescription).toBe("OF guide")
    expect(variantOwnsGuide(saved, 1)).toBe(true)
    // Variant "a" has its own guide, so even the first variant owns it.
    expect(variantOwnsGuide(saved, 0)).toBe(true)
  })

  it("puts any variant's guide on the build while that one is shown", () => {
    const v = (id: string) =>
      ({
        id,
        label: id,
        slots: {},
        arcanes: [],
        guideDescription: id,
      }) as SavedVariant
    const saved = { version: 1, variants: [v("a"), v("b")] }
    expect(variantOwnsGuide(saved, 1)).toBe(true)
    expect(variantOwnsGuide({ ...saved, ...BUILD_WIDE_GUIDE }, 1)).toBe(false)
  })

  it("puts the first variant's guide on the build when it has none", () => {
    const saved = { version: 1, slots: {}, arcanes: [] } as SavedBuildData
    expect(variantOwnsGuide(saved, 0)).toBe(false)
  })
})
