import type { PlacedMod, SlotId } from "@arsenyx/shared/warframe/build-data"
import { mayPredateDispositionRemoval } from "@arsenyx/shared/warframe/riven-ranges"
import { TriangleAlert } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

/**
 * Warns that a riven's numbers may not match the game: the build is older
 * than the disposition removal (DE rescaled every existing riven then) and
 * the riven hasn't been confirmed in the riven dialog since. Renders nothing
 * otherwise.
 */
export function RivenNoticeBanner({
  placed,
  createdAt,
}: {
  placed: Partial<Record<SlotId, PlacedMod>>
  /** ISO timestamp the build was created; omit for an unsaved build. */
  createdAt?: string
}) {
  if (createdAt === undefined || !mayPredateDispositionRemoval(createdAt)) {
    return null
  }
  const unchecked = Object.values(placed).some(
    (p) => p?.mod.rivenStats && !p.mod.rivenStats.checkedAgainstRanges,
  )
  if (!unchecked) return null

  return (
    <Alert className="border-amber-500/40 bg-amber-500/10">
      <TriangleAlert />
      <AlertTitle>This riven may not match the game</AlertTitle>
      <AlertDescription>
        It may have been entered before Update 44.1.3 removed riven
        dispositions, which changed the numbers on existing rivens.
      </AlertDescription>
    </Alert>
  )
}
