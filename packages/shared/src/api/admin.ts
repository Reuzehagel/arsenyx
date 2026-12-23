// Wire shapes for the admin console (apps/api routes/admin.ts). Dates are ISO
// strings on the wire (see build-dto.ts).

import type { BuildListResponse } from "./build-dto"
import type { DirectoryEnvelope, PublicUser } from "./common"
import type { OrgDirectoryItem } from "./orgs"

/** The account flags an admin can set. */
export const ADMIN_USER_FLAGS = [
  "isVerified",
  "isCommunityLeader",
  "isModerator",
  "isAdmin",
  "isBanned",
] as const

export type AdminUserFlag = (typeof ADMIN_USER_FLAGS)[number]

export type AdminUser = PublicUser &
  Record<AdminUserFlag, boolean> & {
    email: string
    createdAt: string
    buildCount: number
  }

/** `GET /admin/users`. */
export type AdminUsersResponse = DirectoryEnvelope & { users: AdminUser[] }

/** `GET /admin/builds` — the shared build list, authors always revealed. */
export type AdminBuildsResponse = BuildListResponse

export type AdminOrg = OrgDirectoryItem

/** `GET /admin/orgs`. */
export type AdminOrgsResponse = DirectoryEnvelope & { orgs: AdminOrg[] }

/** `GET /admin/stats`. */
export type AdminStats = {
  userCount: number
  orgCount: number
  buildCount: number
  buildsDay: number
  buildsWeek: number
  buildsMonth: number
  buildsByCategory: Array<{ category: string; count: number }>
}
