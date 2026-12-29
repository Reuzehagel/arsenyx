import type { Polarity } from "./polarities"

export type BrowseCategory =
  | "warframes"
  | "operators"
  | "primary"
  | "secondary"
  | "melee"
  | "necramechs"
  | "companions"
  | "companion-weapons"
  | "exalted-weapons"
  | "archwing"
  | "railjack"

export interface BaseItem {
  uniqueName: string
  name: string
  description?: string
  imageName?: string
  category?: string
  tradable: boolean
  masteryReq?: number
  isPrime?: boolean
  vaulted?: boolean
  releaseDate?: string
}

export interface Warframe extends BaseItem {
  health: number
  shield: number
  armor: number
  power: number
  sprintSpeed?: number
  abilities?: Ability[]
  aura?: string | string[]
  polarities?: string[]
  passiveDescription?: string
  exalted?: string[]
  /** Twin-frames (e.g. Sirius & Orion) ship as two switchable forms with
   *  distinct abilities. When present, `forms[0]` is the primary form and
   *  the top-level `abilities`/`passiveDescription`/`exalted` mirror it, so
   *  consumers unaware of forms keep rendering the primary form. */
  forms?: FrameForm[]
}

export interface Ability {
  uniqueName: string
  name: string
  description: string
  imageName?: string
  /** Max-rank stats from the wiki's Module:Ability/data/stats; absent when
   *  the wiki has no entry for this ability. */
  stats?: AbilityStat[]
}

/** Which build total an ability stat scales with. Absent = fixed value. */
export type AbilityStatScale =
  | "strength"
  | "duration"
  | "range"
  | "efficiency"
  | "drain"

/** One ability stat row. `label` holds `|val1|`/`|val2|` placeholders filled
 *  from `values`; a row without `values` is a sub-heading (e.g. one part of
 *  a multi-mode ability). */
export interface AbilityStat {
  label: string
  scale?: AbilityStatScale
  values?: number[]
  /** Replaces `values` when the ability is subsumed onto another frame. */
  helminthValues?: number[]
  /** Clamp on the scaled value (e.g. damage reduction capped at 90%). */
  max?: number
  /** Replaces `max` when the ability is subsumed (Eclipse: 95% → 75%). */
  helminthMax?: number
  min?: number
  /** Decimal places the wiki rounds the scaled value to. */
  round?: number
}

/** One entry of `helminth-abilities.json`, also stored per slot index in a
 *  build's `helminth` map. */
export interface HelminthAbility {
  uniqueName: string
  name: string
  imageName?: string
  description: string
  /** "Helminth" for Helminth-native abilities, or the source warframe name. */
  source: string
  stats?: AbilityStat[]
}

/** One switchable form of a twin-frame. Mods/auras/arcanes are tracked on the
 *  build (per-variant). Forms have separate upgrade menus in game, so the
 *  ability-set, passive, exalted, AND polarities differ per form (Sirius aura
 *  = Vazarin, Orion aura = Naramon). */
export interface FrameForm {
  name: string
  abilities: Ability[]
  passiveDescription?: string
  exalted?: string[]
  polarities?: string[]
  auraPolarity?: string | string[] | null
  exilusPolarity?: string | null
}

export interface Weapon extends BaseItem {
  slot?: number
  totalDamage?: number
  fireRate?: number
  criticalChance?: number
  criticalMultiplier?: number
  procChance?: number
  accuracy?: number
  damage?: DamageTypes
  disposition?: number
  noise?: "Alarming" | "Silent"
  trigger?: string
  modPools?: string[]
  attacks?: Attack[]
  polarities?: string[]
  // Atmospheric (Archgun Deployer) damage profile, set only when it differs
  // from the default Archwing-mission profile.
  atmosphericDamage?: DamageTypes
  atmosphericTotalDamage?: number
  atmosphericAttacks?: Attack[]
}

export interface DamageTypes {
  impact?: number
  puncture?: number
  slash?: number
  heat?: number
  cold?: number
  electricity?: number
  toxin?: number
  blast?: number
  radiation?: number
  gas?: number
  magnetic?: number
  viral?: number
  corrosive?: number
  void?: number
  tau?: number
  finisher?: number
}

export interface Attack {
  name: string
  speed?: number
  crit_chance?: number
  crit_mult?: number
  status_chance?: number
  /** Projectiles per shot; `damage` is per projectile. */
  multishot?: number
  damage?: DamageTypes | string
  /** The wiki's ShotType. "AoE" is area damage, melee slams included. Absent on
   *  plain melee hits, and on a few area attacks the wiki left untagged. */
  shot_type?: string
}

export interface Gun extends Weapon {
  magazineSize?: number
  reloadTime?: number
  ammo?: number
  multishot?: number
  flight?: number | string
  projectile?: "Hitscan" | "Projectile" | "Thrown" | "Discharge"
}

export interface Melee extends Weapon {
  stancePolarity?: string
  blockingAngle?: number
  comboDuration?: number
  range?: number
  slamAttack?: number
}

// ---------------------------------------------------------------------------
// Modular weapon (Kitgun / Zaw) stat reconstruction data.
//
// DE ships modular component parts (kitgun chambers/grips/loaders, zaw
// strikes/grips/links) as zero-stat shells, so the real per-combination stats
// can't be read off the catalog. The wiki's `Module:Modular/data` is the only
// verifiable source; the build parses it into the shape below and emits it as
// `/data/modular.json` (see scripts/build/merge-modular.ts). The web stat
// panel reconstructs a chamber's stats from the selected grip + loader.
// ---------------------------------------------------------------------------

/** One reconstructed attack mode for a chamber+grip (damage keys lowercased,
 *  nonzero only). Keyed by `name` to the chamber's catalog attack modes. */
export interface ModularKitgunAttack {
  name: string
  damage: DamageTypes
}

/** A chamber's per-grip results: fire rate is grip-determined; damage is the
 *  flat per-grip total allocated across the chamber's attack modes. */
export interface ModularKitgunGrip {
  fireRate: number
  attacks: ModularKitgunAttack[]
}

export interface ModularKitgunChamber {
  /** Crit chance as a ratio (0.21 = 21%), before the loader's additive term. */
  critChance: number
  critMultiplier: number
  /** Status chance as a ratio, before the loader's additive term. */
  statusChance: number
  /** Magazine tier label ("High", "Med", …) → resolved size for this chamber. */
  magazine: Record<string, number>
  grips: Record<string, ModularKitgunGrip>
}

export interface ModularKitgunLoader {
  /** Additive crit-chance ratio applied on top of the chamber's base. */
  critChance: number
  critMultiplier: number
  statusChance: number
  reload: number
  /** Magazine tier label keyed into the chamber's `magazine` table. */
  magazine: string
}

export interface ModularKitguns {
  /** Chamber family ("Sporelacer") → stats, split by the grip's weapon class. */
  primary: Record<string, ModularKitgunChamber>
  secondary: Record<string, ModularKitgunChamber>
  /** Loaders are shared across both classes (identical modifiers). */
  loaders: Record<string, ModularKitgunLoader>
}

/** A Zaw's stats are strike + grip + link: a grip's `speed` is the weapon's
 *  base attack speed, a strike's and a link's are added to it. Crit and status
 *  are ratios (0.18 = 18%). */
export interface ModularZawStrike {
  critChance: number
  critMultiplier: number
  statusChance: number
  speed: number
  damage: DamageTypes
  oneHanded: string
  twoHanded: string
  /** Scales the summed damage when the grip is two-handed. */
  twoHandedMultiplier: number
}

export interface ModularZawGrip {
  damage: number
  speed: number
  twoHanded: boolean
}

export interface ModularZawLink {
  critChance: number
  statusChance: number
  damage: number
  speed: number
}

export interface ModularZaws {
  strikes: Record<string, ModularZawStrike>
  grips: Record<string, ModularZawGrip>
  links: Record<string, ModularZawLink>
}

export interface ModularData {
  kitgun: ModularKitguns
  zaw: ModularZaws
}

// Simplified item for grid display
export interface BrowseItem {
  uniqueName: string
  name: string
  slug: string
  category: BrowseCategory
  imageName?: string
  masteryReq?: number
  isPrime?: boolean
  vaulted?: boolean
  /** Wiki Class label ("Sniper Rifle", "Polearm", "Warframe"). This is what
   *  appears as the class label in the UI, not a category enum. */
  displayClass?: string
  releaseDate?: string // Format: "YYYY-MM-DD"
}

export type { Polarity } from "./polarities"

export interface Mod {
  uniqueName: string
  name: string
  description?: string
  imageName?: string
  polarity: Polarity
  rarity:
    | "Common"
    | "Uncommon"
    | "Rare"
    | "Legendary"
    | "Peculiar"
    | "Riven"
    | "Amalgam"
    | "Galvanized"
  baseDrain: number
  fusionLimit: number
  compatName?: string // e.g., "Warframe", "Rifle", "Shotgun", "Pistol", "Melee"
  /** Augment routing: closed list of catalog item `uniqueName` values
   *  this mod fits. Set by `build-items-index.ts` from OpenWF's `compat`
   *  field after expanding BaseSuit anchors to their family of frames
   *  (Excalibur / ExcaliburPrime / ExcaliburUmbra share one entry).
   *  Absent on non-augment mods — runtime treats missing as "no
   *  restriction". See `getModsForItem`. */
  compatItems?: string[]
  /** OpenWF tag refinement (see `getModsForItem`). `compatTags`: the item
   *  must have at least one (e.g. `["SEMI_AUTO"]` — Semi-Rifle Cannonade only
   *  fits semi-auto weapons). `incompatTags`: the item must have none (e.g.
   *  `["GRNBOW"]` — Split Flights excludes Grineer bows like the Kuva Bramma).
   *  Refined against the weapon's own `compatTags`. */
  compatTags?: string[]
  incompatTags?: string[]
  type: string // e.g., "Warframe Mod", "Primary Mod", "Secondary Mod", "Melee Mod"
  tradable: boolean
  isAugment?: boolean
  isPrime?: boolean
  isExilus?: boolean
  isUtility?: boolean // Also indicates exilus-compatible mods in the source data
  /** True for PvP-only mods (description mentions Conclave). The mod-picker
   *  filters these by default — see the Game Mode toggle in
   *  `mod-search-grid.tsx`. */
  isConclave?: boolean
  levelStats?: Array<{ stats: string[] }>
  modSet?: string
  modSetStats?: string[]
  rivenStats?: RivenStats
  stats?: string[]
  drops?: Array<{
    chance: number
    location: string
    rarity: string
    type: string
  }>
}

export interface Arcane {
  uniqueName: string
  name: string
  description?: string
  imageName?: string
  /** Effect bucket from DE's sub-path: "Offensive" | "Defensive" | "Utility"
   *  | "Zariman" | "Amp" | "Operator". NOT an equip slot. */
  type: string
  /** Equip slot from the wiki's `Type` field: "Warframe" | "Primary" |
   *  "Secondary" | "Melee" | "Bow" | "Shotgun" | "Kitgun" | "Zaw" | "Amp" |
   *  "Operator" | "Tektolyst Artifacts". Drives slot eligibility. */
  slotType?: string
  tradable: boolean
  levelStats?: Array<{ stats: string[] }>
  drops?: Array<{
    chance: number
    location: string
    rarity: string
    type: string
  }>
}

export interface RivenStatEntry {
  stat: string
  value: number
}

export interface RivenStats {
  positives: RivenStatEntry[]
  negatives: RivenStatEntry[]
  /** Confirmed in the riven dialog, which shows the post-disposition roll
   *  ranges. Rivens without it may predate the disposition removal. */
  checkedAgainstRanges?: true
}

export type DeploymentContext = "archwing" | "atmospheric"

export const DEFAULT_DEPLOYMENT_CONTEXT: DeploymentContext = "atmospheric"

export const LICH_BONUS_ELEMENTS = [
  "Heat",
  "Cold",
  "Electricity",
  "Toxin",
  "Radiation",
  "Magnetic",
  "Impact",
] as const

export type LichBonusElement = (typeof LICH_BONUS_ELEMENTS)[number]

/** Name prefixes of the Kuva / Tenet / Coda variant weapons (the ones that
 *  carry a Lich bonus element). */
export const LICH_PREFIXES = ["Kuva ", "Tenet ", "Coda "] as const

export type ShardColor =
  | "crimson"
  | "amber"
  | "azure"
  | "topaz"
  | "violet"
  | "emerald"

/** Frame stats an Archon shard feeds into the stat engine (the web
 *  `StatType` ids). Shard stats without one are display-only. */
export type ShardBuildStat =
  | "health"
  | "shield"
  | "armor"
  | "energy"
  | "ability_strength"
  | "ability_duration"

export interface ShardStat {
  name: string // e.g., "Health", "Ability Strength"
  baseValue: number // Regular shard bonus
  tauforgedValue: number // Tauforged bonus (+50%)
  unit: string // "", "%", "s", etc.
  /** The engine stat this adds to: `unit ""` adds flat, `"%"` adds percent. */
  stat?: ShardBuildStat
}

export interface PlacedShard {
  color: ShardColor
  stat: string // Stat name key
  tauforged: boolean
}
