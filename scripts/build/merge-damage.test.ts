import { describe, expect, it } from "bun:test"

import { damageFromDePerShot } from "./merge-damage"

const slots = () => new Array(23).fill(0)

describe("damageFromDePerShot", () => {
  it("maps array indices to element names, dropping zeros", () => {
    const arr = slots()
    arr[0] = 100 // impact
    arr[3] = 50 // heat
    expect(damageFromDePerShot(arr)).toEqual({ impact: 100, heat: 50 })
  })

  it("index 22 is finisher", () => {
    const arr = slots()
    arr[22] = 1500
    expect(damageFromDePerShot(arr)).toEqual({ finisher: 1500 })
  })

  it("throws on damage in an unnamed slot", () => {
    const arr = slots()
    arr[18] = 10
    expect(() => damageFromDePerShot(arr)).toThrow("slot 18")
  })

  it("throws when DE changes the array length", () => {
    expect(() => damageFromDePerShot(new Array(20).fill(0))).toThrow("20 slots")
  })

  it("returns undefined for empty / all-zero / missing input", () => {
    expect(damageFromDePerShot(undefined)).toBeUndefined()
    expect(damageFromDePerShot([])).toBeUndefined()
    expect(damageFromDePerShot(slots())).toBeUndefined()
  })
})
