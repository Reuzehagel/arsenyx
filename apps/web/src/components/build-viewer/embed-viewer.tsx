import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import type { BrowseCategory } from "@arsenyx/shared/warframe/types"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"

import { useLoadoutStats } from "@/components/build-loadout/use-loadout-stats"
import { incarnonEvolutionsQuery } from "@/lib/queries/incarnon-query"

import { BuildViewSurface } from "./build-view-surface"
import { EmbedStrip } from "./embed-strip"
import { useBuildView } from "./use-build-view"

/** The embed's body: the loadout without a sidebar, under a strip that shows
 *  what the sidebar would have. */
export function EmbedViewer({
  onSelectVariant,
  ...input
}: {
  build: BuildDetailResponse
  category: BrowseCategory
  itemSlug: string
  activeIndex: number | undefined
  onSelectVariant: (index: number) => void
}) {
  const view = useBuildView(input)
  const { item, category, loadout, extras } = view
  const { warframeStats } = useLoadoutStats({
    item,
    category,
    placedMods: loadout.placed,
    placedArcanes: loadout.arcanes,
    shards: extras.shards,
  })

  // Switching to a variant with Incarnon perks waits for their file, with no
  // sign of loading, so get it once the first variant is on screen.
  const queryClient = useQueryClient()
  const anyPerks = view.variants.some(
    (v) => v.incarnonEnabled && v.incarnonPerks?.some(Boolean),
  )
  useEffect(() => {
    if (!anyPerks) return
    // A failure left in the cache would break the viewer on the switch.
    queryClient
      .fetchQuery(incarnonEvolutionsQuery)
      .catch(() => queryClient.removeQueries(incarnonEvolutionsQuery))
  }, [anyPerks, queryClient])

  return (
    <div className="flex flex-col gap-4">
      <EmbedStrip
        item={item}
        category={category}
        extras={extras}
        abilityTotals={warframeStats ?? undefined}
        slug={input.build.slug}
      />
      <BuildViewSurface view={view} embed onSelectVariant={onSelectVariant} />
    </div>
  )
}
