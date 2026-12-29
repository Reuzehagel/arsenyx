import {
  pickPerVariantData,
  type SavedBuildData,
  type SavedVariant,
  type VariantMode,
} from "@arsenyx/shared/warframe/build-data"
import type { Arcane, Mod } from "@arsenyx/shared/warframe/types"
import {
  isSyntheticVariant,
  linkVariants,
  SYNTHETIC_VARIANT_ID,
  SYNTHETIC_VARIANT_LABEL,
} from "@arsenyx/shared/warframe/variants"

import { extrasToSaved } from "@/lib/build/extras"
import type { LiveLoadout } from "@/lib/build/loadout"
import { foldedVariants } from "@/lib/build/variants"
import { stripPersistedImages } from "@/lib/codec/build-codec-adapter"
import { BUILD_WIDE_GUIDE, hasOwnGuide } from "@/lib/guide"
import { collectGuideRefs } from "@/lib/guide-refs"

export type EditorCapture = ReturnType<typeof makeEditorCapture>

/** Readers that fold the live editor state back into persistable shapes.
 *  Shared by save, share, autosave and variant switching so they can't drift. */
export function makeEditorCapture({
  variants,
  clampedActiveIndex,
  live,
  buildDescription,
  perVariantGuides,
  allMods,
  allArcanes,
  variantMode,
}: {
  variantMode: VariantMode
  variants: SavedVariant[]
  clampedActiveIndex: number
  live: LiveLoadout
  buildDescription: string
  perVariantGuides: boolean
  allMods: Mod[]
  allArcanes: Arcane[]
}) {
  /** The active variant's live loadout + extras, in persisted shape. */
  const captureLive = () => ({
    ...extrasToSaved(live.extras),
    slots: live.placed,
    formaPolarities: live.formaPolarities,
    arcanes: live.arcanes,
  })

  const captureActiveSnapshot = (): SavedVariant => {
    const existing = variants[clampedActiveIndex]
    const saved = captureLive()
    return {
      id: existing?.id ?? SYNTHETIC_VARIANT_ID,
      label: existing?.label ?? SYNTHETIC_VARIANT_LABEL,
      slots: saved.slots,
      arcanes: saved.arcanes,
      // Shards and forma are stored per-variant: capture the live sets.
      shards: saved.shards,
      formaPolarities: saved.formaPolarities,
      // formIndex is set by the form selector, not live editor state.
      ...pickPerVariantData({ ...saved, formIndex: existing?.formIndex }),
      // Per-variant guides are written straight into `variants[i]` by the
      // guide editor; keep them so a save while editing build-wide doesn't
      // wipe them.
      guideSummary: existing?.guideSummary,
      guideDescription: existing?.guideDescription,
    }
  }

  /** Every variant, the active one replaced by its live snapshot. In linked
   *  mode the active variant's shards (and its form's forma) are copied onto
   *  the others. */
  const captureVariants = () => {
    const merged = foldedVariants(
      variants,
      clampedActiveIndex,
      captureActiveSnapshot(),
    )
    return variantMode === "linked"
      ? linkVariants(merged, clampedActiveIndex)
      : merged
  }

  const captureBuildData = (): SavedBuildData => {
    const nextVariants = captureVariants()
    // Snapshot every mod/arcane referenced from guide text so the viewer
    // renders hover cards without the catalog — see lib/guide-refs.ts.
    const guideRefs = collectGuideRefs(
      [buildDescription, ...nextVariants.map((v) => v.guideDescription)],
      allMods,
      allArcanes,
    )
    return stripPersistedImages({
      version: 1,
      variantMode,
      // Top-level fields mirror the active variant for legacy readers.
      ...captureLive(),
      formIndex: variants[clampedActiveIndex]?.formIndex,
      guideRefs,
      ...(!perVariantGuides &&
        nextVariants.some(hasOwnGuide) &&
        BUILD_WIDE_GUIDE),
      // A single variant is left out only when getVariants() can rebuild it
      // from the top-level fields: those hold no label, id or variant guide.
      ...((nextVariants.length > 1 ||
        !isSyntheticVariant(nextVariants[0]) ||
        hasOwnGuide(nextVariants[0])) && {
        variants: nextVariants,
      }),
    })
  }

  return { captureLive, captureVariants, captureBuildData }
}
