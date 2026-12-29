import { clamp } from "@arsenyx/shared/util/math"
import type {
  PlacedArcane,
  PlacedMod,
  SlotId,
} from "@arsenyx/shared/warframe/build-data"
import {
  findIncarnonEvolution,
  hasIncarnon,
} from "@arsenyx/shared/warframe/incarnon-data"
import { isKitgunChamber } from "@arsenyx/shared/warframe/kitgun-data"
import {
  AMP_BRACES,
  AMP_PRISMS,
  AMP_SCAFFOLDS,
  DEFAULT_OPERATOR_AMP,
  FOCUS_SCHOOLS,
  isModularAmp,
  OPERATOR_AMP_TYPES,
} from "@arsenyx/shared/warframe/operator-loadout"
import { hasModCapacity } from "@arsenyx/shared/warframe/slot-layout"
import type {
  DeploymentContext,
  BrowseCategory,
} from "@arsenyx/shared/warframe/types"
import { isZawItem as isZawStrikeItem } from "@arsenyx/shared/warframe/zaw-data"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown, SlidersHorizontal } from "lucide-react"
import { Suspense, useMemo, useState } from "react"

import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import {
  type ExtrasState,
  kitgunClass,
  SHARD_SLOT_COUNT,
  withHelminth,
  withIncarnonPerk,
  withShard,
} from "@/lib/build/extras"
import { isLichWeapon } from "@/lib/build/layout"
import type { DetailItem } from "@/lib/catalog"
import { incarnonEvolutionsQuery } from "@/lib/queries/incarnon-query"
import { modularQuery } from "@/lib/queries/modular-query"
import {
  itemCompanionStats,
  hasAtmosphericVariant,
  hasConditionalStats,
  hasPerStatusStats,
  incarnonPerkStats,
  itemStatKind,
  itemWeaponStats,
  MAX_STATUSES_ON_TARGET,
} from "@/lib/stats"
import { cn } from "@/lib/util/utils"

import { AbilityRow } from "./ability-icon"
import { CapacityBar } from "./capacity-bar"
import { IncarnonTierGrid, IncarnonTierGridSkeleton } from "./incarnon-controls"
import { KitgunComponentSelector } from "./kitgun-component-selector"
import { LichBonusElementPicker } from "./lich-bonus-picker"
import { ShardSlot } from "./shard-controls"
import {
  CompanionStatsPanel,
  WarframeStatsPanel,
  WeaponStatsPanel,
} from "./stats-panels"
import { useLoadoutStats } from "./use-loadout-stats"
import { ZawComponentSelector } from "./zaw-component-selector"

const DEPLOYMENT_ITEMS: { value: DeploymentContext; label: string }[] = [
  { value: "atmospheric", label: "Atmospheric" },
  { value: "archwing", label: "Archwing" },
]

/** Modular Amp parts in shorthand order (`prism-scaffold-brace`). */
const AMP_PARTS = [
  { label: "Prism", options: AMP_PRISMS },
  { label: "Scaffold", options: AMP_SCAFFOLDS },
  { label: "Brace", options: AMP_BRACES },
]

interface ItemSidebarEdit {
  update: (fn: (prev: ExtrasState) => ExtrasState) => void
  autoForma: {
    /** Forma steps the reactive plan would apply. */
    count: number
    /** Briefly true after a click that couldn't produce a plan. */
    noFix: boolean
    reducing: boolean
    onClick: () => void
    /** Look for a plan with fewer forma; absent when there is none to save. */
    onReduce?: () => void
  }
}

export interface ItemSidebarProps {
  /** The form-overlaid item (see `useFormAxis`). */
  item: DetailItem
  category: BrowseCategory
  extras: ExtrasState
  capacity: { used: number; max: number }
  placedMods: Partial<Record<SlotId, PlacedMod>>
  placedArcanes: (PlacedArcane | null)[]
  /** Absent in the read-only viewer. */
  edit?: ItemSidebarEdit
  /** Render without card chrome or the mobile "Show stats" toggle (inside the
   *  Stats popover, which provides both). */
  bare?: boolean
}

export function ItemSidebar({
  item,
  category,
  extras,
  capacity,
  placedMods,
  placedArcanes,
  edit,
  bare = false,
}: ItemSidebarProps) {
  const {
    hasReactor,
    shards,
    helminth,
    zawComponents,
    kitgunComponents,
    lichBonusElement,
    incarnonEnabled,
    incarnonPerks,
    deploymentContext,
    operatorAmp,
    focusSchool,
  } = extras
  const readOnly = !edit
  const update = (fn: (prev: ExtrasState) => ExtrasState) => edit?.update(fn)
  const set = (patch: Partial<ExtrasState>) =>
    update((prev) => ({ ...prev, ...patch }))

  const isZawItem = category === "melee" && isZawStrikeItem(item)
  const isKitgunItem =
    (category === "primary" || category === "secondary") &&
    isKitgunChamber(item.uniqueName)
  const cls = kitgunClass(category)
  const statKind = itemStatKind(item, category)
  const isWarframe = statKind === "frame"
  const isWeapon = statKind === "weapon"
  const hasStats = hasModCapacity(category)
  const showLichBonus = isWeapon && isLichWeapon(item)
  const showShards = category === "warframes"
  const abilities = item.abilities ?? []

  const showIncarnon = isWeapon && hasIncarnon(item.name)

  const showDeploymentContext = hasAtmosphericVariant(item, category)

  const isCustomAmp = isModularAmp(operatorAmp)
  const ampParts = isCustomAmp ? operatorAmp.split("-") : ["1", "1", "1"]
  const operatorAmpType = isCustomAmp
    ? "custom"
    : (operatorAmp ?? DEFAULT_OPERATOR_AMP)

  const updateAmpPart = (index: number, value: string) => {
    const next = [...ampParts]
    next[index] = value
    set({ operatorAmp: next.join("-") })
  }

  // Kitgun and zaw stats depend on the selected parts; the wiki-sourced part
  // tables are only fetched for those items.
  const { data: modular } = useQuery({
    ...modularQuery,
    enabled: isKitgunItem || isZawItem,
  })

  const incarnonActive = showIncarnon && incarnonEnabled
  const { data: evolutions } = useQuery({
    ...incarnonEvolutionsQuery,
    enabled: incarnonActive,
  })
  const incarnonStats = useMemo(() => {
    const evolution = findIncarnonEvolution(evolutions, item.name)
    if (!incarnonActive || !evolution || !incarnonPerks) return undefined
    return incarnonPerkStats(evolution, incarnonPerks, item.name)
  }, [incarnonActive, evolutions, incarnonPerks, item.name])

  const [showMaxStacks, setShowMaxStacks] = useState(false)
  // Null while the field is empty.
  const [statusesOnTarget, setStatusesOnTarget] = useState<number | null>(0)
  const {
    mods: modList,
    arcanes: arcaneList,
    warframeStats,
  } = useLoadoutStats({
    item,
    category,
    placedMods,
    placedArcanes,
    shards,
    showMaxStacks,
  })
  const boosterLabel = isWarframe ? "Reactor" : "Catalyst"

  // Stats panels fold on phones only. On sm+ (≥640px) the `sm:flex` rule
  // below forces the panel visible regardless of this state, so we default
  // to collapsed: the toggle button is sm:hidden and only flips this on
  // actual phones.
  const [statsExpanded, setStatsExpanded] = useState(false)
  const hasConditional = useMemo(
    () =>
      hasConditionalStats(modList, arcaneList) ||
      Boolean(incarnonStats?.some((s) => s.isConditional)),
    [modList, arcaneList, incarnonStats],
  )
  const hasPerStatus = useMemo(() => hasPerStatusStats(modList), [modList])

  const weaponStats = useMemo(
    () =>
      itemWeaponStats(item, category, {
        mods: modList,
        arcanes: arcaneList,
        showMaxStacks,
        statusesOnTarget: statusesOnTarget ?? 0,
        extras,
        incarnonStats,
        modular,
      }),
    [
      item,
      category,
      modList,
      arcaneList,
      showMaxStacks,
      statusesOnTarget,
      extras,
      incarnonStats,
      modular,
    ],
  )

  const companionStats = useMemo(
    () =>
      itemCompanionStats(item, category, {
        mods: modList,
        arcanes: arcaneList,
        showMaxStacks,
      }),
    [item, category, modList, arcaneList, showMaxStacks],
  )

  return (
    <>
      <div
        className={cn(
          "flex flex-col",
          bare
            ? "min-w-0"
            : "bg-card h-full rounded-lg border xl:overflow-y-auto",
        )}
      >
        {isWarframe && abilities.length > 0 && (
          <>
            <div className="flex justify-around p-3">
              <AbilityRow
                abilities={abilities}
                helminth={helminth}
                totals={warframeStats ?? undefined}
                onSelectHelminth={
                  edit && category === "warframes"
                    ? (i, ability) =>
                        edit.update((e) => withHelminth(e, i, ability))
                    : undefined
                }
              />
            </div>
            <Separator />
          </>
        )}

        {isZawItem && zawComponents && (
          <>
            <div className="flex justify-center p-3">
              <ZawComponentSelector
                components={zawComponents}
                onChange={(zawComponents) => set({ zawComponents })}
                readOnly={readOnly}
              />
            </div>
            <Separator />
          </>
        )}

        {isKitgunItem && kitgunComponents && (
          <>
            <div className="flex justify-center p-3">
              <KitgunComponentSelector
                components={kitgunComponents}
                cls={cls}
                onChange={(kitgunComponents) => set({ kitgunComponents })}
                readOnly={readOnly}
              />
            </div>
            <Separator />
          </>
        )}

        {showShards && (
          <>
            <div className="flex justify-around p-3">
              {Array.from({ length: SHARD_SLOT_COUNT }).map((_, i) => (
                <ShardSlot
                  key={i}
                  shard={shards[i] ?? null}
                  onPick={
                    edit && ((s) => edit.update((e) => withShard(e, i, s)))
                  }
                />
              ))}
            </div>
            <Separator />
          </>
        )}

        {showIncarnon && (
          <>
            <div className="flex flex-col gap-2 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">Incarnon</span>
                <Switch
                  size="sm"
                  checked={incarnonEnabled}
                  onCheckedChange={(on) => set({ incarnonEnabled: on })}
                  disabled={readOnly}
                />
              </div>
              {incarnonEnabled && (
                <Suspense fallback={<IncarnonTierGridSkeleton />}>
                  <IncarnonTierGrid
                    weaponName={item.name}
                    perks={incarnonPerks}
                    onPick={(tierIndex, perk) =>
                      update((e) => withIncarnonPerk(e, tierIndex, perk))
                    }
                    readOnly={readOnly}
                  />
                </Suspense>
              )}
            </div>
            <Separator />
          </>
        )}
        {category === "operators" && (
          <>
            <div className="flex flex-col gap-1.5 p-3">
              <span className="text-xs font-medium">Focus School</span>
              <Select
                items={FOCUS_SCHOOLS}
                value={focusSchool ?? null}
                onValueChange={(value) => {
                  if (value) set({ focusSchool: value })
                }}
                disabled={readOnly}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {FOCUS_SCHOOLS.map((school) => (
                      <SelectItem key={school.value} value={school.value}>
                        {school.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <Separator />

            <div className="flex flex-col gap-1.5 p-3">
              <span className="text-xs font-medium">Amp</span>

              <Select
                items={OPERATOR_AMP_TYPES}
                value={operatorAmpType}
                onValueChange={(value) => {
                  if (!value) return

                  if (value === "custom") {
                    if (!isCustomAmp) set({ operatorAmp: "1-1-1" })
                    return
                  }

                  set({ operatorAmp: value })
                }}
                disabled={readOnly}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>

                <SelectContent>
                  <SelectGroup>
                    {OPERATOR_AMP_TYPES.map((amp) => (
                      <SelectItem key={amp.value} value={amp.value}>
                        {amp.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              {isCustomAmp && (
                <div className="mt-1.5 flex flex-col gap-3">
                  {AMP_PARTS.map((part, index) => (
                    <div key={part.label} className="flex flex-col gap-1.5">
                      <span className="text-muted-foreground text-xs">
                        {part.label}
                      </span>
                      <Select
                        items={part.options}
                        value={ampParts[index]}
                        onValueChange={(value) => {
                          if (value) updateAmpPart(index, value)
                        }}
                        disabled={readOnly}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {part.options.map((option) => (
                              <SelectItem
                                key={option.value}
                                value={option.value}
                              >
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                  ))}

                  <div className="bg-muted/30 rounded-md border px-3 py-2">
                    <div className="text-muted-foreground text-[11px] uppercase">
                      Amp Configuration
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-semibold">
                      {ampParts.join("-")}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
        {hasModCapacity(category) && (
          <div className="flex flex-col gap-2 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">{boosterLabel}</span>
              <Switch
                size="sm"
                aria-label={boosterLabel}
                checked={hasReactor}
                onCheckedChange={(on) => set({ hasReactor: on })}
                disabled={readOnly}
              />
            </div>

            <CapacityBar
              used={capacity.used}
              max={capacity.max}
              autoFormaCount={edit?.autoForma.count}
              autoFormaNoFix={edit?.autoForma.noFix}
              reducing={edit?.autoForma.reducing}
              onAutoForma={edit?.autoForma.onClick}
              onReduceForma={edit?.autoForma.onReduce}
            />
          </div>
        )}

        {/* `sm:flex` is unconditional so desktop visibility never depends on
            `statsExpanded` — the toggle that flips it is `sm:hidden`. Operators
            have no stat panel, so the whole section (and its toggle) is
            skipped. */}
        <div
          className={cn(
            "flex-col sm:flex",
            statsExpanded ? "flex" : "hidden",
            !hasStats && "sm:hidden",
          )}
        >
          <Separator />
          <div className="flex flex-col gap-3 p-3">
            {hasConditional && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Max stacks</span>
                <Switch
                  size="sm"
                  checked={showMaxStacks}
                  onCheckedChange={setShowMaxStacks}
                />
              </div>
            )}
            {hasPerStatus && (
              <label className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  Statuses on target
                </span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_STATUSES_ON_TARGET}
                  value={String(statusesOnTarget ?? "")}
                  onChange={(e) => {
                    const { value } = e.target
                    setStatusesOnTarget(
                      value === ""
                        ? null
                        : clamp(
                            Math.trunc(Number(value)),
                            0,
                            MAX_STATUSES_ON_TARGET,
                          ),
                    )
                  }}
                  onFocus={(e) => e.target.select()}
                  onBlur={() => setStatusesOnTarget((n) => n ?? 0)}
                  className="h-7 w-16 md:text-xs"
                />
              </label>
            )}
            {showDeploymentContext && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Deployment</span>
                <Select
                  items={DEPLOYMENT_ITEMS}
                  value={deploymentContext}
                  onValueChange={(v) =>
                    set({ deploymentContext: v as DeploymentContext })
                  }
                  disabled={readOnly}
                >
                  <SelectTrigger size="sm" className="h-7 w-32 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {DEPLOYMENT_ITEMS.map((it) => (
                        <SelectItem key={it.value} value={it.value}>
                          {it.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            )}
            {showLichBonus && (
              <LichBonusElementPicker
                value={lichBonusElement}
                onChange={(v) => set({ lichBonusElement: v })}
                readOnly={readOnly}
              />
            )}
            {warframeStats && <WarframeStatsPanel stats={warframeStats} />}
            {weaponStats && <WeaponStatsPanel stats={weaponStats} />}
            {companionStats && <CompanionStatsPanel stats={companionStats} />}
          </div>
        </div>
      </div>
      {!bare && hasStats && (
        <button
          type="button"
          onClick={() => setStatsExpanded((v) => !v)}
          className="bg-card text-muted-foreground hover:bg-accent/40 hover:text-foreground mx-auto flex items-center gap-1.5 rounded-t-none rounded-b-md border border-t-0 px-3 py-1 text-xs transition-colors sm:hidden"
        >
          <span>{statsExpanded ? "Hide stats" : "Show stats"}</span>
          <ChevronDown
            className={cn(
              "size-3.5 transition-transform",
              statsExpanded && "rotate-180",
            )}
          />
        </button>
      )}
    </>
  )
}

/**
 * Trigger + popover wrapper used at intermediate widths (sm to xl) where the
 * stacked sidebar would leave awkward horizontal whitespace. Renders a small
 * "Stats" button that opens the full ItemSidebar contents in a popover.
 */
export function ItemSidebarPopover({
  className,
  ...sidebarProps
}: ItemSidebarProps & { className?: string }) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(
              "text-muted-foreground hover:bg-accent/40 hover:text-foreground inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors",
              className,
            )}
          >
            <SlidersHorizontal className="size-4" />
            <span>Stats</span>
          </button>
        }
      />
      <PopoverContent
        side="bottom"
        align="start"
        className="max-h-[85vh] w-[280px] overflow-y-auto p-3"
      >
        <ItemSidebar {...sidebarProps} bare />
      </PopoverContent>
    </Popover>
  )
}
