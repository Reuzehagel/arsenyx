import { clamp } from "@arsenyx/shared/util/math"
import { isFlatRivenStat } from "@arsenyx/shared/warframe/rivens"
import type { Arcane, Mod, RivenStats } from "@arsenyx/shared/warframe/types"

import {
  type ParsedStat,
  type PhysicalType,
  type StatType,
  DAMAGE_TYPE_COLORS,
  isPhysicalType,
} from "./types"

type ConditionInfo =
  | { isConditional?: undefined }
  | { isConditional: true; maxStacks?: number }

const COLOR_TAG_PATTERN = /([+-]?\d+(?:\.\d+)?)\s*%\s*<([A-Z_]+)>([A-Za-z]+)/g
// A parenthetical note ends the stat name: "+220% Critical Chance (x2 for
// Heavy Attacks)" is Critical Chance, not an unparseable string. So do a
// duration ("+30% Multishot for 20s", Galvanized on-kill stacks), a state
// ("+135% Critical Chance when Aiming for 9s"), a combo or time scaling
// ("+40% Status Chance per Combo Multiplier") and a joined second stat ("+3%
// Critical Damage and +2.25% Multishot").
const STAT_NAME_END = String.raw`\s+for\s+\d+(?:\.\d+)?s\b|\s+when\s|\s+(?:stacks with|per) Combo Multiplier|\s+per second, up to|\s+and\s+(?=[+-]?\d)`
const PERCENT_PATTERN = new RegExp(
  String.raw`([+-]?\d+(?:\.\d+)?)\s*%\s+([A-Za-z][A-Za-z\s]*?)\s*(?:\.|$|\n|,|<|\(|${STAT_NAME_END})`,
  "g",
)
const FLAT_PATTERN = new RegExp(
  String.raw`([+-]\d+(?:\.\d+)?)\s+(?!%|s\b|m\b|x\b)([A-Za-z][A-Za-z\s]*?)(?:\.|$|\n|,|${STAT_NAME_END})`,
  "g",
)

const STAT_NAME_MAP: Record<string, StatType> = {
  health: "health",
  "maximum health": "health",
  "max health": "health",
  shield: "shield",
  "shield capacity": "shield",
  shields: "shield",
  armor: "armor",
  "armor rating": "armor",
  energy: "energy",
  "energy max": "energy",
  "sprint speed": "sprint_speed",
  "ability strength": "ability_strength",
  strength: "ability_strength",
  "ability duration": "ability_duration",
  duration: "ability_duration",
  "ability efficiency": "ability_efficiency",
  efficiency: "ability_efficiency",
  "ability range": "ability_range",
  range: "range",
  damage: "damage",
  "critical chance": "critical_chance",
  "crit chance": "critical_chance",
  "critical damage": "critical_multiplier",
  "critical multiplier": "critical_multiplier",
  "crit damage": "critical_multiplier",
  "crit multiplier": "critical_multiplier",
  "status chance": "status_chance",
  "fire rate": "fire_rate",
  "attack speed": "fire_rate",
  "magazine size": "magazine_size",
  "magazine capacity": "magazine_size",
  "reload speed": "reload_speed",
  "reload time": "reload_speed",
  multishot: "multishot",
  "punch through": "punch_through",
  "combo duration": "combo_duration",
  impact: "impact",
  puncture: "puncture",
  slash: "slash",
  heat: "heat",
  cold: "cold",
  electricity: "electricity",
  toxin: "toxin",
  blast: "blast",
  radiation: "radiation",
  gas: "gas",
  magnetic: "magnetic",
  viral: "viral",
  corrosive: "corrosive",
  // Weapon-type-specific base-damage stats (Pressure Point, Sniper Rifle
  // damage rivens, etc.) act as the generic base-damage multiplier for
  // their weapon class. The mod search pool already gates compatibility,
  // so aliasing to "damage" can't leak across weapon types.
  "melee damage": "damage",
  "rifle damage": "damage",
  "shotgun damage": "damage",
  "pistol damage": "damage",
  "sniper rifle damage": "damage",
  "tau resistance": "tau_resistance",
  "status duration": "status_duration",
  "damage to grineer": "damage_vs_grineer",
  "damage to corpus": "damage_vs_corpus",
  "damage to infested": "damage_vs_infested",
  "damage to corrupted": "damage_vs_corrupted",
  "damage to sentient": "damage_vs_sentient",
  "damage to sentients": "damage_vs_sentient",
  "projectile speed": "projectile_speed",
  "projectile flight speed": "projectile_speed",
  "flight speed": "projectile_speed",
  "ammo max": "ammo_max",
  "ammo maximum": "ammo_max",
  "maximum ammo": "ammo_max",
  zoom: "zoom",
  recoil: "recoil",
  "weapon recoil": "recoil",
  "finisher damage": "finisher_damage",
  "critical chance for slide attack": "slide_attack",
  // Legacy aliases: older saved builds stored these stat names verbatim.
  "slide attack": "slide_attack",
  "slide attack crit chance": "slide_attack",
  "channeling damage": "channeling",
  "channeling efficiency": "channeling",
}

const CONDITIONAL_PATTERNS = [
  /on kill/i,
  /on hit/i,
  /\bwhen\b/i,
  /stacks up to/i,
  /for \d+(?:\.\d+)?\s*s\b/i,
  /after (?:a )?(?:reload|headshot|kill)/i,
  /^on [^:\n]+:/im, // "On Headshot Kill:", "On aim:" trigger headers
  /\bwhile\b/i,
  /\bagainst\b/i,
]

// Blood Rush and Weeping Wounds add their bonus once per combo level above 1x,
// and combo tops out at 12x (wiki.warframe.com/w/Blood_Rush).
const COMBO_PATTERN = /(?:stacks with|per) Combo Multiplier/i
const COMBO_MAX_STACKS = 11
const SHIELD_FACTOR_PATTERN = /^x(\d+(?:\.\d+)?) Max Shield Capacity/i

// Condition Overload, Cull the Weak and three Galvanized mods. "Direct Damage"
// adds to Serration and the like, as "Melee Damage" does to Pressure Point. On
// some weapons it multiplies instead, which isn't modeled:
// https://wiki.warframe.com/w/Condition_Overload_(Mechanic)
const PER_STATUS_PATTERN =
  /([+-]?\d+(?:\.\d+)?)%\s+(?:Melee|Direct) Damage per Status Type affecting the target/i

/** The most status types a target can have at once, as Lifted and Knockdown
 *  cancel each other (wiki.warframe.com/w/Condition_Overload). */
export const MAX_STATUSES_ON_TARGET = 20

const BOW_DOUBLED_PATTERN = /\(x2 for Bows\)/i
const STACK_PATTERN =
  /(?:stacks? up to|per second, up to a maximum of) (\d+(?:\.\d+)?)(%)?/i
const FIRST_PERCENT_PATTERN = /(\d+(?:\.\d+)?)\s*%/

function detectCondition(statString: string): ConditionInfo {
  if (COMBO_PATTERN.test(statString))
    return { isConditional: true, maxStacks: COMBO_MAX_STACKS }
  if (!CONDITIONAL_PATTERNS.some((p) => p.test(statString))) return {}
  const stackMatch = statString.match(STACK_PATTERN)
  let maxStacks = stackMatch ? parseFloat(stackMatch[1]) : undefined
  // "+12% Damage for 10s. Stacks up to 480%" caps the total, not the count:
  // 480 / 12 = 40 stacks.
  if (maxStacks !== undefined && stackMatch?.[2]) {
    const perStack = parseFloat(
      statString.match(FIRST_PERCENT_PATTERN)?.[1] ?? "",
    )
    maxStacks = perStack > 0 ? Math.round(maxStacks / perStack) : undefined
  }
  return { isConditional: true, maxStacks }
}

export interface PlacedModInput {
  mod: Mod
  rank: number
}

export interface PlacedArcaneInput {
  arcane: Arcane
  rank: number
}

const levelCache = new WeakMap<Mod | Arcane, Map<number, ParsedStat[]>>()

/** Stats of the item's own text at `rank`, clamped to its level data. */
function parseLevelStats(item: Mod | Arcane, rank: number): ParsedStat[] {
  let perRank = levelCache.get(item)
  if (!perRank) {
    perRank = new Map()
    levelCache.set(item, perRank)
  }
  let stats = perRank.get(rank)
  if (!stats) {
    const levels = item.levelStats ?? []
    stats = parseStatList(
      levels[clamp(rank, 0, levels.length - 1)]?.stats ?? [],
    )
    perRank.set(rank, stats)
  }
  return stats
}

/** Parse all stat effects from a placed mod at its current rank. */
export function parseModStats({ mod, rank }: PlacedModInput): ParsedStat[] {
  return mod.rivenStats
    ? parseRivenStats(mod.rivenStats)
    : parseLevelStats(mod, rank)
}

/**
 * The physical types `mods` (in slot order) add, in the order they compete
 * for Tau: the first one the weapon has is the one that combines.
 *
 * The first physical mod wins, checked in game: Heavy Trauma, Buzz Kill, Sensate
 * Strike makes Bind, and with the first two swapped Rend. A mod's own stats go
 * bottom to top, as on rivens. That part is only the wiki's one example: Rending
 * Strike (Slash, Puncture), Sensate Strike, Heavy Trauma (Impact) makes Marrow.
 * https://wiki.warframe.com/w/Damage/Tau_Damage
 */
export function physicalModOrder(mods: PlacedModInput[]): PhysicalType[] {
  const order = mods.flatMap((placed) => {
    const types = parseModStats(placed)
      .filter((s) => s.operation === "percent_add")
      .map((s) => s.type)
      .filter(isPhysicalType)
    // parseRivenStats already reads rivens bottom to top.
    return placed.mod.rivenStats ? types : types.reverse()
  })
  return [...new Set(order)]
}

/** Parse stat effects from a placed arcane (same levelStats shape as mods). */
export function parseArcaneStats({
  arcane,
  rank,
}: PlacedArcaneInput): ParsedStat[] {
  return parseLevelStats(arcane, rank)
}

/** Range, Punch Through, Combo Duration and Initial Combo roll as flat
 *  additions (+1.2 Range = +1.2 m), not percentages of base. */
function rivenStatTraits(
  stat: string,
): Pick<ParsedStat, "operation" | "doubledOnBows"> {
  return {
    operation: isFlatRivenStat(stat) ? "flat_add" : "percent_add",
    // The game's riven text reads "Fire Rate (x2 for Bows)".
    ...(stat === "Fire Rate" && { doubledOnBows: true }),
  }
}

/** Spliced riven stats (Update 44.1) the engine models. Kept riven-only rather
 *  than in STAT_NAME_MAP: some mod text says "+60% Corrosive Damage" in plain
 *  prose alongside its colour-tagged form, and a global alias would change
 *  how those mods parse. Other spliced stats (Status Damage, Weakpoint, faction
 *  damage vs. Orokin/Scaldra/Techrot, heavy-attack stats…) have no engine
 *  support yet, so they show on the card but don't move any numbers. */
const RIVEN_STAT_ALIASES: Record<string, StatType> = {
  "blast damage": "blast",
  "corrosive damage": "corrosive",
  "gas damage": "gas",
  "magnetic damage": "magnetic",
  "radiation damage": "radiation",
  "viral damage": "viral",
}

function mapRivenStat(stat: string): StatType | undefined {
  const lower = stat.toLowerCase()
  return RIVEN_STAT_ALIASES[lower] ?? STAT_NAME_MAP[lower]
}

/** Convert a RivenStats object into ParsedStats. Negatives already carry sign. */
function parseRivenStats(rivenStats: RivenStats): ParsedStat[] {
  const out: ParsedStat[] = []
  // Riven elemental stats are applied bottom-to-top in-game, so parse the
  // positive rows in reverse display order to preserve their element priority.
  for (let i = rivenStats.positives.length - 1; i >= 0; i--) {
    const p = rivenStats.positives[i]!
    const mapped = mapRivenStat(p.stat)
    if (!mapped) continue
    out.push({ type: mapped, value: p.value, ...rivenStatTraits(p.stat) })
  }
  for (const n of rivenStats.negatives) {
    const mapped = mapRivenStat(n.stat)
    if (!mapped) continue
    out.push({ type: mapped, value: n.value, ...rivenStatTraits(n.stat) })
  }
  return out
}

/** Parse one rank's stat strings. Arcanes like Merciless repeat their passive
 *  lines inside the conditional string ("On Kill: … Stacks up to 12x. ⏎ +30%
 *  Reload Speed") and again on their own; drop the embedded copy so the passive
 *  isn't counted twice, nor scaled by the stack count. */
function parseStatList(stats: string[]): ParsedStat[] {
  const standalone = new Set(stats.map((s) => s.trim()))
  return stats.flatMap((s) => {
    const lines = s.split(/\r?\n/)
    if (lines.length < 2) return parseStatString(s)
    const kept = lines.filter((l) => !standalone.has(l.trim()))
    return parseStatString(kept.join("\n"))
  })
}

/** Parse a single stat string from the item data. */
export function parseStatString(statString: string): ParsedStat[] {
  const results: ParsedStat[] = []

  const lower = statString.toLowerCase()
  if (lower.includes("augment:")) return results
  if (lower.includes("pickups give")) return results
  if (lower.includes("lethal damage")) return results

  // Trade-off auras (Power Donation, Combat Discipline, Melee Guidance) pack
  // two clauses on separate lines: a wearer penalty ("You lose X") and a
  // squad buff ("Squadmates gain X"). Parse line-by-line so each clause is
  // judged on its own: the squadmates buff doesn't touch the equipped frame,
  // and the wearer's loss subtracts despite the number being written positive.
  //
  // A second trigger header starts its own condition: Galvanized Scope's
  // "Stacks up to 5x" covers its on-kill bonus, not the on-hit one above it.
  const lines = statString.split(/\r?\n(?=on [^:\n]+:)/i).flatMap((block) => {
    const cond = detectCondition(block)
    return block.split(/\r?\n/).map((line) => ({ line, cond }))
  })
  for (const { line, cond } of lines) {
    const clause = line
      .replace(/(\d),(?=\d{3}\b)/g, "$1") // "+1,200 Armor"
      // Critical Focus: one number, two stats.
      .replace(
        /(\S+%) Critical Chance and Damage/,
        "$1 Critical Chance and $1 Critical Damage",
      )
    const clauseLower = clause.toLowerCase()
    if (clauseLower.includes("squadmates")) continue
    if (clauseLower.includes("squad's companions")) continue
    // Corrosive Projection, Shield Disruption: the enemy's stat, not ours.
    if (/^enem(?:y|ies)\b.*\blose\b/.test(clauseLower)) continue
    // Scales with something we don't model (Primary Compression: "… for
    // every 1m radius lost").
    if (clauseLower.includes("for every")) continue
    // The stats show a hit before crits, not one kind of hit: Cull the Weak's
    // "Non-Critical hits deal +240% damage".
    if (clauseLower.startsWith("non-critical hits deal")) continue
    // Buffs for someone or something else: Lohk Canticle's allies, Arcane
    // Precision / Combo Fury's "… on Secondary Weapon".
    if (clauseLower.includes("allies")) continue
    if (/on (?:primary|secondary) weapon\b/.test(clauseLower)) continue
    const sign = clauseLower.includes("you lose") ? -1 : 1
    parseClauseInto(clause, sign, cond, results)
  }

  return results
}

/** Extract stats from one clause, applying `sign` (−1 negates "You lose X"). */
function parseClauseInto(
  clause: string,
  sign: number,
  cond: ConditionInfo,
  results: ParsedStat[],
): void {
  let match: RegExpMatchArray

  const shieldFactor = clause.match(SHIELD_FACTOR_PATTERN)
  if (shieldFactor) {
    const value = parseFloat(shieldFactor[1])
    results.push({ type: "shield", value, operation: "multiply", ...cond })
  }

  const perStatus = clause.match(PER_STATUS_PATTERN)
  if (perStatus) {
    results.push({
      type: "damage",
      value: parseFloat(perStatus[1]) * sign,
      operation: "percent_add",
      perStatus: true,
      ...cond,
    })
  }

  for (match of clause.matchAll(COLOR_TAG_PATTERN)) {
    const value = parseFloat(match[1]) * sign
    const colorTag = match[2]
    const damageType = DAMAGE_TYPE_COLORS[colorTag]
    if (damageType) {
      results.push({
        type: damageType as StatType,
        value,
        operation: "percent_add",
        ...cond,
      })
    }
  }

  for (match of clause.matchAll(PERCENT_PATTERN)) {
    const value = parseFloat(match[1]) * sign
    const statName = match[2].trim().toLowerCase()
    if (DAMAGE_TYPE_COLORS[`DT_${statName.toUpperCase()}_COLOR`]) continue
    const statType = STAT_NAME_MAP[statName]
    if (statType) {
      results.push({
        type: statType,
        value,
        operation: "percent_add",
        ...cond,
        ...(statType === "fire_rate" &&
          BOW_DOUBLED_PATTERN.test(clause) && { doubledOnBows: true }),
        ...(/while shields are active/i.test(clause) && { needsShields: true }),
      })
    }
  }

  for (match of clause.matchAll(FLAT_PATTERN)) {
    const value = parseFloat(match[1]) * sign
    const statName = match[2].trim().toLowerCase()
    if (
      ["damage", "enemies", "seconds", "meters", "radius"].some((s) =>
        statName.includes(s),
      )
    ) {
      continue
    }
    const statType = STAT_NAME_MAP[statName]
    if (statType) {
      if (!results.find((r) => r.type === statType)) {
        results.push({ type: statType, value, operation: "flat_add", ...cond })
      }
    }
  }
}

export interface SourcedStat extends ParsedStat {
  sourceName: string
  /** Limits the stat to the normal attacks or to the Incarnon Form ones;
   *  absent means every attack mode. */
  attackScope?: "normal" | "incarnon"
}

interface CollectOptions {
  setMultiplierFor?: (modName: string) => number
  /** See {@link resolveConditional}. */
  showMaxStacks?: boolean
  /** Status types on the target; without any, per-status stats don't count. */
  statusesOnTarget?: number
}

interface Source {
  stats: ParsedStat[]
  sourceName: string
  mult: number
}

/** Situational stats count only with "Max stacks" on, and then at full stacks.
 *  Null when the stat doesn't count. */
export function resolveConditional<T extends ParsedStat>(
  stat: T,
  showMaxStacks: boolean,
): T | null {
  if (!stat.isConditional) return stat
  if (!showMaxStacks) return null
  return { ...stat, value: stat.value * (stat.maxStacks || 1) }
}

/** Flatten mods + arcanes into a single list tagged with source names. */
export function collectSourcedStats(
  mods: PlacedModInput[],
  arcanes: PlacedArcaneInput[],
  opts?: CollectOptions,
): SourcedStat[] {
  const showMax = opts?.showMaxStacks ?? false
  const statuses = opts?.statusesOnTarget ?? 0
  const sources: Source[] = []
  for (const m of mods) {
    sources.push({
      stats: parseModStats(m),
      sourceName: m.mod.rivenStats !== undefined ? "Riven" : m.mod.name,
      mult: opts?.setMultiplierFor?.(m.mod.name) ?? 1,
    })
  }
  for (const a of arcanes) {
    sources.push({
      stats: parseArcaneStats(a),
      sourceName: a.arcane.name,
      mult: 1,
    })
  }

  const out: SourcedStat[] = []
  for (const { stats, sourceName, mult } of sources) {
    for (const parsed of stats) {
      const s = resolveConditional(parsed, showMax)
      if (!s || (s.perStatus && !statuses)) continue
      const value =
        (s.operation === "percent_add" ? s.value * mult : s.value) *
        (s.perStatus ? statuses : 1)
      out.push({ ...s, value, sourceName })
    }
  }
  return out
}

/** True if a mod's bonus grows with the statuses on the target, which is when
 *  the UI asks how many there are. */
export const hasPerStatusStats = (mods: PlacedModInput[]): boolean =>
  mods.some((m) => parseModStats(m).some((s) => s.perStatus))

/** True if any placed mod/arcane carries a conditional stat — used to gate
 *  the "Max stacks" toggle in the UI. */
export function hasConditionalStats(
  mods: PlacedModInput[],
  arcanes: PlacedArcaneInput[],
): boolean {
  for (const m of mods) {
    if (parseModStats(m).some((s) => s.isConditional)) return true
  }
  for (const a of arcanes) {
    if (parseArcaneStats(a).some((s) => s.isConditional)) return true
  }
  return false
}
