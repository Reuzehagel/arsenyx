import type { SlotId } from "@arsenyx/shared/warframe/build-data"

import { DROP_SLOT_ATTR } from "@/components/build-loadout/dom-attrs"
import { getVisibleSlots, type SlotLayout } from "@/lib/build/slot-order"
import { HOTKEYS, useHotkey } from "@/lib/hooks/hotkeys"

import { MOD_SEARCH_GRID_ATTR } from "./mod-search"
import type { BuildSlotsState } from "./use-build-slots"

export type Dir = "left" | "right" | "up" | "down"

export const DIR_BY_KEY: Record<string, Dir> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
}

interface DrawnSlot {
  id: SlotId
  /** Center, in pixels. */
  x: number
  y: number
}

/** The slots where the grid really put them: it wraps to the width it gets. */
function drawnSlots(): DrawnSlot[] {
  return Array.from(document.querySelectorAll(`[${DROP_SLOT_ATTR}]`), (el) => {
    const r = el.getBoundingClientRect()
    return {
      id: el.getAttribute(DROP_SLOT_ATTR) as SlotId,
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
    }
  })
}

/** The slot next to `current` in `dir`: along its row, or the nearest one in
 *  the next row up or down. `current` at an edge. */
export function nextSlot(
  slots: DrawnSlot[],
  current: SlotId,
  dir: Dir,
): SlotId {
  const from = slots.find((s) => s.id === current)
  if (!from) return current
  const [axis, sign] = (
    { left: ["x", -1], right: ["x", 1], up: ["y", -1], down: ["y", 1] } as const
  )[dir]
  const cross = axis === "x" ? "y" : "x"
  // 1px slack: zoomed layouts land on fractions.
  const ahead = slots.filter(
    (s) =>
      (s[axis] - from[axis]) * sign > 1 &&
      (axis === "y" || Math.abs(s.y - from.y) <= 1),
  )
  const step = Math.min(...ahead.map((s) => Math.abs(s[axis] - from[axis])))
  const nearest = ahead
    .filter((s) => Math.abs(s[axis] - from[axis]) <= step + 1)
    .sort(
      (a, b) =>
        Math.abs(a[cross] - from[cross]) - Math.abs(b[cross] - from[cross]),
    )
  return nearest[0]?.id ?? current
}

export function useSlotKeyboardNav({
  slots,
  layout,
}: {
  slots: Pick<BuildSlotsState, "selected" | "select" | "placed">
  layout: SlotLayout
}) {
  useHotkey(HOTKEYS.moveSlot, (e) => {
    const dir = DIR_BY_KEY[e.key]
    if (!dir) return
    // Mod-search grid has its own keyboard handling (Tab in, arrows cycle
    // matches, Enter places). Don't also move the editor slot selection.
    const t = e.target as HTMLElement | null
    if (t?.closest(`[${MOD_SEARCH_GRID_ATTR}]`)) return
    // First arrow press after a click-outside restores selection to the
    // top-left normal slot rather than jumping a direction from there.
    if (slots.selected === null) {
      slots.select("normal-0")
      return
    }
    const next = nextSlot(drawnSlots(), slots.selected, dir)
    if (next !== slots.selected) slots.select(next)
  })

  useHotkey(HOTKEYS.firstEmptySlot, (e) => {
    const t = e.target as HTMLElement | null
    if (t?.closest(`[${MOD_SEARCH_GRID_ATTR}]`)) return
    const list = getVisibleSlots(layout)
    const firstEmpty = list.find((id) => !slots.placed[id])
    if (firstEmpty && firstEmpty !== slots.selected) slots.select(firstEmpty)
  })
}
