import type {
  SavedVariant,
  PlacedMod,
  SlotId,
  VariantMode,
} from "@arsenyx/shared/warframe/build-data"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import type { BuildDerived } from "@/components/build-loadout/use-build-derived"
import {
  computeAutoFormaOptions,
  computeFewestFormaPlan,
  computeReactiveAutoFormaPlan,
  type FewestFormaPlan,
  type FullAutoFormaPlan,
} from "@/lib/build/auto-forma"
import type { BuildLayout } from "@/lib/build/layout"
import { dropOrphanSlots } from "@/lib/build/slot-order"
import type { SetVariants } from "@/lib/build/variants"
import { capitalize } from "@/lib/util/utils"

import type { BuildSlotsState } from "./use-build-slots"

interface AutoFormaPlanner {
  /** Cheap stage-1 plan, recomputed every render; null when under capacity. */
  reactiveAutoFormaPlan: FullAutoFormaPlan | null
  /** Every variant's active slot placement, for the planner + preview dialog. */
  allVariantSlots: Partial<Record<SlotId, PlacedMod>>[]
  /** Heavy plans for the user to preview (and pick from) in the dialog. */
  pendingPlans: (FullAutoFormaPlan | FewestFormaPlan)[]
  dialogOpen: boolean
  onDialogOpenChange: (open: boolean) => void
  /** Briefly true after a fruitless auto-forma click (button feedback). */
  noFixFound: boolean
  /** Auto-forma button: silent apply if possible, else cascade / open preview. */
  handleAutoForma: () => void
  /** Reduce-forma button: preview a from-scratch plan with fewer forma. */
  handleReduceForma: () => void
  /** Apply a plan (the preview dialog's confirm). */
  applyPlan: (plan: FullAutoFormaPlan) => void
}

/**
 * Owns the editor's auto-forma planning: the reactive (cheap) plan recomputed
 * each render, the heavy (stages 2/3) plans held for preview confirmation, and
 * the button/dialog handlers. In linked mode the variants of one form share
 * forma, so the planner overlays the active variant's live slots onto those
 * saved variants and considers them together. The plan *computation* lives in
 * lib/build/auto-forma; this hook is the editor-side state + wiring.
 */
export function useAutoFormaPlanner(opts: {
  variantMode: VariantMode
  variants: SavedVariant[]
  clampedActiveIndex: number
  layout: BuildLayout
  slots: Pick<
    BuildSlotsState,
    "placed" | "formaPolarities" | "setFormaPolarities" | "setPlaced"
  >
  capacity: Pick<BuildDerived["capacity"], "used" | "max">
  capacitySharedInputs: BuildDerived["capacitySharedInputs"]
  setVariants: SetVariants
}): AutoFormaPlanner {
  const {
    variantMode,
    variants,
    clampedActiveIndex,
    layout,
    slots,
    capacity,
    capacitySharedInputs,
    setVariants,
  } = opts

  const allVariantSlots = useMemo(
    () =>
      variants.map((v, i) =>
        // The active variant's `placed` was orphan-stripped when it was seeded
        // (loadoutFromSaved). Inactive variants come straight from the doc, so
        // strip them here too — otherwise a mod left in a slot this item no
        // longer has (e.g. an Exilus mod on a legacy companion-weapon build)
        // still feeds the auto-forma planner's capacity math and inflates that
        // variant's `used`, producing phantom forma recommendations.
        i === clampedActiveIndex
          ? slots.placed
          : // Variants with their own forma (independent mode, or another
            // twin-frame form) are planned alone. An empty variant is always
            // feasible and never moved.
            variantMode === "independent" ||
              (v.formIndex ?? 0) !==
                (variants[clampedActiveIndex]?.formIndex ?? 0)
            ? {}
            : dropOrphanSlots(v.slots ?? {}, layout),
      ),
    [variants, clampedActiveIndex, slots.placed, layout, variantMode],
  )

  const reactiveAutoFormaPlan = useMemo<FullAutoFormaPlan | null>(() => {
    if (capacity.used <= capacity.max) return null
    return computeReactiveAutoFormaPlan({
      ...capacitySharedInputs,
      formaPolarities: slots.formaPolarities,
      variantSlots: allVariantSlots,
    })
  }, [
    capacity.used,
    capacity.max,
    capacitySharedInputs,
    slots.formaPolarities,
    allVariantSlots,
  ])

  const [dialogOpen, setDialogOpen] = useState(false)
  const [pendingPlans, setPendingPlans] = useState<
    AutoFormaPlanner["pendingPlans"]
  >([])

  const applyAutoFormaPlan = (plan: FullAutoFormaPlan): void => {
    // Apply forma changes first so the active-variant capacity computation
    // sees the new polarities by the time rearrangements land.
    slots.setFormaPolarities(plan.formaPolarities)
    // Apply per-variant rearrangements: active variant goes through the
    // slots hook; the rest update the in-memory `variants[]` array directly.
    for (const arr of plan.rearrangements) {
      if (arr.variantIndex === clampedActiveIndex) {
        slots.setPlaced(arr.placed)
      } else {
        setVariants((prev) =>
          prev.map((v, i) =>
            i === arr.variantIndex ? { ...v, slots: arr.placed } : v,
          ),
        )
      }
    }
  }

  // "No fix found" feedback — flips true briefly after a fruitless click so
  // the button can hint at the result instead of looking broken. The timer
  // lives in an effect so unmount clears it instead of setting state on a
  // dead component.
  const [noFixFound, setNoFixFound] = useState(false)
  useEffect(() => {
    if (!noFixFound) return
    const id = window.setTimeout(() => setNoFixFound(false), 1800)
    return () => window.clearTimeout(id)
  }, [noFixFound])

  const handleAutoForma = (): void => {
    // Fast path: reactive plan exists → silent apply. Matches the single-
    // variant UX where the button always applies forma-only improvements.
    if (reactiveAutoFormaPlan && reactiveAutoFormaPlan.steps.length > 0) {
      applyAutoFormaPlan(reactiveAutoFormaPlan)
      announceForma(reactiveAutoFormaPlan)
      return
    }
    // Reactive plan empty — run the full stages 1→2→3 cascade on click.
    // Synchronous, but only at click time so it doesn't lag editing.
    const plans = computeAutoFormaOptions({
      ...capacitySharedInputs,
      formaPolarities: slots.formaPolarities,
      variantSlots: allVariantSlots,
    })
    const plan = plans[0]
    if (!plan) {
      setNoFixFound(true)
      return
    }
    if (plan.stage === 1) {
      // Cascade found a stage-1 plan that the cheap reactive path missed
      // (different search semantics — DFS vs greedy). No preview needed.
      applyAutoFormaPlan(plan)
      announceForma(plan)
      return
    }
    // Stages 2/3 move user mods or burn Omni Forma — show the preview.
    setPendingPlans(plans)
    setDialogOpen(true)
  }

  const handleReduceForma = (): void => {
    const plan = computeFewestFormaPlan({
      ...capacitySharedInputs,
      formaPolarities: slots.formaPolarities,
      variantSlots: allVariantSlots,
    })
    if (!plan) {
      setNoFixFound(true)
      return
    }
    setPendingPlans([plan])
    setDialogOpen(true)
  }

  const onDialogOpenChange = (open: boolean): void => {
    setDialogOpen(open)
    if (!open) setPendingPlans([])
  }

  return {
    reactiveAutoFormaPlan,
    allVariantSlots,
    pendingPlans,
    dialogOpen,
    onDialogOpenChange,
    noFixFound,
    handleAutoForma,
    handleReduceForma,
    applyPlan: applyAutoFormaPlan,
  }
}

/** Forma applied without a preview still gets named, so the player knows
 *  what changed and that Undo takes it back. */
function announceForma(plan: FullAutoFormaPlan): void {
  const counts = new Map<string, number>()
  for (const step of plan.steps)
    counts.set(step.polarity, (counts.get(step.polarity) ?? 0) + 1)
  const parts = [...counts].map(
    ([polarity, n]) => `${n} ${capitalize(polarity)}`,
  )
  const total = plan.steps.length
  toast(`Applied ${total} forma`, {
    id: "auto-forma",
    description: `${parts.join(", ")}. Undo takes it back.`,
  })
}
