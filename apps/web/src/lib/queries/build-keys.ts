import type { ListSort } from "@arsenyx/shared/api/build-list"
import type { QueryClient } from "@tanstack/react-query"

export type BuildListParams = {
  page: number
  sort: ListSort
  q?: string
  category?: string
  item?: string
  limit?: number
  hasGuide?: boolean
  hasShards?: boolean
}

export type BuildListScope = "public" | "mine" | "bookmarks"

/**
 * Query keys for builds. A build's partners and revisions nest under its
 * detail key on purpose: invalidating `detail(slug)` (a save, an admin
 * visibility change) prefix-matches both, so the history sheet and the
 * related-builds strip refresh with the build. `removeQueries(detail)` on
 * delete drops them too. Every list lives under `lists`, which mutations that
 * change what any list shows (save, delete, fork, admin, org) invalidate.
 */
export const buildKeys = {
  detail: (slug: string) => ["build", slug] as const,
  partners: (slug: string) => ["build", slug, "partners"] as const,
  revisions: (slug: string) => ["build", slug, "revisions"] as const,
  lists: ["builds"] as const,
  // List keys share one (non-literal) type so the list routes can hand any
  // of their queries to the same list view.
  scope: (scope: BuildListScope) => ["builds", scope] as const,
  list: (scope: BuildListScope, params: BuildListParams) => [
    "builds",
    scope,
    params,
  ],
  orgList: (slug: string, params: BuildListParams) => [
    "builds",
    "org",
    slug.toLowerCase(),
    params,
  ],
  profileList: (username: string, params: BuildListParams) => [
    "builds",
    "profile",
    username.toLowerCase(),
    params,
  ],
  partnerSearch: (q: string) => ["builds", "search", "mine", q] as const,
  overframeTargets: (
    overframeId: string,
    itemUniqueName: string,
    category: string,
  ) =>
    [
      "builds",
      "overframe-targets",
      overframeId,
      itemUniqueName,
      category,
    ] as const,
}

/** After a build is deleted: forget it and refresh the lists that showed it. */
export function dropBuild(qc: QueryClient, slug: string) {
  qc.removeQueries({ queryKey: buildKeys.detail(slug) })
  void qc.invalidateQueries({ queryKey: buildKeys.lists })
}
