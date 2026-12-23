// Wire shapes and Overframe facts the api producer and the web consumer share.

import type { OverframeSlotType } from "./overframe-slots"
import type { Polarity } from "./polarities"

export const OVERFRAME_HOSTS: readonly string[] = [
  "overframe.gg",
  "www.overframe.gg",
]

/** Overframe's polarity code for "no polarity". A code without a mapped
 *  `polarity` that isn't this one is unknown to us. */
export const OVERFRAME_NO_POLARITY = 0

export interface OverframeImportWarning {
  type: "buildstring_missing" | "buildstring_decode_failed"
  message: string
}

/**
 * Raw slot entry as emitted by Overframe. The client interprets slot_id
 * (1-8 = normal, 9/10 = aura/exilus or exilus/arcane depending on category,
 * 11+ = arcane) once it knows the matched item's category — see
 * `decodeOverframeSlotId`.
 */
export interface OverframeRawSlot {
  slot_id: number
  /** Set on slots decoded from a buildstring, whose position gives a slot
   *  type but no category: the client re-encodes these against the matched
   *  item's category (`encodeOverframeSlotId`) instead of reading `slot_id`,
   *  which then is only the warframe encoding. */
  slotType?: OverframeSlotType
  slotIndex?: number
  overframeId: string | null
  overframeName?: string
  rank: number
  polarityCode: number
  /** Mapped polarity when the code is known, else undefined. */
  polarity?: Polarity
}

/**
 * Raw scrape response. The client matches item/mods/arcanes against our catalog data
 * and interprets the slot_id layout.
 */
export interface OverframeScrapeResponse {
  source: {
    url: string
    pageTitle?: string
    guideDescription?: string
    buildId?: string
    buildString?: string
  }
  itemName?: string
  formaCount: number | null
  slots: OverframeRawSlot[]
  helminthAbility?: { slotIndex: number; uniqueName: string }
  warnings: OverframeImportWarning[]
}

/** `GET /imports/overframe/:id/targets`: the caller's builds of the item that
 *  an import of Overframe build `:id` can update. */
export interface OverframeTargetsResponse {
  builds: OverframeTarget[]
}

export interface OverframeTarget {
  slug: string
  name: string
  /** The variant that Overframe build is linked to, on the linked build. */
  linkedVariantId: string | null
}
