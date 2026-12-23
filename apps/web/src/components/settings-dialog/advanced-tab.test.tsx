// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render } from "@testing-library/react"
import { Profiler } from "react"
import { afterEach, expect, it, vi } from "vitest"

import type { SessionUser } from "@/lib/auth-client"

import { AdvancedPanel } from "./advanced-tab"

const user = { id: "u1", name: "Dana", email: "d@x.test" }
vi.mock("@/lib/auth-client", () => ({ authClient: {} }))

afterEach(cleanup)

// The delete dialog's reset once ran in an effect that re-triggered itself.
it("settles after rendering", async () => {
  let commits = 0
  const onRender = () => {
    // Throwing unmounts the tree, so a loop fails the test instead of hanging it.
    if (++commits > 20) throw new Error("render loop")
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Profiler id="panel" onRender={onRender}>
        <AdvancedPanel user={user as unknown as SessionUser} />
      </Profiler>
    </QueryClientProvider>,
  )
  await act(() => new Promise((r) => setTimeout(r, 50)))
  expect(commits).toBeLessThan(10)
})
