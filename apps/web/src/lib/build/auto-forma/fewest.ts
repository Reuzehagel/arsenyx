import {
  type PlacedMod,
  type SlotId,
  slotKind,
} from "@arsenyx/shared/warframe/build-data"
import type { Polarity } from "@arsenyx/shared/warframe/types"

import {
  calculateCapacity,
  calculateFormaCount,
  effectivePolarity,
} from "../calculations"
import { innatePolarityForSlot } from "../polarities"
import {
  arrangementCost,
  canEverFit,
  tryArrangeVariant,
  type Anchors,
} from "./arrange"
import { plannedSlots } from "./candidates"
import {
  planFromSearchResult,
  type FewestFormaPlan,
  type IterBudget,
  type MultiVariantInput,
} from "./plan"

type Placed = Partial<Record<SlotId, PlacedMod>>
type FormaMap = Partial<Record<SlotId, Polarity>>
type Choice = Polarity | undefined

/** Search steps before settling for the best layout found so far. */
const SEARCH_CAP = 100_000

/** The same for each step of the least-Omni search, which has fewer layouts to
 *  try. */
const LEAST_OMNI_CAP = 15_000

/** Score per Omni or Umbra Forma: outweighs any number of misplaced mods. */
const RARE_FORMA = 100_000

const rareForma = (formaPolarities: FormaMap): number =>
  Object.values(formaPolarities).filter((p) => p === "any" || p === "umbra")
    .length

const rareInSet = ({ special, normal }: PolaritySet): number =>
  [...special, ...normal].filter((p) => p === "any" || p === "umbra").length

const BASE_LEVEL_CAP = 30

/** Kuva, Tenet and Coda weapons, Paracesis and Necramechs start at max rank 30
 *  and gain 2 per forma, up to 40 (wiki.warframe.com/w/Kuva_Weapons). */
function levelCapAfter(forma: number, maxLevelCap = BASE_LEVEL_CAP): number {
  return Math.min(maxLevelCap, BASE_LEVEL_CAP + 2 * forma)
}

/** Forma the current layout takes: its polarities, plus any more needed for
 *  the ranks its variants rely on. */
function formaNeeded(input: MultiVariantInput): number {
  let forma = calculateFormaCount(input)
  const fits = () =>
    input.variantSlots.every((placed) => {
      const cap = calculateCapacity({
        ...input,
        placed,
        maxLevelCap: levelCapAfter(forma, input.maxLevelCap),
      })
      return cap.used <= cap.max
    })
  while (
    levelCapAfter(forma, input.maxLevelCap) <
      (input.maxLevelCap ?? BASE_LEVEL_CAP) &&
    !fits()
  )
    forma++
  return forma
}

/** Which polarities the item ends up with, before the normal slots' ones are
 *  dealt out to particular slots. */
interface PolaritySet {
  special: Choice[]
  normal: Choice[]
}

/** How far a search may go, and what it has to beat. */
interface SearchLimits {
  maxForma: number
  /** At `maxForma` itself, a layout must hold fewer Omni and Umbra Forma than
   *  this. */
  rareAtMax: number
  /** The most Omni and Umbra polarities a layout may use. */
  maxAny: number
  maxUmbra: number
  /** Search steps to spend. */
  cap?: number
}

/**
 * Re-plan every slot's polarity from scratch, moving mods, for the fewest
 * forma that fit all variants. Among equals it prefers layouts that
 * keep shared mods in the same slot across variants, then ones that move fewer
 * mods. Elemental combinations never change.
 *
 * Null when it finds nothing cheaper than the current forma: fewer of them, or
 * as many with fewer Omni or Umbra Forma. Stance forma is a separate item and
 * stays as it is.
 *
 * On an item that ranks past 30, forma also raises its capacity (see
 * `levelCapAfter`), so the count covers the ranks the plan relies on.
 */
export function computeFewestFormaPlan(
  input: MultiVariantInput,
): FewestFormaPlan | null {
  const formaBefore = formaNeeded(input)
  const omniBefore = polarityCount(input, input.formaPolarities, "any")
  const rareBefore = rareForma(input.formaPolarities)
  const plan = searchFewest(input, {
    maxForma: formaBefore,
    rareAtMax: rareBefore,
    maxAny: omniBefore,
    maxUmbra: polarityCount(input, input.formaPolarities, "umbra"),
  })
  return (
    plan && {
      ...plan,
      before: { forma: formaBefore, rare: rareBefore, omni: omniBefore },
    }
  )
}

/**
 * One layout for variants that each have their own forma (`layouts`, one per
 * variant). When those are all the same it has to be cheaper, like
 * `computeFewestFormaPlan`; otherwise any layout that fits every variant will
 * do, and the plan has no `before`.
 */
export function computeSharedFormaPlan(
  input: MultiVariantInput,
  layouts: FormaMap[],
): FewestFormaPlan | null {
  if (sameLayout(input, layouts)) return computeFewestFormaPlan(input)
  return searchFewest(input, {
    maxForma: searchedSlots(input).ids.length,
    rareAtMax: Infinity,
    maxAny: mostOf(input, layouts, "any"),
    maxUmbra: mostOf(input, layouts, "umbra"),
  })
}

/**
 * What Reduce forma offers for variants with these `layouts`: the plan with the
 * fewest forma and, when one exists with fewer Omni Forma at the cost of more
 * forma, that one as `leastOmni`. When only the latter improves on the build,
 * it is the `plan`.
 */
export function computeReduceFormaPlans(
  input: MultiVariantInput,
  layouts: FormaMap[],
): { plan: FewestFormaPlan; leastOmni?: FewestFormaPlan } | null {
  const plan = computeSharedFormaPlan(input, layouts)
  const leastOmni = computeLeastOmniPlan(
    input,
    layouts,
    plan?.omniAfter ?? mostOf(input, layouts, "any"),
  )
  if (!plan) return leastOmni && { plan: leastOmni }
  if (!leastOmni) return { plan }
  // Its narrower search can also turn up a layout the first one ran out of
  // steps for.
  return leastOmni.formaAfter <= plan.formaAfter
    ? { plan: leastOmni }
    : { plan, leastOmni }
}

/** The layout with the least Omni Forma, however much regular forma it takes.
 *  Null when none has less than `omniToBeat`. */
function computeLeastOmniPlan(
  input: MultiVariantInput,
  layouts: FormaMap[],
  omniToBeat: number,
): FewestFormaPlan | null {
  for (let maxAny = 0; maxAny < omniToBeat; maxAny++) {
    const plan = searchFewest(input, {
      maxForma: searchedSlots(input).ids.length,
      rareAtMax: Infinity,
      maxAny,
      maxUmbra: mostOf(input, layouts, "umbra"),
      cap: LEAST_OMNI_CAP,
    })
    if (!plan) continue
    return {
      ...plan,
      goal: "omni",
      before: sameLayout(input, layouts)
        ? {
            forma: formaNeeded(input),
            rare: rareForma(input.formaPolarities),
            omni: polarityCount(input, input.formaPolarities, "any"),
          }
        : undefined,
    }
  }
  return null
}

/** Whether every one of `layouts` polarizes the slots like the input does. */
function sameLayout(input: MultiVariantInput, layouts: FormaMap[]): boolean {
  return searchedSlots(input).ids.every((id) => {
    const innate = innatePolarityForSlot(input.innates, id)
    const current = effectivePolarity(innate, input.formaPolarities[id])
    return layouts.every((l) => effectivePolarity(innate, l[id]) === current)
  })
}

/** The most slots any one of `layouts` gives `polarity`. */
const mostOf = (
  input: MultiVariantInput,
  layouts: FormaMap[],
  polarity: Polarity,
): number => Math.max(...layouts.map((l) => polarityCount(input, l, polarity)))

/** The slots a search re-plans; any other keeps its forma. Stance Forma is a
 *  separate item, so the stance slot isn't one of them. */
function searchedSlots(input: MultiVariantInput): {
  ids: SlotId[]
  specialIds: SlotId[]
} {
  const ids = plannedSlots(input).filter((id) => id !== "stance")
  return { ids, specialIds: ids.filter((id) => slotKind(id) !== "normal") }
}

/** How many of the searched slots have `polarity` under a layout. */
function polarityCount(
  input: MultiVariantInput,
  layout: FormaMap,
  polarity: Polarity,
): number {
  return searchedSlots(input).ids.filter(
    (id) =>
      effectivePolarity(
        innatePolarityForSlot(input.innates, id),
        layout[id],
      ) === polarity,
  ).length
}

function searchFewest(
  input: MultiVariantInput,
  limits: SearchLimits,
): FewestFormaPlan | null {
  const { innates } = input
  const { maxForma, rareAtMax } = limits
  const { ids, specialIds } = searchedSlots(input)

  // Slots outside the search keep their forma.
  const kept: FormaMap = {}
  for (const [id, polarity] of Object.entries(input.formaPolarities))
    if (!ids.includes(id as SlotId)) kept[id as SlotId] = polarity

  const layoutFor = (choices: Choice[]): FormaMap => {
    const out = { ...kept }
    ids.forEach((id, i) => {
      const innate = innatePolarityForSlot(innates, id)
      if (choices[i] !== innate) out[id] = choices[i] ?? "universal"
    })
    return out
  }

  const setKey = (choices: Choice[]) =>
    choices
      .map((p) => p ?? "")
      .sort()
      .join()
  const innateKey = setKey(ids.map((id) => innatePolarityForSlot(innates, id)))

  const byCount = new Map<number, PolaritySet[]>()
  for (const set of polaritySets(input, ids, specialIds, limits)) {
    const choices = [...set.special, ...set.normal]
    const count = calculateFormaCount({
      innates,
      formaPolarities: layoutFor(choices),
    })
    // The item's own polarities cost nothing where they are, and one forma in
    // any other order.
    for (const n of setKey(choices) === innateKey ? [0, 1] : [count]) {
      if (n > maxForma) continue
      const sets = byCount.get(n)
      if (sets) sets.push(set)
      else byCount.set(n, [set])
    }
  }

  const budget: IterBudget = {
    count: 0,
    cap: limits.cap ?? SEARCH_CAP,
    variants: new Map(),
  }
  for (let forma = 0; forma <= maxForma; forma++) {
    const maxLevelCap = levelCapAfter(forma, input.maxLevelCap)
    const ranked = { ...input, maxLevelCap }
    // More ranks give the cheaper layouts another chance.
    const rankedUp =
      forma > 0 && maxLevelCap > levelCapAfter(forma - 1, input.maxLevelCap)
    const sets = [...byCount]
      .filter(([count]) => (rankedUp ? count <= forma : count === forma))
      .sort(([a], [b]) => a - b)
      .flatMap(([, s]) => s)
      // Best kind first: the budget can run out before the rest is tried.
      .sort((a, b) => rareInSet(a) - rareInSet(b))
    let best: { formaPolarities: FormaMap; arrangements: Placed[] } | null =
      null
    let bestScore = Infinity
    for (const set of sets) {
      for (const normal of distinctOrders(set.normal)) {
        if (budget.count > budget.cap) break
        const formaPolarities = layoutFor([...set.special, ...normal])
        if (forma === 0 && calculateFormaCount({ innates, formaPolarities }))
          continue
        if (forma === maxForma && rareForma(formaPolarities) >= rareAtMax)
          continue
        const result = arrangeTogether(ranked, formaPolarities, budget)
        if (result === "never") break
        if (!result) continue
        const score = result.score + RARE_FORMA * rareForma(formaPolarities)
        if (score >= bestScore) continue
        best = { formaPolarities, arrangements: result.arrangements }
        bestScore = score
      }
    }
    if (!best) continue
    // Dealing the polarities out differently can cost a swap (see
    // calculateFormaCount), so count the layout that was actually chosen.
    const polarizing = calculateFormaCount({
      innates,
      formaPolarities: best.formaPolarities,
    })
    const formaAfter = Math.max(forma, polarizing)
    const final = best.formaPolarities
    if (
      formaAfter > maxForma ||
      (formaAfter === maxForma && rareForma(final) >= rareAtMax)
    )
      continue
    return {
      ...planFromSearchResult(input, "fewest", best),
      stage: "fewest",
      steps: ids.flatMap((id) => {
        const polarity = final[id] ?? innatePolarityForSlot(innates, id)
        return polarity && polarity !== "universal" ? [{ id, polarity }] : []
      }),
      formaAfter,
      rareAfter: rareForma(final),
      omniAfter: polarityCount(input, final, "any"),
      goal: "forma",
      formaForRank: formaAfter - polarizing,
      maxRank: levelCapAfter(formaAfter, input.maxLevelCap),
    }
  }
  return null
}

/** Every polarity set that could stay within `limits`. */
function* polaritySets(
  input: MultiVariantInput,
  ids: SlotId[],
  specialIds: SlotId[],
  { maxForma, maxAny, maxUmbra }: SearchLimits,
): Generator<PolaritySet> {
  const innate = ids
    .map((id) => innatePolarityForSlot(input.innates, id))
    .filter((p) => p !== undefined)
  const wanted = new Set<Polarity>(innate)
  for (const placed of input.variantSlots)
    for (const [id, mod] of Object.entries(placed))
      if (
        mod &&
        slotKind(id as SlotId) !== "stance" &&
        mod.mod.polarity !== "any" &&
        mod.mod.polarity !== "universal"
      )
        wanted.add(mod.mod.polarity)
  // Each polarity past the innate ones costs a forma.
  const maxPolarized = innate.length + maxForma
  if (maxAny > 0) wanted.add("any")
  const options: Choice[] = [undefined, ...wanted]
  const specialCount = specialIds.length

  function* extend(
    chosen: Choice[],
    from: number,
    polarized: number,
    any: number,
    umbra: number,
  ): Generator<PolaritySet> {
    if (chosen.length === ids.length) {
      yield {
        special: chosen.slice(0, specialCount),
        normal: chosen.slice(specialCount),
      }
      return
    }
    // Normal slots are interchangeable here, so pick theirs in option order.
    const start = chosen.length > specialCount ? from : 0
    for (let i = start; i < options.length; i++) {
      const p = polarized + (options[i] ? 1 : 0)
      const a = any + (options[i] === "any" ? 1 : 0)
      const u = umbra + (options[i] === "umbra" ? 1 : 0)
      if (p > maxPolarized || a > maxAny || u > maxUmbra) continue
      yield* extend([...chosen, options[i]], i, p, a, u)
    }
  }
  yield* extend([], 0, 0, 0, 0)
}

/** Arrange every variant under one layout, each lining up with the ones before
 *  it. `"never"` means no dealing-out of the same polarities can fit. */
function arrangeTogether(
  input: MultiVariantInput,
  formaPolarities: FormaMap,
  budget: IterBudget,
): { arrangements: Placed[]; score: number } | "never" | null {
  for (const placed of input.variantSlots)
    if (!canEverFit(placed, input, formaPolarities, budget)) return "never"
  const anchors: Anchors = new Map()
  const arrangements: Placed[] = []
  let score = 0
  for (const placed of input.variantSlots) {
    const arranged = tryArrangeVariant(
      placed,
      input,
      formaPolarities,
      budget,
      anchors,
    )
    if (!arranged) return null
    score += arrangementCost(placed, arranged, anchors)
    arrangements.push(arranged)
    for (const [id, mod] of Object.entries(arranged))
      if (
        mod &&
        slotKind(id as SlotId) === "normal" &&
        !anchors.has(mod.mod.uniqueName)
      )
        anchors.set(mod.mod.uniqueName, id as SlotId)
  }
  return { arrangements, score }
}

/** `items` in every distinct order. */
function* distinctOrders<T>(items: T[]): Generator<T[]> {
  if (items.length === 0) {
    yield []
    return
  }
  const tried = new Set<T>()
  for (let i = 0; i < items.length; i++) {
    if (tried.has(items[i])) continue
    tried.add(items[i])
    const rest = [...items.slice(0, i), ...items.slice(i + 1)]
    for (const order of distinctOrders(rest)) yield [items[i], ...order]
  }
}
