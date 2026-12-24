// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import type { ItemsIndex } from "@/lib/catalog"
import { itemsIndexQuery } from "@/lib/queries/items-index-query"

import { CommandPalette } from "./command-palette"

const navigate = vi.hoisted(() => vi.fn())
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useNavigate: () => navigate,
}))
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: null }) },
}))

const frame = (name: string) => ({
  uniqueName: `/${name}`,
  name,
  slug: name.toLowerCase().replaceAll(" ", "-"),
  category: "warframes",
  displayClass: "Warframe",
})

function openPalette() {
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  qc.setQueryData(itemsIndexQuery.queryKey, {
    warframes: ["Rhino Prime", "Rhino", "Volt"].map(frame),
  } as unknown as ItemsIndex)
  render(
    <QueryClientProvider client={qc}>
      <CommandPalette open onOpenChange={() => {}} />
    </QueryClientProvider>,
  )
  return screen.getByPlaceholderText("Search items or pages…")
}

const settle = () => act(() => new Promise((r) => setTimeout(r, 250)))

beforeEach(() => navigate.mockClear())
afterEach(cleanup)

it("Enter opens what was typed, even before the results catch up", () => {
  const input = openPalette()
  fireEvent.change(input, { target: { value: "volt" } })
  fireEvent.keyDown(input, { key: "Enter" })
  expect(navigate.mock.calls).toEqual([
    [
      {
        to: "/browse/$category/$slug",
        params: { category: "warframes", slug: "volt" },
      },
    ],
  ])
})

it("Enter on a fast query that matches no item searches builds for it", () => {
  const input = openPalette()
  fireEvent.change(input, { target: { value: "zzzz" } })
  fireEvent.keyDown(input, { key: "Enter" })
  expect(navigate.mock.calls).toEqual([
    [{ to: "/builds", search: { q: "zzzz" } }],
  ])
})

it("puts an item's exact name before longer names", async () => {
  const input = openPalette()
  fireEvent.change(input, { target: { value: "rhino" } })
  await settle()
  const rows = screen.getAllByRole("option").map((el) => el.textContent)
  expect(rows.slice(0, 2)).toEqual(["RhinoWarframes", "Rhino PrimeWarframes"])
})

it("still finds items by class", async () => {
  const input = openPalette()
  fireEvent.change(input, { target: { value: "volt warframe" } })
  await settle()
  expect(screen.getAllByRole("option")[0].textContent).toBe("VoltWarframes")
})
