import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

import type { Gun, Mod } from "@arsenyx/shared/warframe/types"
import { describe, expect, it } from "vitest"

import allMods from "../../../public/data/mods-all.json"
import { DAMAGE_TYPE_LABELS } from "./types"
import { calculateWeaponStats } from "./weapon"

function makeWeapon(overrides: Partial<Gun> = {}): Gun {
  return {
    name: "Test",
    uniqueName: "/Lotus/Test",
    tradable: false,
    type: "Rifle",
    damage: {},
    totalDamage: 0,
    criticalChance: 0.05,
    criticalMultiplier: 1.5,
    procChance: 0.1,
    fireRate: 12,
    magazineSize: 40,
    reloadTime: 2,
    ...(overrides as object),
  } as unknown as Gun
}

// Uses the in-game color-tag format that the parser recognizes via
// COLOR_TAG_PATTERN, e.g. "+90% <DT_FIRE_COLOR>Heat".
function elementMod(
  name: string,
  pct: number,
  colorTag: string,
  label: string,
): Mod {
  return {
    name,
    levelStats: [{ stats: [`+${pct}% <${colorTag}>${label}`] }],
  } as unknown as Mod
}

function elemMap(stats: ReturnType<typeof calculateWeaponStats>) {
  const breakdown = stats.attackModes[0]!.damageBreakdown
  const map = new Map<string, number>()
  for (const e of breakdown.elemental) map.set(e.type, e.value)
  return map
}

// Regression: innate Electricity + Cold mod + Electricity mod must combine
// to a single Magnetic entry with no standalone Electricity left over. Per
// wiki, innate base elements fold into an already-established combination
// that contains their type.
describe("damage breakdown — innate + mod combination", () => {
  it("innate Electricity + Cold + Electricity mods → only Magnetic", () => {
    const weapon = makeWeapon({ damage: { electricity: 6 }, totalDamage: 6 })
    const stats = calculateWeaponStats({
      weapon,
      mods: [
        {
          mod: elementMod("Rime Rounds", 60, "DT_FREEZE_COLOR", "Cold"),
          rank: 0,
        },
        {
          mod: elementMod(
            "High Voltage",
            90,
            "DT_ELECTRICITY_COLOR",
            "Electricity",
          ),
          rank: 0,
        },
      ],
      arcanes: [],
    })
    const map = elemMap(stats)
    expect(map.has("magnetic")).toBe(true)
    expect(map.has("electricity")).toBe(false)
    expect(map.has("cold")).toBe(false)
  })

  it("innate Electricity + Cold mod alone → Magnetic", () => {
    const weapon = makeWeapon({ damage: { electricity: 6 }, totalDamage: 6 })
    const stats = calculateWeaponStats({
      weapon,
      mods: [
        {
          mod: elementMod("Rime Rounds", 90, "DT_FREEZE_COLOR", "Cold"),
          rank: 0,
        },
      ],
      arcanes: [],
    })
    const map = elemMap(stats)
    expect(map.has("magnetic")).toBe(true)
    expect(map.has("cold")).toBe(false)
    expect(map.has("electricity")).toBe(false)
  })

  it("innate Heat with no compatible mods stays standalone", () => {
    const weapon = makeWeapon({ damage: { heat: 10 }, totalDamage: 10 })
    const stats = calculateWeaponStats({ weapon, mods: [], arcanes: [] })
    const map = elemMap(stats)
    expect(map.has("heat")).toBe(true)
  })

  it("innate Cold + Heat mod combines to Blast (no leftover Cold)", () => {
    const weapon = makeWeapon({ damage: { cold: 10 }, totalDamage: 10 })
    const stats = calculateWeaponStats({
      weapon,
      mods: [
        { mod: elementMod("Hellfire", 90, "DT_FIRE_COLOR", "Heat"), rank: 0 },
      ],
      arcanes: [],
    })
    const map = elemMap(stats)
    expect(map.has("blast")).toBe(true)
    expect(map.has("cold")).toBe(false)
    expect(map.has("heat")).toBe(false)
  })

  it("innate Heat with two mods that combine — innate folds into combo", () => {
    // Heat mod + Cold mod → Blast (contains Heat). Innate Heat then folds
    // into Blast, not a standalone Heat entry.
    const weapon = makeWeapon({ damage: { heat: 10 }, totalDamage: 10 })
    const stats = calculateWeaponStats({
      weapon,
      mods: [
        { mod: elementMod("Hellfire", 90, "DT_FIRE_COLOR", "Heat"), rank: 0 },
        {
          mod: elementMod("Cryo Rounds", 90, "DT_FREEZE_COLOR", "Cold"),
          rank: 0,
        },
      ],
      arcanes: [],
    })
    const map = elemMap(stats)
    expect(map.has("blast")).toBe(true)
    expect(map.has("heat")).toBe(false)
    expect(map.has("cold")).toBe(false)
  })
})

// #426: the progenitor bonus is a second innate element, not a mod. Of the
// two innates, the earlier in Heat > Cold > Electricity > Toxin combines first.
describe("damage breakdown — progenitor bonus element", () => {
  const toxin = {
    mod: elementMod("Infected Clip", 90, "DT_POISON_COLOR", "Toxin"),
    rank: 0,
  }

  it("Cold weapon + bonus Electricity + Toxin mod → Viral + Electricity", () => {
    const weapon = makeWeapon({ damage: { cold: 10 }, totalDamage: 10 })
    const map = elemMap(
      calculateWeaponStats({
        weapon,
        mods: [toxin],
        arcanes: [],
        lichBonusElement: "Electricity",
      }),
    )
    expect([...map.keys()].sort()).toEqual(["electricity", "viral"])
  })

  it("Electricity weapon + bonus Heat + Toxin mod → Gas + Electricity", () => {
    const weapon = makeWeapon({ damage: { electricity: 10 }, totalDamage: 10 })
    const map = elemMap(
      calculateWeaponStats({
        weapon,
        mods: [toxin],
        arcanes: [],
        lichBonusElement: "Heat",
      }),
    )
    expect([...map.keys()].sort()).toEqual(["electricity", "gas"])
  })

  it("a mod of the bonus's element pulls the bonus forward", () => {
    // Toxin + Electricity mods → Corrosive; the bonus Electricity folds into
    // it, leaving the weapon's innate Cold alone.
    const weapon = makeWeapon({ damage: { cold: 10 }, totalDamage: 10 })
    const map = elemMap(
      calculateWeaponStats({
        weapon,
        mods: [
          toxin,
          {
            mod: elementMod(
              "Stormbringer",
              90,
              "DT_ELECTRICITY_COLOR",
              "Electricity",
            ),
            rank: 0,
          },
        ],
        arcanes: [],
        lichBonusElement: "Electricity",
      }),
    )
    expect([...map.keys()].sort()).toEqual(["cold", "corrosive"])
  })

  it("is base damage, so elemental and damage mods scale with it", () => {
    // Kuva Nukor: 21 base + 12.6 Heat. Deep Freeze adds 90% of that 33.6.
    const weapon = makeWeapon({ damage: { radiation: 21 }, totalDamage: 21 })
    const cold = elementMod("Deep Freeze", 90, "DT_FREEZE_COLOR", "Cold")
    const damage = {
      name: "Hornet Strike",
      levelStats: [{ stats: ["+100% Damage"] }],
    } as unknown as Mod
    const total = (...mods: Mod[]) => {
      const stats = calculateWeaponStats({
        weapon,
        mods: mods.map((mod) => ({ mod, rank: 0 })),
        arcanes: [],
        lichBonusElement: "Heat",
      })
      return { ...stats.attackModes[0]!.totalDamage, map: elemMap(stats) }
    }
    expect(total().base).toBeCloseTo(33.6)
    expect(total(cold).map.get("blast")).toBeCloseTo(42.84)
    expect(total(cold).map.get("radiation")).toBe(21)
    expect(total(cold, damage).map.get("blast")).toBeCloseTo(85.68)
  })

  it("Impact joins the weapon's own Impact", () => {
    const stats = calculateWeaponStats({
      weapon: makeWeapon({ damage: { impact: 40, slash: 60 } }),
      mods: [],
      arcanes: [],
      lichBonusElement: "Impact",
    })
    expect(
      stats.attackModes[0]!.damageBreakdown.physical.map((e) => [
        e.type,
        e.value,
      ]),
    ).toEqual([
      ["impact", 100],
      ["slash", 60],
    ])
  })

  it("two innates with no mods combine (Cold + bonus Electricity → Magnetic)", () => {
    const weapon = makeWeapon({ damage: { cold: 10 }, totalDamage: 10 })
    const map = elemMap(
      calculateWeaponStats({
        weapon,
        mods: [],
        arcanes: [],
        lichBonusElement: "Electricity",
      }),
    )
    expect([...map.keys()]).toEqual(["magnetic"])
  })
})

// Regression (#313): a weapon whose only base damage is a COMBINED element
// (Nukor's 100% Radiation, Lizzie's Viral/Magnetic/Cold/Corrosive waves) used
// to compute a zero modded base, so every elemental mod added literally
// nothing. Innate combined elements are part of the base damage a mod's
// percentage is a share of, exactly like innate base elements.
describe("damage breakdown — innate combined-element base", () => {
  it("scales an elemental mod off innate combined-element damage", () => {
    const weapon = makeWeapon({ damage: { viral: 100 }, totalDamage: 100 })
    const stats = calculateWeaponStats({
      weapon,
      mods: [
        {
          mod: elementMod("Cryo Rounds", 90, "DT_FREEZE_COLOR", "Cold"),
          rank: 0,
        },
      ],
      arcanes: [],
    })
    const map = elemMap(stats)
    // Innate Viral survives untouched; Cold is 90% of the 100 base.
    expect(map.get("viral")).toBe(100)
    expect(map.get("cold")).toBe(90)
    expect(stats.attackModes[0]!.totalDamage.modified).toBe(190)
  })

  it("compounds base-damage mods into the innate combined base", () => {
    // Serration (+165%) lifts the base to 265, so a 90% Cold mod adds 238.5.
    const weapon = makeWeapon({ damage: { viral: 100 }, totalDamage: 100 })
    const stats = calculateWeaponStats({
      weapon,
      mods: [
        {
          mod: {
            name: "Serration",
            levelStats: [{ stats: ["+165% Damage"] }],
          } as unknown as Mod,
          rank: 0,
        },
        {
          mod: elementMod("Cryo Rounds", 90, "DT_FREEZE_COLOR", "Cold"),
          rank: 0,
        },
      ],
      arcanes: [],
    })
    const map = elemMap(stats)
    expect(map.get("viral")).toBe(265)
    expect(map.get("cold")).toBeCloseTo(238.5, 1)
  })

  it("folds innate Viral into the Viral the mods make (one row, not two)", () => {
    // Lizzie's Viral Wave with Cryo Rounds + Infected Clip: the mods pair into
    // Viral and the weapon is innately Viral. A damage type is one number
    // in-game, so the two must merge rather than render as separate rows.
    const weapon = makeWeapon({ damage: { viral: 100 }, totalDamage: 100 })
    const stats = calculateWeaponStats({
      weapon,
      mods: [
        {
          mod: elementMod("Cryo Rounds", 90, "DT_FREEZE_COLOR", "Cold"),
          rank: 0,
        },
        {
          mod: elementMod("Infected Clip", 90, "DT_POISON_COLOR", "Toxin"),
          rank: 0,
        },
      ],
      arcanes: [],
    })
    const elemental = stats.attackModes[0]!.damageBreakdown.elemental
    expect(elemental.map((e) => e.type)).toEqual(["viral"])
    // 90% + 90% of the 100 base = 180, plus the innate 100.
    expect(elemental[0]!.value).toBe(280)
    expect(stats.attackModes[0]!.totalDamage.modified).toBe(280)
  })

  it("leaves a mixed physical + innate combined weapon unchanged", () => {
    // 10 impact + 10 blast = 20 base; a 90% Heat mod adds 18.
    const weapon = makeWeapon({
      damage: { impact: 10, blast: 10 },
      totalDamage: 20,
    })
    const stats = calculateWeaponStats({
      weapon,
      mods: [
        { mod: elementMod("Hellfire", 90, "DT_FIRE_COLOR", "Heat"), rank: 0 },
      ],
      arcanes: [],
    })
    const map = elemMap(stats)
    expect(map.get("blast")).toBe(10)
    expect(map.get("heat")).toBe(18)
  })
})

describe("combo-scaled mods", () => {
  it("count at 12x combo with max stacks on, and not otherwise", () => {
    const bloodRush = {
      name: "Blood Rush",
      levelStats: [
        { stats: ["+40% Critical Chance stacks with Combo Multiplier"] },
      ],
    } as unknown as Mod
    const crit = (showMaxStacks: boolean) =>
      calculateWeaponStats({
        weapon: makeWeapon({ damage: { slash: 100 }, criticalChance: 0.2 }),
        mods: [{ mod: bloodRush, rank: 0 }],
        arcanes: [],
        showMaxStacks,
      }).attackModes[0]!.criticalChance.modified
    expect(crit(false)).toBe(20)
    expect(crit(true)).toBe(108)
  })
})

it("labels the finisher damage of Shadow Clones", () => {
  const entries = calculateWeaponStats({
    weapon: makeWeapon({ damage: { finisher: 100 } }),
    mods: [],
    arcanes: [],
  }).attackModes[0]!.damageBreakdown.elemental
  expect(entries.map((e) => DAMAGE_TYPE_LABELS[e.type])).toEqual(["Finisher"])
})

describe("Tau damage", () => {
  const TAU = elementMod("Sensate", 90, "DT_SENTIENT_COLOR", "Tau Damage")
  const IMPACT = elementMod("Heavy Trauma", 150, "DT_IMPACT_COLOR", "Impact")
  const SLASH = elementMod("Fanged", 120, "DT_SLASH_COLOR", "Slash")
  const RENDING = {
    name: "Rending Strike",
    levelStats: [
      {
        stats: [
          "+90% <DT_SLASH_COLOR>Slash",
          "+110% <DT_PUNCTURE_COLOR>Puncture",
        ],
      },
    ],
  } as unknown as Mod
  const ALL_PHYSICAL = { impact: 20, puncture: 20, slash: 60 }

  const breakdown = (damage: Gun["damage"], ...mods: Mod[]) => {
    const { physical, elemental } = calculateWeaponStats({
      weapon: makeWeapon({ damage }),
      mods: mods.map((mod) => ({ mod, rank: 0 })),
      arcanes: [],
    }).attackModes[0]!.damageBreakdown
    return Object.fromEntries(
      [...physical, ...elemental].map((e) => [e.type, e.value]),
    )
  }

  // Read off the in-game arsenal, all three mods at rank 0.
  describe("matches the game when two physical mods compete", () => {
    const base = { impact: 28.8, puncture: 28.8, slash: 134.4 }
    const trauma = elementMod("Heavy Trauma", 25, "DT_IMPACT_COLOR", "Impact")
    const buzzKill = elementMod("Buzz Kill", 30, "DT_SLASH_COLOR", "Slash")
    const sensate = elementMod(
      "Sensate Strike",
      15,
      "DT_SENTIENT_COLOR",
      "Tau Damage",
    )
    const shown = (...mods: Mod[]) =>
      Object.fromEntries(
        Object.entries(breakdown(base, ...mods)).map(([type, value]) => [
          type,
          Math.round(value * 10) / 10,
        ]),
      )

    it("Heavy Trauma first makes Bind", () => {
      expect(shown(trauma, buzzKill, sensate)).toEqual({
        bind: 64.8,
        puncture: 28.8,
        slash: 174.7,
      })
    })

    it("Buzz Kill first makes Rend", () => {
      expect(shown(buzzKill, trauma, sensate)).toEqual({
        impact: 36,
        puncture: 28.8,
        rend: 203.5,
      })
    })
  })

  it("counts innate Tau, also as the base of elemental mods", () => {
    const cold = elementMod("Cryo Rounds", 90, "DT_FREEZE_COLOR", "Cold")
    expect(breakdown({ tau: 30 }, cold)).toEqual({ tau: 30, cold: 27 })
  })

  it("stays Tau without a mod for a physical type the weapon has", () => {
    expect(breakdown(ALL_PHYSICAL, TAU)).toEqual({ ...ALL_PHYSICAL, tau: 90 })
    expect(breakdown({ slash: 100 }, TAU, IMPACT)).toEqual({
      slash: 100,
      tau: 90,
    })
  })

  it("combines with the modded physical type", () => {
    // Tau is 90% of the 100 base, which the Slash mod doesn't raise.
    expect(breakdown(ALL_PHYSICAL, TAU, SLASH)).toEqual({
      impact: 20,
      puncture: 20,
      rend: 222,
    })
  })

  it("makes Marrow in the wiki's example of several physical mods", () => {
    expect(breakdown(ALL_PHYSICAL, RENDING, TAU, IMPACT)).toEqual({
      impact: 50,
      marrow: 132,
      slash: 114,
    })
  })

  it("skips a modded type the weapon lacks", () => {
    expect(breakdown({ slash: 100 }, IMPACT, SLASH, TAU)).toEqual({
      rend: 310,
    })
  })
})

describe("crit / status percent scaling", () => {
  // Regression: Pox/Sporothrix have a 1% base crit. The wiki per-attack
  // crit_chance is stored as a percentage (1 = 1%), so it must be used as-is.
  // The old heuristic (×100 for any value ≤ 1) inflated it to 100%.
  it("uses a sub-1% wiki attack crit_chance as a literal percent", () => {
    const weapon = makeWeapon({
      criticalChance: 0.0099999998,
      procChance: 0.0099999998,
      damage: { impact: 10 },
      totalDamage: 10,
      attacks: [
        {
          name: "Spore Impact",
          damage: { impact: 10 },
          crit_chance: 1,
          crit_mult: 2,
          status_chance: 1,
        },
      ],
    })
    const stats = calculateWeaponStats({ weapon, mods: [], arcanes: [] })
    const mode = stats.attackModes[0]!
    expect(mode.criticalChance.base).toBe(1)
    expect(mode.criticalChance.modified).toBe(1)
    expect(mode.statusChance.base).toBe(1)
  })

  it("keeps full-scale wiki attack crit_chance unchanged (35 → 35%)", () => {
    const weapon = makeWeapon({
      criticalChance: 0.35,
      damage: { impact: 10 },
      totalDamage: 10,
      attacks: [
        { name: "Normal Attack", damage: { impact: 10 }, crit_chance: 35 },
      ],
    })
    const stats = calculateWeaponStats({ weapon, mods: [], arcanes: [] })
    expect(stats.attackModes[0]!.criticalChance.base).toBe(35)
  })

  it("converts the DE 0–1 ratio for weapons without per-attack data", () => {
    // No `attacks` array → falls back to weapon.criticalChance (a ratio).
    const weapon = makeWeapon({
      criticalChance: 0.05,
      procChance: 0.1,
      damage: { impact: 10 },
      totalDamage: 10,
    })
    const stats = calculateWeaponStats({ weapon, mods: [], arcanes: [] })
    const mode = stats.attackModes[0]!
    expect(mode.criticalChance.base).toBe(5)
    expect(mode.statusChance.base).toBeCloseTo(10)
  })
})

// Regression: the riven dialog accepts a hand-typed negative, and share /
// import codes carry arbitrary values, so a −100% Reload Speed sum can reach
// the calculator. `base / (1 + percent/100)` divides by zero there.
describe("reload time — degenerate reload speed sums", () => {
  function reloadMod(pct: number): Mod {
    return {
      name: `Reload ${pct}`,
      levelStats: [{ stats: [`${pct > 0 ? "+" : ""}${pct}% Reload Speed`] }],
    } as unknown as Mod
  }

  it("stays finite at exactly −100% reload speed", () => {
    const stats = calculateWeaponStats({
      weapon: makeWeapon({ reloadTime: 2, damage: { impact: 10 } }),
      mods: [{ mod: reloadMod(-100), rank: 0 }],
      arcanes: [],
    })
    const reload = stats.attackModes[0]!.reloadTime!
    // 2 / 0.01 — the floored divisor. Unguarded this is Infinity, so the
    // exact value is what proves the guard is on the path.
    expect(reload.modified).toBe(200)
    expect(reload.modified).toBeGreaterThan(0)
  })

  it("never reports a negative reload time below −100%", () => {
    const stats = calculateWeaponStats({
      weapon: makeWeapon({ reloadTime: 2, damage: { impact: 10 } }),
      mods: [{ mod: reloadMod(-250), rank: 0 }],
      arcanes: [],
    })
    expect(stats.attackModes[0]!.reloadTime!.modified).toBeGreaterThan(0)
  })
})

// Riven Range rolls flat metres (+1.5 Range), not a percentage of base range.
describe("riven range", () => {
  it("adds riven Range as flat metres", () => {
    const riven = {
      name: "Riven Mod",
      rivenStats: {
        positives: [{ stat: "Range", value: 1.5 }],
        negatives: [],
      },
    } as unknown as Mod
    const stats = calculateWeaponStats({
      weapon: makeWeapon({ range: 2, damage: { impact: 10 } } as Partial<Gun>),
      mods: [{ mod: riven, rank: 0 }],
      arcanes: [],
    })
    expect(stats.attackModes[0]!.range!.modified).toBe(3.5)
  })
})

// Riven elemental stats are applied bottom-to-top
describe("riven elemental ordering", () => {
  it("combines Riven elemental stats bottom-to-top", () => {
    const weapon = makeWeapon({
      damage: { impact: 100 },
      totalDamage: 100,
    })

    const riven = {
      name: "Riven Mod",
      rivenStats: {
        positives: [
          { stat: "Heat", value: 90 },
          { stat: "Toxin", value: 90 },
        ],
        negatives: [],
      },
    } as unknown as Mod

    const stats = calculateWeaponStats({
      weapon,
      mods: [
        {
          mod: elementMod(
            "Stormbringer",
            90,
            "DT_ELECTRICITY_COLOR",
            "Electricity",
          ),
          rank: 0,
        },
        {
          mod: riven,
          rank: 0,
        },
      ],
      arcanes: [],
    })

    const map = elemMap(stats)

    expect(map.get("corrosive")).toBe(180)
    expect(map.get("heat")).toBe(90)

    expect(map.has("radiation")).toBe(false)
    expect(map.has("toxin")).toBe(false)
  })
})

// Spliced riven elements (Update 44.1) are named "<Element> Damage" and apply
// directly as that combined element, like a riven rolling the element itself.
describe("riven spliced elements", () => {
  it("applies a spliced Viral Damage stat as Viral", () => {
    const riven = {
      name: "Riven Mod",
      rivenStats: {
        positives: [{ stat: "Viral Damage", value: 90 }],
        negatives: [],
      },
    } as unknown as Mod
    const stats = calculateWeaponStats({
      weapon: makeWeapon({ damage: { impact: 100 }, totalDamage: 100 }),
      mods: [{ mod: riven, rank: 0 }],
      arcanes: [],
    })
    expect(elemMap(stats).get("viral")).toBe(90)
  })
})

describe("incarnon perk stats", () => {
  const weapon = makeWeapon({
    attacks: [
      {
        name: "Normal Attack",
        damage: { impact: 10, slash: 30 },
        crit_chance: 10,
      },
      { name: "Incarnon Form", damage: { heat: 50 }, crit_chance: 30 },
    ],
  } as Partial<Gun>)
  const serration = {
    name: "Serration",
    levelStats: [{ stats: ["+100% Damage"] }],
  } as unknown as Mod

  it("adds Base perks before mods and scopes magazine/reload to normal attacks", () => {
    const stats = calculateWeaponStats({
      weapon,
      mods: [{ mod: serration, rank: 0 }],
      arcanes: [],
      incarnonStats: [
        { type: "damage", value: 20, operation: "base_add", sourceName: "P" },
        {
          type: "critical_chance",
          value: 12,
          operation: "base_add",
          sourceName: "P",
        },
        {
          type: "magazine_size",
          value: 10,
          operation: "base_add",
          attackScope: "normal",
          sourceName: "P",
        },
        {
          type: "reload_speed",
          value: 50,
          operation: "percent_add",
          attackScope: "normal",
          sourceName: "P",
        },
      ],
    })
    const [normal, form] = stats.attackModes
    // (40 + 20) per pellet, split 1:3, then ×2 Serration.
    expect(normal!.totalDamage.modified).toBe(120)
    expect(normal!.criticalChance.modified).toBe(22)
    expect(normal!.magazineSize!.modified).toBe(50)
    expect(normal!.reloadTime!.modified).toBeCloseTo(2 / 1.5)
    expect(form!.totalDamage.modified).toBe(140)
    expect(form!.criticalChance.modified).toBe(42)
    expect(form!.magazineSize!.modified).toBe(40)
    expect(form!.reloadTime!.modified).toBe(2)
  })
})

const textMod = (name: string, ...stats: string[]): Mod =>
  ({ name, levelStats: [{ stats }] }) as unknown as Mod

const modeWith = (weapon: Partial<Gun>, ...mods: Mod[]) =>
  calculateWeaponStats({
    weapon: makeWeapon(weapon),
    mods: mods.map((mod) => ({ mod, rank: 0 })),
    arcanes: [],
  }).attackModes[0]!

describe("pellets", () => {
  // Hek: 7 pellets of 75 damage. The wiki's arsenal total is 525, and
  // Hell's Chamber makes 15.4 pellets (wiki.warframe.com/w/Multishot).
  const HEK: Partial<Gun> = {
    attacks: [
      {
        name: "Normal Attack",
        multishot: 7,
        damage: { impact: 11.25, puncture: 48.75, slash: 15 },
      },
    ],
  }

  it("counts an attack's own pellets", () => {
    const { multishot, totalDamage } = modeWith(HEK)
    expect(multishot.modified * totalDamage.modified).toBe(525)
  })

  it("multiplies them by the multishot bonus", () => {
    const hells = textMod("Hell's Chamber", "+120% Multishot")
    expect(modeWith(HEK, hells).multishot.modified).toBe(15.4)
  })
})

describe("bows", () => {
  const SPEED_TRIGGER = textMod("Speed Trigger", "+60% Fire Rate (x2 for Bows)")
  const RIVEN = {
    name: "Riven Mod",
    rivenStats: {
      positives: [{ stat: "Fire Rate", value: 50 }],
      negatives: [],
    },
  } as unknown as Mod

  it("doubles mods and rivens marked (x2 for Bows)", () => {
    const bow = { fireRate: 1, modPools: ["Rifle", "Bow"] }
    expect(modeWith(bow, SPEED_TRIGGER).fireRate.modified).toBe(2.2)
    expect(modeWith(bow, RIVEN).fireRate.modified).toBe(2)
  })

  it("ignores magazine mods", () => {
    const bow = { magazineSize: 1, modPools: ["Rifle", "Bow"] }
    const mod = textMod("Tainted Mag", "+66% Magazine Capacity")
    expect(modeWith(bow, mod).magazineSize!.modified).toBe(1)
  })

  it("leaves other weapons alone", () => {
    const rifle = { fireRate: 1, modPools: ["Rifle"] }
    expect(modeWith(rifle, SPEED_TRIGGER).fireRate.modified).toBe(1.6)
  })
})

// wiki.warframe.com/w/Set_Mods: both equipped, +275% crit and +137.5% damage.
describe("Sacrificial set bonus", () => {
  const STEEL = textMod("Sacrificial Steel", "+220% Critical Chance")
  const PRESSURE = textMod("Sacrificial Pressure", "+110% Melee Damage")
  const MELEE = { criticalChance: 0.2, damage: { slash: 100 } }

  it("applies only with both mods", () => {
    expect(modeWith(MELEE, STEEL).criticalChance.modified).toBe(64)
    const both = modeWith(MELEE, STEEL, PRESSURE)
    expect(both.criticalChance.modified).toBe(75)
    expect(both.totalDamage.modified).toBe(237.5)
  })
})

// Additive with other base-damage mods, and not for area damage:
// wiki.warframe.com/w/Condition_Overload_(Mechanic)
describe("damage per status on the target", () => {
  const catalogMod = (name: string): Mod => {
    const mod = (allMods as unknown as Mod[]).find((m) => m.name === name)
    if (!mod) throw new Error(`${name} isn't in the catalog`)
    return mod
  }
  const statsWith = (
    mods: Mod[],
    opts: { statusesOnTarget?: number; showMaxStacks?: boolean },
    weapon: Partial<Gun> = { damage: { slash: 100 } },
  ) =>
    calculateWeaponStats({
      weapon: makeWeapon(weapon),
      mods: mods.map((mod) => ({ mod, rank: 99 })),
      arcanes: [],
      ...opts,
    })
  const damageWith = (...args: Parameters<typeof statsWith>) =>
    statsWith(...args).attackModes.map((m) => m.totalDamage.modified)

  const CONDITION_OVERLOAD = catalogMod("Condition Overload")
  const APTITUDE = catalogMod("Galvanized Aptitude")
  const SERRATION = catalogMod("Serration")

  it("Condition Overload adds 80% per status", () => {
    expect(damageWith([CONDITION_OVERLOAD], { statusesOnTarget: 3 })).toEqual([
      340,
    ])
    expect(damageWith([CONDITION_OVERLOAD], { statusesOnTarget: 0 })).toEqual([
      100,
    ])
  })

  it("adds to Serration, with Max stacks on for Galvanized mods", () => {
    const mods = [SERRATION, APTITUDE]
    const max = { statusesOnTarget: 1, showMaxStacks: true }
    expect(damageWith(mods, max)).toEqual([345])
    expect(damageWith(mods, { statusesOnTarget: 1 })).toEqual([265])
  })

  it.each([
    ["Cull the Weak", 60, 60],
    ["Galvanized Savvy", 80, 0],
    ["Galvanized Shot", 120, 0],
  ])("%s adds %i% per status at full stacks", (name, atMax, without) => {
    const added = (showMaxStacks: boolean) => {
      const at = (statusesOnTarget: number) =>
        damageWith([catalogMod(name)], { statusesOnTarget, showMaxStacks })[0]!
      return at(2) - at(0)
    }
    expect(added(true)).toBe(atMax * 2)
    expect(added(false)).toBe(without * 2)
  })

  it("names the mod among the damage contributions", () => {
    const [mode] = statsWith([CONDITION_OVERLOAD], {
      statusesOnTarget: 3,
    }).attackModes
    expect(mode!.totalDamage.contributions).toEqual([
      {
        name: "Condition Overload",
        amount: 240,
        operation: "percent_add",
        group: "Base Damage",
      },
    ])
  })

  it("leaves area damage and slams alone", () => {
    const weapon = {
      attacks: [
        { name: "Normal Attack", damage: { slash: 100 } },
        { name: "Throw", shot_type: "Thrown", damage: { slash: 100 } },
        { name: "Slam Attack", shot_type: "AoE", damage: { blast: 100 } },
      ],
    } as Partial<Gun>
    const opts = { statusesOnTarget: 3 }
    expect(damageWith([CONDITION_OVERLOAD], opts, weapon)).toEqual([
      340, 340, 100,
    ])
  })

  it.each([
    "Condition Overload",
    "Cull the Weak",
    "Galvanized Aptitude",
    "Galvanized Savvy",
    "Galvanized Shot",
  ])("%s without statuses counts as if the line weren't there", (name) => {
    const mod = catalogMod(name)
    const stripped = {
      ...mod,
      levelStats: mod.levelStats!.map((level) => ({
        ...level,
        stats: level.stats.filter((s) => !s.includes("per Status Type")),
      })),
    } as Mod
    for (const showMaxStacks of [false, true]) {
      const expected = statsWith([stripped], { showMaxStacks })
      expect(statsWith([mod], { showMaxStacks })).toEqual(expected)
      expect(statsWith([mod], { showMaxStacks, statusesOnTarget: 0 })).toEqual(
        expected,
      )
    }
  })
})

it("every melee slam in the catalog is marked as area damage", () => {
  const dir = resolve(import.meta.dirname, "../../../public/data/items")
  const slams = readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".json"))
    .flatMap((file) => {
      const { attacks } = JSON.parse(
        readFileSync(resolve(dir, file), "utf8"),
      ) as Partial<Gun>
      return (attacks ?? []).filter((a) => /\bslam\b/i.test(a.name))
    })
  expect(slams.length).toBeGreaterThan(400)
  expect(slams.filter((a) => a.shot_type !== "AoE")).toEqual([])
})
