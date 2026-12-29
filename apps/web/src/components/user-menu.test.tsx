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

import { SIGNED_IN_ATTR, signedInInitScript } from "@/lib/html-head"

import { ThemeProvider } from "./theme-provider"
import { UserMenu } from "./user-menu"

const SIGNED_IN = {
  data: { user: { id: "u1", name: "Dana", email: "d@x.test" } },
  isPending: false,
  error: null as Error | null,
}
let session: Omit<typeof SIGNED_IN, "data"> & {
  data: (typeof SIGNED_IN)["data"] | null
} = SIGNED_IN

vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useLocation: () => ({ pathname: "/", href: "/" }),
  useNavigate: () => vi.fn(),
}))
vi.mock("@/components/link", () => ({ Link: () => null }))
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => session,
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

afterEach(() => {
  cleanup()
  session = SIGNED_IN
})

function renderUserMenu() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider>
        <UserMenu />
        <Toaster />
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

function renderMenu() {
  renderUserMenu()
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

it("remembers the last session answer for the next load, but not a failed check", () => {
  /** What the inline head script puts on <html> when a page loads. */
  const nextLoad = () => {
    document.documentElement.removeAttribute(SIGNED_IN_ATTR)
    // oxlint-disable-next-line typescript/no-implied-eval -- runs the inline <head> script under test
    new Function(signedInInitScript())()
    return document.documentElement.hasAttribute(SIGNED_IN_ATTR)
  }
  const check = (answer: typeof session) => {
    session = answer
    renderUserMenu()
    cleanup()
  }

  check(SIGNED_IN)
  expect(nextLoad()).toBe(true)
  check({ data: null, isPending: true, error: null })
  expect(nextLoad()).toBe(true)
  check({ data: null, isPending: false, error: new Error("offline") })
  expect(nextLoad()).toBe(true)
  check({ data: null, isPending: false, error: null })
  expect(nextLoad()).toBe(false)
})
