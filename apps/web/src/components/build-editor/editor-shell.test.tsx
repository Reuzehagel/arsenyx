// @vitest-environment happy-dom
import type { Mod } from "@arsenyx/shared/warframe/types"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Window } from "happy-dom"
import { Suspense } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { DROP_SLOT_ATTR } from "@/components/build-loadout/dom-attrs"
import type { DetailItem } from "@/lib/catalog"
import { arcanesQuery } from "@/lib/queries/arcanes-query"
import { buildKeys } from "@/lib/queries/build-keys"
import { helminthQuery } from "@/lib/queries/helminth-query"
import { incarnonAdapterImagesQuery } from "@/lib/queries/incarnon-query"
import { itemQuery } from "@/lib/queries/item-query"
import { modConflictsQuery } from "@/lib/queries/mod-conflicts-query"
import { modsQuery } from "@/lib/queries/mods-query"

import { EditorShell } from "./editor-shell"
import type { RivenDialogValues } from "./riven-dialog"

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useNavigate: () => () => {},
  Link: () => null,
}))
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: null }) },
}))

vi.mock("./riven-dialog", () => ({
  RivenDialog: ({
    onConfirm,
  }: {
    onConfirm: (values: RivenDialogValues) => void
  }) => (
    <button
      type="button"
      onClick={() =>
        onConfirm({
          rivenStats: { positives: [], negatives: [] },
          drain: 18,
          polarity: "madurai",
        })
      }
    >
      Confirm riven
    </button>
  ),
}))

const renders = vi.hoisted(() => ({ grid: 0, search: 0 }))
vi.mock("@/components/build-loadout/mod-grid", async (original) => {
  const real =
    await original<typeof import("@/components/build-loadout/mod-grid")>()
  return {
    ...real,
    ModGrid: (props: Parameters<typeof real.ModGrid>[0]) => {
      renders.grid++
      return real.ModGrid(props)
    },
  }
})
vi.mock("./mod-search-grid", async (original) => {
  const real = await original<typeof import("./mod-search-grid")>()
  return {
    ...real,
    ModSearchGrid: (props: Parameters<typeof real.ModSearchGrid>[0]) => {
      renders.search++
      return real.ModSearchGrid(props)
    },
  }
})

const mod = (name: string): Mod => ({
  uniqueName: `/Mods/${name}`,
  name,
  polarity: "madurai",
  rarity: "Common",
  baseDrain: 4,
  fusionLimit: 5,
  type: "Primary",
  compatName: "Rifle",
  tradable: true,
})

beforeEach(() => {
  // Node 25's own `localStorage` global shadows happy-dom's.
  const win = new Window()
  vi.stubGlobal("localStorage", win.localStorage)
  vi.stubGlobal("sessionStorage", win.sessionStorage)

  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  qc.setQueryData(itemQuery("primary", "braton").queryKey, {
    name: "Braton",
    uniqueName: "/Braton",
    displayClass: "Rifle",
    modPools: ["Rifle"],
  } as unknown as DetailItem)
  qc.setQueryData(buildKeys.detail(""), null)
  qc.setQueryData(modsQuery.queryKey, [mod("Serration"), mod("Split Chamber")])
  qc.setQueryData(arcanesQuery.queryKey, [])
  qc.setQueryData(helminthQuery.queryKey, [])
  qc.setQueryData(incarnonAdapterImagesQuery.queryKey, {})
  qc.setQueryData(modConflictsQuery.queryKey, {})
  render(
    <QueryClientProvider client={qc}>
      <Suspense fallback={null}>
        <EditorShell
          search={{ item: "braton", category: "primary" }}
          onResetToSaved={() => {}}
          onCreated={() => {}}
        />
      </Suspense>
    </QueryClientProvider>,
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const slot = (id: string) =>
  document.querySelector<HTMLElement>(`[${DROP_SLOT_ATTR}="${id}"]`)!
const slotLabel = (id: string) =>
  slot(id).querySelector("[aria-pressed]")!.getAttribute("aria-label")

/** Drag a card of the mod list onto a slot. */
async function drop(name: string, id: string) {
  document.elementFromPoint = () => slot(id)
  const at = (clientX: number) => ({
    clientX,
    clientY: 0,
    button: 0,
    pointerId: 1,
    pointerType: "mouse",
  })
  fireEvent.pointerDown(screen.getByLabelText(name), at(0))
  fireEvent.pointerMove(window, at(50))
  fireEvent.pointerUp(window, at(50))
  // The gesture eats the click that follows a drop, until its timer runs.
  await act(() => new Promise((r) => setTimeout(r, 0)))
}

it("dropping the Riven card asks for its stats before placing it", async () => {
  await drop("Riven Mod", "normal-2")
  expect(slotLabel("normal-2")).toBe("Mod slot: empty")
  fireEvent.click(screen.getByText("Confirm riven"))
  expect(slotLabel("normal-2")).toBe("Mod slot: Riven Mod, rank 8")
})

it("dropping on the slot that is getting an Alternate sets the Alternate", async () => {
  await drop("Serration", "normal-0")
  fireEvent.click(screen.getByLabelText("Add alternate mod"))
  await drop("Split Chamber", "normal-0")
  expect(slotLabel("normal-0")).toBe("Mod slot: Serration, rank 5")
  expect(screen.getByLabelText("Alternate: Split Chamber")).toBeTruthy()
})

it("dropping on another slot while picking an Alternate places the mod there", async () => {
  await drop("Serration", "normal-0")
  fireEvent.click(screen.getByLabelText("Add alternate mod"))
  await drop("Split Chamber", "normal-1")
  expect(slotLabel("normal-0")).toBe("Mod slot: Serration, rank 5")
  expect(slotLabel("normal-1")).toBe("Mod slot: Split Chamber, rank 5")
})

it("typing in the guide leaves the mod grid and the search alone", async () => {
  await drop("Serration", "normal-0")
  const before = { ...renders }
  const summary = screen.getByLabelText<HTMLInputElement>("Summary")
  fireEvent.change(summary, { target: { value: "For Steel Path" } })
  expect(summary.value).toBe("For Steel Path")
  expect(renders).toEqual(before)
})
