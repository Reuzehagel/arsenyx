import { rankUpFor } from "@arsenyx/shared/warframe/rankup"
import { findShardStat, shardValue } from "@arsenyx/shared/warframe/shards"
import type { PlacedShard, Warframe } from "@arsenyx/shared/warframe/types"

import { SHARD_COLOR_NAMES } from "@/lib/shards"

import { applyStatCap } from "./caps"
import { accumulate, applyStat, round } from "./helpers"
import {
  collectSourcedStats,
  type PlacedArcaneInput,
  type PlacedModInput,
  type SourcedStat,
} from "./parser"
import type { StatType, StatValue, WarframeStats } from "./types"

// wiki.warframe.com/w/Umbral_Set: Vitality/Fiber scale +30%/+80%, Intensify +25%/+75%
const UMBRAL_SET_BONUSES: Record<string, Record<number, number>> = {
  "Umbral Vitality": { 1: 1.0, 2: 1.3, 3: 1.8 },
  "Umbral Fiber": { 1: 1.0, 2: 1.3, 3: 1.8 },
  "Umbral Intensify": { 1: 1.0, 2: 1.25, 3: 1.75 },
}
const UMBRAL_MODS = new Set(Object.keys(UMBRAL_SET_BONUSES))

/** Set-bonus multiplier on an Umbral mod's stats with `equipped` Umbral mods. */
export function umbralSetMultiplier(modName: string, equipped: number): number {
  return UMBRAL_SET_BONUSES[modName]?.[Math.min(equipped, 3)] ?? 1
}

interface WarframeCalcInput {
  warframe: Warframe
  mods: PlacedModInput[]
  arcanes: PlacedArcaneInput[]
  shards: (PlacedShard | null)[]
  skipRankUpBonus?: boolean
  showMaxStacks?: boolean
}

export interface CompanionStats {
  health: StatValue
  shield: StatValue
  armor: StatValue
  energy: StatValue
}

interface CompanionCalcInput {
  companion: {
    name: string
    health?: number
    shield?: number
    armor?: number
    power?: number
  }
  mods: PlacedModInput[]
  arcanes: PlacedArcaneInput[]
  showMaxStacks?: boolean
}

export function calculateCompanionStats(
  input: CompanionCalcInput,
): CompanionStats {
  const { companion, mods, arcanes } = input
  const stats = collectSourcedStats(mods, arcanes, {
    showMaxStacks: input.showMaxStacks,
  })
  return {
    health: applyStat(companion.health ?? 0, accumulate("health", stats), 0),
    shield: applyStat(companion.shield ?? 0, accumulate("shield", stats), 0),
    armor: applyStat(companion.armor ?? 0, accumulate("armor", stats), 0),
    energy: applyStat(companion.power ?? 0, accumulate("energy", stats), 0),
  }
}

export function calculateWarframeStats(
  input: WarframeCalcInput,
): WarframeStats {
  const { warframe, mods, arcanes, shards } = input

  const bonus = input.skipRankUpBonus
    ? { health: 0, shield: 0, armor: 0, energy: 0 }
    : rankUpFor(warframe.name)

  const baseHp = warframe.health + bonus.health
  const baseSh = warframe.shield + bonus.shield
  const baseAr = warframe.armor + bonus.armor
  const baseEn = warframe.power + bonus.energy

  const umbralCount = mods.filter((m) => UMBRAL_MODS.has(m.mod.name)).length
  const setMultiplierFor = (name: string): number =>
    umbralSetMultiplier(name, umbralCount)

  const stats = collectSourcedStats(mods, arcanes, {
    setMultiplierFor,
    showMaxStacks: input.showMaxStacks,
  })

  const withShards = (type: StatType, base: number, digits = 0) =>
    applyStat(base, accumulateWithShards(type, stats, shards), digits)

  return {
    health: withShards("health", baseHp),
    shield: withShards("shield", baseSh),
    armor: withShards("armor", baseAr),
    energy: withShards("energy", baseEn),
    sprintSpeed: withShards("sprint_speed", warframe.sprintSpeed ?? 1, 2),
    abilityStrength: calcAbility("ability_strength", stats, shards),
    abilityDuration: calcAbility("ability_duration", stats, shards),
    abilityEfficiency: calcAbility("ability_efficiency", stats, shards),
    abilityRange: calcAbility("ability_range", stats, shards),
  }
}

/** {@link accumulate} plus the placed shards that feed `statType`. */
function accumulateWithShards(
  statType: StatType,
  stats: SourcedStat[],
  shards: (PlacedShard | null)[],
) {
  const acc = accumulate(statType, stats)
  for (const shard of shards) {
    if (!shard) continue
    const stat = findShardStat(shard.color, shard.stat)
    // `satisfies`: a ShardBuildStat that isn't a StatType would never match.
    if (!stat || (stat.stat satisfies StatType | undefined) !== statType)
      continue
    const amount = shardValue(stat, shard.tauforged)
    const operation = stat.unit === "%" ? "percent_add" : "flat_add"
    if (operation === "percent_add") acc.percent += amount
    else acc.flat += amount
    acc.contributions.push({
      name: `${SHARD_COLOR_NAMES[shard.color]} Shard`,
      amount,
      operation,
    })
  }
  return acc
}

/** Ability stats are percentages of a 100% base; flat adds don't apply. */
function calcAbility(
  statType: StatType,
  stats: SourcedStat[],
  shards: (PlacedShard | null)[],
): StatValue {
  const base = 100
  const { percent, contributions } = accumulateWithShards(
    statType,
    stats,
    shards,
  )
  const capped = applyStatCap(statType, base + percent)
  return {
    base,
    modified: round(capped.value, 1),
    ...(capped.uncapped !== undefined
      ? { uncapped: round(capped.uncapped, 1) }
      : {}),
    contributions: contributions.filter((c) => c.operation === "percent_add"),
  }
}
