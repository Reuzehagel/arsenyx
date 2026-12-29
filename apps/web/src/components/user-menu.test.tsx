// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { Toaster } from "sonner"
import { afterEach, expect, it, vi } from "vitest"

import { ThemeProvider } from "./theme-provider"
import { UserMenu } from "./user-menu"

vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useLocation: () => ({ pathname: "/", href: "/" }),
  useNavigate: () => vi.fn(),
}))
vi.mock("@/components/link", () => ({ Link: () => null }))
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({
      data: { user: { id: "u1", name: "Dana", email: "d@x.test" } },
      isPending: false,
    }),
  },
}))
// Loaded up front: the first import can outlast findByRole's one second.
const settingsDialog = await vi.importActual("./settings-dialog")
let fileGone = false
vi.mock("./settings-dialog", () => {
  if (fileGone) throw new Error("Failed to fetch dynamically imported module")
  return settingsDialog
})
vi.mock("@/lib/queries/org-query", () => ({
  myOrgsQuery: () => ({
    queryKey: ["orgs"],
    queryFn: () => ({ memberships: [] }),
  }),
}))

afterEach(cleanup)

function renderMenu() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider>
        <UserMenu />
        <Toaster />
      </ThemeProvider>
    </QueryClientProvider>,
  )
  return screen.getByLabelText("Open user menu")
}

async function clickSettings(menuButton: HTMLElement) {
  menuButton.focus()
  fireEvent.click(menuButton)
  fireEvent.click(await screen.findByRole("menuitem", { name: "Settings" }))
}

it("keeps the page and offers a reload when the dialog's file is gone, and retries", async () => {
  fileGone = true
  const menuButton = renderMenu()

  await clickSettings(menuButton)
  await screen.findByText("A new version of Arsenyx is available")
  screen.getByRole("button", { name: "Reload" })
  expect(menuButton.isConnected).toBe(true)
  expect(screen.queryByRole("dialog")).toBeNull()

  fileGone = false
  await clickSettings(menuButton)
  await screen.findByRole("dialog", { name: "Settings" })
})

it("moves focus into Settings and back to the menu button, every time", async () => {
  const menuButton = renderMenu()

  // The first open loads the dialog, the second finds it mounted.
  for (let i = 0; i < 2; i++) {
    await clickSettings(menuButton)
    const dialog = await screen.findByRole("dialog", { name: "Settings" })
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true),
    )

    fireEvent.keyDown(document.activeElement!, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(menuButton))
  }
})
