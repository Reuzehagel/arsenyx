import type {
  SavedBuildData,
  SavedVariant,
} from "@arsenyx/shared/warframe/build-data"
import { useState } from "react"

import type { SetVariants } from "@/lib/build/variants"
import { guidesArePerVariant, hasOwnGuide } from "@/lib/guide"

/** The scope-aware props the GuideEditor consumes. */
export interface GuideEditorProps {
  summary: string
  onSummaryChange: (v: string) => void
  description: string
  onDescriptionChange: (v: string) => void
  scopes: {
    id: string
    label: string
    hasContent: boolean
    /** Twin-frames: which form this variant belongs to, so the guide picker
     *  can group chips by form. */
    formIndex?: number
  }[]
  /** The variant whose guide is being edited; null for the build-wide one. */
  activeVariantId: string | null
  onVariantPick: (id: string) => void
  /** Switch between per-variant guides and the build-wide one. Switching on
   *  copies the build-wide guide into the landing variant's empty fields, so
   *  the text on screen doesn't seem to vanish. */
  onPerVariantChange: (on: boolean) => void
}

/**
 * The editor's guide text. Per-variant guides live in `variants[i]` and are
 * written through `setVariants`; the build-wide one is local state, read by the
 * save / share / autosave paths as `buildSummary` / `buildDescription`.
 */
export function useGuideState(opts: {
  /** What the session starts from; says which guides the page shows. */
  savedData: SavedBuildData
  initialSummary: string
  initialDescription: string
  variants: SavedVariant[]
  setVariants: SetVariants
}): {
  buildSummary: string
  buildDescription: string
  /** Each variant's own guide is the one shown, not the build's. */
  perVariant: boolean
  editorProps: GuideEditorProps
} {
  const {
    savedData,
    initialSummary,
    initialDescription,
    variants,
    setVariants,
  } = opts
  const [buildSummary, setBuildSummary] = useState(initialSummary)
  const [buildDescription, setBuildDescription] = useState(initialDescription)
  // `variantId` is kept while off, so switching back on returns to it.
  const [scope, setScope] = useState(() => ({
    perVariant: guidesArePerVariant(savedData, variants),
    variantId: variants[0].id,
  }))

  // A deleted variant falls back to the first.
  const target = variants.find((v) => v.id === scope.variantId) ?? variants[0]
  const edited = scope.perVariant ? target : null
  const patch = (fields: Partial<SavedVariant>) =>
    setVariants((prev) =>
      prev.map((v) => (v.id === target.id ? { ...v, ...fields } : v)),
    )

  return {
    buildSummary,
    buildDescription,
    perVariant: scope.perVariant,
    editorProps: {
      summary: edited ? (edited.guideSummary ?? "") : buildSummary,
      onSummaryChange: (v) =>
        edited ? patch({ guideSummary: v }) : setBuildSummary(v),
      description: edited ? (edited.guideDescription ?? "") : buildDescription,
      onDescriptionChange: (v) =>
        edited ? patch({ guideDescription: v }) : setBuildDescription(v),
      scopes: variants.map((v) => ({
        id: v.id,
        label: v.label,
        formIndex: v.formIndex,
        hasContent: hasOwnGuide(v),
      })),
      activeVariantId: edited?.id ?? null,
      onVariantPick: (variantId) => setScope({ perVariant: true, variantId }),
      onPerVariantChange: (on) => {
        setScope({ perVariant: on, variantId: target.id })
        if (!on) return
        patch({
          guideSummary: target.guideSummary?.trim()
            ? target.guideSummary
            : buildSummary,
          guideDescription: target.guideDescription?.trim()
            ? target.guideDescription
            : buildDescription,
        })
      },
    },
  }
}
