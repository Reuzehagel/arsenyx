import type { AlternateMod, SlotId } from "@arsenyx/shared/warframe/build-data"
import { isRivenMod } from "@arsenyx/shared/warframe/rivens"
import type { Mod, Polarity } from "@arsenyx/shared/warframe/types"
import { Pencil, Plus, X, type LucideIcon } from "lucide-react"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react"
import { createPortal } from "react-dom"

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  auraBonusForMod,
  effectiveDrainForMod,
  effectivePolarity,
  getMatchState,
} from "@/lib/build/calculations"
import type { ModSlotKind } from "@/lib/build/slot-id"
import { useModMarketHref } from "@/lib/queries/mod-tradable-query"
import { cn } from "@/lib/util/utils"
import { wikiUrl } from "@/lib/util/warframe-links"

import {
  buildSlotMarker,
  DROP_SLOT_ATTR,
  focusIfSlotFocused,
} from "./dom-attrs"
import {
  useIsAnyDragActive,
  useIsDragSourceSlot,
  useIsDropTarget,
  useIsDropTargetValid,
  useStartDrag,
} from "./drag-controller"
import { DetailLinks } from "./item-detail"
import {
  alternateSide,
  fitPairOnScreen,
  ModCard,
  type CardAlternate,
} from "./mod-card"
import {
  PolarityIcon,
  polarityName,
  PolarityPicker,
  PolarityTile,
} from "./polarity"
import { useRankHover } from "./rank-hover"

// Constructed once at module load (browser-only SPA). `.matches` reads live, so
// it still reflects an OS setting the user toggles mid-session — we just avoid
// allocating a fresh MediaQueryList on every drop in every slot.
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")

interface ModSlotProps {
  kind?: ModSlotKind
  /** Stable identifier for the slot — required for drag-and-drop. */
  slotId?: SlotId
  slotPolarity?: Polarity
  /**
   * Forma polarity. `undefined` → use innate. `"universal"` → explicitly
   * cleared (overrides innate). Any other value stamps that polarity.
   */
  formaPolarity?: Polarity
  mod?: Mod
  rank?: number
  /** Equipped mods from this mod's set (this one included). Drives the
   * active set-bonus tier + Umbral scaling on the expanded card. */
  setCount?: number
  /** Whether this slot is the current placement target. */
  selected?: boolean
  /** LClick: toggle select / open picker (fires for both empty and filled). */
  onClick?: () => void
  /** RClick: remove the placed mod. Only meaningful when `mod` is set. */
  onRemove?: () => void
  /** Apply a polarity (including `"universal"` to clear). */
  onPickPolarity?: (polarity: Polarity) => void
  /** Rank delta from `-` / `=` while the slot is hovered. */
  onRankChange?: (delta: number) => void
  /** Pencil-button handler, only rendered for riven mods. */
  onEditRiven?: () => void
  /** Show the slot's polarity instead of its mod; the caller passes no `mod`. */
  polarityView?: boolean
  /** Disables click/hover/remove/picker/rank-hotkey. */
  readOnly?: boolean
  /** Forward to ModCard — suppress the drain badge entirely. Used by
   * Plexus Battle/Tactical slots whose mods don't draw capacity. */
  hideDrain?: boolean
  /** The Slot's Alternate mod, drawn as a "shoulder" peeking out behind the
   *  Slot's mod. Display-only. */
  alternate?: AlternateMod
  /** "+ alt" toolbar button: open the picker in alternate mode. */
  onAddAlternate?: () => void
  /** ✕ on the shoulder card. */
  onRemoveAlternate?: () => void
}

const KIND_LABEL: Record<ModSlotKind, string> = {
  normal: "",
  aura: "Aura",
  exilus: "Exilus",
  stance: "Stance",
}

export function ModSlot({
  kind = "normal",
  slotId,
  slotPolarity,
  formaPolarity,
  mod,
  rank = 0,
  setCount = 0,
  selected,
  onClick,
  onRemove,
  onPickPolarity,
  onRankChange,
  onEditRiven,
  polarityView = false,
  readOnly = false,
  hideDrain = false,
  alternate,
  onAddAlternate,
  onRemoveAlternate,
}: ModSlotProps) {
  const effective = effectivePolarity(slotPolarity, formaPolarity)
  const [pickerOpen, setPickerOpen] = useState(false)
  // View-mode detail: clicking a placed mod pins its expanded card in place
  // (an interactive twin of the desktop hover-preview, so mobile sees the full
  // mod too) with the Wiki/Market links beneath it. Portaled at the slot's
  // viewport center so it escapes the grid's clipping and never spawns a
  // second card below the slot.
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailCenter, setDetailCenter] = useState<{
    x: number
    y: number
  } | null>(null)
  const triggerRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const rankHover = useRankHover()
  // Drag-and-drop subscriptions. `useIsDropTarget` / `useIsDragSourceSlot`
  // only flip when *this* slot is the over/source slot, so each slot
  // re-renders at most twice per drag (becoming over, leaving over).
  const startDrag = useStartDrag()
  const isOver = useIsDropTarget(slotId)
  const dropValid = useIsDropTargetValid()
  const isDragging = useIsDragSourceSlot(slotId)
  const isAnyDragging = useIsAnyDragActive()
  // Hover enter/leave is unbound mid-drag (pointer capture swallows it
  // anyway), so hand the `-`/`+` rank target over by hand: the source slot
  // lets go when the drag starts, the slot the drop lands on takes it.
  const wasOverRef = useRef(false)
  if (isAnyDragging) wasOverRef.current = isOver
  useEffect(() => {
    if (!rankHover || !slotId || readOnly) return
    if (isDragging) rankHover.clear({ kind: "mod", id: slotId })
    else if (!isAnyDragging && wasOverRef.current) {
      wasOverRef.current = false
      rankHover.set({ kind: "mod", id: slotId })
    }
  }, [isAnyDragging, isDragging, rankHover, slotId, readOnly])
  const canDrag = !readOnly && !!mod && !!slotId && kind !== "aura"
  // Drop settle (issue #188): when a mod lands, the card eases from 96% to
  // rest under a fading white wash. Played with WAAPI on refs rather than a
  // class or a React `key`: a second drop inside the 200ms window restarts it
  // (a class that is already on can't replay), no state flag can get stuck,
  // and ModCard is never remounted (it owns the hover-preview portal, and
  // remounting it under an open preview orphans that portal). Fires only when
  // the mod identity changes to a non-empty mod: placement and swap, never
  // initial load, rank-only changes or leaving the polarity view. Layout effect so the first painted
  // frame is already at 96%.
  const settleRef = useRef<HTMLDivElement>(null)
  const flashRef = useRef<HTMLDivElement>(null)
  const prevModName = useRef<string | null>(mod?.name ?? null)
  useLayoutEffect(() => {
    if (polarityView) return
    const name = mod?.name ?? null
    if (name === prevModName.current) return
    prevModName.current = name
    if (name == null || reducedMotionQuery.matches) return
    settleRef.current?.animate(
      [{ transform: "scale(0.96)" }, { transform: "none" }],
      { duration: 160, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    )
    flashRef.current?.animate([{ opacity: 0.2 }, { opacity: 0 }], {
      duration: 200,
      easing: "ease-out",
    })
  }, [mod?.name, polarityView])

  const onDragPointerDown = (e: PointerEvent) => {
    if (!canDrag || !startDrag || !mod || !slotId) return
    startDrag({ kind: "slot", slotId, mod, rank }, e)
  }
  // The picker can only be open while this slot is the selected one. Tying
  // open-state to `selected` lets arrow-key nav implicitly close the popover
  // on the previously-clicked slot without a separate close effect.
  const popoverOpen = pickerOpen && !!selected
  useEffect(() => {
    if (selected && !readOnly) focusIfSlotFocused(triggerRef.current)
  }, [selected, readOnly])
  // Deselecting (Escape, arrow keys, click-outside) closes the picker without
  // going through onOpenChange, so drop the latch too — otherwise the stale
  // `true` reopens it the next time this slot is selected.
  if (!selected && pickerOpen) setPickerOpen(false)

  // Rank hotkeys are owned by a single listener in editor-shell (hovered ??
  // selected). This slot only advertises itself as the hovered target while
  // the pointer is over it; the owner resolves which one `-`/`+` acts on, so a
  // selected slot and a separately hovered slot can't both rank at once.
  const canRank = !readOnly && !!mod && !!slotId && !!onRankChange

  const handleContextMenu = (e: MouseEvent) => {
    if (readOnly) return
    if (mod && onRemove) {
      e.preventDefault()
      onRemove()
    }
  }

  // Absent when slotId is missing so non-grid uses don't get a stray attr.
  const dropAttr = slotId ? { [DROP_SLOT_ATTR]: slotId } : undefined

  // In view mode the popover surfaces the mod detail (opened by click on a
  // filled slot); in edit mode it's the polarity picker. Keeping the open
  // state branched here means the trigger/content below just switch on
  // `readOnly`.
  const detailEnabled = readOnly && !!mod

  // Market link, gated on the compact non-tradable index (deduped across all
  // slots by React Query). Only fetched once a detail is actually opened —
  // not on every filled slot of every build view.
  const marketHref = useModMarketHref(mod, detailEnabled && detailOpen)

  // Shared by the in-slot card, the pinned detail card and the Alternate shown
  // beside them, so each reads its drain / polarity-match against this slot's
  // forma. Aura & stance slots contribute a bonus rather than draining capacity.
  const drainInSlot = (m: Mod, r: number) =>
    kind === "aura" || kind === "stance"
      ? auraBonusForMod(m, r, effective)
      : effectiveDrainForMod(m, r, effective)
  const cardDrain = mod ? drainInSlot(mod, rank) : undefined
  const cardMatch = mod ? getMatchState(mod.polarity, effective) : undefined
  const cardAlternate = alternate && {
    ...alternate,
    drainOverride: drainInSlot(alternate.mod, alternate.rank),
    matchState: getMatchState(alternate.mod.polarity, effective),
    hideDrain,
  }
  // A pinned card with an Alternate that has no room beside the slot (phones):
  // shrink the pair to the screen width and centre it instead.
  const pinFit =
    detailOpen &&
    detailCenter &&
    cardAlternate &&
    alternateSide(detailCenter.x) == null
      ? fitPairOnScreen()
      : null

  // Dismiss the pinned detail on outside click / Escape / scroll / resize. The
  // overlay is position:fixed at coords captured on open, so any scroll or
  // viewport resize (orientation change, zoom) would leave it detached from its
  // slot — close it rather than let it float. The trigger is excluded from the
  // outside-click check so a second click on the same slot toggles it shut via
  // onClick instead of being treated as an outside click (which would race).
  useEffect(() => {
    if (!detailOpen) return
    const onPointerDown = (e: globalThis.PointerEvent) => {
      const t = e.target as Node
      if (overlayRef.current?.contains(t) || triggerRef.current?.contains(t)) {
        return
      }
      setDetailOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Stop here so Escape only dismisses the detail, not an enclosing
        // dialog/popover that also listens for it.
        e.stopPropagation()
        setDetailOpen(false)
      }
    }
    const onReflow = () => setDetailOpen(false)
    document.addEventListener("pointerdown", onPointerDown, true)
    document.addEventListener("keydown", onKey)
    window.addEventListener("scroll", onReflow, {
      capture: true,
      passive: true,
    })
    window.addEventListener("resize", onReflow, { passive: true })
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true)
      document.removeEventListener("keydown", onKey)
      window.removeEventListener("scroll", onReflow, true)
      window.removeEventListener("resize", onReflow)
    }
  }, [detailOpen])

  const slotContent = polarityView
    ? effective
      ? `${polarityName(effective)} polarity`
      : "no polarity"
    : mod
      ? `${mod.name}, rank ${rank}`
      : "empty"

  return (
    <div className="relative" {...dropAttr}>
      <Popover open={popoverOpen} onOpenChange={setPickerOpen}>
        <PopoverTrigger
          nativeButton={false}
          // Roving tabindex: only the selected slot is a Tab stop; arrow keys
          // (window-scoped, see use-keyboard-nav.ts) move the selection and
          // focus follows it. The selected border is the focus indicator.
          render={
            <div
              ref={triggerRef}
              tabIndex={selected && !readOnly ? 0 : -1}
              aria-label={`${KIND_LABEL[kind] || "Mod"} slot: ${slotContent}`}
              aria-pressed={readOnly ? undefined : !!selected}
            />
          }
          {...buildSlotMarker}
          onClick={
            detailEnabled
              ? (e) => {
                  // Anchor on the same compact-card element the hover preview
                  // centers on (not the slot box, which is taller and offset
                  // by the hover overhang) so the pinned card lands pixel-for-
                  // pixel where the hover card does.
                  const host = e.currentTarget as HTMLElement
                  const anchor =
                    host.querySelector("[data-mod-compact]") ?? host
                  const r = anchor.getBoundingClientRect()
                  setDetailCenter({
                    x: r.left + r.width / 2,
                    y: r.top + r.height / 2,
                  })
                  setDetailOpen((o) => !o)
                }
              : readOnly
                ? undefined
                : onClick
          }
          onContextMenu={handleContextMenu}
          onPointerDown={canDrag ? onDragPointerDown : undefined}
          // Mod cards contain <img> elements which the browser starts a
          // native drag-and-drop on by default; suppress it so our
          // pointer-based drag controller owns the gesture.
          onDragStart={(e) => e.preventDefault()}
          // Register as the rank-hotkey target on hover. Suppressed during any
          // active drag so the ghost sweeping across slots doesn't reassign the
          // target. No-op when `rankHover` is absent (read-only viewer / embed).
          onMouseEnter={
            canRank && rankHover && !isAnyDragging
              ? () => rankHover.set({ kind: "mod", id: slotId! })
              : undefined
          }
          onMouseLeave={
            canRank && rankHover && !isAnyDragging
              ? () => rankHover.clear({ kind: "mod", id: slotId! })
              : undefined
          }
          className={cn(
            // Fixed 184×100 to match the underlying ModCard (mod-card-config.ts
            // DISPLAY_SIZE). The grid auto-rearranges its column count based on
            // the loadout wrap width — see mod-grid.tsx — so individual
            // slots stay a constant size and never need to shrink.
            "group relative flex h-[100px] w-[184px] flex-col items-center justify-center transition-colors",
            // `selected` is the single source of visual truth; suppress the
            // default focus ring so a clicked-then-arrowed-away slot doesn't
            // keep highlighting alongside the new selection.
            "outline-none",
            (!readOnly || detailEnabled) && "cursor-pointer",
            // Filled, draggable slots advertise grab affordance; the drag
            // overlay takes over once a real drag starts.
            !readOnly &&
              mod &&
              kind !== "aura" &&
              (isDragging ? "cursor-grabbing" : "cursor-grab"),
            // While this slot is the drag source, hide the mod card behind
            // a dashed "ghost" so it reads as a vacated slot (matches how
            // an empty slot looks). The drag overlay carries the real card.
            (!mod || isDragging) && "rounded-md border",
            (!mod || isDragging) &&
              !readOnly &&
              (selected && !isDragging
                ? "border-solid border-white/70"
                : "border-muted-foreground/10 hover:border-muted-foreground/25 border-dashed"),
            !mod && readOnly && "border-muted-foreground/10 border-dashed",
            polarityView &&
              (readOnly || !selected) &&
              "border-muted-foreground/25 border-solid",
            mod &&
              !isDragging &&
              selected &&
              !readOnly &&
              "rounded-md ring-2 ring-white/60",
            // Drop target: distinct from the white "selected" ring, and red when the drop
            // would be refused, so a release never silently does nothing.
            isOver &&
              !isDragging &&
              (dropValid
                ? "ring-primary bg-primary/10 rounded-md ring-2"
                : "ring-destructive/70 bg-destructive/10 rounded-md ring-2"),
          )}
        >
          {mod && !isDragging ? (
            <>
              {cardAlternate && (
                <AlternateShoulder
                  alternate={cardAlternate}
                  onRemove={readOnly ? undefined : onRemoveAlternate}
                  onHoverChange={
                    canRank && rankHover && !isAnyDragging
                      ? (over) =>
                          rankHover.set(
                            over
                              ? { kind: "alternate", id: slotId! }
                              : { kind: "mod", id: slotId! },
                          )
                      : undefined
                  }
                />
              )}
              {/* No `key` here on purpose — see the drop settle comment above. */}
              <div
                ref={settleRef}
                className={cn(
                  "relative z-10",
                  // The pinned detail is a twin of the hover preview, which
                  // fades the compact card out; with hover disabled while
                  // pinned, hide it here or it shows through the expanded
                  // card's translucent panel.
                  detailOpen && "opacity-0",
                )}
              >
                <ModCard
                  mod={mod}
                  rank={rank}
                  setCount={setCount}
                  disableHover={popoverOpen || detailOpen || isAnyDragging}
                  alternate={cardAlternate}
                  drainOverride={cardDrain}
                  matchState={cardMatch}
                  hideDrain={hideDrain}
                />
              </div>
              {/* White wash confirming the drop; rests invisible. */}
              <div
                ref={flashRef}
                className="pointer-events-none absolute inset-0 z-30 rounded-md bg-white opacity-0"
              />
              {!readOnly &&
                (onRemove ||
                  onAddAlternate ||
                  (isRivenMod(mod) && onEditRiven)) && (
                  // Touch (incl. tablets): always visible. Mouse: appear on slot
                  // hover (CSS group-hover, parent has `group`) or keyboard focus
                  // (focus-within), so we don't re-render the slot for a purely
                  // visual transition.
                  <div className="absolute -top-2 -right-2 z-30 flex flex-col items-end gap-1 pointer-fine:opacity-0 pointer-fine:transition-opacity pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100">
                    {onRemove && (
                      <SlotIconButton
                        icon={X}
                        label="Remove mod"
                        onClick={onRemove}
                      />
                    )}
                    {isRivenMod(mod) && onEditRiven && (
                      <SlotIconButton
                        icon={Pencil}
                        label="Edit riven stats"
                        onClick={onEditRiven}
                      />
                    )}
                    {onAddAlternate && (
                      <SlotIconButton
                        label={
                          alternate
                            ? "Change alternate mod"
                            : "Add alternate mod"
                        }
                        text={alternate ? "alt" : "+ alt"}
                        onClick={onAddAlternate}
                      />
                    )}
                  </div>
                )}
            </>
          ) : polarityView ? (
            <PolarityTile polarity={effective} kindLabel={KIND_LABEL[kind]} />
          ) : (
            <>
              {effective && (
                <PolarityIcon
                  polarity={effective}
                  className="absolute top-2 right-2 size-4 opacity-20"
                />
              )}
              <Plus className="text-muted-foreground/15 group-hover:text-muted-foreground/30 size-5 transition-colors" />
              {KIND_LABEL[kind] && (
                <span className="text-muted-foreground mt-1 font-mono text-[10px] tracking-wide uppercase">
                  {KIND_LABEL[kind]}
                </span>
              )}
            </>
          )}
        </PopoverTrigger>
        {!readOnly && onPickPolarity && (
          <PopoverContent className="w-auto">
            <PolarityPicker
              current={formaPolarity}
              onPick={(p) => {
                onPickPolarity(p)
                setPickerOpen(false)
              }}
            />
          </PopoverContent>
        )}
      </Popover>

      {/* Pinned in-place detail (view mode). Portaled at the slot's viewport
          center — like the hover preview but interactive — so the mod shows in
          its full expanded form (works on mobile, which has no hover) with the
          Wiki/Market links beneath it. No second card spawns below the slot. */}
      {mod &&
        detailOpen &&
        detailCenter &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={overlayRef}
            className="fixed z-50"
            style={{
              top: detailCenter.y,
              left: pinFit?.centerX ?? detailCenter.x,
              // Center only the card on the anchor (matching hover). The links
              // hang below via absolute positioning so they don't shift the
              // card's center.
              transform: `translate(-50%, -50%)${pinFit ? ` scale(${pinFit.scale})` : ""}`,
              filter: "drop-shadow(0 0 20px rgba(0,0,0,0.85))",
            }}
          >
            <ModCard
              mod={mod}
              rank={rank}
              setCount={setCount}
              alwaysExpanded
              alternate={cardAlternate}
              drainOverride={cardDrain}
              matchState={cardMatch}
              hideDrain={hideDrain}
            />
            <div className="absolute top-full left-1/2 mt-2 w-max -translate-x-1/2">
              <DetailLinks
                wikiHref={wikiUrl(mod.name)}
                marketHref={marketHref}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

/** How far the Alternate's card is offset behind the Slot's mod — the visible
 *  "shoulder" edge. */
const SHOULDER_OFFSET = { x: 14, y: -8 }

/**
 * The resting "shoulder": the Alternate's card sits behind the Slot's mod,
 * offset so a thin edge peeks out. Hover preview is disabled here: the edge is
 * too thin to aim at.
 */
function AlternateShoulder({
  alternate,
  onRemove,
  onHoverChange,
}: {
  alternate: CardAlternate
  onRemove?: () => void
  onHoverChange?: (over: boolean) => void
}) {
  return (
    <div
      data-alternate-shoulder
      aria-label={`Alternate: ${alternate.mod.name}`}
      className="absolute top-1/2 left-1/2 z-0"
      style={{
        transform: `translate(calc(-50% + ${SHOULDER_OFFSET.x}px), calc(-50% + ${SHOULDER_OFFSET.y}px))`,
      }}
      onMouseEnter={onHoverChange && (() => onHoverChange(true))}
      onMouseLeave={onHoverChange && (() => onHoverChange(false))}
    >
      <div className="brightness-75">
        <ModCard
          mod={alternate.mod}
          rank={alternate.rank}
          drainOverride={alternate.drainOverride}
          matchState={alternate.matchState}
          hideDrain={alternate.hideDrain}
          disableHover
        />
      </div>
      {onRemove && (
        <div className="absolute -top-3 right-10 pointer-fine:opacity-0 pointer-fine:transition-opacity pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100">
          <SlotIconButton
            icon={X}
            label="Remove alternate mod"
            onClick={onRemove}
          />
        </div>
      )}
    </div>
  )
}

/** Round slot-toolbar button: an `icon`, or a short `text` pill. */
function SlotIconButton({
  icon: Icon,
  text,
  label,
  onClick,
}: {
  icon?: LucideIcon
  text?: string
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={text ? label : undefined}
      onPointerDown={(e) => {
        // Stop the slot wrapper's pointerdown from arming a drag when
        // the user is pressing a toolbar button.
        e.stopPropagation()
      }}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={cn(
        "bg-background/80 text-muted-foreground hover:bg-accent hover:text-accent-foreground flex h-5 items-center justify-center rounded-full border",
        text ? "px-1.5 font-mono text-[10px] leading-none" : "w-5",
      )}
    >
      {Icon ? <Icon className="size-3" /> : text}
    </button>
  )
}
