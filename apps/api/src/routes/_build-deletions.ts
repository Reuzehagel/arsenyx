import type { PublicUser } from "@arsenyx/shared/api/common"
import { DELETION_RETENTION_DAYS } from "@arsenyx/shared/api/limits"
import type { OrgDeletedBuild } from "@arsenyx/shared/api/orgs"
import type { Context } from "hono"

import { prisma, sometimesInBackground } from "../db"
import { Prisma } from "../generated/prisma/client"
import type { BuildVisibility } from "../generated/prisma/enums"
import { BUILD_USER_SELECT } from "./_build-list"
import {
  AFFECTED_SELECT,
  affectedSlugs,
  invalidateBuilds,
} from "./_build-snapshot"
import { jsonObjectSql } from "./_query"

// Deleting a build, and the BuildDeletion tombstone that lets an org's admins
// bring it back. A restore keeps its tombstone, so the record of who deleted
// what outlives it.

/** The tombstone's `build` JSON: the builds row as Prisma returned it
 *  (dates as ISO strings), plus the relations deleteBuild includes. Votes and
 *  bookmarks are absent on tombstones written before they were saved. */
type TombstoneBuild = {
  id: string
  slug: string
  userId: string
  organizationId: string | null
  /** Absent on tombstones written before it was recorded. */
  organizationSince?: string | null
  hideAuthor: boolean
  itemUniqueName: string
  itemCategory: string
  itemName: string
  itemImageName: string | null
  name: string
  description: string | null
  visibility: BuildVisibility
  buildData: Prisma.InputJsonValue
  hasShards: boolean
  hasGuide: boolean
  formaCount: number
  formaCalcVersion: number
  catalogVersion: string | null
  viewCount: number
  forkedFromId: string | null
  partnerOrder?: string[]
  partnerVariants?: Prisma.InputJsonValue
  createdAt: string
  updatedAt: string
  buildGuide: {
    id: string
    summary: string | null
    description: string | null
    createdAt: string
    updatedAt: string
  } | null
  partnerBuilds?: { id: string }[]
  likes?: { userId: string; value: number; createdAt: string }[]
  bookmarks?: { userId: string; createdAt: string }[]
}

const LIST_LIMIT = 200

const retentionCutoff = () =>
  new Date(Date.now() - DELETION_RETENTION_DAYS * 86_400_000)

/** Deletes one build, logging a BuildDeletion tombstone in the same
 *  transaction, and refreshes it (dropping its snapshot) and its partners'
 *  strips. False when there was no such build. */
export async function deleteBuild(
  c: Context,
  where: { id: string } | { slug: string },
  deletedById: string,
): Promise<boolean> {
  const found = await prisma.build.findUnique({
    where,
    select: { id: true, ...AFFECTED_SELECT },
  })
  if (!found) return false
  const deleted = await prisma.$transaction(async (tx) => {
    // Row lock: an edit committing mid-delete would otherwise be missing from
    // the tombstone, and a concurrent delete waits here, then finds nothing.
    await tx.$executeRaw`SELECT 1 FROM builds WHERE id = ${found.id} FOR UPDATE`
    const build = await tx.build.findUnique({
      where: { id: found.id },
      // Partner ids ride along so an undo can relink the strip (_PartnerBuilds),
      // and votes and bookmarks so it can bring them back (restoreOrgDeletion).
      include: {
        buildGuide: true,
        partnerBuilds: { select: { id: true } },
        likes: { select: { userId: true, value: true, createdAt: true } },
        bookmarks: { select: { userId: true, createdAt: true } },
      },
    })
    if (!build) return false
    await tx.buildDeletion.create({
      data: {
        buildId: build.id,
        slug: build.slug,
        deletedById,
        build: build as unknown as Prisma.InputJsonValue,
      },
    })
    await tx.build.delete({ where: { id: build.id } })
    return true
  })
  if (!deleted) return false
  invalidateBuilds(c, affectedSlugs(found), [found.slug])
  sometimesInBackground(0.1, "build deletion prune", () =>
    prisma.buildDeletion.deleteMany({
      where: { deletedAt: { lt: retentionCutoff() } },
    }),
  )
  return true
}

type DeletedRow = {
  id: string
  slug: string
  deletedAt: Date
  name: string
  itemUniqueName: string
  itemCategory: string
  itemName: string
  itemImageName: string | null
  likeCount: number
  author: PublicUser | null
  deletedBy: PublicUser | null
}

const userJson = (alias: string) =>
  Prisma.sql`CASE WHEN ${Prisma.raw(alias)}.id IS NULL THEN NULL
    ELSE ${jsonObjectSql(BUILD_USER_SELECT, alias)} END`

/** Builds deleted from `organizationId` within the restore window whose slug
 *  isn't live again (restored, by this or by hand), newest first. A build
 *  deleted, restored and deleted again shows once, as its latest deletion, and
 *  not at all when that was from elsewhere (its author had moved it out). */
export async function listOrgDeletions(
  organizationId: string,
): Promise<OrgDeletedBuild[]> {
  const rows = await prisma.$queryRaw<DeletedRow[]>`
    SELECT * FROM (
      SELECT DISTINCT ON (d.slug)
        d.id, d.slug, d."deletedAt",
        d.build->>'name' AS name,
        d.build->>'itemUniqueName' AS "itemUniqueName",
        d.build->>'itemCategory' AS "itemCategory",
        d.build->>'itemName' AS "itemName",
        d.build->>'itemImageName' AS "itemImageName",
        (SELECT COUNT(*)::int FROM jsonb_array_elements(
          COALESCE(d.build->'likes', '[]'::jsonb)) l
         WHERE (l->>'value')::int = 1) AS "likeCount",
        ${userJson("au")} AS author,
        ${userJson("du")} AS "deletedBy"
      FROM build_deletions d
      LEFT JOIN users au ON au.id = d.build->>'userId'
      LEFT JOIN users du ON du.id = d."deletedById"
      WHERE d.build->>'organizationId' = ${organizationId}
        AND d."deletedAt" >= ${retentionCutoff()}
        AND NOT EXISTS (SELECT 1 FROM builds b WHERE b.slug = d.slug)
        AND NOT EXISTS (
          SELECT 1 FROM build_deletions newer
          WHERE newer.slug = d.slug AND newer."deletedAt" > d."deletedAt"
        )
      ORDER BY d.slug, d."deletedAt" DESC
    ) latest
    ORDER BY "deletedAt" DESC
    LIMIT ${LIST_LIMIT}
  `
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    item: {
      uniqueName: r.itemUniqueName,
      category: r.itemCategory,
      name: r.itemName,
      imageName: r.itemImageName,
    },
    author: r.author,
    deletedBy: r.deletedBy,
    deletedAt: r.deletedAt.toISOString(),
    likeCount: r.likeCount,
  }))
}

/** Every column a restore must set, so a new one fails to compile here rather
 *  than coming back as its default. The rest is relations a tombstone doesn't
 *  hold. */
type RestoredColumns = Record<
  Exclude<
    keyof Prisma.BuildUncheckedCreateInput,
    | "buildGuide"
    | "forks"
    | "linkedFrom"
    | "linkedTo"
    | "overframeLinks"
    | "partneredBy"
    | "revisions"
    | "viewDays"
  >,
  unknown
>

export type RestoreResult =
  | { ok: true; slug: string }
  | { ok: false; error: "not_found" | "already_restored" }

/** Recreates the build a tombstone of `organizationId` recorded: same id and
 *  slug (old links work again), its guide, votes and bookmarks from accounts
 *  that still exist, and its partner links to builds that still exist, both
 *  sides. Counters are recounted from what came back. An author whose
 *  account is gone hands it to `actorId` with the author hidden, as account
 *  deletion would have (beforeUserDeletion). Revisions and view history were
 *  never kept. */
export async function restoreOrgDeletion(
  c: Context,
  organizationId: string,
  deletionId: string,
  actorId: string,
): Promise<RestoreResult> {
  const result = await prisma.$transaction(async (tx) => {
    // Two admins restoring the same build queue here; the second finds it live.
    const [row] = await tx.$queryRaw<
      { build: TombstoneBuild; deletedAt: Date }[]
    >`
      SELECT build, "deletedAt" FROM build_deletions
      WHERE id = ${deletionId}
        AND build->>'organizationId' = ${organizationId}
        AND "deletedAt" >= ${retentionCutoff()}
      FOR UPDATE
    `
    if (!row) return { ok: false, error: "not_found" } as const
    const b = row.build

    const live = await tx.build.count({
      where: { OR: [{ id: b.id }, { slug: b.slug }] },
    })
    if (live > 0) return { ok: false, error: "already_restored" } as const

    // Only the latest deletion counts: a build that was restored and then left
    // the org isn't the org's to bring back.
    const newer = await tx.buildDeletion.count({
      where: { slug: b.slug, deletedAt: { gt: row.deletedAt } },
    })
    if (newer > 0) return { ok: false, error: "not_found" } as const

    const likes = b.likes ?? []
    const bookmarks = b.bookmarks ?? []
    const partnerIds = (b.partnerBuilds ?? []).map((p) => p.id)
    const [users, partners, forkedFrom] = await Promise.all([
      tx.user.findMany({
        where: {
          id: {
            in: [
              b.userId,
              ...likes.map((l) => l.userId),
              ...bookmarks.map((m) => m.userId),
            ],
          },
        },
        select: { id: true },
      }),
      tx.build.findMany({
        where: { id: { in: partnerIds } },
        select: { id: true, slug: true },
      }),
      b.forkedFromId
        ? tx.build.count({ where: { id: b.forkedFromId } })
        : Promise.resolve(0),
    ])
    const exists = new Set(users.map((u) => u.id))
    const keptLikes = likes.filter((l) => exists.has(l.userId))
    const keptBookmarks = bookmarks.filter((m) => exists.has(m.userId))
    const authorGone = !exists.has(b.userId)

    await tx.build.create({
      data: {
        id: b.id,
        slug: b.slug,
        userId: authorGone ? actorId : b.userId,
        organizationId,
        // Kept, so a restore never reopens the author's grace period.
        organizationSince: b.organizationSince ?? null,
        hideAuthor: authorGone ? true : b.hideAuthor,
        itemUniqueName: b.itemUniqueName,
        itemCategory: b.itemCategory,
        itemName: b.itemName,
        itemImageName: b.itemImageName,
        name: b.name,
        description: b.description,
        visibility: b.visibility,
        buildData: b.buildData,
        hasShards: b.hasShards,
        hasGuide: b.hasGuide,
        formaCount: b.formaCount ?? 0,
        formaCalcVersion: b.formaCalcVersion ?? 0,
        catalogVersion: b.catalogVersion ?? null,
        viewCount: b.viewCount,
        likeCount: keptLikes.filter((l) => l.value === 1).length,
        dislikeCount: keptLikes.filter((l) => l.value === -1).length,
        bookmarkCount: keptBookmarks.length,
        forkedFromId: forkedFrom > 0 ? b.forkedFromId : null,
        partnerOrder: b.partnerOrder ?? [],
        partnerVariants: b.partnerVariants ?? {},
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
        ...(b.buildGuide && {
          buildGuide: {
            create: {
              id: b.buildGuide.id,
              summary: b.buildGuide.summary,
              description: b.buildGuide.description,
              createdAt: b.buildGuide.createdAt,
              updatedAt: b.buildGuide.updatedAt,
            },
          },
        }),
        likes: {
          create: keptLikes.map((l) => ({
            userId: l.userId,
            value: l.value,
            createdAt: l.createdAt,
          })),
        },
        bookmarks: {
          create: keptBookmarks.map((m) => ({
            userId: m.userId,
            createdAt: m.createdAt,
          })),
        },
        // Prisma's implicit self-M:N writes one side of the join row; the
        // partners' own side is mirrored below (as the partner routes do).
        partnerBuilds: { connect: partners.map((p) => ({ id: p.id })) },
      } satisfies RestoredColumns,
    })
    for (const p of partners) {
      await tx.build.update({
        where: { id: p.id },
        data: { partnerBuilds: { connect: { id: b.id } } },
      })
    }
    return {
      ok: true,
      slug: b.slug,
      partnerSlugs: partners.map((p) => p.slug),
    } as const
  })
  if (!result.ok) return result
  invalidateBuilds(c, [result.slug, ...result.partnerSlugs])
  return { ok: true, slug: result.slug }
}
