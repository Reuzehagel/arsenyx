import { describe, expect, it } from "vitest"

import { webOrigins } from "./env"
import app from "./index"
import { ROUTES } from "./routes/_table"

// End-to-end over the real middleware stack in src/index.ts. The unit test in
// middleware/security-headers.test.ts covers the header logic; this one exists
// to catch a *wiring* regression — securityHeaders must sit outermost, and it
// must not disturb the CORS preflight that every browser mutation depends on.

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext

const fetchApp = (req: Request) => app.fetch(req, {}, ctx)

describe("app security wiring", () => {
  it("hardens responses that never touch a route guard", async () => {
    const res = await fetchApp(new Request("http://api.test/health"))
    expect(res.status).toBe(200)
    expect(res.headers.get("content-security-policy")).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    )
    expect(res.headers.get("x-content-type-options")).toBe("nosniff")
  })

  it("leaves the credentialed CORS preflight intact", async () => {
    const origin = webOrigins[0]
    const res = await fetchApp(
      new Request("http://api.test/builds", {
        method: "OPTIONS",
        headers: {
          origin,
          "access-control-request-method": "POST",
        },
      }),
    )
    expect(res.status).toBeLessThan(300)
    expect(res.headers.get("access-control-allow-origin")).toBe(origin)
    expect(res.headers.get("access-control-allow-credentials")).toBe("true")
  })

  it("rejects a cross-origin mutation before it reaches a handler", async () => {
    const res = await fetchApp(
      new Request("http://api.test/builds/abc", {
        method: "DELETE",
        headers: { origin: "https://evil.example" },
      }),
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "forbidden_origin" })
  })

  // Covers every router in the table, including paths with no segment after the
  // mount (`/users`): one that skipped the guards would accept cross-origin and
  // banned-user writes with no other symptom.
  // Hono lists a route once per handler, middleware included, hence the Set.
  const writes = new Set(
    ROUTES.flatMap(({ path, router }) =>
      router.routes
        .filter((r) => ["POST", "PUT", "PATCH", "DELETE"].includes(r.method))
        .map((r) => `${r.method} ${`${path}${r.path}`.replace(/\/$/, "")}`),
    ),
  )
  it("finds the write routes", () => {
    expect(writes).toContain("PATCH /builds/:slug")
  })
  it.each([...writes, "POST /users"])(
    "refuses a cross-origin %s",
    async (route) => {
      const [method, path] = route.split(" ")
      const res = await fetchApp(
        new Request(`http://api.test${path.replace(/:\w+/g, "x")}`, {
          method,
          headers: { origin: "https://evil.example" },
        }),
      )
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: "forbidden_origin" })
    },
  )
})
