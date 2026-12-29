import {
  getArcanesForSlot,
  getArcanesForWeapon,
  isKitgunArcane,
  isZawArcane,
} from "@arsenyx/shared/warframe/arcanes"
import type {
  PlacedArcane,
  PlacedMod,
} from "@arsenyx/shared/warframe/build-data"
import { isKitgunChamber } from "@arsenyx/shared/warframe/kitgun-data"
// Category-only slot facts live in shared (the api Overframe importer needs
// them too); the item-aware wrappers here add the per-item exceptions.
import {
  hasExilusSlot as categoryHasExilusSlot,
  getNormalSlotCount,
} from "@arsenyx/shared/warframe/slot-layout"
import {
  LICH_PREFIXES,
  type Arcane,
  type Mod,
  type Polarity,
  type BrowseCategory,
} from "@arsenyx/shared/warframe/types"
import { isZawItem } from "@arsenyx/shared/warframe/zaw-data"

import type { DetailItem } from "@/lib/catalog"

/** Arquebex and Ironbride are the Necramechs' exalted weapons (Voidrig's
 * arch-gun and Bonewidow's arch-melee). Unlike frame exalted weapons they
 * follow standard Necramech-weapon rules — no Exilus slot and no Arcane slot —
 * so the editor must not surface either. They're the only `exalted-weapons`
 * entries that mod from the Archgun/Archmelee pools; Mausolon shares the
 * Archgun pool but carries `displayClass: "Archgun"`, so the displayClass guard
 * excludes it. (wiki.warframe.com/w/Arquebex, /w/Ironbride) */
function isNecramechExalted(
  item: Pick<DetailItem, "displayClass" | "modPools">,
): boolean {
  if (item.displayClass !== "Exalted Weapon") return false
  const pools = item.modPools ?? []
  return pools.includes("Archgun") || pools.includes("Archmelee")
}

/** Whether to render an Exilus slot. Category-level for every item except
 * exalted weapons, where the two Necramech exalted weapons (Arquebex,
 * Ironbride) lack one; all other exalted weapons keep the category default. */
export function itemHasExilusSlot(
  category: BrowseCategory,
  item: Pick<DetailItem, "displayClass" | "modPools">,
): boolean {
  if (category === "exalted-weapons" && isNecramechExalted(item)) return false
  return categoryHasExilusSlot(category)
}

/** Resolve which arcane pool an exalted weapon draws from. Routes on the
 * slot-wide mod pool the build pipeline stamps on every weapon (`PRIMARY` /
 * `SECONDARY` / `MELEE` — see `addSlotWidePools` in scripts/build/merge-weapons.ts),
 * so it always agrees with the mod pool the weapon actually mods from. The
 * name and trigger can't decide it: Lizzie has no trigger, Neutralizer is SEMI.
 * Necramech exalted weapons (Archgun/Archmelee pools) have no arcane slot at
 * all, so they never reach here. */
function getExaltedArcaneSlot(
  item: Pick<DetailItem, "modPools">,
): "primary" | "secondary" | "melee" {
  const pools = item.modPools ?? []
  if (pools.includes("PRIMARY")) return "primary"
  if (pools.includes("SECONDARY")) return "secondary"
  return "melee"
}

/** Melee arcanes minus Exodia. Only actual Zaw components can equip Exodia,
 *  but the shared melee pool lumps them in, so ordinary melees and exalted
 *  melees (never Zaws) have to filter them back out. */
function meleeArcanesNoExodia(allArcanes: Arcane[]): Arcane[] {
  return getArcanesForSlot(allArcanes, "melee").filter((a) => !isZawArcane(a))
}

/** Operator arcane slots in order, each fed by one wiki slot `Type`. The last
 *  is the Tektolyst Artifact's arcane slot (wiki.warframe.com/w/Tektolyst_Artifact:
 *  "5 mod slots and 1 arcane slot"). */
const OPERATOR_ARCANE_SLOTS = [
  { slotType: "Operator", label: "Operator Arcane 1" },
  { slotType: "Operator", label: "Operator Arcane 2" },
  { slotType: "Amp", label: "Amp Arcane 1" },
  { slotType: "Amp", label: "Amp Arcane 2" },
  { slotType: "Tektolyst Artifacts", label: "Artifact Arcane" },
] as const

type ArcaneItem = Pick<
  DetailItem,
  "name" | "displayClass" | "uniqueName" | "modPools"
>

/** Arcane slot count: the length of `getArcaneSlotConfig`'s options. */
export function getArcaneSlotCount(
  category: BrowseCategory,
  item: ArcaneItem,
): number {
  return getArcaneSlotConfig([], category, item).options.length
}

/** Per-slot arcane picker config, one `options` entry per slot (so it is also
 * the slot count). Typed slots carry labels; the rest share one pool. */
export interface ArcaneSlotConfig {
  options: Arcane[][]
  labels?: string[]
}

export function getArcaneSlotConfig(
  allArcanes: Arcane[],
  category: BrowseCategory,
  item: ArcaneItem,
): ArcaneSlotConfig {
  switch (category) {
    case "warframes": {
      const pool = getArcanesForSlot(allArcanes, "warframe")
      return { options: [pool, pool] }
    }
    case "operators":
      return {
        options: OPERATOR_ARCANE_SLOTS.map((s) =>
          allArcanes.filter((arcane) => arcane.slotType === s.slotType),
        ),
        labels: OPERATOR_ARCANE_SLOTS.map((s) => s.label),
      }
    case "archwing":
      // Only arch-guns (wiki Class "Archgun", no hyphen) have arcane slots,
      // one primary and one secondary as in the in-game arsenal; archwing
      // suits and arch-melee have none.
      if (item.displayClass !== "Archgun") return { options: [] }
      return {
        options: [
          getArcanesForSlot(allArcanes, "primary"),
          getArcanesForSlot(allArcanes, "secondary"),
        ],
        labels: ["Primary Arcane", "Secondary Arcane"],
      }
    case "exalted-weapons": {
      // Arquebex / Ironbride (Necramech exalted) have no Arcane slot.
      if (isNecramechExalted(item)) return { options: [] }
      const slot = getExaltedArcaneSlot(item)
      if (slot === "melee")
        return { options: [meleeArcanesNoExodia(allArcanes)] }
      // Gun exalteds go through the weapon-aware pool so the sub-type arcanes are
      // gated the same way they are for ordinary guns: Artemis Bow (Bow mod pool)
      // sees Longbow Sharpshot, Lizzie/Neutralizer (rifle/sniper) don't, and no
      // exalted is a kitgun so Pax/Residual never show up. `displayClass` on an
      // exalted is the literal "Exalted Weapon", so the Bow sub-type comes from
      // the mod pools instead; no exalted is a shotgun.
      const displayClass = item.modPools?.includes("Bow") ? "Bow" : undefined
      return {
        options: [
          getArcanesForWeapon(allArcanes, slot, {
            displayClass,
            uniqueName: item.uniqueName,
          }),
        ],
      }
    }
    case "melee": {
      // Zaws have a dedicated Exodia slot beside the regular Melee Arcane slot
      // — both active at once in-game.
      if (isZawItem(item)) {
        const regular: Arcane[] = []
        const exodia: Arcane[] = []
        for (const a of getArcanesForSlot(allArcanes, "melee")) {
          ;(isZawArcane(a) ? exodia : regular).push(a)
        }
        return {
          options: [regular, exodia],
          labels: ["Melee Arcane", "Exodia"],
        }
      }
      return { options: [meleeArcanesNoExodia(allArcanes)] }
    }
    case "primary":
    case "secondary": {
      // Gate the weapon-type sub-pools (Shotgun/Bow/Kitgun arcanes) by this
      // weapon's own class so e.g. a rifle doesn't see shotgun or kitgun arcanes.
      const pool = getArcanesForWeapon(allArcanes, category, item)
      if (!isKitgunChamber(item.uniqueName)) return { options: [pool] }
      // Kitguns get a dedicated Pax/Residual slot (slotType "Kitgun") beside
      // the weapon-arcane slot, as in the in-game arsenal — so a Pax can't
      // fill the weapon-arcane slot.
      const weapon: Arcane[] = []
      const kitgun: Arcane[] = []
      for (const a of pool) {
        ;(isKitgunArcane(a) ? kitgun : weapon).push(a)
      }
      const label =
        category === "primary" ? "Primary Arcane" : "Secondary Arcane"
      return { options: [weapon, kitgun], labels: [label, "Pax / Residual"] }
    }
    default:
      return { options: [] }
  }
}

/**
 * Initial arcane placement for the editor hook. Modular weapons split their
 * arcane pool across two slots, but were historically saved (and are imported
 * from Overframe) with a single slot, so the saved index isn't authoritative —
 * re-bucket by arcane kind:
 *   - Zaws: Exodia → slot 1, regular melee arcanes → slot 0.
 *   - Kitguns: Pax/Residual (Kitgun slotType) → slot 1, weapon arcanes → slot 0.
 *   - Operators: by slotType into OPERATOR_ARCANE_SLOTS.
 *   - Arch-guns: a lone Secondary arcane → slot 1.
 * Other non-modular items keep their saved order untouched.
 */
export function resolveInitialArcanes(
  item: Pick<DetailItem, "name" | "uniqueName">,
  category: BrowseCategory,
  arcanes: (PlacedArcane | null)[] | undefined,
): (PlacedArcane | null)[] | undefined {
  if (!arcanes) return arcanes
  // Share links drop empty arcane slots, so an Operator's Amp or Artifact
  // arcane would land in an Operator slot — re-bucket each into the first free
  // slot of its type.
  if (category === "operators") {
    const out: (PlacedArcane | null)[] = OPERATOR_ARCANE_SLOTS.map(() => null)
    const untyped: [number, PlacedArcane][] = []
    arcanes.forEach((a, saved) => {
      if (!a) return
      const idx = OPERATOR_ARCANE_SLOTS.findIndex(
        (s, i) => s.slotType === a.arcane.slotType && !out[i],
      )
      if (idx >= 0) out[idx] = a
      else untyped.push([saved, a])
    })
    // An arcane whose wiki row lost its `Type` (#284) keeps its saved slot (or
    // the first free one) instead of vanishing on the next save.
    for (const [saved, a] of untyped) {
      const idx = out[saved] === null ? saved : out.indexOf(null)
      if (idx >= 0) out[idx] = a
    }
    return out
  }
  if (category === "archwing") {
    const [first, second] = arcanes
    return first?.arcane.slotType === "Secondary" && !second
      ? [null, first]
      : arcanes
  }
  const isZaw = isZawItem(item)
  const isKitgun = !isZaw && isKitgunChamber(item.uniqueName)
  if (!isZaw && !isKitgun) return arcanes
  const toSecondSlot = (a: PlacedArcane) =>
    isZaw ? isZawArcane(a.arcane) : isKitgunArcane(a.arcane)
  const out: (PlacedArcane | null)[] = [null, null]
  for (const a of arcanes) {
    if (!a) continue
    const idx = toSecondSlot(a) ? 1 : 0
    if (!out[idx]) out[idx] = a
  }
  return out
}

/**
 * Whether to render a Stance slot. Driven by the item carrying a
 * `stancePolarity` (present on every melee and on every melee exalted weapon).
 * Arch-melee weapons and the Necramech exalteds do not carry stancePolarity
 * and so get no slot.
 *
 * Exalted melees DO get a stance slot: most carry a permanently installed
 * stance (rendered locked + pre-filled via `getLockedStance`), while Garuda
 * Talons is the exception with a free Claw stance slot. Both cases are driven
 * by the item's `stancePolarity`, so the same predicate covers them.
 *
 * Zaw strike components are user-built melees that carry no stancePolarity
 * on the strike entry but absolutely do equip a stance in-game — always
 * surface the slot (innate polarity unknown; user can forma).
 */
export function itemHasStanceSlot(
  item: Pick<DetailItem, "stancePolarity" | "name">,
  category: BrowseCategory,
): boolean {
  if (category === "railjack") return false
  if (isZawItem(item)) return true
  return Boolean(item.stancePolarity)
}

/**
 * Synthetic locked-stance mod for an exalted melee weapon whose stance is
 * permanently installed (every melee exalted except Garuda Talons, which has a
 * free Claw stance). Returns `undefined` when the item has no such stance.
 *
 * The mod is built from the item's curated `innateStance` (name + card image)
 * and its `stancePolarity` (Zenurik), so a max-rank stance on a matching slot
 * yields +10 capacity — the same economy as a maxed regular stance
 * (baseDrain -2, fusionLimit 3 → |−2|+3 = 5, doubled on a polarity match). It
 * lives outside `slots.placed`: the editor renders it read-only and the
 * capacity math adds its bonus directly, so it never persists into a saved
 * build, share URL, or undo step.
 */
export function hasLockedStance(
  item: Pick<DetailItem, "innateStance" | "stancePolarity">,
  category: BrowseCategory,
): boolean {
  // Require stancePolarity as well as innateStance: the locked stance's +10
  // capacity bonus must never apply without the slot actually rendering, and
  // the slot renders only when `itemHasStanceSlot` (which gates on stancePolarity)
  // is true. Today every `innateStance` item also carries stancePolarity, so
  // this is belt-and-suspenders against a future data regen emitting one
  // without the other — it keeps capacity and the visible slot in lockstep.
  return (
    category === "exalted-weapons" &&
    Boolean(item.innateStance) &&
    Boolean(item.stancePolarity)
  )
}

export function getLockedStance(
  item: Pick<DetailItem, "uniqueName" | "innateStance" | "stancePolarity">,
  category: BrowseCategory,
): PlacedMod | undefined {
  if (!hasLockedStance(item, category) || !item.innateStance) return undefined
  const polarity = (item.stancePolarity ?? "zenurik") as Polarity
  const mod: Mod = {
    uniqueName: `arsenyx://exalted-stance/${item.uniqueName}`,
    name: item.innateStance.name,
    imageName: item.innateStance.imageName,
    polarity,
    rarity: "Rare",
    baseDrain: -2,
    fusionLimit: 3,
    compatName: item.innateStance.name,
    type: "Stance",
    tradable: false,
  }
  return { mod, rank: 3 }
}

/**
 * Number of Aura slots for an item. Every warframe has at least one aura slot;
 * `item.auraPolarity` only carries the *innate* polarity of that slot, which
 * can be null (a frame with no default aura polarity — the slot still exists,
 * accepts any aura mod, and costs full drain). An array means multiple aura
 * slots (Jade: 2). Companions and other categories have none.
 */
export function getAuraSlotCount(
  category: BrowseCategory,
  item: Pick<DetailItem, "auraPolarity">,
): number {
  // Plexus has an Aura slot in the Integrated section; Matrix mods invert
  // drain to a capacity bonus like a frame aura (see slot-kind.ts canPlaceIn).
  if (category === "railjack") return 1
  if (category !== "warframes") return 0
  // The slot's existence must NOT depend on a known innate polarity — a few
  // frames (Excalibur, Nekros, Sevagoth) ship with `auraPolarity: null` yet
  // still have an aura slot in-game. Only a multi-slot array overrides the
  // default of one slot. A null-polarity slot renders without an innate icon.
  if (Array.isArray(item.auraPolarity)) return item.auraPolarity.length
  return 1
}

/**
 * Max rank for an item. Necramechs overlevel to 40 (not flagged in the item data).
 * Kuva/Tenet/Coda weapons + Paracesis carry `maxLevelCap: 40` in their JSON.
 * Undefined for normal-rank items; `calculateCapacity` treats that as 30.
 */
export function getMaxLevelCap(
  category: BrowseCategory,
  item: Pick<DetailItem, "maxLevelCap">,
): number | undefined {
  if (category === "necramechs") return 40
  return item.maxLevelCap
}

// Paracesis also carries maxLevelCap: 40 but has no Lich bonus element —
// gate on the name prefix so it's excluded.
export function isLichWeapon(
  item: Pick<DetailItem, "name" | "maxLevelCap">,
): boolean {
  if (item.maxLevelCap !== 40) return false
  // "Dual Coda Torxica" puts the prefix after "Dual ".
  const name = item.name.replace(/^Dual /, "")
  return LICH_PREFIXES.some((p) => name.startsWith(p))
}

/** Pure per-(item, category) slot layout shared by the editor and viewer. */
export interface BuildLayout {
  normalSlotCount: number
  auraSlotCount: number
  arcaneCount: number
  showExilus: boolean
  showStance: boolean
  /** The stance slot is a locked, pre-filled exalted stance: display-only,
   *  never selectable or placeable. */
  stanceLocked: boolean
  /** Normal slots per row where there's room; narrower screens wrap sooner. */
  columns: 4 | 5
}

export function getBuildLayout(
  item: DetailItem,
  category: BrowseCategory,
): BuildLayout {
  return {
    normalSlotCount: getNormalSlotCount(category),
    auraSlotCount: getAuraSlotCount(category, item),
    arcaneCount: getArcaneSlotCount(category, item),
    showExilus: itemHasExilusSlot(category, item),
    showStance: itemHasStanceSlot(item, category),
    stanceLocked: hasLockedStance(item, category),
    columns: category === "companions" || category === "operators" ? 5 : 4,
  }
}
