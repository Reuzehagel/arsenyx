import { Hono } from "hono"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { invalidateBuilds, snapshotKey } from "./_build-snapshot"
import { builds } from "./builds"

// The anonymous GET /builds/:slug through both caches (edge, then KV): once a
// build goes PRIVATE, neither may keep serving it.

const db = vi.hoisted(() => ({ findBuild: vi.fn() }))
vi.mock("../auth", () => ({
  auth: { api: { getSession: async () => null } },
}))
vi.mock("../db", () => ({
  prisma: { build: { findUnique: db.findBuild } },
  sql: async () => [],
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
  put: async (k: string, value: string, opts: { metadata: unknown }) => {
    kvStore.set(k, { value, metadata: opts.metadata })
  },
  delete: vi.fn(),
}

const edgeStore = new Map<string, Response>()
const edge = {
  match: async (req: Request) => edgeStore.get(req.url)?.clone(),
  put: async (req: Request, res: Response) => {
    edgeStore.set(req.url, res)
  },
  delete: async (req: Request) => edgeStore.delete(req.url),
}

const app = new Hono()
app.route("/builds", builds)
app.post("/invalidate", (c) => {
  invalidateBuilds(c, ["abc"])
  return c.body(null, 204)
})
const send = (path: string, method = "GET") =>
  app.request(`http://api.test${path}`, { method }, { BUILD_SNAPSHOTS: kv })

beforeEach(async () => {
  vi.useFakeTimers()
  vi.spyOn(console, "error").mockImplementation(() => {})
  kvStore.clear()
  edgeStore.clear()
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
