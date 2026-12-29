import type {
  SavedVariant,
  VariantMode,
} from "@arsenyx/shared/warframe/build-data"
import { MAX_VARIANTS } from "@arsenyx/shared/warframe/build-doc"
import {
  formOf,
  linkVariants,
  newVariantSeed,
  resolveVariantMode,
} from "@arsenyx/shared/warframe/variants"

import type { BuildWideExtras } from "@/lib/build/extras"
import {
  isBlankBuild,
  variantRoom,
  withDistinctLabels,
} from "@/lib/build/merge-builds"
import type { SetVariants } from "@/lib/build/variants"

interface VariantActions {
  switchVariant: (i: number) => void
  addVariant: () => void
  /** Take in variants of other builds, then show the first of them. An empty
   *  build is replaced, build-wide settings (`extras`) included, and goes
   *  independent when their forma or shards differ; otherwise, in linked mode,
   *  they take this build's forma and shards. */
  addVariants: (incoming: SavedVariant[], extras: BuildWideExtras) => void
  duplicateActive: (label?: string) => void
  deleteActive: () => void
  renameActive: (label: string) => void
  /** Twin-frames (Sirius & Orion): switch the top-level form axis. Snapshots
   *  the current form's edits, then jumps to the target form's first variant
   *  (creating one if that form has none). */
  switchForm: (formIndex: number) => void
}

/**
 * The variant CRUD handlers (switch / add / duplicate / delete / rename). Each
 * snapshots the active variant's live edits back into the array first
 * (`captureVariants`), then hands the new array and the variant to land
 * on to `activate`, which re-seeds the live editor state.
 */
export function useVariantActions(opts: {
  variants: SavedVariant[]
  setVariants: SetVariants
  clampedActiveIndex: number
  /** `variants` with the active variant's live edits folded in (and, in
   *  linked mode, its shards and form's forma copied onto the others). */
  captureVariants: () => SavedVariant[]
  activate: (
    next: SavedVariant[],
    index: number,
    buildWide?: BuildWideExtras,
  ) => void
  /** Twin-frames: the form whose variants are currently shown. Variant CRUD
   *  is scoped to this form (its own MAX_VARIANTS budget). 0 for normal
   *  frames (all variants share form 0). */
  activeFormIndex: number
  variantMode: VariantMode
  setVariantMode: (mode: VariantMode) => void
}): VariantActions {
  const {
    variants,
    setVariants,
    clampedActiveIndex,
    captureVariants,
    activate,
    activeFormIndex,
    variantMode,
    setVariantMode,
  } = opts

  const formCount = variants.filter((v) => formOf(v) === activeFormIndex).length

  const newVariantId = () =>
    `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

  // Independent: a new variant starts fresh (no forma, no shards). Linked: it
  // takes the build's shards and its form's forma.
  const makeBlankVariant = (
    label: string,
    formIndex: number,
    captured: SavedVariant[],
  ): SavedVariant => ({
    id: newVariantId(),
    label,
    slots: {},
    arcanes: [],
    // Explicit sets so copy-on-load never fills them from the top level.
    ...newVariantSeed(
      variantMode,
      captured,
      captured[clampedActiveIndex],
      formIndex,
    ),
    formIndex,
  })

  const switchVariant = (i: number) => {
    if (i === clampedActiveIndex) return
    activate(captureVariants(), i)
  }

  const addVariant = () => {
    if (formCount >= MAX_VARIANTS) return
    const seeded = captureVariants()
    const blank = makeBlankVariant(
      `Variant ${formCount + 1}`,
      activeFormIndex,
      seeded,
    )
    activate([...seeded, blank], seeded.length)
  }

  const addVariants = (incoming: SavedVariant[], extras: BuildWideExtras) => {
    const captured = captureVariants()
    const blank = isBlankBuild(captured)
    // A twin-frame keeps its empty variant for any form nothing arrives for.
    const kept = blank
      ? captured.filter((v) => !incoming.some((n) => formOf(n) === formOf(v)))
      : captured
    const added: SavedVariant[] = []
    for (const v of incoming)
      if (variantRoom([...kept, ...added])(formOf(v)) > 0)
        added.push({ ...v, id: newVariantId() })
    if (added.length === 0) return
    let next = [
      ...kept,
      ...withDistinctLabels(
        kept.map((v) => v.label),
        added,
      ),
    ]
    if (blank && resolveVariantMode({ variants: added }) === "independent") {
      setVariantMode("independent")
    } else if (variantMode === "linked") {
      // Give each form one forma set: the one it had, or its first arrival's.
      next = next.map((v) => ({
        ...v,
        formaPolarities: next.find((o) => formOf(o) === formOf(v))
          ?.formaPolarities,
      }))
      next = linkVariants(next, blank ? kept.length : clampedActiveIndex)
    }
    activate(next, kept.length, blank ? extras : undefined)
  }

  const duplicateActive = (label?: string) => {
    if (formCount >= MAX_VARIANTS) return
    const captured = captureVariants()
    const live = captured[clampedActiveIndex]
    const snapshot = label === undefined ? live : { ...live, label }
    // `...snapshot` carries the active variant's formIndex, so the copy stays
    // in the same form.
    const dup: SavedVariant = {
      ...snapshot,
      id: newVariantId(),
      label: `${snapshot.label} (copy)`,
    }
    const seeded = captured.map((v, i) =>
      i === clampedActiveIndex ? snapshot : v,
    )
    const insertAt = clampedActiveIndex + 1
    activate(
      [...seeded.slice(0, insertAt), dup, ...seeded.slice(insertAt)],
      insertAt,
    )
  }

  const deleteActive = () => {
    // Keep at least one variant per form so every form stays representable.
    if (formCount <= 1) return
    // Capture first so linked mode keeps this variant's forma/shard edits.
    const next = captureVariants().filter((_, i) => i !== clampedActiveIndex)
    // Land on another variant of the SAME form (guaranteed to exist since
    // formCount > 1), not whatever slides into the old global index.
    const sameForm = next.findIndex((v) => formOf(v) === activeFormIndex)
    activate(next, sameForm < 0 ? 0 : sameForm)
  }

  /** `label` arrives normalized by the variant bar. */
  const renameActive = (label: string) => {
    setVariants((prev) =>
      prev.map((v, i) => (i === clampedActiveIndex ? { ...v, label } : v)),
    )
  }

  const switchForm = (formIndex: number) => {
    if (formIndex === activeFormIndex) return
    const captured = captureVariants()
    const target = captured.findIndex((v) => formOf(v) === formIndex)
    if (target >= 0) {
      activate(captured, target)
      return
    }
    // Target form has no variants yet (e.g. an imported build missing a form)
    // — seed a blank one so the form is always reachable.
    activate(
      [...captured, makeBlankVariant("Variant 1", formIndex, captured)],
      captured.length,
    )
  }

  return {
    switchVariant,
    addVariant,
    addVariants,
    duplicateActive,
    deleteActive,
    renameActive,
    switchForm,
  }
}
