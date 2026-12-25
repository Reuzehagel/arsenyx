import type { OrgBuildDeletion } from "@arsenyx/shared/api/orgs"
import type { Context } from "hono"

import { prisma } from "../db"
import { Prisma } from "../generated/prisma/client"
import { BuildVisibility, type OrgRole } from "../generated/prisma/enums"
import { isCurrentAdmin } from "../lib/session"
import { httpError } from "../lib/validate"

/**
 * Every Visibility / access rule for Builds: who may see, act on, or mutate a
 * single Build, and the scope of every Build list. Routes resolve the viewer
 * and call in here; they never restate a predicate.
 */

// ---------------------------------------------------------------------------
// Anonymous visibility
// ---------------------------------------------------------------------------

/** Visibilities anyone with the link may open. UNLISTED is "accessible by
 *  URL, not enumerable", so enumerating surfaces (lists, typeahead) use
 *  PUBLIC alone. */
const ANON_VISIBLE = [BuildVisibility.PUBLIC, BuildVisibility.UNLISTED]

export function isAnonVisible(visibility: string): boolean {
  return (ANON_VISIBLE as string[]).includes(visibility)
}

/** SQL list form, as literals: the values are enum constants, not input. */
export const ANON_VISIBLE_SQL = Prisma.raw(
  ANON_VISIBLE.map((v) => `'${v}'`).join(", "),
)

/** Prisma form of {@link isAnonVisible}. */
const ANON_VISIBLE_WHERE = {
  visibility: { in: ANON_VISIBLE },
} satisfies Prisma.BuildWhereInput

// ---------------------------------------------------------------------------
// Per-Build access
// ---------------------------------------------------------------------------

type Owned = {
  userId: string
  organizationId: string | null
  /** When the build joined its org; null/absent reads as long ago. */
  organizationSince?: Date | null
}
type AccessBuild = Owned & { visibility: BuildVisibility }
type Viewer = {
  id: string | undefined
  isOrgMember: boolean
  /** ADMIN of the Build's org (false when it has none). */
  isOrgAdmin?: boolean
  isAdmin?: boolean
  /** The Build's org's deletion settings; absent reads as the defaults. */
  orgPolicy?: OrgBuildDeletion
}

const mayMutate = (build: { userId: string }, viewer: Viewer) =>
  viewer.id != null && (build.userId === viewer.id || viewer.isOrgMember)

/** How long after a Build joins an org its author may still take it back,
 *  unless the org sets its own `authorGraceMinutes`. */
const ORG_GRACE_MINUTES_DEFAULT = 60

/** An org with no settings of its own: admin-only, the default hour. */
const DEFAULT_ORG_DELETE_POLICY: OrgBuildDeletion = {
  membersDeleteOwnBuilds: false,
  authorGraceMinutes: ORG_GRACE_MINUTES_DEFAULT,
}

/** The policy from an `organizations` row (null grace is the default). */
export const orgDeletePolicyOf = (org: {
  membersDeleteOwnBuilds: boolean
  authorGraceMinutes: number | null
}): OrgBuildDeletion => ({
  membersDeleteOwnBuilds: org.membersDeleteOwnBuilds,
  authorGraceMinutes: org.authorGraceMinutes ?? ORG_GRACE_MINUTES_DEFAULT,
})

/** Within the org's grace of the Build joining it. Measured from
 *  `organizationSince`, which only moves when the org does, so editing the
 *  build can't extend it. */
const inOrgGrace = (build: Owned, graceMinutes: number) =>
  build.organizationSince != null &&
  Date.now() - build.organizationSince.getTime() < graceMinutes * 60_000

/** Deleting a Build, or moving it out of its org: the author of a solo
 *  Build, an org ADMIN of an org Build. An org owns what is published under
 *  it, so by default neither a member nor the author (who may since have
 *  left) can take an org Build down, except the author within the grace
 *  period, to undo publishing to the wrong org. An org may opt to let its
 *  members delete their own Builds (`membersDeleteOwnBuilds`), which still
 *  needs the author to be a member now. */
const mayDelete = (build: Owned, viewer: Viewer) => {
  if (viewer.id == null) return false
  if (build.organizationId == null) return build.userId === viewer.id
  if (viewer.isOrgAdmin === true) return true
  if (build.userId !== viewer.id) return false
  const policy = viewer.orgPolicy ?? DEFAULT_ORG_DELETE_POLICY
  return (
    (policy.membersDeleteOwnBuilds && viewer.isOrgMember) ||
    inOrgGrace(build, policy.authorGraceMinutes)
  )
}

/** Per-Build access for one viewer. `isOrgMember` / `isOrgAdmin` are the
 *  viewer's membership in the Build's org (false when it has none). Admins
 *  may VIEW anything to moderate it, but never mutate or act on it
 *  (like/bookmark/fork). */
export function buildAccess(build: AccessBuild, viewer: Viewer) {
  const canMutate = mayMutate(build, viewer)
  const canAct = isAnonVisible(build.visibility) || canMutate
  return {
    canMutate,
    canDelete: mayDelete(build, viewer),
    canAct,
    canView: canAct || viewer.isAdmin === true,
  }
}

/** `userId`'s role in `organizationId`, null when not a member. The one
 *  membership lookup behind every access rule. */
export async function orgRole(
  organizationId: string,
  userId: string,
): Promise<OrgRole | null> {
  const membership = await prisma.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
    select: { role: true },
  })
  return membership?.role ?? null
}

/** The org's deletion settings. Only looked up when they can change an
 *  answer: the author of an org Build who isn't its ADMIN. */
async function orgDeletePolicy(
  organizationId: string,
): Promise<OrgBuildDeletion> {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { membersDeleteOwnBuilds: true, authorGraceMinutes: true },
  })
  return org ? orgDeletePolicyOf(org) : DEFAULT_ORG_DELETE_POLICY
}

/** The viewer's side of {@link mayDelete} on an org Build: their role, and
 *  the org's policy when it matters (see {@link orgDeletePolicy}). */
async function deleteViewer(build: Owned, userId: string) {
  const role =
    build.organizationId != null
      ? await orgRole(build.organizationId, userId)
      : null
  const orgPolicy =
    build.organizationId != null && role !== "ADMIN" && build.userId === userId
      ? await orgDeletePolicy(build.organizationId)
      : undefined
  return {
    isOrgMember: role != null,
    isOrgAdmin: role === "ADMIN",
    orgPolicy,
  }
}

/** Whether `userId` belongs to `organizationId`. */
export async function isOrgMember(
  organizationId: string,
  userId: string,
): Promise<boolean> {
  return (await orgRole(organizationId, userId)) != null
}

/** The viewer's membership in the Build's org, looked up only when it can
 *  change an answer: a signed-in viewer who isn't the author, on an org
 *  build. Anonymous viewers never query. */
async function memberOf(build: Owned, viewerId: string | undefined) {
  return (
    viewerId != null &&
    build.organizationId != null &&
    build.userId !== viewerId &&
    isOrgMember(build.organizationId, viewerId)
  )
}

/** {@link buildAccess} with membership resolved. On an org Build a signed-in
 *  viewer's role is looked up even when they're the author: deleting it
 *  turns on being an org ADMIN, or else on the org's policy. Anonymous
 *  viewers never query. */
export async function resolveAccess(
  build: AccessBuild,
  viewer: { id: string; isAdmin?: boolean } | undefined,
) {
  if (viewer == null)
    return buildAccess(build, { id: undefined, isOrgMember: false })
  return buildAccess(build, {
    id: viewer.id,
    isAdmin: viewer.isAdmin,
    ...(await deleteViewer(build, viewer.id)),
  })
}

/** {@link resolveAccess} for the request's signed-in viewer, with the admin
 *  moderation bypass: a fresh admin may VIEW any Build (GET /builds/:slug and
 *  /:slug/partners) — without it, an admin who sets someone else's build to
 *  PRIVATE loses the right to view it back. Acting goes through
 *  {@link canActOnBuild}, which has no admin bypass. */
export async function viewerAccess(
  c: Context,
  build: AccessBuild,
  viewerId: string | undefined,
) {
  const isAdmin = viewerId != null && (await isCurrentAdmin(c))
  const access = await resolveAccess(
    build,
    viewerId ? { id: viewerId, isAdmin } : undefined,
  )
  return { ...access, isAdmin }
}

/** The org columns behind {@link viewerAccessFromRow}, to read along with the
 *  Build. `members` holds the viewer's own row or nothing. None of it belongs
 *  on the wire. */
export function orgAccessSelect(viewerId: string) {
  return {
    membersDeleteOwnBuilds: true,
    authorGraceMinutes: true,
    members: { where: { userId: viewerId }, select: { role: true } },
  } as const satisfies Prisma.OrganizationSelect
}

type OrgAccessRow = Prisma.OrganizationGetPayload<{
  select: ReturnType<typeof orgAccessSelect>
}>

/** {@link viewerAccess} for a signed-in viewer on a Build whose org was read
 *  with {@link orgAccessSelect} for that same viewer: the same answer without
 *  the membership and policy queries. */
export async function viewerAccessFromRow(
  c: Context,
  build: AccessBuild & { organization: OrgAccessRow | null },
  viewerId: string,
) {
  const isAdmin = await isCurrentAdmin(c)
  const org = build.organization
  const role = org?.members[0]?.role
  const access = buildAccess(build, {
    id: viewerId,
    isAdmin,
    isOrgMember: role != null,
    isOrgAdmin: role === "ADMIN",
    orgPolicy: org ? orgDeletePolicyOf(org) : undefined,
  })
  return { ...access, isAdmin }
}

/** May this user edit / delete / relink the Build? Author or org member. */
export async function canMutateBuild(
  build: Owned,
  userId: string,
): Promise<boolean> {
  return mayMutate(build, {
    id: userId,
    isOrgMember: await memberOf(build, userId),
  })
}

/** May this user delete the Build, or move it out of its org? See
 *  {@link mayDelete}. */
export async function canDeleteBuild(
  build: Owned,
  userId: string,
): Promise<boolean> {
  return mayDelete(build, {
    id: userId,
    ...(await deleteViewer(build, userId)),
  })
}

/** The build when `userId` may edit it; throws 404 for a missing one, 403
 *  otherwise. */
export async function requireMutable<B extends Owned>(
  build: B | null,
  userId: string,
): Promise<B> {
  if (!build) throw httpError(404, "not_found")
  if (!(await canMutateBuild(build, userId))) throw httpError(403, "forbidden")
  return build
}

/** {@link requireMutable} for deleting or reverting (see mayDelete). */
export async function requireDeletable<B extends Owned>(
  build: B | null,
  userId: string,
): Promise<B> {
  if (!build) throw httpError(404, "not_found")
  if (!(await canDeleteBuild(build, userId))) {
    throw httpError(403, build.organizationId ? "org_admin_only" : "forbidden")
  }
  return build
}

/** May this viewer ACT on the Build (like / bookmark / fork)? Deliberately no
 *  admin bypass: an admin may VIEW any build to moderate it
 *  (GET /builds/:slug), but must not like, bookmark or fork a PRIVATE build
 *  they don't own. */
export async function canActOnBuild(
  build: AccessBuild,
  viewerId: string | undefined,
): Promise<boolean> {
  if (isAnonVisible(build.visibility)) return true
  // Past that, acting is mutating (see buildAccess's canAct).
  return viewerId != null && canMutateBuild(build, viewerId)
}

// ---------------------------------------------------------------------------
// Prisma scopes for single-shot finds (typeahead, partner strips, counts)
// ---------------------------------------------------------------------------

/** Typeahead (`GET /builds/search`): PUBLIC only — a typeahead is
 *  enumeration — plus the viewer's own builds at any visibility. */
export function searchScope(
  viewerId: string | undefined,
): Prisma.BuildWhereInput {
  return viewerId
    ? { OR: [{ visibility: BuildVisibility.PUBLIC }, { userId: viewerId }] }
    : { visibility: BuildVisibility.PUBLIC }
}

/** Every build `userId` may mutate: their own plus their orgs' (the partner
 *  picker's `mine=1`). */
export async function mutableScope(
  userId: string,
): Promise<Prisma.BuildWhereInput> {
  const memberships = await prisma.organizationMember.findMany({
    where: { userId },
    select: { organizationId: true },
  })
  if (memberships.length === 0) return { userId }
  return {
    OR: [
      { userId },
      { organizationId: { in: memberships.map((m) => m.organizationId) } },
    ],
  }
}

/** Partners a viewer may see in a build's strip: anonymously visible ones,
 *  plus the viewer's own. Filtered in the DB so hidden partners' joined
 *  rows are never selected. */
export function visiblePartnerScope(
  viewerId: string | undefined,
): Prisma.BuildWhereInput {
  return viewerId
    ? { OR: [ANON_VISIBLE_WHERE, { userId: viewerId }] }
    : ANON_VISIBLE_WHERE
}

/** A Build that counts toward an Organization's public face: its directory
 *  card and profile build counts. Same rule as {@link orgPublicScope}. */
export const ORG_PUBLIC_BUILD = {
  visibility: BuildVisibility.PUBLIC,
} as const satisfies Prisma.BuildWhereInput

/** A Build that counts as its author's public work (see
 *  {@link userPublicScope} for the rule and why the OR is shaped this way).
 *  The profile directory (`GET /users`) filters and counts users by this, so
 *  it agrees with what the profile page lists. Compose it, don't restate it. */
export const AUTHORED_PUBLIC_BUILD = {
  visibility: BuildVisibility.PUBLIC,
  OR: [{ organizationId: null }, { hideAuthor: false }],
} as const satisfies Prisma.BuildWhereInput

// ---------------------------------------------------------------------------
// List scopes (runList's raw-SQL `baseFilter`)
// ---------------------------------------------------------------------------

/** Named to match runList's param so a route spreads a scope:
 *    runList({ filters, ...publicScope(), defaultSort: "newest" }) */
export interface ListScope {
  baseFilter: Prisma.Sql
}

/** PUBLIC Builds only — the global browse list (`GET /builds`). */
export function publicScope(): ListScope {
  return { baseFilter: Prisma.sql`visibility = 'PUBLIC'` }
}

/** Every Build owned by `userId`, at any Visibility — the owner's own list
 *  (`GET /builds/mine`). */
export function ownerScope(userId: string): ListScope {
  return { baseFilter: Prisma.sql`"userId" = ${userId}` }
}

/** Builds `userId` has bookmarked AND may still see: anonymously visible, or
 *  their own — never someone else's PRIVATE (`GET /builds/bookmarks`). Not
 *  {@link buildAccess}: an org member's bookmark of a PRIVATE org Build is
 *  dropped here though they may open it (pre-existing, kept as is). */
export function bookmarkedScope(userId: string): ListScope {
  return {
    baseFilter: Prisma.sql`
      EXISTS (
        SELECT 1 FROM build_bookmarks bb
        WHERE bb."buildId" = builds.id AND bb."userId" = ${userId}
      )
      AND (visibility IN (${ANON_VISIBLE_SQL}) OR "userId" = ${userId})
    `,
  }
}

/** A User's authored PUBLIC Builds — their public profile list and aggregate
 *  stats (`GET /users/:username[/builds]`); the SQL form of
 *  {@link AUTHORED_PUBLIC_BUILD} plus the userId. Org-published Builds count
 *  as the author's work and appear here too (#317; cards carry the org
 *  byline, so attribution stays unambiguous) — except when the Build sets
 *  `hideAuthor`, which exists to keep the author off an org Build. Listing
 *  those on the author's own profile would undo the flag.
 *
 *  The `organizationId IS NULL` half of the OR is not redundant with
 *  `hideAuthor = false`: before deleteOrganization reset the flag, deleting
 *  an Organization nulled `organizationId` (schema `onDelete: SetNull`) and
 *  left `hideAuthor = true` behind, and those rows still exist. A Build with
 *  no org has no org to hide behind — it belongs on its author's profile
 *  regardless of the flag.
 *
 *  `userId` may be SQL for the id, for a statement that finds the user itself.
 *  The scope does not check the ban: that stays with the caller. */
export function userPublicScope(userId: string | Prisma.Sql): ListScope {
  return {
    baseFilter: Prisma.sql`"userId" = ${userId} AND visibility = 'PUBLIC' AND ("organizationId" IS NULL OR "hideAuthor" = false)`,
  }
}

/** An Organization's PUBLIC Builds — its public profile list
 *  (`GET /orgs/:slug/builds`). */
export function orgPublicScope(organizationId: string): ListScope {
  return {
    baseFilter: Prisma.sql`"organizationId" = ${organizationId} AND visibility = 'PUBLIC'`,
  }
}

/** Every Build published under an Organization, at any Visibility — the org
 *  page as seen by the org's own members. Membership grants view access to
 *  the org's PRIVATE Builds (#274), same as {@link buildAccess}. */
function orgMemberScope(organizationId: string): ListScope {
  return { baseFilter: Prisma.sql`"organizationId" = ${organizationId}` }
}

/** No Visibility filter at all — the admin moderation list sees every Build
 *  regardless of Visibility (`GET /admin/builds`). Guarded by requireAdmin at
 *  the route; the scope itself is deliberately unfiltered. */
export function allBuildsScope(): ListScope {
  return { baseFilter: Prisma.sql`TRUE` }
}

/** The org list scope for a viewer: members see everything published under
 *  the org, everyone else only PUBLIC. */
export async function orgListScope(
  organizationId: string,
  viewerId: string | undefined,
): Promise<ListScope> {
  const member =
    viewerId != null && (await isOrgMember(organizationId, viewerId))
  return member
    ? orgMemberScope(organizationId)
    : orgPublicScope(organizationId)
}
