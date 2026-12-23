import { describe, expect, it } from "vitest"

import {
  operatorAmpLabel,
  parseFocusSchool,
  parseOperatorAmp,
} from "./operator-loadout"
import { hasModCapacity } from "./slot-layout"

describe("parseOperatorAmp", () => {
  it.each(["mote-amp", "sirocco", "1-1-1", "7-7-7"])("accepts %s", (v) => {
    expect(parseOperatorAmp(v)).toBe(v)
  })

  it.each(["0-1-1", "8-1-1", "1-1", "custom", "", 3, null])(
    "rejects %s",
    (v) => {
      expect(parseOperatorAmp(v)).toBeUndefined()
    },
  )
})

describe("parseFocusSchool", () => {
  it("drops an unknown school", () => {
    expect(parseFocusSchool("Madurai")).toBeUndefined()
    expect(parseFocusSchool("void")).toBeUndefined()
  })
})

describe("hasModCapacity", () => {
  it("gives Operators artifact mod slots but no capacity", () => {
    expect(hasModCapacity("operators")).toBe(false)
    expect(hasModCapacity("warframes")).toBe(true)
    expect(hasModCapacity("railjack")).toBe(true)
  })
})

describe("operatorAmpLabel", () => {
  it("names prebuilts and keeps modular shorthand", () => {
    expect(operatorAmpLabel("mote-amp")).toBe("Mote Amp")
    expect(operatorAmpLabel("sirocco")).toBe("Sirocco")
    expect(operatorAmpLabel("7-6-1")).toBe("Amp 7-6-1")
  })
})
