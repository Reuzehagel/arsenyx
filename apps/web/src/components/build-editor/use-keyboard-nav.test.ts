import type { SlotId } from "@arsenyx/shared/warframe/build-data"
import { describe, expect, it } from "vitest"

import { nextSlot } from "./use-keyboard-nav"

/** Rows of slots, each row centered, as the grid draws them. */
const draw = (...rows: SlotId[][]) =>
  rows.flatMap((row, r) =>
    row.map((id, c) => ({
      id,
      x: (c - (row.length - 1) / 2) * 200,
      y: r * 124,
    })),
  )
const normals = (from: number, to: number): SlotId[] =>
  Array.from({ length: to - from }, (_, i) => `normal-${from + i}` as const)

describe("arrow keys between slots", () => {
  it("follow the row length the grid wrapped to", () => {
    const wide = draw(normals(0, 5), normals(5, 10))
    const narrow = draw(normals(0, 4), normals(4, 8), normals(8, 10))
    expect(nextSlot(wide, "normal-1", "down")).toBe("normal-6")
    expect(nextSlot(narrow, "normal-1", "down")).toBe("normal-5")
    expect(nextSlot(narrow, "normal-7", "down")).toBe("normal-9")
  })

  it("stay in the row and stop at its ends", () => {
    const grid = draw(["aura-0", "exilus"], normals(0, 4), normals(4, 8))
    expect(nextSlot(grid, "normal-1", "right")).toBe("normal-2")
    expect(nextSlot(grid, "normal-3", "right")).toBe("normal-3")
    expect(nextSlot(grid, "normal-4", "left")).toBe("normal-4")
    expect(nextSlot(grid, "aura-0", "up")).toBe("aura-0")
  })

  it("cross between rows of different lengths by position", () => {
    const grid = draw(["aura-0", "exilus"], normals(0, 4))
    expect(nextSlot(grid, "normal-0", "up")).toBe("aura-0")
    expect(nextSlot(grid, "normal-3", "up")).toBe("exilus")
    expect(nextSlot(grid, "exilus", "down")).toBe("normal-2")
  })
})
