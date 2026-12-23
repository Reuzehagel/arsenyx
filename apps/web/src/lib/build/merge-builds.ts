import { extractBuildSlug } from "@arsenyx/shared/seo/site"
import type {
  SavedBuildData,
  SavedVariant,
} from "@arsenyx/shared/warframe/build-data"
import { MAX_VARIANTS } from "@arsenyx/shared/warframe/build-doc"

import {
  getVariants,
  isSyntheticVariant,
} from "@/lib/codec/build-codec-adapter"

import type { BuildWideExtras } from "./extras"
import { MAX_VARIANT_LABEL } from "./variants"

/** The build slugs linked in pasted text, in order, without repeats. */
export function buildSlugsIn(text: string): string[] {
  const slugs = [...text.matchAll(/\/builds\/[\w-]+/g)]
    .map((m) => extractBuildSlug(m[0]))
    .filter((s) => s !== null)
  return [...new Set(slugs)]
}

/** A build's variants as another build would take them in. An unnamed single
 *  loadout is named after its build. Guides stay with the source build. */
export function importableVariants(
  data: SavedBuildData,
  buildName: string,
): SavedVariant[] {
  return getVariants(data).map((v) => ({
    ...v,
    label: isSyntheticVariant(v)
      ? buildName.trim().slice(0, MAX_VARIANT_LABEL).trim()
      : v.label,
    guideSummary: undefined,
    guideDescription: undefined,
  }))
}

/** Whether nothing has been placed in any variant yet. */
export function isBlankBuild(variants: SavedVariant[]): boolean {
  return variants.every(
    (v) =>
      !Object.values(v.slots).some(Boolean) &&
      !v.arcanes.some(Boolean) &&
      !v.shards?.some(Boolean),
  )
}

/** How many more variants each form of a build can take. */
export function variantRoom(variants: SavedVariant[]) {
  return (formIndex: number): number =>
    MAX_VARIANTS -
    variants.filter((v) => (v.formIndex ?? 0) === formIndex).length
}

/** The settings one build holds for all its variants, where `other` differs
 *  from `base`. Its variants will use the base's. */
export function buildWideDifferences(
  base: BuildWideExtras,
  other: BuildWideExtras,
): string[] {
  const out: string[] = []
  if (base.lichBonusElement !== other.lichBonusElement) {
    const name = (e: BuildWideExtras) => e.lichBonusElement ?? "none"
    out.push(`bonus element (${name(other)}, will be ${name(base)})`)
  }
  if (base.hasReactor !== other.hasReactor)
    out.push(base.hasReactor ? "no Reactor or Catalyst" : "Reactor or Catalyst")
  const parts = (e: BuildWideExtras) =>
    Object.values(e.zawComponents ?? e.kitgunComponents ?? {}).join(" / ")
  if (parts(base) !== parts(other))
    out.push(`parts (${parts(other)}, will be ${parts(base)})`)
  return out
}

/** `incoming` labels made distinct from `taken` and from each other. */
export function withDistinctLabels(
  taken: string[],
  incoming: SavedVariant[],
): SavedVariant[] {
  const used = new Set(taken)
  return incoming.map((v) => {
    let label = v.label
    for (let n = 2; used.has(label); n++) {
      const suffix = ` ${n}`
      label = v.label.slice(0, MAX_VARIANT_LABEL - suffix.length) + suffix
    }
    used.add(label)
    return { ...v, label }
  })
}
