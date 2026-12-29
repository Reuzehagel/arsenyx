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

import { requireUser } from "@/lib/auth-guards"
import { Route as SignIn } from "@/routes/_app/auth.signin"

// A session that ended while the app was open: useSession still has it in
// memory, the server doesn't.

const session = vi.hoisted(() => ({
  memory: null as object | null,
  server: null as object | null,
  asked: 0,
  listeners: new Set<() => void>(),
}))
vi.mock("@/lib/auth-client", () => {
  const refetch = async () => {
    session.memory = session.server
    for (const l of session.listeners) l()
  }
  return {
    authClient: {
      getSession: async () => {
        session.asked++
        return { data: session.server }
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
  session.asked = 0
})
afterEach(cleanup)

async function open(href: string) {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/bookmarks",
        beforeLoad: ({ location }) => requireUser(location.href),
        component: () => "Your bookmarks",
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
  session.server = null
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

it("returns someone who is signed in after all", async () => {
  session.server = USER
  const location = await open("/auth/signin?redirect=%2Fbookmarks%3Fpage%3D2")
  await screen.findByText("Your bookmarks")
  expect(location().href).toBe("/bookmarks?page=2")
})
