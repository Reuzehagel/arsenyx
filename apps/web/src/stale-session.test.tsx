// @vitest-environment happy-dom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { useSyncExternalStore } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { requireUser, signInOn401 } from "@/lib/auth-guards"
import { apiCall } from "@/lib/util/api-client"
import { Route as SignIn } from "@/routes/_app/auth.signin"

// A session that ended while the app was open: useSession still has it in
// memory, the server doesn't, and its 60 s cookie cache may still say yes.

const session = vi.hoisted(() => ({
  memory: null as object | null,
  server: null as object | null,
  cookieCache: null as object | null,
  error: null as { status: number } | null,
  asked: 0,
  listeners: new Set<() => void>(),
}))
vi.mock("@/lib/auth-client", () => {
  const refetch = async () => {
    if (!session.error) session.memory = session.server
    for (const l of session.listeners) l()
  }
  return {
    authClient: {
      getSession: async (o?: { query?: { disableCookieCache?: boolean } }) => {
        session.asked++
        if (session.error) return { data: null, error: session.error }
        const cached = !o?.query?.disableCookieCache && session.cookieCache
        return { data: cached || session.server, error: null }
      },
      useSession: () => ({
        data: useSyncExternalStore(
          (l) => {
            session.listeners.add(l)
            return () => session.listeners.delete(l)
          },
          () => session.memory,
        ),
        isPending: false,
        refetch,
      }),
    },
  }
})

const USER = { user: { id: "u1" } }
beforeEach(() => {
  session.memory = USER
  session.server = null
  session.cookieCache = null
  session.error = null
  vi.stubGlobal("fetch", async () =>
    Response.json({ error: "unauthorized" }, { status: 401 }),
  )
  session.asked = 0
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(href: string) {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/bookmarks",
        beforeLoad: ({ location }) => requireUser(location.href),
        component: () => "Your bookmarks",
        errorComponent: () => "Something went wrong",
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/builds/mine",
        beforeLoad: ({ location }) => requireUser(location.href),
        loader: ({ location }) =>
          apiCall("/builds/mine", { codes: { default: "failed" } }).catch(
            signInOn401(location.href),
          ),
      }),
      SignIn.update({
        id: "/auth/signin",
        path: "/auth/signin",
        getParentRoute: () => root,
      } as never),
    ] as never) as never,
    history: createMemoryHistory({ initialEntries: [href] }),
    context: {} as never,
  })
  // Fetches the route's split component chunk, which is slow under Vitest.
  await router.load()
  render(<RouterProvider router={router as never} />)
  return () => router.state.location
}

it("stays on sign-in once the session ended, and lets the visitor sign in", async () => {
  const location = await open("/bookmarks?page=2")
  const github = await screen.findByRole("button", {
    name: "Continue with GitHub",
  })
  await waitFor(() => expect(github).toHaveProperty("disabled", false))
  expect(location().pathname).toBe("/auth/signin")
  expect(location().search).toEqual({ redirect: "/bookmarks?page=2" })
  // Once by the guard, once by the sign-in page.
  expect(session.asked).toBe(2)
})

it("doesn't loop when only the cookie cache still has the session", async () => {
  session.cookieCache = USER
  const location = await open("/builds/mine")
  const github = await screen.findByRole("button", {
    name: "Continue with GitHub",
  })
  await waitFor(() => expect(github).toHaveProperty("disabled", false))
  expect(location().pathname).toBe("/auth/signin")
  expect(session.asked).toBe(2)
})

it.each([429, 500])(
  "shows an error, not sign-in, when the session check answers %i",
  async (status) => {
    session.error = { status }
    const location = await open("/bookmarks")
    await screen.findByText("Something went wrong")
    expect(location().pathname).toBe("/bookmarks")
    expect(session.asked).toBe(1)
  },
)

it("lets someone sign in while the session check fails", async () => {
  session.error = { status: 500 }
  const location = await open("/auth/signin?redirect=%2Fbookmarks")
  const github = await screen.findByRole("button", {
    name: "Continue with GitHub",
  })
  await waitFor(() => expect(session.asked).toBe(1))
  expect(github).toHaveProperty("disabled", false)
  expect(location().pathname).toBe("/auth/signin")
})

it("returns someone who is signed in after all", async () => {
  session.server = USER
  const location = await open("/auth/signin?redirect=%2Fbookmarks%3Fpage%3D2")
  await screen.findByText("Your bookmarks")
  expect(location().href).toBe("/bookmarks?page=2")
})
