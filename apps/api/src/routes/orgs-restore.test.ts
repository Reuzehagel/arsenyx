import { beforeEach, describe, expect, it, vi } from "vitest"

import { orgs } from "./orgs"

// Restoring a deleted org build through the real router, against an in-memory
// tombstone table.

type Tombstone = {
  id: string
  slug: string
  deletedAt: Date
  build: Record<string, unknown>
}
const db = vi.hoisted(() => ({
  tombstones: [] as Tombstone[],
  createBuild: vi.fn(),
}))
vi.mock("../db", () => {
  const prisma = {
    organization: {
      findUnique: async () => ({ id: "orgA", members: [{ role: "ADMIN" }] }),
    },
    user: { findMany: async () => [{ id: "author" }] },
    build: {
      count: async () => 0,
      findMany: async () => [],
      create: db.createBuild,
    },
    buildDeletion: {
      count: async ({
        where,
      }: {
        where: { slug: string; deletedAt: { gt: Date } }
      }) =>
        db.tombstones.filter(
          (t) => t.slug === where.slug && t.deletedAt > where.deletedAt.gt,
        ).length,
    },
    // SELECT … FROM build_deletions WHERE id = … AND org = … FOR UPDATE
    $queryRaw: async (_: unknown, id: string, org: string) =>
      db.tombstones.filter(
        (t) => t.id === id && t.build.organizationId === org,
      ),
    $transaction: (fn: (tx: unknown) => unknown) => fn(prisma),
  }
  return {
    prisma,
    sometimesInBackground: () => {},
    registerBackgroundWork: () => {},
  }
})
vi.mock("../auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        response: { user: { id: "admin" } },
        headers: new Headers(),
      }),
    },
  },
}))
vi.mock("../middleware/rate-limit", () => ({
  rateLimitUser: () => async (_c: unknown, next: () => Promise<void>) => next(),
}))

const tombstone = (
  id: string,
  day: number,
  organizationId: string | null,
): Tombstone => ({
  id,
  slug: "abc",
  deletedAt: new Date(Date.UTC(2026, 11, day)),
  build: { id: "b1", slug: "abc", userId: "author", organizationId },
})
const restore = (id: string) =>
  orgs.request(
    `/a/deleted-builds/${id}/restore`,
    { method: "POST" },
    { BUILD_SNAPSHOTS: { put: async () => {}, delete: async () => {} } },
  )

beforeEach(() => {
  db.tombstones.length = 0
  db.createBuild.mockReset()
})

describe("POST /orgs/:slug/deleted-builds/:id/restore", () => {
  it("brings back the build from its latest deletion", async () => {
    db.tombstones.push(tombstone("t1", 1, "orgA"), tombstone("t2", 5, "orgA"))
    const res = await restore("t2")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ slug: "abc" })
    expect(db.createBuild).toHaveBeenCalledOnce()
  })

  // Deleted from the org, restored, moved out by its author, deleted by them.
  it.each([
    ["on its own", null],
    ["from another org", "orgB"],
  ])("refuses one that was since deleted %s", async (_, organizationId) => {
    db.tombstones.push(
      tombstone("t1", 1, "orgA"),
      tombstone("t2", 5, organizationId),
    )
    const res = await restore("t1")
    expect(res.status).toBe(404)
    expect(db.createBuild).not.toHaveBeenCalled()
  })
})
