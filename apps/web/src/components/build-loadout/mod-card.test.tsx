// @vitest-environment happy-dom
import type { Mod } from "@arsenyx/shared/warframe/types"
import { fireEvent, render } from "@testing-library/react"
import { expect, it } from "vitest"

import { ModCard } from "./mod-card"

const mod: Mod = {
  uniqueName: "/test/mod",
  name: "Breach",
  polarity: "madurai",
  rarity: "Common",
  baseDrain: 7,
  fusionLimit: 0,
  type: "Plexus",
  tradable: false,
}

it("a mod without a capacity cost shows none in its hover card either", () => {
  const card = (hideDrain: boolean) => {
    const view = render(<ModCard mod={mod} hideDrain={hideDrain} />)
    fireEvent.mouseEnter(view.container.firstElementChild!)
    const text = document.querySelector(".animate-mod-card-expand")!.textContent
    view.unmount()
    return text
  }
  expect(card(false)).toContain("7")
  expect(card(true)).not.toContain("7")
})
