// @vitest-environment happy-dom
import { QueryClient } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import {
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"

import { Route as BookmarksRoute } from "@/routes/_app/bookmarks"
import { Route as MineRoute } from "@/routes/_app/builds.mine"

const getSession = vi.hoisted(() => vi.fn())
vi.mock("@/lib/auth-client", () => ({ authClient: { getSession } }))

// The first visit to a page transforms its split component, which can pass the
// default 5 s on a busy machine.
beforeAll(async () => {
  await MineRoute.options.component?.preload?.()
  await BookmarksRoute.options.component?.preload?.()
}, 30_000)

let signedIn: boolean
// Every request in order: "session", or the list's query string.
let requests: string[]

beforeEach(() => {
  signedIn = true
  requests = []
  getSession.mockImplementation(async () => {
    requests.push("session")
    return { data: signedIn ? { user: { id: "u1" } } : null }
  })
  vi.stubGlobal("fetch", async (url: string) => {
    requests.push(`list${new URL(url).search}`)
    return signedIn
      ? Response.json({ builds: [], total: 0, page: 1, limit: 24 })
      : Response.json({ error: "unauthorized" }, { status: 401 })
  })
})
afterEach(() => vi.unstubAllGlobals())

// The real page routes, mounted the way routeTree.gen.ts does it.
function appRouter() {
  const root = createRootRoute()
  const plain = (path: string) =>
    createRoute({ getParentRoute: () => root, path })
  const page = (route: typeof MineRoute | typeof BookmarksRoute, id: string) =>
    route.update({ id, path: id, getParentRoute: () => root } as never)
  const router = createRouter({
    routeTree: root.addChildren([
      plain("/"),
      plain("/auth/signin"),
      page(MineRoute, "/builds/mine"),
      page(BookmarksRoute, "/bookmarks"),
    ] as never) as never,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: { queryClient: new QueryClient() } as never,
  })
  // A test that times out keeps running: without this its next navigation
  // would add requests to the following test's list.
  onTestFinished(() => {
    router.navigate = () => new Promise(() => {})
  })
  return router
}
const go = (router: ReturnType<typeof appRouter>, href: string) =>
  router.navigate({ href } as never)

const PAGES = ["/builds/mine", "/bookmarks"]

it.each(PAGES)("%s sends a signed-out visitor to sign-in", async (path) => {
  signedIn = false
  const router = appRouter()
  await router.load()
  await go(router, path)
  expect(router.state.location.pathname).toBe("/auth/signin")
  expect(requests).toEqual(["session"])
})

it.each(PAGES)("%s stays guarded when preloaded", async (path) => {
  signedIn = false
  const router = appRouter()
  await router.load()
  await router.preloadRoute({ to: path } as never)
  expect(requests).not.toContain("list")
  expect(requests).toContain("session")
})

it.each(PAGES)("%s checks the session on entry only", async (path) => {
  const router = appRouter()
  await router.load()
  await go(router, path)
  await go(router, `${path}?category=primary`)
  await go(router, `${path}?category=primary&page=2`)
  await go(router, "/")
  await go(router, `${path}?hasGuide=true`)
  expect(requests).toEqual([
    "session",
    "list",
    "list?category=primary",
    "list?page=2&category=primary",
    "session",
    "list?hasGuide=1",
  ])
})

it.each(PAGES)(
  "%s sends a filter change after the session ended to sign-in",
  async (path) => {
    const router = appRouter()
    await router.load()
    await go(router, path)
    signedIn = false
    requests = []
    await go(router, `${path}?category=primary`)
    expect(router.state.location.pathname).toBe("/auth/signin")
    expect(router.state.location.search).toEqual({
      redirect: `${path}?category=primary`,
    })
    expect(requests).toEqual(["list?category=primary"])
  },
)
