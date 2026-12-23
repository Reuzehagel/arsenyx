import { describe, expect, it } from "vitest"

import type { DetailItem } from "@/lib/catalog"

import exaltedBlade from "../../../public/data/items/exalted-weapons/exalted-blade.json"
import garudaTalons from "../../../public/data/items/exalted-weapons/garuda-talons.json"
import plexus from "../../../public/data/items/railjack/plexus.json"
import { getBuildLayout } from "./layout"
import { formableSlots } from "./polarities"

const slotsOf = (item: unknown, category: "exalted-weapons" | "railjack") =>
  formableSlots(getBuildLayout(item as DetailItem, category), category)

describe("formableSlots", () => {
  it("leaves out a locked exalted stance but not a free one", () => {
    expect(slotsOf(garudaTalons, "exalted-weapons")).toContain("stance")
    expect(slotsOf(exaltedBlade, "exalted-weapons")).not.toContain("stance")
  })

  it("covers only the aura and Integrated slots of the Plexus", () => {
    expect(slotsOf(plexus, "railjack")).toEqual([
      "aura-0",
      ...Array.from({ length: 8 }, (_, i) => `normal-${i}`),
    ])
  })
})
