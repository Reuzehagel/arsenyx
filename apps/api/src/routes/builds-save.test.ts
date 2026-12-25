import { beforeEach, describe, expect, it, vi } from "vitest"

import { invalidateBuilds } from "./_build-snapshot"
import { builds } from "./builds"

// PATCH and revert through the real router: each must log a revision with the
// save and refresh the build plus the partners whose strips show it.

const db = vi.hoisted(() => ({
  findBuild: vi.fn(),
  transaction: vi.fn(),
  limit: vi.fn(),
  lastRevision: vi.fn(),
  role: vi.fn(),
}))
vi.mock("../auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: "author" } }) } },
}))
vi.mock("../middleware/rate-limit", () => ({
  rateLimitUser: () => async (_c: unknown, next: () => Promise<void>) => next(),
  enforceUserLimit: db.limit,
}))
// A write outside $transaction does nothing, as with Prisma's lazy promises.
vi.mock("../db", () => ({
  prisma: {
    $transaction: db.transaction,
    build: {
      findUnique: db.findBuild,
      update: (args: unknown) => ({ build: args }),
    },
    buildGuide: { upsert: (args: unknown) => ({ guide: args }) },
    buildRevision: {
      findFirst: db.lastRevision,
      create: (args: unknown) => ({ revision: args }),
    },
    organizationMember: { findUnique: db.role },
  },
  sometimesInBackground: () => {},
}))
vi.mock("./_build-snapshot", async (orig) => ({
  ...(await orig<typeof import("./_build-snapshot")>()),
  invalidateBuilds: vi.fn(),
}))

const orgBuild = {
  id: "b1",
  slug: "abc",
  partnerBuilds: [{ slug: "partner" }],
  userId: "author",
  organizationId: "org1",
  organizationSince: null,
  name: "Old name",
  description: null,
  visibility: "PUBLIC",
  buildData: { slots: {} },
  hasShards: false,
  formaCount: 2,
  formaCalcVersion: 3,
  catalogVersion: null,
  itemImageName: null,
  buildGuide: null,
}

const send = (method: string, path: string, body: unknown = {}) =>
  builds.request(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

/** What the save wrote, in its one transaction. */
function saved() {
  expect(db.transaction).toHaveBeenCalledTimes(1)
  const writes = db.transaction.mock.calls[0][0]
  // First, so a build deleted since the read is a 404, not a broken reference.
  expect(writes[0]).toHaveProperty("build")
  const ops = Object.assign({}, ...writes)
  expect(ops.build.where).toEqual({ id: "b1" })
  expect(ops.revision.data.buildId).toBe("b1")
  return {
    columns: ops.build.data,
    guide: ops.guide,
    revision: ops.revision.data,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  db.findBuild.mockResolvedValue(orgBuild)
  db.limit.mockResolvedValue(null)
  db.role.mockResolvedValue({ role: "ADMIN" })
})

describe("PATCH /builds/:slug", () => {
  it("logs the edit with the build as it was, and refreshes the partners", async () => {
    db.lastRevision.mockResolvedValue(null)
    const res = await send("PATCH", "/abc", {
      name: "New name",
      revisionNote: "why",
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: "b1", slug: "abc" })
    const { columns, revision } = saved()
    expect(columns).toEqual({ name: "New name" })
    expect(revision).toMatchObject({
      editorId: "author",
      kind: "EDITED",
      note: "why",
      changes: [{ label: "Renamed" }],
      snapshot: { name: "Old name", formaCount: 2, guide: null },
    })
    expect(invalidateBuilds).toHaveBeenCalledWith(expect.anything(), [
      "abc",
      "partner",
    ])
  })

  it("refuses a viewer who is neither author nor member, and writes nothing", async () => {
    db.findBuild.mockResolvedValue({ ...orgBuild, userId: "someone" })
    db.role.mockResolvedValue(null)
    const res = await send("PATCH", "/abc", { name: "New name" })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "forbidden" })
    expect(db.transaction).not.toHaveBeenCalled()
  })

  it.each([
    ["is missing", () => Promise.resolve(null)],
    ["can't be read", () => Promise.reject(new Error("read failed"))],
  ])("refuses a rate-limited author when the build %s", async (_name, read) => {
    db.limit.mockResolvedValue(
      Response.json({ error: "rate_limited" }, { status: 429 }),
    )
    db.findBuild.mockImplementation(read)
    const res = await send("PATCH", "/abc", { name: "New name" })
    expect(res.status).toBe(429)
    expect(db.transaction).not.toHaveBeenCalled()
  })

  it("fails when the build can't be read, writing nothing", async () => {
    db.findBuild.mockRejectedValue(new Error("read failed"))
    const res = await send("PATCH", "/abc", { name: "New name" })
    expect(res.status).toBe(500)
    expect(db.transaction).not.toHaveBeenCalled()
  })

  // The editor sends `guide` on every save, changed or not.
  const stored = { summary: "Sum", description: "Text" }
  const empty = { summary: null, description: null }

  it.each([
    ["no guide, none sent", null, empty],
    ["no guide, only whitespace sent", null, { summary: " ", description: "" }],
    ["unchanged", stored, stored],
    [
      "whitespace-only difference",
      stored,
      { summary: " Sum ", description: "Text\n" },
    ],
    ["PATCH without a guide", stored, undefined],
  ])("leaves the guide alone: %s", async (_name, buildGuide, guide) => {
    db.findBuild.mockResolvedValue({ ...orgBuild, buildGuide })
    const res = await send("PATCH", "/abc", { name: "New name", guide })
    expect(res.status).toBe(200)
    const { columns, guide: written, revision } = saved()
    expect(columns).toEqual({ name: "New name" })
    expect(written).toBeUndefined()
    expect(revision.changes).toMatchObject([{ label: "Renamed" }])
  })

  it.each([
    ["add", null, stored, stored, true],
    [
      "summary only",
      stored,
      { ...stored, summary: "New" },
      { ...stored, summary: "New" },
      true,
    ],
    [
      "half clear",
      stored,
      { ...stored, summary: "" },
      { ...stored, summary: null },
      true,
    ],
    ["clear", stored, { summary: "", description: " " }, empty, false],
  ])(
    "writes and logs a changed guide: %s",
    async (_name, buildGuide, sent, written, hasGuide) => {
      db.findBuild.mockResolvedValue({ ...orgBuild, buildGuide })
      const res = await send("PATCH", "/abc", { guide: sent })
      expect(res.status).toBe(200)
      const { columns, guide, revision } = saved()
      expect(columns).toEqual({ hasGuide })
      expect(guide).toMatchObject({
        where: { buildId: "b1" },
        create: { ...written, buildId: "b1" },
        update: written,
      })
      expect(revision.changes).toEqual([{ op: "info", label: "Guide updated" }])
    },
  )
})

describe("POST /builds/:slug/revisions/:id/revert", () => {
  it("restores the snapshot as a logged, revertible save", async () => {
    db.lastRevision.mockResolvedValue({
      createdAt: new Date("2026-08-14T12:00:00Z"),
      snapshot: { ...orgBuild, name: "Older name", guide: null },
    })
    const res = await send("POST", "/abc/revisions/r1/revert")
    expect(res.status).toBe(200)
    const { columns, revision } = saved()
    expect(columns).toMatchObject({ name: "Older name", hasGuide: false })
    // A stored snapshot never moves the build to another owner or org.
    expect(columns).not.toHaveProperty("userId")
    expect(columns).not.toHaveProperty("organizationId")
    expect(revision).toMatchObject({
      kind: "EDITED",
      changes: [{ label: "Restored an earlier version" }, { label: "Renamed" }],
      snapshot: { name: "Old name" },
    })
    expect(invalidateBuilds).toHaveBeenCalledWith(expect.anything(), [
      "abc",
      "partner",
    ])
  })

  it("refuses an org member who isn't its admin", async () => {
    db.findBuild.mockResolvedValue({ ...orgBuild, userId: "someone" })
    db.role.mockResolvedValue({ role: "MEMBER" })
    const res = await send("POST", "/abc/revisions/r1/revert")
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "org_admin_only" })
    expect(db.transaction).not.toHaveBeenCalled()
  })
})
