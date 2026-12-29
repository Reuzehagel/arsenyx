import type {
  BuildRevisionResponse,
  BuildRevisionsResponse,
} from "@arsenyx/shared/api/build-dto"
import {
  diffBuildData,
  mergeChanges,
  NO_CHANGES_LABEL,
  type BuildChange,
} from "@arsenyx/shared/warframe/build-diff"

import { prisma, sometimesInBackground } from "../db"
import type { Prisma } from "../generated/prisma/client"
import type {
  BuildRevisionKind,
  BuildVisibility,
} from "../generated/prisma/enums"
import type { InputJsonValue } from "../generated/prisma/internal/prismaNamespace"
import { BUILD_USER_SELECT } from "./_build-list"

// The edit log behind `GET /builds/:slug/revisions`. The route itself (auth,
// permission gate, response) stays in builds.ts; everything here is the shape
// of an entry — how a save is described on write, and how a burst of saves
// collapses on read.

/** describeEdit's entry for a save it can describe no change in. */
export const UPDATED_LABEL = "Updated"

/** Matches BuildRevision.note's @db.VarChar(300). */
export const MAX_REVISION_NOTE = 300

export type GuideInput = {
  summary: string | null
  description: string | null
}

/** A validated `PATCH /builds/:slug`: absent = leave the column alone. The
 *  handler builds it, describeEdit logs it, and toBuildUpdate writes it. */
export type BuildPatch = {
  name?: string
  description?: string | null
  visibility?: BuildVisibility
  organizationId?: string | null
  organizationSince?: Date | null
  hideAuthor?: boolean
  buildData?: InputJsonValue
  hasShards?: boolean
  formaCount?: number
  formaCalcVersion?: number
  catalogVersion?: string | null
  itemImageName?: string | null
  guide?: GuideInput
}

// ---------------------------------------------------------------------------
// Snapshots (org builds): what an org admin can revert to
// ---------------------------------------------------------------------------

/** The columns a snapshot keeps. Organization and hideAuthor are left out on
 *  purpose: a revert restores the build's content, not who it belongs to. */
export const SNAPSHOT_SELECT = {
  name: true,
  description: true,
  visibility: true,
  buildData: true,
  hasShards: true,
  formaCount: true,
  formaCalcVersion: true,
  catalogVersion: true,
  itemImageName: true,
  buildGuide: { select: { summary: true, description: true } },
} as const

type SnapshotRow = Prisma.BuildGetPayload<{ select: typeof SNAPSHOT_SELECT }>

/** The build as it was before a save, stored on that save's revision
 *  (BuildRevision.snapshot). */
export type BuildSnapshot = Omit<SnapshotRow, "buildGuide" | "buildData"> & {
  buildData: InputJsonValue
  guide: GuideInput | null
}

export function snapshotOf(b: SnapshotRow): BuildSnapshot {
  return {
    name: b.name,
    description: b.description,
    visibility: b.visibility,
    buildData: b.buildData as InputJsonValue,
    hasShards: b.hasShards,
    formaCount: b.formaCount,
    formaCalcVersion: b.formaCalcVersion,
    catalogVersion: b.catalogVersion,
    itemImageName: b.itemImageName,
    guide: b.buildGuide && {
      summary: b.buildGuide.summary,
      description: b.buildGuide.description,
    },
  }
}

/** The PATCH that puts a snapshot back. A build that had no guide gets an
 *  empty one, which reads as none (hasGuide false). Field by field, not a
 *  spread: a stored snapshot can hold a column that has since been dropped. */
export function patchFromSnapshot(
  s: BuildSnapshot,
): BuildSnapshot & { guide: GuideInput } {
  return {
    name: s.name,
    description: s.description,
    visibility: s.visibility,
    buildData: s.buildData,
    hasShards: s.hasShards,
    formaCount: s.formaCount,
    formaCalcVersion: s.formaCalcVersion,
    catalogVersion: s.catalogVersion,
    itemImageName: s.itemImageName,
    guide: s.guide ?? { summary: null, description: null },
  }
}

/**
 * Whether this save stores a snapshot of the build before it. Only org
 * builds keep them: there, members other than the author can edit, and an
 * org admin may need to undo one (`POST /builds/:slug/revisions/:id/revert`).
 * Only the first save of an editing session stores one (a different editor
 * than the last save, or a gap of {@link REVISION_FOLD_MS}): a snapshot is
 * 5-80 KB, and the many saves of one session would otherwise push the good
 * version out of {@link MAX_STORED_SNAPSHOTS} in minutes.
 */
export async function needsSnapshot(
  build: { id: string; organizationId: string | null },
  editorId: string,
): Promise<boolean> {
  if (build.organizationId == null) return false
  const last = await prisma.buildRevision.findFirst({
    where: { buildId: build.id },
    orderBy: { createdAt: "desc" },
    select: { editorId: true, createdAt: true, changes: true },
  })
  return (
    last == null ||
    last.editorId !== editorId ||
    isRestore(last) ||
    Date.now() - last.createdAt.getTime() >= REVISION_FOLD_MS
  )
}

/** The build's own columns for a patch; the guide text has its own row. */
export function toBuildUpdate({ guide, ...columns }: BuildPatch) {
  if (!guide) return columns
  return {
    ...columns,
    hasGuide: guide.summary != null || guide.description != null,
  }
}

/** Whether a sent guide differs in content from the stored one; a build
 *  without a guide row counts as an empty guide. */
export function guideChanged(stored: GuideInput | null, sent: GuideInput) {
  return (
    sent.summary !== (stored?.summary ?? null) ||
    sent.description !== (stored?.description ?? null)
  )
}

/**
 * What a PATCH changed, as a stored change list. The loadout diff comes from
 * the shared differ; the fields that live in columns rather than in buildData
 * (name, visibility, organization, the guide row) have no representation
 * there, so they are appended here — otherwise a rename would log as "No
 * loadout changes", which is worse than saying nothing.
 */
export function describeEdit(
  existing: {
    buildData: unknown
    name: string
    visibility: BuildVisibility
    organizationId: string | null
    buildGuide: GuideInput | null
  },
  patch: BuildPatch,
): BuildChange[] {
  const out: BuildChange[] =
    patch.buildData !== undefined
      ? diffBuildData(existing.buildData, patch.buildData)
      : []

  if (patch.name !== undefined && patch.name !== existing.name) {
    out.push({
      op: "modify",
      label: "Renamed",
      detail: `${existing.name} → ${patch.name}`,
    })
  }
  if (
    patch.visibility !== undefined &&
    patch.visibility !== existing.visibility
  ) {
    out.push({
      op: "modify",
      label: "Visibility",
      detail: `${existing.visibility} → ${patch.visibility}`,
    })
  }
  // Content, not presence: a revert always carries a guide.
  if (patch.guide && guideChanged(existing.buildGuide, patch.guide)) {
    out.push({ op: "info", label: "Guide updated" })
  }
  // Values, not presence — same trap. The editor puts `organizationId` in
  // every save body (it defaults to the build's current org), so a presence
  // check stamps "Organization changed" on every edit.
  if (
    patch.organizationId !== undefined &&
    patch.organizationId !== existing.organizationId
  ) {
    out.push({ op: "info", label: "Organization changed" })
  }

  // Drop the placeholder once something real landed alongside it — a rename
  // that touched no slots shouldn't read "No loadout changes · Renamed".
  const real = out.filter((ch) => ch.label !== NO_CHANGES_LABEL)
  if (real.length > 0) return real
  return out.length > 0 ? out : [{ op: "info", label: UPDATED_LABEL }]
}

/**
 * Trim a build's log to the newest {@link MAX_STORED_REVISIONS}. Sampled
 * rather than run on every save: saves are already rate-limited, so an
 * occasional trim keeps the table bounded and costs nothing on the other 98%
 * of writes.
 */
const MAX_STORED_REVISIONS = 200
/** Snapshots kept per build; older ones are dropped from their revisions
 *  (the entry itself stays). One per editing session, see needsSnapshot. */
const MAX_STORED_SNAPSHOTS = 30
export function pruneRevisions(buildId: string) {
  sometimesInBackground(0.02, "revision prune", async () => {
    await prisma.$executeRaw`
      DELETE FROM build_revisions
      WHERE "buildId" = ${buildId}
        AND id NOT IN (
          SELECT id FROM build_revisions
          WHERE "buildId" = ${buildId}
          ORDER BY "createdAt" DESC
          LIMIT ${MAX_STORED_REVISIONS}
        )
    `
    await prisma.$executeRaw`
      UPDATE build_revisions SET snapshot = NULL
      WHERE "buildId" = ${buildId} AND snapshot IS NOT NULL
        AND id NOT IN (
          SELECT id FROM build_revisions
          WHERE "buildId" = ${buildId} AND snapshot IS NOT NULL
          ORDER BY "createdAt" DESC
          LIMIT ${MAX_STORED_SNAPSHOTS}
        )
    `
  })
}

// Consecutive saves by one editor inside this window collapse into a single
// entry. A normal editing session fires several saves a minute apart; without
// folding the log fills with near-empty rows within a week and stops being
// worth opening.
const REVISION_FOLD_MS = 30 * 60 * 1000
// Raw rows read before folding. Folding shrinks the list, so the response
// usually holds far fewer entries than this.
const REVISION_READ_LIMIT = 120

export type RevisionRow = {
  id: string
  createdAt: Date
  kind: BuildRevisionKind
  note: string | null
  changes: unknown
  editor: BuildRevisionResponse["editor"]
}

/** The newest slice of a build's log, already folded, plus whether older
 *  entries exist beyond it. */
export async function readRevisions(
  buildId: string,
): Promise<BuildRevisionsResponse> {
  // Which rows carry a snapshot, without reading the snapshots themselves.
  const withSnapshot = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM build_revisions
    WHERE "buildId" = ${buildId} AND snapshot IS NOT NULL
  `
  const rows = await prisma.buildRevision.findMany({
    where: { buildId },
    orderBy: { createdAt: "desc" },
    take: REVISION_READ_LIMIT + 1,
    relationLoadStrategy: "join",
    select: {
      id: true,
      createdAt: true,
      kind: true,
      note: true,
      changes: true,
      editor: { select: BUILD_USER_SELECT },
    },
  })
  return {
    revisions: foldRevisions(
      rows.slice(0, REVISION_READ_LIMIT),
      new Set(withSnapshot.map((r) => r.id)),
    ),
    truncated: rows.length > REVISION_READ_LIMIT,
  }
}

function toChanges(raw: unknown): BuildChange[] {
  return Array.isArray(raw) ? (raw as BuildChange[]) : []
}

/** Marks a restore's row in the log: its first change carries this label. */
export const RESTORED_LABEL = "Restored an earlier version"
const isRestore = (row: { changes: unknown }) =>
  toChanges(row.changes)[0]?.label === RESTORED_LABEL

/**
 * Fold a newest-first row list into display entries, collapsing runs of
 * same-editor saves inside {@link REVISION_FOLD_MS}. A CREATED row never folds
 * into anything — "who made this" is a different fact from "who edited it".
 * Nor does a restore: folded into the edit before it, it would offer no way
 * back to what it replaced.
 *
 * An EDITED entry offers a revert to the newest snapshot at or before its
 * oldest save: the build as it was before the entry. Snapshots are taken per
 * editing session, so when the entry's oldest save didn't take one, that's
 * an earlier save by the same editor (`revert.at` says when).
 */
export function foldRevisions(
  rows: RevisionRow[],
  snapshotIds: ReadonlySet<string> = new Set(),
): BuildRevisionResponse[] {
  const out: BuildRevisionResponse[] = []
  let group: RevisionRow[] = []
  let next = 0 // index in `rows` of the row after the current group

  const revertFor = (newest: RevisionRow) => {
    if (newest.kind !== "EDITED") return undefined
    const snap = rows
      .slice(next - 1)
      .find((r) => r.kind === "EDITED" && snapshotIds.has(r.id))
    return snap && { id: snap.id, at: snap.createdAt.toISOString() }
  }

  const flush = () => {
    if (group.length === 0) return
    const newest = group[0]
    const revert = revertFor(newest)
    out.push({
      id: newest.id,
      at: newest.createdAt.toISOString(),
      kind: newest.kind,
      editor: newest.editor,
      notes: [...new Set(group.map((r) => r.note).filter((n) => n !== null))],
      // mergeChanges wants oldest-first so later edits win; the group is
      // newest-first because the query is.
      changes: mergeChanges(
        [...group].reverse().map((r) => toChanges(r.changes)),
      ),
      saves: group.length,
      ...(revert && { revert }),
    })
    group = []
  }

  for (const row of rows) {
    const head = group[0]
    const foldable =
      head != null &&
      row.kind === "EDITED" &&
      head.kind === "EDITED" &&
      !isRestore(head) &&
      !isRestore(row) &&
      (head.editor?.id ?? null) === (row.editor?.id ?? null) &&
      head.createdAt.getTime() - row.createdAt.getTime() < REVISION_FOLD_MS
    if (!foldable) flush()
    group.push(row)
    next++
  }
  flush()

  return out
}
