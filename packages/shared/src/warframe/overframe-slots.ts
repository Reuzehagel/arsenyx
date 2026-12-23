import type { ModSlotKind } from "./build-data"
import { getNormalSlotCount, hasExilusSlot } from "./slot-layout"
import type { BrowseCategory } from "./types"

// Overframe addresses every mod/arcane slot with a numeric `slot_id`, counted
// from 1, whose meaning depends on the item's category.

export type OverframeSlotType = ModSlotKind | "arcane"

export type SlotMapping =
  | { kind: "mod"; slotType: ModSlotKind; slotIndex: number }
  | { kind: "arcane"; index: number }

type ModSlotRef = { slotType: ModSlotKind; slotIndex: number }

const normal = (slotIndex: number): ModSlotRef => ({
  slotType: "normal",
  slotIndex,
})

/** Normal slots run right to left: the highest slot_id is the leftmost. */
const normals = (count: number) =>
  Array.from({ length: count }, (_, i) => normal(count - 1 - i))

/** A category's mod slots in slot_id order. Arcanes, where it has any, follow
 *  the last one. */
function overframeLayout(category: BrowseCategory): {
  modSlots: ModSlotRef[]
  hasArcanes: boolean
} {
  // Necramechs number their first 8 like a warframe, then go on left to right
  // for the 4 extra. Verified against a real Voidrig export: slot_id 6
  // (polarity naramon, not forma'd) lands on normal-2, whose innate polarity is
  // naramon, and slots 11/12 hold normal mods, not arcanes.
  if (category === "necramechs") {
    const extra = Array.from(
      { length: getNormalSlotCount(category) - 8 },
      (_, i) => normal(8 + i),
    )
    return { modSlots: [...normals(8), ...extra], hasArcanes: false }
  }
  if (!hasExilusSlot(category)) {
    return {
      modSlots: normals(getNormalSlotCount(category)),
      hasArcanes: false,
    }
  }
  const modSlots = normals(8)
  if (category === "warframes")
    modSlots.push({ slotType: "aura", slotIndex: 0 })
  if (category === "melee") modSlots.push({ slotType: "stance", slotIndex: 0 })
  modSlots.push({ slotType: "exilus", slotIndex: 0 })
  return { modSlots, hasArcanes: true }
}

/** The slot an Overframe `slot_id` means on this category, or null when it has
 *  none. */
export function decodeOverframeSlotId(
  slotId: number,
  category: BrowseCategory,
): SlotMapping | null {
  const { modSlots, hasArcanes } = overframeLayout(category)
  const slot = modSlots[slotId - 1]
  if (slot) return { kind: "mod", ...slot }
  const index = slotId - modSlots.length - 1
  return hasArcanes && index >= 0 ? { kind: "arcane", index } : null
}

/** Inverse of `decodeOverframeSlotId`: null when the category has no such
 *  slot. */
export function encodeOverframeSlotId(
  slotType: OverframeSlotType,
  slotIndex: number,
  category: BrowseCategory,
): number | null {
  const { modSlots, hasArcanes } = overframeLayout(category)
  if (slotType === "arcane")
    return hasArcanes ? modSlots.length + 1 + slotIndex : null
  const i = modSlots.findIndex(
    (s) => s.slotType === slotType && s.slotIndex === slotIndex,
  )
  return i < 0 ? null : i + 1
}
