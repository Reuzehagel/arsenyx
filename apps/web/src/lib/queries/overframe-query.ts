import type { OverframeTargetsResponse } from "@arsenyx/shared/warframe/overframe-wire"
import type { BrowseCategory } from "@arsenyx/shared/warframe/types"
import { queryOptions, useMutation } from "@tanstack/react-query"

import { apiCall } from "@/lib/util/api-client"

import { buildKeys } from "./build-keys"

/** The caller's builds of an item that an import of Overframe build
 *  `overframeId` can update. */
export const overframeTargetsQuery = (
  overframeId: string,
  itemUniqueName: string,
  category: BrowseCategory,
) =>
  queryOptions({
    queryKey: buildKeys.overframeTargets(overframeId, itemUniqueName, category),
    queryFn: () =>
      apiCall<OverframeTargetsResponse>(
        `/imports/overframe/${overframeId}/targets?item=${encodeURIComponent(itemUniqueName)}&category=${category}`,
      ),
  })

/** Points an Overframe build at a variant of one of the caller's builds, so
 *  the next import of it finds that variant. */
export function useLinkOverframeBuild(overframeId: string | undefined) {
  return useMutation({
    mutationFn: (target: { slug: string; variantId: string }) =>
      apiCall<void>(`/imports/overframe/${overframeId}/link`, {
        method: "PUT",
        json: target,
        codes: { default: "Couldn't link the build" },
      }),
  })
}
