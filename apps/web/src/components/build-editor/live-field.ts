import type { Dispatch, SetStateAction } from "react"

import type { LiveLoadout } from "@/lib/build/loadout"

/** A setter for one field of the live loadout. Setting the value it already
 *  has keeps the record itself, so undo and autosave see no edit. */
export function fieldSetter<K extends keyof LiveLoadout>(
  setLive: Dispatch<SetStateAction<LiveLoadout>>,
  key: K,
): Dispatch<SetStateAction<LiveLoadout[K]>> {
  return (next) =>
    setLive((prev) => {
      const value = typeof next === "function" ? next(prev[key]) : next
      return Object.is(value, prev[key]) ? prev : { ...prev, [key]: value }
    })
}
