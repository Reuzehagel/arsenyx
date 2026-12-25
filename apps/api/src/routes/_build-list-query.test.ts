import { beforeEach, describe, expect, it, vi } from "vitest"

import { Prisma } from "../generated/prisma/client"
import { parseListQuery, runList } from "./_build-list"

// Each statement takes the next queued result.
const results: unknown[][] = []
const statements: Prisma.Sql[] = []
vi.mock("../db", () => ({
  prisma: {},
  sql: async (query: Prisma.Sql) => {
    statements.push(query)
    return results.shift() ?? []
  },
}))

// Minimal stand-in for the Hono context slice parseListQuery reads.
function ctx(query: Record<string, string>) {
  return { req: { query: (k: string) => query[k] } }
}

describe("parseListQuery", () => {
  it("leaves boolean filters unset when absent", () => {
    const f = parseListQuery(ctx({}))
    expect(f.hasGuide).toBeUndefined()
    expect(f.hasShards).toBeUndefined()
  })

  it("parses hasGuide=false as a real filter, not an absent one", () => {
    // The bug in issue #319: `false` used to collapse to the same value as
    // "param omitted", so there was no way to ask for builds WITHOUT a guide.
    expect(parseListQuery(ctx({ hasGuide: "false" })).hasGuide).toBe(false)
    expect(parseListQuery(ctx({ hasGuide: "False" })).hasGuide).toBe(false)
    expect(parseListQuery(ctx({ hasGuide: "0" })).hasGuide).toBe(false)
  })

  it("still accepts the =1 form the web client sends", () => {
    const f = parseListQuery(ctx({ hasGuide: "1", hasShards: "1" }))
    expect(f.hasGuide).toBe(true)
    expect(f.hasShards).toBe(true)
  })

  it("accepts hasShards=true, which previously did nothing", () => {
    expect(parseListQuery(ctx({ hasShards: "true" })).hasShards).toBe(true)
  })

  it("clamps limit and page", () => {
    expect(parseListQuery(ctx({ limit: "9999" })).limit).toBe(24)
    expect(parseListQuery(ctx({ page: "999999" })).page).toBe(500)
  })

  it("drops an unknown category and sort instead of erroring", () => {
    const f = parseListQuery(ctx({ category: "bogus", sort: "sideways" }))
    expect(f.category).toBeUndefined()
    expect(f.sort).toBeUndefined()
  })

  it("passes item through as an opaque uniqueName", () => {
    const item = "/Lotus/Powersuits/Archwing/SupportJetPack/SupportJetPack"
    expect(parseListQuery(ctx({ item })).item).toBe(item)
  })
})

beforeEach(() => {
  results.length = 0
  statements.length = 0
})

describe("runList total", () => {
  const row = {
    id: "b1",
    createdAt: new Date(0),
    updatedAt: new Date(0),
    user: { id: "u1" },
    organization: null,
    total: 25,
  }
  const list = (page: string) =>
    runList({
      filters: parseListQuery(ctx({ page })),
      baseFilter: Prisma.sql`visibility = 'PUBLIC'`,
      defaultSort: "newest",
    })

  it("comes with the rows in one statement and stays off them", async () => {
    results.push([row])
    const { builds, total } = await list("2")
    expect(total).toBe(25)
    expect(builds).toHaveLength(1)
    expect(builds[0]).not.toHaveProperty("total")
    expect(statements).toHaveLength(1)
  })

  it("is 0 on an empty first page, without a second statement", async () => {
    expect(await list("1")).toEqual({
      builds: [],
      total: 0,
      page: 1,
      limit: 24,
    })
    expect(statements).toHaveLength(1)
  })

  it("is still the real count past the last page", async () => {
    results.push([], [{ total: 25 }])
    expect(await list("9")).toEqual({
      builds: [],
      total: 25,
      page: 9,
      limit: 24,
    })
  })
})

describe("runList search", () => {
  const search = (q: string, page = "1") =>
    runList({
      filters: parseListQuery(ctx({ q, page, sort: "top" })),
      baseFilter: Prisma.sql`visibility = 'PUBLIC'`,
      defaultSort: "newest",
    })

  it("ranks first, then applies the chosen sort, in one statement", async () => {
    await search("rhino")
    expect(statements).toHaveLength(1)
    expect(statements[0]!.text.replace(/\s+/g, " ")).toMatch(
      /ORDER BY ts_rank\("searchVector", to_tsquery\('english', \$\d+\)\) DESC, "likeCount" DESC, "createdAt" DESC/,
    )
  })

  it("sends the text only as a bound prefix query of 8 tokens x 64 characters", async () => {
    const long = "z".repeat(70)
    await search(`Rhino'); DROP ${long} a b c d e f`)
    const { text, values } = statements[0]!
    expect(text).not.toMatch(/rhino|drop|zz/i)
    expect(new Set(values.filter((v) => String(v).includes(":*")))).toEqual(
      new Set([
        `rhino:* & drop:* & ${"z".repeat(64)}:* & a:* & b:* & c:* & d:* & e:*`,
      ]),
    )
  })

  it("finds nothing for punctuation alone, without asking the database", async () => {
    expect(await search("!!!", "3")).toEqual({
      builds: [],
      total: 0,
      page: 3,
      limit: 24,
    })
    expect(statements).toHaveLength(0)
  })
})
