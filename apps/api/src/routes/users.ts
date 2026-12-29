import { LIST_DEFAULT_SORTS } from "@arsenyx/shared/api/build-list"
import type {
  Profile,
  ProfileDirectoryItem,
  ProfileDirectoryResponse,
  ProfileOrg,
  ProfileStats,
} from "@arsenyx/shared/api/users"
import { Hono } from "hono"

import { prisma, sql } from "../db"
import { Prisma } from "../generated/prisma/client"
import { edgeCache, LIST_TTL } from "../lib/edge-cache"
import { enforceAnonSearchLimit } from "../middleware/rate-limit"
import {
  BUILD_ORG_SELECT,
  BUILD_USER_SELECT,
  parseListQuery,
  runList,
} from "./_build-list"
import { AUTHORED_PUBLIC_BUILD, userPublicScope } from "./_build-visibility"
import { columnsSql, directoryPage, directoryQuery, matchAny } from "./_query"

export const users = new Hono()

const DIRECTORY_PAGE = 20

/** The user columns behind a public profile card. */
const PROFILE_SELECT = {
  ...BUILD_USER_SELECT,
  bio: true,
  createdAt: true,
  isVerified: true,
  isCommunityLeader: true,
  isModerator: true,
  isAdmin: true,
} as const

type ProfileRow = Prisma.UserGetPayload<{ select: typeof PROFILE_SELECT }>

function toProfileCard(u: ProfileRow) {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    displayUsername: u.displayUsername,
    image: u.image,
    bio: u.bio,
    joinedAt: u.createdAt.toISOString(),
    badges: {
      verified: u.isVerified,
      communityLeader: u.isCommunityLeader,
      moderator: u.isModerator,
      admin: u.isAdmin,
    },
  }
}

// Public profile directory. Lives on the router root rather than a named
// sibling like /users/public: `username` has no reserved-word list of its own
// (see RESERVED_USERNAMES in auth.ts — "public" isn't in it), so any named
// path here would shadow a real profile that happens to hold that handle.
// The root path can't collide with /:username at all.
// Edge-cached like GET /builds: a miss builds a PrismaClient and runs the
// heaviest app query in prod (an author count per user), and a new author
// showing up a couple of minutes late is fine.
users.get("/", edgeCache({ maxAge: LIST_TTL }), async (c) => {
  const dir = directoryQuery(c, DIRECTORY_PAGE)

  // Only charge the tighter search bucket when a query is actually present —
  // plain directory paging stays on the ANON_READ_LIMITER the router applies.
  if (dir.q) {
    const blocked = await enforceAnonSearchLimit(c, "/users?q=")
    if (blocked) return blocked
  }

  // Banned users 404 on the profile route, so they must not appear here
  // either. A null username means the account never finished handle setup and
  // has no profile URL to link to.
  //
  // The directory lists build *authors*, not every account — that's what the
  // page says it is, and an account with nothing published is a card that
  // leads to an empty profile. `AUTHORED_PUBLIC_BUILD` rather than a plain
  // visibility check so this agrees with what the profile page lists: a user
  // whose only builds are `hideAuthor` org builds has nothing on their profile
  // and doesn't belong here either.
  //
  // This applies to search too, not just paging. A directory whose results
  // change population depending on whether you typed would need its empty
  // state to explain itself; `/profile/<username>` remains the direct route to
  // anyone, published or not.
  const where: Prisma.UserWhereInput = {
    isBanned: false,
    username: { not: null },
    builds: { some: AUTHORED_PUBLIC_BUILD },
    ...matchAny(dir.q, ["username", "displayUsername", "name"]),
  }

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      // Mirrors the org directory's ordering: trusted accounts lead, then
      // newest first within each tier.
      orderBy: [
        { isVerified: "desc" },
        { isCommunityLeader: "desc" },
        { createdAt: "desc" },
        { id: "asc" },
      ],
      skip: dir.skip,
      take: dir.limit,
      select: {
        ...PROFILE_SELECT,
        // Same predicate as the `some` filter above and as the profile
        // page's own aggregate, so a card's count matches the profile it
        // links to. Every listed user therefore has a count of at least 1.
        _count: { select: { builds: { where: AUTHORED_PUBLIC_BUILD } } },
      },
    }),
    prisma.user.count({ where }),
  ])

  const items = rows.map((u): ProfileDirectoryItem => ({
    ...toProfileCard(u),
    buildCount: u._count.builds,
  }))
  return c.json(
    directoryPage(
      "users",
      items,
      total,
      dir,
    ) satisfies ProfileDirectoryResponse,
  )
})

users.get("/:username", async (c) => {
  const username = c.req.param("username").toLowerCase()
  if (!username || username.length > 64) {
    return c.json({ error: "invalid_username" }, 400)
  }

  // Plain SQL rather than Prisma: no PrismaClient is built for a profile read.
  // One statement, because the profile page waits for this request and every
  // statement in a row is another round trip to the database. A banned user is
  // no row, so nothing of theirs is ever read.
  const [row] = await sql<
    ProfileRow & { stats: ProfileStats; orgs: ProfileOrg[] }
  >(Prisma.sql`
    SELECT ${columnsSql(PROFILE_SELECT, "u")},
      (SELECT row_to_json(totals) FROM (
         SELECT COUNT(*)::int AS "buildCount",
           COALESCE(SUM("likeCount"), 0)::int AS "totalLikes",
           COALESCE(SUM("bookmarkCount"), 0)::int AS "totalBookmarks",
           COALESCE(SUM("viewCount"), 0)::int AS "totalViews"
         FROM builds WHERE ${userPublicScope(Prisma.sql`u.id`).baseFilter}
       ) totals) AS stats,
      (SELECT COALESCE(json_agg(row_to_json(org)), '[]'::json) FROM (
         SELECT ${columnsSql(BUILD_ORG_SELECT, "o")}, m.role
         FROM organization_members m
         JOIN organizations o ON o.id = m."organizationId"
         WHERE m."userId" = u.id
         ORDER BY m."joinedAt" ASC
       ) org) AS orgs
    FROM users u WHERE u.username = ${username} AND NOT u."isBanned"
  `)
  if (!row) return c.json({ error: "not_found" }, 404)

  return c.json({
    ...toProfileCard(row),
    stats: row.stats,
    orgs: row.orgs,
  } satisfies Profile)
})

users.get("/:username/builds", async (c) => {
  const username = c.req.param("username").toLowerCase()
  // Side by side, not in a row: a second connection costs far less time than a
  // round trip to a distant database. The list finds the user itself and does
  // not check the ban, so nothing of it may go out before the lookup says so.
  const list = runList({
    filters: parseListQuery(c),
    ...userPublicScope(
      Prisma.sql`(SELECT id FROM users WHERE username = ${username})`,
    ),
    defaultSort: LIST_DEFAULT_SORTS.user,
  })
  // A 404 discards the list, whose failure would then be an unhandled
  // rejection. Not Promise.all: that would turn the 404 into a 500.
  list.catch(() => {})

  const [user] = await sql<{ isBanned: boolean }>(Prisma.sql`
    SELECT "isBanned" FROM users WHERE username = ${username}
  `)
  if (!user || user.isBanned) return c.json({ error: "not_found" }, 404)

  return c.json(await list)
})
