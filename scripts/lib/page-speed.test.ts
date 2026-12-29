import { describe, expect, it } from "bun:test"

import {
  blockingTime,
  layoutShift,
  median,
  nextRun,
  type Run,
  steadyRuns,
  type Variant,
  verdict,
} from "./page-speed"

const run = (page: string, variant: Variant, index = 3500): Run => ({
  page,
  variant,
  index,
  metrics: { lcp: 0, fcp: 0, blocking: 0, shift: 0, bytes: 0 },
})

describe("steadyRuns", () => {
  it("drops runs made while the machine was slow", () => {
    const runs = [run("/", "a", 3500), run("/", "b", 1500), run("/", "b", 3000)]
    expect(steadyRuns(runs).map((r) => r.index)).toEqual([3500, 3000])
  })

  it("drops earlier runs once a faster one shows they were slow", () => {
    const slow = [run("/", "a", 1500), run("/", "b", 1600)]
    expect(steadyRuns(slow)).toHaveLength(2)
    expect(steadyRuns([...slow, run("/", "a", 3500)])).toHaveLength(1)
  })
})

describe("nextRun", () => {
  it("alternates the sides and swaps who goes first each round", () => {
    const runs: Run[] = []
    const order: string[] = []
    for (;;) {
      const next = nextRun(runs, ["/", "/x"], 2)
      if (!next) break
      order.push(next.page + next.variant)
      runs.push(run(next.page, next.variant))
    }
    expect(order.join(" ")).toBe("/a /b /xa /xb /b /a /xb /xa")
  })

  it("repeats a dropped run", () => {
    const kept = [run("/", "a"), run("/", "a"), run("/", "b")]
    expect(nextRun(kept, ["/"], 2)).toMatchObject({ page: "/", variant: "b" })
  })
})

describe("median", () => {
  it("handles odd and even counts without sorting its input", () => {
    const values = [9, 1, 5]
    expect(median(values)).toBe(5)
    expect(values).toEqual([9, 1, 5])
    expect(median([1, 2, 10, 4])).toBe(3)
  })
})

describe("verdict", () => {
  const base = [2000, 2010, 2020, 2030, 2040]
  const plus = (ms: number) => base.map((v) => v + ms)

  it("reports a clear difference in either direction", () => {
    expect(verdict(base, plus(300), 25)).toBe("higher")
    expect(verdict(plus(300), base, 25)).toBe("lower")
  })

  it("calls overlapping or equal runs noise", () => {
    expect(verdict(base, plus(28), 25)).toBe("noise")
    expect(verdict([0, 0, 0, 0, 0], [0, 0, 0, 0, 0], 0)).toBe("noise")
  })

  it("ignores a consistent difference below the floor", () => {
    expect(verdict([0, 0, 0, 0, 0], [9, 9, 9, 9, 9], 20)).toBe("noise")
  })

  it("isn't fooled by one wild run", () => {
    expect(verdict(base, [...base.slice(1), 9000], 5)).toBe("noise")
  })

  it("gives no verdict on too few runs", () => {
    expect(verdict(base.slice(1), plus(300), 25)).toBe("too few runs")
  })
})

describe("blockingTime", () => {
  it("counts time past 50 ms per task, from first paint on", () => {
    const tasks: [number, number][] = [
      [0, 400], // over before paint
      [900, 200], // 100 ms of it after paint
      [2000, 80],
    ]
    expect(blockingTime(tasks, 1000)).toBe(50 + 30)
  })
})

describe("layoutShift", () => {
  it("takes the worst burst, not the sum", () => {
    expect(
      layoutShift([
        [100, 0.1],
        [600, 0.1],
        [5000, 0.05],
      ]),
    ).toBeCloseTo(0.2)
    expect(layoutShift([])).toBe(0)
  })
})
