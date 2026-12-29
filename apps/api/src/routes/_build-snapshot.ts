import type {
  BuildDetailResponse,
  BuildMetaResponse,
} from "@arsenyx/shared/api/build-dto"
import type { Context } from "hono"

import type { Bindings } from "../bindings"
import { prisma, registerBackgroundWork, sql } from "../db"
import { Prisma } from "../generated/prisma/client"
import type { BuildVisibility } from "../generated/prisma/enums"
import { purgeEdge } from "../lib/edge-cache"
import { DETAIL_MARKERS } from "../lib/measure"
import {
  ANON_VIEWER,
  BUILD_ORG_SELECT,
  BUILD_USER_SELECT,
  DETAIL_INCLUDE,
  type DetailRow,
  type ListRow,
  serializeBuildDetail,
} from "./_build-list"
import { partnerSelect, serializePartners } from "./_build-partners"
import { ANON_VISIBLE_SQL, isAnonVisible } from "./_build-visibility"
import { columnsSql, jsonObjectSql } from "./_query"

// Anonymous build-detail snapshots in Workers KV (binding BUILD_SNAPSHOTS),
// and everything that keeps them — and the edge cache in front of them —
// fresh.
//
// An edge-cache miss on GET /builds/:slug would otherwise open a pg connection
// and query Postgres, even though the anonymous answer only changes when the
// build is edited. The anonymous full payload (partner strip included) is
// stored here once per build, globally, and every anonymous miss in any colo is
// a KV get instead. Signed-in viewers stay on the live path.
//
// Writers: read-through on a missing key (readAnonSnapshot), and a
// write-through refresh on every mutation that changes what an anonymous
// viewer sees (invalidateBuilds and the helpers below), or just a delete when
// it touches every build of an org or author. A PRIVATE or deleted build is
// never stored: the refresh deletes its key, and the read path
// re-checks the visibility in the metadata.
//
// Staleness bound: SNAPSHOT_TTL. Counts (likeCount, viewCount, bookmarkCount,
// dislikeCount), author name/avatar and org name/logo are frozen until the next
// refresh, i.e. at most SNAPSHOT_TTL plus KV's ~60 s cross-colo read cache.
// That is also the bound for what no trigger refreshes: counts, direct DB
// scripts, and Better Auth refreshing name/avatar from GitHub on sign-in
// (overrideUserInfoOnSignIn, auth.ts). Account and org changes made through
// the API are covered (snapshotSlugs + invalidateBuilds in admin.ts, orgs.ts
// and index.ts).
//
// It is long because every miss rebuilds from Postgres while the visitor waits,
// and long-tail builds viewed less often than the TTL miss on every view.
export const SNAPSHOT_TTL = 24 * 60 * 60

export type SnapshotMeta = { id: string; visibility: BuildVisibility }
export type Snapshot = { body: BuildDetailResponse; meta: SnapshotMeta }

export const snapshotKey = (slug: string) => `build:${slug}`

const snapshotKv = (c: Context) => (c.env as Bindings).BUILD_SNAPSHOTS

// ---------------------------------------------------------------------------
// Detail variants
// ---------------------------------------------------------------------------

/** The three responses GET /builds/:slug serves, each its own edge-cache
 *  entry:
 *  - `full`: the page payload; counts a view.
 *  - `meta` (`?meta=1`): the slim unfurl payload the web Worker
 *    (apps/web/worker/index.ts) fetches for bot scrapes, cookieless. No view
 *    — every Discord unfurl would inflate viewCount, and the Set-Cookie would
 *    defeat the Worker's edge cache.
 *  - `noView` (`?view=0`): the embed viewer (apps/web/src/embed-main.tsx).
 *    Full body minus the partner strip; an impression on a third-party page
 *    is not a build view, and with no Set-Cookie it is browser-cacheable. */
const DETAIL_VARIANTS = {
  full: "",
  meta: "?meta=1",
  noView: "?view=0",
} as const

export type DetailVariant = keyof typeof DETAIL_VARIANTS

export function detailVariant(c: Context): DetailVariant {
  if (c.req.query("meta") === "1") return "meta"
  if (c.req.query("view") === "0") return "noView"
  return "full"
}

/** The edge-cache URL of one detail variant. */
export const detailCachePath = (slug: string, variant: DetailVariant) =>
  `/builds/${encodeURIComponent(slug)}${DETAIL_VARIANTS[variant]}`

/** Every edge-cache URL of a build's detail. A purge that missed one would
 *  keep leaking a PRIVATE/deleted build through it until TTL expiry. */
export function detailCachePaths(slug: string): string[] {
  return (Object.keys(DETAIL_VARIANTS) as DetailVariant[]).map((v) =>
    detailCachePath(slug, v),
  )
}

// ---------------------------------------------------------------------------
// Read path
// ---------------------------------------------------------------------------

/** Every Build column Prisma's `include` reads, as a select. */
const BUILD_SELECT = Object.fromEntries(
  Object.keys(Prisma.BuildScalarFieldEnum).map((column) => [column, true]),
)

const STRIP = partnerSelect(undefined).partnerBuilds

/** The author and org of the build aliased `b`, as json objects. */
const bylineSql = (b: "b" | "p") => Prisma.sql`
  (SELECT ${jsonObjectSql(BUILD_USER_SELECT, "u")}
   FROM users u WHERE u.id = ${Prisma.raw(b)}."userId") AS "user",
  (SELECT ${jsonObjectSql(BUILD_ORG_SELECT, "o")}
   FROM organizations o WHERE o.id = ${Prisma.raw(b)}."organizationId") AS organization
`

// `ORDER BY p.id` decides which partners make the cap and how those missing
// from `partnerOrder` sort; Prisma orders the live path's strip the same way.
const SNAPSHOT_COLUMNS_SQL = Prisma.sql`
  ${columnsSql(BUILD_SELECT, "b")},
  ${bylineSql("b")},
  (SELECT ${jsonObjectSql(DETAIL_INCLUDE.buildGuide.select, "g")}
   FROM build_guides g WHERE g."buildId" = b.id) AS "buildGuide",
  (SELECT COALESCE(json_agg(row_to_json(partner)), '[]'::json) FROM (
     SELECT ${columnsSql(STRIP.select, "p")}, ${bylineSql("p")}
     FROM "_PartnerBuilds" link JOIN builds p ON p.id = link."B"
     WHERE link."A" = b.id AND p.visibility IN (${ANON_VISIBLE_SQL})
     ORDER BY p.id
     LIMIT ${STRIP.take}
   ) partner) AS "partnerBuilds"
`

/** A row whose dates came back inside JSON, so as text. */
type JsonDates<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] }

type SnapshotRow = Omit<DetailRow, "buildGuide"> & {
  buildGuide: JsonDates<NonNullable<DetailRow["buildGuide"]>> | null
  partnerBuilds: JsonDates<ListRow>[]
}

/** The columns hold UTC but Postgres writes them to JSON without a zone, which
 *  `Date` would read as local time. */
const utcDate = (text: string) => new Date(`${text}Z`)

/** The anonymous GET /:slug body, partner strip included, in one query. null
 *  when the build is missing or not anonymously visible, so a PRIVATE build
 *  can never become a snapshot. Plain SQL, because a visitor waits on this and
 *  starting a PrismaClient is most of a cold isolate's miss. */
async function loadAnonSnapshot(slug: string): Promise<Snapshot | null> {
  const [row] = await sql<SnapshotRow>(Prisma.sql`
    SELECT ${SNAPSHOT_COLUMNS_SQL} FROM builds b WHERE b.slug = ${slug}
  `)
  if (!row || !isAnonVisible(row.visibility)) return null
  const build = {
    ...row,
    buildGuide: row.buildGuide && {
      ...row.buildGuide,
      updatedAt: utcDate(row.buildGuide.updatedAt),
    },
    partnerBuilds: row.partnerBuilds.map((p) => ({
      ...p,
      createdAt: utcDate(p.createdAt),
      updatedAt: utcDate(p.updatedAt),
    })),
  }
  return {
    body: {
      ...serializeBuildDetail(build, ANON_VIEWER),
      partners: serializePartners(build),
    },
    meta: { id: build.id, visibility: build.visibility },
  }
}

// Put a fresh snapshot, or drop the key when the build is gone or not
// anonymously visible. The visibility check is repeated here so a caller can
// never store a PRIVATE build by passing the wrong row.
export async function writeSnapshot(
  kv: KVNamespace,
  slug: string,
  snap: Snapshot | null,
): Promise<void> {
  if (!snap || !isAnonVisible(snap.meta.visibility)) {
    await kv.delete(snapshotKey(slug))
    return
  }
  await kv.put(snapshotKey(slug), JSON.stringify(snap.body), {
    expirationTtl: SNAPSHOT_TTL,
    metadata: snap.meta,
  })
}

/** The anonymous detail as stored JSON text, from KV or (on a miss) Postgres
 *  with a background read-through write. null = not found for an anonymous
 *  viewer. */
export async function readAnonSnapshot(
  c: Context,
  slug: string,
): Promise<{ text: string; meta: SnapshotMeta } | null> {
  const kv = snapshotKv(c)
  // A failed KV read falls back to Postgres rather than 500ing the page.
  const hit = await kv
    .getWithMetadata<SnapshotMeta>(snapshotKey(slug), "text")
    .catch(() => null)
  // A key whose metadata isn't anonymously visible is treated as missing,
  // never served.
  if (
    hit?.value != null &&
    hit.metadata &&
    isAnonVisible(hit.metadata.visibility)
  ) {
    return { text: hit.value, meta: hit.metadata }
  }
  console.log(DETAIL_MARKERS.kvMiss)
  const snap = await loadAnonSnapshot(slug)
  // Only store real snapshots: a delete per 404/PRIVATE probe is a billed KV
  // write, and a stale key is already ignored by the check above.
  if (!snap) return null
  registerBackgroundWork(writeSnapshot(kv, slug, snap), "snapshot write")
  return { text: JSON.stringify(snap.body), meta: snap.meta }
}

// The slim `?meta=1` payload, derived from the full anonymous body so one key
// serves both. The author is already redacted (visibleAuthor) in the snapshot.
export function metaFromSnapshot(d: BuildDetailResponse): BuildMetaResponse {
  return {
    name: d.name,
    description: d.description,
    visibility: d.visibility,
    hideAuthor: d.hideAuthor,
    likeCount: d.likeCount,
    viewCount: d.viewCount,
    item: d.item,
    user: {
      name: d.user.name,
      username: d.user.username,
      displayUsername: d.user.displayUsername,
    },
    organization: d.organization
      ? { name: d.organization.name, verified: d.organization.verified }
      : null,
    guide: d.guide ? { summary: d.guide.summary } : null,
  }
}

// ---------------------------------------------------------------------------
// Invalidation
// ---------------------------------------------------------------------------

// A read-through that loaded the row just before a mutation committed can land
// its put after the mutation's refresh (KV is last-writer-wins), undoing e.g.
// a PRIVATE flip for a whole TTL. Refreshing a second time this much later
// overwrites it; the read-through's DB read finishes well inside the delay.
// It also retries a refresh that failed: KV takes one write per second per key,
// so two quick saves can reject one.
const RACE_REFRESH_MS = 5_000

/** Builds worked on at once: each holds a whole build in memory, and Workers
 *  open at most six connections at a time anyway. */
const REFRESH_CONCURRENCY = 6

/** Most builds whose edge entries are evicted on both passes. A request gets
 *  1,000 Cache API calls and an eviction takes one per variant, so a bigger
 *  batch is evicted on the second pass only. Even that runs out above roughly
 *  333 builds: the edge entries of the rest expire within DETAIL_TTL. */
const EVICT_TWICE_MAX = 150

async function refreshTwice(
  c: Context,
  slugs: string[],
  dropped: ReadonlySet<string>,
) {
  const refresh = async (slug: string, evict: boolean) => {
    const snap = dropped.has(slug) ? null : await loadAnonSnapshot(slug)
    await writeSnapshot(snapshotKv(c), slug, snap)
    // After the KV write: a read before it would cache the old snapshot again.
    if (evict) await purgeEdge(c, detailCachePaths(slug))
  }
  const pass = async (evict: boolean) => {
    const queue = slugs.values()
    const worker = async () => {
      for (const slug of queue) {
        await refresh(slug, evict).catch((err) =>
          console.error(`snapshot refresh ${slug} failed`, err),
        )
      }
    }
    await Promise.all(Array.from({ length: REFRESH_CONCURRENCY }, worker))
  }
  await pass(slugs.length <= EVICT_TWICE_MAX)
  await new Promise((r) => setTimeout(r, RACE_REFRESH_MS))
  await pass(true)
}

/** Every mutation that changes what an anonymous viewer of these builds sees:
 *  after the response, rewrites (or drops) each KV snapshot and evicts the
 *  colo-local edge cache. A change to a build's card also shows in its
 *  partners' strips: pass {@link affectedSlugs}.
 *
 *  `drop` is for builds that are gone, and for changes to every build of an org
 *  or author: their snapshots are only deleted, without loading a row, and the
 *  next view rebuilds what still exists. */
export function invalidateBuilds(
  c: Context,
  slugs: string[],
  drop: string[] = [],
): void {
  const all = [...new Set([...drop, ...slugs])]
  if (all.length === 0) return
  registerBackgroundWork(
    refreshTwice(c, all, new Set(drop)),
    "snapshot refresh",
  )
}

/** Select for {@link affectedSlugs}. */
export const AFFECTED_SELECT = {
  slug: true,
  partnerBuilds: { select: { slug: true } },
} as const

/** The build plus every build whose partner strip lists it. */
export const affectedSlugs = (b: {
  slug: string
  partnerBuilds: { slug: string }[]
}) => [b.slug, ...b.partnerBuilds.map((p) => p.slug)]

/** Slugs whose anonymous snapshot shows a matching build: the builds plus
 *  every build whose partner strip lists one. Read BEFORE a delete (rows
 *  cascade away), then pass to invalidateBuilds after the write. */
export async function snapshotSlugs(
  where: Prisma.BuildWhereInput,
): Promise<string[]> {
  const rows = await prisma.build.findMany({
    where,
    select: AFFECTED_SELECT,
  })
  return rows.flatMap(affectedSlugs)
}

/** Deletes an Organization. Its builds survive, detached (organizationId →
 *  null), and `hideAuthor` goes with the org: a detached build has no org to
 *  hide behind, and a stale flag would keep it off its author's profile. Their
 *  snapshots embed the org, so they're dropped. Raw SQL, so losing the org
 *  doesn't count as an edit (Prisma would set updatedAt). */
export async function deleteOrganization(
  c: Context,
  organizationId: string,
): Promise<void> {
  const slugs = await snapshotSlugs({ organizationId })
  await prisma.$transaction([
    prisma.$executeRaw`
      UPDATE builds SET "organizationId" = NULL, "hideAuthor" = false
      WHERE "organizationId" = ${organizationId}
    `,
    prisma.organization.delete({
      where: { id: organizationId },
      select: { id: true },
    }),
  ])
  invalidateBuilds(c, [], slugs)
}
