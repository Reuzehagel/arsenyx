import { expect, it, vi } from "vitest"

import app from "../index"

// Signed-in reads that aren't on a public router, so the anonymous read
// throttle never sees them: each needs its own per-user limit.

vi.mock("../auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        response: { user: { id: "u1" } },
        headers: new Headers(),
      }),
    },
  },
}))
vi.mock("../db", async (orig) => ({
  ...(await orig<typeof import("../db")>()),
  prisma: {
    issueReport: { findMany: async () => [] },
    build: { findMany: async () => [] },
    userRateLimitWindow: { upsert: async () => ({ requestCount: 1000 }) },
  },
}))

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext

it.each(["/reports", "/me/builds/export"])(
  "limits GET %s per user",
  async (path) => {
    const res = await app.fetch(new Request(`http://api.test${path}`), {}, ctx)
    expect(res.status).toBe(429)
  },
)
