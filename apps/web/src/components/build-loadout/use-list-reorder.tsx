import {
  type DragEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  useId,
} from "react"

import { cn } from "@/lib/util/utils"

import { DragGhost } from "./drag-ghost"
import { useDragGesture } from "./use-drag-gesture"

const LIST_ATTR = "data-reorder-list"
const INDEX_ATTR = "data-reorder-index"

/** Drag to reorder a list: spread `rowProps(i)` on each row and render
 *  `ghost`. */
export function useListReorder<T>({
  items,
  onReorder,
  renderGhost,
  ghostClassName,
  targetClassName,
}: {
  items: readonly T[]
  onReorder: (next: T[]) => void
  renderGhost: (item: T) => ReactNode
  ghostClassName: string
  /** Marks the row the dragged one would land on. */
  targetClassName: string
}): {
  ghost: ReactElement | null
  rowProps: (index: number) => Record<string, unknown>
} {
  const listId = useId()
  const { startDrag, activeSource, target, ghostRef } = useDragGesture<
    { index: number; item: T },
    number
  >({
    sourceClass: "opacity-30",
    findTargetAt: (x, y) => {
      const row = document
        .elementFromPoint(x, y)
        ?.closest(`[${LIST_ATTR}="${listId}"]`)
      return row ? Number(row.getAttribute(INDEX_ATTR)) : null
    },
    onCommit: (from, to) => {
      if (to === from.index) return
      const next = [...items]
      const [moved] = next.splice(from.index, 1)
      next.splice(to, 0, moved)
      onReorder(next)
    },
  })

  return {
    ghost: activeSource && (
      <DragGhost ghostRef={ghostRef} className={ghostClassName}>
        {renderGhost(activeSource.item)}
      </DragGhost>
    ),
    rowProps: (index) => ({
      [LIST_ATTR]: listId,
      [INDEX_ATTR]: index,
      className: cn(
        "cursor-grab select-none",
        activeSource &&
          target === index &&
          target !== activeSource.index &&
          targetClassName,
      ),
      onPointerDown: (e: PointerEvent<HTMLElement>) =>
        startDrag({ index, item: items[index] }, e),
      // Images in a row would otherwise start the browser's own drag.
      onDragStart: (e: DragEvent<HTMLElement>) => e.preventDefault(),
    }),
  }
}
