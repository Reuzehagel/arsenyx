import { clamp } from "../util/math"
import type {
  BuildDoc,
  BuildVariant,
  LinkHelminth,
  LinkMod,
  ModSlot,
  VariantExtras,
} from "./build-doc"
import { parseFocusSchool, parseOperatorAmp } from "./operator-loadout"
import { normalizePolarity } from "./polarities"
import { SHARD_COLORS, SHARD_STATS, getStatIndex } from "./shards"
import { DEFAULT_DEPLOYMENT_CONTEXT, LICH_BONUS_ELEMENTS } from "./types"
import type {
  BrowseCategory,
  DeploymentContext,
  LichBonusElement,
  PlacedShard,
} from "./types"
import { SYNTHETIC_VARIANT_ID, SYNTHETIC_VARIANT_LABEL } from "./variants"

// The codec serializes a build to a compact JSON shape, base64'd into a share
// link. Two wire versions exist: v1 (a single loadout, the original format)
// and v2 (multi-variant), built from the same primitives below. v1 stays the
// emitted format for single-variant builds to keep those URLs short. Decoding
// accepts both, forever.

function parseLichBonusElement(raw: unknown): LichBonusElement | undefined {
  return typeof raw === "string" &&
    (LICH_BONUS_ELEMENTS as readonly string[]).includes(raw)
    ? (raw as LichBonusElement)
    : undefined
}

// Every runtime emits the form browsers always have: percent-encode the JSON
// to ASCII, then btoa (links start "JTdC", the base64 of "%7B"). Before this
// was unified, Node/Workers emitted base64 of the raw UTF-8 ("eyJ"…), so the
// decoder accepts both.
function toBase64(payload: unknown): string {
  return btoa(encodeURIComponent(JSON.stringify(payload)))
}

function fromBase64(encoded: string): string {
  const raw = atob(encoded)
  if (raw.startsWith("%")) return decodeURIComponent(raw)
  return new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))
}

/** Absolute in-game rank ceiling for any mod (Primed / Archon mods). */
const MAX_MOD_RANK = 10
/** Max arcane rank in arcanes-all.json (levelStats length 6). */
const MAX_ARCANE_RANK = 5

/** A link's rank as a whole number in [0, max]. Anything that isn't a number
 *  (a crafted `"r": "x"`) is 0, not NaN, so it can't reach capacity math. */
function parseRank(raw: unknown, max: number): number {
  return clamp(Math.floor(Number(raw)) || 0, 0, max)
}

// =============================================================================
// Wire shapes
// =============================================================================

interface EncodedSlot {
  p?: string
  m?: EncodedMod
}

interface EncodedMod {
  u: string
  r: number
  rv?: {
    p: { s: string; v: number }[]
    n: { s: string; v: number }[]
    d: number
    pol: string
    /** RivenStats.checkedAgainstRanges */
    ck?: 1
  }
}

interface EncodedArcane {
  u: string
  r: number
}

interface EncodedHelminth {
  si: number
  u: string
  n: string
  s: string
  im?: string
  d?: string
}

interface EncodedIncarnon {
  e?: boolean
  p?: (string | null)[]
}

/** `VariantExtras` on the wire, identical between v1 (top-level) and a v2
 *  variant. */
interface EncodedExtras {
  ic?: EncodedIncarnon
  dc?: DeploymentContext
  oa?: string
  fs?: string
}

/** The per-loadout slot fields, identical between v1 (top-level) and a v2
 *  variant. */
interface EncodedSlotGroup {
  s: EncodedSlot[]
  a?: EncodedSlot
  A?: EncodedSlot[]
  e?: EncodedSlot
  st?: EncodedSlot
  ar?: EncodedArcane[]
}

/** Build-level metadata shared across every variant, identical between v1 and
 *  v2. */
interface EncodedSharedMeta {
  /** v1 single-loadout shards. On v2 it's a LEGACY field: pre-per-variant
   *  links stored the (form 0) shard set here and `shf` held the other forms;
   *  current v2 encodes put shards on each variant (`EncodedVariant.sh`) and
   *  leave these unset. Still decoded to seed old links — see `decodeVariant`. */
  sh?: number[]
  /** @deprecated Legacy twin-frame per-form shards for forms ≥ 1 (form 0 was
   *  `sh`), keyed by form index. Read-only for backward compat; never written. */
  shf?: Record<number, number[]>
  /** The Helminth ability of every variant without an `h` of its own. */
  h?: EncodedHelminth
  zc?: { g: string; l: string }
  kc?: { g: string; l: string }
  lb?: string
  n?: string
}

interface EncodedBuild
  extends EncodedSlotGroup, EncodedSharedMeta, EncodedExtras {
  v: 1
  i: string
  c: string
  r: boolean
}

interface EncodedBuildV2 extends EncodedSharedMeta {
  v: 2
  i: string
  c: string
  r: boolean
  ai?: number
  vs: EncodedVariant[]
}

interface EncodedVariant extends EncodedSlotGroup, EncodedExtras {
  l: string
  id?: string
  gs?: string
  gd?: string
  /** Twin-frame form index (omitted when 0/absent). */
  fi?: number
  /** This variant's Archon Shards (omitted when none placed). */
  sh?: number[]
  /** This variant's Helminth ability, 0 for none. Only written when the
   *  variants differ; otherwise the build's `h` covers them all. */
  h?: EncodedHelminth | 0
}

// =============================================================================
// Primitives
// =============================================================================

function encodeSlot({ formaPolarity, mod }: ModSlot): EncodedSlot {
  const encoded: EncodedSlot = {}
  if (formaPolarity) encoded.p = formaPolarity
  if (mod) {
    encoded.m = { u: mod.uniqueName, r: mod.rank }
    if (mod.rivenStats) {
      const { positives, negatives, checkedAgainstRanges } = mod.rivenStats
      encoded.m.rv = {
        p: positives.map((s) => ({ s: s.stat, v: s.value })),
        n: negatives.map((s) => ({ s: s.stat, v: s.value })),
        d: mod.baseDrain ?? 0,
        pol: mod.polarity ?? "universal",
      }
      if (checkedAgainstRanges) encoded.m.rv.ck = 1
    }
  }
  return encoded
}

function decodeSlot(encoded: EncodedSlot): ModSlot {
  const slot: ModSlot = {}
  if (encoded.p) slot.formaPolarity = normalizePolarity(encoded.p)
  if (encoded.m) {
    const { u, r, rv } = encoded.m
    // The mod's own max rank isn't known here, so clamp to the game's ceiling:
    // a crafted link must not feed an arbitrary rank into capacity math.
    const mod: LinkMod = { uniqueName: u, rank: parseRank(r, MAX_MOD_RANK) }
    if (rv) {
      mod.baseDrain = rv.d ?? 0
      mod.polarity = normalizePolarity(rv.pol)
      mod.rivenStats = {
        positives: rv.p.map((s) => ({ stat: s.s, value: s.v })),
        negatives: rv.n.map((s) => ({ stat: s.s, value: s.v })),
      }
      if (rv.ck === 1) mod.rivenStats.checkedAgainstRanges = true
    }
    slot.mod = mod
  }
  return slot
}

// Per slot: 0 = empty, or (colorIndex << 4) | (statIndex << 1) | tauforged.
// Wire format: the order of SHARD_COLORS and each color's SHARD_STATS is baked
// into every shipped link (pinned by build-codec.golden.test.ts).
function encodeShards(shards: (PlacedShard | null)[]): number[] {
  return shards.map((shard) => {
    if (!shard) return 0
    const colorIndex = SHARD_COLORS.indexOf(shard.color)
    const statIndex = getStatIndex(shard.color, shard.stat)
    // An unknown color/stat (a renamed stat in an old save) encodes as empty
    // rather than silently becoming that color's first stat.
    if (colorIndex < 0 || statIndex < 0) return 0
    return (
      ((colorIndex + 1) << 4) | (statIndex << 1) | (shard.tauforged ? 1 : 0)
    )
  })
}

function decodeShards(encoded: number[]): (PlacedShard | null)[] {
  return encoded.map((byte) => {
    if (byte === 0) return null
    const colorIndex = (byte >> 4) - 1
    const statIndex = (byte >> 1) & 0x7
    const tauforged = (byte & 1) === 1
    if (colorIndex < 0 || colorIndex >= SHARD_COLORS.length) return null
    const color = SHARD_COLORS[colorIndex]
    const stats = SHARD_STATS[color]
    // Out-of-range stat index (3 bits can address 0-7; colors define 4-5
    // stats) → drop the shard rather than silently snap it to stats[0].
    if (statIndex >= stats.length) return null
    return { color, stat: stats[statIndex].name, tauforged }
  })
}

// Encode whenever the user touched any incarnon field. We deliberately omit
// the enabled flag (`e`) when it's `undefined` (untouched) so the decoder's
// default-on heuristic can apply — and only write it when it was explicitly
// set.
function encodeIncarnon({
  incarnonEnabled: enabled,
  incarnonPerks: perks,
}: VariantExtras): EncodedIncarnon | undefined {
  const hasPickedPerks = perks?.some((p) => p) ?? false
  if (enabled === undefined && !hasPickedPerks) return undefined
  const ic: EncodedIncarnon = {}
  if (enabled !== undefined) ic.e = enabled
  if (hasPickedPerks) ic.p = perks
  return ic
}

function encodeExtras(v: VariantExtras): EncodedExtras {
  return {
    ic: encodeIncarnon(v),
    dc:
      v.deploymentContext === DEFAULT_DEPLOYMENT_CONTEXT
        ? undefined
        : v.deploymentContext,
    oa: v.operatorAmp || undefined,
    fs: v.focusSchool || undefined,
  }
}

/** Every key is required, so a new `VariantExtras` field can't be left out of
 *  links unnoticed. */
function decodeExtras(e: EncodedExtras): {
  [K in keyof Required<VariantExtras>]: VariantExtras[K]
} {
  return {
    incarnonEnabled: e.ic?.e,
    incarnonPerks: e.ic?.p,
    deploymentContext: e.dc || undefined,
    operatorAmp: parseOperatorAmp(e.oa),
    focusSchool: parseFocusSchool(e.fs),
  }
}

function encodeHelminth({ slotIndex, ability }: LinkHelminth): EncodedHelminth {
  return {
    si: slotIndex,
    u: ability.uniqueName,
    n: ability.name,
    s: ability.source,
    im: ability.imageName,
    d: ability.description,
  }
}

function decodeHelminth(h: EncodedHelminth): LinkHelminth {
  return {
    slotIndex: h.si,
    ability: {
      uniqueName: h.u,
      name: h.n,
      source: h.s,
      imageName: h.im,
      description: h.d,
    },
  }
}

type SlotGroupSource = Pick<
  BuildVariant,
  "auraSlots" | "exilusSlot" | "stanceSlot" | "normalSlots" | "arcaneSlots"
>

function encodeSlotGroup(target: EncodedSlotGroup, src: SlotGroupSource): void {
  target.s = src.normalSlots.map(encodeSlot)
  if (src.auraSlots.length === 1) target.a = encodeSlot(src.auraSlots[0])
  else if (src.auraSlots.length > 1) target.A = src.auraSlots.map(encodeSlot)
  if (src.exilusSlot?.mod || src.exilusSlot?.formaPolarity)
    target.e = encodeSlot(src.exilusSlot)
  if (src.stanceSlot?.mod || src.stanceSlot?.formaPolarity)
    target.st = encodeSlot(src.stanceSlot)
  const placed = src.arcaneSlots.filter((a) => a !== null)
  if (placed.length > 0)
    target.ar = placed.map((a) => ({ u: a.uniqueName, r: a.rank }))
}

function decodeSlotGroup(g: EncodedSlotGroup): SlotGroupSource {
  return {
    auraSlots: g.A ? g.A.map(decodeSlot) : g.a ? [decodeSlot(g.a)] : [],
    exilusSlot: g.e && decodeSlot(g.e),
    stanceSlot: g.st && decodeSlot(g.st),
    normalSlots: (g.s ?? []).map(decodeSlot),
    arcaneSlots: (g.ar ?? []).map((a) => ({
      uniqueName: a.u,
      rank: parseRank(a.r, MAX_ARCANE_RANK),
    })),
  }
}

// Build-level metadata shared across variants. `shardSlots` is optional and
// only carries a value on the v1 (single-loadout) path — v2 docs hold shards
// per-variant, so a `BuildDoc` (no top-level shards) writes no top-level `sh`.
type SharedMetaSource = {
  shardSlots?: (PlacedShard | null)[]
  helminthAbility?: LinkHelminth
} & Pick<
  BuildDoc,
  "zawComponents" | "kitgunComponents" | "lichBonusElement" | "buildName"
>

function encodeSharedMeta(
  target: EncodedSharedMeta,
  src: SharedMetaSource,
): void {
  if (
    src.shardSlots &&
    src.shardSlots.length > 0 &&
    src.shardSlots.some((s) => s !== null)
  )
    target.sh = encodeShards(src.shardSlots)
  if (src.helminthAbility) target.h = encodeHelminth(src.helminthAbility)
  if (src.zawComponents)
    target.zc = { g: src.zawComponents.grip, l: src.zawComponents.link }
  if (src.kitgunComponents)
    target.kc = { g: src.kitgunComponents.grip, l: src.kitgunComponents.loader }
  if (src.lichBonusElement) target.lb = src.lichBonusElement
  if (src.buildName) target.n = src.buildName
}

// Decoded shared meta carries the legacy shard fields too — used to seed
// per-variant `shardSlots` when an old link has no per-variant shards.
type DecodedSharedMeta = SharedMetaSource & {
  shardSlots: (PlacedShard | null)[]
  formShardSlots?: Record<number, (PlacedShard | null)[]>
}

function decodeSharedMeta(encoded: EncodedSharedMeta): DecodedSharedMeta {
  let formShardSlots: Record<number, (PlacedShard | null)[]> | undefined
  if (encoded.shf) {
    formShardSlots = {}
    for (const [formIndex, slots] of Object.entries(encoded.shf)) {
      formShardSlots[Number(formIndex)] = decodeShards(slots)
    }
  }
  return {
    shardSlots: encoded.sh ? decodeShards(encoded.sh) : [],
    formShardSlots,
    helminthAbility: encoded.h && decodeHelminth(encoded.h),
    zawComponents: encoded.zc
      ? { grip: encoded.zc.g, link: encoded.zc.l }
      : undefined,
    kitgunComponents: encoded.kc
      ? { grip: encoded.kc.g, loader: encoded.kc.l }
      : undefined,
    lichBonusElement: parseLichBonusElement(encoded.lb),
    buildName: encoded.n,
  }
}

// =============================================================================
// Variants and whole builds
// =============================================================================

function encodeVariant(v: BuildVariant): EncodedVariant {
  const ev: EncodedVariant = { l: v.label, id: v.id, s: [] }
  encodeSlotGroup(ev, v)
  // Key order is part of a link's text: v2 puts the amp and school first.
  const { oa, fs, ic, dc } = encodeExtras(v)
  Object.assign(ev, { oa, fs, ic, dc })
  if (v.guideSummary) ev.gs = v.guideSummary
  if (v.guideDescription) ev.gd = v.guideDescription
  if (v.formIndex) ev.fi = v.formIndex
  if (v.shardSlots.some((s) => s !== null)) ev.sh = encodeShards(v.shardSlots)
  return ev
}

/**
 * Seed a decoded variant's shards from an OLD link's top-level shard fields
 * (copy-on-load): pre-per-variant links stored one shard set on form 0 (`sh`)
 * and, briefly, per-form sets in `shf`. A variant resolves to its form's set
 * and falls back to form 0's — so a link's single saved set copies onto every
 * variant. Current links carry per-variant `ev.sh` and skip this entirely.
 */
function seedLegacyShards(
  legacy: DecodedSharedMeta,
  formIndex: number,
): (PlacedShard | null)[] {
  if (formIndex !== 0) {
    const forForm = legacy.formShardSlots?.[formIndex]
    if (forForm) return forForm
  }
  return legacy.shardSlots
}

function decodeVariant(
  ev: EncodedVariant,
  index: number,
  legacy: DecodedSharedMeta,
): BuildVariant {
  const formIndex =
    typeof ev.fi === "number" && ev.fi > 0 ? Math.floor(ev.fi) : undefined
  return {
    id: ev.id ?? `v${index}`,
    label: ev.l,
    ...decodeSlotGroup(ev),
    ...decodeExtras(ev),
    shardSlots: ev.sh
      ? decodeShards(ev.sh)
      : seedLegacyShards(legacy, formIndex ?? 0),
    helminthAbility:
      ev.h === undefined
        ? legacy.helminthAbility
        : ev.h
          ? decodeHelminth(ev.h)
          : undefined,
    guideSummary: ev.gs || undefined,
    guideDescription: ev.gd || undefined,
    formIndex,
  }
}

/**
 * Encode a `BuildDoc` for a share link: v1 for a single variant, so existing
 * URLs and outside consumers see no change, else v2. v1 has no key for
 * `formIndex`, so a lone variant on a non-primary twin-frame form is v2 too.
 */
export function encodeBuildDoc(doc: BuildDoc, activeIndex = 0): string {
  const [first] = doc.variants
  const item = {
    i: doc.itemUniqueName,
    c: doc.itemCategory,
    r: doc.hasReactor,
  }
  if (doc.variants.length === 1 && !first.formIndex) {
    const encoded: EncodedBuild = { v: 1, ...item, s: [] }
    encodeSlotGroup(encoded, first)
    encodeSharedMeta(encoded, { ...doc, ...first })
    return toBase64(Object.assign(encoded, encodeExtras(first)))
  }
  const encoded: EncodedBuildV2 = {
    v: 2,
    ...item,
    vs: doc.variants.map(encodeVariant),
  }
  const ai = Math.floor(activeIndex)
  // A tab still running the previous version reads only the build's `h`, so it
  // stays the active variant's.
  const active = doc.variants[ai] ?? first
  encodeSharedMeta(encoded, { ...doc, helminthAbility: active.helminthAbility })
  const helminths = doc.variants.map(
    (v) => v.helminthAbility && encodeHelminth(v.helminthAbility),
  )
  if (new Set(helminths.map((h) => JSON.stringify(h))).size > 1)
    encoded.vs.forEach((ev, i) => (ev.h = helminths[i] ?? 0))
  if (Number.isFinite(ai) && ai > 0) encoded.ai = ai
  return toBase64(encoded)
}

/**
 * Decode a share link to a `BuildDoc`. Accepts both v1 (as a single-variant
 * doc) and v2. Returns `null` on parse failure or an unsupported version.
 */
export function decodeBuildDoc(base64String: string): BuildDoc | null {
  try {
    const raw = JSON.parse(fromBase64(base64String)) as
      | EncodedBuild
      | EncodedBuildV2
    if (raw.v === 1) {
      const variant = {
        ...raw,
        id: SYNTHETIC_VARIANT_ID,
        l: SYNTHETIC_VARIANT_LABEL,
      }
      return decodeDoc(raw, [variant])
    }
    // A doc with no variants crashes the editor; treat it as an invalid link.
    if (raw.v !== 2 || !Array.isArray(raw.vs) || raw.vs.length === 0)
      return null
    const doc = decodeDoc(raw, raw.vs)
    const ai = typeof raw.ai === "number" ? Math.floor(raw.ai) : 0
    if (ai > 0) doc.activeIndex = Math.min(ai, doc.variants.length - 1)
    return doc
  } catch {
    return null
  }
}

function decodeDoc(
  encoded: EncodedBuild | EncodedBuildV2,
  variants: EncodedVariant[],
): BuildDoc {
  // The top-level shard and Helminth fields seed any variant lacking its own;
  // they never live on the doc.
  const legacy = decodeSharedMeta(encoded)
  const {
    shardSlots: _sh,
    formShardSlots: _shf,
    helminthAbility: _h,
    ...meta
  } = legacy
  return {
    itemUniqueName: encoded.i ?? "",
    itemCategory: (encoded.c ?? "warframes") as BrowseCategory,
    hasReactor: encoded.r ?? false,
    ...meta,
    variants: variants.map((ev, i) => decodeVariant(ev, i, legacy)),
  }
}
