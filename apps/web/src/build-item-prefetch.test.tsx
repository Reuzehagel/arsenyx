// @vitest-environment happy-dom
import { itemDetailUrl } from "@arsenyx/shared/warframe/catalog-files"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { buildKeys } from "@/lib/queries/build-keys"
import { itemQuery } from "@/lib/queries/item-query"
import { API_URL } from "@/lib/util/constants"
import { Route as BuildRoute } from "@/routes/_app/builds.$slug"

const SOMA = { category: "primary", name: "Soma Prime" }
const SOMA_FILE = itemDetailUrl("primary", "soma-prime")
const LIST_KEY = buildKeys.list("public", { page: 1, sort: "newest" })

// Transforming the page's split component can pass the default 5 s on a busy
// machine.
beforeAll(() => BuildRoute.options.component?.preload?.(), 30_000)

let qc: QueryClient
let requested: string[]
let answerBuild: (r: Response) => void

beforeEach(() => {
  qc = new QueryClient()
  requested = []
  const build = new Promise<Response>((resolve) => (answerBuild = resolve))
  vi.stubGlobal("fetch", (url: string) => {
    requested.push(url.replace(/\?v=.*/, ""))
    return url.startsWith(API_URL) ? build : Promise.resolve(Response.json({}))
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const itemFiles = () => requested.filter((u) => u.includes("/items/"))
const apiCalls = () => requested.filter((u) => u.startsWith(API_URL))
const buildOf = (item: object) =>
  Response.json({ slug: "abc", item, buildData: {}, partners: [] })

const load = () =>
  (BuildRoute.options.loader as unknown as (ctx: unknown) => Promise<unknown>)({
    context: { queryClient: qc },
    params: { slug: "abc" },
  })

/** The item files requested while the build is pending, then in total. */
async function filesAroundBuild(item: object = SOMA) {
  const loaded = load()
  await vi.waitFor(() => expect(apiCalls()).toHaveLength(1))
  const early = itemFiles()
  answerBuild(buildOf(item))
  await loaded
  expect(apiCalls()).toEqual([`${API_URL}/builds/abc`])
  return { early, all: itemFiles() }
}

it("requests a listed build's item once, before the build arrives", async () => {
  qc.setQueryData(LIST_KEY, { builds: [{ slug: "abc", item: SOMA }] })
  expect(await filesAroundBuild()).toEqual({
    early: [SOMA_FILE],
    all: [SOMA_FILE],
  })
})

it("doesn't request an item that is already cached", async () => {
  qc.setQueryData(LIST_KEY, { builds: [{ slug: "abc", item: SOMA }] })
  qc.setQueryData(itemQuery("primary", "soma-prime").queryKey, {} as never)
  expect(await filesAroundBuild()).toEqual({ early: [], all: [] })
})

it("loads the item the build names when the list is out of date", async () => {
  qc.setQueryData(LIST_KEY, {
    builds: [{ slug: "abc", item: { category: "primary", name: "Soma" } }],
  })
  expect((await filesAroundBuild()).all).toContain(SOMA_FILE)
})

it.each([
  ["no list is cached", undefined],
  ["the list doesn't have it", { builds: [{ slug: "other", item: SOMA }] }],
  [
    "its category is unknown",
    { builds: [{ slug: "abc", item: { ...SOMA, category: "constructor" } }] },
  ],
  ["the row has no item", { builds: [{ slug: "abc", name: "Soma" }] }],
  ["the entry isn't a list", { targets: [] }],
  ["the entry is null", null],
])("waits for the build when %s", async (_, cached) => {
  qc.setQueryData(
    buildKeys.overframeTargets("1", "/Lotus/Soma", "primary"),
    cached,
  )
  expect(await filesAroundBuild()).toEqual({ early: [], all: [SOMA_FILE] })
})

it("says a listed build is gone", async () => {
  qc.setQueryData(LIST_KEY, { builds: [{ slug: "abc", item: SOMA }] })
  answerBuild(Response.json({ error: "not_found" }, { status: 404 }))
  const root = createRootRoute()
  const page = BuildRoute.update({
    id: "/builds/$slug",
    path: "/builds/$slug",
    getParentRoute: () => root,
  } as never)
  const router = createRouter({
    routeTree: root.addChildren([page] as never) as never,
    history: createMemoryHistory({ initialEntries: ["/builds/abc"] }),
    context: { queryClient: qc } as never,
  })
  await router.load()
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
  expect(await screen.findByText("Build not found")).toBeTruthy()
  expect(itemFiles()).toEqual([SOMA_FILE])
})
