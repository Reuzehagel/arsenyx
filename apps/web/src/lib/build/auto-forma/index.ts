import type { PlacedMod, SlotId } from "@arsenyx/shared/warframe/build-data"
import type { Polarity } from "@arsenyx/shared/warframe/types"

import { calculateCapacity, calculateFormaCount } from "../calculations"
import { combinationsOfK, tryArrangeVariant } from "./arrange"
import {
  applyCandidate,
  gatherKindCandidates,
  gatherSlotSpecs,
  listFormaCandidates,
  listInPlaceCandidates,
  type FormaSlotChoice,
} from "./candidates"
import { diffFormaSteps, planFromSearchResult } from "./plan"
import type {
  AutoFormaStage,
  AutoFormaStep,
  FullAutoFormaPlan,
  IterBudget,
  MultiVariantInput,
  MultiVariantPlan,
  SharedCapacityInput,
} from "./plan"

export {
  computeFewestFormaPlan,
  computeReduceFormaPlans,
  computeSharedFormaPlan,
} from "./fewest"
export type { FewestFormaPlan, FullAutoFormaPlan } from "./plan"

function sharedFrom(input: MultiVariantInput): SharedCapacityInput {
  return {
    innates: input.innates,
    hasReactor: input.hasReactor,
    maxLevelCap: input.maxLevelCap,
    lockedStance: input.lockedStance,
    normalSlotConsumesDrain: input.normalSlotConsumesDrain,
  }
}

function isFeasible(
  variantSlots: Partial<Record<SlotId, PlacedMod>>[],
  shared: SharedCapacityInput,
  formaPolarities: Partial<Record<SlotId, Polarity>>,
): boolean {
  for (const placed of variantSlots) {
    const cap = calculateCapacity({ ...shared, placed, formaPolarities })
    if (cap.used > cap.max) return false
  }
  return true
}

/**
 * Stage 1 of multi-variant auto-forma: forma-only, no mod rearrangement, no
 * Omni Forma. Returns `null` when no forma-only assignment satisfies every
 * variant — callers escalate to stage 2 (rearrangement) and stage 3 (Omni)
 * in that case.
 *
 * Search: bounded DFS over slot×candidate combinations, ordered by slot
 * weight (heaviest first). The candidate set per slot is restricted to
 * `{current state}` ∪ `{polarities placed in that slot across variants}` —
 * any other polarity wastes a forma without helping any variant.
 *
 * Tie-breaker among feasible assignments is `calculateFormaCount` (cross-
 * pool dedup), so the planner naturally prefers reusing existing formas
 * over adding new ones.
 */
export function computeMultiVariantStage1Plan(
  input: MultiVariantInput,
): MultiVariantPlan | null {
  const shared = sharedFrom(input)

  // Already feasible? Return an empty plan — but only signal that to the UI
  // when caller asked: the EditorShell still hides the button when active
  // variant fits.
  if (isFeasible(input.variantSlots, shared, input.formaPolarities)) {
    // Defensive copy — callers shouldn't be able to mutate the editor's
    // forma map by reaching into the returned plan.
    return { formaPolarities: { ...input.formaPolarities }, steps: [] }
  }

  const specs = gatherSlotSpecs(input)
  if (specs.length === 0) return null

  const cur: Partial<Record<SlotId, Polarity>> = { ...input.formaPolarities }
  let best: {
    formas: Partial<Record<SlotId, Polarity>>
    count: number
  } | null = null
  // Hard cap on DFS iterations as a runaway safeguard. Realistic builds
  // have ≤ 10 contested slots with 2–3 candidates each, well under this.
  const ITER_CAP = 200_000
  let iters = 0

  function dfs(idx: number): boolean {
    if (iters++ > ITER_CAP) return false
    if (idx === specs.length) {
      if (!isFeasible(input.variantSlots, shared, cur)) return true
      const count = calculateFormaCount({
        innates: input.innates,
        formaPolarities: cur,
      })
      if (!best || count < best.count) {
        best = { formas: { ...cur }, count }
      }
      return true
    }
    const { id, candidates } = specs[idx]
    const original = cur[id]
    for (const cand of candidates) {
      applyCandidate(cur, id, cand)
      if (!dfs(idx + 1)) {
        // Iteration cap hit — bail out of recursion entirely.
        if (original === undefined) delete cur[id]
        else cur[id] = original
        return false
      }
    }
    if (original === undefined) delete cur[id]
    else cur[id] = original
    return true
  }

  dfs(0)
  if (!best) return null

  // TS can't carry the closure mutation through to here, so assert.
  const bestFormas = (best as { formas: Partial<Record<SlotId, Polarity>> })
    .formas
  // Stage 1 only adds/changes formas, never removes — diffFormaSteps drops
  // any `after === undefined` entry, and the search space only produces
  // `"__none__"` for slots that started without a forma anyway.
  const { steps } = diffFormaSteps(input.formaPolarities, bestFormas)

  return { formaPolarities: bestFormas, steps }
}

// ─── Stage 2 & 3: rearrangement and Omni Forma ─────────────────────────────
//
// When stage 1 returns null no regular-forma assignment satisfies every
// variant with the mods sitting where they are. There are two ways out, and
// the player picks: stage 2 moves mods between normal slots (never changing a
// variant's elemental combinations) and stays on regular forma; stage 3 leaves
// mods in place and spends the scarcer Omni Forma. Only if neither works does
// stage 3 do both.
//
// Each search is iterative-deepening on forma count: try k = 0 new formas,
// then 1, then 2, … . First feasible k wins.

/** Cap on the number of new formas we're willing to add. 5 is more than any
 *  realistic Warframe build needs (most peak at 3); higher values explode the
 *  combination space without practical benefit. */
const MAX_NEW_FORMAS = 5

/** Search steps before giving up, so a pathological build can't lock the
 *  editor on click. */
const SEARCH_CAP = 50_000

/** Try `k` new formas drawn from `candidates`. Returns the first feasible
 * plan (forma assignment + per-variant arrangements) or `null` if none. */
function searchWithKNewFormas(
  input: MultiVariantInput,
  candidates: FormaSlotChoice[],
  k: number,
  budget: IterBudget,
): {
  formaPolarities: Partial<Record<SlotId, Polarity>>
  arrangements: (Partial<Record<SlotId, PlacedMod>> | null)[]
} | null {
  const shared = sharedFrom(input)
  const tryCombo = (
    combo: FormaSlotChoice[],
  ): {
    formaPolarities: Partial<Record<SlotId, Polarity>>
    arrangements: (Partial<Record<SlotId, PlacedMod>> | null)[]
  } | null => {
    if (budget.count++ > budget.cap) return null
    // Reject combos that target the same slot twice.
    const seen = new Set<SlotId>()
    for (const c of combo) {
      if (seen.has(c.id)) return null
      seen.add(c.id)
    }
    const trial: Partial<Record<SlotId, Polarity>> = {
      ...input.formaPolarities,
    }
    for (const c of combo) trial[c.id] = c.polarity
    const arrangements: (Partial<Record<SlotId, PlacedMod>> | null)[] = []
    for (const placed of input.variantSlots) {
      const arr = tryArrangeVariant(placed, shared, trial, budget)
      if (!arr) return null
      arrangements.push(arr)
    }
    return { formaPolarities: trial, arrangements }
  }
  if (k === 0) return tryCombo([])
  for (const combo of combinationsOfK(candidates, k)) {
    if (budget.count > budget.cap) return null
    const r = tryCombo(combo)
    if (r) return r
  }
  return null
}

/**
 * Stage 2 / 3 search. `allowOmni: false` is stage 2 (regular forma +
 * rearrangement only). `allowOmni: true` is stage 3 (also lets a slot be
 * forma'd to `"any"` polarity, modeling Omni Forma).
 */
function searchWithRearrangement(
  input: MultiVariantInput,
  allowOmni: boolean,
): FullAutoFormaPlan | null {
  const buckets = gatherKindCandidates(input, allowOmni)
  const candidates = listFormaCandidates(input, buckets)
  const stage: AutoFormaStage = allowOmni ? 3 : 2
  // Shared by the outer forma-combo search and the inner per-variant one.
  const budget: IterBudget = {
    count: 0,
    cap: SEARCH_CAP,
    variants: new Map(),
  }
  const MAX_K = Math.min(candidates.length, MAX_NEW_FORMAS)
  for (let k = 0; k <= MAX_K; k++) {
    if (budget.count > budget.cap) return null
    const r = searchWithKNewFormas(input, candidates, k, budget)
    if (r) {
      const plan = planFromSearchResult(input, stage, r)
      // For stage 3, only accept the plan if it actually uses Omni — if
      // it doesn't, the same answer would have appeared in stage 2 (we
      // explored a strict superset there). Demote so the dialog shows
      // the right callout.
      if (allowOmni && plan.omniCount === 0) {
        return { ...plan, stage: 2 }
      }
      return plan
    }
  }
  return null
}

/**
 * Stage 3 without moving any mod: regular forma plus as few Omni Formas as
 * the smallest feasible forma count allows.
 */
function searchOmniInPlace(input: MultiVariantInput): FullAutoFormaPlan | null {
  const shared = sharedFrom(input)
  const candidates: FormaSlotChoice[] = listInPlaceCandidates(input)
  const maxK = Math.min(candidates.length, MAX_NEW_FORMAS)
  let iters = 0
  for (let k = 1; k <= maxK; k++) {
    let best: FullAutoFormaPlan | null = null
    for (const combo of combinationsOfK(candidates, k)) {
      if (iters++ > SEARCH_CAP) return best
      if (new Set(combo.map((c) => c.id)).size < k) continue
      const omniCount = combo.filter((c) => c.polarity === "any").length
      if (best && omniCount >= best.omniCount) continue
      const formaPolarities = { ...input.formaPolarities }
      for (const c of combo) formaPolarities[c.id] = c.polarity
      if (!isFeasible(input.variantSlots, shared, formaPolarities)) continue
      best = {
        stage: 3,
        formaPolarities,
        steps: combo,
        rearrangements: [],
        omniCount,
      }
    }
    if (best) return best
  }
  return null
}

/**
 * Greedy partial-fix fallback. Walks slot-by-slot, applies the single best
 * forma that improves the worst variant's headroom without making any
 * other variant worse, repeating until no slot helps. May return a plan
 * that *improves* capacity without fully fitting it — matches the original
 * single-variant auto-forma's UX, where the button shipped any reduction.
 *
 * O(slots² × variants × placed-mods) per slot examined, no permutation —
 * safe to call on every render even for heavy builds.
 */
function computeBestEffortPlan(
  input: MultiVariantInput,
): FullAutoFormaPlan | null {
  const shared = sharedFrom(input)
  const formaPolarities: Partial<Record<SlotId, Polarity>> = {
    ...input.formaPolarities,
  }
  const headroom = () => {
    let worst = Infinity
    for (const placed of input.variantSlots) {
      const cap = calculateCapacity({ ...shared, placed, formaPolarities })
      const h = cap.max - cap.used
      if (h < worst) worst = h
    }
    return worst
  }
  const baseline = headroom()
  if (baseline >= 0) return null // already fits

  const steps: AutoFormaStep[] = []
  // Per-variant baseline headroom — used to reject formas that make some
  // other variant worse than it started.
  const initialHeadrooms = input.variantSlots.map((placed) => {
    const cap = calculateCapacity({
      ...shared,
      placed,
      formaPolarities: input.formaPolarities,
    })
    return cap.max - cap.used
  })

  // Cap iterations to keep this strictly fast on the reactive path.
  for (let pass = 0; pass < 12; pass++) {
    const current = headroom()
    if (current >= 0) break
    let best: { id: SlotId; polarity: Polarity; headroom: number } | null = null
    // Consider forma-ing each placed mod's slot to its own polarity. Loop
    // is O(variants × placed) and the trial capacity computation per
    // candidate is cheap.
    for (let v = 0; v < input.variantSlots.length; v++) {
      for (const [rawId, mod] of Object.entries(input.variantSlots[v])) {
        if (!mod) continue
        const modPol = mod.mod.polarity
        if (modPol === "any" || modPol === "universal") continue
        const id = rawId as SlotId
        if (formaPolarities[id] === modPol) continue
        const trial: Partial<Record<SlotId, Polarity>> = {
          ...formaPolarities,
          [id]: modPol,
        }
        // Reject if any variant gets worse than its starting baseline.
        let acceptable = true
        let trialHeadroom = Infinity
        for (let i = 0; i < input.variantSlots.length; i++) {
          const cap = calculateCapacity({
            ...shared,
            placed: input.variantSlots[i],
            formaPolarities: trial,
          })
          const h = cap.max - cap.used
          if (h < initialHeadrooms[i]) {
            acceptable = false
            break
          }
          if (h < trialHeadroom) trialHeadroom = h
        }
        if (!acceptable) continue
        if (trialHeadroom <= current) continue
        if (!best || trialHeadroom > best.headroom) {
          best = { id, polarity: modPol, headroom: trialHeadroom }
        }
      }
    }
    if (!best) break
    formaPolarities[best.id] = best.polarity
    steps.push({ id: best.id, polarity: best.polarity })
  }

  if (steps.length === 0) return null
  return {
    stage: 1,
    formaPolarities,
    steps,
    rearrangements: [],
    omniCount: 0,
  }
}

/**
 * Cheap reactive plan — runs stage 1 (exhaustive forma-only fit) first,
 * falls back to a greedy partial fix if no full fit is possible. Safe to
 * call on every render. Use `computeAutoFormaOptions` for the full
 * search (slow, only call on user click).
 */
export function computeReactiveAutoFormaPlan(
  input: MultiVariantInput,
): FullAutoFormaPlan | null {
  const s1 = computeMultiVariantStage1Plan(input)
  if (s1 && s1.steps.length > 0) {
    return {
      stage: 1,
      formaPolarities: s1.formaPolarities,
      steps: s1.steps,
      rearrangements: [],
      omniCount: 0,
    }
  }
  // Stage 1 may have returned an empty-steps plan ("already feasible") —
  // in that case we shouldn't fall back to best-effort.
  if (s1) return null
  return computeBestEffortPlan(input)
}

/** Whether each variant fits with every mod in a matching slot — the best any
 *  plan could do, so a build that fails this isn't worth searching. */
function fitsFullyPolarized(input: MultiVariantInput): boolean {
  const shared = sharedFrom(input)
  return input.variantSlots.every((placed) => {
    const formaPolarities: Partial<Record<SlotId, Polarity>> = {}
    for (const [id, mod] of Object.entries(placed))
      if (mod)
        // A "universal" mod matches no regular polarity, only Omni Forma.
        formaPolarities[id as SlotId] =
          mod.mod.polarity === "universal" ? "any" : mod.mod.polarity
    return isFeasible([placed], shared, formaPolarities)
  })
}

/**
 * Every way worth offering to make all variants fit, regular forma first. Slow
 * on infeasible inputs, so only invoke on a user click — not on every reactive
 * render.
 *
 * Empty when even Omni Forma can't make every variant fit (rare — usually a
 * build that's fundamentally over capacity even with full half-drain bonuses
 * everywhere).
 */
export function computeAutoFormaOptions(
  input: MultiVariantInput,
): FullAutoFormaPlan[] {
  const s1 = computeMultiVariantStage1Plan(input)
  if (s1) {
    return [
      {
        stage: 1,
        formaPolarities: s1.formaPolarities,
        steps: s1.steps,
        rearrangements: [],
        omniCount: 0,
      },
    ]
  }
  if (!fitsFullyPolarized(input)) return []
  const inPlace = searchOmniInPlace(input)
  // Stage 1 can hit its iteration cap and miss a plan that needs no Omni.
  if (inPlace?.omniCount === 0) return [{ ...inPlace, stage: 1 }]
  const options = [searchWithRearrangement(input, false), inPlace].filter(
    (p) => p !== null,
  )
  if (options.length > 0) return options
  const both = searchWithRearrangement(input, true)
  return both ? [both] : []
}
