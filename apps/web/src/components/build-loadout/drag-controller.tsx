import type { SlotId } from "@arsenyx/shared/warframe/build-data"
import type { Mod } from "@arsenyx/shared/warframe/types"
import {
  createContext,
  useContext,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"

import { canPlaceIn } from "@/lib/build/slot-kind"

import { DROP_SLOT_ATTR } from "./dom-attrs"
import { DragGhost } from "./drag-ghost"
import { ModCard } from "./mod-card"
import { useDragGesture } from "./use-drag-gesture"

// The editor's drag layer. ~200 pool cards can be dragged, so sources only
// register an `onPointerDown` and never subscribe to drag state; the slots
// subscribe through the narrow contexts below. The drop target is the slot
// under the cursor.

const SOURCE_CLASS = "is-drag-source"

type Source =
  | { kind: "pool"; mod: Mod }
  | { kind: "slot"; slotId: SlotId; mod: Mod; rank: number }

type StartFn = (source: Source, e: ReactPointerEvent) => void

const StartContext = createContext<StartFn | null>(null)
const TargetContext = createContext<SlotId | null>(null)
/** Whether a drop on the current target would actually do something. */
const TargetValidContext = createContext<boolean>(false)
const SourceSlotContext = createContext<SlotId | null>(null)
const DraggingContext = createContext<boolean>(false)

/** The slot operations a drop commits through (the editor's slot hook). */
interface DropTargetSlots {
  placed: Partial<Record<SlotId, { mod: Mod }>>
  usedNames: Set<string>
  swap: (from: SlotId, to: SlotId) => void
}

/** The one rule for whether a drop lands. Also drives the target's
 *  valid/invalid highlight, so what the slot shows is what the drop does. */
function canDrop(s: DropTargetSlots, source: Source, target: SlotId): boolean {
  if (!canPlaceIn(source.mod, target)) return false
  const existing = s.placed[target]
  if (source.kind === "pool") {
    return (
      existing?.mod.name !== source.mod.name &&
      !s.usedNames.has(source.mod.name)
    )
  }
  if (source.slotId === target) return false
  // A swap also has to fit the displaced mod back into the source slot.
  return !existing || canPlaceIn(existing.mod, source.slotId)
}

export function DragController({
  slots,
  onPoolDrop,
  children,
}: {
  slots: DropTargetSlots
  /** A card of the mod list landed on a slot. */
  onPoolDrop: (id: SlotId, mod: Mod) => void
  children: ReactNode
}) {
  const { startDrag, activeSource, target, ghostRef } = useDragGesture<
    Source,
    SlotId
  >({
    sourceClass: SOURCE_CLASS,
    findTargetAt: (x, y) => {
      const el = document.elementFromPoint(x, y)
      if (!el) return null
      const slot = (el as Element).closest(`[${DROP_SLOT_ATTR}]`)
      return slot
        ? ((slot.getAttribute(DROP_SLOT_ATTR) ?? null) as SlotId | null)
        : null
    },
    onCommit: (source, targetSlot) => {
      if (!canDrop(slots, source, targetSlot)) return
      if (source.kind === "pool") onPoolDrop(targetSlot, source.mod)
      else slots.swap(source.slotId, targetSlot)
    },
  })
  const targetValid =
    activeSource != null && target != null
      ? canDrop(slots, activeSource, target)
      : false

  const activeSourceSlot =
    activeSource?.kind === "slot" ? activeSource.slotId : null
  const isAnyDragging = activeSource != null

  return (
    <StartContext.Provider value={startDrag}>
      <DraggingContext.Provider value={isAnyDragging}>
        <SourceSlotContext.Provider value={activeSourceSlot}>
          <TargetContext.Provider value={target}>
            <TargetValidContext.Provider value={targetValid}>
              {children}
              {activeSource && (
                <DragGhost ghostRef={ghostRef}>
                  <ModCard
                    mod={activeSource.mod}
                    rank={
                      activeSource.kind === "slot"
                        ? activeSource.rank
                        : undefined
                    }
                    disableHover
                  />
                </DragGhost>
              )}
            </TargetValidContext.Provider>
          </TargetContext.Provider>
        </SourceSlotContext.Provider>
      </DraggingContext.Provider>
    </StartContext.Provider>
  )
}

/** Subscribe a source element to drag start. Returns `null` outside a controller. */
export function useStartDrag() {
  return useContext(StartContext)
}

export function useIsDropTarget(slotId: SlotId | undefined): boolean {
  const target = useContext(TargetContext)
  return slotId != null && target === slotId
}

/** True when the slot is the current drop target and the drop would land. */
export function useIsDropTargetValid(): boolean {
  return useContext(TargetValidContext)
}

export function useIsDragSourceSlot(slotId: SlotId | undefined): boolean {
  const source = useContext(SourceSlotContext)
  return slotId != null && source === slotId
}

export function useIsAnyDragActive(): boolean {
  return useContext(DraggingContext)
}
