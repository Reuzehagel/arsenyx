import { hasShardsInBuildData } from "../warframe/build-data"
import type { BuildDetailResponse, BuildUpdateRequest } from "./build-dto"
import { GUIDE_DESCRIPTION_MAX, GUIDE_SUMMARY_MAX } from "./limits"

/** What the editor sends when it saves an existing build. */
export type BuildEdit = Required<
  Omit<BuildUpdateRequest, "description" | "revisionNote">
>

/**
 * What `GET /builds/:slug` answers once the API accepted `edit`, so the editor
 * can show the saved build without asking for it. Mirrors `PATCH /builds/:slug`
 * (builds-save.test.ts compares the two).
 *
 * Not for an edit that moves the build to another organization: its name and
 * the viewer's rights in it are only known to the API. `partners` stays as it
 * was in `build`; they aren't part of a save.
 */
export function savedBuild(
  build: BuildDetailResponse,
  edit: BuildEdit,
): BuildDetailResponse {
  const now = new Date().toISOString()
  // The editor leaves undefined fields in, which JSON drops. Without them the
  // refetched data is deep-equal, so the page doesn't rebuild the loadout.
  const buildData: unknown = JSON.parse(JSON.stringify(edit.buildData))
  const summary = edit.guide.summary?.slice(0, GUIDE_SUMMARY_MAX) ?? null
  const description =
    edit.guide.description?.slice(0, GUIDE_DESCRIPTION_MAX) ?? null
  const guideChanged =
    summary !== (build.guide?.summary ?? null) ||
    description !== (build.guide?.description ?? null)
  return {
    ...build,
    name: edit.name,
    visibility: edit.visibility,
    hideAuthor: build.organization !== null && edit.hideAuthor,
    item: { ...build.item, imageName: edit.itemImageName },
    buildData,
    hasShards: hasShardsInBuildData(buildData),
    formaCount: edit.formaCount,
    updatedAt: now,
    ...(guideChanged && {
      hasGuide: summary !== null || description !== null,
      guide: { summary, description, updatedAt: now },
    }),
  }
}
