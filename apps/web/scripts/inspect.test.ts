import { decodeBuildDoc } from "@arsenyx/shared/warframe/build-codec"
import { expect, it } from "vitest"

import { inspect } from "./inspect"

it("reports the bonus element slot from the editor's own layout (#524)", () => {
  expect(inspect({ query: "dual-coda-torxica" })).toContain(
    "bonus element slot: yes",
  )
  expect(inspect({ query: "Boar Prime" })).toContain("bonus element slot: no")
})

it("checks mod fit and links the same loadout", () => {
  const out = inspect({
    query: "boar-prime",
    mods: ["Point Blank", "Rifle Ammo Mutation"],
  })
  expect(out).toContain("Point Blank: fits")
  expect(out).toContain("Rifle Ammo Mutation: does not fit")
  expect(out).not.toContain("[Incarnon Form]")

  const share = new URL(out.split("open: ")[1]).searchParams.get("share")
  const mods = decodeBuildDoc(share ?? "")?.variants[0].normalSlots.flatMap(
    (s) => (s.mod ? [s.mod.uniqueName] : []),
  )
  expect(mods).toEqual(["/Lotus/Upgrades/Mods/Shotgun/WeaponDamageAmountMod"])
})

it("prints the riven ranges the dialog enforces", () => {
  expect(inspect({ query: "boar-prime", riven: true })).toMatch(
    /riven \(shotgun;[\s\S]*Multishot: 97–195.5 \/ 64–118.5/,
  )
})

it("shows archwing suits and companions without a frame's rank-up bonus", () => {
  expect(inspect({ query: "odonata" })).toContain("health: 425 →")
  expect(inspect({ query: "carrier" })).toContain("health: 560 →")
})
