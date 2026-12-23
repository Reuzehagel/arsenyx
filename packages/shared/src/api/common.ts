// Shapes shared by several wire modules. Imports nothing, so the resource
// modules (users, orgs, build-dto) can all build on it without a cycle.

/** The public face of an account: what any viewer may see of an author or
 *  member. */
export type PublicUser = {
  id: string
  name: string | null
  username: string | null
  displayUsername: string | null
  image: string | null
}

export type OrgRole = "ADMIN" | "MEMBER"

/** An organization as credited on a build or a profile. */
export type OrgBadge = {
  id: string
  name: string
  slug: string
  image: string | null
  /** Admin-granted trust flag — verified orgs render purple, others muted. */
  verified: boolean
}

/** Pagination envelope of every directory (users, orgs, admin lists). */
export type DirectoryEnvelope = {
  total: number
  page: number
  limit: number
}
