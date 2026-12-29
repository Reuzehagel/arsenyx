import { QueryClient } from "@tanstack/react-query"
import { expect, it, vi } from "vitest"

import { overframeTargetsQuery } from "./overframe-query"

const apiCall = vi.hoisted(() => vi.fn(async (_path: string) => []))
vi.mock("@/lib/util/api-client", () => ({ apiCall }))

it("asks for builds of the imported form of an item with two", async () => {
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  await qc.fetchQuery(overframeTargetsQuery("1", "/Vinquibus", "primary"))
  await qc.fetchQuery(overframeTargetsQuery("1", "/Vinquibus", "melee"))
  expect(apiCall.mock.calls.map(([path]) => path)).toEqual([
    "/imports/overframe/1/targets?item=%2FVinquibus&category=primary",
    "/imports/overframe/1/targets?item=%2FVinquibus&category=melee",
  ])
})
