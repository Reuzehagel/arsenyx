import {
  normalSlotId,
  type PlacedMod,
  type SlotId,
  slotIndex,
  slotKind,
} from "@arsenyx/shared/warframe/build-data"
import type { Polarity } from "@arsenyx/shared/warframe/types"

import {
  calculateCapacity,
  effectiveDrainForMod,
  effectivePolarity,
} from "@/lib/build/calculations"

import { elementOrdering, type PlacementRule } from "./element-order"
import type { IterBudget, SharedCapacityInput } from "./plan"

type Placed = Partial<Record<SlotId, PlacedMod>>

/** Outweighs the lesser half of a two-part cost (a build's drain and its
 *  move count both stay far below this). */
const MAJOR = 10_000

/** Weight of a mod sitting elsewhere than in the variants arranged before,
 *  against 1 for a mod that moved. */
const MISALIGNED = 20

/** Where earlier variants put each mod, by uniqueName. */
export type Anchors = Map<string, SlotId>

/**
 * Rearrange a variant's normal-slot mods to fit capacity under
 * `formaPolarities`, keeping its elemental combinations intact. Moves as few
 * mods as it can. Returns `placed` itself if it already fits, or `null` if no
 * arrangement does.
 *
 * With `anchors`, it prefers each mod's anchored slot over its current one,
 * so a variant that already fits may still be rearranged.
 *
 * Aura / exilus / stance and drain-exempt Plexus slots stay put.
 */
export function tryArrangeVariant(
  placed: Placed,
  shared: SharedCapacityInput,
  formaPolarities: Partial<Record<SlotId, Polarity>>,
  budget: IterBudget,
  anchors?: Anchors,
): Placed | null {
  if (budget.count++ > budget.cap) return null
  const cap = calculateCapacity({ ...shared, placed, formaPolarities })
  if (cap.used <= cap.max && !anchors?.size) return placed

  const { slots, mods, homes, pinned, drains, room, least, cache } = prepare(
    placed,
    shared,
    formaPolarities,
    budget,
  )
  if (least > room) return null
  if (mods.length === 0) return placed

  const drainOf = (assignment: number[]) =>
    assignment.reduce((sum, slot, m) => sum + drains[slot][m], 0)
  const moved = (slot: number, m: number) => {
    const anchor = anchors?.get(mods[m].mod.uniqueName)
    return (
      (slots[slot] === homes[m] ? 0 : 1) +
      (anchor && slots[slot] !== anchor ? MISALIGNED : 0)
    )
  }
  const leastDrain = drains.map((row, slot) =>
    row.map((drain, m) => drain * MAJOR + moved(slot, m)),
  )
  const fewestMoves = drains.map((row, slot) =>
    row.map((drain, m) => moved(slot, m) * MAJOR + drain),
  )

  const search = (costs: number[][], rule: PlacementRule) =>
    assign(costs, mods.length, budget, rule)

  let best: number[] | null = null
  let bestCost = Infinity
  cache.orderings ??= elementOrdering(mods, pinned)
  for (const rule of cache.orderings) {
    if (budget.count > budget.cap) break
    let found = search(leastDrain, rule)
    if (!found || drainOf(found) > room) continue
    const calmer = search(fewestMoves, rule)
    if (calmer && drainOf(calmer) <= room) found = calmer
    const total = found.reduce((sum, s, m) => sum + fewestMoves[s][m], 0)
    if (total < bestCost) {
      best = found
      bestCost = total
    }
  }
  if (!best) return null
  const out: Placed = { ...pinned }
  best.forEach((slot, m) => {
    out[slots[slot]] = mods[m]
  })
  return out
}

/** Whether some arrangement could fit if element order didn't matter. The
 *  answer is the same however the normal slots' polarities are dealt out. */
export function canEverFit(
  placed: Placed,
  shared: SharedCapacityInput,
  formaPolarities: Partial<Record<SlotId, Polarity>>,
  budget: IterBudget,
): boolean {
  budget.count++
  const { least, room } = prepare(placed, shared, formaPolarities, budget)
  return least <= room
}

/** What an arrangement costs in moved and misaligned mods. */
export function arrangementCost(
  before: Placed,
  after: Placed,
  anchors: Anchors,
): number {
  let cost = 0
  for (const [id, mod] of Object.entries(after)) {
    if (!mod || slotKind(id as SlotId) !== "normal") continue
    const name = mod.mod.uniqueName
    if (before[id as SlotId]?.mod.uniqueName !== name) cost += 1
    const anchor = anchors.get(name)
    if (anchor && anchor !== id) cost += MISALIGNED
  }
  return cost
}

function prepare(
  placed: Placed,
  shared: SharedCapacityInput,
  formaPolarities: Partial<Record<SlotId, Polarity>>,
  budget: IterBudget,
) {
  const cap = calculateCapacity({ ...shared, placed, formaPolarities })
  const slots: SlotId[] = []
  const mods: PlacedMod[] = []
  const homes: SlotId[] = []
  const pinned: Placed = { ...placed }
  for (let i = 0; i < shared.innates.normal.length; i++) {
    if (shared.normalSlotConsumesDrain?.[i] === false) continue
    const id = normalSlotId(i)
    slots.push(id)
    const mod = placed[id]
    if (!mod) continue
    mods.push(mod)
    homes.push(id)
    delete pinned[id]
  }

  const polarities = slots.map((id) =>
    effectivePolarity(
      shared.innates.normal[slotIndex(id)],
      formaPolarities[id],
    ),
  )
  const drains = polarities.map((polarity) =>
    mods.map((m) => effectiveDrainForMod(m.mod, m.rank, polarity)),
  )
  const currentDrain = homes.reduce(
    (sum, home, m) => sum + drains[slots.indexOf(home)][m],
    0,
  )
  const room = cap.max - (cap.used - currentDrain)

  // Ignoring element order only makes fitting easier, so this rejects most
  // forma combos before the per-order searches.
  let cache = budget.variants.get(placed)
  if (!cache) {
    cache = { leastDrain: new Map() }
    budget.variants.set(placed, cache)
  }
  const key = polarities
    .map((p) => p ?? "")
    .sort()
    .join()
  let least = cache.leastDrain.get(key)
  if (least === undefined) {
    const relaxed = assign(drains, mods.length, budget)
    least = relaxed
      ? relaxed.reduce((sum, slot, m) => sum + drains[slot][m], 0)
      : Infinity
    cache.leastDrain.set(key, least)
  }
  return { slots, mods, homes, pinned, drains, room, least, cache }
}

/**
 * Cheapest assignment of every mod to a distinct slot, as the slot per mod.
 * `slotCosts[slot][mod]` prices each pairing. Dynamic programming over (slot,
 * set of mods placed so far), filling slots in reading order so `rule` can
 * judge a mod by what comes before it.
 */
function assign(
  slotCosts: number[][],
  modCount: number,
  budget: IterBudget,
  rule?: PlacementRule,
): number[] | null {
  const slotCount = slotCosts.length
  budget.count += Math.ceil((slotCount << modCount) / 256)
  const size = 1 << modCount
  const masks = masksByModCount(modCount)
  const costs = new Float64Array(size).fill(Infinity)
  costs[0] = 0
  // choices[slot * size + mask]: the mod put in `slot` to reach `mask`, -1 for
  // none.
  const choices = new Int8Array(slotCount * size).fill(-1)
  for (let slot = 0; slot < slotCount; slot++) {
    const slotCost = slotCosts[slot]
    const row = slot * size
    // Skip sets too small for the slots after this one to complete.
    const fewest = Math.max(1, modCount - (slotCount - slot - 1))
    // Largest sets first: each reads sets one mod smaller, which must still
    // hold their cost from before this slot.
    for (let n = Math.min(modCount, slot + 1); n >= fewest; n--) {
      for (const mask of masks[n]) {
        let best = costs[mask]
        let choice = -1
        // High to low, so ties go to the last mod.
        for (let m = modCount - 1; m >= 0; m--) {
          const bit = 1 << m
          if (!(mask & bit)) continue
          const before = mask ^ bit
          if (rule && !(rule[before] & bit)) continue
          const total = costs[before] + slotCost[m]
          if (total >= best) continue
          best = total
          choice = m
        }
        costs[mask] = best
        choices[row + mask] = choice
      }
    }
  }
  let mask = size - 1
  if (costs[mask] === Infinity) return null
  const out = new Array<number>(modCount)
  for (let slot = slotCount - 1; slot >= 0; slot--) {
    const m = choices[slot * size + mask]
    if (m < 0) continue
    out[m] = slot
    mask ^= 1 << m
  }
  return out
}

const masksCache: number[][][] = []

/** Every set of `modCount` mods as a bitmask, grouped by how many it holds. */
function masksByModCount(modCount: number): number[][] {
  let masks = masksCache[modCount]
  if (!masks) {
    masks = Array.from({ length: modCount + 1 }, () => [])
    for (let mask = 0; mask < 1 << modCount; mask++) {
      let n = 0
      for (let rest = mask; rest; rest &= rest - 1) n++
      masks[n].push(mask)
    }
    masksCache[modCount] = masks
  }
  return masks
}

/** Lazy, so the caller can stop at the first hit without materializing the
 *  whole space. */
export function* combinationsOfK<T>(arr: T[], k: number): Generator<T[]> {
  if (k === 0) {
    yield []
    return
  }
  if (arr.length < k) return
  if (arr.length === k) {
    yield [...arr]
    return
  }
  const [head, ...tail] = arr
  for (const c of combinationsOfK(tail, k - 1)) yield [head, ...c]
  yield* combinationsOfK(tail, k)
}
