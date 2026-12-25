import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Prisma } from "../generated/prisma/client"
import { users } from "./users"

// Each statement takes the next queued result; an Error fails it.
const results: (unknown[] | Error)[] = []
const statements: Prisma.Sql[] = []
vi.mock("../db", () => ({
  prisma: {},
  sql: async (query: Prisma.Sql) => {
    statements.push(query)
    const result = results.shift() ?? []
    if (result instanceof Error) throw result
    return result
  },
}))

beforeEach(() => {
  results.length = 0
  statements.length = 0
})

describe("GET /users/:username", () => {
  const user = {
    id: "u1",
    name: "N",
    username: "nick",
    displayUsername: "Nick",
    image: null,
    bio: null,
    createdAt: new Date(0),
    isVerified: true,
    isCommunityLeader: false,
    isModerator: false,
    isAdmin: false,
  }
  const stats = {
    buildCount: 2,
    totalLikes: 3,
    totalBookmarks: 4,
    totalViews: 5,
  }
  const org = {
    id: "o1",
    name: "O",
    slug: "o",
    image: null,
    verified: false,
    role: "ADMIN",
  }

  it("answers with one statement", async () => {
    results.push([{ ...user, stats, orgs: [org] }])
    const res = await users.request("/Nick")
    expect(await res.json()).toEqual({
      id: "u1",
      name: "N",
      username: "nick",
      displayUsername: "Nick",
      image: null,
      bio: null,
      joinedAt: "1970-01-01T00:00:00.000Z",
      badges: {
        verified: true,
        communityLeader: false,
        moderator: false,
        admin: false,
      },
      stats,
      orgs: [org],
    })
    expect(statements).toHaveLength(1)
    expect(statements[0]!.values).toEqual(["nick"])
  })

  // Neither shows in the mocked rows: without the COALESCE a user in no
  // organization gets null, without the order Postgres picks one.
  it("asks for organizations in join order, and [] for none", async () => {
    results.push([{ ...user, stats, orgs: [] }])
    await users.request("/nick")
    const text = statements[0]!.text.replace(/\s+/g, " ")
    expect(text).toContain(`COALESCE(json_agg(row_to_json(org)), '[]'::json)`)
    expect(text).toMatch(/ORDER BY m\."joinedAt" ASC \) org/)
  })

  // The mock can't apply the WHERE, so this pins the check itself: the
  // subqueries read the user's builds whatever the ban says.
  it("leaves a banned user out of the statement, and is 404 without a row", async () => {
    const res = await users.request("/nick")
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: "not_found" })
    expect(statements).toHaveLength(1)
    expect(statements[0]!.text.trim()).toMatch(
      /FROM users u WHERE u\.username = \$1 AND NOT u\."isBanned"$/,
    )
  })
})

describe("GET /users/:username/builds", () => {
  const build = {
    id: "b1",
    name: "Secret",
    createdAt: new Date(0),
    updatedAt: new Date(0),
    user: { id: "u1" },
    organization: null,
    total: 1,
  }

  it("lists a user's builds without waiting for the lookup", async () => {
    results.push([build], [{ isBanned: false }])
    const res = await users.request("/Nick/builds")
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      builds: [{ id: "b1" }],
      total: 1,
    })
    expect(statements).toHaveLength(2)
    expect(statements[0]!.text).toContain(
      `"userId" = (SELECT id FROM users WHERE username = $`,
    )
    expect(statements[0]!.values).toContain("nick")
  })

  it("is an empty list for a user without builds", async () => {
    results.push([], [{ isBanned: false }])
    const res = await users.request("/nick/builds")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      builds: [],
      total: 0,
      page: 1,
      limit: 24,
    })
  })

  // The list runs before the lookup answers, so it may hold builds, or fail:
  // neither may show. A leaked rejection fails the run.
  it.each([
    ["banned", [{ isBanned: true }], [build]],
    ["unknown", [], []],
    ["banned", [{ isBanned: true }], new Error("list failed")],
    ["unknown", [], new Error("list failed")],
  ])("is 404 for a %s user whatever the list says", async (_, lookup, list) => {
    results.push(list, lookup)
    const res = await users.request("/nick/builds")
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: "not_found" })
  })

  it("fails when the list fails for a real user", async () => {
    results.push(new Error("list failed"), [{ isBanned: false }])
    expect((await users.request("/nick/builds")).status).toBe(500)
  })
})
