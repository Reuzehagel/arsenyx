import { describe, expect, it } from "bun:test"

import { findConventionViolations } from "./conventions"

const lines = (file: string, src: string) =>
  findConventionViolations(file, src).map((v) => v.line)

describe("findConventionViolations", () => {
  it("flags a pattern outside its owner", () => {
    expect(
      lines("apps/api/src/routes/x.ts", "  const b = await c.req.json()"),
    ).toEqual([1])
    expect(
      lines("apps/web/src/a.tsx", 'x\nlocalStorage.setItem("k", v)'),
    ).toEqual([2])
    expect(
      lines("apps/web/src/a.ts", 'useQuery({ queryKey: ["me"] })'),
    ).toEqual([1])
  })

  it("allows the owner file, other roots, tests and comments", () => {
    expect(
      lines("apps/web/src/lib/util/storage.ts", "localStorage.getItem(k)"),
    ).toEqual([])
    expect(lines("scripts/x.ts", "await c.req.json()")).toEqual([])
    expect(lines("apps/web/src/a.test.ts", "localStorage.clear()")).toEqual([])
    expect(
      lines("apps/web/src/a.ts", " * saved to localStorage.getItem"),
    ).toEqual([])
    expect(
      lines("apps/web/src/a.ts", "queryKey: [...orgKeys.all, id]"),
    ).toEqual([])
  })

  it("flags I/O state at module scope in Workers code only", () => {
    const api = "apps/api/src/a.ts"
    expect(lines(api, "let client: Promise<Pg> | null = null")).toEqual([1])
    expect(
      lines("apps/web/worker/a.ts", "const db = new PrismaClient()"),
    ).toEqual([1])
    expect(lines(api, "export const cfg = await fetch(u)")).toEqual([1])
    // Settled values, per-request clients and non-Worker code are fine.
    expect(lines(api, "const salted = new Map<string, X>()")).toEqual([])
    expect(lines(api, "  const db = new PrismaClient({ adapter })")).toEqual([])
    expect(
      lines("apps/web/src/a.ts", "let p: Promise<X> | null = null"),
    ).toEqual([])
  })
})
