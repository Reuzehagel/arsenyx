import type { Arcane, Mod, Warframe } from "@arsenyx/shared/warframe/types"
import { describe, expect, it } from "vitest"

import { calculateWarframeStats } from "./warframe"

// Regression: PR #285 — the Umbral set bonus is NOT uniform across the set.
// Per wiki.warframe.com/w/Umbral_Set, Vitality/Fiber scale ×1.3/×1.8 while
// Intensify scales ×1.25/×1.75 (max-rank in-game: 100/130/180% health-armor,
// 44/55/77% strength).

const umbralMod = (name: string, stat: string): Mod => ({
  uniqueName: `/test/${name}`,
  name,
  type: "Warframe",
  tradable: false,
  polarity: "umbra",
  rarity: "Legendary",
  baseDrain: 6,
  fusionLimit: 10,
  compatName: "WARFRAME",
  levelStats: Array.from({ length: 11 }, () => ({ stats: [stat] })),
})

const VITALITY = umbralMod("Umbral Vitality", "+100% Health")
const FIBER = umbralMod("Umbral Fiber", "+100% Armor")
const INTENSIFY = umbralMod("Umbral Intensify", "+44% Ability Strength")

const FRAME: Warframe = {
  uniqueName: "/test/frame",
  name: "Test Frame",
  tradable: false,
  health: 100,
  shield: 100,
  armor: 100,
  power: 100,
}

const calc = (mods: Mod[]) =>
  calculateWarframeStats({
    warframe: FRAME,
    mods: mods.map((mod) => ({ mod, rank: 10 })),
    arcanes: [],
    shards: [],
    skipRankUpBonus: true,
  })

describe("Umbral set bonuses", () => {
  it("applies no set bonus with a single Umbral mod", () => {
    const stats = calc([VITALITY])
    expect(stats.health.modified).toBe(200) // +100%
    const strength = calc([INTENSIFY])
    expect(strength.abilityStrength.modified).toBe(144) // +44%
  })

  it("scales Vitality ×1.3 but Intensify ×1.25 with 2 mods", () => {
    const stats = calc([VITALITY, INTENSIFY])
    expect(stats.health.modified).toBe(230) // +130%
    expect(stats.abilityStrength.modified).toBe(155) // +55%
  })

  it("scales Vitality/Fiber ×1.8 but Intensify ×1.75 with the full set", () => {
    const stats = calc([VITALITY, FIBER, INTENSIFY])
    expect(stats.health.modified).toBe(280) // +180%
    expect(stats.armor.modified).toBe(280) // +180%
    expect(stats.abilityStrength.modified).toBe(177) // +77%
  })
})

describe("shield-dependent bonuses", () => {
  const catalyzing = umbralMod(
    "Catalyzing Shields",
    "x0.20 Max Shield Capacity",
  )
  const redirection = umbralMod("Redirection", "+100% Shield Capacity")
  const moltEfficiency = {
    ...umbralMod("Molt Efficiency", ""),
    levelStats: [
      {
        stats: [
          "While Shields are Active: Gain 6% Ability Duration per second, up to a maximum of 36%   ",
        ],
      },
    ],
  } as unknown as Arcane

  it("Catalyzing Shields multiplies the modded shields", () => {
    expect(calc([catalyzing, redirection]).shield.modified).toBe(40)
  })

  // The wiki's Archon Shard page: "Flat value increase after all bonuses are
  // applied".
  it.each([
    ["alone", [catalyzing], 261],
    ["with Redirection", [catalyzing, redirection], 372],
  ])("adds an azure shard's shields unscaled: %s", (_, mods, expected) => {
    const { shield } = calculateWarframeStats({
      warframe: { ...FRAME, shield: 555 },
      mods: mods.map((mod) => ({ mod, rank: 0 })),
      arcanes: [],
      shards: [{ color: "azure", stat: "Shield Capacity", tauforged: false }],
      skipRankUpBonus: true,
    })
    expect(shield.modified).toBe(expected)
  })

  it("Molt Efficiency reaches its maximum, only on frames with shields", () => {
    const duration = (shield: number) =>
      calculateWarframeStats({
        warframe: { ...FRAME, shield },
        mods: [],
        arcanes: [{ arcane: moltEfficiency, rank: 0 }],
        shards: [],
        skipRankUpBonus: true,
        showMaxStacks: true,
      }).abilityDuration.modified
    expect(duration(100)).toBe(136)
    expect(duration(0)).toBe(100)
  })
})

describe("Archon shards", () => {
  it("adds flat stats, percent stats, and ignores display-only shard stats", () => {
    const stats = calculateWarframeStats({
      warframe: FRAME,
      mods: [],
      arcanes: [],
      shards: [
        { color: "azure", stat: "Health", tauforged: false },
        { color: "crimson", stat: "Ability Strength", tauforged: true },
        { color: "amber", stat: "Parkour Velocity", tauforged: false },
        { color: "azure", stat: "Health Regen", tauforged: false },
      ],
      skipRankUpBonus: true,
    })
    expect(stats.health.modified).toBe(250) // 100 + 150 flat
    expect(stats.abilityStrength.modified).toBe(115) // +15% tauforged
    expect(stats.sprintSpeed.modified).toBe(1) // parkour speed isn't sprint speed
    expect(stats.shield.modified).toBe(100)
  })
})
