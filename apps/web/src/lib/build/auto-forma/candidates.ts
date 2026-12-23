import {
  type ModSlotKind,
  type SlotId,
  slotKind,
} from "@arsenyx/shared/warframe/build-data"
import type { Polarity } from "@arsenyx/shared/warframe/types"

import { baseDrainForMod } from "@/lib/build/calculations"

import type { MultiVariantInput } from "./plan"

/** The formable slots worth planning for. An Exilus or Stance slot with no
 *  innate polarity and no mod in any variant is left out: polarizing it only
 *  widens the search. */
export function plannedSlots({
  formableSlots,
  innates,
  variantSlots,
}: MultiVariantInput): SlotId[] {
  return formableSlots.filter(
    (id) =>
      (id !== "exilus" && id !== "stance") ||
      innates[id] !== undefined ||
      variantSlots.some((placed) => placed[id]),
  )
}

// ─── Stage 1 candidates: per-slot polarity choices ─────────────────────────

type SlotCandidate = Polarity | "__none__"

interface SlotSpec {
  id: SlotId
  candidates: SlotCandidate[]
  /** Max single-variant base drain among mods placed in this slot. Used to
   * order slots heaviest-first so the search picks high-impact branches
   * before trivial ones. */
  weight: number
}

export function gatherSlotSpecs(input: MultiVariantInput): SlotSpec[] {
  // Collect distinct mod polarities placed in each slot across all variants,
  // plus the heaviest mod's drain for ordering.
  const slotPolarities = new Map<SlotId, Set<Polarity>>()
  const slotWeights = new Map<SlotId, number>()
  for (const placed of input.variantSlots) {
    for (const [rawId, mod] of Object.entries(placed)) {
      if (!mod) continue
      const id = rawId as SlotId
      const p = mod.mod.polarity
      if (p !== "any" && p !== "universal") {
        if (!slotPolarities.has(id)) slotPolarities.set(id, new Set())
        slotPolarities.get(id)!.add(p)
      }
      // Canonical drain (baseDrainForMod) so a riven — whose baseDrain is
      // already its max-rank value — isn't double-counted by adding rank again.
      // abs keeps this a magnitude for the heaviest-slot ordering below.
      const drain = Math.abs(baseDrainForMod(mod.mod, mod.rank))
      const prev = slotWeights.get(id) ?? 0
      if (drain > prev) slotWeights.set(id, drain)
    }
  }
  const specs: SlotSpec[] = []
  for (const [id, polSet] of slotPolarities) {
    if (!input.formableSlots.includes(id)) continue
    const current = input.formaPolarities[id]
    const candidates = new Set<SlotCandidate>()
    candidates.add(current ?? "__none__")
    for (const p of polSet) candidates.add(p)
    // Slots whose only candidate is the existing state contribute nothing —
    // skip them so the DFS doesn't waste a recursion level.
    if (candidates.size > 1) {
      specs.push({
        id,
        candidates: [...candidates],
        weight: slotWeights.get(id) ?? 0,
      })
    }
  }
  specs.sort((a, b) => b.weight - a.weight)
  return specs
}

export function applyCandidate(
  formaPolarities: Partial<Record<SlotId, Polarity>>,
  id: SlotId,
  cand: SlotCandidate,
): void {
  if (cand === "__none__") delete formaPolarities[id]
  else formaPolarities[id] = cand
}

// ─── Stage 2/3 candidates: per-kind polarity buckets ───────────────────────

type KindCandidates = Record<ModSlotKind, Polarity[]>

function gatherKindCandidates(
  input: MultiVariantInput,
  allowOmni: boolean,
): KindCandidates {
  const buckets: KindCandidates = {
    aura: [],
    exilus: [],
    stance: [],
    normal: [],
  }
  for (const placed of input.variantSlots) {
    for (const [rawId, mod] of Object.entries(placed)) {
      if (!mod) continue
      const p = mod.mod.polarity
      if (p === "any" || p === "universal") continue
      const bucket = buckets[slotKind(rawId as SlotId)]
      if (!bucket.includes(p)) bucket.push(p)
    }
  }
  if (allowOmni) for (const bucket of Object.values(buckets)) bucket.push("any")
  return buckets
}

export interface FormaSlotChoice {
  id: SlotId
  polarity: Polarity
}

/** Every way to add one regular (or Omni) forma. Mods move freely between
 *  normal slots, so any of those may take any normal mod's polarity. */
export function listFormaCandidates(
  input: MultiVariantInput,
  allowOmni: boolean,
): FormaSlotChoice[] {
  const buckets = gatherKindCandidates(input, allowOmni)
  return plannedSlots(input).flatMap((id) =>
    buckets[slotKind(id)]
      .filter((polarity) => input.formaPolarities[id] !== polarity)
      .map((polarity) => ({ id, polarity })),
  )
}

/** Forma choices that help with every mod left where it is: for each occupied
 *  slot, the polarities of the mods in it plus Omni Forma. */
export function listInPlaceCandidates(
  input: MultiVariantInput,
): FormaSlotChoice[] {
  const bySlot = new Map<SlotId, Set<Polarity>>()
  for (const placed of input.variantSlots) {
    for (const [rawId, mod] of Object.entries(placed)) {
      const id = rawId as SlotId
      if (!mod || !input.formableSlots.includes(id)) continue
      if (!bySlot.has(id)) bySlot.set(id, new Set())
      const p = mod.mod.polarity
      if (p !== "any" && p !== "universal") bySlot.get(id)!.add(p)
    }
  }
  return [...bySlot].flatMap(([id, polarities]) =>
    [...polarities, "any" as const]
      .filter((polarity) => input.formaPolarities[id] !== polarity)
      .map((polarity) => ({ id, polarity })),
  )
}
