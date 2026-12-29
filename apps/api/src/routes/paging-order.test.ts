import { LIST_SORTS } from "@arsenyx/shared/api/build-list"
import type { Hono } from "hono"
import { beforeEach, expect, it, vi } from "vitest"

import type { Prisma } from "../generated/prisma/client"
import { admin } from "./admin"
import { builds } from "./builds"
import { orgs } from "./orgs"
import { users } from "./users"

// Offset paging repeats or skips rows that tie on the sort, so every paged
// list ends its order with the unique id.

const db = vi.hoisted(() => ({
  raw: [] as string[],
  findMany: vi.fn<(q: { orderBy: unknown }) => Promise<never[]>>(
    async () => [],
  ),
}))
vi.mock("../db", () => ({
  prisma: {
    user: { findMany: db.findMany, count: async () => 0 },
    organization: { findMany: db.findMany, count: async () => 0 },
    $queryRaw: async (q: Prisma.Sql) => {
      db.raw.push(q.text)
      return []
    },
  },
  sql: async (q: Prisma.Sql) => {
    db.raw.push(q.text)
    return []
  },
}))
vi.mock("../auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        response: { user: { id: "u1", isAdmin: true } },
        headers: new Headers(),
      }),
    },
  },
}))
vi.mock("../middleware/rate-limit", () => ({
  enforceAnonSearchLimit: async () => null,
  rateLimitUser: () => async (_c: unknown, next: () => Promise<void>) => next(),
}))

beforeEach(() => {
  db.raw.length = 0
  db.findMany.mockClear()
})

it.each(LIST_SORTS.flatMap((s) => [`sort=${s}`, `sort=${s}&q=ember`]))(
  "breaks ties on the build list by id: %s",
  async (query) => {
    expect((await builds.request(`/?${query}`)).status).toBe(200)
    const orders = db.raw.flatMap(
      (q) => /ORDER BY\s+(.*?)\s+LIMIT/s.exec(q)?.[1] ?? [],
    )
    expect(orders).toEqual([expect.stringMatching(/, id$/)])
  },
)

it.each<[string, Hono, string]>([
  ["GET /users", users, "/"],
  ["GET /orgs/public", orgs, "/public"],
  ["GET /admin/users", admin, "/users"],
  ["GET /admin/orgs", admin, "/orgs"],
])("breaks ties on %s by id", async (_, router, path) => {
  expect((await router.request(path)).status).toBe(200)
  const { orderBy } = db.findMany.mock.calls[0][0]
  expect([orderBy].flat().at(-1)).toEqual({ id: "asc" })
})
