import type {
  SavedBuildData,
  SavedVariant,
} from "@arsenyx/shared/warframe/build-data"
import {
  getVariants,
  linkVariants,
  projectSavedVariant,
  resolveVariantMode,
} from "@arsenyx/shared/warframe/variants"

import { guidesArePerVariant, hasOwnGuide } from "@/lib/guide"

/**
 * `saved` with variant `index`'s loadout (mods, arcanes, forma, Helminth)
 * replaced by an Overframe import, which is one loadout. What Overframe
 * doesn't carry stays: the variant's label, guide, shards and other settings,
 * the other variants, and build-wide fields. The top-level mirror is that
 * variant, so the editor should open on it.
 *
 * `variantGuide` replaces the variant's own guide; see `variantOwnsGuide` for
 * when the guide belongs there rather than to the build.
 */
export function mergeImportIntoBuild(
  saved: SavedBuildData,
  imported: SavedBuildData,
  index: number,
  variantGuide?: string,
): SavedBuildData {
  const variants = getVariants(saved)
  const synced: SavedVariant = {
    ...variants[index],
    slots: imported.slots ?? {},
    arcanes: imported.arcanes ?? [],
    formaPolarities: imported.formaPolarities ?? {},
    helminth: imported.helminth,
    ...(variantGuide !== undefined && { guideDescription: variantGuide }),
  }
  let next = variants.map((v, i) => (i === index ? synced : v))
  if (resolveVariantMode(saved) === "linked") next = linkVariants(next, index)
  const projected = projectSavedVariant(saved, next[index])
  return saved.variants?.length ? { ...projected, variants: next } : projected
}

/** Whether an imported guide for variant `index` goes on the variant: any but
 *  the first does, and the first only when it already has a guide of its own
 *  (which the viewer shows over the build's). Otherwise, or while the variants'
 *  guides are switched off, it's the build guide. */
export function variantOwnsGuide(saved: SavedBuildData, index: number) {
  const variants = getVariants(saved)
  if (variants.some(hasOwnGuide) && !guidesArePerVariant(saved, variants))
    return false
  return index > 0 || !!variants[index]?.guideDescription?.trim()
}
