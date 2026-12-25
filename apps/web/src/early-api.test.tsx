// @vitest-environment happy-dom
import { RESERVED_BUILD_SUBPATHS } from "@arsenyx/shared/seo/site"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ThemeProvider } from "@/components/theme-provider"
import { earlyApiScript } from "@/lib/html-head"
import { apiFetch } from "@/lib/util/api-client"
import { API_URL } from "@/lib/util/constants"
import { dropEarlyResponseOnLeave } from "@/lib/util/early-api"
import { routeTree } from "@/routeTree.gen"

// better-auth keeps the real `fetch` it saw at import, so the stub below can't reach it.
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: null, isPending: false }) },
}))

const requests = vi.fn<(url: string, init?: RequestInit) => void>()
/** The build requests sent so far, by the head script and the app alike. */
const buildRequests = () =>
  requests.mock.calls
    .map(([url]) => url)
    .filter((url) => url.startsWith(`${API_URL}/builds`))
    .map((url) => url.slice(API_URL.length))

let status = 200
beforeEach(() => {
  status = 200
  requests.mockClear()
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    requests(url, init)
    return url.startsWith(`${API_URL}/builds`)
      ? Response.json({ builds: [], total: 0, limit: 24, item: {} }, { status })
      : Response.json({})
  })
})
afterEach(() => {
  cleanup()
  window.__earlyApi = undefined
})

/** Runs the inline script against a fake URL. */
function runHeadScript(url: string) {
  const { pathname, search } = new URL(url, "https://site.test")
  // oxlint-disable-next-line typescript/no-implied-eval -- runs the inline <head> script under test
  new Function(
    "location",
    earlyApiScript(
      API_URL,
      [...RESERVED_BUILD_SUBPATHS].map((s) => `/builds/${s}`),
    ),
  )({
    pathname,
    search,
  })
}

function openApp(url: string) {
  // staleTime as in main.tsx: without it a page refetches what its loader read.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient },
  })
  dropEarlyResponseOnLeave(router)
  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router as never} />
      </QueryClientProvider>
    </ThemeProvider>,
  )
  return router
}

describe("early API request", () => {
  // The app's own requests are the reference: a changed default sort or limit
  // must fail here rather than double every page load.
  it.each([
    ["/", "/builds?sort=trending&limit=6"],
    ["/?utm=x", "/builds?sort=trending&limit=6"],
    ["/builds", "/builds?sort=updated"],
    ["/builds/aB3_x-9zQk", "/builds/aB3_x-9zQk"],
    ["/builds/aB3_x-9zQk?v=1", "/builds/aB3_x-9zQk"],
  ])(
    "sends what %s itself requests, and nothing twice",
    async (url, api) => {
      openApp(url)
      // The first visit to a route also transforms its lazy chunk.
      await waitFor(() => expect(buildRequests()).toEqual([api]), {
        timeout: 10_000,
      })
      cleanup()
      requests.mockClear()

      runHeadScript(url)
      expect(requests.mock.calls).toEqual([
        [API_URL + api, { credentials: "include" }],
      ])
      openApp(url)
      await waitFor(() => expect(window.__earlyApi).toBeUndefined())
      await new Promise((r) => setTimeout(r, 50))
      expect(buildRequests()).toEqual([api])
    },
    20_000,
  )

  it.each([
    "/builds?page=2",
    "/builds?utm=x",
    "/builds/",
    "/builds/mine",
    "/builds/MINE",
    "/builds/a%20b",
    "/builds/%61bc",
    "/builds/abc/",
    "/builds/abc/x",
    "/browse",
    "/create",
  ])("leaves %s to the app", (url) => {
    runHeadScript(url)
    expect(requests).not.toHaveBeenCalled()
  })

  it("answers one GET for its path, then goes to the network", async () => {
    runHeadScript("/builds/abc")
    await apiFetch("/builds/abc/like", { method: "POST" })
    await apiFetch("/builds/abc", { method: "DELETE" })
    await apiFetch("/builds/abc?view=0")
    expect(requests).toHaveBeenCalledTimes(4)
    await apiFetch("/builds/abc")
    expect(requests).toHaveBeenCalledTimes(4)
    await apiFetch("/builds/abc")
    expect(requests).toHaveBeenCalledTimes(5)
  })

  it("fails like a normal request, and a retry goes to the network", async () => {
    status = 500
    runHeadScript("/builds/abc")
    await expect(apiFetch("/builds/abc")).rejects.toMatchObject({ status: 500 })
    expect(requests).toHaveBeenCalledTimes(1)
    status = 200
    await apiFetch("/builds/abc")
    expect(requests).toHaveBeenCalledTimes(2)
  })

  it("is dropped when the visitor leaves before using it", async () => {
    const router = openApp("/about")
    window.__earlyApi = {
      path: "/builds/abc",
      response: Promise.resolve(Response.json({})),
    }
    await router.navigate({ to: "/about", hash: "x" })
    expect(window.__earlyApi).toBeDefined()
    await router.navigate({ to: "/terms" })
    expect(window.__earlyApi).toBeUndefined()
  })
})
