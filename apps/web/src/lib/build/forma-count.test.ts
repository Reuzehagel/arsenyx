import { describe, expect, it } from "vitest"

import type { DetailItem } from "@/lib/catalog"
import { loadBuildData } from "@/lib/codec/build-codec-adapter"

import siriusOrion from "../../../public/data/items/warframes/sirius-and-orion.json"
import { buildFormaCount, computeFormaCount } from "./forma-count"

const item = siriusOrion as unknown as DetailItem

describe("computeFormaCount", () => {
  // Sirius's innate aura is vazarin, Orion's is naramon.
  it("counts a twin-frame form against its own innate polarities", () => {
    const forma = { "aura-0": "vazarin" } as const
    expect(computeFormaCount(item, "warframes", forma, 0)).toBe(0)
    expect(computeFormaCount(item, "warframes", forma, 1)).toBe(1)
  })
})

const weapon = { name: "X", uniqueName: "/x" } as DetailItem
const count = (raw: unknown) =>
  buildFormaCount(weapon, "primary", loadBuildData(raw, {}))

describe("buildFormaCount", () => {
  it("takes the highest variant's count", () => {
    const variant = (id: string, formaPolarities: object) => ({
      id,
      label: id,
      slots: {},
      arcanes: [],
      shards: [],
      formaPolarities,
    })
    expect(
      count({
        variants: [
          variant("a", { "normal-0": "madurai" }),
          variant("b", { "normal-0": "madurai", "normal-1": "naramon" }),
        ],
      }),
    ).toBe(2)
  })

  it("counts forma on rows from before the editor rewrite", () => {
    expect(count({ normalSlots: [{ formaPolarity: "madurai" }, {}, {}] })).toBe(
      1,
    )
  })
})
