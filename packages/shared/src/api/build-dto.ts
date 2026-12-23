// Canonical wire shapes for the build-detail and build-list JSON the api
// emits (see apps/api/src/routes/_build-list.ts `serializeBuildDetail` /
// `serializeListRow`). The api is the single producer of these shapes and
// the web client is the consumer; keeping the contract here stops the two
// sides from drifting.
//
// Dates are serialized to ISO strings over the wire (Hono's `c.json`
// stringifies `Date` to ISO), so they are typed as `string` here even
// though the in-memory serializer rows hold `Date` objects.

import type { BuildChange } from "../warframe/build-diff"
import type { OrgBadge, PublicUser } from "./common"

export const BUILD_VISIBILITIES = ["PUBLIC", "PRIVATE", "UNLISTED"] as const

export type BuildVisibility = (typeof BUILD_VISIBILITIES)[number]

export function isBuildVisibility(v: unknown): v is BuildVisibility {
  return (
    typeof v === "string" &&
    (BUILD_VISIBILITIES as readonly string[]).includes(v)
  )
}

/** Author summary embedded in build detail/list rows. */
export type BuildUserSummary = PublicUser

/** Organization summary embedded in build detail/list rows. */
export type BuildOrganizationSummary = OrgBadge

export type BuildItemSummary = {
  /** Stable DE identifier — used to resolve the CURRENT catalog image at
   *  render time, since the stored `imageName` rots across image-scheme
   *  changes (see useItemImage). */
  uniqueName: string
  category: string
  name: string
  imageName: string | null
}

export type BuildGuideSummary = {
  summary: string | null
  description: string | null
  updatedAt: string
}

/** Response shape of `GET /builds/:slug` (session route, with viewer state). */
export type BuildDetailResponse = {
  id: string
  slug: string
  name: string
  description: string | null
  visibility: BuildVisibility
  item: BuildItemSummary
  buildData: unknown
  hasShards: boolean
  hasGuide: boolean
  hideAuthor: boolean
  likeCount: number
  dislikeCount: number
  bookmarkCount: number
  viewCount: number
  formaCount: number
  createdAt: string
  updatedAt: string
  user: BuildUserSummary
  organization: BuildOrganizationSummary | null
  guide: BuildGuideSummary | null
  isOwner: boolean
  /** May delete the build: the author of a solo build, an org admin of an
   *  org build. */
  canDelete: boolean
  viewerHasLiked: boolean
  viewerHasDisliked: boolean
  viewerHasBookmarked: boolean
  /** The partner strip, same rows as `GET /builds/:slug/partners`. Absent on
   *  embed loads (`?view=0`), which never render it. */
  partners?: PartnerBuild[]
}

/** A partner-strip row (`GET /builds/:slug/partners`, detail `partners`): a
 *  list item plus the owner's saved variant target (`?v=` index on the
 *  partner build). Omitted / 0 = default variant. */
export type PartnerBuild = BuildListItemResponse & { variant?: number }

/** `GET /builds/:slug/partners` and `GET /builds/search`. */
export type PartnersResponse = { builds: PartnerBuild[] }

/** Body of `POST /builds`. The API reads every field defensively: a missing
 *  or malformed optional one falls back rather than failing the save. */
export type BuildCreateRequest = BuildUpdateRequest & {
  name: string
  itemUniqueName: string
  itemCategory: string
  itemName: string
  buildData: unknown
}

/** Body of `PATCH /builds/:slug`. An absent field is left alone. */
export type BuildUpdateRequest = {
  name?: string
  description?: string | null
  visibility?: BuildVisibility
  organizationId?: string | null
  hideAuthor?: boolean
  buildData?: unknown
  /** Computed client-side, the only place with the game catalog. */
  formaCount?: number
  /** The catalog version `formaCount` was computed against. */
  catalogVersion?: string
  guide?: { summary: string | null; description: string | null }
  itemImageName?: string | null
  /** Shown in the edit log. */
  revisionNote?: string
}

/** What every build write answers with. */
export type BuildWriteResponse = { id: string; slug: string }

/** `POST`/`DELETE /builds/:slug/like` and `/dislike`. */
export type LikeResponse = {
  hasLiked: boolean
  hasDisliked: boolean
  likeCount: number
  dislikeCount: number
}

/** `POST`/`DELETE /builds/:slug/bookmark`. */
export type BookmarkResponse = { hasBookmarked: boolean; bookmarkCount: number }

/** Response shape of `GET /builds/:slug?meta=1`: the slim payload the web
 *  edge Worker reads to inject unfurl meta (apps/web/worker/index.ts). */
export type BuildMetaResponse = {
  name: string
  description: string | null
  visibility: BuildVisibility
  hideAuthor: boolean
  likeCount: number
  viewCount: number
  item: BuildItemSummary
  /** All null when the author is redacted (hideAuthor). */
  user: Pick<BuildUserSummary, "name" | "username" | "displayUsername">
  organization: { name: string; verified: boolean } | null
  guide: { summary: string | null } | null
}

/** One entry in a build's edit log (`GET /builds/:slug/revisions`). Consecutive
 *  saves by the same editor are folded into one entry server-side, so `at` is
 *  the newest save in the group and `changes` is their merged result. */
export type BuildRevisionResponse = {
  id: string
  at: string
  kind: "CREATED" | "EDITED"
  /** Null when the account has since been deleted — the entry survives the
   *  user (BuildRevision.editorId is SetNull), un-attributed. */
  editor: BuildUserSummary | null
  /** Author-typed notes from the folded saves, newest first. */
  notes: string[]
  changes: BuildChangeResponse[]
  /** How many raw saves this entry represents. >1 means it was folded. */
  saves: number
  /** The version a revert from this entry puts back (org builds only): the
   *  build as it was just before `at` here, which is this entry's first save
   *  or an earlier one in the same editing session. Absent when none is kept. */
  revert?: { id: string; at: string }
}

/** The change list goes over the wire exactly as the differ produces it —
 *  aliased rather than restated so the two can't drift. */
export type BuildChangeResponse = BuildChange

export type BuildRevisionsResponse = {
  revisions: BuildRevisionResponse[]
  /** True when older entries exist beyond the returned window. */
  truncated: boolean
}

/** A single row in a paginated build list response. */
export type BuildListItemResponse = {
  id: string
  slug: string
  name: string
  visibility: BuildVisibility
  likeCount: number
  bookmarkCount: number
  viewCount: number
  formaCount: number
  hasGuide: boolean
  hasShards: boolean
  hideAuthor: boolean
  createdAt: string
  updatedAt: string
  item: BuildItemSummary
  user: BuildUserSummary
  organization: BuildOrganizationSummary | null
}

/** Paginated build list response (`/builds`, `/users/:username/builds`, …). */
export type BuildListResponse = {
  builds: BuildListItemResponse[]
  total: number
  page: number
  limit: number
}
