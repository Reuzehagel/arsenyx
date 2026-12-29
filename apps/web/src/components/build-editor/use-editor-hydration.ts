import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import { decodeBuildDoc } from "@arsenyx/shared/warframe/build-codec"
import type { SavedBuildData } from "@arsenyx/shared/warframe/build-data"
import type {
  Arcane,
  BrowseCategory,
  Mod,
} from "@arsenyx/shared/warframe/types"
import { useSuspenseQuery } from "@tanstack/react-query"
import { useState } from "react"

import {
  loadBuildData,
  savedDataFromBuildDoc,
} from "@/lib/codec/build-codec-adapter"
import {
  editorStoreKey,
  loadEditorDraft,
  loadImportDraft,
  type EditorDraftPayload,
  type ImportDraft,
} from "@/lib/drafts"
import { arcanesQuery } from "@/lib/queries/arcanes-query"
import { editedBuildQuery } from "@/lib/queries/build-query"
import { helminthQuery } from "@/lib/queries/helminth-query"
import { incarnonAdapterImagesQuery } from "@/lib/queries/incarnon-query"
import { itemQuery } from "@/lib/queries/item-query"
import { modConflictsQuery } from "@/lib/queries/mod-conflicts-query"
import { modsQuery } from "@/lib/queries/mods-query"

type Share = { data: SavedBuildData; buildName: string | undefined }

/** What a fresh editor starts from: the first source present, in this order,
 *  supplies the build data, name and guide alike. An import into a saved build
 *  carries only what it replaces; the build keeps the rest. */
export function resolveInitial(
  sources: {
    importDraft: ImportDraft | null
    localDraft: EditorDraftPayload | null
    savedBuild: Pick<BuildDetailResponse, "buildData" | "name" | "guide"> | null
    share: Share | null
  },
  itemName: string,
  /** Persisted data has its images stripped; this re-resolves them. */
  normalize: (raw: unknown) => SavedBuildData,
): EditorDraftPayload {
  const { importDraft, localDraft, savedBuild, share } = sources
  if (importDraft)
    return {
      buildData: importDraft.data,
      buildName: importDraft.buildName ?? savedBuild?.name ?? itemName,
      guideSummary: savedBuild?.guide?.summary ?? "",
      guideDescription:
        importDraft.guideDescription ?? savedBuild?.guide?.description ?? "",
    }
  if (localDraft)
    return { ...localDraft, buildData: normalize(localDraft.buildData) }
  if (savedBuild)
    return {
      buildData: normalize(savedBuild.buildData),
      buildName: savedBuild.name,
      guideSummary: savedBuild.guide?.summary ?? "",
      guideDescription: savedBuild.guide?.description ?? "",
    }
  return {
    buildData: share?.data ?? ({} as SavedBuildData),
    buildName: share?.buildName ?? itemName,
    guideSummary: "",
    guideDescription: "",
  }
}

/** A share link's editor data and the build name it carries, or null when it
 *  doesn't decode. decodeBuildDoc handles both v1 (wrapped as single-variant
 *  doc) and v2; savedDataFromBuildDoc owns the BuildDoc→editor projection (and
 *  the per-variant/shared split) so it can't drift from the encode side. */
export function hydrateShare(
  encoded: string,
  mods: Mod[],
  arcanes: Arcane[],
): Share | null {
  const doc = decodeBuildDoc(encoded)
  return doc
    ? {
        data: savedDataFromBuildDoc(doc, mods, arcanes),
        buildName: doc.buildName,
      }
    : null
}

/**
 * Loads the catalog + the build being edited, and decides what the editor
 * starts from: an import draft, an autosaved local draft, the saved build, a
 * share link, or blank. Everything here is read once per editor session.
 */
export function useEditorHydration({
  slug,
  category,
  buildSlug,
  draftId,
  shareEncoded,
}: {
  slug: string
  category: BrowseCategory
  buildSlug?: string
  draftId?: string
  shareEncoded?: string
}) {
  const { data: item } = useSuspenseQuery(itemQuery(category, slug))
  // Suspends like the catalog reads; a new build resolves to null at once.
  const { data: existingBuild } = useSuspenseQuery(editedBuildQuery(buildSlug))
  const { data: allMods } = useSuspenseQuery(modsQuery)
  const { data: allArcanes } = useSuspenseQuery(arcanesQuery)
  const { data: helminthAbilities } = useSuspenseQuery(helminthQuery)
  const { data: incarnonAdapterImages } = useSuspenseQuery(
    incarnonAdapterImagesQuery,
  )
  const { data: conflictMap } = useSuspenseQuery(modConflictsQuery)
  const [draft] = useState(() => loadImportDraft(draftId))
  const [shareHydrated] = useState(() =>
    shareEncoded ? hydrateShare(shareEncoded, allMods, allArcanes) : null,
  )
  const [shareBroken] = useState(() => !!shareEncoded && !shareHydrated)
  const storeKey = editorStoreKey(buildSlug, category, slug)

  // A share link or import that resolved drives hydration and is then adopted
  // as this item's draft (see useDraftAutosave), replacing any autosaved one —
  // kept in `adoption.replaced` so the user can restore it.
  const adopting = !!(draft || shareHydrated)
  const [localDraft] = useState<EditorDraftPayload | null>(() =>
    adopting ? null : loadEditorDraft(storeKey),
  )
  const [adoption] = useState(() =>
    adopting
      ? {
          replaced: loadEditorDraft(storeKey),
          importId: draft ? draftId : undefined,
        }
      : null,
  )

  // Read once: a background refetch of the saved build must not change what a
  // variant switch seeds from mid-session.
  const [initial] = useState(() =>
    resolveInitial(
      {
        importDraft: draft,
        localDraft,
        savedBuild: existingBuild,
        share: shareHydrated,
      },
      item.name,
      (data) =>
        loadBuildData(data, {
          mods: allMods,
          arcanes: allArcanes,
          helminth: helminthAbilities,
        }),
    ),
  )

  return {
    item,
    existingBuild: existingBuild ?? undefined,
    allMods,
    allArcanes,
    incarnonAdapterImages,
    conflictMap,
    storeKey,
    restoredDraft: localDraft !== null,
    adoption,
    shareBroken,
    initial,
  }
}
