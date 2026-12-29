// @vitest-environment happy-dom
import type { Mod } from "@arsenyx/shared/warframe/types"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import type { ExtrasState } from "@/lib/build/extras"
import type { DetailItem } from "@/lib/catalog"

import { ItemSidebar } from "./item-sidebar"

afterEach(cleanup)

const mod = (name: string, stat: string): Mod => ({
  uniqueName: `/Mods/${name}`,
  name,
  polarity: "madurai",
  rarity: "Common",
  baseDrain: 4,
  fusionLimit: 0,
  compatName: "Melee",
  type: "Melee Mod",
  tradable: true,
  levelStats: [{ stats: [stat] }],
})
const OVERLOAD = mod(
  "Condition Overload",
  "+80% Melee Damage per Status Type affecting the target",
)
const PRESSURE = mod("Pressure Point", "+120% Melee Damage")
const SWORD = {
  uniqueName: "/Weapons/Sword",
  name: "Sword",
  attacks: [{ name: "Normal Attack", damage: { slash: 100 } }],
} as unknown as DetailItem

// No `edit`, so this is the build page's read-only panel.
const show = (equipped: Mod) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ItemSidebar
        item={SWORD}
        category="melee"
        extras={{ shards: [], incarnonPerks: [] } as unknown as ExtrasState}
        capacity={{ used: 0, max: 60 }}
        placedMods={{ "normal-0": { mod: equipped, rank: 0 } }}
        placedArcanes={[]}
      />
    </QueryClientProvider>,
  )

it("asks for the statuses on the target only when a mod counts them", () => {
  show(PRESSURE)
  expect(screen.queryByLabelText("Statuses on target")).toBeNull()
})

it("counts the statuses typed, from 0 to 20", () => {
  const { container } = show(OVERLOAD)
  const input = screen.getByLabelText<HTMLInputElement>("Statuses on target")
  const type = (value: string) => fireEvent.change(input, { target: { value } })
  expect(input.value).toBe("0")

  type("3")
  expect(container.textContent).toContain("340")

  type("25")
  expect(input.value).toBe("20")
  expect(container.textContent).toContain("1700")

  type("")
  expect(input.value).toBe("")
  expect(container.textContent).not.toContain("1700")
  fireEvent.blur(input)
  expect(input.value).toBe("0")
})
