import {
  hasIncarnon,
  isIncarnonFormAttack,
} from "@arsenyx/shared/warframe/incarnon-data"
import { isKitgunChamber } from "@arsenyx/shared/warframe/kitgun-data"
import type {
  BrowseCategory,
  Gun,
  ModularData,
  Warframe,
} from "@arsenyx/shared/warframe/types"
import { isZawItem } from "@arsenyx/shared/warframe/zaw-data"

import { type ExtrasState, kitgunClass } from "@/lib/build/extras"
import type { DetailItem } from "@/lib/catalog"

import { adjustChamberForKitgun, adjustStrikeForZaw } from "./modular"
import type { PlacedArcaneInput, PlacedModInput, SourcedStat } from "./parser"
import type { WarframeStats, WeaponStats } from "./types"
import {
  calculateCompanionStats,
  calculateWarframeStats,
  type CompanionStats,
} from "./warframe"
import { calculateWeaponStats } from "./weapon"

type StatKind = "frame" | "weapon" | "companion"

/** Which stats an item has. The `archwing` category mixes suits (health) with
 *  arch-guns and arch-melee (attack data); a companion with attack data is one
 *  of its weapons. Null for Operators and the Plexus. */
export function itemStatKind(
  item: DetailItem,
  category: BrowseCategory,
): StatKind | null {
  if (category === "warframes" || category === "necramechs") return "frame"
  if (category === "operators" || category === "railjack") return null
  const { attacks } = item as { attacks?: unknown[] }
  if (item.totalDamage !== undefined || attacks?.length) return "weapon"
  if (category === "companions") return "companion"
  return category === "archwing" && item.health !== undefined ? "frame" : null
}

/** Arch-guns lose innate elemental damage when deployed on the ground; only
 *  those with their own atmospheric profile have a choice to show. */
export function hasAtmosphericVariant(
  item: DetailItem,
  category: BrowseCategory,
): boolean {
  return (
    itemStatKind(item, category) === "weapon" &&
    category === "archwing" &&
    item.displayClass === "Archgun" &&
    item.atmosphericDamage !== undefined
  )
}

/** `mods` in slot reading order: elemental combination depends on it. */
interface PlacedInput {
  mods: PlacedModInput[]
  arcanes: PlacedArcaneInput[]
  showMaxStacks?: boolean
}

/** Null unless the item is a frame, Necramech or Archwing suit. */
export function itemFrameStats(
  item: DetailItem,
  category: BrowseCategory,
  {
    mods,
    arcanes,
    shards,
    showMaxStacks,
  }: PlacedInput & Pick<ExtrasState, "shards">,
): WarframeStats | null {
  if (itemStatKind(item, category) !== "frame") return null
  return calculateWarframeStats({
    warframe: item as unknown as Warframe,
    mods,
    arcanes,
    shards,
    skipRankUpBonus: category !== "warframes",
    showMaxStacks,
  })
}

/** Null unless the item is a companion's own body. */
export function itemCompanionStats(
  item: DetailItem,
  category: BrowseCategory,
  { mods, arcanes, showMaxStacks }: PlacedInput,
): CompanionStats | null {
  if (itemStatKind(item, category) !== "companion") return null
  return calculateCompanionStats({
    companion: item,
    mods,
    arcanes,
    showMaxStacks,
  })
}

/** Null unless the item is a weapon. `modular` is only needed for kitguns
 *  and zaws. */
export function itemWeaponStats(
  item: DetailItem,
  category: BrowseCategory,
  {
    extras,
    incarnonStats,
    modular,
    ...placed
  }: PlacedInput & {
    extras: Partial<ExtrasState>
    statusesOnTarget?: number
    incarnonStats?: SourcedStat[]
    modular?: ModularData
  },
): WeaponStats | null {
  if (itemStatKind(item, category) !== "weapon") return null
  const { zawComponents: zaw, kitgunComponents: kitgun } = extras
  let weapon = item as unknown as Gun
  if (category === "melee" && isZawItem(item) && zaw) {
    weapon = adjustStrikeForZaw(
      weapon,
      item.name,
      zaw.grip,
      zaw.link,
      modular?.zaw,
    )
  } else if (
    (category === "primary" || category === "secondary") &&
    isKitgunChamber(item.uniqueName) &&
    kitgun
  ) {
    weapon = adjustChamberForKitgun(
      weapon,
      item.family ?? "",
      kitgunClass(category),
      kitgun.grip,
      kitgun.loader,
      modular?.kitgun,
    )
  }
  const stats = calculateWeaponStats({
    ...placed,
    weapon,
    deploymentContext: hasAtmosphericVariant(item, category)
      ? extras.deploymentContext
      : undefined,
    lichBonusElement: extras.lichBonusElement,
    incarnonStats,
  })
  // The Incarnon Form alt-fire is only available with the adapter installed.
  if (!hasIncarnon(item.name) || extras.incarnonEnabled) return stats
  return {
    ...stats,
    attackModes: stats.attackModes.filter((m) => !isIncarnonFormAttack(m.name)),
  }
}
