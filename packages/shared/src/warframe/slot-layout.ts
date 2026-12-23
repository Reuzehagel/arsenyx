import { PLEXUS_SLOT_COUNTS } from "./plexus"
import type { BrowseCategory } from "./types"

// Pure, category-only slot-layout facts. Shared because both the web editor
// and the api Overframe importer need them. Item-dependent layout (aura count
// from `item.aura`, stance from `stancePolarity`, arcane pools, etc.) stays in
// the web editor's `layout.ts` — those need the resolved item, not just a
// category.

/** Normal mod slot count. Operators have 5 (their Tektolyst Artifact's mod
 *  slots), companions have 10, necramechs have 12, everything
 *  else 8. */
export function getNormalSlotCount(category: BrowseCategory): number {
  if (category === "operators") return 5
  if (category === "companions") return 10
  if (category === "necramechs") return 12
  if (category === "railjack")
    return Object.values(PLEXUS_SLOT_COUNTS).reduce((sum, n) => sum + n, 0)
  return 8
}

/** Categories that have an Exilus slot. Necramechs, companions, companion
 *  weapons, every archwing-category item (suits, arch-guns, arch-melee), and
 *  the railjack Plexus don't. Robotic/Sentinel weapons have no Exilus slot
 *  (and can't take Arcanes); beast claws carry a Posture (stance) slot instead
 *  — neither variety of companion weapon has an Exilus slot.
 *  (wiki.warframe.com/w/Sentinel: "Robotic weapons do not possess an Exilus
 *  slot and cannot equip Arcane Enhancements.") */
export function hasExilusSlot(category: BrowseCategory): boolean {
  return (
    category !== "operators" &&
    category !== "necramechs" &&
    category !== "companions" &&
    category !== "companion-weapons" &&
    category !== "archwing" &&
    category !== "railjack"
  )
}

/** Whether mods draw on a capacity pool: capacity bar, reactor, Forma,
 *  polarities and the stats panel. Every category has mod slots; Operators'
 *  Tektolyst Artifact (Antique) mods take no capacity and have no polarity
 *  (wiki.warframe.com/w/Antique_Mods). */
export function hasModCapacity(category: BrowseCategory): boolean {
  return category !== "operators"
}
