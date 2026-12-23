// Wire shapes for profiles and the public directories (apps/api routes/users.ts,
// routes/orgs.ts). Dates are ISO strings on the wire (see build-dto.ts).

import type { DirectoryEnvelope, OrgBadge, OrgRole, PublicUser } from "./common"

export type ProfileBadges = {
  verified: boolean
  communityLeader: boolean
  moderator: boolean
  admin: boolean
}

export type ProfileStats = {
  buildCount: number
  totalLikes: number
  totalBookmarks: number
  totalViews: number
}

export type ProfileOrg = OrgBadge & { role: OrgRole }

/** `GET /users/:username`. */
export type Profile = PublicUser & {
  bio: string | null
  joinedAt: string
  badges: ProfileBadges
  stats: ProfileStats
  orgs: ProfileOrg[]
}

export type ProfileDirectoryItem = PublicUser & {
  bio: string | null
  joinedAt: string
  badges: ProfileBadges
  buildCount: number
}

/** `GET /users`. */
export type ProfileDirectoryResponse = DirectoryEnvelope & {
  users: ProfileDirectoryItem[]
}
