import { beforeEach, describe, expect, it, vi } from "vitest"

import { auth } from "../auth"
import app from "../index"

// Through the real app: Hono only runs middleware registered ahead of the route
// it matches, so a limiter declared after the /auth/* handler would silently do
// nothing.
vi.mock("../auth", async (orig) => {
  const m = await orig<typeof import("../auth")>()
  return { ...m, auth: { ...m.auth, handler: vi.fn() } }
})

// Stand-in for the Workers Rate Limiting binding declared in wrangler.toml.
function fakeLimiter(success: boolean) {
  return { limit: vi.fn(async () => ({ success })) }
}

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext

const fetchAuth = (req: Request, env: object) => app.fetch(req, env, ctx)

beforeEach(() => {
  vi.mocked(auth.handler).mockReset()
  vi.mocked(auth.handler).mockResolvedValue(new Response("{}"))
})

const IP = { headers: { "cf-connecting-ip": "203.0.113.7" } }

describe("rateLimitAuth", () => {
  it("passes the request through when under the cap", async () => {
    const limiter = fakeLimiter(true)
    const res = await fetchAuth(
      new Request("http://api.test/auth/get-session", IP),
      { AUTH_LIMITER: limiter },
    )
    expect(res.status).toBe(200)
    expect(limiter.limit).toHaveBeenCalledWith({ key: "ip:203.0.113.7" })
  })

  it("returns 429 once the cap is exceeded", async () => {
    const res = await fetchAuth(
      new Request("http://api.test/auth/get-session", IP),
      { AUTH_LIMITER: fakeLimiter(false) },
    )
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: "rate_limited" })
    expect(auth.handler).not.toHaveBeenCalled()
  })

  it("covers non-GET methods", async () => {
    // Unlike the anon-read limiter this must throttle POSTs — sign-in,
    // sign-out and update-user are the sensitive endpoints here.
    const res = await fetchAuth(
      new Request("http://api.test/auth/sign-in/social", {
        method: "POST",
        ...IP,
      }),
      { AUTH_LIMITER: fakeLimiter(false) },
    )
    expect(res.status).toBe(429)
  })

  it("buckets callers missing cf-connecting-ip under a shared key", async () => {
    const limiter = fakeLimiter(true)
    await fetchAuth(new Request("http://api.test/auth/get-session"), {
      AUTH_LIMITER: limiter,
    })
    expect(limiter.limit).toHaveBeenCalledWith({ key: "ip:unknown" })
  })

  it("fails open outside production when the binding is missing", async () => {
    // A stripped wrangler.toml (dev/tests) must not break auth entirely.
    const res = await fetchAuth(
      new Request("http://api.test/auth/get-session", IP),
      {},
    )
    expect(res.status).toBe(200)
  })
})
