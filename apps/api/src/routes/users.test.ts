import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Prisma } from "../generated/prisma/client"
import { users } from "./users"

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
    isBanned: false,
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

  it("answers with one statement after the user lookup", async () => {
    results.push([user], [{ ...stats, orgs: [org] }])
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
    expect(statements).toHaveLength(2)
  })

  // Neither shows in the mocked rows: without the COALESCE a user in no
  // organization gets null, without the order Postgres picks one.
  it("asks for organizations in join order, and [] for none", async () => {
    results.push([user], [{ ...stats, orgs: [] }])
    await users.request("/nick")
    const text = statements[1]!.text.replace(/\s+/g, " ")
    expect(text).toContain(`COALESCE(json_agg(row_to_json(org)), '[]'::json)`)
    expect(text).toMatch(/ORDER BY m\."joinedAt" ASC \) org/)
  })

  it.each([
    ["banned", [{ ...user, isBanned: true }]],
    ["unknown", []],
  ])("is 404 for a %s user, before reading anything else", async (_, rows) => {
    results.push(rows)
    const res = await users.request("/nick")
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: "not_found" })
    expect(statements).toHaveLength(1)
  })
})
