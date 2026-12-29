// @vitest-environment happy-dom
import type { HelminthAbility, Mod } from "@arsenyx/shared/warframe/types"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import type { DetailItem } from "@/lib/catalog"
import { modsQuery } from "@/lib/queries/mods-query"

import { SearchPanel } from "./search-panel"

afterEach(cleanup)

const augment = {
  uniqueName: "/Augment/RadiantFinish",
  name: "Radiant Finish",
  polarity: "madurai",
  rarity: "Rare",
  baseDrain: 4,
  fusionLimit: 3,
  type: "Warframe",
  compatName: "Excalibur",
  compatItems: ["/Umbra"],
  isAugment: true,
  tradable: true,
  levelStats: [{ stats: ["Radial Blind Augment: Finishers deal more."] }],
} as Mod

it("lists an augment once when the item already takes it and its ability is subsumed", () => {
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  qc.setQueryData(modsQuery.queryKey, [augment])
  const item = {
    uniqueName: "/Umbra",
    name: "Excalibur Umbra",
    modPools: ["Excalibur Umbra"],
  } as unknown as DetailItem
  render(
    <QueryClientProvider client={qc}>
      <SearchPanel
        item={item}
        category="warframes"
        usedModNames={new Set()}
        conflictUniqueNames={new Set()}
        onSelect={() => true}
        helminth={{
          1: { name: "Radial Blind", source: "Excalibur" } as HelminthAbility,
        }}
      />
    </QueryClientProvider>,
  )
  expect(screen.getAllByLabelText("Radiant Finish")).toHaveLength(1)
})
