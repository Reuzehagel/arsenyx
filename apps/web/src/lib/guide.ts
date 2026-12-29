import type { BuildDetailResponse } from "@arsenyx/shared/api/build-dto"
import {
  asRecord,
  type SavedVariant,
} from "@arsenyx/shared/warframe/build-data"

/** How a guide's markdown looks, on the page and in the editor's preview. */
export const GUIDE_PROSE_CLASS = "prose prose-sm dark:prose-invert max-w-none"

export const hasOwnGuide = (v: SavedVariant): boolean =>
  Boolean(v.guideSummary?.trim() || v.guideDescription?.trim())

/** Saved with a build whose variants still hold guides of their own from before
 *  the author switched back to one for the whole build: that one is shown, and
 *  theirs are kept for switching on again. */
export const BUILD_WIDE_GUIDE = { guideScope: "build" } as const

/** Whether each variant shows its own guide rather than the build's. */
export const guidesArePerVariant = (
  buildData: unknown,
  variants: SavedVariant[],
): boolean =>
  variants.some(hasOwnGuide) &&
  asRecord<typeof BUILD_WIDE_GUIDE>(buildData)?.guideScope !==
    BUILD_WIDE_GUIDE.guideScope

/**
 * Resolves the guide content GuideDisplay would render for a given view. Once
 * any variant has a guide of its own, guides are per-variant: each variant
 * shows only its own, possibly nothing, as the editor shows it (the editor
 * hides the build-wide guide then), unless the author switched that off.
 * Otherwise every variant shows the build-wide guide. We don't mix fields.
 * Trimmed so whitespace-only guides read as empty. Lives outside
 * guide-display.tsx so the build page can reserve layout space for the guide
 * without loading its lazy chunk (react-markdown).
 */
export function resolveGuide(
  build: Pick<BuildDetailResponse, "guide" | "buildData">,
  variants: SavedVariant[],
  activeVariant: SavedVariant | undefined,
): { summary: string; description: string } {
  if (guidesArePerVariant(build.buildData, variants)) {
    return {
      summary: activeVariant?.guideSummary?.trim() ?? "",
      description: activeVariant?.guideDescription?.trim() ?? "",
    }
  }
  return {
    summary: build.guide?.summary?.trim() ?? "",
    description: build.guide?.description?.trim() ?? "",
  }
}

/** Whether {@link resolveGuide} yields any content for this view. */
export function hasGuideContent(
  build: Pick<BuildDetailResponse, "guide" | "buildData">,
  variants: SavedVariant[],
  activeVariant: SavedVariant | undefined,
): boolean {
  const { summary, description } = resolveGuide(build, variants, activeVariant)
  return Boolean(summary || description)
}
