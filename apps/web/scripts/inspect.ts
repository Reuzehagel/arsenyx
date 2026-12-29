/**
 * What the editor would show for one item, without a browser or database:
 * slot layout, whether named mods fit, the stats with them at max rank, the
 * riven roll ranges, and a /create link that opens the same loadout. Every
 * value comes from the same functions the editor calls, so a data or stats
 * fix can be checked before and after against the wiki.
 *
 *   bun run inspect dual-coda-torxica
 *   bun run inspect boar-prime --riven
 *   bun run inspect "Acceltra Prime" --mods "Serration,Rifle Ammo Mutation"
 *   bun run inspect kuva-bramma --category primary --base http://localhost:5174
 *
 * shortcut: no zaw/kitgun parts, Incarnon perks, bonus element choice, arcanes
 * or rivens in the stats; add flags when a bug needs one.
 */
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { parseArgs } from "node:util"

import { encodeBuildDoc } from "@arsenyx/shared/warframe/build-codec"
import type { ModSlot } from "@arsenyx/shared/warframe/build-doc"
import {
  CATALOG_FILES,
  ITEM_DETAIL_DIR,
} from "@arsenyx/shared/warframe/catalog-files"
import { getModsForItem } from "@arsenyx/shared/warframe/mods"
import {
  formatRivenRange,
  rivenStatRange,
} from "@arsenyx/shared/warframe/riven-ranges"
import {
  getRivenStatsFor,
  rivenClassFor,
} from "@arsenyx/shared/warframe/rivens"
import type { BrowseCategory, Mod } from "@arsenyx/shared/warframe/types"

import {
  getBuildLayout,
  getMaxLevelCap,
  isLichWeapon,
} from "@/lib/build/layout"
import { modSlotKind } from "@/lib/build/slot-kind"
import type { DetailItem, ItemsIndex } from "@/lib/catalog"
import {
  itemCompanionStats,
  itemFrameStats,
  type StatValue,
  itemWeaponStats,
} from "@/lib/stats"

import { CATALOG_DIR } from "../../../scripts/build/paths"
import { REPO_ROOT } from "../../../scripts/lib/repo"

const DATA_DIR = resolve(REPO_ROOT, CATALOG_DIR)
const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(resolve(DATA_DIR, file), "utf8"))

export interface InspectOptions {
  query: string
  category?: string
  mods?: string[]
  riven?: boolean
  base?: string
}

function findItem(query: string, category?: string) {
  const index = readJson(CATALOG_FILES.itemsIndex) as ItemsIndex
  const q = query.toLowerCase()
  const hits = Object.entries(index).flatMap(([cat, items]) =>
    (items ?? [])
      .filter((it) => it.slug === q || it.name.toLowerCase() === q)
      .filter(() => !category || cat === category)
      .map((it) => ({ ...it, category: cat as BrowseCategory })),
  )
  if (hits.length === 0)
    throw new Error(`No item "${query}" in items-index.json`)
  if (hits.length > 1) {
    const where = hits.map((h) => `${h.category}/${h.slug}`).join(", ")
    throw new Error(`"${query}" matches ${where}; pass --category`)
  }
  const hit = hits[0]
  const item = readJson(
    `${ITEM_DETAIL_DIR}/${hit.category}/${hit.slug}.json`,
  ) as DetailItem
  return { item, category: hit.category, slug: hit.slug }
}

const yesNo = (b: boolean) => (b ? "yes" : "no")
const num = (n: number) => String(Math.round(n * 100) / 100)
const stat = (label: string, v: StatValue | undefined) =>
  v ? `  ${label}: ${num(v.base)} → ${num(v.modified)}` : null

export function inspect(opts: InspectOptions): string {
  const { item, category, slug } = findItem(opts.query, opts.category)
  const layout = getBuildLayout(item, category)
  const out: (string | null)[] = [
    `${item.name} (${category}/${slug})`,
    `  uniqueName: ${item.uniqueName}`,
    `  class: ${item.displayClass ?? "—"}`,
    `  max rank: ${getMaxLevelCap(category, item) ?? 30}`,
    "",
    "layout",
    `  normal slots: ${layout.normalSlotCount}`,
    `  aura slots: ${layout.auraSlotCount}`,
    `  exilus slot: ${yesNo(layout.showExilus)}`,
    `  stance slot: ${yesNo(layout.showStance)}${layout.stanceLocked ? " (locked)" : ""}`,
    `  arcane slots: ${layout.arcaneCount}`,
    `  bonus element slot: ${yesNo(isLichWeapon(item))}`,
    `  mod pools: ${(item as { modPools?: string[] }).modPools?.join(", ") ?? "—"}`,
  ]

  const placed: Mod[] = []
  if (opts.mods?.length) {
    const all = readJson(CATALOG_FILES.mods) as Mod[]
    const fits = new Set(getModsForItem(item, all).map((m) => m.uniqueName))
    out.push("", "mods")
    for (const name of opts.mods) {
      const named = all.filter(
        (m) => m.name.toLowerCase() === name.toLowerCase(),
      )
      const mod = named.find((m) => fits.has(m.uniqueName)) ?? named[0]
      if (!mod) {
        out.push(`  ${name}: not in mods-all.json`)
      } else if (fits.has(mod.uniqueName)) {
        placed.push(mod)
        out.push(
          `  ${mod.name}: fits (${modSlotKind(mod)}, rank ${mod.fusionLimit})`,
        )
      } else {
        out.push(
          `  ${mod.name}: does not fit (compatName ${mod.compatName ?? "—"})`,
        )
      }
    }
  }

  const placedInput = placed.map((mod) => ({ mod, rank: mod.fusionLimit }))
  const loadout = { mods: placedInput, arcanes: [], shards: [] }
  const weapon = itemWeaponStats(item, category, { ...loadout, extras: {} })
  const body =
    itemFrameStats(item, category, loadout) ??
    itemCompanionStats(item, category, loadout)
  if (weapon) {
    out.push("", "stats (base → modified)")
    for (const m of weapon.attackModes) {
      out.push(
        `  [${m.name}]`,
        stat("  multishot", m.multishot),
        stat("  damage per projectile", m.totalDamage),
        stat("  crit chance", m.criticalChance),
        stat("  crit multiplier", m.criticalMultiplier),
        stat("  status chance", m.statusChance),
        stat("  fire rate", m.fireRate),
        stat("  magazine", m.magazineSize),
        stat("  reload", m.reloadTime),
        stat("  range", m.range),
      )
      const dmg = [
        ...m.damageBreakdown.physical,
        ...m.damageBreakdown.elemental,
      ]
      out.push(
        `    damage: ${dmg.map((d) => `${d.type} ${num(d.value)}`).join(", ")}`,
      )
    }
  } else if (body) {
    out.push(
      "",
      "stats (base → modified)",
      ...Object.entries(body).map(([k, v]) => stat(k, v as StatValue)),
    )
  }

  if (opts.riven) {
    const cls = rivenClassFor(category, item)
    out.push("", `riven (${cls}; positive / negative, unknown trait count)`)
    for (const s of getRivenStatsFor(cls)) {
      const range = (side: "positive" | "negative") => {
        const r = rivenStatRange(cls, s, {}, side)
        return r ? formatRivenRange(r) : "—"
      }
      out.push(`  ${s}: ${range("positive")} / ${range("negative")}`)
    }
  }

  out.push(
    "",
    `open: ${createUrl(opts.base, item, category, slug, layout, placed)}`,
  )
  return out.filter((l) => l !== null).join("\n")
}

/** The editor's share link (use-build-save.tsx) with `placed` in their slots. */
function createUrl(
  base = "http://localhost:5173",
  item: DetailItem,
  category: BrowseCategory,
  slug: string,
  layout: ReturnType<typeof getBuildLayout>,
  placed: Mod[],
): string {
  const url = `${base}/create?item=${encodeURIComponent(slug)}&category=${encodeURIComponent(category)}`
  if (placed.length === 0) return url
  const emptySlots = (length: number): ModSlot[] =>
    Array.from({ length }, () => ({}))
  const variant = {
    id: "",
    label: "",
    auraSlots: emptySlots(layout.auraSlotCount),
    exilusSlot: {} as ModSlot,
    stanceSlot: layout.showStance ? ({} as ModSlot) : undefined,
    normalSlots: emptySlots(layout.normalSlotCount),
    arcaneSlots: [],
    shardSlots: [],
  }
  for (const mod of placed) {
    const kind = modSlotKind(mod)
    const target =
      kind === "aura"
        ? variant.auraSlots.find((s) => !s.mod)
        : kind === "stance"
          ? variant.stanceSlot
          : (variant.normalSlots.find((s) => !s.mod) ??
            (kind === "exilus" && !variant.exilusSlot.mod
              ? variant.exilusSlot
              : undefined))
    if (target) target.mod = { ...mod, rank: mod.fusionLimit }
  }
  const link = encodeBuildDoc({
    itemUniqueName: item.uniqueName,
    itemCategory: category,
    hasReactor: true,
    variants: [variant],
  })
  return `${url}&share=${encodeURIComponent(link)}`
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      category: { type: "string" },
      mods: { type: "string" },
      riven: { type: "boolean" },
      base: { type: "string" },
    },
  })
  if (positionals.length !== 1) {
    console.error(
      'Usage: bun run inspect <slug|"Item Name"> [--mods "A,B"] [--riven] [--category <c>] [--base <url>]',
    )
    process.exit(2)
  }
  try {
    console.log(
      inspect({
        query: positionals[0],
        category: values.category,
        mods: values.mods
          ?.split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        riven: values.riven,
        base: values.base,
      }),
    )
  } catch (e) {
    console.error((e as Error).message)
    process.exit(1)
  }
}
