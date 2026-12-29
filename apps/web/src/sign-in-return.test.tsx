// @vitest-environment happy-dom
import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, expect, it, vi } from "vitest"

import { BuildActionsMenu } from "@/components/build-viewer/build-actions-menu"
import { SocialActions } from "@/components/build-viewer/social-actions"
import { UserMenu } from "@/components/user-menu"
import { Route as Bookmarks } from "@/routes/_app/bookmarks"
import { Route as Mine } from "@/routes/_app/builds.mine"
import { Route as Import } from "@/routes/_app/import"
import { Route as OrgSettings } from "@/routes/_app/org.$slug_.settings"
import { Route as Profile } from "@/routes/_app/profile.index"

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    getSession: () => Promise.resolve({ data: null }),
    useSession: () => ({ data: null, isPending: false }),
  },
}))

afterEach(cleanup)

const HERE = "/builds/abc?v=2"

/** Open HERE signed out, with `Page` on it. */
async function openPage(Page: () => ReactElement | null) {
  const root = createRootRoute({
    component: () => (
      <>
        <UserMenu />
        <Outlet />
      </>
    ),
  })
  const route = (path: string, component: () => ReactElement | null) =>
    createRoute({ getParentRoute: () => root, path, component })
  const router = createRouter({
    routeTree: root.addChildren([
      route("/builds/$slug", Page),
      route("/auth/signin", () => null),
    ]),
    history: createMemoryHistory({ initialEntries: [HERE] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
  await screen.findByText("Sign in")
  return () => router.state.location
}

const build = { slug: "abc", likeCount: 0, dislikeCount: 0, bookmarkCount: 0 }

it("liking a build signed out signs in and comes back to it", async () => {
  const location = await openPage(() => (
    <SocialActions build={build as BuildDetailResponse} />
  ))
  fireEvent.click(screen.getByLabelText("Like (0)"))
  await waitFor(() => expect(location().pathname).toBe("/auth/signin"))
  expect(location().search).toEqual({ redirect: HERE })
})

it("forking a build signed out signs in and comes back to it", async () => {
  const location = await openPage(() => (
    <BuildActionsMenu
      slug="abc"
      name="Build"
      canDelete={false}
      inOrg={false}
      visibility="PUBLIC"
    />
  ))
  await act(async () => fireEvent.click(screen.getByLabelText("More actions")))
  fireEvent.click(await screen.findByText("Fork"))
  await waitFor(() => expect(location().pathname).toBe("/auth/signin"))
  expect(location().search).toEqual({ redirect: HERE })
})

it("the header's Sign in comes back too, and keeps that on the sign-in page", async () => {
  const location = await openPage(() => null)
  fireEvent.click(screen.getByText("Sign in"))
  await waitFor(() => expect(location().pathname).toBe("/auth/signin"))
  expect(location().search).toEqual({ redirect: HERE })
  await act(async () => fireEvent.click(screen.getByText("Sign in")))
  expect(location().search).toEqual({ redirect: HERE })
})

it.each([
  ["/import?paste=1", Import],
  ["/bookmarks?page=2", Bookmarks],
  ["/builds/mine", Mine],
  ["/profile", Profile],
  ["/org/abc/settings", OrgSettings],
])("%s asks to sign in and comes back", async (href, route) => {
  const beforeLoad = route.options.beforeLoad as unknown as (
    ctx: unknown,
  ) => Promise<unknown>
  const thrown = await beforeLoad({
    location: { href },
    params: { slug: "abc" },
  }).catch((e: unknown) => e)
  expect(thrown).toMatchObject({
    options: { to: "/auth/signin", search: { redirect: href } },
  })
})
