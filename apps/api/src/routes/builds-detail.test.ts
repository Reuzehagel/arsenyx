import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { resolveAccess, visiblePartnerScope } from "./_build-visibility"
import { builds } from "./builds"

// Signed-in GET /builds/:slug. It decides access from the org columns read
// with the build; resolveAccess, which looks them up, must always agree.

type Viewer = { id: string; isAdmin: boolean }

const h = vi.hoisted(() => ({
  cached: { id: "", isAdmin: false } as Viewer,
  fresh: { id: "", isAdmin: false } as Viewer,
  build: null as Record<string, unknown> | null,
  policy: {
    membersDeleteOwnBuilds: false,
    authorGraceMinutes: null as number | null,
  },
  members: [] as { userId: string; role: "ADMIN" | "MEMBER" }[],
  reads: [] as { include: Include }[],
  countView: vi.fn(async () => []),
}))
type ByUser = { where: { userId: string } }
type Include = {
  organization: { select: { members: ByUser } }
  likes: ByUser
  bookmarks: ByUser
  partnerBuilds: { where: unknown; take: number } | false
}

vi.mock("../auth", () => ({
  auth: {
    api: {
      getSession: async (o: { query?: { disableCookieCache?: boolean } }) => ({
        response: { user: o.query?.disableCookieCache ? h.fresh : h.cached },
        headers: new Headers(),
      }),
    },
  },
}))
vi.mock("../middleware/rate-limit", () => ({
  rateLimitUser: () => async (_c: unknown, next: () => Promise<void>) => next(),
}))

const ORG = {
  id: "org1",
  name: "Org",
  slug: "org",
  image: null,
  verified: true,
}
const LIKES = [
  { userId: "someone", value: 1 },
  { userId: "stranger", value: -1 },
]

// Answers with what the query asked for, as Postgres would: dropping one of
// the per-viewer filters shows up as somebody else's row.
vi.mock("../db", () => ({
  prisma: {
    build: {
      findUnique: async (q: { include: Include }) => {
        h.reads.push(q)
        if (!h.build) return null
        const { organization, likes, bookmarks, partnerBuilds } = q.include
        const of = <T extends { userId: string }>(rows: T[], by: ByUser) =>
          rows.filter((r) => r.userId === by.where.userId)
        return {
          ...h.build,
          organization: h.build.organizationId && {
            ...ORG,
            ...h.policy,
            members: of(h.members, organization.select.members),
          },
          likes: of(LIKES, likes),
          bookmarks: of([{ userId: "someone" }], bookmarks),
          ...(partnerBuilds && { partnerBuilds: [] }),
        }
      },
    },
    organization: { findUnique: async () => h.policy },
    organizationMember: {
      findUnique: async (q: {
        where: { organizationId_userId: { userId: string } }
      }) =>
        h.members.find(
          (m) => m.userId === q.where.organizationId_userId.userId,
        ) ?? null,
    },
  },
  sql: h.countView,
  registerBackgroundWork: () => {},
  sometimesInBackground: () => {},
}))

const AUTHOR = {
  id: "author",
  name: "Author",
  username: "author",
  displayUsername: "Author",
  image: null,
}
const at = new Date("2026-08-14T12:00:00Z")
const makeBuild = (over: Record<string, unknown> = {}) => ({
  id: "b1",
  slug: "abc",
  userId: "author",
  user: AUTHOR,
  organizationId: "org1" as string | null,
  organizationSince: null as Date | null,
  hideAuthor: true,
  name: "Build",
  visibility: "PUBLIC" as "PUBLIC" | "UNLISTED" | "PRIVATE",
  buildData: {},
  createdAt: at,
  updatedAt: at,
  buildGuide: null,
  partnerOrder: [],
  partnerVariants: {},
  ...over,
})

const signIn = (id: string, isAdmin = false) => {
  h.cached = { id, isAdmin }
  h.fresh = { id, isAdmin }
}
const get = async (query = "") => {
  const res = await builds.request(`/abc${query}`)
  return { res, body: (await res.json()) as BuildDetailResponse }
}

beforeEach(() => {
  h.build = makeBuild()
  h.policy = { membersDeleteOwnBuilds: false, authorGraceMinutes: null }
  h.members = [
    { userId: "someone", role: "ADMIN" },
    { userId: "orgAdmin", role: "ADMIN" },
    { userId: "member", role: "MEMBER" },
  ]
  h.reads = []
  h.countView.mockClear()
  signIn("stranger")
})

describe("access", () => {
  const viewers = [
    { id: "author" },
    { id: "author", role: "MEMBER" },
    { id: "author", role: "ADMIN" },
    { id: "stranger" },
    { id: "member" },
    { id: "orgAdmin" },
    { id: "siteAdmin", isAdmin: true },
  ] as const
  const orgs = [
    ["no org", null],
    ["default policy", {}],
    ["members delete own", { membersDeleteOwnBuilds: true }],
    ["two hours of grace", { authorGraceMinutes: 120 }],
    ["no grace", { authorGraceMinutes: 0 }],
  ] as const
  const cases = viewers.flatMap((viewer) =>
    orgs.flatMap(([org, policy]) =>
      (["PUBLIC", "UNLISTED", "PRIVATE"] as const).flatMap((visibility) =>
        [30, 90].map((minutesInOrg) => ({
          viewer,
          org,
          policy,
          visibility,
          minutesInOrg,
        })),
      ),
    ),
  )

  it.each(cases)(
    "$viewer.id $viewer.role, $org, $visibility, $minutesInOrg min in org",
    async ({ viewer, policy, visibility, minutesInOrg }) => {
      const isAdmin = "isAdmin" in viewer
      signIn(viewer.id, isAdmin)
      if ("role" in viewer)
        h.members.push({ userId: viewer.id, role: viewer.role })
      Object.assign(h.policy, policy)
      const build = makeBuild({
        visibility,
        organizationId: policy && "org1",
        organizationSince: new Date(Date.now() - minutesInOrg * 60_000),
      })
      h.build = build

      const expected = await resolveAccess(build, { id: viewer.id, isAdmin })
      const { res, body } = await get()
      if (!expected.canView) {
        expect(res.status).toBe(404)
        expect(body).toEqual({ error: "not_found" })
        return
      }
      expect(res.status).toBe(200)
      const revealed = !policy || expected.canMutate || isAdmin
      expect(body).toMatchObject({
        isOwner: expected.canMutate,
        canDelete: expected.canDelete,
        user: { id: revealed ? "author" : "" },
      })
    },
  )

  it("404s a PRIVATE build and counts no view", async () => {
    h.build = makeBuild({ visibility: "PRIVATE" })
    const { res } = await get()
    expect(res.status).toBe(404)
    expect(res.headers.get("set-cookie")).toBeNull()
    expect(h.countView).not.toHaveBeenCalled()
  })

  it("404s a missing slug", async () => {
    h.build = null
    expect((await get()).res.status).toBe(404)
    expect(h.countView).not.toHaveBeenCalled()
  })

  it("ignores an admin flag that only the cookie cache still holds", async () => {
    h.build = makeBuild({ visibility: "PRIVATE" })
    signIn("siteAdmin", true)
    expect((await get()).res.status).toBe(200)
    h.fresh = { id: "siteAdmin", isAdmin: false }
    expect((await get()).res.status).toBe(404)
  })
})

describe("body", () => {
  it("sends only the org's public columns", async () => {
    signIn("orgAdmin")
    const { body } = await get()
    expect(Object.keys(body.organization!)).toEqual([
      "id",
      "name",
      "slug",
      "image",
      "verified",
    ])
    expect(body).not.toHaveProperty("likes")
    expect(body).not.toHaveProperty("bookmarks")
  })

  it("reports the viewer's own like and bookmark, nobody else's", async () => {
    expect((await get()).body).toMatchObject({
      viewerHasLiked: false,
      viewerHasDisliked: true,
      viewerHasBookmarked: false,
    })
    signIn("someone")
    expect((await get()).body).toMatchObject({
      viewerHasLiked: true,
      viewerHasDisliked: false,
      viewerHasBookmarked: true,
    })
  })

  it("reads once, with the partners scoped to the viewer", async () => {
    expect((await get()).body.partners).toEqual([])
    expect(h.reads).toHaveLength(1)
    expect(h.reads[0].include.partnerBuilds).toMatchObject({
      where: visiblePartnerScope("stranger"),
      take: 50,
    })
  })

  it("leaves the partners out of an embed load", async () => {
    expect((await get("?view=0")).body).not.toHaveProperty("partners")
    expect(h.reads[0].include.partnerBuilds).toBe(false)
    expect(h.countView).not.toHaveBeenCalled()
  })
})
