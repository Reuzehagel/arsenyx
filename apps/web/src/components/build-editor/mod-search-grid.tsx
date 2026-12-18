import { CANONICAL_POLARITIES } from "@arsenyx/shared/warframe/polarities"
import { isRivenMod } from "@arsenyx/shared/warframe/rivens"
import type { Mod } from "@arsenyx/shared/warframe/types"
import { Search, X } from "lucide-react"
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react"

import { BUILD_SLOT_ATTR } from "@/components/build-loadout/dom-attrs"
import { useStartDrag } from "@/components/build-loadout/drag-controller"
import { ModCard } from "@/components/build-loadout/mod-card"
import { openReportDialog } from "@/components/report-dialog"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { ModSlotKind } from "@/lib/build/slot-id"
import { HOTKEYS, useHotkey } from "@/lib/hooks/hotkeys"
import {
  BASE_ELEMENTS,
  DAMAGE_TYPE_COLORS,
  type DamageType,
  ELEMENTAL_COMBINATIONS,
} from "@/lib/stats/types"
import { capitalize, cn } from "@/lib/util/utils"

import {
  isActionable,
  MOD_SEARCH_GRID_ATTR,
  searchMods,
  slotKindPredicate,
} from "./mod-search"
import { DIR_BY_KEY, type Dir } from "./use-keyboard-nav"

const SORT_OPTIONS = ["Drain", "Name", "Rarity"] as const
const RARITY_OPTIONS = [
  "All",
  "Common",
  "Uncommon",
  "Rare",
  "Legendary",
] as const
const POLARITY_OPTIONS = ["All", ...CANONICAL_POLARITIES] as const
// PvE is the default — Conclave (PvP) mods are flagged with `isConclave`
// at build time (see scripts/build/merge-mods.ts) and hidden unless the
// user explicitly opts into the Conclave view.
const GAME_MODE_OPTIONS = ["PvE", "Conclave"] as const

type SortOption = (typeof SORT_OPTIONS)[number]
type RarityFilter = (typeof RARITY_OPTIONS)[number]
type PolarityFilter = (typeof POLARITY_OPTIONS)[number]
type GameModeFilter = (typeof GAME_MODE_OPTIONS)[number]

const RARITY_ORDER: Record<Exclude<RarityFilter, "All">, number> = {
  Common: 0,
  Uncommon: 1,
  Rare: 2,
  Legendary: 3,
}

const HTML_TAG_PATTERN = /<[^>]+>/g

const UNCOMBINED_TAG_TO_COMBINED: ReadonlyArray<readonly [string, string[]]> =
  Object.entries(DAMAGE_TYPE_COLORS).flatMap(([tag, element]) => {
    if (!BASE_ELEMENTS.includes(element)) return []
    const combos = BASE_ELEMENTS.filter((other) => other !== element)
      .map((other) => ELEMENTAL_COMBINATIONS[`${element}+${other}`])
      .filter((c): c is DamageType => Boolean(c))
    return [[tag, [...new Set(combos)]] as const]
  })

// Community shorthand for common attributes — "cc" surfaces critical chance
// mods, etc. Phrases match the lowercased plain-text stat lines, so the
// canonical form (e.g. "critical chance") is already searchable on its own;
// these aliases only add what isn't a substring of the phrase itself.
const STAT_ALIASES: ReadonlyArray<readonly [string, string[]]> = [
  ["critical chance", ["cc"]],
  ["critical damage", ["cd"]],
  ["status chance", ["sc"]],
  ["status duration", ["sd"]],
  ["multishot", ["ms"]],
  ["punch through", ["pt"]],
  ["fire rate", ["fr"]],
  ["reload speed", ["rs"]],
  ["health", ["hp"]],
]

function getSearchable(mod: Mod): string {
  const name = mod.name.toLowerCase()
  const desc = mod.description?.toLowerCase() ?? ""
  // Mod target metadata: `compatName` is the weapon class ("Rifle",
  // "Shotgun", "Polearm") and `type` is the slot category ("Primary Mod",
  // "Stance"). Both are what users actually type — see issue #160.
  const target = `${mod.compatName ?? ""} ${mod.type ?? ""}`.toLowerCase()
  const rawStats = mod.levelStats?.[mod.levelStats.length - 1]?.stats ?? []
  const combined = new Set<string>()
  for (const stat of rawStats) {
    for (const [tag, combos] of UNCOMBINED_TAG_TO_COMBINED) {
      if (stat.includes(tag)) for (const c of combos) combined.add(c)
    }
  }
  const stats = rawStats
    .map((s) => s.replace(HTML_TAG_PATTERN, ""))
    .join(" ")
    .toLowerCase()
  const aliases = new Set<string>()
  for (const [phrase, shorts] of STAT_ALIASES) {
    if (stats.includes(phrase)) for (const s of shorts) aliases.add(s)
  }
  const combinedStr = combined.size > 0 ? ` ${[...combined].join(" ")}` : ""
  const aliasStr = aliases.size > 0 ? ` ${[...aliases].join(" ")}` : ""
  return `${name} ${desc} ${target} ${stats}${combinedStr}${aliasStr}`
}

interface FilterSelectProps<T extends string> {
  value: T
  onChange: (v: T) => void
  options: readonly T[]
  labelFor?: (v: T) => string
  /** Required — these selects have no visible label, so without it a screen
   *  reader announces four unnamed dropdowns in a row. */
  label: string
}

function FilterSelect<T extends string>({
  value,
  onChange,
  options,
  labelFor,
  label,
}: FilterSelectProps<T>) {
  const items = options.map((o) => ({
    label: labelFor ? labelFor(o) : o,
    value: o,
  }))
  return (
    <Select items={items} value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger className="w-full sm:w-36" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {labelFor ? labelFor(o) : o}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

interface ModSearchGridProps {
  mods: Mod[]
  usedModNames?: Set<string>
  /** uniqueNames of mods that are mutually exclusive with one already
   *  equipped (e.g. a second Serration variant). Dimmed and non-selectable,
   *  like used mods, but with a distinct tooltip. */
  conflictUniqueNames?: Set<string>
  /** Returns false when the mod couldn't be placed; the query is then kept. */
  onSelect?: (mod: Mod) => boolean | void
  /**
   * When set, mods incompatible with this slot kind are dimmed (aura-only for
   * the aura slot, exilus/utility-only for exilus). `"normal"` or undefined
   * disables the kind filter.
   */
  selectedSlotKind?: ModSlotKind
}

const SLOT_KIND_REASON: Record<"aura" | "stance" | "exilus", string> = {
  aura: "Only aura mods fit the aura slot",
  stance: "Only stance mods fit the stance slot",
  exilus: "Only exilus mods fit the exilus slot",
}

// Why a card is dimmed, for the hover tooltip. Returns null for a normal match
// and — deliberately — for a card dimmed only because it doesn't match the
// search query: that's the user's own filter, so it needs no explanation.
// "Already equipped" wins over the slot-kind reason; it's the more actionable
// thing to tell someone hunting for a mod they can't find. A conflict (a
// mutually-exclusive variant of an equipped mod) wins over the slot-kind
// reason too, but ranks below "already equipped".
function incompatibilityReason(
  mod: Mod,
  kind: ModSlotKind | undefined,
  isUsed: boolean,
  isConflict: boolean,
): string | null {
  if (isUsed) return "Already equipped in this build"
  if (isConflict) return "Conflicts with an equipped mod"
  if (!kind || kind === "normal") return null
  const pred = slotKindPredicate(kind)
  return pred && !pred(mod) ? SLOT_KIND_REASON[kind] : null
}

export function ModSearchGrid({
  mods,
  usedModNames,
  conflictUniqueNames,
  onSelect,
  selectedSlotKind,
}: ModSearchGridProps) {
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query)
  const [sort, setSort] = useState<SortOption>("Drain")
  const [rarity, setRarity] = useState<RarityFilter>("All")
  const [polarity, setPolarity] = useState<PolarityFilter>("All")
  const [gameMode, setGameMode] = useState<GameModeFilter>("PvE")
  const searchRef = useRef<HTMLInputElement>(null)
  const cardRefs = useRef<Map<string, HTMLDivElement | null>>(new Map())

  const focusInput = useCallback(() => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }, [])

  useHotkey(HOTKEYS.modSearch, focusInput)

  // Stable ordering: computed from `mods` + `sort` only. Filters dim instead
  // of remove, so positions don't shift when search/rarity/polarity narrow
  // the view — mirrors how the in-game arsenal keeps mods in place.
  const ordered = useMemo(() => {
    // Rivens always pin to the front — they're a special action, not a
    // regular mod, and sorting them by drain/rarity buries them.
    const rivens = mods.filter(isRivenMod)
    const copy = mods.filter((m) => !isRivenMod(m))
    switch (sort) {
      case "Name":
        copy.sort((a, b) => a.name.localeCompare(b.name))
        break
      case "Drain": {
        const maxDrain = (m: (typeof mods)[number]) =>
          (m.baseDrain ?? 0) + (m.fusionLimit ?? 0)
        copy.sort(
          (a, b) => maxDrain(b) - maxDrain(a) || a.name.localeCompare(b.name),
        )
        break
      }
      case "Rarity":
        copy.sort(
          (a, b) =>
            (RARITY_ORDER[a.rarity as Exclude<RarityFilter, "All">] ?? 99) -
              (RARITY_ORDER[b.rarity as Exclude<RarityFilter, "All">] ?? 99) ||
            a.name.localeCompare(b.name),
        )
        break
    }
    return [...rivens, ...copy]
  }, [mods, sort])

  const searchIndex = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of mods) map.set(m.uniqueName, getSearchable(m))
    return map
  }, [mods])

  // Two-tier model:
  //   1. Hard filters remove mods from the grid entirely. Game mode (PvE
  //      hides Conclave / Conclave shows only Conclave), rarity, and
  //      polarity all narrow the visible set — picking "Madurai" should
  //      not leave the user staring at a wall of dimmed Vazarin tiles.
  //   2. Soft filters (search query, slot-kind target) keep all tiles
  //      visible but float matches to the front and dim non-matches, so
  //      typing a partial query doesn't strand the user mid-grid if they
  //      mistype.
  const hardFiltered = useMemo(() => {
    const wantConclave = gameMode === "Conclave"
    return ordered.filter((m) => {
      if (wantConclave ? !m.isConclave : m.isConclave) return false
      if (rarity !== "All" && m.rarity !== rarity) return false
      if (polarity !== "All" && m.polarity !== polarity) return false
      return true
    })
  }, [ordered, gameMode, rarity, polarity])

  const { displayed, matches } = useMemo(
    () =>
      searchMods(hardFiltered, deferredQuery, searchIndex, selectedSlotKind),
    [hardFiltered, deferredQuery, searchIndex, selectedSlotKind],
  )

  // Ordered list of uniqueNames the user can Tab/arrow into. Mirrors
  // `displayed` but skips dimmed (non-match) and used mods — those aren't
  // actionable. Tab from the input lands on `focusableOrder[0]`; arrow keys
  // step through this list.
  const focusableOrder = useMemo(
    () =>
      displayed
        .filter((m) =>
          isActionable(m, matches, usedModNames, conflictUniqueNames),
        )
        .map((m) => m.uniqueName),
    [displayed, matches, usedModNames, conflictUniqueNames],
  )

  // Enter and Tab rank against the live query, not the deferred one: a key
  // that lands before the deferred render catches up would otherwise act on
  // the top of the stale (often unfiltered) list.
  const firstLiveActionable = () => {
    const live =
      query === deferredQuery
        ? { displayed, matches }
        : searchMods(hardFiltered, query, searchIndex, selectedSlotKind)
    return live.displayed.find((m) =>
      isActionable(m, live.matches, usedModNames, conflictUniqueNames),
    )
  }
  // The card Enter would place, marked so the pick is never a surprise.
  const defaultName =
    onSelect && deferredQuery.trim() ? focusableOrder[0] : undefined

  const filtersActive =
    rarity !== "All" || polarity !== "All" || gameMode !== "PvE"
  const resetFilters = () => {
    setRarity("All")
    setPolarity("All")
    setGameMode("PvE")
  }

  // Grid is 2 rows, column-flow: displayed[i] sits at row = i % 2, col = i / 2.
  // Navigate in visual 2D, skipping dimmed/used cards by continuing in the
  // same direction until a focusable card is found (or clamp at the edge).
  const GRID_ROWS = 2

  // Latest-values refs so the per-cell key handler can stay referentially
  // stable — otherwise every parent render hands all ~200 memoized cells a
  // new function prop and bypasses the memo. The `index` map turns the
  // per-keystroke uniqueName → position lookup from O(n) findIndex to O(1).
  const index = useMemo(() => {
    const m = new Map<string, number>()
    for (let i = 0; i < displayed.length; i++) m.set(displayed[i].uniqueName, i)
    return m
  }, [displayed])
  const navRef = useRef({
    displayed,
    matches,
    usedModNames,
    conflictUniqueNames,
    index,
  })
  useEffect(() => {
    navRef.current = {
      displayed,
      matches,
      usedModNames,
      conflictUniqueNames,
      index,
    }
  }, [displayed, matches, usedModNames, conflictUniqueNames, index])

  const moveFromDisplayedIndex = useCallback(
    (from: number, dir: Dir): number | null => {
      const {
        displayed: cur,
        matches: m,
        usedModNames: u,
        conflictUniqueNames: c,
      } = navRef.current
      const row = from % GRID_ROWS
      const focusable = (i: number) =>
        i >= 0 &&
        i < cur.length &&
        m.has(cur[i].uniqueName) &&
        !(u?.has(cur[i].name) ?? false) &&
        !(c?.has(cur[i].uniqueName) ?? false)

      if (dir === "up") {
        if (row === 0) return null
        return focusable(from - 1) ? from - 1 : null
      }
      if (dir === "down") {
        if (row === GRID_ROWS - 1) return null
        return focusable(from + 1) ? from + 1 : null
      }
      const step = dir === "right" ? GRID_ROWS : -GRID_ROWS
      for (let i = from + step; i >= 0 && i < cur.length; i += step) {
        if (i % GRID_ROWS !== row) continue
        if (focusable(i)) return i
      }
      return null
    },
    [],
  )

  const focusDisplayedIndex = useCallback((i: number) => {
    const un = navRef.current.displayed[i]?.uniqueName
    if (!un) return
    const el = cardRefs.current.get(un)
    if (!el) return
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [])

  const registerCardRef = useCallback(
    (uniqueName: string, el: HTMLDivElement | null) => {
      cardRefs.current.set(uniqueName, el)
    },
    [],
  )

  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  // Stable wrapper so memoized cells don't re-render when the parent passes
  // a fresh `onSelect` closure each render. `null` keeps the cell aware
  // that placement is disabled (read-only view).
  const handleSelect = useCallback((mod: Mod) => onSelectRef.current?.(mod), [])
  const cellOnSelect = onSelect ? handleSelect : undefined

  // Stable per-cell key handler. Reads the live `displayed` from the ref so
  // we don't have to rebuild the function (and re-render every cell) when
  // filters narrow the list.
  const handlePoolKeyDown = useCallback(
    (mod: Mod, e: React.KeyboardEvent<HTMLDivElement>) => {
      const idx = navRef.current.index.get(mod.uniqueName) ?? -1
      if (idx === -1) return
      switch (e.key) {
        case "ArrowLeft":
        case "ArrowRight":
        case "ArrowUp":
        case "ArrowDown": {
          e.preventDefault()
          const next = moveFromDisplayedIndex(idx, DIR_BY_KEY[e.key])
          if (next !== null) focusDisplayedIndex(next)
          break
        }
        case "Enter":
        case " ":
          if (!onSelectRef.current) return
          e.preventDefault()
          // Clear so the user can type the next mod straight away (#397) —
          // unless it wasn't placed, so they can see what they asked for.
          if (onSelectRef.current(mod) !== false) setQuery("")
          focusInput()
          break
        case "Escape":
          e.preventDefault()
          // Escape here only means "back to the search box"; don't let it
          // reach the editor's window-level deselect too.
          e.stopPropagation()
          focusInput()
          break
      }
    },
    [moveFromDisplayedIndex, focusDisplayedIndex, focusInput],
  )

  return (
    <div className="flex flex-col gap-3">
      {/* The four selects total ~600px, so a single row only fits at lg+;
          below that the input gets its own line and the selects wrap. */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <InputGroup className="flex-1">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchRef}
            // The Input default h-8 + the group's border makes the group 34px,
            // 2px taller than the h-8 selects beside it — fill the group instead.
            className="h-full"
            aria-label="Search mods"
            placeholder="Search mods…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                // An empty box matches everything, so Enter would place the
                // top-drain mod — a stray second Enter, or a held key, would
                // fill slots nobody asked for.
                if (!onSelect || !query.trim()) return
                const first = firstLiveActionable()
                if (!first) return
                e.preventDefault()
                if (onSelect(first) !== false) setQuery("")
                return
              }
              if (e.key === "Escape") {
                // Back to the slot grid, so arrows and -/= act on slots again
                // instead of editing the query.
                e.preventDefault()
                const slot = document.querySelector<HTMLElement>(
                  `[${BUILD_SLOT_ATTR}][tabindex="0"]`,
                )
                if (slot) {
                  // "nearest" would leave the slot under the sticky header.
                  slot.focus({ preventScroll: true })
                  slot.scrollIntoView({ block: "center" })
                } else e.currentTarget.blur()
                return
              }
              if (e.key === "Tab" && !e.shiftKey) {
                // Tab from the input jumps into the grid so users can pick a
                // specific match (e.g. Primed Continuity vs Continuity) with
                // arrow keys + Enter. Shift+Tab keeps browser default.
                // No fallback to `displayed[0]`: a dimmed / used card gets no
                // keyboard handler, so focusing it strands the user on a card
                // that ignores Enter, arrows and Escape. With nothing
                // focusable, let the browser move focus normally.
                const first = firstLiveActionable()
                const el = first && cardRefs.current.get(first.uniqueName)
                if (!el) return
                e.preventDefault()
                el.focus()
              }
            }}
          />
          <InputGroupAddon align="inline-end">
            <span
              className="text-muted-foreground text-xs tabular-nums"
              aria-hidden
            >
              {matches.size} / {hardFiltered.length}
            </span>
            <span className="sr-only" aria-live="polite">
              {deferredQuery.trim()
                ? `${focusableOrder.length} ${focusableOrder.length === 1 ? "mod" : "mods"} available`
                : ""}
            </span>
            {query.length > 0 ? (
              <InputGroupButton
                size="icon-xs"
                onClick={() => setQuery("")}
                aria-label="Clear search"
              >
                <X />
              </InputGroupButton>
            ) : (
              <Kbd>/</Kbd>
            )}
          </InputGroupAddon>
        </InputGroup>

        <div className="grid grid-cols-2 gap-2 sm:flex">
          <FilterSelect
            label="Sort mods"
            value={sort}
            onChange={setSort}
            options={SORT_OPTIONS}
          />
          <FilterSelect
            label="Filter by rarity"
            value={rarity}
            onChange={setRarity}
            options={RARITY_OPTIONS}
          />
          <FilterSelect
            label="Filter by polarity"
            value={polarity}
            onChange={setPolarity}
            options={POLARITY_OPTIONS}
            labelFor={(v) => (v === "All" ? "All" : capitalize(v))}
          />
          <FilterSelect
            label="Game mode"
            value={gameMode}
            onChange={setGameMode}
            options={GAME_MODE_OPTIONS}
          />
        </div>
      </div>

      {deferredQuery.trim() && focusableOrder.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No mods you can place match “{deferredQuery.trim()}”.
          {filtersActive ? (
            <>
              {" "}
              Filters are hiding some mods.{" "}
              <button
                type="button"
                className="text-foreground underline underline-offset-2"
                onClick={resetFilters}
              >
                Reset filters
              </button>
            </>
          ) : (
            <>
              {" "}
              Should it be here?{" "}
              <button
                type="button"
                className="text-foreground underline underline-offset-2"
                onClick={() =>
                  openReportDialog({
                    kind: "data",
                    title: `Can't find “${deferredQuery.trim()}” in mod search`,
                  })
                }
              >
                Report it
              </button>
            </>
          )}
        </p>
      ) : null}

      {/* Positions stay stable under filters: non-matches dim but keep their
          slot so the eye doesn't lose its spot. */}
      <div
        aria-label="Mod results"
        {...{ [MOD_SEARCH_GRID_ATTR]: true }}
        className="grid max-w-full content-start gap-x-2 gap-y-4 overflow-x-auto px-1 pt-2 pb-6"
        style={{
          gridTemplateRows: "repeat(2, min-content)",
          gridAutoFlow: "column",
          gridAutoColumns: "200px",
          justifyContent: "start",
        }}
      >
        {displayed.map((mod) => {
          const isUsed = usedModNames?.has(mod.name) ?? false
          const isConflict = conflictUniqueNames?.has(mod.uniqueName) ?? false
          const isMatch = matches.has(mod.uniqueName)
          const isFocusable = isMatch && !isUsed && !isConflict
          return (
            <PoolCardCell
              key={mod.uniqueName}
              mod={mod}
              isMatch={isMatch}
              isUsed={isUsed || isConflict}
              isFocusable={isFocusable}
              reason={incompatibilityReason(
                mod,
                selectedSlotKind,
                isUsed,
                isConflict,
              )}
              draggable={!!onSelect}
              isDefault={defaultName === mod.uniqueName}
              registerRef={registerCardRef}
              onSelect={cellOnSelect}
              onKeyDown={handlePoolKeyDown}
            />
          )
        })}
      </div>
    </div>
  )
}

interface PoolCardCellProps {
  mod: Mod
  isMatch: boolean
  isUsed: boolean
  isFocusable: boolean
  /** When set, the card is dimmed for this reason; surfaced via a tooltip. */
  reason: string | null
  draggable: boolean
  registerRef: (uniqueName: string, el: HTMLDivElement | null) => void
  /** The card Enter in the search box would place; marked with a ring. */
  isDefault: boolean
  onSelect?: (mod: Mod) => boolean | void
  onKeyDown: (mod: Mod, e: React.KeyboardEvent<HTMLDivElement>) => void
}

const PoolCardCell = memo(function PoolCardCell({
  mod,
  isMatch,
  isUsed,
  isFocusable,
  reason,
  draggable,
  isDefault,
  registerRef,
  onSelect,
  onKeyDown,
}: PoolCardCellProps) {
  // No drag state subscription here — the drag controller adds an
  // `is-drag-source` class directly to this element when activation
  // fires, and source-styling is driven from CSS. That way 200 pool
  // cards never re-render mid-drag.
  const startDrag = useStartDrag()
  const setRef = useCallback(
    (el: HTMLDivElement | null) => registerRef(mod.uniqueName, el),
    [mod.uniqueName, registerRef],
  )
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => onKeyDown(mod, e),
    [mod, onKeyDown],
  )
  const handleClick = useCallback(() => onSelect?.(mod), [mod, onSelect])
  const handlePointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!startDrag || !draggable || !isFocusable) return
      startDrag({ kind: "pool", mod }, e)
    },
    [startDrag, draggable, isFocusable, mod],
  )
  const cell = (
    <div
      ref={setRef}
      tabIndex={-1}
      onKeyDown={isFocusable ? handleKeyDown : undefined}
      onPointerDown={handlePointerDown}
      // Mod cards contain <img> elements which the browser will start a
      // native drag-and-drop on by default. We suppress that here so our
      // pointer-based drag controller owns the gesture cleanly.
      onDragStart={(e) => e.preventDefault()}
      aria-label={isFocusable ? mod.name : undefined}
      className={cn(
        "outline-none",
        // Rings go on the compact card itself: the cell is taller (it holds
        // the hover overhang), so a ring here would float below the card.
        isDefault &&
          "[&_[data-mod-compact]]:ring-primary/70 [&_[data-mod-compact]]:rounded-md [&_[data-mod-compact]]:ring-2",
        isFocusable &&
          "focus-visible:brightness-125 focus-visible:[&_[data-mod-compact]]:rounded-md focus-visible:[&_[data-mod-compact]]:ring-2 focus-visible:[&_[data-mod-compact]]:ring-white/80",
        // Drag source styling is applied by the drag controller via the
        // `is-drag-source` class on this element — see globals.css. Using
        // a class avoids the re-render storm that came with subscribing
        // every pool card to drag state.
        isFocusable && draggable && "cursor-grab active:cursor-grabbing",
      )}
    >
      <ModCard
        mod={mod}
        lazyArt
        onClick={onSelect && !isUsed ? handleClick : undefined}
        // No opacity transition: this re-dims on every keystroke, and a fade
        // there smears the grid while the matches have already jumped.
        className={cn(
          !isMatch && "pointer-events-none opacity-20 saturate-0",
          isUsed && "pointer-events-none opacity-30 grayscale",
        )}
      />
    </div>
  )

  // Only dimmed-for-a-reason cards carry a tooltip. Plain matches and
  // search-only non-matches stay tooltip-free, so the common browsing case
  // mounts zero tooltip roots.
  if (!reason) return cell
  return (
    <Tooltip>
      <TooltipTrigger render={cell} />
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  )
})
