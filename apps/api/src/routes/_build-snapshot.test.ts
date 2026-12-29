import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import { Hono } from "hono"
import { afterEach, describe, expect, it, vi } from "vitest"

import { sql } from "../db"
import type { Prisma } from "../generated/prisma/client"
import {
  detailCachePaths,
  detailVariant,
  metaFromSnapshot,
  invalidateBuilds,
  readAnonSnapshot,
  SNAPSHOT_TTL,
  snapshotKey,
  writeSnapshot,
  type Snapshot,
} from "./_build-snapshot"

// Importing better-auth is slow and nothing here signs in.
vi.mock("../auth", () => ({ auth: {} }))
// No database: unless a test supplies a row, a refresh's reload finds nothing
// (the build was deleted or went PRIVATE), so it must drop the key.
vi.mock("../db", () => ({
  prisma: {},
  sql: vi.fn(async () => []),
  registerBackgroundWork: (p: Promise<unknown>) => void p.catch(() => {}),
}))

function fakeKv() {
  const store = new Map<string, { value: string; opts: unknown }>()
  const deleted: string[] = []
  const kv = {
    getWithMetadata: async () => ({ value: null, metadata: null }),
    put: async (k: string, value: string, opts: unknown) => {
      store.set(k, { value, opts })
    },
    delete: async (k: string) => {
      deleted.push(k)
      store.delete(k)
    },
  } as unknown as KVNamespace
  return { kv, store, deleted }
}

const snap = (visibility: string): Snapshot =>
  ({
    body: { slug: "abc", visibility },
    meta: { id: "id1", visibility },
  }) as Snapshot

describe("writeSnapshot", () => {
  it("stores PUBLIC and UNLISTED builds with the TTL and metadata", async () => {
    for (const v of ["PUBLIC", "UNLISTED"]) {
      const { kv, store } = fakeKv()
      await writeSnapshot(kv, "abc", snap(v))
      const entry = store.get(snapshotKey("abc"))
      expect(JSON.parse(entry!.value)).toEqual({ slug: "abc", visibility: v })
      expect(entry!.opts).toEqual({
        expirationTtl: SNAPSHOT_TTL,
        metadata: { id: "id1", visibility: v },
      })
    }
  })

  it("never stores a PRIVATE build, and drops any existing key", async () => {
    const { kv, store, deleted } = fakeKv()
    await writeSnapshot(kv, "abc", snap("PUBLIC"))
    await writeSnapshot(kv, "abc", snap("PRIVATE"))
    expect(store.size).toBe(0)
    expect(deleted).toEqual([snapshotKey("abc")])
  })

  it("drops the key for a missing (deleted) build", async () => {
    const { kv, store, deleted } = fakeKv()
    await writeSnapshot(kv, "abc", snap("PUBLIC"))
    await writeSnapshot(kv, "abc", null)
    expect(store.size).toBe(0)
    expect(deleted).toEqual([snapshotKey("abc")])
  })
})

describe("readAnonSnapshot on a KV miss", () => {
  const user = {
    id: "u1",
    name: "N",
    username: "nick",
    displayUsername: "Nick",
    image: null,
  }
  // As `sql` returns it: the build's own timestamps parsed, those inside JSON
  // still zoneless text.
  const partner = (id: string) => ({
    id,
    slug: id,
    visibility: "PUBLIC",
    hideAuthor: false,
    createdAt: "2026-01-02T03:04:05",
    updatedAt: "2026-07-02T03:04:05.12",
    user,
    organization: null,
  })
  const row = (visibility: string) => ({
    id: "id1",
    slug: "abc",
    visibility,
    hideAuthor: false,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    partnerOrder: ["p2"],
    partnerVariants: { p1: 3 },
    user,
    organization: null,
    buildGuide: {
      summary: "s",
      description: null,
      updatedAt: "2026-07-01T12:00:00.5",
    },
    partnerBuilds: [partner("p1"), partner("p2")],
  })
  const read = (kv: KVNamespace) =>
    readAnonSnapshot({ env: { BUILD_SNAPSHOTS: kv } } as never, "abc")

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("reads the zoneless timestamps inside JSON as UTC", async () => {
    vi.stubEnv("TZ", "America/New_York")
    expect(new Date("2026-07-01T12:00:00").getUTCHours()).not.toBe(12)
    vi.mocked(sql).mockResolvedValueOnce([row("PUBLIC")])
    const { kv, store } = fakeKv()
    const snap = await read(kv)
    const body = JSON.parse(snap!.text) as BuildDetailResponse
    expect(body.guide?.updatedAt).toBe("2026-07-01T12:00:00.500Z")
    expect(
      body.partners?.map((p) => [p.id, p.variant, p.createdAt, p.updatedAt]),
    ).toEqual([
      ["p2", undefined, "2026-01-02T03:04:05.000Z", "2026-07-02T03:04:05.120Z"],
      ["p1", 3, "2026-01-02T03:04:05.000Z", "2026-07-02T03:04:05.120Z"],
    ])
    await vi.waitFor(() =>
      expect(store.get(snapshotKey("abc"))?.value).toBe(snap!.text),
    )
  })

  it("answers null and stores nothing for a PRIVATE or missing build", async () => {
    const { kv, store } = fakeKv()
    vi.mocked(sql).mockResolvedValueOnce([row("PRIVATE")])
    expect(await read(kv)).toBeNull()
    expect(await read(kv)).toBeNull()
    expect(store.size).toBe(0)
  })

  // Neither shows in the mocked rows: without the filter a PRIVATE partner
  // leaks, without the order Postgres picks which partners make the cap.
  it("asks only for visible partners, in a fixed order", async () => {
    vi.mocked(sql).mockClear()
    await read(fakeKv().kv)
    const query = vi.mocked(sql).mock.calls[0]![0] as Prisma.Sql
    expect(query.text).toContain("p.visibility IN ('PUBLIC', 'UNLISTED')")
    expect(query.text).toMatch(/ORDER BY p\.id\s+LIMIT/)
    expect(query.values).toEqual([50, "abc"])
  })
})

describe("detail variants", () => {
  // The purge list and the handler's dispatch come from one table: every URL
  // invalidateBuilds evicts must be a variant the handler serves, and every
  // variant must be evicted.
  it("purges every URL the handler serves a variant on", () => {
    const served = detailCachePaths("abc").map((path) => {
      const url = new URL(path, "http://api.test")
      expect(url.pathname).toBe("/builds/abc")
      return detailVariant({
        req: { query: (k: string) => url.searchParams.get(k) ?? undefined },
      } as never)
    })
    expect(served.sort()).toEqual(["full", "meta", "noView"])
  })
})

describe("invalidateBuilds", () => {
  afterEach(() => {
    delete (globalThis as { caches?: unknown }).caches
  })

  it("evicts every detail variant and drops the snapshot of a build that's gone", async () => {
    const evicted: string[] = []
    ;(globalThis as { caches?: unknown }).caches = {
      default: {
        delete: async (req: Request) => {
          evicted.push(req.url)
          return true
        },
      },
    }
    const { kv, deleted } = fakeKv()
    const app = new Hono()
    app.post("/x", (c) => {
      invalidateBuilds(c, ["abc", "abc"])
      return c.body(null, 204)
    })
    await app.request(
      "http://api.test/x",
      { method: "POST" },
      {
        BUILD_SNAPSHOTS: kv,
      },
    )

    await vi.waitFor(() =>
      expect(evicted.sort()).toEqual(
        [
          "http://api.test/builds/abc",
          "http://api.test/builds/abc?meta=1",
          "http://api.test/builds/abc?view=0",
        ].sort(),
      ),
    )
    expect(deleted).toEqual([snapshotKey("abc")])
  })
})

describe("metaFromSnapshot", () => {
  const full = {
    id: "id1",
    slug: "abc",
    name: "Build",
    description: "d",
    visibility: "PUBLIC",
    item: { uniqueName: "u", category: "c", name: "n", imageName: "i" },
    buildData: { big: true },
    hideAuthor: false,
    likeCount: 3,
    viewCount: 9,
    user: {
      id: "u1",
      name: "N",
      username: "nick",
      displayUsername: "Nick",
      image: "x.png",
    },
    organization: {
      id: "o1",
      name: "Org",
      slug: "org",
      image: null,
      verified: true,
    },
    guide: { summary: "s", description: "long", updatedAt: "t" },
    partners: [],
  } as unknown as BuildDetailResponse

  it("keeps the unfurl fields and drops the loadout, guide body and author id", () => {
    const e = metaFromSnapshot(full)
    expect(e).toMatchObject({
      name: "Build",
      likeCount: 3,
      user: { name: "N", username: "nick", displayUsername: "Nick" },
      organization: { name: "Org", verified: true },
      guide: { summary: "s" },
    })
    const json = JSON.stringify(e)
    for (const leaked of ["big", "long", "u1", "x.png", "partners"]) {
      expect(json).not.toContain(leaked)
    }
  })

  it("keeps a redacted author redacted", () => {
    const hidden = {
      id: "",
      name: null,
      username: null,
      displayUsername: null,
      image: null,
    }
    const e = metaFromSnapshot({ ...full, hideAuthor: true, user: hidden })
    expect(e.user).toEqual({
      name: null,
      username: null,
      displayUsername: null,
    })
  })

  it("null org and guide", () => {
    const e = metaFromSnapshot({ ...full, organization: null, guide: null })
    expect(e.organization).toBeNull()
    expect(e.guide).toBeNull()
  })
})
