import type { PlacedMod, SlotId } from "@arsenyx/shared/warframe/build-data"
import type { Polarity } from "@arsenyx/shared/warframe/types"

import type { CapacityInput } from "@/lib/build/calculations"
import type { InnatePolarities } from "@/lib/build/polarities"

import type { PlacementRule } from "./element-order"

export interface AutoFormaStep {
  id: SlotId
  polarity: Polarity
}

interface VariantArrangement {
  variantIndex: number
  /** New `placed` map for this variant. Only emitted when it differs from
   * the variant's input slots — variants that fit without rearrangement
   * don't appear in the plan. */
  placed: Partial<Record<SlotId, PlacedMod>>
}

/** Which escalation tier produced this plan. */
export type AutoFormaStage = 1 | 2 | 3 | "fewest"

export interface FullAutoFormaPlan {
  stage: AutoFormaStage
  formaPolarities: Partial<Record<SlotId, Polarity>>
  /** Forma changes vs. the input's `formaPolarities` — including `"any"`
   * entries for Omni Forma slots when `stage === 3`. */
  steps: AutoFormaStep[]
  /** Per-variant mod movements. Empty for stage 1; possibly empty for
   * stages 2/3 too if formas alone suffice but the candidate set needed
   * widening. */
  rearrangements: VariantArrangement[]
  /** Number of slots forma'd to `"any"` (Omni Forma) in this plan. Only
   * non-zero for stage 3. UI surfaces this since Omni Forma is a scarcer
   * in-game resource than regular forma. */
  omniCount: number
}

/** A from-scratch polarity layout. Unlike the other plans' `steps`, its steps
 *  list every polarized slot, the item's own polarities included. */
export interface FewestFormaPlan extends FullAutoFormaPlan {
  stage: "fewest"
  /** What the current layout costs, `rare` being its Omni and Umbra Forma.
   *  Absent when the variants had different forma, so no one count applies. */
  before?: { forma: number; rare: number; omni: number }
  formaAfter: number
  rareAfter: number
  /** Omni Forma the whole layout uses, ones already placed included. */
  omniAfter: number
  /** What the search kept lowest first: all forma, or Omni Forma. */
  goal: "forma" | "omni"
  /** How many of `formaAfter` only raise the max rank, polarizing nothing the
   *  plan needs. */
  formaForRank: number
  /** The max rank the item reaches with `formaAfter`; 30 for most items. */
  maxRank: number
}

/**
 * Inputs for the cross-variant forma planner. Forma is build-wide in
 * Warframe — every variant shares the same `formaPolarities`. The planner
 * searches for a single assignment that satisfies every variant's
 * `used ≤ max` constraint, choosing the assignment with the fewest formas
 * (per `calculateFormaCount`'s cross-pool dedup).
 *
 * Per-variant `placed` maps are passed as `variantSlots`; everything else
 * (innates, reactor, level cap, plexus drain mask) is shared across variants
 * and supplied once.
 */
export interface MultiVariantInput {
  variantSlots: Partial<Record<SlotId, PlacedMod>>[]
  formaPolarities: Partial<Record<SlotId, Polarity>>
  innates: InnatePolarities
  hasReactor: boolean
  maxLevelCap?: number
  /** Permanently installed exalted stance (+10 capacity). Must be forwarded
   * into every `calculateCapacity` call or the planner under-counts the
   * ceiling by 10 and recommends excess (or no) forma for exalted melees. */
  lockedStance?: PlacedMod
  normalSlotConsumesDrain?: boolean[]
}

export interface MultiVariantPlan {
  /** Forma assignment that fits every variant. */
  formaPolarities: Partial<Record<SlotId, Polarity>>
  /** Steps to apply to reach `formaPolarities` from the input's current
   * forma state. Empty when no change is needed (every variant already
   * fits). */
  steps: AutoFormaStep[]
}

/** Everything `calculateCapacity` needs that's shared across variants — i.e.
 *  not the per-variant `placed` map or the build-wide `formaPolarities`. */
export type SharedCapacityInput = Omit<
  CapacityInput,
  "placed" | "formaPolarities"
>

interface VariantCache {
  /** The least drain the variant's normal-slot mods can reach, by the
   *  polarities on offer. Which slot holds which polarity doesn't matter to
   *  it, so most forma combos share an answer. */
  leastDrain: Map<string, number>
  /** See `elementOrdering`; built when first needed. */
  orderings?: PlacementRule[]
}

/** Shared iteration budget so the outer forma-combo search and the inner
 *  per-variant arrangement search can't run away on the UI thread together.
 *  `count` is mutated in place across the whole search; `cap` is the ceiling. */
export interface IterBudget {
  count: number
  cap: number
  /** Work on each variant that carries over between forma combos. */
  variants: Map<Partial<Record<SlotId, PlacedMod>>, VariantCache>
}

/**
 * Diff two forma-polarity maps into the steps needed to go from `before` to
 * `after`. Only emits add/change steps (an `after` entry that's absent or
 * falsy is skipped — the planner never removes a forma), and counts how many
 * of those steps assign `"any"` (Omni Forma). Single source for both the
 * stage-1 plan and the stage-2/3 plan builder.
 */
export function diffFormaSteps(
  before: Partial<Record<SlotId, Polarity>>,
  after: Partial<Record<SlotId, Polarity>>,
): { steps: AutoFormaStep[]; omniCount: number } {
  const steps: AutoFormaStep[] = []
  let omniCount = 0
  const ids = new Set<SlotId>([
    ...(Object.keys(before) as SlotId[]),
    ...(Object.keys(after) as SlotId[]),
  ])
  for (const id of ids) {
    if (before[id] === after[id]) continue
    const polarity = after[id]
    if (!polarity) continue
    if (polarity === "any") omniCount++
    steps.push({ id, polarity })
  }
  return { steps, omniCount }
}

/** True iff `a` and `b` map the same SlotIds to the same mod uniqueNames.
 * Used to decide whether to emit a `VariantArrangement` (skip when no
 * effective move). */
function arrangementEquals(
  a: Partial<Record<SlotId, PlacedMod>>,
  b: Partial<Record<SlotId, PlacedMod>>,
): boolean {
  const aIds = Object.keys(a) as SlotId[]
  const bIds = Object.keys(b) as SlotId[]
  if (aIds.length !== bIds.length) return false
  for (const id of aIds) {
    if (a[id]?.mod.uniqueName !== b[id]?.mod.uniqueName) return false
  }
  return true
}

export function planFromSearchResult(
  input: MultiVariantInput,
  stage: AutoFormaStage,
  result: {
    formaPolarities: Partial<Record<SlotId, Polarity>>
    arrangements: (Partial<Record<SlotId, PlacedMod>> | null)[]
  },
): FullAutoFormaPlan {
  const after = result.formaPolarities
  const { steps, omniCount } = diffFormaSteps(input.formaPolarities, after)
  const rearrangements: VariantArrangement[] = []
  for (let i = 0; i < input.variantSlots.length; i++) {
    const original = input.variantSlots[i]
    const arranged = result.arrangements[i] ?? original
    if (!arrangementEquals(original, arranged)) {
      rearrangements.push({ variantIndex: i, placed: arranged })
    }
  }
  return { stage, formaPolarities: after, steps, rearrangements, omniCount }
}
