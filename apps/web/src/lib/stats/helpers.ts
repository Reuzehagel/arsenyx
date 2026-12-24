import { formatStat } from "@/lib/util/format"

import type { SourcedStat } from "./parser"
import type { StatContribution, StatType, StatValue } from "./types"

export function round(v: number, digits: number): number {
  const f = Math.pow(10, digits)
  return Math.round(v * f) / f
}

interface Accumulated {
  percent: number
  flat: number
  factor: number
  contributions: StatContribution[]
}

/** Sum the `flat_add` and `percent_add` contributions for a single stat type,
 *  with a contribution row per source. */
export function accumulate(
  statType: StatType,
  stats: SourcedStat[],
): Accumulated {
  const contributions: StatContribution[] = []
  let percent = 0
  let flat = 0
  let factor = 1
  for (const { type, operation, value, sourceName } of stats) {
    if (type !== statType || operation === "base_add") continue
    if (operation === "percent_add") percent += value
    else if (operation === "multiply") factor *= value
    else flat += value
    contributions.push({ name: sourceName, amount: value, operation })
  }
  return { percent, flat, factor, contributions }
}

/**
 * `base` with its percentages, then its flat additions, then its multipliers,
 * applied. Whether a multiplier (Catalyzing Shields) also scales flat additions
 * (shards) is UNCONFIRMED: the wiki doesn't say. Without them the order doesn't
 * matter.
 */
export function applyStat(
  base: number,
  { percent, flat, factor, contributions }: Accumulated,
  digits: number,
): StatValue {
  return {
    base: round(base, digits),
    modified: round((base * (1 + percent / 100) + flat) * factor, digits),
    contributions,
  }
}

export function formatWithSign(v: number, digits: number, unit = ""): string {
  return `${v >= 0 ? "+" : ""}${formatStat(v, digits)}${unit}`
}
