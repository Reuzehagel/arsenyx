import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import { clampVariantIndex } from "@arsenyx/shared/warframe/build-doc"
import type {
  HelminthAbility,
  Arcane,
  BrowseCategory,
  Mod,
} from "@arsenyx/shared/warframe/types"
import { getVariants, selectVariant } from "@arsenyx/shared/warframe/variants"
import { useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query"
import { useMemo } from "react"

import { useBuildDerived } from "@/components/build-loadout/use-build-derived"
import { extrasFromSaved } from "@/lib/build/extras"
import { getBuildLayout } from "@/lib/build/layout"
import { loadoutFromSaved } from "@/lib/build/loadout"
import { useFormAxis } from "@/lib/build/use-form-axis"
import {
  type BuildCatalogs,
  loadBuildData,
} from "@/lib/codec/build-codec-adapter"
import { catalogQueriesFor } from "@/lib/queries/build-query"
import { imageMapQuery } from "@/lib/queries/image-map-query"
import { itemQuery } from "@/lib/queries/item-query"
import { modConflictsQuery } from "@/lib/queries/mod-conflicts-query"
import type { staticDataQuery } from "@/lib/queries/static-data-query"

type StaticDataQuery = ReturnType<typeof staticDataQuery<any>>

const NO_ARCANES: Arcane[] = []

/** `results` in the order of `catalogQueriesFor`, or empty. */
const catalogsOf = ([mods, arcanes, helminth]: {
  data: unknown
}[]): BuildCatalogs => ({
  mods: mods?.data as Mod[] | undefined,
  arcanes: arcanes?.data as Arcane[] | undefined,
  helminth: helminth?.data as HelminthAbility[] | undefined,
})

export type BuildView = ReturnType<typeof useBuildView>

/**
 * A saved build as the page and the embed show it. Suspends on the catalog
 * data; only a legacy-shape build needs the full mod/arcane/helminth catalogs
 * (~1.35MB).
 */
export function useBuildView({
  build,
  category,
  itemSlug,
  activeIndex: rawActiveIndex,
}: {
  build: BuildDetailResponse
  category: BrowseCategory
  itemSlug: string
  /** Clamped against the variant count; undefined is the first variant. */
  activeIndex: number | undefined
}) {
  const catalogQueries: readonly StaticDataQuery[] =
    catalogQueriesFor(build.buildData) ?? []
  const catalogs = useSuspenseQueries({
    queries: catalogQueries,
    combine: catalogsOf,
  })
  const { data: item } = useSuspenseQuery(itemQuery(category, itemSlug))
  const { data: imageMap } = useSuspenseQuery(imageMapQuery)
  const { data: conflicts } = useSuspenseQuery(modConflictsQuery)

  const savedAll = useMemo(
    () => loadBuildData(build.buildData, { ...catalogs, imageMap }),
    [build.buildData, catalogs, imageMap],
  )
  const variants = useMemo(() => getVariants(savedAll), [savedAll])
  const activeIndex = clampVariantIndex({ variants }, rawActiveIndex ?? 0)
  const saved = useMemo(
    () => selectVariant(savedAll, activeIndex),
    [savedAll, activeIndex],
  )

  const { effectiveItem, ...formAxis } = useFormAxis(
    item,
    variants,
    activeIndex,
  )
  const layout = useMemo(
    () => getBuildLayout(effectiveItem, category),
    [effectiveItem, category],
  )
  const loadout = useMemo(
    () => loadoutFromSaved(saved, item, category, layout),
    [saved, item, category, layout],
  )
  const extras = useMemo(
    () => extrasFromSaved(saved, item, category),
    [saved, item, category],
  )
  const derived = useBuildDerived({
    item: effectiveItem,
    category,
    layout,
    placed: loadout.placed,
    formaPolarities: loadout.formaPolarities,
    allArcanes: catalogs.arcanes ?? NO_ARCANES,
    hasReactor: extras.hasReactor,
  })

  return {
    build,
    category,
    item: effectiveItem,
    savedAll,
    variants,
    activeIndex,
    formAxis,
    layout,
    loadout,
    extras,
    conflicts,
    ...derived,
  }
}
