/** The parts of `bun run page-speed` that need no browser: which runs count,
 *  what to run next, and whether two sets of numbers really differ. */

export type Variant = "a" | "b"

/** `floor` is the smallest difference worth reporting, in the raw unit
 *  (ms, shift score, bytes); `unit` and `digits` are for printing. */
export const METRICS = {
  lcp: { label: "LCP", floor: 25, unit: "ms", digits: 0 },
  fcp: { label: "FCP", floor: 25, unit: "ms", digits: 0 },
  blocking: { label: "Blocking", floor: 20, unit: "ms", digits: 0 },
  shift: { label: "Shift", floor: 0.005, unit: "", digits: 3 },
  bytes: { label: "Bytes", floor: 256, unit: "KB", digits: 1 },
} as const
export type Metric = keyof typeof METRICS

export interface Run {
  page: string
  variant: Variant
  /** Benchmark index around the run: the browser's speed on a fixed task. */
  index: number
  metrics: Record<Metric, number>
}

/** Below 5 runs a side, no result can clear SURE. */
export const MIN_RUNS = 5
/** A run counts when the browser ran at least this share of its best speed. */
const MIN_SPEED = 0.8
/** 99% in a two-sided rank test (normal approximation). */
const SURE = 2.57

/** Runs made at full speed. The bar rises when a faster run comes in, so an
 *  earlier run can drop out again. */
export function steadyRuns(runs: Run[]): Run[] {
  const best = Math.max(...runs.map((r) => r.index))
  return runs.filter((r) => r.index >= best * MIN_SPEED)
}

/** The next run to make, or null when every page has `wanted` steady runs a
 *  side. Goes round the pages and swaps which side goes first each round. */
export function nextRun(steady: Run[], pages: string[], wanted: number) {
  const todo = pages
    .flatMap((page) =>
      (["a", "b"] as const).map((variant) => ({
        page,
        variant,
        done: steady.filter((r) => r.page === page && r.variant === variant)
          .length,
      })),
    )
    .filter((t) => t.done < wanted)
  const round = Math.min(...todo.map((t) => t.done))
  const due = todo.filter((t) => t.done === round)
  const first = due.filter((t) => t.page === due[0].page)
  return (round % 2 ? first.at(-1) : first[0]) ?? null
}

export function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export type Verdict = "higher" | "lower" | "noise" | "too few runs"

/** Whether `b` differs from `a`. A real difference moves the median by at least
 *  `floor` and puts nearly every run of one side above the other side's
 *  (Mann-Whitney rank test), so one wild run can't invent a difference. It can
 *  hide one: more runs help then. */
export function verdict(a: number[], b: number[], floor: number): Verdict {
  if (Math.min(a.length, b.length) < MIN_RUNS) return "too few runs"
  const delta = median(b) - median(a)
  let wins = 0
  for (const x of a) for (const y of b) wins += y > x ? 1 : y === x ? 0.5 : 0
  const pairs = a.length * b.length
  const deviation = Math.sqrt((pairs * (a.length + b.length + 1)) / 12)
  const sure = Math.abs(wins - pairs / 2) / deviation >= SURE
  if (!sure || Math.abs(delta) < floor) return "noise"
  return delta > 0 ? "higher" : "lower"
}

/** Total blocking time: what each long task holds up past its first 50 ms,
 *  from first paint on. `tasks` are [start, duration]. */
export function blockingTime(tasks: [number, number][], fcp: number): number {
  return tasks.reduce((sum, [start, duration]) => {
    const visible = start + duration - Math.max(start, fcp)
    return sum + Math.max(0, visible - 50)
  }, 0)
}

/** Cumulative layout shift: the worst burst, where a burst has gaps under 1 s
 *  and lasts at most 5 s. `shifts` are [time, score]. */
export function layoutShift(shifts: [number, number][]): number {
  let worst = 0
  let burst = 0
  let start = 0
  let last = -Infinity
  for (const [time, score] of shifts) {
    if (time - last >= 1000 || time - start >= 5000) {
      burst = 0
      start = time
    }
    burst += score
    last = time
    worst = Math.max(worst, burst)
  }
  return worst
}
