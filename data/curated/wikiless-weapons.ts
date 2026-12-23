import type { BrowseCategory } from "@arsenyx/shared/warframe/types"

/** Routing for a weapon the wiki doesn't document yet, by DE productCategory:
 *  its browse category (categorize.ts), and the generic per-slot mod pool that
 *  keeps it MODDABLE until the wiki catches up (merge-weapons.ts; applied only
 *  to weapons with a riven disposition). `SentinelWeapons` has no pool: which
 *  generic pool sentinel weapons accept is a game-mechanic fact we won't guess
 *  — add it (verified) the day a wikiless sentinel weapon ships. */
export const WIKILESS_PRODUCT_CATEGORIES: Readonly<
  Record<string, { category: BrowseCategory; pool?: string }>
> = {
  LongGuns: { category: "primary", pool: "Rifle" },
  Pistols: { category: "secondary", pool: "Pistol" },
  Melee: { category: "melee", pool: "Melee" },
  SentinelWeapons: { category: "companion-weapons" },
  SpaceGuns: { category: "archwing", pool: "Archgun" },
  SpaceMelee: { category: "archwing", pool: "Archmelee" },
}
