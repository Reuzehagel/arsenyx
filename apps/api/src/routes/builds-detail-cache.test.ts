import { Hono } from "hono"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { invalidateBuilds, snapshotKey } from "./_build-snapshot"
import { builds } from "./builds"

// The anonymous GET /builds/:slug through both caches (edge, then KV): once a
// build goes PRIVATE, neither may keep serving it.

const db = vi.hoisted(() => ({ findBuild: vi.fn() }))
vi.mock("../auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        response: null,
        headers: new Headers(),
      }),
    },
  },
}))
vi.mock("../db", () => ({
  prisma: {},
  sql: async () => [await db.findBuild()],
  sometimesInBackground: () => {},
  registerBackgroundWork: (p: Promise<unknown>) => void p.catch(() => {}),
}))

const build = (visibility: string) => ({
  id: "id1",
  slug: "abc",
  visibility,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  user: { id: "u1" },
  organization: null,
  buildGuide: null,
  partnerBuilds: [],
  partnerOrder: [],
  partnerVariants: {},
})

const kvStore = new Map<string, { value: string; metadata: unknown }>()
const kv = {
  getWithMetadata: async (k: string) =>
    kvStore.get(k) ?? { value: null, metadata: null },
  put: vi.fn(async (k: string, value: string, opts: { metadata: unknown }) => {
    kvStore.set(k, { value, metadata: opts.metadata })
  }),
  delete: vi.fn(),
}

const edgeStore = new Map<string, Response>()
const edge = {
  match: async (req: Request) => edgeStore.get(req.url)?.clone(),
  put: async (req: Request, res: Response) => {
    edgeStore.set(req.url, res)
  },
  delete: vi.fn(async (req: Request) => edgeStore.delete(req.url)),
}

const app = new Hono()
app.route("/builds", builds)
app.post("/invalidate", (c) => {
  invalidateBuilds(c, ["abc"])
  return c.body(null, 204)
})
app.post("/drop", (c) => {
  invalidateBuilds(c, [], ["abc"])
  return c.body(null, 204)
})
const many = Array.from({ length: 300 }, (_, i) => `s${i}`)
app.post("/invalidate-many", (c) => {
  invalidateBuilds(c, many)
  return c.body(null, 204)
})
app.post("/drop-many", (c) => {
  invalidateBuilds(c, [], many)
  return c.body(null, 204)
})
const send = (path: string, method = "GET") =>
  app.request(`http://api.test${path}`, { method }, { BUILD_SNAPSHOTS: kv })

beforeEach(async () => {
  vi.useFakeTimers()
  vi.spyOn(console, "error").mockImplementation(() => {})
  kvStore.clear()
  edgeStore.clear()
  kv.put.mockClear()
  edge.delete.mockClear()
  kv.delete.mockReset()
  kv.delete.mockImplementation(async (k: string) => void kvStore.delete(k))
  vi.stubGlobal("caches", { default: edge })
  db.findBuild.mockReset()
  db.findBuild.mockResolvedValue(build("PUBLIC"))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("a build going PRIVATE", () => {
  it("is dropped by the second refresh when the first one fails", async () => {
    await send("/builds/abc")
    await vi.runAllTimersAsync()
    expect(kvStore.has(snapshotKey("abc"))).toBe(true)

    db.findBuild.mockResolvedValue(build("PRIVATE"))
    kv.delete.mockRejectedValueOnce(new Error("429 Too Many Requests"))
    await send("/invalidate", "POST")
    await vi.runAllTimersAsync()

    expect(kvStore.has(snapshotKey("abc"))).toBe(false)
    expect((await send("/builds/abc")).status).toBe(404)
  })

  it("leaves the edge cache even when read before the KV refresh lands", async () => {
    await send("/builds/abc")
    await vi.runAllTimersAsync()

    db.findBuild.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 50))
      return build("PRIVATE")
    })
    await send("/invalidate", "POST")
    // Still served from the old KV snapshot, and stored at the edge again.
    expect((await send("/builds/abc")).status).toBe(200)
    await vi.runAllTimersAsync()

    expect([...edgeStore.keys()]).toEqual([])
  })
})

it("drops a deleted build from both caches without the database", async () => {
  await send("/builds/abc")
  await vi.runAllTimersAsync()
  db.findBuild.mockClear()

  await send("/drop", "POST")
  await vi.runAllTimersAsync()

  expect(db.findBuild).not.toHaveBeenCalled()
  expect([...kvStore.keys(), ...edgeStore.keys()]).toEqual([])
})

// Workers allow 1,000 Cache API calls and 1,000 KV operations per request.
describe("300 builds at once", () => {
  it("refreshes them a few at a time, within the Workers limits", async () => {
    let loading = 0
    let peak = 0
    db.findBuild.mockImplementation(async () => {
      peak = Math.max(peak, ++loading)
      await new Promise((r) => setTimeout(r, 10))
      loading--
      return build("PUBLIC")
    })
    await send("/invalidate-many", "POST")
    await vi.runAllTimersAsync()

    expect(kvStore.size).toBe(300)
    expect(peak).toBeLessThanOrEqual(6)
    expect(kv.put.mock.calls.length).toBeLessThanOrEqual(1000)
    expect(edge.delete.mock.calls.length).toBeLessThanOrEqual(1000)
  })

  it("drops them without loading any", async () => {
    for (const slug of many) {
      kvStore.set(snapshotKey(slug), { value: "{}", metadata: null })
      edgeStore.set(`http://api.test/builds/${slug}`, new Response())
    }
    await send("/drop-many", "POST")
    await vi.runAllTimersAsync()

    expect(kvStore.size + edgeStore.size).toBe(0)
    expect(db.findBuild).not.toHaveBeenCalled()
    expect(kv.delete.mock.calls.length).toBeLessThanOrEqual(1000)
    expect(edge.delete.mock.calls.length).toBeLessThanOrEqual(1000)
  })

  it("retries the ones whose first write failed", async () => {
    for (const slug of many) {
      kvStore.set(snapshotKey(slug), { value: "{}", metadata: null })
      edgeStore.set(`http://api.test/builds/${slug}`, new Response())
    }
    db.findBuild.mockResolvedValue(build("PRIVATE"))
    let calls = 0
    kv.delete.mockImplementation(async (k: string) => {
      if (++calls <= 300) throw new Error("429 Too Many Requests")
      kvStore.delete(k)
    })
    await send("/invalidate-many", "POST")
    await vi.runAllTimersAsync()

    expect(kvStore.size + edgeStore.size).toBe(0)
  })
})

it("keys the edge cache by detail variant, ignoring other query params", async () => {
  for (const query of ["", "?x=1", "?view=1", "?view=0&x=1", "?x=1&meta=1"])
    await send(`/builds/abc${query}`)
  await vi.runAllTimersAsync()

  expect([...edgeStore.keys()].sort()).toEqual([
    "http://api.test/builds/abc",
    "http://api.test/builds/abc?meta=1",
    "http://api.test/builds/abc?view=0",
  ])
})
