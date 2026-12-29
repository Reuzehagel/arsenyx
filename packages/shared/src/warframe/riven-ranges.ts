import { isFlatRivenStat, type RivenClass } from "./rivens"

/** Riven Disposition was retired in Update 44.1.3 (2026-10-22): every weapon's
 *  rivens now roll as the old 1.2 disposition did, and DE rescaled existing
 *  rivens to match. The hotfix's hour isn't known, so the whole day counts as
 *  before it. */
const DISPOSITION_RETIRED_BEFORE = Date.parse("2026-10-23T00:00:00Z")

/** Whether a build created at `createdAt` (ISO) may hold rivens typed in
 *  before dispositions were removed. */
export function mayPredateDispositionRemoval(createdAt: string): boolean {
  return Date.parse(createdAt) < DISPOSITION_RETIRED_BEFORE
}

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
 *  https://wiki.warframe.com/w/Riven_Mods. DE's ExportUpgrades disagrees on
 *  Ammo Efficiency, Parry Angle and pistol Weakpoint Damage / Critical Chance,
 *  and has no shotgun Zoom or melee spliced stats; the wiki's own range tables
 *  match its coefficients, so the wiki wins.
 *  shortcut: hand-copied (2026-12-02); move into build:items if DE starts
 *  rebalancing riven stats. */
export const RIVEN_BASE_COEFFICIENTS: Record<
  string,
  readonly (number | null)[]
> = {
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
  "Additional Combo Count Chance": [null, null, null, null, 0.00653],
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

/** Bonus and malus multiplier by positive count, then negative count, per the
 *  wiki's "Attribute Value Formula". */
const TRAIT_COUNT_MULTIPLIER: Record<
  2 | 3,
  Record<0 | 1, { bonus: number; malus: number }>
> = {
  2: { 0: { bonus: 0.99, malus: 0 }, 1: { bonus: 1.2375, malus: 0.495 } },
  3: { 0: { bonus: 0.75, malus: 0 }, 1: { bonus: 0.9375, malus: 0.75 } },
}

/** Rank factor 10 × (8 + 1) at max rank, times the fixed 1.2 disposition. */
const MAX_RANK_SCALE = 90 * 1.2

/** Per the wiki these only ever roll as the negative trait. */
const NEGATIVE_ONLY_STATS: ReadonlySet<string> = new Set([
  "Chance to Gain Combo Count",
])

export type RivenSide = "positive" | "negative"

/** How many traits the riven has; undefined while that's still unknown (a
 *  half-filled dialog), which widens the range to cover every real riven. */
export interface RivenShape {
  positives?: 2 | 3
  negatives?: 0 | 1
}

export interface RivenRange {
  min: number
  max: number
}

/** The values a max-rank riven can roll for `stat`, as magnitudes in the units
 *  the editor stores (percent, or the flat number for flat stats). Undefined
 *  when the stat can't roll on this class or side. */
export function rivenStatRange(
  cls: RivenClass,
  stat: string,
  shape: RivenShape,
  side: RivenSide,
): RivenRange | undefined {
  const base = RIVEN_BASE_COEFFICIENTS[stat]?.[CLASS_COLUMN[cls]]
  if (base == null) return undefined
  if (side === "positive" && NEGATIVE_ONLY_STATS.has(stat)) return undefined

  const positiveCounts = shape.positives ? [shape.positives] : ([2, 3] as const)
  const negativeCounts =
    side === "negative"
      ? ([1] as const)
      : shape.negatives !== undefined
        ? [shape.negatives]
        : ([0, 1] as const)
  const multipliers = positiveCounts.flatMap((p) =>
    negativeCounts.map((n) => {
      const m = TRAIT_COUNT_MULTIPLIER[p][n]
      return side === "positive" ? m.bonus : m.malus
    }),
  )
  const unit = isFlatRivenStat(stat) ? 1 : 100
  const typical = Math.abs(base) * MAX_RANK_SCALE * unit
  return {
    min: typical * Math.min(...multipliers) * 0.9,
    max: typical * Math.max(...multipliers) * 1.1,
  }
}

/** The in-game card rounds to one decimal, so allow that much either side. */
const ROUNDING = 0.1

export function isInRivenRange(range: RivenRange, value: number): boolean {
  const v = Math.abs(value)
  return v >= range.min - ROUNDING && v <= range.max + ROUNDING
}

/** "96.2–117.6", to the card's one decimal. */
export function formatRivenRange(range: RivenRange): string {
  const oneDecimal = (n: number) => String(Math.round(n * 10) / 10)
  return `${oneDecimal(range.min)}–${oneDecimal(range.max)}`
}
