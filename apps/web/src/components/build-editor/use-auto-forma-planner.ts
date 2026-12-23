import type {
  SavedVariant,
  PlacedMod,
  SlotId,
  VariantMode,
} from "@arsenyx/shared/warframe/build-data"
import type { Polarity } from "@arsenyx/shared/warframe/types"
import { useEffect, useEffectEvent, useMemo, useState } from "react"
import { toast } from "sonner"

import type { BuildDerived } from "@/components/build-loadout/use-build-derived"
import {
  computeAutoFormaOptions,
  computeReactiveAutoFormaPlan,
  computeReduceFormaPlans,
  type FewestFormaPlan,
  type FullAutoFormaPlan,
} from "@/lib/build/auto-forma"
import type { BuildLayout } from "@/lib/build/layout"
import { dropOrphanSlots } from "@/lib/build/slot-order"
import type { SetVariants } from "@/lib/build/variants"
import { capitalize } from "@/lib/util/utils"

import type { BuildSlotsState } from "./use-build-slots"

/** One plan the dialog offers. */
export interface PlanOption {
  /** Tab label, shown when there is more than one option. */
  label: string
  plan: FullAutoFormaPlan | FewestFormaPlan
  /** The same with less Omni Forma, but more forma in total. */
  leastOmni?: FewestFormaPlan
  /** Whether its forma goes on every variant of the form or only on the one
   *  being edited. */
  scope: "all" | "active"
}

interface AutoFormaPlanner {
  /** Cheap stage-1 plan, recomputed every render; null when under capacity. */
  reactiveAutoFormaPlan: FullAutoFormaPlan | null
  /** The mods of every variant of the active form, by variant index; empty for
   *  the other form's. */
  formVariantSlots: Partial<Record<SlotId, PlacedMod>>[]
  /** The forma each variant has now, by variant index. */
  variantForma: Partial<Record<SlotId, Polarity>>[]
  /** Heavy plans for the user to preview (and pick from) in the dialog. */
  pendingPlans: PlanOption[]
  dialogOpen: boolean
  onDialogOpenChange: (open: boolean) => void
  /** Briefly true after a fruitless auto-forma click (button feedback). */
  noFixFound: boolean
  /** True while the reduce-forma search is due or running. */
  reducing: boolean
  /** Auto-forma button: silent apply if possible, else cascade / open preview. */
  handleAutoForma: () => void
  /** Reduce-forma button: preview a from-scratch plan with fewer forma. When
   *  variants have their own forma, also one layout that fits them all. */
  handleReduceForma: () => void
  /** Apply a plan (the preview dialog's confirm). */
  applyPlan: (option: Pick<PlanOption, "plan" | "scope">) => void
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

  const inActiveForm = (v: SavedVariant) =>
    (v.formIndex ?? 0) === (variants[clampedActiveIndex]?.formIndex ?? 0)

  const formVariantSlots = useMemo(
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
          : // Another twin-frame form has its own forma. An empty variant is
            // always feasible and never moved.
            (v.formIndex ?? 0) !==
              (variants[clampedActiveIndex]?.formIndex ?? 0)
            ? {}
            : dropOrphanSlots(v.slots ?? {}, layout),
      ),
    [variants, clampedActiveIndex, slots.placed, layout],
  )
  /** `formVariantSlots`, minus the variants whose forma is their own. */
  const linkedVariantSlots = useMemo(
    () =>
      variantMode === "independent"
        ? formVariantSlots.map((placed, i) =>
            i === clampedActiveIndex ? placed : {},
          )
        : formVariantSlots,
    [formVariantSlots, variantMode, clampedActiveIndex],
  )
  const variantForma = variants.map((v, i) =>
    variantMode === "linked" || i === clampedActiveIndex
      ? slots.formaPolarities
      : (v.formaPolarities ?? {}),
  )
  const scope = variantMode === "independent" ? "active" : "all"

  const reactiveAutoFormaPlan = useMemo<FullAutoFormaPlan | null>(() => {
    if (capacity.used <= capacity.max) return null
    return computeReactiveAutoFormaPlan({
      ...capacitySharedInputs,
      formaPolarities: slots.formaPolarities,
      variantSlots: linkedVariantSlots,
    })
  }, [
    capacity.used,
    capacity.max,
    capacitySharedInputs,
    slots.formaPolarities,
    linkedVariantSlots,
  ])

  const [dialogOpen, setDialogOpen] = useState(false)
  const [pendingPlans, setPendingPlans] = useState<
    AutoFormaPlanner["pendingPlans"]
  >([])

  const applyAutoFormaPlan: AutoFormaPlanner["applyPlan"] = ({
    plan,
    scope,
  }) => {
    // Apply forma changes first so the active-variant capacity computation
    // sees the new polarities by the time rearrangements land.
    slots.setFormaPolarities(plan.formaPolarities)
    if (scope === "all")
      setVariants((prev) =>
        prev.map((v) =>
          inActiveForm(v) ? { ...v, formaPolarities: plan.formaPolarities } : v,
        ),
      )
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
      applyAutoFormaPlan({ plan: reactiveAutoFormaPlan, scope })
      announceForma(reactiveAutoFormaPlan)
      return
    }
    // Reactive plan empty — run the full stages 1→2→3 cascade on click.
    // Synchronous, but only at click time so it doesn't lag editing.
    const plans = computeAutoFormaOptions({
      ...capacitySharedInputs,
      formaPolarities: slots.formaPolarities,
      variantSlots: linkedVariantSlots,
    })
    const plan = plans[0]
    if (!plan) {
      setNoFixFound(true)
      return
    }
    if (plan.stage === 1) {
      // Cascade found a stage-1 plan that the cheap reactive path missed
      // (different search semantics — DFS vs greedy). No preview needed.
      applyAutoFormaPlan({ plan, scope })
      announceForma(plan)
      return
    }
    // Stages 2/3 move user mods or burn Omni Forma — show the preview.
    setPendingPlans(
      plans.map((p) => ({
        label: p.stage === 2 ? "Move mods" : "Use Omni Forma",
        plan: p,
        scope,
      })),
    )
    setDialogOpen(true)
  }

  const reduceForma = (): void => {
    const input = {
      ...capacitySharedInputs,
      formaPolarities: slots.formaPolarities,
    }
    const options: PlanOption[] = []
    const filled = formVariantSlots.flatMap((placed, i) =>
      Object.values(placed).some(Boolean) ? [i] : [],
    )
    if (variantMode === "independent" && filled.length > 1) {
      const shared = computeReduceFormaPlans(
        { ...input, variantSlots: formVariantSlots },
        filled.map((i) => variantForma[i]),
      )
      if (shared)
        options.push({ label: "All variants", ...shared, scope: "all" })
    }
    const own = computeReduceFormaPlans(
      { ...input, variantSlots: linkedVariantSlots },
      [slots.formaPolarities],
    )
    if (own) options.push({ label: "Only this variant", ...own, scope })
    if (options.length === 0) {
      setNoFixFound(true)
      return
    }
    setPendingPlans(options)
    setDialogOpen(true)
  }

  // The search blocks the page for a second or more, so let the button say so
  // first. In an effect so an unmount cancels it.
  const [reducing, setReducing] = useState(false)
  const runReduceForma = useEffectEvent(() => {
    reduceForma()
    setReducing(false)
  })
  useEffect(() => {
    if (!reducing) return
    const id = window.setTimeout(() => runReduceForma(), 50)
    return () => window.clearTimeout(id)
  }, [reducing])

  const onDialogOpenChange = (open: boolean): void => {
    setDialogOpen(open)
    if (!open) setPendingPlans([])
  }

  return {
    reactiveAutoFormaPlan,
    formVariantSlots,
    variantForma,
    pendingPlans,
    dialogOpen,
    onDialogOpenChange,
    noFixFound,
    reducing,
    handleAutoForma,
    handleReduceForma: () => setReducing(true),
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
