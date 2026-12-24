import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import type { SavedVariant } from "@arsenyx/shared/warframe/build-data"

import { MarkdownBody } from "@/components/build-loadout/markdown-body"
import { GUIDE_PROSE_CLASS, resolveGuide } from "@/lib/guide"
import type { GuideRefResolver } from "@/lib/guide-refs"

/**
 * Renders the build guide below the loadout: the active variant's own guide
 * once guides are per-variant, else the build-wide one (see resolveGuide).
 * We don't mix-and-match fields: a per-variant summary like "Use this for
 * Steel Path" shouldn't get paired with the build-wide long description that
 * describes the default variant's playstyle.
 *
 * Returns null when the view has no guide content.
 */
export function GuideDisplay({
  build,
  variants,
  activeVariant,
  resolveGuideRef,
}: {
  build: Pick<BuildDetailResponse, "guide" | "buildData">
  variants: SavedVariant[]
  activeVariant: SavedVariant | undefined
  /** Resolves `[Name](mod:…)` references against the build's stored
   *  snapshots — see lib/guide-refs.ts. */
  resolveGuideRef?: GuideRefResolver
}) {
  const { summary: effectiveSummary, description: effectiveDescription } =
    resolveGuide(build, variants, activeVariant)
  if (!effectiveSummary && !effectiveDescription) return null
  return (
    <div className="bg-card rounded-lg border p-4">
      {effectiveSummary ? (
        <p className="mb-3 font-medium">{effectiveSummary}</p>
      ) : null}
      {effectiveDescription ? (
        <MarkdownBody
          source={effectiveDescription}
          className={GUIDE_PROSE_CLASS}
          resolveGuideRef={resolveGuideRef}
        />
      ) : null}
    </div>
  )
}
