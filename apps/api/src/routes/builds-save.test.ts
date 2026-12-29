import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import {
  GUIDE_DESCRIPTION_MAX,
  GUIDE_SUMMARY_MAX,
} from "@arsenyx/shared/api/limits"
import { savedBuild, type BuildEdit } from "@arsenyx/shared/api/saved-build"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { serializeBuildDetail, type DetailRow } from "./_build-list"
import { invalidateBuilds } from "./_build-snapshot"
import { builds } from "./builds"

// PATCH and revert through the real router: each must log a revision with the
// save and refresh the build plus the partners whose strips show it.

const db = vi.hoisted(() => ({
  findBuild: vi.fn(),
  createBuild: vi.fn(),
  transaction: vi.fn(),
  limit: vi.fn(),
  lastRevision: vi.fn(),
  role: vi.fn(),
}))
vi.mock("../auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        response: { user: { id: "author" } },
        headers: new Headers(),
      }),
    },
  },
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
      create: db.createBuild,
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
    expect(db.transaction).not.toHaveBeenCalled()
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

  it.each([
    ["no snapshot for a save that follows their own", "Renamed", undefined],
    [
      "a snapshot for one that follows their restore",
      "Restored an earlier version",
      { name: "Old name" },
    ],
  ])("stores %s", async (_name, label, snapshot) => {
    db.lastRevision.mockResolvedValue({
      editorId: "author",
      createdAt: new Date(),
      changes: [{ op: "info", label }],
    })
    const res = await send("PATCH", "/abc", { name: "New name" })
    expect(res.status).toBe(200)
    const { revision } = saved()
    if (snapshot) expect(revision).toMatchObject({ snapshot })
    else expect(revision.snapshot).toBeUndefined()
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

// The editor shows savedBuild() until its refetch lands, so the two must agree.
describe("savedBuild", () => {
  afterEach(() => vi.useRealTimers())

  const OLD = new Date("2026-01-01T00:00:00Z")
  const shard = { name: "Crimson", tauforged: false }
  const org = {
    id: "org1",
    name: "Org",
    slug: "org",
    image: null,
    verified: true,
  }
  const guide = { summary: "Sum", description: "Text", updatedAt: OLD }
  const stored = {
    ...orgBuild,
    slug: "abc",
    itemUniqueName: "/Lotus/Excalibur",
    itemCategory: "warframes",
    itemName: "Excalibur",
    itemImageName: "old.png",
    hasGuide: false,
    hideAuthor: false,
    likeCount: 3,
    dislikeCount: 1,
    bookmarkCount: 2,
    viewCount: 40,
    createdAt: OLD,
    updatedAt: OLD,
    user: {
      id: "author",
      name: "A",
      username: "a",
      displayUsername: "A",
      image: null,
    },
    organization: org,
  }
  const edit: BuildEdit = {
    name: "Old name",
    visibility: "PUBLIC",
    organizationId: "org1",
    hideAuthor: false,
    buildData: { slots: {} },
    formaCount: 2,
    catalogVersion: "c1",
    guide: { summary: null, description: null },
    itemImageName: "old.png",
  }

  const read = (row: object): BuildDetailResponse =>
    JSON.parse(
      JSON.stringify(
        serializeBuildDetail(
          row as DetailRow,
          {
            isOwner: true,
            canDelete: true,
            hasLiked: false,
            hasDisliked: false,
            hasBookmarked: true,
          },
          true,
        ),
      ),
    )

  /** The build as the API returns it before and after PATCHing `changes`, and
   *  what savedBuild made of the same edit. */
  async function saveBoth(row: object, changes: Partial<BuildEdit>) {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02") })
    const sent = { ...edit, ...changes }
    db.findBuild.mockResolvedValue(row)
    expect((await send("PATCH", "/abc", sent)).status).toBe(200)
    const { columns, guide: written } = saved()
    const updatedAt = new Date()
    const before = read(row)
    const after = read({
      ...row,
      ...columns,
      updatedAt,
      ...(written && { buildGuide: { ...written.update, updatedAt } }),
    })
    return { before, after, shown: savedBuild(before, sent) }
  }

  const solo = { organizationId: null, organization: null }
  it.each<[string, object, Partial<BuildEdit>]>([
    ["nothing changed", {}, {}],
    ["renamed, not public", {}, { name: "New", visibility: "UNLISTED" }],
    ["author hidden in an org", {}, { hideAuthor: true }],
    [
      "author hidden without an org",
      solo,
      { hideAuthor: true, organizationId: null },
    ],
    [
      "shards in a variant",
      {},
      { buildData: { variants: [{}, { shards: [null, shard] }] } },
    ],
    [
      "shards removed",
      { hasShards: true, buildData: { shards: [shard] } },
      { buildData: { shards: [null] } },
    ],
    [
      "undefined fields in the loadout",
      {},
      { buildData: { slots: {}, formIndex: undefined } },
    ],
    ["thumbnail cleared", {}, { itemImageName: null }],
    ["guide added", {}, { guide: { summary: "New", description: null } }],
    [
      "guide unchanged",
      { hasGuide: true, buildGuide: guide },
      { guide: { summary: "Sum", description: "Text" } },
    ],
    ["guide cleared", { hasGuide: true, buildGuide: guide }, {}],
    [
      "guide over the limits",
      {},
      {
        guide: {
          summary: "s".repeat(GUIDE_SUMMARY_MAX + 1),
          description: "d".repeat(GUIDE_DESCRIPTION_MAX + 1),
        },
      },
    ],
  ])("equals the API's answer: %s", async (_name, row, changes) => {
    const { after, shown } = await saveBoth({ ...stored, ...row }, changes)
    expect(shown).toStrictEqual(after)
  })

  it("covers every field of the answer", async () => {
    // A new field fails here (and in the type check) until it is sorted: a
    // "saved" one must be set by savedBuild and changed by the edit below.
    const fields: Record<
      keyof BuildDetailResponse,
      "saved" | "kept" | "added by the editor"
    > = {
      id: "kept",
      slug: "kept",
      name: "saved",
      description: "kept",
      visibility: "saved",
      item: "saved",
      buildData: "saved",
      hasShards: "saved",
      hasGuide: "saved",
      hideAuthor: "saved",
      likeCount: "kept",
      dislikeCount: "kept",
      bookmarkCount: "kept",
      viewCount: "kept",
      formaCount: "saved",
      createdAt: "kept",
      updatedAt: "saved",
      user: "kept",
      organization: "kept",
      guide: "saved",
      isOwner: "kept",
      canDelete: "kept",
      viewerHasLiked: "kept",
      viewerHasDisliked: "kept",
      viewerHasBookmarked: "kept",
      partners: "added by the editor",
    }
    const { before, after, shown } = await saveBoth(stored, {
      name: "New",
      visibility: "PRIVATE",
      hideAuthor: true,
      buildData: { slots: { a: 1 }, shards: [shard] },
      formaCount: 5,
      guide: { summary: "S", description: "D" },
      itemImageName: "new.png",
    })
    expect(shown).toStrictEqual(after)
    const { partners: _, ...expected } = fields
    const key = (k: string) => k as keyof BuildDetailResponse
    expect(
      Object.fromEntries(
        Object.keys(after).map((k) => [
          k,
          JSON.stringify(before[key(k)]) === JSON.stringify(after[key(k)])
            ? "kept"
            : "saved",
        ]),
      ),
    ).toEqual(expected)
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
    expect(db.transaction).not.toHaveBeenCalled()
  })
})
