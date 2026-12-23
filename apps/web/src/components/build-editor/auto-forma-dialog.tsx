import type { PlacedMod, SlotId } from "@arsenyx/shared/warframe/build-data"
import type { Polarity } from "@arsenyx/shared/warframe/types"
import { ArrowRight, Sparkle } from "lucide-react"
import { useState } from "react"

import { PolarityIcon } from "@/components/build-loadout/polarity"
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
import type { FewestFormaPlan, FullAutoFormaPlan } from "@/lib/build/auto-forma"
import { slotIndex, slotKind } from "@/lib/build/slot-id"
import { capitalize } from "@/lib/util/utils"

/** Human-readable slot name for the dialog. `aura-2` → "Aura 3" (one-based,
 * matching how the game numbers slots). Stance/exilus get their kind name;
 * normal slots get "Slot N" with one-based indexing. */
function slotLabel(id: SlotId): string {
  switch (slotKind(id)) {
    case "exilus":
      return "Exilus"
    case "stance":
      return "Stance"
    case "aura":
      return `Aura ${slotIndex(id) + 1}`
    case "normal":
      return `Slot ${slotIndex(id) + 1}`
  }
}

function polarityLabel(p: Polarity): string {
  if (p === "any") return "Omni Forma"
  if (p === "universal") return "Universal (cleared)"
  return capitalize(p)
}

/** Diff one variant's `before` vs `after` placed maps into per-mod moves
 * for human-readable display. Each entry is "{Mod}: {srcSlot} → {dstSlot}". */
function diffArrangement(
  before: Partial<Record<SlotId, PlacedMod>>,
  after: Partial<Record<SlotId, PlacedMod>>,
): { modName: string; from: SlotId; to: SlotId }[] {
  // Map mod uniqueName → its slot in `after`.
  const afterByMod = new Map<string, SlotId>()
  for (const [id, mod] of Object.entries(after)) {
    if (mod) afterByMod.set(mod.mod.uniqueName, id as SlotId)
  }
  const moves: { modName: string; from: SlotId; to: SlotId }[] = []
  for (const [rawFrom, mod] of Object.entries(before)) {
    if (!mod) continue
    const to = afterByMod.get(mod.mod.uniqueName)
    if (!to) continue // Mod removed (shouldn't happen for auto-forma but be defensive)
    if (to !== rawFrom) {
      moves.push({ modName: mod.mod.name, from: rawFrom as SlotId, to })
    }
  }
  return moves
}

function fewestBlurb(plan: FewestFormaPlan): string {
  const parts = [
    `Fits every variant with ${plan.formaAfter} forma instead of ${plan.formaBefore}, by planning all polarities again. Elemental combinations stay the same.`,
  ]
  if (plan.maxRank > 30)
    parts.push(
      `That forma raises the max rank to ${plan.maxRank}, and the plan fits the capacity it gives.`,
    )
  if (plan.formaForRank > 0)
    parts.push(
      `${plan.formaForRank} of them can go on any slot, just for the ranks.`,
    )
  parts.push("Forma you've already used in-game can't be refunded.")
  return parts.join(" ")
}

interface AutoFormaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Ways to fit the build, best first. Never empty. */
  plans: (FullAutoFormaPlan | FewestFormaPlan)[]
  /** Variant labels by index, for display. */
  variantLabels: string[]
  /** Original placed maps by variant index, used to diff against the plan's
   * arranged maps. */
  originalVariantSlots: Partial<Record<SlotId, PlacedMod>>[]
  onApply: (plan: FullAutoFormaPlan) => void
}

export function AutoFormaDialog({
  open,
  onOpenChange,
  plans,
  variantLabels,
  originalVariantSlots,
  onApply,
}: AutoFormaDialogProps) {
  const [selected, setSelected] = useState(0)
  const plan = plans[selected] ?? plans[0]
  const formaSteps = plan.steps
  const regularFormas = formaSteps.filter((s) => s.polarity !== "any")
  const omniFormas = formaSteps.filter((s) => s.polarity === "any")
  // Pre-compute per-variant move lists (skip variants without moves).
  const moveLists = plan.rearrangements
    .map((arr) => ({
      arr,
      moves: diffArrangement(
        originalVariantSlots[arr.variantIndex] ?? {},
        arr.placed,
      ),
    }))
    .filter((m) => m.moves.length > 0)

  const fewest = "formaBefore" in plan ? plan : null
  const stageBlurb = fewest
    ? fewestBlurb(fewest)
    : plan.stage === 2
      ? "Regular forma fits every variant once some mods swap slots. Elemental combinations stay the same."
      : plan.rearrangements.length > 0
        ? "Fitting every variant takes both Omni Forma and swapping some mods. Elemental combinations stay the same."
        : "Omni Forma fits every variant with all mods where they are."

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {fewest ? "Plan with fewer forma" : "Auto-forma plan"}
          </DialogTitle>
          <DialogDescription>{stageBlurb}</DialogDescription>
        </DialogHeader>

        {plans.length > 1 && (
          <Tabs
            value={selected}
            onValueChange={(value) => setSelected(value as number)}
          >
            <TabsList className="w-full">
              {plans.map((p, i) => (
                <TabsTrigger key={p.stage} value={i}>
                  {p.stage === 2 ? "Move mods" : "Use Omni Forma"}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}

        <div className="flex max-h-[50vh] flex-col gap-4 overflow-y-auto text-sm">
          {regularFormas.length > 0 && (
            <section className="flex flex-col gap-1.5">
              <h4 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                {fewest ? "Polarized slots" : `Forma (${regularFormas.length})`}
              </h4>
              <ul className="flex flex-col gap-1">
                {regularFormas.map((step) => (
                  <li
                    key={step.id}
                    className="flex items-center gap-2 rounded-md border px-2 py-1"
                  >
                    <span className="font-medium">{slotLabel(step.id)}</span>
                    <ArrowRight className="text-muted-foreground size-3.5" />
                    <PolarityIcon polarity={step.polarity} className="size-4" />
                    <span>{polarityLabel(step.polarity)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {omniFormas.length > 0 && (
            <section className="flex flex-col gap-1.5">
              <h4 className="text-warning flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
                <Sparkle className="size-3.5" />
                Omni Forma ({omniFormas.length})
              </h4>
              <p className="text-muted-foreground text-xs">
                Omni Forma matches every polarity except Umbra, but each one
                costs 4 Forma to craft.
              </p>
              <ul className="flex flex-col gap-1">
                {omniFormas.map((step) => (
                  <li
                    key={step.id}
                    className="border-warning/30 bg-warning/10 flex items-center gap-2 rounded-md border px-2 py-1"
                  >
                    <span className="font-medium">{slotLabel(step.id)}</span>
                    <ArrowRight className="text-muted-foreground size-3.5" />
                    <PolarityIcon polarity="any" className="size-4" />
                    <span>Universal</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {moveLists.length > 0 && (
            <section className="flex flex-col gap-1.5">
              <h4 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                Mod rearrangement
              </h4>
              {moveLists.map(({ arr, moves }) => (
                <div key={arr.variantIndex} className="flex flex-col gap-1">
                  <span className="text-muted-foreground text-xs">
                    {variantLabels[arr.variantIndex] ??
                      `Variant ${arr.variantIndex + 1}`}
                  </span>
                  <ul className="flex flex-col gap-1">
                    {moves.map((m, i) => (
                      <li
                        key={`${arr.variantIndex}-${i}`}
                        className="flex flex-wrap items-center gap-2 rounded-md border px-2 py-1"
                      >
                        <span className="font-medium">{m.modName}</span>
                        <span className="text-muted-foreground">
                          {slotLabel(m.from)}
                        </span>
                        <ArrowRight className="text-muted-foreground size-3.5" />
                        <span>{slotLabel(m.to)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onApply(plan)
              onOpenChange(false)
            }}
          >
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
