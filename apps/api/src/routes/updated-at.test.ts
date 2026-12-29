import { readFileSync } from "node:fs"

import { PrismaPg } from "@prisma/adapter-pg"
import { Pool } from "pg"
import { beforeEach, expect, it, vi } from "vitest"

import { PrismaClient } from "../generated/prisma/client"
import {
  linkPartners,
  savePartnerOrder,
  savePartnerVariant,
  unlinkPartners,
} from "./_build-partners"
import { deleteOrganization } from "./_build-snapshot"
import { admin } from "./admin"

// "Updated 5 minutes ago" and the Recently updated sort mean the build was
// edited. Prisma sets @updatedAt on every update it writes, so these run the
// real Prisma client and read the SQL it sends to a stub connection.

const WASM = "../generated/prisma/internal/query_compiler_fast_bg.wasm"
vi.mock(
  "../generated/prisma/internal/query_compiler_fast_bg.wasm?module",
  () => ({
    default: new WebAssembly.Module(
      readFileSync(new URL(WASM, import.meta.url)),
    ),
  }),
)

const scope = vi.hoisted(() => ({
  prisma: undefined as unknown as Record<string | symbol, unknown>,
}))
vi.mock("../db", () => ({
  prisma: new Proxy({}, { get: (_, prop) => scope.prisma[prop] }),
  sql: async () => [],
  sometimesInBackground: () => {},
  registerBackgroundWork: () => {},
}))
vi.mock("../auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        response: { user: { id: "u1", isAdmin: true } },
        headers: new Headers(),
      }),
    },
  },
}))
vi.mock("../middleware/rate-limit", () => ({
  rateLimitUser: () => async (_c: unknown, next: () => Promise<void>) => next(),
}))

const sent: string[] = []

const ROW: Record<string, string> = {
  visibility: "PUBLIC",
  partnerBuilds: "[]",
}

/** Answers every query with one row: 1 for a count, else ROW or "x". */
class StubPool extends Pool {
  // @ts-expect-error -- a stub for the one overload the adapter calls
  override async query({ text }: { text: string }) {
    sent.push(text)
    const count = text.includes("COUNT(")
    const names = [
      ...(
        /^(?:SELECT|.* RETURNING) (.*?)(?: FROM |$)/s.exec(text)?.[1] ?? ""
      ).matchAll(/"([\w$]+)"(?:::text)?(?:,|$)/g),
    ].map((m) => m[1])
    return {
      fields: names.map((name) => ({ name, dataTypeID: count ? 20 : 25 })),
      rows: [names.map((n) => (count ? "1" : (ROW[n] ?? "x")))],
      rowCount: 1,
    }
  }
  // @ts-expect-error -- as above
  override async connect() {
    return {
      query: (q: { text: string }) => this.query(q),
      on() {},
      removeListener() {},
      release() {},
    }
  }
}

beforeEach(() => {
  sent.length = 0
  // The snapshot reload after a write can't read the stub's row.
  vi.spyOn(console, "error").mockImplementation(() => {})
  scope.prisma = new PrismaClient({
    adapter: new PrismaPg(new StubPool() as unknown as Pool),
  }) as unknown as typeof scope.prisma
})

const kv = { put: async () => {}, delete: async () => {} }
const env = { BUILD_SNAPSHOTS: kv }
const context = { req: { url: "http://api.test/" }, env } as never
const own = { id: "a", partnerVariants: { b: 1 }, partnerBuilds: [{ id: "b" }] }
const partner = { id: "b", partnerVariants: {} }

it.each<[string, string, () => Promise<unknown>]>([
  ["linking partners", "_PartnerBuilds", () => linkPartners("a", "b")],
  ["unlinking partners", "partnerVariants", () => unlinkPartners(own, partner)],
  ["reordering partners", "partnerOrder", () => savePartnerOrder(own, ["b"])],
  [
    "choosing a partner's variant",
    "partnerVariants",
    () => savePartnerVariant(own, "b", 2),
  ],
  ["deleting its org", "hideAuthor", () => deleteOrganization(context, "o1")],
  [
    "an admin's visibility change",
    "visibility",
    async () => {
      const res = await admin.request(
        "/builds/abc",
        { method: "PATCH", body: JSON.stringify({ visibility: "PRIVATE" }) },
        env,
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    },
  ],
])("%s doesn't mark the build as updated", async (_, column, write) => {
  const failure = await write().then(
    () => undefined,
    (err: unknown) => err,
  )
  const writes = sent.filter((q) => /^\s*(UPDATE|INSERT|DELETE)/.test(q))
  expect(writes.join("\n")).toContain(column)
  expect(writes.filter((q) => /SET .*"updatedAt" =/s.test(q))).toEqual([])
  expect(failure).toBeUndefined()
})
