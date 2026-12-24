import { beforeEach, describe, expect, it, vi } from "vitest"

import { invalidateBuilds } from "./_build-snapshot"
import { builds } from "./builds"

// PATCH and revert through the real router: each must log a revision with the
// save and refresh the build plus the partners whose strips show it.

const db = vi.hoisted(() => ({
  findBuild: vi.fn(),
  updateBuild: vi.fn(),
  createBuild: vi.fn(),
  lastRevision: vi.fn(),
  role: vi.fn(),
}))
vi.mock("../auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: "author" } }) } },
}))
vi.mock("../middleware/rate-limit", () => ({
  rateLimitUser: () => async (_c: unknown, next: () => Promise<void>) => next(),
}))
vi.mock("../db", () => ({
  prisma: {
    build: {
      findUnique: db.findBuild,
      update: db.updateBuild,
      create: db.createBuild,
    },
    buildRevision: { findFirst: db.lastRevision },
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

/** The data the save wrote, with its revision pulled out. */
function saved() {
  const { revisions, ...columns } = db.updateBuild.mock.calls[0][0].data
  return { columns, revision: revisions.create }
}

beforeEach(() => {
  vi.resetAllMocks()
  db.findBuild.mockResolvedValue(orgBuild)
  db.updateBuild.mockResolvedValue({
    id: "b1",
    slug: "abc",
    partnerBuilds: [{ slug: "partner" }],
  })
  db.role.mockResolvedValue({ role: "ADMIN" })
})

describe("POST /builds", () => {
  const body = {
    itemUniqueName: "/Lotus/Powersuits/Ember/Ember",
    itemCategory: "warframes",
    itemName: "Ember",
    itemImageName: "ember.png",
    name: "Build",
    buildData: {},
  }

  it("creates a build", async () => {
    db.createBuild.mockResolvedValue({ id: "b1", slug: "abc" })
    expect((await send("POST", "/", body)).status).toBe(201)
  })

  it.each([
    ["itemUniqueName", "invalid_item_unique_name"],
    ["itemName", "invalid_item_name"],
    ["itemImageName", "invalid_item_image_name"],
  ])("refuses an oversized %s", async (field, error) => {
    db.createBuild.mockResolvedValue({ id: "b1", slug: "abc" })
    const res = await send("POST", "/", { ...body, [field]: "a".repeat(201) })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error })
    expect(db.createBuild).not.toHaveBeenCalled()
  })
})

describe("PATCH /builds/:slug", () => {
  it("refuses an oversized itemImageName", async () => {
    const res = await send("PATCH", "/abc", { itemImageName: "a".repeat(201) })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "invalid_item_image_name" })
    expect(db.updateBuild).not.toHaveBeenCalled()
  })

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
    expect(db.updateBuild).not.toHaveBeenCalled()
  })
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
    expect(db.updateBuild).not.toHaveBeenCalled()
  })
})
