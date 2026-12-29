import {
  catalogUrl,
  itemDetailUrl,
} from "@arsenyx/shared/warframe/catalog-files"
import { expect, it } from "vitest"

import { Route as Build } from "@/routes/_app/builds.$slug"
import { Route as Builds } from "@/routes/_app/builds.index"
import { Route as Create } from "@/routes/_app/create"
import { Route as Home } from "@/routes/_app/index"

import { ROUTE_DATA_FILES } from "./route-preloads"

/** The static catalog files a loader asks for, minus per-item ones. */
async function filesLoadedBy(route: { options: { loader?: unknown } }) {
  const files: string[] = []
  const load = async ({ queryKey }: { queryKey: readonly unknown[] }) => {
    const [kind, path] = queryKey
    if (kind === "data" && !String(path).includes("/items/"))
      files.push(String(path))
    // The build loader stops at an unknown category.
    return { item: { category: "none" } }
  }
  const queryClient = {
    ensureQueryData: load,
    prefetchQuery: load,
    getQueryData: () => null,
    getQueriesData: () => [],
  }
  await (route.options.loader as (ctx: unknown) => Promise<unknown>)({
    context: { queryClient },
    params: { slug: "abc" },
    deps: { category: "primary", item: "soma" },
  })
  return files
}

// A file missing here still loads, only later, so nothing else would notice.
it.each([
  ["/", Home],
  ["/builds", Builds],
  ["/create", Create],
  ["/builds/*", Build],
] as const)("%s preloads what its loader asks for", async (path, route) => {
  const loaded = await filesLoadedBy(route)
  expect(loaded).not.toEqual([])
  expect(ROUTE_DATA_FILES[path].map(catalogUrl)).toEqual(
    expect.arrayContaining(loaded),
  )
})

it("/browse/* preloads the item's own file", () => {
  const [file] = ROUTE_DATA_FILES["/browse/*"]
  expect(catalogUrl(file).replace("*", "warframes/ash")).toBe(
    itemDetailUrl("warframes", "ash"),
  )
})
