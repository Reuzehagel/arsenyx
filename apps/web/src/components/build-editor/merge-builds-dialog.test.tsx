// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { extrasFromSaved } from "@/lib/build/extras"
import type { DetailItem } from "@/lib/catalog"
import { mergeSourceQuery } from "@/lib/queries/build-query"
import { helminthQuery } from "@/lib/queries/helminth-query"

import { MergeBuildsDialog } from "./merge-builds-dialog"

afterEach(cleanup)

/** Open the dialog on the Vinquibus gun and load one build link. */
function loadBuild(category: string, itemName: string) {
  const item = { uniqueName: "/Bayonet", name: "Vinquibus" } as DetailItem
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  qc.setQueryData(helminthQuery.queryKey, [])
  qc.setQueryData(mergeSourceQuery("abc").queryKey, {
    slug: "abc",
    name: "Other build",
    item: { uniqueName: "/Bayonet", name: itemName, category },
    buildData: { version: 1, slots: {} },
  } as never)
  render(
    <QueryClientProvider client={qc}>
      <MergeBuildsDialog
        item={item}
        category="primary"
        currentVariants={[]}
        currentExtras={extrasFromSaved({}, item, "primary")}
        sharesForma
        allMods={[]}
        allArcanes={[]}
        onAdd={() => {}}
        onClose={() => {}}
      />
    </QueryClientProvider>,
  )
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "https://www.arsenyx.com/builds/abc" },
  })
  fireEvent.click(screen.getByText("Load builds"))
}

// Vinquibus is two items with one uniqueName, as is every Kitgun chamber.
it("refuses a build of the item's other form", async () => {
  loadBuild("melee", "Vinquibus (Melee)")
  expect((await screen.findByRole("alert")).textContent).toBe(
    '"Other build" is for Vinquibus (Melee), not Vinquibus.',
  )
})

it("takes a build of the same item", async () => {
  loadBuild("primary", "Vinquibus")
  expect(await screen.findByText("Add 1 variant")).toBeTruthy()
})
