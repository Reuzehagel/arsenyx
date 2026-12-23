import type { PlacedMod, SlotId } from "@arsenyx/shared/warframe/build-data"

import { placedModsInSlotOrder } from "@/lib/build/slot-order"
import { parseModStats } from "@/lib/stats/parser"
import { BASE_ELEMENTS, type DamageType } from "@/lib/stats/types"

/** For each bitmask of the mods already in earlier slots, the bitmask of mods
 *  that may go in the next slot. */
export type PlacementRule = Uint32Array

/** The base elements a mod adds, in the order the stat math reads them. */
function elementsOf(placed: PlacedMod): DamageType[] {
  const out = parseModStats(placed)
    .filter((s) => s.operation === "percent_add")
    .map((s) => s.type as DamageType)
    .filter((t) => BASE_ELEMENTS.includes(t))
  return [...new Set(out)]
}

/**
 * The placement rules that keep the elemental combinations of `mods` (listed
 * in slot order) unchanged; an arrangement is safe if it obeys any one of them.
 *
 * Elements combine in the order they first appear, and every two base elements
 * combine, so the result is that order cut into pairs. Swapping within a pair
 * or swapping whole pairs changes nothing; anything else does. A lone third
 * element therefore stays last, which also keeps innate elements combining as
 * before, since they resolve after mods.
 * https://wiki.warframe.com/w/Damage#Elemental_Damage_Combinations
 */
export function elementOrdering(
  mods: PlacedMod[],
  pinned: Partial<Record<SlotId, PlacedMod>>,
): PlacementRule[] {
  const elements = mods.map(elementsOf)
  const pinnedElements = [
    ...new Set(placedModsInSlotOrder(pinned).flatMap(elementsOf)),
  ]
  const current = [...new Set([...pinnedElements, ...elements.flat()])]
  const size = 1 << mods.length
  if (current.length <= 1) return [new Uint32Array(size).fill(size - 1)]

  return equivalentOrders(current)
    .filter((order) => pinnedElements.every((e, i) => order[i] === e))
    .map((order) =>
      Uint32Array.from({ length: size }, (_, before) => {
        const seen = new Set(pinnedElements)
        elements.forEach((es, m) => {
          if (before & (1 << m)) for (const e of es) seen.add(e)
        })
        let allowed = 0
        elements.forEach((es, m) => {
          let next = seen.size
          if (es.every((e) => seen.has(e) || order[next++] === e))
            allowed |= 1 << m
        })
        return allowed
      }),
    )
}

/** Every order of the (at most four) elements that pairs up like `order`. */
function equivalentOrders(order: DamageType[]): DamageType[][] {
  const [a, b, c, d] = order
  const first = [
    [a, b],
    [b, a],
  ]
  if (!c) return first
  if (!d) return first.map((pair) => [...pair, c])
  const second = [
    [c, d],
    [d, c],
  ]
  return first.flatMap((p) =>
    second.flatMap((q) => [
      [...p, ...q],
      [...q, ...p],
    ]),
  )
}
