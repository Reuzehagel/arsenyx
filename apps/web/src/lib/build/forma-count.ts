import type {
  SavedBuildData,
  SlotId,
} from "@arsenyx/shared/warframe/build-data"
import type { Polarity, BrowseCategory } from "@arsenyx/shared/warframe/types"
import { formOf, getVariants } from "@arsenyx/shared/warframe/variants"

import type { DetailItem } from "@/lib/catalog"

import { calculateFormaCount } from "./calculations"
import { getInnatePolarities } from "./polarities"

/** Forma count of one loadout: the item's innate polarities vs the user's
 *  per-slot forma. */
export function computeFormaCount(
  item: DetailItem,
  category: BrowseCategory,
  formaPolarities: Partial<Record<SlotId, Polarity>>,
  formIndex?: number,
): number {
  return calculateFormaCount({
    innates: getInnatePolarities(item, category, formIndex),
    formaPolarities,
  })
}

/**
 * The forma count stored on a build's row: the highest of any variant, each
 * against its own twin-frame form, since independent variants and forms differ.
 * The editor and the recompute backfill (scripts/recompute-forma.ts) both call
 * this.
 */
export function buildFormaCount(
  item: DetailItem,
  category: BrowseCategory,
  data: SavedBuildData,
): number {
  return Math.max(
    ...getVariants(data).map((v) =>
      computeFormaCount(item, category, v.formaPolarities ?? {}, formOf(v)),
    ),
  )
}
