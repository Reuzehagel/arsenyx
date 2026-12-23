import type {
  PlacedArcane,
  PlacedMod,
  SlotId,
} from "@arsenyx/shared/warframe/build-data"
import type {
  BrowseCategory,
  PlacedShard,
} from "@arsenyx/shared/warframe/types"
import { useMemo } from "react"

import { placedModsInSlotOrder } from "@/lib/build/slot-order"
import type { DetailItem } from "@/lib/catalog"
import { itemFrameStats } from "@/lib/stats"

/**
 * The loadout's mods (slot reading order — elemental combination depends on
 * it), its arcanes, and warframe-body stats when the item has a frame body.
 * Shared by the sidebar and the embed's ability strip so both read one
 * computation.
 */
export function useLoadoutStats(input: {
  item: DetailItem
  category: BrowseCategory
  placedMods: Partial<Record<SlotId, PlacedMod>>
  placedArcanes: (PlacedArcane | null)[]
  shards: (PlacedShard | null)[]
  showMaxStacks?: boolean
}) {
  const { item, category, placedMods, placedArcanes, shards } = input
  const showMaxStacks = input.showMaxStacks ?? false
  const mods = useMemo(() => placedModsInSlotOrder(placedMods), [placedMods])
  const arcanes = useMemo(
    () => placedArcanes.filter((a): a is PlacedArcane => !!a),
    [placedArcanes],
  )
  const warframeStats = useMemo(
    () =>
      itemFrameStats(item, category, { mods, arcanes, shards, showMaxStacks }),
    [item, category, mods, arcanes, shards, showMaxStacks],
  )
  return { mods, arcanes, warframeStats }
}
