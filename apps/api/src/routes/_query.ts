// Shared query pieces: query-string parsers for paginated list routes, and SQL
// column lists generated from Prisma selects.

import { MAX_PAGE } from "@arsenyx/shared/api/build-list"
import type { DirectoryEnvelope } from "@arsenyx/shared/api/common"
import { SEARCH_Q_MAX } from "@arsenyx/shared/api/limits"

import { Prisma } from "../generated/prisma/client"

export function parsePage(v: string | undefined): number {
  const n = parseInt(v ?? "1", 10)
  if (!Number.isFinite(n) || n <= 0) return 1
  return Math.min(n, MAX_PAGE)
}

export function trimQ(
  v: string | undefined,
  max = SEARCH_Q_MAX,
): string | undefined {
  const t = v?.trim()
  return t && t.length > 0 ? t.slice(0, max) : undefined
}

const TRUE_VALUES = new Set(["1", "true", "yes", "on", ""])
const FALSE_VALUES = new Set(["0", "false", "no", "off"])

// Tri-state boolean for optional filter params: `true`, `false`, or `undefined`
// meaning "don't filter on this at all".
//
// The three states matter. A two-state parser (present-and-truthy vs anything
// else) can't express "only rows where this is false" — `?hasGuide=false`
// collapses into the same thing as omitting the param, which is what issue #319
// reported. Callers must branch on `!== undefined`, not on truthiness.
//
// A bare key (`?hasGuide`, which Hono surfaces as "") reads as true: that's the
// convention for HTML-ish flag params, and it's what a human typing a URL
// expects. Unrecognized values are `undefined` (ignored) rather than an error,
// matching how `sort` and `category` already treat junk input on these routes.
export function parseBool(v: string | undefined): boolean | undefined {
  if (v === undefined) return undefined
  const s = v.trim().toLowerCase()
  if (TRUE_VALUES.has(s)) return true
  if (FALSE_VALUES.has(s)) return false
  return undefined
}

/** `?page` / `?q` for an offset-paged directory (users, orgs, admin lists). */
export function directoryQuery(
  c: { req: { query: (k: string) => string | undefined } },
  limit: number,
) {
  const page = parsePage(c.req.query("page"))
  return { page, q: trimQ(c.req.query("q")), skip: (page - 1) * limit, limit }
}

/** The directory response: `{ [key]: items, total, page, limit }`. */
export function directoryPage<K extends string, T>(
  key: K,
  items: T[],
  total: number,
  { page, limit }: { page: number; limit: number },
) {
  return { [key]: items, total, page, limit } as Record<K, T[]> &
    DirectoryEnvelope
}

/** Case-insensitive substring match of `q` on any of `fields`; no filter when
 *  `q` is empty. */
export function matchAny<F extends string>(q: string | undefined, fields: F[]) {
  if (!q) return {}
  return {
    OR: fields.map(
      (f) =>
        ({ [f]: { contains: q, mode: "insensitive" } }) as {
          [K in F]?: { contains: string; mode: "insensitive" }
        },
    ),
  }
}

const scalarKeys = (select: Record<string, unknown>) =>
  Object.keys(select).filter((k) => select[k] === true)

/** The scalar columns of a Prisma select as a SQL column list, so a plain-SQL
 *  read returns the same row as the Prisma one. Selects are compile-time
 *  constants, never input, so Prisma.raw is safe. */
export function columnsSql(select: Record<string, unknown>, alias?: string) {
  const prefix = alias ? `${alias}.` : ""
  return Prisma.raw(
    scalarKeys(select)
      .map((k) => `${prefix}"${k}"`)
      .join(", "),
  )
}

/** {@link columnsSql} as one json object, for a joined relation. */
export function jsonObjectSql(select: Record<string, unknown>, alias: string) {
  return Prisma.raw(
    `json_build_object(${scalarKeys(select)
      .map((k) => `'${k}', ${alias}."${k}"`)
      .join(", ")})`,
  )
}
