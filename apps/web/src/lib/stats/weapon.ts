import { isIncarnonFormAttack } from "@arsenyx/shared/warframe/incarnon-data"
import type {
  Attack,
  DamageTypes,
  DeploymentContext,
  Gun,
  LichBonusElement,
  Melee,
  Weapon,
} from "@arsenyx/shared/warframe/types"

import { accumulate, applyStat, round } from "./helpers"
import {
  collectSourcedStats,
  physicalModOrder,
  resolveConditional,
  type PlacedArcaneInput,
  type PlacedModInput,
  type SourcedStat,
} from "./parser"
import { setMultipliers } from "./set-bonus"
import {
  BASE_ELEMENTS,
  COMBINED_ELEMENTS,
  DAMAGE_TYPE_LABELS,
  ELEMENTAL_COMBINATIONS,
  isPhysicalType,
  TAU_COMBINATIONS,
  type AttackModeStats,
  type DamageBreakdown,
  type DamageEntry,
  type DamageType,
  type PhysicalType,
  type StatContribution,
  type StatType,
  type StatValue,
  type WeaponStats,
} from "./types"

/** The catalog's name for a weapon's primary attack mode; modular weapons and
 *  synthesized single-mode weapons use it too. */
const NORMAL_ATTACK = "Normal Attack"

interface WeaponCalcInput {
  weapon: Gun | Melee | Weapon
  mods: PlacedModInput[]
  arcanes: PlacedArcaneInput[]
  showMaxStacks?: boolean
  /** Status types on the target, for Condition Overload and the like. */
  statusesOnTarget?: number
  /**
   * Deployment context for arch-guns. When `"atmospheric"` and the weapon
   * carries `atmosphericDamage`/`atmosphericAttacks` overrides, those
   * replace the default Archwing-mission profile. Ignored for any weapon
   * without atmospheric overrides.
   */
  deploymentContext?: DeploymentContext
  /**
   * Kuva/Tenet progenitor bonus. Adds 60% of the weapon's base damage to it as
   * the chosen type, so every damage mod scales with it
   * (wiki.warframe.com/w/Kuva_Weapons). As a second innate element: of the
   * weapon's innate and the bonus, whichever comes first in Heat > Cold >
   * Electricity > Toxin combines second-to-last, the other last (Tenet Glaxion
   * Cold + bonus Electricity + Toxin mod → Viral + Electricity).
   */
  lichBonusElement?: LichBonusElement | null
  /** Picked Incarnon evolution perks (see `incarnonPerkStats`). */
  incarnonStats?: SourcedStat[]
}

const LICH_BONUS_SHARE = 0.6

export function calculateWeaponStats(input: WeaponCalcInput): WeaponStats {
  const weapon = applyDeploymentContext(input.weapon, input.deploymentContext)
  const stats = collectSourcedStats(input.mods, input.arcanes, {
    showMaxStacks: input.showMaxStacks,
    statusesOnTarget: input.statusesOnTarget,
    setMultiplierFor: setMultipliers(input.mods),
  }).flatMap((s) => {
    if (!isBow(weapon)) return s
    // Bows shoot from their reserve, so magazine mods do nothing.
    if (s.type === "magazine_size") return []
    return s.doubledOnBows ? { ...s, value: s.value * 2 } : s
  })
  // Situational perks follow the same "Max stacks" toggle as mods/arcanes.
  for (const stat of input.incarnonStats ?? []) {
    const s = resolveConditional(stat, input.showMaxStacks ?? false)
    if (s) stats.push(s)
  }
  const statsFor = (attack: Pick<Attack, "name" | "shot_type">) => {
    const scope = isIncarnonFormAttack(attack.name) ? "incarnon" : "normal"
    return stats.filter(
      (s) =>
        (!s.attackScope || s.attackScope === scope) &&
        !(s.perStatus && attack.shot_type === "AoE"),
    )
  }

  const physicalOrder = physicalModOrder(input.mods)
  const hasAttacks = Boolean(weapon.attacks && weapon.attacks.length > 0)
  const attackModes: AttackModeStats[] = []

  if (!hasAttacks && (weapon.totalDamage || weapon.damage)) {
    attackModes.push(
      buildAttackMode(
        {
          name: NORMAL_ATTACK,
          damage: weapon.damage,
          totalDamage: weapon.totalDamage,
          crit: ratioToPercent(weapon.criticalChance),
          critMult: weapon.criticalMultiplier,
          status: ratioToPercent(weapon.procChance),
          fireRate: weapon.fireRate,
          pellets: (weapon as Gun).multishot,
        },
        weapon,
        statsFor({ name: NORMAL_ATTACK }),
        physicalOrder,
        input.lichBonusElement,
      ),
    )
  }

  if (hasAttacks) {
    for (const attack of weapon.attacks!) {
      if (attack.name === NORMAL_ATTACK && attackModes.length > 0) continue
      const damage =
        typeof attack.damage === "object" ? (attack.damage ?? {}) : {}
      const totalDamage = sumDamage(damage)
      attackModes.push(
        buildAttackMode(
          {
            name: attack.name,
            damage,
            totalDamage,
            // Wiki per-attack crit/status are already percentages (e.g. 35 =
            // 35%, 1 = 1%); the DE weapon-level fallback is a 0–1 ratio.
            // Convert only the ratio — never multiply the wiki value, or a
            // sub-1% attack (Pox/Sporothrix at 1%) inflates to 100%.
            crit: attack.crit_chance ?? ratioToPercent(weapon.criticalChance),
            critMult: attack.crit_mult ?? weapon.criticalMultiplier,
            status: attack.status_chance ?? ratioToPercent(weapon.procChance),
            fireRate: attack.speed ?? weapon.fireRate,
            pellets: attack.multishot,
          },
          weapon,
          statsFor(attack),
          physicalOrder,
          input.lichBonusElement,
        ),
      )
    }
  }

  return { attackModes }
}

interface AttackSource {
  name: string
  damage?: DamageTypes | string
  totalDamage?: number
  crit?: number
  critMult?: number
  status?: number
  fireRate?: number
  /** Projectiles per shot before mods; `damage` is per projectile. */
  pellets?: number
}

function buildAttackMode(
  src: AttackSource,
  weapon: Gun | Melee | Weapon,
  stats: SourcedStat[],
  physicalOrder: PhysicalType[],
  lichBonusElement: LichBonusElement | null | undefined,
): AttackModeStats {
  const baseAdd = (type: StatType) =>
    stats.reduce(
      (sum, s) =>
        s.type === type && s.operation === "base_add" ? sum + s.value : sum,
      0,
    )
  const baseCritPct = (src.crit ?? 0) + baseAdd("critical_chance")
  const baseCritMult = (src.critMult ?? 1) + baseAdd("critical_multiplier")
  const baseStatusPct = (src.status ?? 0) + baseAdd("status_chance")
  const baseFireRate = src.fireRate ?? 1

  const rawDamage =
    typeof src.damage === "object" && src.damage
      ? (src.damage as DamageTypes)
      : (weapon.damage ?? {})
  // "+X Base Damage" is per pellet (attack data is per pellet too), split
  // across the attack's damage types in proportion.
  const damageAdd = baseAdd("damage")
  const rawSum = sumDamage(rawDamage)
  const damageScale = damageAdd && rawSum ? (rawSum + damageAdd) / rawSum : 1
  const damage = Object.fromEntries(
    Object.entries(rawDamage).map(([t, v]) => [t, (v ?? 0) * damageScale]),
  ) as DamageTypes
  let baseDamage = (src.totalDamage ?? 0) + (damageScale !== 1 ? damageAdd : 0)
  if (lichBonusElement) {
    const type = lichBonusElement.toLowerCase() as keyof DamageTypes
    const bonus = sumDamage(damage) * LICH_BONUS_SHARE
    damage[type] = (damage[type] ?? 0) + bonus
    if (baseDamage) baseDamage += bonus
  }

  const breakdown = calcDamageBreakdown(damage, stats, physicalOrder)
  const mode: AttackModeStats = {
    name: src.name,
    totalDamage: totalDamageFromBreakdown(baseDamage, damage, breakdown),
    criticalChance: calcStat("critical_chance", baseCritPct, stats),
    criticalMultiplier: calcStat("critical_multiplier", baseCritMult, stats, 2),
    statusChance: calcStat("status_chance", baseStatusPct, stats),
    fireRate: calcStat("fire_rate", baseFireRate, stats, 2),
    multishot: calcStat("multishot", src.pellets ?? 1, stats),
    damageBreakdown: breakdown,
  }

  const gun = weapon as Gun
  if (gun.magazineSize) {
    mode.magazineSize = calcStat(
      "magazine_size",
      gun.magazineSize + baseAdd("magazine_size"),
      stats,
      0,
    )
  }
  if (gun.reloadTime) {
    mode.reloadTime = calcReloadTime(gun.reloadTime, stats)
  }

  const melee = weapon as Melee
  if (melee.range) {
    mode.range = calcStat("range", melee.range, stats, 2)
  }

  return mode
}

function calcStat(
  statType: StatType,
  base: number,
  stats: SourcedStat[],
  digits = 2,
): StatValue {
  return applyStat(base, accumulate(statType, stats), digits)
}

function totalDamageFromBreakdown(
  rawBase: number,
  damage: DamageTypes,
  breakdown: DamageBreakdown,
): StatValue {
  // Raw base = sum of all damage-type values on the weapon (pre-mod).
  let base = rawBase
  if (!base) {
    base = Object.values(damage).reduce<number>((s, v) => s + (v ?? 0), 0)
  }

  const modified = [...breakdown.physical, ...breakdown.elemental].reduce(
    (s, e) => s + e.value,
    0,
  )

  // Dedupe contributions by (name, group). Within a weapon calc the same
  // mod contributes the same value to every damage row, so collapsing is
  // safe and accurately reflects what fed the total.
  const seen = new Set<string>()
  const contributions: StatContribution[] = []
  for (const entry of [...breakdown.physical, ...breakdown.elemental]) {
    for (const c of entry.contributions) {
      const key = contributionKey(c)
      if (seen.has(key)) continue
      seen.add(key)
      contributions.push(c)
    }
  }

  return {
    base: round4(base),
    modified: round4(modified),
    contributions,
  }
}

/** {@link accumulate} without flat additions, which these stats ignore. */
function percentOnly(statType: StatType, stats: SourcedStat[]) {
  return accumulate(
    statType,
    stats.filter((s) => s.operation === "percent_add"),
  )
}

function calcReloadTime(base: number, stats: SourcedStat[]): StatValue {
  // Reload Speed % reduces reload *time*. modified = base / (1 + Σ%)
  const { percent, contributions } = percentOnly("reload_speed", stats)
  // A −100% (or worse) sum would divide by zero / flip the sign. No real mod
  // set reaches it, but a hand-entered riven or a malformed imported build
  // can — floor the divisor so the panel shows a finite number instead of
  // Infinity or a negative reload time.
  const modified = base / Math.max(1 + percent / 100, 0.01)
  return { base: round(base, 2), modified: round(modified, 2), contributions }
}

function calcDamageBreakdown(
  baseDamage: DamageTypes,
  stats: SourcedStat[],
  physicalOrder: PhysicalType[],
): DamageBreakdown {
  // Base-damage (Serration-style) multiplier + its contributors.
  const damageMods = percentOnly("damage", stats).contributions
  const baseMult = multiplierOf(damageMods)
  const baseDamageContribs = inGroup(damageMods, "Base Damage")

  const physical: DamageEntry[] = []
  const makePhysical = (type: PhysicalType, base: number) => {
    const { contributions } = percentOnly(type, stats)
    physical.push({
      type,
      value: round4(base * baseMult * multiplierOf(contributions)),
      base: round4(base),
      contributions: [
        ...baseDamageContribs,
        ...inGroup(contributions, DAMAGE_TYPE_LABELS[type]),
      ],
    })
  }
  if (baseDamage.impact) makePhysical("impact", baseDamage.impact)
  if (baseDamage.puncture) makePhysical("puncture", baseDamage.puncture)
  if (baseDamage.slash) makePhysical("slash", baseDamage.slash)

  const innateBase: [DamageType, number][] = []
  const innateStandalone: [DamageType, number][] = []
  for (const [type, value] of Object.entries(baseDamage)) {
    if (!value) continue
    const t = type as DamageType
    if (BASE_ELEMENTS.includes(t)) innateBase.push([t, value])
    else if (!isPhysicalType(t)) innateStandalone.push([t, value])
  }

  // An elemental mod's % is a share of the weapon's whole base damage after
  // base-damage mods (Serration etc.), whatever types make it up: a weapon with
  // no physical damage (Nukor's 100% Radiation, Haalvu's Tau) still counts, and
  // physical mods (+Slash etc.) don't raise it.
  // https://wiki.warframe.com/w/Damage/Calculation
  const totalModdedBase = sumDamage(baseDamage) * baseMult

  const elementalMods = elementSources(stats, BASE_ELEMENTS)

  // Innate base elements come LAST in the combination hierarchy: modded
  // elements combine with each other first, and the innate only combines
  // with whatever's left over. Encode as a percentage of totalModdedBase so
  // combineElements' shared `totalModdedBase * pct / 100` formula recovers
  // `value * baseMult`.
  for (const [type, value] of innateBase) {
    const pctEquivalent =
      totalModdedBase > 0 ? ((value * baseMult) / totalModdedBase) * 100 : 0
    elementalMods.push({
      type,
      value: pctEquivalent,
      sources: [{ name: "Innate", value: pctEquivalent }],
      isInnate: true,
    })
  }

  const elemental = combineElements(
    elementalMods,
    totalModdedBase,
    baseDamageContribs,
  )

  // Combined-element stats from mods/rivens/arcanes (e.g. a Riven rolling
  // +Magnetic Damage), and Tau. These don't combine with other elements, so
  // emit them directly.
  for (const source of elementSources(stats, [...COMBINED_ELEMENTS, "tau"])) {
    mergeElemental(
      elemental,
      makeEntry(source.type, [source], totalModdedBase, baseDamageContribs),
    )
  }

  // Innate combined elementals (e.g. innate Blast on some weapons), Tau, Void.
  for (const [type, value] of innateStandalone) {
    const contribs: StatContribution[] = [...baseDamageContribs]
    contribs.unshift({
      name: "Innate",
      amount: value,
      operation: "flat_add",
      group: DAMAGE_TYPE_LABELS[type],
    })
    mergeElemental(elemental, {
      type,
      value: round4(value * baseMult),
      base: value,
      contributions: contribs,
    })
  }

  if (stats.some((s) => s.type === "tau"))
    combineTau(physical, elemental, physicalOrder)

  return { physical, elemental }
}

/** Fold modded Tau into the physical type it combines with, if any: Bind,
 *  Marrow or Rend, which are physical damage themselves. Unlike elements, a
 *  physical type needs a mod of its own to combine. */
function combineTau(
  physical: DamageEntry[],
  elemental: DamageEntry[],
  physicalOrder: PhysicalType[],
): void {
  const tauIndex = elemental.findIndex((e) => e.type === "tau")
  const type = physicalOrder.find((t) =>
    physical.some((e) => e.type === t && e.value > 0),
  )
  if (tauIndex === -1 || !type) return
  const [tau] = elemental.splice(tauIndex, 1)
  const entry = physical.find((e) => e.type === type)!
  mergeEntry(entry, tau)
  entry.type = TAU_COMBINATIONS[type]
}

const contributionKey = (c: StatContribution) =>
  `${c.group ?? ""}|${c.name}|${c.operation}`

/** Append a combined-element entry, folding it into an existing entry of the
 *  same type instead of emitting a second row for it. A damage type is a
 *  single number in-game, but three independent sources can produce the same
 *  combined element: mod elements pairing up (Cold + Toxin → Viral), a Riven
 *  rolling the combined type directly, and the weapon's innate damage. Without
 *  this, Lizzie's Viral Wave modded with Cryo Rounds + Infected Clip renders
 *  "Viral 180" and "Viral 100" as two separate rows. */
function mergeElemental(elemental: DamageEntry[], entry: DamageEntry): void {
  const existing = elemental.find((e) => e.type === entry.type)
  if (!existing) {
    elemental.push(entry)
    return
  }
  mergeEntry(existing, entry)
}

/** Add `entry`'s damage and contributors to `existing`. */
function mergeEntry(existing: DamageEntry, entry: DamageEntry): void {
  existing.value = round4(existing.value + entry.value)
  existing.base = round4(existing.base + entry.base)
  // Both entries start from a copy of the base-damage contributors, so a naive
  // concat lists Serration twice in the row's tooltip.
  const seen = new Set(existing.contributions.map(contributionKey))
  for (const c of entry.contributions) {
    if (!seen.has(contributionKey(c))) existing.contributions.push(c)
  }
}

/** One element's share of the modded base damage, in percent, by source. */
interface ElementSource {
  type: DamageType
  value: number
  sources: { name: string; value: number }[]
  isInnate?: boolean
}

/** The added elements among `types`, in the order they first appear. */
function elementSources(
  stats: SourcedStat[],
  types: DamageType[],
): ElementSource[] {
  const byType = new Map<DamageType, ElementSource>()
  for (const s of stats) {
    const type = s.type as DamageType
    if (s.operation !== "percent_add" || !types.includes(type)) continue
    let element = byType.get(type)
    if (!element) byType.set(type, (element = { type, value: 0, sources: [] }))
    element.value += s.value
    element.sources.push({ name: s.sourceName, value: s.value })
  }
  return [...byType.values()]
}

const multiplierOf = (contributions: StatContribution[]): number =>
  contributions.reduce((m, c) => m + c.amount / 100, 1)

const inGroup = (
  contributions: StatContribution[],
  group: string,
): StatContribution[] => contributions.map((c) => ({ ...c, group }))

const elementContributions = ({
  type,
  sources,
}: Pick<ElementSource, "type" | "sources">): StatContribution[] =>
  sources.map(({ name, value }) => ({
    name,
    amount: value,
    operation: "percent_add",
    group: DAMAGE_TYPE_LABELS[type],
  }))

function combineElements(
  elements: ElementSource[],
  totalModdedBase: number,
  baseDamageContribs: StatContribution[],
): DamageEntry[] {
  if (elements.length === 0) return []

  // Rules: https://wiki.warframe.com/w/Damage#Elemental_Damage_Combinations
  // Per wiki, mod-added elements combine pairwise in slot order. Innate
  // elements are resolved AFTER mods: they either contribute to a combination
  // already containing their type, or pair with a leftover uncombined mod
  // element to form a secondary, or remain standalone if neither fits.
  type Working = { entry: DamageEntry; sourceTypes: Set<DamageType> }
  const result: Working[] = []
  const moddedQueue = elements.filter((e) => !e.isInnate)
  // Two innates (weapon + progenitor bonus) resolve in Heat > Cold >
  // Electricity > Toxin order — BASE_ELEMENTS is already in that order.
  const innates = elements
    .filter((e) => e.isInnate)
    .sort(
      (a, b) => BASE_ELEMENTS.indexOf(a.type) - BASE_ELEMENTS.indexOf(b.type),
    )

  while (moddedQueue.length > 0) {
    const first = moddedQueue.shift()!
    let combined = false
    for (let i = 0; i < moddedQueue.length; i++) {
      const second = moddedQueue[i]
      const combinedType =
        ELEMENTAL_COMBINATIONS[`${first.type}+${second.type}`]
      if (combinedType) {
        result.push({
          entry: makeEntry(
            combinedType,
            [first, second],
            totalModdedBase,
            baseDamageContribs,
          ),
          sourceTypes: new Set([first.type, second.type]),
        })
        moddedQueue.splice(i, 1)
        combined = true
        break
      }
    }
    if (!combined) {
      result.push({
        entry: makeEntry(
          first.type,
          [first],
          totalModdedBase,
          baseDamageContribs,
        ),
        sourceTypes: new Set([first.type]),
      })
    }
  }

  for (const innate of innates) {
    // 1. Fold into any existing entry whose source elements already include
    //    this type — covers both "contributes to established combination"
    //    (e.g. innate Electricity into mod-made Magnetic) and "same-type
    //    leftover" (innate Cold + lone modded Cold).
    const sharing = result.find((r) => r.sourceTypes.has(innate.type))
    if (sharing) {
      const added = (totalModdedBase * innate.value) / 100
      sharing.entry.value = round4(sharing.entry.value + added)
      sharing.entry.contributions.push(...elementContributions(innate))
      continue
    }

    // 2. Pair with a leftover uncombined base-element entry to form a
    //    secondary element (e.g. innate Cold + leftover modded Toxin → Viral).
    const partnerIdx = result.findIndex(
      (r) =>
        r.sourceTypes.size === 1 &&
        BASE_ELEMENTS.includes(r.entry.type) &&
        ELEMENTAL_COMBINATIONS[`${innate.type}+${r.entry.type}`],
    )
    if (partnerIdx !== -1) {
      const partner = result[partnerIdx]
      const partnerType = partner.entry.type
      const combinedType =
        ELEMENTAL_COMBINATIONS[`${innate.type}+${partnerType}`]!
      const added = (totalModdedBase * innate.value) / 100
      result[partnerIdx] = {
        entry: {
          type: combinedType,
          value: round4(partner.entry.value + added),
          base: 0,
          contributions: [
            ...partner.entry.contributions,
            ...elementContributions(innate),
          ],
        },
        sourceTypes: new Set([partnerType, innate.type]),
      }
      continue
    }

    // 3. No fit — emit as standalone (innate Heat with no compatible mods).
    result.push({
      entry: makeEntry(
        innate.type,
        [innate],
        totalModdedBase,
        baseDamageContribs,
      ),
      sourceTypes: new Set([innate.type]),
    })
  }

  return result.map((r) => r.entry)
}

function makeEntry(
  type: DamageType,
  parts: ElementSource[],
  totalModdedBase: number,
  baseDamageContribs: StatContribution[],
): DamageEntry {
  const percent = parts.reduce((sum, p) => sum + p.value, 0)
  return {
    type,
    value: round4((totalModdedBase * percent) / 100),
    base: 0,
    contributions: [
      ...baseDamageContribs,
      ...parts.flatMap(elementContributions),
    ],
  }
}

/** Artemis Bow is an "Exalted Weapon" that takes bow mods. */
const isBow = (weapon: Gun | Melee | Weapon) =>
  weapon.modPools?.includes("Bow") ?? false

export function sumDamage(d: DamageTypes): number {
  let sum = 0
  for (const v of Object.values(d)) sum += v ?? 0
  return sum
}

interface AtmosphericVariant {
  atmosphericDamage?: DamageTypes
  atmosphericTotalDamage?: number
  atmosphericAttacks?: Attack[]
}

function applyDeploymentContext<T extends Gun | Melee | Weapon>(
  weapon: T,
  context: DeploymentContext | undefined,
): T {
  if (context !== "atmospheric") return weapon
  const variant = weapon as T & AtmosphericVariant
  if (!variant.atmosphericDamage && !variant.atmosphericAttacks) return weapon
  return {
    ...weapon,
    damage: variant.atmosphericDamage ?? weapon.damage,
    totalDamage: variant.atmosphericTotalDamage ?? weapon.totalDamage,
    attacks: variant.atmosphericAttacks ?? weapon.attacks,
  }
}

/** DE stores crit chance / status chance as a 0–1 ratio; the UI shows a
 *  percentage. Wiki per-attack values are already percentages and must NOT
 *  pass through here. */
function ratioToPercent(v: number | undefined): number {
  return (v ?? 0) * 100
}

/** Four decimals, not the one the panel shows: it multiplies these by the
 *  weapon's pellets first. */
const round4 = (v: number) => round(v, 4)
