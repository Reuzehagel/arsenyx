import { beforeEach, describe, expect, it, vi } from "vitest"

import { auth } from "./auth"

// What /auth/update-user really stores, over an in-memory database. Better Auth
// merges our user hook's result over the request's values, so a field the hook
// merely leaves out is written as it was sent.

type Row = Record<string, unknown>
const db = vi.hoisted(() => {
  // auth.ts allows email sign-in, the only kind usable here, in development.
  process.env.NODE_ENV = "development"
  process.env.BETTER_AUTH_SECRET = "update-user-test-secret-0123456789abcdef"
  return { tables: {} as Record<string, Row[]> }
})
vi.mock("better-auth/adapters/prisma", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory")
  return { prismaAdapter: () => memoryAdapter(db.tables) }
})
vi.mock("./db", () => ({
  prisma: { user: { findUnique: async () => null } },
}))

let cookie: string
const post = (path: string, body: unknown) =>
  auth.handler(
    new Request(`http://localhost:8787/auth${path}`, {
      method: "POST",
      headers: {
        origin: "http://localhost:5173",
        "content-type": "application/json",
        cookie,
      },
      body: JSON.stringify(body),
    }),
  )

beforeEach(async () => {
  for (const model of ["user", "session", "account", "verification"])
    db.tables[model] = []
  cookie = ""
  const res = await post("/sign-up/email", {
    email: "tenno@example.test",
    password: "correct-horse-battery",
    name: "Tenno",
    username: "tenno",
    displayUsername: "Tenno",
    defaultBuildVisibility: "UNLISTED",
  })
  expect(res.status).toBe(200)
  cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ")
})

async function update(body: Row) {
  const res = await post("/update-user", body)
  expect(res.status).toBe(200)
  return db.tables.user[0]
}

describe("POST /auth/update-user", () => {
  it.each([
    "admin",
    " admin",
    "",
    "   ",
    // Reserved only once cut to the maximum and trimmed.
    `admin${" ".repeat(60)}x`,
  ])("keeps the old display name instead of %j", async (displayUsername) => {
    expect(await update({ displayUsername })).toMatchObject({
      displayUsername: "Tenno",
    })
  })

  it("stores a display name trimmed", async () => {
    expect(await update({ displayUsername: " Renamed " })).toMatchObject({
      displayUsername: "Renamed",
    })
  })

  it("keeps the old default visibility instead of an unknown one", async () => {
    expect(await update({ defaultBuildVisibility: "bogus" })).toMatchObject({
      defaultBuildVisibility: "UNLISTED",
    })
    expect(await update({ defaultBuildVisibility: "PRIVATE" })).toMatchObject({
      defaultBuildVisibility: "PRIVATE",
    })
  })
})
