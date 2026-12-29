import { clamp } from "@arsenyx/shared/util/math"
import type { PlacedArcane } from "@arsenyx/shared/warframe/build-data"
import type { Arcane } from "@arsenyx/shared/warframe/types"
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useMemo,
  useState,
} from "react"

import type { LiveLoadout } from "@/lib/build/loadout"
import { arcaneMaxRank } from "@/lib/build/ranks"

import { fieldSetter } from "./live-field"

export interface ArcaneSlotsState {
  placed: (PlacedArcane | null)[]
  usedNames: Set<string>
  selected: number | null
  placeAt: (index: number, arcane: Arcane) => void
  remove: (index: number) => void
  select: (index: number | null) => void
  setSelected: (index: number | null) => void
  setRank: (index: number, rank: number) => void
}

/** The arcane operations on the live loadout, plus the arcane cursor. */
export function useArcaneSlots(
  { arcanes: placed }: Pick<LiveLoadout, "arcanes">,
  setLive: Dispatch<SetStateAction<LiveLoadout>>,
): ArcaneSlotsState {
  const setPlaced = useMemo(() => fieldSetter(setLive, "arcanes"), [setLive])
  const [selected, setSelected] = useState<number | null>(null)

  const placeAt = useCallback(
    (index: number, arcane: Arcane) => {
      setPlaced((prev) => {
        if (prev.some((p) => p?.arcane.name === arcane.name)) return prev
        const next = [...prev]
        next[index] = { arcane, rank: arcaneMaxRank(arcane) }
        return next
      })
    },
    [setPlaced],
  )

  const remove = useCallback(
    (index: number) => {
      setPlaced((prev) => {
        if (!prev[index]) return prev
        const next = [...prev]
        next[index] = null
        return next
      })
    },
    [setPlaced],
  )

  const select = useCallback((index: number | null) => {
    setSelected((prev) => (prev === index ? null : index))
  }, [])

  const setRank = useCallback(
    (index: number, rank: number) => {
      setPlaced((prev) => {
        const cur = prev[index]
        if (!cur) return prev
        const clamped = clamp(rank, 0, arcaneMaxRank(cur.arcane))
        if (clamped === cur.rank) return prev
        const next = [...prev]
        next[index] = { ...cur, rank: clamped }
        return next
      })
    },
    [setPlaced],
  )

  const usedNames = useMemo(
    () =>
      new Set(
        placed.filter((p): p is PlacedArcane => !!p).map((p) => p.arcane.name),
      ),
    [placed],
  )

  return useMemo(
    () => ({
      placed,
      usedNames,
      selected,
      placeAt,
      remove,
      select,
      setSelected,
      setRank,
    }),
    [
      placed,
      usedNames,
      selected,
      placeAt,
      remove,
      select,
      setSelected,
      setRank,
    ],
  )
}
