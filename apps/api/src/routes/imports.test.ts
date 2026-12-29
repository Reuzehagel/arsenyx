import { beforeEach, describe, expect, it, vi } from "vitest"

import { imports } from "./imports"

// Driven through the real router (requireUser, parseJsonBody, error
// responses), with Better Auth's session lookup stubbed and the DB-backed
// limiter passed through so no Postgres is needed.
const getSession = vi.hoisted(() => vi.fn())
vi.mock("../auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        response: await getSession(),
        headers: new Headers(),
      }),
    },
  },
}))
const db = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
  linkFind: vi.fn(),
  linkUpsert: vi.fn(),
}))
vi.mock("../db", () => ({
  prisma: {
    build: { findMany: db.findMany, findUnique: db.findUnique },
    overframeLink: { findUnique: db.linkFind, upsert: db.linkUpsert },
  },
}))
vi.mock("../middleware/rate-limit", () => ({
  rateLimitUser: () => async (_c: unknown, next: () => Promise<void>) => next(),
}))

const BUILD_URL = "https://overframe.gg/build/1005502/saryn-prime"
const nextData = {
  props: { pageProps: { data: { name: "Saryn Prime", slots: [] } } },
}

const post = (body: unknown) =>
  imports.request("/overframe/raw", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

describe("POST /imports/overframe/raw", () => {
  beforeEach(() => {
    getSession.mockResolvedValue({ user: { id: "u1" } } as never)
  })

  it("401s when the caller isn't signed in", async () => {
    getSession.mockResolvedValue(null)
    const res = await post({ url: BUILD_URL, nextData })
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: "unauthorized" })
  })

  it("400s when nextData is missing", async () => {
    const res = await post({ url: BUILD_URL })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "missing_next_data" })
  })

  it("400s on a body that isn't JSON", async () => {
    const res = await imports.request("/overframe/raw", {
      method: "POST",
      body: "{nope",
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "invalid_json" })
  })

  it("returns a scrape response for a valid paste", async () => {
    const res = await post({ url: BUILD_URL, nextData })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      itemName: "Saryn Prime",
      source: { url: BUILD_URL, buildId: "1005502" },
    })
  })
})

describe("Overframe re-sync links", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getSession.mockResolvedValue({ user: { id: "u1" } } as never)
  })

  const link = (id: string, body: unknown) =>
    imports.request(`/overframe/${id}/link`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })

  it("lists the caller's builds of the item, with the linked variant", async () => {
    db.findMany.mockResolvedValue([
      { id: "b1", slug: "a", name: "A" },
      { id: "b2", slug: "b", name: "B" },
    ])
    db.linkFind.mockResolvedValue({ buildId: "b1", variantId: "v2" })
    const res = await imports.request("/overframe/42/targets?item=%2FRhino")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      builds: [
        { slug: "a", name: "A", linkedVariantId: "v2" },
        { slug: "b", name: "B", linkedVariantId: null },
      ],
    })
    expect(db.findMany.mock.calls[0][0].where).toEqual({
      userId: "u1",
      itemUniqueName: "/Rhino",
    })
  })

  // Seven weapons are two items under one uniqueName, told apart by category.
  it("lists only builds of the item's category when given one", async () => {
    const saved = [
      { id: "b1", slug: "a", name: "A", itemCategory: "primary" },
      { id: "b2", slug: "b", name: "B", itemCategory: "melee" },
    ]
    db.findMany.mockImplementation(async ({ where }) =>
      saved.filter(
        (b) => (where.itemCategory ?? b.itemCategory) === b.itemCategory,
      ),
    )
    db.linkFind.mockResolvedValue(null)
    const slugs = async (query: string) => {
      const res = await imports.request(
        `/overframe/42/targets?item=%2FV${query}`,
      )
      const { builds } = (await res.json()) as { builds: { slug: string }[] }
      return builds.map((b) => b.slug)
    }
    expect(await slugs("&category=melee")).toEqual(["b"])
    expect(await slugs("")).toEqual(["a", "b"])
  })

  it("rejects an unknown category", async () => {
    const res = await imports.request(
      "/overframe/42/targets?item=a&category=bogus",
    )
    expect(res.status).toBe(400)
  })

  it("rejects a non-numeric Overframe id", async () => {
    const res = await imports.request("/overframe/x1/targets?item=a")
    expect(res.status).toBe(400)
  })

  it("403s linking someone else's build and writes nothing", async () => {
    db.findUnique.mockResolvedValue({ id: "b1", userId: "u2" })
    const res = await link("42", { slug: "abc", variantId: "v0" })
    expect(res.status).toBe(403)
    expect(db.linkUpsert).not.toHaveBeenCalled()
  })

  it("400s without a variant", async () => {
    const res = await link("42", { slug: "abc" })
    expect(res.status).toBe(400)
  })

  it("points the Overframe build at the caller's build variant", async () => {
    db.findUnique.mockResolvedValue({ id: "b1", userId: "u1" })
    const res = await link("42", { slug: "abc", variantId: "v2" })
    expect(res.status).toBe(204)
    expect(db.linkUpsert).toHaveBeenCalledWith({
      where: {
        userId_overframeBuildId: { userId: "u1", overframeBuildId: "42" },
      },
      create: {
        userId: "u1",
        overframeBuildId: "42",
        buildId: "b1",
        variantId: "v2",
      },
      update: { buildId: "b1", variantId: "v2" },
    })
  })
})
