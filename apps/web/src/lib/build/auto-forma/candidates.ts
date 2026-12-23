import {
  auraSlotId,
  normalSlotId,
  type SlotId,
} from "@arsenyx/shared/warframe/build-data"
import type { Polarity } from "@arsenyx/shared/warframe/types"

import { baseDrainForMod } from "@/lib/build/calculations"

import { slotIndex, slotKind } from "../slot-id"
import type { MultiVariantInput } from "./plan"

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
  // Heaviest first.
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

interface KindCandidates {
  aura: Polarity[]
  exilus: Polarity[]
  stance: Polarity[]
  normal: Polarity[]
}

export function gatherKindCandidates(
  input: MultiVariantInput,
  allowOmni: boolean,
): KindCandidates {
  const buckets: KindCandidates = {
    aura: [],
    exilus: [],
    stance: [],
    normal: [],
  }
  const seen: { [K in keyof KindCandidates]: Set<Polarity> } = {
    aura: new Set(),
    exilus: new Set(),
    stance: new Set(),
    normal: new Set(),
  }
  for (const placed of input.variantSlots) {
    for (const [rawId, mod] of Object.entries(placed)) {
      if (!mod) continue
      const p = mod.mod.polarity
      if (p === "any" || p === "universal") continue
      const kind = slotKind(rawId as SlotId)
      if (!seen[kind].has(p)) {
        seen[kind].add(p)
        buckets[kind].push(p)
      }
    }
  }
  if (allowOmni) {
    for (const k of ["aura", "exilus", "stance", "normal"] as const) {
      buckets[k].push("any")
    }
  }
  return buckets
}

export interface FormaSlotChoice {
  id: SlotId
  polarity: Polarity
}

// Exported for unit testing: the locked-stance guard below changes the
// candidate list, not the planner's final output (calculateCapacity ignores
// `formaPolarities.stance` under `lockedStance`), so it can't be asserted
// through the public plan API — pin it directly.
export function listFormaCandidates(
  input: MultiVariantInput,
  buckets: KindCandidates,
): FormaSlotChoice[] {
  // Per slot, the polarity choices that could plausibly help. Skip slots
  // whose effective polarity is already covered by the variant's mod in
  // every variant — they don't need forma. (Stage 2's broader candidate
  // set means we include more slots than stage 1 did, since rearrangement
  // can route any normal-eligible mod through any normal slot.)
  const out: FormaSlotChoice[] = []
  for (let i = 0; i < input.innates.aura.length; i++) {
    const id = auraSlotId(i)
    for (const p of buckets.aura) {
      if (input.formaPolarities[id] === p) continue
      out.push({ id, polarity: p })
    }
  }
  if (input.innates.exilus !== undefined || hasExilusSlotLike(input)) {
    for (const p of buckets.exilus) {
      if (input.formaPolarities.exilus === p) continue
      out.push({ id: "exilus", polarity: p })
    }
  }
  // A locked exalted stance sets `innates.stance`, but its slot can't be
  // forma'd — `calculateCapacity` ignores `formaPolarities.stance` when
  // `lockedStance` is set — so a stance-forma candidate can never change
  // feasibility. Skip it: leaving it in only wastes search budget (and could
  // surface a non-applicable "forma the stance slot" / Omni step).
  if (
    !input.lockedStance &&
    (input.innates.stance !== undefined || hasStanceSlotLike(input))
  ) {
    for (const p of buckets.stance) {
      if (input.formaPolarities.stance === p) continue
      out.push({ id: "stance", polarity: p })
    }
  }
  for (let i = 0; i < input.innates.normal.length; i++) {
    if (input.normalSlotConsumesDrain?.[i] === false) continue
    const id = normalSlotId(i)
    for (const p of buckets.normal) {
      if (input.formaPolarities[id] === p) continue
      out.push({ id, polarity: p })
    }
  }
  return out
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
      if (!mod || (id === "stance" && input.lockedStance)) continue
      if (
        slotKind(id) === "normal" &&
        input.normalSlotConsumesDrain?.[slotIndex(id)] === false
      )
        continue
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

/** True iff any variant has a mod in the exilus slot. (Innate polarity
 * info doesn't propagate item type, but the presence of a mod confirms
 * the slot is available.) */
function hasExilusSlotLike(input: MultiVariantInput): boolean {
  for (const placed of input.variantSlots) {
    if (placed.exilus) return true
  }
  return false
}
function hasStanceSlotLike(input: MultiVariantInput): boolean {
  for (const placed of input.variantSlots) {
    if (placed.stance) return true
  }
  return false
}
