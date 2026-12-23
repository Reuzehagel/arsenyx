/**
 * What a stored build's variants mean: which ones it has, what older documents
 * leave out, and which settings linked variants share. The editor, the viewer
 * and the edit log all read builds through here.
 */
import {
  pickPerVariantData,
  type PlacedMod,
  type SavedBuildData,
  type SavedVariant,
  type SlotId,
  type VariantMode,
} from "./build-data"
import { clampVariantIndex } from "./build-doc"
import type { Polarity } from "./polarities"
import type { PlacedShard } from "./types"

/** The form a variant builds; absent on every normal frame's variants. */
export const formOf = (v: { formIndex?: number }): number => v.formIndex ?? 0

// Synthetic single-variant identity used when a legacy / single-loadout build
// has no `variants` array. Save logic compares against these to decide whether
// emitting `variants` would just re-persist the synthetic placeholder.
export const SYNTHETIC_VARIANT_ID = "v0"
export const SYNTHETIC_VARIANT_LABEL = "Main"

export function isSyntheticVariant(v: SavedVariant): boolean {
  return v.id === SYNTHETIC_VARIANT_ID && v.label === SYNTHETIC_VARIANT_LABEL
}

/**
 * Returns the variants array, or a single synthetic "Main" variant
 * synthesized from the top-level fields when the build has no
 * `variants`. Always returns at least one entry.
 *
 * Copy-on-load: a build saved before per-variant shards has variants with no
 * `shards`. Resolve each here, the single choke point both editor and viewer
 * read through, so every variant becomes independent at load — editing one
 * variant's shards can never drag a still-unmigrated sibling along via the
 * shared top-level mirror.
 */
export function getVariants(data: SavedBuildData): SavedVariant[] {
  if (data.variants && data.variants.length > 0) {
    // The common case (every variant already carries `shards` and forma)
    // returns the array by reference; only legacy builds allocate.
    if (data.variants.every((v) => v.shards && v.formaPolarities))
      return data.variants
    // A client from before per-variant forma re-saved a newer build: it wrote
    // the active variant without `formaPolarities` (its live set is the
    // top-level mirror), passed the others through with now-stale copies and
    // dropped `variantMode`. Such a build was linked, so re-link it from the
    // top-level mirror (forma for the active form, shards for all) instead of
    // letting the stale copies read as independent forma.
    const stale =
      !data.variantMode &&
      data.variants.some((v) => v.formaPolarities) &&
      data.variants.some((v) => !v.formaPolarities)
    const activeForm = formOf(data)
    return data.variants.map((v) => {
      const relink = stale && formOf(v) === activeForm
      return {
        ...v,
        shards: stale
          ? (data.shards ?? [])
          : (v.shards ?? shardsForFormSaved(data, formOf(v))),
        formaPolarities:
          (!relink && v.formaPolarities) || (data.formaPolarities ?? {}),
      }
    })
  }
  return [
    {
      id: SYNTHETIC_VARIANT_ID,
      label: SYNTHETIC_VARIANT_LABEL,
      slots: data.slots ?? {},
      arcanes: data.arcanes ?? [],
      shards: data.shards ?? [],
      formaPolarities: data.formaPolarities ?? {},
      ...pickPerVariantData(data),
    },
  ]
}

const shardKey = (s: SavedVariant["shards"]) => {
  const keys = (s ?? []).map((x) =>
    x ? `${x.color}:${x.stat}:${x.tauforged ? 1 : 0}` : "",
  )
  while (keys.length > 0 && keys[keys.length - 1] === "") keys.pop()
  return keys.join("|")
}
const formaKey = (f: SavedVariant["formaPolarities"]) =>
  Object.entries(f ?? {})
    .filter(([, p]) => p)
    .sort(([a], [b]) => a.localeCompare(b))
    .join("|")

/**
 * Linked mode: copy `variants[sourceIndex]`'s Archon Shards onto every variant,
 * and its forma onto every variant of the same twin-frame form. Matches the
 * game: Sirius & Orion share Archon Shards, but each Son has its own Upgrade
 * loadout and takes its own forma. Returns the array by reference when
 * nothing differs.
 */
export function linkVariants(
  variants: SavedVariant[],
  sourceIndex: number,
): SavedVariant[] {
  const src = variants[sourceIndex]
  if (!src) return variants
  const form = formOf(src)
  let changed = false
  const next = variants.map((v) => {
    const sameForm = formOf(v) === form
    if (
      shardKey(v.shards) === shardKey(src.shards) &&
      (!sameForm ||
        formaKey(v.formaPolarities) === formaKey(src.formaPolarities))
    )
      return v
    changed = true
    return {
      ...v,
      shards: src.shards,
      ...(sameForm && { formaPolarities: src.formaPolarities }),
    }
  })
  return changed ? next : variants
}

/** Forma + shards a new blank variant of `formIndex` starts with.
 *  Independent: nothing. Linked: the build's shards (from `source`), plus the
 *  forma its form already has (none for a form with no variants yet). */
export function newVariantSeed(
  mode: VariantMode,
  variants: SavedVariant[],
  source: SavedVariant | undefined,
  formIndex: number,
): Pick<SavedVariant, "formaPolarities" | "shards"> {
  if (mode === "independent" || !source)
    return { formaPolarities: {}, shards: [] }
  const sameForm = variants.find((v) => formOf(v) === formIndex)
  return {
    formaPolarities: sameForm?.formaPolarities ?? {},
    shards: source.shards ?? [],
  }
}

/** The build's variant mode. Builds saved before the mode existed are
 *  "linked" unless their variants already differ in forma or shards — loading
 *  those as linked would overwrite the other variants on the next edit. */
export function resolveVariantMode(data: SavedBuildData): VariantMode {
  if (data.variantMode) return data.variantMode
  const variants = getVariants(data)
  // Every form's forma group must agree, not just the first variant's.
  return variants.every((_, i) => linkVariants(variants, i) === variants)
    ? "linked"
    : "independent"
}

/**
 * Copy-on-load fallback for a variant that has no `shards` of its own — i.e. a
 * build saved before per-variant shards. Resolves from the legacy top-level
 * fields: form 0 (and every normal frame) reads `shards`; a twin-frame form ≥ 1
 * reads its slice of the short-lived per-form `formShards`, falling back to
 * `shards` so the build's single saved set copies onto every variant.
 */
function shardsForFormSaved(
  data: Pick<SavedBuildData, "shards" | "formShards">,
  formIndex: number,
): (PlacedShard | null)[] {
  if (formIndex !== 0) {
    const forForm = data.formShards?.[formIndex]
    if (forForm) return forForm
  }
  return data.shards ?? []
}

/**
 * Project a single variant back into a `SavedBuildData` shape that the
 * existing viewer/editor pipelines consume unchanged. Build-wide fields
 * (reactor, lich, zaw, kitgun, name) come from the top-level doc; per-variant
 * fields override. `.shards` is the variant's own set; copy-on-load
 * for legacy builds is handled upstream in `getVariants`.
 */
export function selectVariant(
  data: SavedBuildData,
  index: number,
): SavedBuildData {
  const variants = getVariants(data)
  return projectSavedVariant(
    data,
    variants[clampVariantIndex({ variants }, index)],
  )
}

/** `v` projected onto `data`'s build-wide fields — `selectVariant` for a
 *  variant the caller already holds (the editor's in-memory array). */
export function projectSavedVariant(
  data: SavedBuildData,
  v: SavedVariant,
): SavedBuildData {
  // Per-variant fields come from `v` verbatim. No fallback to top-level —
  // top-level mirrors whichever variant was active at save time, so falling
  // back would leak that variant's state into other variants that happen to
  // have undefined fields. Legacy single-variant docs are safe because
  // getVariants() already populates the synthetic variant from top-level.
  return {
    ...data,
    slots: v.slots,
    arcanes: v.arcanes,
    ...pickPerVariantData(v),
    // getVariants already resolved copy-on-load for legacy builds, so
    // `v.shards`/`v.formaPolarities` are set. hasReactor, zaw, kitgun, lich,
    // buildName are shared across variants and stay as-is.
    shards: v.shards ?? [],
    formaPolarities: v.formaPolarities ?? {},
  }
}

/**
 * Builds saved before Jade's two-aura support used a bare "aura" key.
 * Rewrite it to "aura-0" so current loaders find it.
 */
export function migrateLegacyAuraKey(data: SavedBuildData): SavedBuildData {
  const slots = data.slots as Partial<Record<string, PlacedMod>> | undefined
  const forma = data.formaPolarities as
    | Partial<Record<string, Polarity>>
    | undefined
  const needsSlotMigration = slots && "aura" in slots && !("aura-0" in slots)
  const needsFormaMigration = forma && "aura" in forma && !("aura-0" in forma)
  if (!needsSlotMigration && !needsFormaMigration) return data

  const nextSlots: Partial<Record<SlotId, PlacedMod>> = { ...(slots ?? {}) }
  const nextForma: Partial<Record<SlotId, Polarity>> = { ...(forma ?? {}) }
  if (needsSlotMigration) {
    const legacy = (slots as Record<string, PlacedMod>).aura
    delete (nextSlots as Record<string, unknown>).aura
    if (legacy) nextSlots["aura-0"] = legacy
  }
  if (needsFormaMigration) {
    const legacy = (forma as Record<string, Polarity>).aura
    delete (nextForma as Record<string, unknown>).aura
    if (legacy) nextForma["aura-0"] = legacy
  }
  return { ...data, slots: nextSlots, formaPolarities: nextForma }
}
