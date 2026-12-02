import { isFlatRivenStat } from "./rivens"
import type { BrowseCategory, RivenStats } from "./types"

/** Riven Disposition was retired in Update 44.1.3: every weapon's rivens now
 *  roll as the old 1.2 disposition did, and DE rescaled existing rivens to
 *  match. A riven saved before this date may not match the riven in-game. */
export const RIVEN_DISPOSITION_RETIRED_AT = "2026-10-22"

export type RivenClass = "rifle" | "shotgun" | "pistol" | "archgun" | "melee"

const CLASS_COLUMN: Record<RivenClass, number> = {
  rifle: 0,
  shotgun: 1,
  pistol: 2,
  archgun: 3,
  melee: 4,
}

/** Base coefficient `b` per stat, columns [rifle, shotgun, pistol/kitgun,
 *  archgun, melee/zaw], null where the stat can't roll. From the "Base Values"
 *  and "Spliced Values" coefficient tables on
 *  https://wiki.warframe.com/w/Riven_Mods. DE's ExportUpgrades agrees on every
 *  stat but Ammo Efficiency and Parry Angle, where the wiki's own range tables
 *  match the wiki's coefficients, so the wiki wins.
 *  shortcut: hand-copied (2026-12-02); move into build:items if DE starts
 *  rebalancing riven stats. */
const BASE: Record<string, readonly (number | null)[]> = {
  "Ammo Maximum": [0.00555, 0.01, 0.01, 0.0111, null],
  "Critical Chance": [0.016666, 0.01, 0.016666, 0.0111, 0.02],
  "Critical Chance for Slide Attack": [null, null, null, null, 0.013334],
  "Critical Damage": [0.013333, 0.01, 0.01, 0.0089, 0.01],
  Damage: [0.0183333, 0.0183, 0.0244, 0.0111, 0.0183],
  "Fire Rate": [0.00667, 0.01, 0.0083, 0.00667, null],
  "Attack Speed": [null, null, null, null, 0.0061],
  "Projectile Speed": [0.01, 0.01, 0.01, null, null],
  "Magazine Capacity": [0.005555, 0.005555, 0.005555, 0.0067, null],
  Multishot: [0.01, 0.0133, 0.0133, 0.0067, null],
  "Punch Through": [0.03, 0.03, 0.03, 0.03, null],
  "Reload Speed": [0.005555, 0.005555, 0.005555, 0.0111, null],
  "Status Chance": [0.01, 0.01, 0.01, 0.0067, 0.01],
  "Status Duration": [0.01111, 0.01111, 0.01111, 0.01111, 0.01111],
  "Weapon Recoil": [-0.01, -0.01, -0.01, -0.01, null],
  Zoom: [0.006666, 0.004666, 0.0089, 0.006666, null],
  Impact: [0.013333, 0.013333, 0.013333, 0.01, 0.0133],
  Puncture: [0.01333, 0.01333, 0.01333, 0.01, 0.0133],
  Slash: [0.013333, 0.013333, 0.013333, 0.01, 0.0133],
  Heat: [0.01, 0.01, 0.01, 0.0133, 0.01],
  Cold: [0.01, 0.01, 0.01, 0.0133, 0.01],
  Electricity: [0.01, 0.01, 0.01, 0.0133, 0.01],
  Toxin: [0.01, 0.01, 0.01, 0.0133, 0.01],
  "Damage to Corpus": [0.005, 0.005, 0.005, 0.005, 0.005],
  "Damage to Grineer": [0.005, 0.005, 0.005, 0.005, 0.005],
  "Damage to Infested": [0.005, 0.005, 0.005, 0.005, 0.005],
  "Combo Duration": [null, null, null, null, 0.09],
  "Initial Combo": [null, null, null, null, 0.27224],
  "Heavy Attack Efficiency": [null, null, null, null, 0.00816],
  "Chance to Gain Combo Count": [null, null, null, null, -0.01165],
  "Finisher Damage": [null, null, null, null, 0.0133],
  Range: [null, null, null, null, 0.02158],
  // Spliced
  "Ammo Efficiency": [-0.005, -0.005, -0.005, -0.005, null],
  "Blast Damage": [0.01, 0.01, 0.01, 0.01, 0.01],
  "Corrosive Damage": [0.01, 0.01, 0.01, 0.01, 0.01],
  "Gas Damage": [0.01, 0.01, 0.01, 0.01, 0.01],
  "Magnetic Damage": [0.01, 0.01, 0.01, 0.01, 0.01],
  "Radiation Damage": [0.01, 0.01, 0.01, 0.01, 0.01],
  "Viral Damage": [0.01, 0.01, 0.01, 0.01, 0.01],
  "Status Damage": [0.01, 0.01, 0.01, 0.01, 0.01],
  "Damage vs. Orokin": [0.005, 0.005, 0.005, 0.005, 0.005],
  "Damage vs. Scaldra": [0.005, 0.005, 0.005, 0.005, 0.005],
  "Damage vs. Techrot": [0.005, 0.005, 0.005, 0.005, 0.005],
  "Reload While Holstered": [0.01, 0.01, 0.01, null, null],
  "Weakpoint Damage": [0.025, 0.025, 0.025, 0.025, null],
  "Weakpoint Critical Chance": [0.0275, 0.0275, 0.0275, 0.0275, null],
  "Heavy Attack Wind Up Speed": [null, null, null, null, 0.0133],
  "Melee Damage On Heavy Attack": [null, null, null, null, 0.0133],
  "Slam Attack Damage": [null, null, null, null, 0.0133],
  "Parry Angle": [null, null, null, null, 0.009],
}

/** Bonus / malus multiplier by [positives][has negative], per the wiki's
 *  "Attribute Value Formula". */
const MULTIPLIER: Record<number, [bonus: number, malus: number][]> = {
  2: [
    [0.99, 0],
    [1.2375, 0.495],
  ],
  3: [
    [0.75, 0],
    [0.9375, 0.75],
  ],
}

/** rank factor 10 × (8 + 1) at max rank, times the fixed 1.2 disposition. */
const SCALE = 90 * 1.2

/** Which riven a weapon takes. Rifle rivens fit every non-shotgun primary,
 *  shotgun rivens primary shotguns, pistol rivens every secondary (sidearm
 *  shotguns included); robotic weapons use their weapon class's values
 *  (wiki, Riven Mods). */
export function rivenClassFor(
  category: BrowseCategory,
  displayClass?: string,
): RivenClass {
  if (category === "melee") return "melee"
  if (category === "archwing") return "archgun"
  if (category === "secondary") return "pistol"
  if (displayClass === "Shotgun") return "shotgun"
  if (category === "companion-weapons") {
    if (displayClass === "Pistol") return "pistol"
    if (displayClass === "Melee" || displayClass === "Glaive") return "melee"
  }
  return "rifle"
}

export interface RivenRange {
  min: number
  max: number
}

/** The values a max-rank riven can roll for `stat`, as magnitudes in the units
 *  the editor stores (percent, or the flat number for flat stats). Undefined
 *  when the stat can't roll on this class or the trait count isn't a real
 *  riven's (2–3 positives, 0–1 negative). */
export function rivenStatRange(
  cls: RivenClass,
  stat: string,
  shape: { positives: number; negatives: number },
  side: "positive" | "negative",
  displayClass?: string,
): RivenRange | undefined {
  const b = BASE[stat]?.[CLASS_COLUMN[cls]]
  const row = MULTIPLIER[shape.positives]?.[shape.negatives]
  if (b == null || !row) return undefined
  const mult = side === "positive" ? row[0] : row[1]
  if (mult === 0) return undefined
  const bow = stat === "Fire Rate" && displayClass === "Bow" ? 2 : 1
  const unit = isFlatRivenStat(stat) ? 1 : 100
  const mid = Math.abs(b) * SCALE * mult * bow * unit
  return { min: mid * 0.9, max: mid * 1.1 }
}

/** The in-game card rounds to one decimal, so allow that much either side. */
const ROUNDING = 0.1

export function isInRivenRange(range: RivenRange, value: number): boolean {
  const v = Math.abs(value)
  return v >= range.min - ROUNDING && v <= range.max + ROUNDING
}

/** Stats on this riven whose value can't roll today. Stats without a known
 *  range are skipped, never reported. */
export function outOfRangeRivenStats(
  stats: RivenStats,
  cls: RivenClass,
  displayClass?: string,
): string[] {
  const shape = {
    positives: stats.positives.length,
    negatives: stats.negatives.length,
  }
  const check =
    (side: "positive" | "negative") => (s: RivenStats["positives"][number]) => {
      const range = rivenStatRange(cls, s.stat, shape, side, displayClass)
      return range !== undefined && !isInRivenRange(range, s.value)
    }
  return [
    ...stats.positives.filter(check("positive")),
    ...stats.negatives.filter(check("negative")),
  ].map((s) => s.stat)
}
