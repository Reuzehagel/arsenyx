/**
 * Converts between a build's two shapes:
 *
 *   - SavedBuildData / SavedVariant (@arsenyx/shared/warframe/build-data) — the
 *     DB JSON column and what the editor and viewer work with. Keyed by SlotId,
 *     whole mods and arcanes embedded, top-level fields mirroring the active
 *     variant.
 *   - BuildDoc / BuildVariant (@arsenyx/shared/warframe/build-doc) — a share
 *     link's content: ids and ranks only, sized for a URL.
 *
 *   share link ─decodeBuildDoc→ BuildDoc ─savedDataFromBuildDoc→ SavedBuildData
 *   editor ─buildDocFromVariants→ BuildDoc ─encodeBuildDoc→ share link
 *   DB JSON ─loadBuildData→ SavedBuildData ─stripPersistedImages→ DB JSON
 */
import {
  auraSlotId,
  normalSlotId,
  pickPerVariantData,
  type PlacedArcane,
  type PlacedMod,
  type SavedBuildData,
  type SavedVariant,
  type SlotId,
} from "@arsenyx/shared/warframe/build-data"
import type {
  BuildDoc,
  BuildVariant,
  LinkMod,
  ModSlot,
} from "@arsenyx/shared/warframe/build-doc"
import { currentModName } from "@arsenyx/shared/warframe/mods"
import {
  createSyntheticRiven,
  RIVEN_IMAGE_NAME,
} from "@arsenyx/shared/warframe/rivens"
import type {
  Arcane,
  BrowseCategory,
  HelminthAbility,
  Mod,
  Polarity,
  RivenStats,
} from "@arsenyx/shared/warframe/types"
import { migrateLegacyAuraKey } from "@arsenyx/shared/warframe/variants"

// ---------------------------------------------------------------------------
// Editor → share link
// ---------------------------------------------------------------------------

type ShareBase = {
  item: { uniqueName: string }
  category: BrowseCategory
  buildName?: string
  hasReactor: boolean
  normalSlotCount: number
  auraSlotCount: number
  showStance: boolean
} & Pick<
  SavedBuildData,
  "zawComponents" | "kitgunComponents" | "lichBonusElement"
>

function toLinkMod({ mod, rank }: PlacedMod): LinkMod {
  const { uniqueName, baseDrain, polarity, rivenStats } = mod
  return { uniqueName, rank, baseDrain, polarity, rivenStats }
}

/**
 * The editor's variants as share-link content. `base` carries the build-wide
 * fields and the item's slot layout; everything else comes from each variant
 * alone, so a link decodes to what `selectVariant` shows for the saved build.
 * Guides and Alternate mods aren't carried.
 */
export function buildDocFromVariants(
  base: ShareBase,
  variants: SavedVariant[],
): BuildDoc {
  return {
    itemUniqueName: base.item.uniqueName,
    itemCategory: base.category,
    hasReactor: base.hasReactor,
    zawComponents: base.zawComponents,
    kitgunComponents: base.kitgunComponents,
    lichBonusElement: base.lichBonusElement,
    buildName: base.buildName,
    variants: variants.map((v) => {
      const slot = (id: SlotId): ModSlot => {
        const placed = v.slots[id]
        return {
          formaPolarity: v.formaPolarities?.[id],
          mod: placed && toLinkMod(placed),
        }
      }
      const { helminth, ...own } = pickPerVariantData(v)
      const [subsumed] = Object.entries(helminth ?? {})
      return {
        id: v.id,
        label: v.label,
        auraSlots: Array.from({ length: base.auraSlotCount }, (_, i) =>
          slot(auraSlotId(i)),
        ),
        exilusSlot: slot("exilus"),
        stanceSlot: base.showStance ? slot("stance") : undefined,
        normalSlots: Array.from({ length: base.normalSlotCount }, (_, i) =>
          slot(normalSlotId(i)),
        ),
        arcaneSlots: v.arcanes.map(
          (a) => a && { uniqueName: a.arcane.uniqueName, rank: a.rank },
        ),
        shardSlots: v.shards ?? [],
        helminthAbility: subsumed && {
          slotIndex: Number(subsumed[0]),
          ability: subsumed[1],
        },
        ...own,
      }
    }),
  }
}

// ---------------------------------------------------------------------------
// Share link (or a legacy row, which has nearly the same shape) → saved data
// ---------------------------------------------------------------------------

/** Rows written before the editor rewrite: one loadout at the top level, in
 *  slot arrays. */
type LegacyBuildData = Partial<BuildVariant & Omit<BuildDoc, "variants">> & {
  /** Before Jade's two auras. */
  auraSlot?: ModSlot
}

/** A stored mod as links and legacy rows hold it; only the latter keep a
 *  riven's display fields. */
type StoredMod = LinkMod &
  Partial<Pick<Mod, "name" | "fusionLimit" | "compatName" | "type">>

function toPlacedMod(
  stored: StoredMod,
  modsByName: Map<string, Mod>,
): PlacedMod | null {
  const { rank, rivenStats } = stored
  if (rivenStats) return { mod: storedRiven(stored, rivenStats), rank }
  const mod = modsByName.get(currentModName(stored.uniqueName))
  return mod ? { mod, rank } : null
}

/** Rivens aren't in the catalog, so rebuild one from what was stored. */
function storedRiven(stored: StoredMod, rivenStats: RivenStats): Mod {
  const riven = createSyntheticRiven()
  return {
    ...riven,
    uniqueName: stored.uniqueName,
    name: stored.name || riven.name,
    polarity: stored.polarity ?? riven.polarity,
    baseDrain: stored.baseDrain ?? riven.baseDrain,
    fusionLimit: stored.fusionLimit || riven.fusionLimit,
    compatName: stored.compatName,
    type: stored.type ?? "",
    rivenStats,
  }
}

/** Resolves stored loadouts against the catalogs. A mod or arcane the catalog
 *  doesn't have is dropped. */
function makeLoadoutReader(mods: Mod[], arcanes: Arcane[]) {
  const modsByName = new Map(mods.map((m) => [m.uniqueName, m]))
  const arcanesByName = new Map(arcanes.map((a) => [a.uniqueName, a]))

  return (
    v: LegacyBuildData,
    doc: Omit<LegacyBuildData, keyof BuildVariant>,
  ): SavedBuildData => {
    const slots: Partial<Record<SlotId, PlacedMod>> = {}
    const formaPolarities: Partial<Record<SlotId, Polarity>> = {}
    const read = (id: SlotId, slot: ModSlot | undefined) => {
      if (slot?.formaPolarity) formaPolarities[id] = slot.formaPolarity
      const placed = slot?.mod && toPlacedMod(slot.mod, modsByName)
      if (placed) slots[id] = placed
    }
    const auraSlots = v.auraSlots ?? [v.auraSlot]
    auraSlots.forEach((s, i) => read(auraSlotId(i), s))
    read("exilus", v.exilusSlot)
    read("stance", v.stanceSlot)
    v.normalSlots?.forEach((s, i) => read(normalSlotId(i), s))

    const helminth: Record<number, HelminthAbility> = {}
    if (v.helminthAbility) {
      const { slotIndex, ability } = v.helminthAbility
      helminth[slotIndex] = {
        ...ability,
        description: ability.description ?? "",
      }
    }
    return {
      version: 1,
      hasReactor: doc.hasReactor ?? true,
      zawComponents: doc.zawComponents,
      kitgunComponents: doc.kitgunComponents,
      lichBonusElement: doc.lichBonusElement,
      slots,
      formaPolarities,
      arcanes: (v.arcaneSlots ?? []).map((a) => {
        const arcane = a && arcanesByName.get(a.uniqueName)
        return arcane ? { arcane, rank: a.rank } : null
      }),
      shards: v.shardSlots ?? [],
      ...pickPerVariantData({ ...v, helminth }),
    }
  }
}

/** Inverse of `buildDocFromVariants`. A lone variant stays at the top level;
 *  more add the `variants` array, the top level mirroring the first. */
export function savedDataFromBuildDoc(
  doc: BuildDoc,
  mods: Mod[],
  arcanes: Arcane[],
): SavedBuildData {
  const readLoadout = makeLoadoutReader(mods, arcanes)
  const loadouts = doc.variants.map((v) => readLoadout(v, doc))
  if (loadouts.length === 1) return loadouts[0]
  const variants = doc.variants.map((v, i): SavedVariant => {
    const { slots, arcanes, shards, formaPolarities } = loadouts[i]
    return {
      id: v.id,
      label: v.label,
      slots: slots ?? {},
      arcanes: arcanes ?? [],
      shards,
      formaPolarities,
      ...pickPerVariantData(loadouts[i]),
      guideSummary: v.guideSummary,
      guideDescription: v.guideDescription,
    }
  })
  return { ...loadouts[0], variants }
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

type WithImage = { uniqueName: string; imageName?: string }

/** `data` with every embedded mod, Alternate, arcane, Helminth ability and
 *  guide reference given the image `imageFor` returns; undefined drops the
 *  key. `current` can first swap an entry for another. */
function mapImages(
  data: SavedBuildData,
  imageFor: (
    entry: WithImage & { rivenStats?: RivenStats },
  ) => string | undefined,
  current: <T extends WithImage>(entry: T) => T = (entry) => entry,
): SavedBuildData {
  const map = <T extends WithImage>(stored: T): T => {
    const entry = current(stored)
    const { imageName: _old, ...rest } = entry
    const imageName = imageFor(entry)
    // The cast is safe: only the optional `imageName` changes.
    return (imageName ? { ...rest, imageName } : rest) as T
  }
  const mapRecord = <T extends object>(
    record: T | undefined,
    fn: (value: NonNullable<T[keyof T]>) => unknown,
  ) =>
    record &&
    (Object.fromEntries(
      Object.entries(record).flatMap(([k, v]) => (v ? [[k, fn(v)]] : [])),
    ) as T)
  const mapLoadout = <
    T extends Pick<SavedBuildData, "slots" | "arcanes" | "helminth">,
  >(
    v: T,
  ): T => ({
    ...v,
    slots: mapRecord(v.slots, (p: PlacedMod) => ({
      ...p,
      mod: map(p.mod),
      ...(p.alternate && {
        alternate: { ...p.alternate, mod: map(p.alternate.mod) },
      }),
    })),
    arcanes: v.arcanes?.map(
      (a): PlacedArcane | null => a && { ...a, arcane: map(a.arcane) },
    ),
    helminth: mapRecord(v.helminth, map<HelminthAbility>),
  })
  const { guideRefs } = data
  return {
    ...mapLoadout(data),
    guideRefs: guideRefs && {
      ...(guideRefs.mods && { mods: guideRefs.mods.map(map) }),
      ...(guideRefs.arcanes && { arcanes: guideRefs.arcanes.map(map) }),
    },
    variants: data.variants?.map(mapLoadout),
  }
}

/**
 * Drop the denormalized `imageName` from every placed mod/arcane/helminth
 * before a build is persisted: `loadBuildData` re-resolves images by the stable
 * `uniqueName`, and a stored copy rots whenever the image scheme changes.
 * `name` and stats stay for snapshot fidelity (vaulted entities still render).
 *
 * Rivens keep theirs: their stub `uniqueName` isn't in the catalog/map, and
 * `RIVEN_IMAGE_NAME` doesn't rot.
 */
export function stripPersistedImages(data: SavedBuildData): SavedBuildData {
  return mapImages(data, (e) => (e.rivenStats ? e.imageName : undefined))
}

// ---------------------------------------------------------------------------
// Database → saved data
// ---------------------------------------------------------------------------

export function isLegacyBuildData(raw: unknown): boolean {
  const r = (raw ?? {}) as LegacyBuildData
  return Boolean(
    r.normalSlots || r.auraSlots || r.auraSlot || r.exilusSlot || r.arcaneSlots,
  )
}

/** What {@link loadBuildData} resolves a stored build against. Every field is
 *  optional: the editor passes the full catalogs; the viewer passes only the
 *  compact `image-map.json`, plus the catalogs for a legacy build (see
 *  `catalogQueriesFor`). */
export interface BuildCatalogs {
  mods?: Mod[]
  arcanes?: Arcane[]
  helminth?: HelminthAbility[]
  /** `uniqueName → imageName`; wins over the catalogs' own images. */
  imageMap?: Record<string, string>
}

/**
 * The one way a stored build (DB JSON, possibly a legacy shape) becomes
 * `SavedBuildData`. Legacy builds rebuild their mods and arcanes from the
 * catalogs (an absent catalog drops them, so pass them for any build
 * `isLegacyBuildData` flags); every build then gets its images re-resolved by
 * `uniqueName` from the catalogs and `imageMap`, keeping the stored image where
 * neither has one. A mod the catalog dropped for another becomes that one, though
 * without `mods` it keeps its stored text.
 */
export function loadBuildData(
  raw: unknown,
  { mods = [], arcanes = [], helminth = [], imageMap }: BuildCatalogs,
): SavedBuildData {
  const legacy = (raw ?? {}) as LegacyBuildData
  const base = isLegacyBuildData(raw)
    ? makeLoadoutReader(mods, arcanes)(legacy, legacy)
    : migrateLegacyAuraKey((raw ?? {}) as SavedBuildData)
  const images: Record<string, string> = {}
  for (const entry of [...mods, ...arcanes, ...helminth]) {
    if (entry.imageName) images[entry.uniqueName] = entry.imageName
  }
  Object.assign(images, imageMap)
  if (Object.keys(images).length === 0 && mods.length === 0) return base
  return mapImages(
    base,
    (e) =>
      // Older rows hold a riven image that no longer exists.
      e.rivenStats ? RIVEN_IMAGE_NAME : (images[e.uniqueName] ?? e.imageName),
    <T extends WithImage>(entry: T): T => {
      const uniqueName = currentModName(entry.uniqueName)
      if (uniqueName === entry.uniqueName) return entry
      const mod = mods.find((m) => m.uniqueName === uniqueName)
      // Only a mod has a replacement, so `T` is one here.
      return { ...(mod ? (mod as WithImage as T) : entry), uniqueName }
    },
  )
}
