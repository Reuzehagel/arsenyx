import { describe, expect, it } from "vitest"

import {
  RIVEN_BASE_COEFFICIENTS,
  formatRivenRange,
  mayPredateDispositionRemoval,
  rivenStatRange,
  type RivenShape,
} from "./riven-ranges"
import { getRivenStatsFor, rivenClassFor, type RivenClass } from "./rivens"

const shown = (
  shape: RivenShape,
  ...args: [RivenClass, string, "positive" | "negative"]
) => {
  const range = rivenStatRange(args[0], args[1], shape, args[2])
  return range && formatRivenRange(range)
}

// Expected values are the wiki's Overview Table (Riven Mods), a separate table
// from the coefficients the module copies.
describe("rivenStatRange", () => {
  const three1: RivenShape = { positives: 3, negatives: 1 }
  const two1: RivenShape = { positives: 2, negatives: 1 }

  it("matches the wiki's rifle ranges", () => {
    expect(shown(three1, "rifle", "Ammo Maximum", "positive")).toBe("50.6–61.8")
    expect(shown(three1, "rifle", "Ammo Maximum", "negative")).toBe("40.5–49.5")
    expect(shown(two1, "rifle", "Ammo Maximum", "negative")).toBe("26.7–32.6")
    expect(shown(three1, "rifle", "Ammo Efficiency", "positive")).toBe(
      "45.6–55.7",
    )
    // Faction x1.46 – x1.56, stored as the percent bonus.
    expect(shown(three1, "rifle", "Damage to Corpus", "positive")).toBe(
      "45.6–55.7",
    )
  })

  it("matches the wiki's melee and pistol ranges, flat stats included", () => {
    expect(shown(three1, "melee", "Combo Duration", "positive")).toBe("8.2–10")
    expect(shown(two1, "melee", "Combo Duration", "negative")).toBe("4.3–5.3")
    expect(shown(three1, "melee", "Parry Angle", "positive")).toBe("82–100.2")
    expect(shown(three1, "pistol", "Weakpoint Damage", "positive")).toBe(
      "227.8–278.4",
    )
  })

  it("covers every real riven while the shape is unknown", () => {
    // Multishot (rifle): 3+/0− low end 72.9, 2+/1− high end 147.0.
    expect(shown({}, "rifle", "Multishot", "positive")).toBe("72.9–147")
    expect(shown({ positives: 2 }, "rifle", "Multishot", "positive")).toBe(
      "96.2–147",
    )
  })

  it("has no range where the stat can't roll", () => {
    expect(shown(three1, "rifle", "Combo Duration", "positive")).toBeUndefined()
    expect(
      shown(three1, "melee", "Chance to Gain Combo Count", "positive"),
    ).toBeUndefined()
    expect(
      shown(three1, "melee", "Chance to Gain Combo Count", "negative"),
    ).toBeDefined()
  })
})

describe("riven stat lists", () => {
  it("offer only stats with a coefficient for the class", () => {
    const columns: RivenClass[] = [
      "rifle",
      "shotgun",
      "pistol",
      "archgun",
      "melee",
    ]
    for (const [i, cls] of columns.entries()) {
      const missing = getRivenStatsFor(cls).filter(
        (stat) => RIVEN_BASE_COEFFICIENTS[stat]?.[i] == null,
      )
      expect(missing, cls).toEqual([])
    }
  })
})

describe("rivenClassFor", () => {
  it("routes weapons to the wiki's riven types", () => {
    expect(rivenClassFor("primary", { displayClass: "Shotgun" })).toBe(
      "shotgun",
    )
    expect(rivenClassFor("primary", { displayClass: "Bow" })).toBe("rifle")
    expect(
      rivenClassFor("secondary", { displayClass: "Shotgun Sidearm" }),
    ).toBe("pistol")
    expect(rivenClassFor("companion-weapons", { displayClass: "Glaive" })).toBe(
      "melee",
    )
    // A primary kitgun (Catchmoon) still takes a pistol-table kitgun riven.
    expect(
      rivenClassFor("primary", {
        displayClass: "Shotgun",
        uniqueName:
          "/Lotus/Weapons/SolarisUnited/Secondary/SUModularSecondarySet1/Barrel/SUModularSecondaryBarrelAPart",
      }),
    ).toBe("pistol")
  })
})

describe("mayPredateDispositionRemoval", () => {
  it("counts the whole hotfix day as before it", () => {
    expect(mayPredateDispositionRemoval("2026-10-22T23:59:00.000Z")).toBe(true)
    expect(mayPredateDispositionRemoval("2026-10-23T00:00:01.000Z")).toBe(false)
  })
})
