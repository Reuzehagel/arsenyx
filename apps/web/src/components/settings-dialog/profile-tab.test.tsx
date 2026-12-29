// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import type { SessionUser } from "@/lib/auth-client"

import { ProfilePanel } from "./profile-tab"

// The API answers a refused name like any other and keeps the old one.
let stored = "Dana"
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    updateUser: async ({ displayUsername }: { displayUsername: string }) => {
      if (displayUsername !== "admin") stored = displayUsername
      return { data: { status: true }, error: null }
    },
    getSession: async () => ({ data: { user: { displayUsername: stored } } }),
  },
}))

afterEach(cleanup)

it.each([
  ["admin", "That name isn't available. Try another one."],
  ["Dana T", "Saved."],
])("answers the display name %s with: %s", async (name, message) => {
  const user = { id: "u1", name: "Dana", displayUsername: "Dana" }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProfilePanel user={user as unknown as SessionUser} />
    </QueryClientProvider>,
  )
  fireEvent.change(screen.getByLabelText("Display username"), {
    target: { value: name },
  })
  fireEvent.click(screen.getByRole("button", { name: "Save" }))
  expect(await screen.findByText(message)).toBeTruthy()
})
