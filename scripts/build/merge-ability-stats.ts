/**
 * Join wiki `Module:Ability/data/stats` onto frame + Helminth abilities.
 *
 * The wiki keys entries by asset path, but under a different folder than DE
 * (`/Lotus/Powersuits/PowersuitAbilities/IcicleAbility` vs DE's
 * `/Lotus/Powersuits/Frost/Abilities/IcicleAbility`), so we match on the last
 * path segment. Prime variants that ship their own asset (Caliban Prime, Gyre
 * Prime, ...) fall back to the one other ability sharing their name.
 *
 * Values are max-rank only; the wiki carries no per-rank arrays here.
 */

import type {
  AbilityStat,
  AbilityStatScale,
} from "@arsenyx/shared/warframe/types"

import type { AbilityStatFix } from "../../data/curated/ability-stat-fixes"

interface WikiAbilityStat {
  Label?: string
  Modifier?: string
  Values?: Record<string, number>
  HelminthValues?: Record<string, number>
  Max?: number
  HelminthMax?: number
  Min?: number
  RoundTo?: number
  InverseModifier?: boolean
  OperationType?: string
}

/** Every key `toStat` reads or deliberately drops. A row with any other key
 *  (or an unknown Modifier) is dropped rather than shown wrong, and reported
 *  so the weekly refresh PR lists it (`abilityStatsUnhandled` in _report.json). */
const KNOWN_KEYS = new Set([
  "Label",
  "Modifier",
  "Values",
  "HelminthValues",
  "Max",
  "HelminthMax",
  "Min",
  "RoundTo",
  "InverseModifier",
  "OperationType",
])

const SCALES: Record<string, AbilityStatScale> = {
  AVATAR_ABILITY_STRENGTH: "strength",
  AVATAR_ABILITY_DURATION: "duration",
  AVATAR_ABILITY_RANGE: "range",
  AVATAR_ABILITY_EFFICIENCY: "efficiency",
  ENERGY_DRAIN: "drain",
}

const basename = (uniqueName: string) =>
  uniqueName.slice(uniqueName.lastIndexOf("/") + 1)

/** `{ Val1 = 40, Val2 = 85 }` → `[40, 85]`. */
function valueList(
  v: Record<string, number> | undefined,
): number[] | undefined {
  if (!v) return undefined
  const out: number[] = []
  for (let i = 1; v[`Val${i}`] !== undefined; i++) out.push(v[`Val${i}`]!)
  return out.length ? out : undefined
}

function toStat(
  w: WikiAbilityStat,
  report: (problem: string) => void,
): AbilityStat | null {
  const unknownKey = Object.keys(w).find((k) => !KNOWN_KEYS.has(k))
  if (unknownKey) {
    report(`"${w.Label}": unhandled key "${unknownKey}"`)
    return null
  }
  if (!w.Label) return null
  // shortcut: InverseModifier / OperationType="ADD" rows (3 in the module)
  // scale in ways the wiki doesn't document; dropped rather than shown wrong.
  if (w.InverseModifier || w.OperationType) return null
  const values = valueList(w.Values)
  const scale = w.Modifier ? SCALES[w.Modifier] : undefined
  if (values && w.Modifier && w.Modifier !== "NONE" && !scale) {
    report(`"${w.Label}": unknown Modifier "${w.Modifier}"`)
    return null
  }
  const stat: AbilityStat = {
    // The wiki source spells the degree sign as a broken `xb0` escape.
    label: w.Label.replace(/xb0/g, "°"),
  }
  if (scale) stat.scale = scale
  if (values) stat.values = values
  const helminth = valueList(w.HelminthValues)
  if (helminth) stat.helminthValues = helminth
  if (w.Max !== undefined) stat.max = w.Max
  if (w.HelminthMax !== undefined) stat.helminthMax = w.HelminthMax
  if (w.Min !== undefined) stat.min = w.Min
  if (w.RoundTo !== undefined) stat.round = w.RoundTo
  return stat
}

const sameValues = (a: readonly number[] | undefined, b: readonly number[]) =>
  a?.length === b.length && a.every((v, i) => v === b[i])

/** Swap in the curated value where the wiki still has the outdated one. A fix
 *  that no longer matches its row is reported, not applied. */
function applyFixes(
  rows: WikiAbilityStat[],
  fixes: readonly AbilityStatFix[],
  report: (problem: string) => void,
): WikiAbilityStat[] {
  const out = [...rows]
  for (const { label, wiki, actual } of fixes) {
    const i = out.findIndex(
      (w) => w.Label === label && sameValues(valueList(w.Values), wiki),
    )
    if (i === -1) {
      report(`"${label}": outdated entry in ability-stat-fixes.ts`)
      continue
    }
    out[i] = {
      ...out[i],
      Values: Object.fromEntries(actual.map((v, n) => [`Val${n + 1}`, v])),
    }
  }
  return out
}

export interface AbilityRef {
  uniqueName: string
  name: string
}

/** Build a `(ability) → stats` lookup from the parsed wiki module. `known` is
 *  every ability the catalog emits; it feeds the by-name Prime fallback.
 *  `fixes` (by asset name) corrects outdated wiki values. Rows dropped for an
 *  unknown key or Modifier, and fixes that no longer apply, are pushed to
 *  `unhandled`. */
export function abilityStatsLookup(
  wiki: Record<string, unknown>,
  known: readonly AbilityRef[],
  unhandled: string[] = [],
  fixes: Readonly<Record<string, readonly AbilityStatFix[]>> = {},
): (a: AbilityRef) => AbilityStat[] | undefined {
  const byAsset = new Map<string, AbilityStat[]>()
  for (const [key, rows] of Object.entries(wiki)) {
    if (!Array.isArray(rows)) continue
    const asset = basename(key)
    const report = (problem: string) => unhandled.push(`${asset} ${problem}`)
    const stats = applyFixes(
      rows as WikiAbilityStat[],
      fixes[asset] ?? [],
      report,
    )
      .map((w) => toStat(w, report))
      .filter((s): s is AbilityStat => s !== null)
    if (stats.some((s) => s.values)) byAsset.set(asset, stats)
  }

  // name → stats, only where exactly one distinct matched asset has that name.
  const byName = new Map<string, AbilityStat[] | null>()
  const seen = new Set<string>()
  for (const a of known) {
    const asset = basename(a.uniqueName)
    const stats = byAsset.get(asset)
    if (!stats || seen.has(asset)) continue
    seen.add(asset)
    byName.set(a.name, byName.has(a.name) ? null : stats)
  }

  return (a) =>
    byAsset.get(basename(a.uniqueName)) ?? byName.get(a.name) ?? undefined
}
