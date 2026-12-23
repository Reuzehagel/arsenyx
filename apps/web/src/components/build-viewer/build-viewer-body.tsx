import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import type { BrowseCategory } from "@arsenyx/shared/warframe/types"
import { lazy, Suspense, useMemo } from "react"

import { buildTrailEntry } from "@/components/partner-builds/build-trail"
import { RelatedBuildsStrip } from "@/components/partner-builds/related-builds"
import { hasGuideContent } from "@/lib/guide"
import { makeRefResolver } from "@/lib/guide-refs"

import { BuildViewSurface } from "./build-view-surface"
import { useBuildView } from "./use-build-view"
import { ViewerHeader } from "./viewer-header"

// Keeps react-markdown out of the page's chunk for builds without a guide.
const GuideDisplay = lazy(() =>
  import("./guide-display").then((m) => ({ default: m.GuideDisplay })),
)

/** The read-only page body for `/builds/$slug`. */
export function BuildViewerBody({
  build,
  category,
  itemSlug,
  activeIndex: rawActiveIndex,
  onSelectVariant,
}: {
  build: BuildDetailResponse
  category: BrowseCategory
  itemSlug: string
  /** Variant index from `?v=`; undefined is the first variant. */
  activeIndex: number | undefined
  onSelectVariant: (index: number) => void
}) {
  const view = useBuildView({
    build,
    category,
    itemSlug,
    activeIndex: rawActiveIndex,
  })
  const { item, variants, activeIndex, savedAll } = view

  // Memoized so MarkdownBody's anchor renderer keeps a stable component
  // identity across re-renders — a fresh resolver each render would remount
  // every guide-ref hover card (and drop open popovers) on variant switches.
  const resolveGuideRef = useMemo(
    () =>
      makeRefResolver(savedAll.guideRefs?.mods, savedAll.guideRefs?.arcanes),
    [savedAll.guideRefs],
  )
  // Stable identity so the related-builds strip can memoize off it.
  const trailEntry = useMemo(
    () => buildTrailEntry(build, item.imageName, activeIndex),
    [build, item.imageName, activeIndex],
  )
  const activeVariant = variants[activeIndex]

  return (
    <>
      <ViewerHeader
        build={build}
        totalEndoCost={view.totalEndoCost}
        formaCount={view.formaCount}
        category={category}
        itemSlug={itemSlug}
        itemImageName={item.imageName ?? undefined}
      />
      <div className="flex flex-col gap-4">
        <BuildViewSurface view={view} onSelectVariant={onSelectVariant} />
        <RelatedBuildsStrip slug={build.slug} current={trailEntry} />
        {hasGuideContent(build, variants, activeVariant) && (
          <Suspense fallback={<div className="min-h-40" />}>
            <GuideDisplay
              build={build}
              variants={variants}
              activeVariant={activeVariant}
              resolveGuideRef={resolveGuideRef}
            />
          </Suspense>
        )}
      </div>
    </>
  )
}
