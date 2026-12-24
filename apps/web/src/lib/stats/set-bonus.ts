import type { PlacedModInput } from "./parser"

// Sets whose bonus strengthens the set's own mods, by number of mods equipped
// (wiki.warframe.com/w/Set_Mods).
const SETS: Record<string, readonly number[]>[] = [
  {
    "Umbral Vitality": [1, 1.3, 1.8],
    "Umbral Fiber": [1, 1.3, 1.8],
    "Umbral Intensify": [1, 1.25, 1.75],
  },
  {
    "Sacrificial Steel": [1, 1.25],
    "Sacrificial Pressure": [1, 1.25],
  },
]

const setOf = (modName: string) => SETS.find((s) => Object.hasOwn(s, modName))

/** Set-bonus multiplier on a mod's stats with `equipped` mods of its set. */
export function setBonusMultiplier(modName: string, equipped: number): number {
  const bonuses = setOf(modName)?.[modName]
  return bonuses?.[Math.min(equipped, bonuses.length) - 1] ?? 1
}

/** {@link setBonusMultiplier} by mod name, counting the sets among `mods`. */
export function setMultipliers(
  mods: PlacedModInput[],
): (modName: string) => number {
  return (modName) => {
    const set = setOf(modName)
    if (!set) return 1
    const equipped = mods.filter((m) => Object.hasOwn(set, m.mod.name)).length
    return setBonusMultiplier(modName, equipped)
  }
}
