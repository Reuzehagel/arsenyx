import type { ReactNode } from "react"

import { cn } from "@/lib/util/utils"

export function CapacityBar({
  used,
  max,
  autoFormaCount,
  autoFormaNoFix,
  reducing,
  onAutoForma,
  onReduceForma,
}: {
  used: number
  max: number
  /** Number of formas the auto-forma planner would apply. When > 0 and the
   * build is over capacity, a one-click button is rendered. */
  autoFormaCount?: number
  /** Set briefly to true after a fruitless click — flips the button into a
   * "No fix found" state so the user sees something happen. */
  autoFormaNoFix?: boolean
  /** The reduce-forma search is about to block the page. */
  reducing?: boolean
  onAutoForma?: () => void
  /** Offered once the build fits: look for a plan with fewer forma. */
  onReduceForma?: () => void
}) {
  const pctVal = max > 0 ? Math.min(100, (used / max) * 100) : 0
  const over = used > max
  // Show the button whenever capacity is over. If the cheap reactive
  // planner found steps, label with the count and apply silently. If not,
  // label as "Auto-fix…" — clicking kicks off the heavier multi-variant
  // search (rearrangement + Omni Forma) and opens a preview dialog.
  const showAutoForma = over && !!onAutoForma
  const hasFastPlan = autoFormaCount !== undefined && autoFormaCount > 0
  const buttonLabel = autoFormaNoFix
    ? "No fix found"
    : hasFastPlan
      ? `Auto-forma (${autoFormaCount})`
      : "Auto-fix…"
  const buttonTitle = autoFormaNoFix
    ? "Even rearrangement and Omni Forma can't fit every variant — try lowering ranks or removing a mod"
    : hasFastPlan
      ? "Apply forma to the most expensive slots until capacity fits"
      : "Open a preview of the cross-variant fix (forma + rearrangement)"
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground font-medium">Capacity</span>
        <span
          className={cn(
            "font-semibold tabular-nums",
            over && "text-destructive",
          )}
        >
          {used} / {max}
          {over ? ` · ${used - max} over` : null}
        </span>
      </div>
      <div
        role="meter"
        aria-label="Mod capacity"
        aria-valuemin={0}
        // A meter's value can't exceed its max; the text carries the overage.
        aria-valuemax={Math.max(max, used)}
        aria-valuenow={used}
        aria-valuetext={
          over ? `${used} of ${max}, ${used - max} over` : `${used} of ${max}`
        }
        className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
      >
        <div
          // scaleX, not width: same look, but no layout work per frame.
          className={cn(
            "ease-snappy h-full w-full origin-left transition-[transform,background-color] duration-200",
            over ? "bg-destructive" : "bg-primary",
          )}
          style={{ transform: `scaleX(${pctVal / 100})` }}
        />
      </div>
      {showAutoForma ? (
        <PlannerButton onClick={onAutoForma} title={buttonTitle}>
          {buttonLabel}
        </PlannerButton>
      ) : (
        onReduceForma && (
          <PlannerButton
            onClick={onReduceForma}
            title="Re-plan every slot's polarity to take fewer forma"
          >
            {reducing
              ? "Planning…"
              : autoFormaNoFix
                ? "No cheaper plan found"
                : "Reduce forma…"}
          </PlannerButton>
        )
      )}
    </div>
  )
}

function PlannerButton({
  onClick,
  title,
  children,
}: {
  onClick: () => void
  title: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="text-muted-foreground hover:bg-accent/40 hover:text-foreground mt-1 inline-flex items-center justify-center rounded-md border px-2 py-1 text-xs transition-colors"
    >
      {children}
    </button>
  )
}
