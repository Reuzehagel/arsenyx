import type { KitgunComponents } from "./kitgun-data"
import type { Polarity } from "./polarities"
import type {
  BrowseCategory,
  DeploymentContext,
  HelminthAbility,
  LichBonusElement,
  PlacedShard,
  RivenStats,
} from "./types"
import type { ZawComponents } from "./zaw-data"

export const MAX_VARIANTS = 5

/** Settings each variant holds beside its slots, in saved builds and links
 *  alike. */
export interface VariantExtras {
  /** Absent = the item's default (on for innate Incarnons). */
  incarnonEnabled?: boolean
  /** Picked perk name per tier. Index 0 (tier 1) is always null: tier 1 has no
   *  choice. */
  incarnonPerks?: (string | null)[]
  /** Only meaningful for arch-guns with a separate atmospheric profile. */
  deploymentContext?: DeploymentContext
  operatorAmp?: string
  focusSchool?: string
}

/** A mod as a link carries it: the rest comes from the catalog on load. Rivens
 *  aren't in the catalog, so they bring their drain, polarity and stats. */
export interface LinkMod {
  uniqueName: string
  rank: number
  baseDrain?: number
  polarity?: Polarity
  rivenStats?: RivenStats
}

export interface LinkArcane {
  uniqueName: string
  rank: number
}

export interface ModSlot {
  formaPolarity?: Polarity
  mod?: LinkMod
}

/** A subsumed ability and the ability slot it replaces. */
export interface LinkHelminth {
  slotIndex: number
  // Links may omit the description; the catalog entry always has one.
  ability: Omit<HelminthAbility, "description" | "stats"> & {
    description?: string
  }
}

/**
 * Per-variant slice of a share link; everything else (item, reactor, lich
 * element, name) is shared across all variants of one build. Forma lives
 * on each variant's slots. Whether variants share forma and shards isn't
 * encoded: `resolveVariantMode` infers it on load.
 */
export interface BuildVariant extends VariantExtras {
  id: string
  label: string
  /** 1 slot (2 for Jade). */
  auraSlots: ModSlot[]
  exilusSlot?: ModSlot
  stanceSlot?: ModSlot
  normalSlots: ModSlot[]
  arcaneSlots: (LinkArcane | null)[]
  shardSlots: (PlacedShard | null)[]
  helminthAbility?: LinkHelminth
  guideSummary?: string
  guideDescription?: string
  /** Twin-frames (e.g. Sirius & Orion): which switchable form this variant
   *  builds. Indexes into the catalog item's `forms` array (0 = primary).
   *  Absent / 0 for every normal frame. */
  formIndex?: number
}

/** A share link's content (build-codec.ts encodes it): shared metadata plus
 *  the variants. Saved builds use `SavedBuildData` instead; the web adapter
 *  (apps/web/src/lib/codec/build-codec-adapter.ts) converts between the two. */
export interface BuildDoc {
  itemUniqueName: string
  itemCategory: BrowseCategory
  hasReactor: boolean
  zawComponents?: ZawComponents
  kitgunComponents?: KitgunComponents
  lichBonusElement?: LichBonusElement
  buildName?: string

  variants: BuildVariant[]

  /** Variant the share link was generated on (v2 `ai`). Absent / 0 = first
   *  variant. */
  activeIndex?: number
}

/** Generous upper bound applied when parsing a `?v=` index from the URL,
 *  before the doc is loaded. The viewer/editor then clamps to the actual
 *  variant count via `clampVariantIndex`. */
export const MAX_VARIANT_PARSE_INDEX = 50

export function clampVariantIndex(
  doc: { variants: readonly unknown[] },
  index: number,
): number {
  if (!Number.isFinite(index)) return 0
  const n = Math.floor(index)
  if (n < 0) return 0
  const max = doc.variants.length - 1
  return n > max ? max : n
}
