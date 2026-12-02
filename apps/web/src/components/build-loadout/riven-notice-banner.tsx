import type { PlacedMod, SlotId } from "@arsenyx/shared/warframe/build-data"
import {
  RIVEN_DISPOSITION_RETIRED_AT,
  outOfRangeRivenStats,
  rivenClassFor,
} from "@arsenyx/shared/warframe/riven-ranges"
import type { BrowseCategory } from "@arsenyx/shared/warframe/types"
import { TriangleAlert } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

/**
 * Warns when a riven's numbers may not match the game: the build was last
 * saved before riven dispositions were removed (DE rescaled every existing
 * riven then), or a value is outside what a riven can roll. Renders nothing
 * otherwise.
 */
export function RivenNoticeBanner({
  placed,
  category,
  displayClass,
  savedAt,
}: {
  placed: Partial<Record<SlotId, PlacedMod>>
  category: BrowseCategory
  displayClass?: string
  /** ISO timestamp of the build's last save; omit for an unsaved build. */
  savedAt?: string
}) {
  const rivens = Object.values(placed).flatMap((p) =>
    p?.mod.rivenStats ? [p.mod.rivenStats] : [],
  )
  if (rivens.length === 0) return null

  const cls = rivenClassFor(category, displayClass)
  const outOfRange = [
    ...new Set(
      rivens.flatMap((r) => outOfRangeRivenStats(r, cls, displayClass)),
    ),
  ]
  const stale = savedAt !== undefined && savedAt < RIVEN_DISPOSITION_RETIRED_AT
  if (!stale && outOfRange.length === 0) return null

  return (
    <Alert className="border-amber-500/40 bg-amber-500/10">
      <TriangleAlert />
      <AlertTitle>
        {stale
          ? "This riven may not match the game"
          : "Some riven values can't roll in-game"}
      </AlertTitle>
      <AlertDescription>
        {stale ? (
          <p>
            The build was last saved before Update 44.1.3 removed riven
            dispositions, which changed the numbers on existing rivens.
          </p>
        ) : null}
        {outOfRange.length > 0 ? (
          <p>No riven can roll these values: {outOfRange.join(", ")}.</p>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
