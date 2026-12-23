import {
  auraSlotId,
  normalSlotId,
  type PlacedMod,
  type SlotId,
} from "@arsenyx/shared/warframe/build-data"
import type { Polarity } from "@arsenyx/shared/warframe/types"
import { ArrowRight } from "lucide-react"
import { useState } from "react"

import { PolarityIcon, polarityName } from "@/components/build-loadout/polarity"
import {
  VARIANT_TRACK,
  VariantTab,
} from "@/components/build-loadout/variant-tab"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { FewestFormaPlan } from "@/lib/build/auto-forma"
import { effectivePolarity } from "@/lib/build/calculations"
import type { BuildLayout } from "@/lib/build/layout"
import {
  innatePolarityForSlot,
  type InnatePolarities,
} from "@/lib/build/polarities"
import { slotIndex, slotKind } from "@/lib/build/slot-id"
import { cn } from "@/lib/util/utils"

import type { PlanOption } from "./use-auto-forma-planner"

type Placed = Partial<Record<SlotId, PlacedMod>>
type FormaMap = Partial<Record<SlotId, Polarity>>

/** One-based, matching how the game numbers slots. */
function slotLabel(id: SlotId): string {
  switch (slotKind(id)) {
    case "exilus":
      return "Exilus"
    case "stance":
      return "Stance"
    case "aura":
      return slotIndex(id) === 0 ? "Aura" : `Aura ${slotIndex(id) + 1}`
    case "normal":
      return `Slot ${slotIndex(id) + 1}`
  }
}

const isFewestPlan = (plan: PlanOption["plan"]): plan is FewestFormaPlan =>
  plan.stage === "fewest"

/** Where each mod that changes slot comes from, by its new slot. */
function movedFrom(before: Placed, after: Placed): Map<SlotId, SlotId> {
  const homes = new Map<string, SlotId>()
  for (const [id, mod] of Object.entries(before))
    if (mod) homes.set(mod.mod.uniqueName, id as SlotId)
  const moves = new Map<SlotId, SlotId>()
  for (const [id, mod] of Object.entries(after)) {
    const from = mod && homes.get(mod.mod.uniqueName)
    if (from && from !== id) moves.set(id as SlotId, from)
  }
  return moves
}

function planNotes(plan: PlanOption["plan"], moves: boolean): string {
  const parts: string[] = []
  if (isFewestPlan(plan)) {
    if (!plan.before)
      parts.push(
        "Every variant gets this forma in place of its own, and keeps its Archon Shards.",
      )
    if (plan.maxRank > 30)
      parts.push(`This forma raises the max rank to ${plan.maxRank}.`)
    if (plan.formaForRank > 0)
      parts.push(
        `${plan.formaForRank} of them can go on any slot, just for the ranks.`,
      )
  }
  if (moves)
    parts.push("Moving the mods doesn't change elemental combinations.")
  if (isFewestPlan(plan))
    parts.push("Forma you've already used in-game can't be refunded.")
  return parts.join(" ")
}

interface AutoFormaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Ways to fit the build, best first. Never empty. */
  options: PlanOption[]
  /** Each variant as it is now, by variant index. */
  variants: { label: string; placed: Placed; formaPolarities: FormaMap }[]
  activeIndex: number
  innates: InnatePolarities
  layout: BuildLayout
  /** Normal slots per row, as in the editor's own grid. */
  columns: 4 | 5
  onApply: (chosen: Pick<PlanOption, "plan" | "scope">) => void
}

export function AutoFormaDialog({
  open,
  onOpenChange,
  options,
  variants,
  activeIndex,
  innates,
  layout,
  columns,
  onApply,
}: AutoFormaDialogProps) {
  const [selected, setSelected] = useState(0)
  const [preferLeastOmni, setPreferLeastOmni] = useState(false)
  const [previewed, setPreviewed] = useState(activeIndex)

  const option = options[selected] ?? options[0]
  const { scope, leastOmni } = option
  const plan = preferLeastOmni && leastOmni ? leastOmni : option.plan

  const shown = scope === "all" ? previewed : activeIndex
  const before = variants[shown]
  const placed =
    plan.rearrangements.find((r) => r.variantIndex === shown)?.placed ??
    before.placed
  const moves = movedFrom(before.placed, placed)
  // The other twin-frame form's variants and empty ones have nothing to show.
  const previewable = variants.flatMap((v, i) =>
    i === activeIndex || Object.values(v.placed).some(Boolean) ? [i] : [],
  )

  const tile = (id: SlotId) => {
    const innate = innatePolarityForSlot(innates, id)
    return (
      <PlanSlot
        key={id}
        id={id}
        mod={placed[id]}
        from={moves.get(id)}
        polarityBefore={effectivePolarity(innate, before.formaPolarities[id])}
        polarity={effectivePolarity(innate, plan.formaPolarities[id])}
      />
    )
  }
  const topIds: SlotId[] = [
    ...(layout.auraSlotCount > 0 ? [auraSlotId(0)] : []),
    ...(placed.stance ? (["stance"] as const) : []),
    ...(layout.showExilus ? (["exilus"] as const) : []),
    ...Array.from({ length: Math.max(0, layout.auraSlotCount - 1) }, (_, i) =>
      auraSlotId(i + 1),
    ),
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {isFewestPlan(plan) ? "Reduce forma" : "Auto-fix"}
            {scope === "active" &&
              previewable.length > 1 &&
              ` for ${before.label || "this variant"}`}
          </DialogTitle>
          <DialogDescription render={<div />}>
            <PlanCost plan={plan} />
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2 empty:hidden sm:flex-row">
          {options.length > 1 && (
            <Tabs
              className="flex-1"
              value={selected}
              onValueChange={(value) => setSelected(value as number)}
            >
              <TabsList className="w-full">
                {options.map(({ label }, i) => (
                  <TabsTrigger key={label} value={i}>
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
          {leastOmni && (
            <Tabs
              className="flex-1"
              value={preferLeastOmni ? "omni" : "forma"}
              onValueChange={(value) => setPreferLeastOmni(value === "omni")}
            >
              <TabsList className="w-full">
                <TabsTrigger value="forma">Fewest forma</TabsTrigger>
                <TabsTrigger value="omni">Least Omni Forma</TabsTrigger>
              </TabsList>
            </Tabs>
          )}
        </div>

        <div className="bg-background/50 flex max-h-[55vh] flex-col gap-3 overflow-y-auto rounded-lg border p-3">
          {scope === "all" && previewable.length > 1 && (
            <div
              role="tablist"
              aria-label="Preview variant"
              className={cn(VARIANT_TRACK, "self-center")}
            >
              {previewable.map((i) => (
                <VariantTab
                  key={i}
                  active={i === shown}
                  onClick={() => setPreviewed(i)}
                >
                  {variants[i].label || `Variant ${i + 1}`}
                </VariantTab>
              ))}
            </div>
          )}
          {topIds.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2 *:w-[calc(50%-0.25rem)] sm:*:w-[calc(25%-0.375rem)]">
              {topIds.map(tile)}
            </div>
          )}
          <div
            className={cn(
              "grid grid-cols-2 gap-2",
              columns === 5 ? "sm:grid-cols-5" : "sm:grid-cols-4",
            )}
          >
            {innates.normal.map((_, i) => tile(normalSlotId(i)))}
          </div>
        </div>

        <p className="text-muted-foreground text-xs text-pretty">
          {planNotes(plan, plan.rearrangements.length > 0)}
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onApply({ plan, scope })
              onOpenChange(false)
            }}
          >
            {scope === "all" && previewable.length > 1
              ? "Apply to all variants"
              : "Apply"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** What the plan costs, next to what the build costs now. */
function PlanCost({ plan }: { plan: PlanOption["plan"] }) {
  if (!isFewestPlan(plan))
    return (
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        <Cost label="Forma to add" after={plan.steps.length - plan.omniCount} />
        <Cost label="Omni Forma to add" after={plan.omniCount} />
      </div>
    )
  const { before, formaAfter, omniAfter, rareAfter } = plan
  const umbraBefore = before && before.rare - before.omni
  const umbraAfter = rareAfter - omniAfter
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-1">
      <Cost label="Forma" before={before?.forma} after={formaAfter} />
      <Cost
        label="Omni Forma among them"
        before={before?.omni}
        after={omniAfter}
      />
      {umbraBefore !== undefined && umbraBefore !== umbraAfter && (
        <Cost
          label="Umbra Forma among them"
          before={umbraBefore}
          after={umbraAfter}
        />
      )}
    </div>
  )
}

function Cost({
  label,
  before,
  after,
}: {
  label: string
  before?: number
  after: number
}) {
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      {label}
      {before !== undefined && before !== after && (
        <>
          <span className="text-lg">{before}</span>
          <ArrowRight aria-label="to" className="size-3.5" />
        </>
      )}
      <span className="text-foreground text-lg font-semibold">{after}</span>
    </span>
  )
}

/** One slot after the plan: its mod, and its polarity next to the old one when
 *  that changes. */
function PlanSlot({
  id,
  mod,
  from,
  polarityBefore,
  polarity,
}: {
  id: SlotId
  mod?: PlacedMod
  from?: SlotId
  polarityBefore?: Polarity
  polarity?: Polarity
}) {
  const repolarized = polarityBefore !== polarity
  return (
    <div
      className={cn(
        "bg-card flex min-h-18 flex-col gap-1 rounded-md border px-2 py-1.5",
        repolarized && "border-primary/60",
      )}
    >
      <div className="text-muted-foreground flex h-6 items-center justify-between text-[11px]">
        {slotLabel(id)}
        <span className="flex items-center gap-1">
          {repolarized && (
            <>
              <PolarityMark polarity={polarityBefore} />
              <ArrowRight aria-label="to" className="size-3" />
            </>
          )}
          <span className={cn(repolarized && "text-foreground")}>
            <PolarityMark polarity={polarity} large={repolarized} />
          </span>
        </span>
      </div>
      <span
        className={cn(
          "text-sm leading-tight font-medium",
          !mod && "text-muted-foreground/50",
        )}
      >
        {mod?.mod.name ?? "Empty"}
      </span>
      {from && (
        <span className="text-warning mt-auto text-[11px]">
          Moved from {slotLabel(from)}
        </span>
      )}
    </div>
  )
}

function PolarityMark({
  polarity,
  large,
}: {
  polarity?: Polarity
  large?: boolean
}) {
  if (!polarity || polarity === "universal")
    return <span aria-label="no polarity">–</span>
  return (
    <span title={polarityName(polarity)} className="flex">
      <PolarityIcon
        polarity={polarity}
        className={large ? "size-6" : "size-4"}
      />
    </span>
  )
}
