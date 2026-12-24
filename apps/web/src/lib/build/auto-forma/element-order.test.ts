import type { PlacedMod } from "@arsenyx/shared/warframe/build-data"
import type { Mod } from "@arsenyx/shared/warframe/types"
import { describe, expect, it } from "vitest"

import { elementOrdering } from "./element-order"

const adds = (tag: string, label: string): PlacedMod => ({
  mod: {
    uniqueName: `/test/${label}`,
    name: label,
    levelStats: [{ stats: [`+90% <${tag}>${label}`] }],
  } as Mod,
  rank: 0,
})
const TAU = adds("DT_SENTIENT_COLOR", "Tau Damage")
const IMPACT = adds("DT_IMPACT_COLOR", "Impact")
const SLASH = adds("DT_SLASH_COLOR", "Slash")

/** Whether some rule lets `mods` be placed in the order of `indexes`. */
const canReorder = (
  mods: PlacedMod[],
  indexes: number[],
  pinned: Parameters<typeof elementOrdering>[1] = {},
) =>
  elementOrdering(mods, pinned).some((rule) => {
    let before = 0
    return indexes.every((m) => {
      const allowed = (rule[before] & (1 << m)) !== 0
      before |= 1 << m
      return allowed
    })
  })

describe("elementOrdering with physical mods", () => {
  it("keeps their order when a Tau mod combines with one of them", () => {
    expect(canReorder([IMPACT, SLASH, TAU], [2, 0, 1])).toBe(true)
    expect(canReorder([IMPACT, SLASH, TAU], [1, 0, 2])).toBe(false)
  })

  it("sees a Tau mod in a slot that doesn't move", () => {
    expect(canReorder([IMPACT, SLASH], [1, 0], { exilus: TAU })).toBe(false)
  })

  it("leaves them free without Tau", () => {
    expect(canReorder([IMPACT, SLASH], [1, 0])).toBe(true)
  })
})
