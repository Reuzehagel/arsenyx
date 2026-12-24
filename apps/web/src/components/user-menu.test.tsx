// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

// Loaded up front: the first import can outlast findByRole's one second.
import "./settings-dialog"
import { ThemeProvider } from "./theme-provider"
import { UserMenu } from "./user-menu"

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }))
vi.mock("@/components/link", () => ({ Link: () => null }))
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({
      data: { user: { id: "u1", name: "Dana", email: "d@x.test" } },
      isPending: false,
    }),
  },
}))
vi.mock("@/lib/queries/org-query", () => ({
  myOrgsQuery: () => ({
    queryKey: ["orgs"],
    queryFn: () => ({ memberships: [] }),
  }),
}))

afterEach(cleanup)

it("moves focus into Settings and back to the menu button, every time", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider>
        <UserMenu />
      </ThemeProvider>
    </QueryClientProvider>,
  )
  const menuButton = screen.getByLabelText("Open user menu")

  // The first open loads the dialog, the second finds it mounted.
  for (let i = 0; i < 2; i++) {
    menuButton.focus()
    fireEvent.click(menuButton)
    fireEvent.click(await screen.findByRole("menuitem", { name: "Settings" }))
    const dialog = await screen.findByRole("dialog", { name: "Settings" })
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true),
    )

    fireEvent.keyDown(document.activeElement!, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(menuButton))
  }
})
