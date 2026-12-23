import type { PlacedMod, SlotId } from "@arsenyx/shared/warframe/build-data"
import type {
  Arcane,
  Polarity,
  BrowseCategory,
} from "@arsenyx/shared/warframe/types"
import { useMemo } from "react"

import type { MultiVariantInput } from "@/lib/build/auto-forma"
import {
  calculateCapacity,
  calculateTotalEndoCost,
} from "@/lib/build/calculations"
import { computeFormaCount } from "@/lib/build/forma-count"
import {
  type ArcaneSlotConfig,
  type BuildLayout,
  getArcaneSlotConfig,
  getLockedStance,
  getMaxLevelCap,
} from "@/lib/build/layout"
import { PLEXUS_CONSUMES_DRAIN } from "@/lib/build/plexus"
import { formableSlots, getInnatePolarities } from "@/lib/build/polarities"
import type { DetailItem } from "@/lib/catalog"

type SharedInputs = Omit<MultiVariantInput, "variantSlots" | "formaPolarities">

export interface BuildDerived {
  arcaneConfig: ArcaneSlotConfig
  totalEndoCost: number
  formaCount: number
  capacity: { used: number; max: number; base: number; auraBonus: number }
  /** The auto-forma planner's inputs that don't vary per variant. */
  capacitySharedInputs: SharedInputs
}

/** Arcane picker config, endo/forma totals and capacity — the same derivation
 *  for the editor and the viewer. `item` is the form-overlaid item. */
export function useBuildDerived(input: {
  item: DetailItem
  category: BrowseCategory
  layout: BuildLayout
  placed: Partial<Record<SlotId, PlacedMod>>
  formaPolarities: Partial<Record<SlotId, Polarity>>
  allArcanes: Arcane[]
  hasReactor: boolean
}): BuildDerived {
  const { item, category, layout, placed, formaPolarities, allArcanes } = input

  const arcaneConfig = useMemo(
    () => getArcaneSlotConfig(allArcanes, category, item),
    [allArcanes, category, item],
  )

  const innates = useMemo(
    () => getInnatePolarities(item, category),
    [item, category],
  )

  const totalEndoCost = useMemo(() => calculateTotalEndoCost(placed), [placed])
  const formaCount = useMemo(
    () => computeFormaCount(item, category, formaPolarities),
    [item, category, formaPolarities],
  )

  const capacitySharedInputs = useMemo<SharedInputs>(
    () => ({
      innates,
      hasReactor: input.hasReactor,
      maxLevelCap: getMaxLevelCap(category, item),
      lockedStance: getLockedStance(item, category),
      normalSlotConsumesDrain:
        category === "railjack" ? PLEXUS_CONSUMES_DRAIN : undefined,
      formableSlots: formableSlots(layout, category),
    }),
    [innates, input.hasReactor, category, item, layout],
  )
  const capacity = useMemo(
    () =>
      calculateCapacity({ ...capacitySharedInputs, placed, formaPolarities }),
    [capacitySharedInputs, placed, formaPolarities],
  )

  return {
    arcaneConfig,
    totalEndoCost,
    formaCount,
    capacity,
    capacitySharedInputs,
  }
}
