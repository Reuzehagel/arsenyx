import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import app from "./index"
import { DETAIL_TTL } from "./lib/edge-cache"

// The real app and the real Better Auth config over an in-memory database, with
// a cookie jar that drops cookies at their Max-Age like a browser does.

const DAY = 86_400_000
const ORIGIN = "http://localhost:5173"
const TOKEN = "better-auth.session_token"
const CACHE = "better-auth.session_data"

type Row = Record<string, unknown>
const db = vi.hoisted(() => {
  // auth.ts allows email sign-in, the only kind usable here, in development.
  process.env.NODE_ENV = "development"
  process.env.BETTER_AUTH_SECRET = "session-test-secret-0123456789abcdef"
  return {
    tables: {} as Record<string, Row[]>,
    sessionReads: 0,
    build: null as Row | null,
  }
})

vi.mock("better-auth/adapters/prisma", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory")
  return {
    prismaAdapter:
      () => (options: Parameters<ReturnType<typeof memoryAdapter>>[0]) => {
        const adapter = memoryAdapter(db.tables)(options)
        const findOne: typeof adapter.findOne = (args) => {
          if (args.model === "session") db.sessionReads++
          return adapter.findOne(args)
        }
        return { ...adapter, findOne }
      },
  }
})
vi.mock("./db", async (orig) => ({
  ...(await orig<typeof import("./db")>()),
  sql: async () => [],
  prisma: {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        db.tables.user.find((u) => u.id === where.id) ?? null,
    },
    build: { findUnique: async () => db.build, findMany: async () => [] },
    $executeRaw: async () => 0,
    $transaction: async () => [],
  },
}))
vi.mock("./routes/_build-snapshot", async (orig) => ({
  ...(await orig<typeof import("./routes/_build-snapshot")>()),
  readAnonSnapshot: async () => ({ text: "{}", meta: { id: "b1" } }),
  snapshotSlugs: async () => [],
}))

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext

class Jar {
  private cookies = new Map<string, { value: string; expires: number }>()

  names() {
    return [...this.cookies]
      .filter(([, c]) => c.expires > Date.now())
      .map(([name]) => name)
  }
  value(name: string) {
    return this.cookies.get(name)?.value
  }
  async send(method: string, path: string, body?: unknown) {
    const cookie = this.names()
      .map((name) => `${name}=${this.value(name)}`)
      .join("; ")
    const res = await app.fetch(
      new Request(`http://localhost:8787${path}`, {
        method,
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          ...(cookie && { cookie }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      {},
      ctx,
    )
    for (const line of res.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!
      const maxAge = /max-age=(\d+)/i.exec(line)?.[1]
      const expires = maxAge ? Date.now() + Number(maxAge) * 1000 : Infinity
      this.cookies.set(name, { value, expires })
    }
    return res
  }
  get(path: string) {
    return this.send("GET", path)
  }
}

const setCookieNames = (res: Response) =>
  res.headers.getSetCookie().map((line) => line.slice(0, line.indexOf("=")))
const pass = (ms: number) => vi.setSystemTime(Date.now() + ms)

const password = "correct-horse-battery"
async function signUp(flags: Row = {}) {
  const jar = new Jar()
  const username = `tenno${db.tables.user.length}`
  const res = await jar.send("POST", "/auth/sign-up/email", {
    email: `${username}@example.test`,
    password,
    name: username,
    username,
  })
  expect(res.status).toBe(200)
  Object.assign(db.tables.user.at(-1)!, flags)
  return jar
}

// Read by a signed-in viewer without the route itself needing more tables.
const PARTNERS = "/builds/some-build/partners"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  for (const model of ["user", "session", "account", "verification"]) {
    db.tables[model] = []
  }
  db.build = {
    id: "b1",
    userId: "someone-else",
    visibility: "PUBLIC",
    organizationId: null,
    partnerOrder: [],
    partnerVariants: {},
    partnerBuilds: [],
  }
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("session cookies on app routes", () => {
  it("looks the session up once per 60 s, not once per request", async () => {
    const jar = await signUp()
    pass(61_000)
    db.sessionReads = 0
    for (let i = 0; i < 3; i++) {
      expect((await jar.get(PARTNERS)).status).toBe(200)
    }
    expect(db.sessionReads).toBe(1)
    pass(61_000)
    await jar.get(PARTNERS)
    expect(db.sessionReads).toBe(2)
  })

  it("keeps a daily visitor signed in past day 7", async () => {
    const jar = await signUp()
    for (let day = 1; day <= 12; day++) {
      pass(DAY + 60_000)
      await jar.get(PARTNERS)
      expect(jar.names(), `day ${day}`).toContain(TOKEN)
    }
  })

  it("keeps the renewed token when an admin check reads the session again", async () => {
    const jar = await signUp({ isAdmin: true })
    db.build!.visibility = "PRIVATE"
    pass(2 * DAY)
    db.sessionReads = 0
    const res = await jar.get(PARTNERS)
    expect(res.status).toBe(200)
    expect(db.sessionReads).toBe(2)
    expect(setCookieNames(res).toSorted()).toEqual([CACHE, TOKEN])
  })

  it("clears the cookies of a revoked session", async () => {
    const jar = await signUp()
    db.tables.session.length = 0
    pass(61_000)
    await jar.get(PARTNERS)
    expect(jar.names()).toEqual([])
  })

  it("refuses a banned or revoked session's write at once, cache or not", async () => {
    const jar = await signUp()
    db.tables.user[0].isBanned = true
    expect((await jar.send("POST", "/builds", {})).status).toBe(403)
    db.tables.session.length = 0
    expect((await jar.send("POST", "/builds", {})).status).toBe(401)
  })
})

describe("Better Auth's own cookies on /auth/*", () => {
  it("update-user stores the new name in the cache cookie", async () => {
    const jar = await signUp()
    pass(61_000)
    const res = await jar.send("POST", "/auth/update-user", { name: "Lotus" })
    expect(res.status).toBe(200)
    const cached = Buffer.from(jar.value(CACHE)!, "base64url").toString()
    expect(JSON.parse(cached).session.user.name).toBe("Lotus")
  })

  it.each(["/auth/delete-user", "/auth/sign-out"])(
    "%s leaves no cookie behind",
    async (path) => {
      const jar = await signUp()
      pass(61_000)
      const res = await jar.send("POST", path, { password })
      expect(res.status).toBe(200)
      expect(db.tables.session).toEqual([])
      expect(jar.names()).toEqual([])
      await jar.get(PARTNERS)
      expect(jar.names()).toEqual([])
    },
  )
})

// A revoked session is anonymous to the cache but still has cookies to clear,
// so it is the one visitor who could leak them into a shared response.
describe("shared responses", () => {
  const revoked = async () => {
    const jar = await signUp()
    db.tables.session.length = 0
    pass(61_000)
    return jar
  }

  it("a public response carries no session cookie", async () => {
    const jar = await revoked()
    const res = await jar.get("/builds/some-build?view=0")
    expect(res.headers.get("Cache-Control")).toContain("public")
    expect(res.headers.getSetCookie()).toEqual([])
  })

  it("an edge-cached entry carries no cookie; the view cookie survives", async () => {
    const stored: Response[] = []
    vi.stubGlobal("caches", {
      default: {
        match: async () => stored[0]?.clone(),
        put: async (_key: Request, res: Response) => void stored.push(res),
      },
    })
    const jar = await revoked()
    const miss = await jar.get("/builds/some-build")
    expect(setCookieNames(miss)).toEqual(
      expect.arrayContaining(["vw_some-build", TOKEN, CACHE]),
    )
    expect(stored[0].headers.get("Cache-Control")).toBe(
      `public, max-age=${DETAIL_TTL}`,
    )
    expect(stored[0].headers.getSetCookie()).toEqual([])

    const hit = await (await revoked()).get("/builds/some-build")
    expect(hit.headers.getSetCookie()).toEqual([])
  })
})
