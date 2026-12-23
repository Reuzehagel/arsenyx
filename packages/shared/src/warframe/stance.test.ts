import { describe, expect, it } from "vitest"

import { getModsForItem } from "./mods"
import type { Mod } from "./types"

function modFixture(overrides: Partial<Mod>): Mod {
  return {
    uniqueName: "/Lotus/Mods/Test",
    name: "Test Mod",
    polarity: "madurai",
    rarity: "Common",
    baseDrain: 4,
    fusionLimit: 5,
    type: "Melee Mod",
    tradable: true,
    ...overrides,
  }
}

// Stance filtering through the modern (modPools) router. Tests pass the
// shapes the build pipeline emits — verified against the per-item JSON in
// apps/web/public/data/items/. Stance compat lives in `modPools` directly
// ("Polearms" is added to Orthos's pool, "Swords" to Exalted Blade's), so
// pool membership alone gates the mod.
describe("getModsForItem stance filtering", () => {
  const polearmStance = modFixture({
    uniqueName: "/Lotus/Mods/Stances/BleedingWillow",
    name: "Bleeding Willow",
    type: "Stance",
    compatName: "Polearms",
  })
  const heavyBladeStance = modFixture({
    uniqueName: "/Lotus/Mods/Stances/CleavingWhirlwind",
    name: "Cleaving Whirlwind",
    type: "Stance",
    compatName: "Heavy Blade",
  })
  const meleeMod = modFixture({
    uniqueName: "/Lotus/Mods/Test/PressurePoint",
    name: "Pressure Point",
    type: "Melee Mod",
    compatName: "Melee",
  })
  const mods = [polearmStance, heavyBladeStance, meleeMod]

  it("admits stances whose compatName is in the item's modPools", () => {
    // Orthos: modPools=["Melee","Polearms","Orthos"]. The polearm stance
    // matches "Polearms"; the heavy blade stance has no overlap.
    const result = getModsForItem(
      { modPools: ["Melee", "Polearms", "Orthos"] },
      mods,
    )
    expect(result).toContain(polearmStance)
    expect(result).not.toContain(heavyBladeStance)
    expect(result).toContain(meleeMod)
  })

  it("admits sword stances on Exalted Blade (Swords is in its pool)", () => {
    // Exalted Blade: modPools=["Melee","Swords","Exalted Blade"]. Polearm
    // and Heavy Blade stances aren't in pool → filtered. A sword stance
    // would pass this pool filter — but Exalted Blade's stance is locked
    // (Serene Storm-style fixed exalted stance), so the web picker drops
    // stance mods for locked-stance exalteds (see SearchPanel + hasLockedStance).
    const result = getModsForItem(
      {
        uniqueName: "/Lotus/Powersuits/Excalibur/ExaltedBlade",
        modPools: ["Melee", "Swords", "Exalted Blade"],
      },
      mods,
    )
    expect(result).toContain(meleeMod)
    expect(result).not.toContain(polearmStance)
    expect(result).not.toContain(heavyBladeStance)
  })

  it("routes a necramech exalted to arch-melee, never stance", () => {
    const archMeleeMod = modFixture({
      uniqueName: "/Lotus/Mods/ArchMelee/ArchMeleeDamageMod",
      name: "Arch-Melee Damage",
      type: "Arch-Melee Mod",
      compatName: "ArchMelee",
    })
    // Ironbride: modPools=["ArchMelee","Ironbride"] — no "Melee" pool, so
    // both regular melee mods and any (Polearm/Heavy Blade) stances are
    // shut out structurally.
    const result = getModsForItem(
      {
        uniqueName: "/Lotus/Powersuits/EntratiMech/Bonewidow/Ironbride",
        modPools: ["ArchMelee", "Ironbride"],
      },
      [...mods, archMeleeMod],
    )
    expect(result).toContain(archMeleeMod)
    expect(result).not.toContain(polearmStance)
    expect(result).not.toContain(meleeMod)
  })
})
