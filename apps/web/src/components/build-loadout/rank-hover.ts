import type { SlotId } from "@arsenyx/shared/warframe/build-data"
import { createContext, useContext } from "react"

/**
 * The placed card under the pointer. The editor shell has the one `-`/`+`
 * listener and ranks `hovered ?? selected`, so a selected slot and a separately
 * hovered one can't both rank on one press.
 */
export type RankHoverTarget =
  | { kind: "mod"; id: SlotId }
  | { kind: "alternate"; id: SlotId }
  | { kind: "arcane"; index: number }

export interface RankHoverApi {
  /** Mark this card as the hovered rank target (called on pointer-enter). */
  set: (target: RankHoverTarget) => void
  /**
   * Clear the hovered target, but only if `target` is still the current one.
   * Guards against a late leave from a card the pointer already moved off of
   * (enter B → leave A ordering) wiping B's registration.
   */
  clear: (target: RankHoverTarget) => void
}

export function rankTargetsEqual(
  a: RankHoverTarget,
  b: RankHoverTarget,
): boolean {
  if (a.kind === "mod" && b.kind === "mod") return a.id === b.id
  if (a.kind === "alternate" && b.kind === "alternate") return a.id === b.id
  if (a.kind === "arcane" && b.kind === "arcane") return a.index === b.index
  return false
}

// null outside the editor: the read-only viewer / embed never provide it, so
// the hover wiring in ModSlot / ArcaneCard degrades to a no-op there.
const RankHoverContext = createContext<RankHoverApi | null>(null)

export const RankHoverProvider = RankHoverContext.Provider

export function useRankHover(): RankHoverApi | null {
  return useContext(RankHoverContext)
}
