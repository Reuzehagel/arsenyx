import { describe, expect, it } from "vitest"

import {
  outOfRangeRivenStats,
  rivenClassFor,
  rivenStatRange,
} from "./riven-ranges"

const r1 = (n: number) => Math.round(n * 10) / 10
const shown = (r: { min: number; max: number } | undefined) =>
  r && [r1(r.min), r1(r.max)]

// Expected values are the wiki's "Overview Table" (Riven Mods), which the wiki
// computes independently of the coefficient tables the module copies.
describe("rivenStatRange", () => {
  const three1 = { positives: 3, negatives: 1 }
  const two1 = { positives: 2, negatives: 1 }

  it("matches the wiki's rifle ranges", () => {
    expect(
      shown(rivenStatRange("rifle", "Ammo Maximum", three1, "positive")),
    ).toEqual([50.6, 61.8])
    expect(
      shown(rivenStatRange("rifle", "Ammo Maximum", three1, "negative")),
    ).toEqual([40.5, 49.5])
    expect(
      shown(rivenStatRange("rifle", "Ammo Maximum", two1, "negative")),
    ).toEqual([26.7, 32.6])
    expect(
      shown(rivenStatRange("rifle", "Ammo Efficiency", three1, "positive")),
    ).toEqual([45.6, 55.7])
    // Faction x1.46 – x1.56, stored as the percent bonus.
    expect(
      shown(rivenStatRange("rifle", "Damage to Corpus", three1, "positive")),
    ).toEqual([45.6, 55.7])
  })

  it("matches the wiki's melee ranges, flat stats included", () => {
    expect(
      shown(rivenStatRange("melee", "Combo Duration", three1, "positive")),
    ).toEqual([8.2, 10])
    expect(
      shown(rivenStatRange("melee", "Combo Duration", two1, "negative")),
    ).toEqual([4.3, 5.3])
    expect(
      shown(rivenStatRange("melee", "Parry Angle", three1, "positive")),
    ).toEqual([82, 100.2])
  })

  it("doubles fire rate on bows only", () => {
    const shape = { positives: 2, negatives: 0 }
    const rifle = rivenStatRange("rifle", "Fire Rate", shape, "positive")!
    const bow = rivenStatRange("rifle", "Fire Rate", shape, "positive", "Bow")!
    expect(bow.max).toBeCloseTo(rifle.max * 2)
  })

  it("has no range for impossible shapes or stats", () => {
    expect(
      rivenStatRange(
        "rifle",
        "Damage",
        { positives: 1, negatives: 0 },
        "positive",
      ),
    ).toBeUndefined()
    expect(
      rivenStatRange(
        "rifle",
        "Damage",
        { positives: 3, negatives: 0 },
        "negative",
      ),
    ).toBeUndefined()
    expect(
      rivenStatRange("rifle", "Combo Duration", three1, "positive"),
    ).toBeUndefined()
  })
})

describe("outOfRangeRivenStats", () => {
  it("flags only values no riven can roll", () => {
    const stats = {
      positives: [
        { stat: "Critical Chance", value: 160 },
        { stat: "Multishot", value: 20 },
        { stat: "Made Up", value: 5 },
      ],
      negatives: [{ stat: "Zoom", value: -50 }],
    }
    expect(outOfRangeRivenStats(stats, "rifle")).toEqual(["Multishot"])
  })
})

describe("rivenClassFor", () => {
  it("routes shotguns by slot", () => {
    expect(rivenClassFor("primary", "Shotgun")).toBe("shotgun")
    expect(rivenClassFor("secondary", "Shotgun Sidearm")).toBe("pistol")
    expect(rivenClassFor("primary", "Bow")).toBe("rifle")
    expect(rivenClassFor("companion-weapons", "Glaive")).toBe("melee")
  })
})
