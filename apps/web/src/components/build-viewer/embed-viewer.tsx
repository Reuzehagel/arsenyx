import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import type { BrowseCategory } from "@arsenyx/shared/warframe/types"

import { useLoadoutStats } from "@/components/build-loadout/use-loadout-stats"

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
