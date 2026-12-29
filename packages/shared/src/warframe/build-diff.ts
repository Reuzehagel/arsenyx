/**
 * Structural diff between two persisted build documents (`Build.buildData`).
 *
 * Runs server-side inside the PATCH that writes the new document, where both
 * the old and new versions are already in hand, and the result is stored on
 * BuildRevision.changes. It is a *description*, not a patch — nothing here can
 * reconstruct a build, and it deliberately can't: full snapshots run 5-80 KB
 * per revision, a change list runs a few hundred bytes.
 *
 * The input is untrusted JSON (Postgres rows written by any past client version,
 * or a request body), so every read here is defensive. An unreadable document yields
 * a single "Updated" line rather than throwing — a history entry that says
 * little beats a save that 500s.
 *
 * Deliberately NOT diffed slot-by-slot: a mod moved between two slots is not a
 * change anyone wants to read about, so adds and removes of the same name
 * inside one variant cancel out (see `cancelMoves`).
 */

import {
  asRecord,
  type PerVariantDataField,
  type SavedBuildData,
  type SavedVariant,
} from "./build-data"
import {
  DEFAULT_OPERATOR_AMP,
  FOCUS_SCHOOLS,
  operatorAmpLabel,
} from "./operator-loadout"
import { DEFAULT_DEPLOYMENT_CONTEXT } from "./types"
import {
  getVariants,
  migrateLegacyAuraKey,
  resolveVariantMode,
} from "./variants"

export type BuildChangeOp = "add" | "remove" | "modify" | "info"

export interface BuildChange {
  op: BuildChangeOp
  /** Variant label the change belongs to. Absent for build-wide changes. A
   *  build carries up to MAX_VARIANTS loadouts, so an unscoped "+ Overextended"
   *  doesn't say enough to act on. */
  scope?: string
  label: string
  detail?: string
}

/** Hard cap on stored changes. A mass edit (paste-over-import, a rebuilt
 *  loadout) can touch everything at once; past this the list stops being read
 *  and starts being a JSON column that grows without bound. */
const MAX_CHANGES = 40

/** The `info` label a save that moved nothing gets. Readers filter on it. */
export const NO_CHANGES_LABEL = "No loadout changes"

const VARIANT_ADDED = "Variant added"
const VARIANT_REMOVED = "Variant removed"

/** Label of the Variant mode switch. The mode has two values, so a second
 *  switch in one burst always undoes the first — `mergeChanges` cancels them. */
const MODE_LABEL = "Forma & shards"

/** Per-field length cap on stored changes. Labels, scopes and details echo
 *  user strings (variant labels, mod names) and a variant's label is stamped
 *  onto every one of its changes — uncapped, one PATCH could store ~40× its
 *  own body. Generous for any real name. */
const MAX_FIELD = 120

function clip(s: string): string {
  return s.length > MAX_FIELD ? `${s.slice(0, MAX_FIELD - 1)}…` : s
}

function clipChange(c: BuildChange): BuildChange {
  return {
    ...c,
    label: clip(c.label),
    ...(c.scope !== undefined && { scope: clip(c.scope) }),
    ...(c.detail !== undefined && { detail: clip(c.detail) }),
  }
}

// ---------------------------------------------------------------------------
// Reading. `readDoc` checks the containers, so the shared variant rules can run
// on the result; what the containers hold is still read as unknown.
// ---------------------------------------------------------------------------

const obj = asRecord<Record<string, unknown>>

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

function readLoadout(o: Record<string, unknown>) {
  return {
    ...o,
    slots: obj(o.slots) ?? {},
    arcanes: arr(o.arcanes),
    // Absent means something here: `getVariants` then falls back to the
    // build's own set.
    shards: Array.isArray(o.shards) ? o.shards.map(obj) : undefined,
    formaPolarities: obj(o.formaPolarities) ?? undefined,
    formIndex: num(o.formIndex) ?? 0,
  }
}

interface Doc {
  data: SavedBuildData
  variants: { key: string; label: string; v: SavedVariant }[]
}

function readDoc(raw: unknown): Doc | null {
  const o = obj(raw)
  if (!o) return null
  const saved = arr(o.variants).map((v) => obj(v) ?? {})
  const formShards = Object.entries(obj(o.formShards) ?? {})
  const data = migrateLegacyAuraKey({
    ...readLoadout(o),
    variantMode:
      o.variantMode === "linked" || o.variantMode === "independent"
        ? o.variantMode
        : undefined,
    formShards: Object.fromEntries(
      formShards.map(([form, shards]) => [form, arr(shards).map(obj)]),
    ),
    variants: saved.map(readLoadout),
  } as unknown as SavedBuildData)
  return {
    data,
    // Identity as stored: a build without `variants` has neither ids to match
    // on nor a label worth showing.
    variants: getVariants(data).map((v, i) => ({
      key: str(saved[i]?.id) ?? `#${i}`,
      label: str(saved[i]?.label) ?? "",
      v,
    })),
  }
}

/** A flat record as text, so comparing two doesn't depend on key order (the
 *  database reorders keys). */
function stamp(v: unknown): string {
  return Object.entries(obj(v) ?? {})
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, value]) => `${k}=${JSON.stringify(value)}`)
    .join(",")
}

/** A placed mod or arcane reduced to what the log shows. */
interface Placed {
  name: string
  rank: number | null
  /** A riven's roll; empty for other mods. */
  roll: string
  alternate: string
}

function readPlaced(v: unknown, key: "mod" | "arcane"): Placed[] {
  const placed = obj(v)
  const entry = obj(placed?.[key])
  const name = str(entry?.name)
  if (!name) return []
  const riven = obj(entry?.rivenStats)
  const roll = riven
    ? [
        ...arr(riven.positives).map(stamp),
        "/",
        ...arr(riven.negatives).map(stamp),
        entry?.polarity,
        entry?.baseDrain,
      ].join("|")
    : ""
  const alternate = str(obj(obj(placed?.alternate)?.mod)?.name) ?? ""
  return [{ name, rank: num(placed?.rank), roll, alternate }]
}

const readMods = (v: SavedVariant) =>
  Object.values(v.slots).flatMap((p) => readPlaced(p, "mod"))
const readArcanes = (v: SavedVariant) =>
  v.arcanes.flatMap((p) => readPlaced(p, "arcane"))

// ---------------------------------------------------------------------------
// Diff
// ---------------------------------------------------------------------------

/** What changed on one placed mod or arcane that kept its name. */
function placedDetail(before: Placed, after: Placed): string {
  const out: string[] = []
  if (before.rank !== after.rank)
    out.push(`rank ${before.rank ?? 0} → ${after.rank ?? 0}`)
  if (before.roll !== after.roll) out.push("riven changed")
  if (before.alternate !== after.alternate)
    out.push(
      after.alternate
        ? `alternate ${after.alternate}`
        : `alternate ${before.alternate} removed`,
    )
  return out.join(", ")
}

/** Adds and removes of the same name inside one variant are a slot move, not
 *  an edit — drop both sides. Other changes are matched here too, so swapping a
 *  mod's rank while also moving it still reads as a single `~` line. */
function cancelMoves(added: Placed[], removed: Placed[]): BuildChange[] {
  const out: BuildChange[] = []
  // A multiset, not one entry per name: nothing stops a persisted document
  // from carrying the same name twice, and collapsing the duplicates would
  // leave one side of the pair unmatched — an unchanged save would log a
  // stray `+`.
  const removedBy = new Map<string, Placed[]>()
  for (const r of removed) {
    const bucket = removedBy.get(r.name)
    if (bucket) bucket.push(r)
    else removedBy.set(r.name, [r])
  }

  // Pair off untouched copies first, so two placements of one name don't read
  // as two edits when neither changed.
  const edited = added.filter((a) => {
    const bucket = removedBy.get(a.name)
    const same = bucket?.findIndex((r) => !placedDetail(r, a)) ?? -1
    if (same >= 0) bucket?.splice(same, 1)
    return same < 0
  })
  const survivingAdds: Placed[] = []
  for (const a of edited) {
    const match = removedBy.get(a.name)?.shift()
    if (match)
      out.push({
        op: "modify",
        label: a.name,
        detail: placedDetail(match, a),
      })
    else survivingAdds.push(a)
  }

  for (const bucket of removedBy.values()) {
    for (const r of bucket) {
      out.push({
        op: "remove",
        label: r.name,
        ...(r.rank !== null && { detail: `rank ${r.rank}` }),
      })
    }
  }
  for (const a of survivingAdds) {
    out.push({
      op: "add",
      label: a.name,
      ...(a.rank !== null && { detail: `rank ${a.rank}` }),
    })
  }
  return out
}

const swap = (before: string, after: string) => `${before} → ${after}`

/** How the log compares and words each per-variant setting. `read` gives a
 *  setting's text with the editor's default filled in, so storing a default
 *  isn't an edit. Fields sharing a label log once. */
const SETTINGS: Record<
  PerVariantDataField,
  {
    label: string
    read: (v: unknown) => string
    detail: (before: string, after: string) => string
  }
> = {
  helminth: {
    label: "Helminth",
    read: (v) =>
      Object.values(obj(v) ?? {})
        .flatMap((ability) => str(obj(ability)?.name) ?? [])
        .join(", "),
    detail: (b, a) => (b && a ? swap(b, a) : a ? `added ${a}` : `removed ${b}`),
  },
  incarnonEnabled: {
    label: "Incarnon",
    read: (v) => (v === true ? "on" : ""),
    detail: () => "perks changed",
  },
  incarnonPerks: {
    label: "Incarnon",
    read: (v) =>
      arr(v)
        .map((p) => str(p) ?? "")
        .join("|")
        .replace(/\|+$/, ""),
    detail: () => "perks changed",
  },
  deploymentContext: {
    label: "Deployment",
    read: (v) => str(v) ?? DEFAULT_DEPLOYMENT_CONTEXT,
    detail: swap,
  },
  operatorAmp: {
    label: "Amp",
    read: (v) => operatorAmpLabel(str(v) ?? DEFAULT_OPERATOR_AMP),
    detail: swap,
  },
  focusSchool: {
    label: "Focus school",
    read: (v) => FOCUS_SCHOOLS.find((s) => s.value === v)?.label ?? "none",
    detail: swap,
  },
  formIndex: {
    label: "Form",
    read: (v) => String(num(v) ?? 0),
    detail: () => "changed",
  },
}

function settingChanges(
  before: SavedVariant,
  after: SavedVariant,
): BuildChange[] {
  const byLabel = new Map<string, BuildChange>()
  for (const field of Object.keys(SETTINGS) as PerVariantDataField[]) {
    const { label, read, detail } = SETTINGS[field]
    const b = read(before[field])
    const a = read(after[field])
    if (b !== a)
      byLabel.set(label, { op: "modify", label, detail: detail(b, a) })
  }
  return [...byLabel.values()]
}

function shardChange(
  before: SavedVariant["shards"] = [],
  after: SavedVariant["shards"] = [],
): BuildChange[] {
  const total = Math.max(before.length, after.length)
  let n = 0
  for (let i = 0; i < total; i++) if (stamp(before[i]) !== stamp(after[i])) n++
  if (n === 0) return []
  return [
    {
      op: "modify",
      label: "Archon Shards",
      detail: `${n} of ${total} changed`,
    },
  ]
}

function formaChange(
  before: Record<string, unknown> = {},
  after: Record<string, unknown> = {},
): BuildChange[] {
  const slots = new Set([...Object.keys(before), ...Object.keys(after)])
  const n = [...slots].filter((k) => str(before[k]) !== str(after[k])).length
  if (n === 0) return []
  return [
    {
      op: "modify",
      label: "Forma",
      detail: `${n} ${n === 1 ? "slot" : "slots"} changed`,
    },
  ]
}

function diffVariant(
  before: SavedVariant,
  after: SavedVariant,
  perVariantForma: boolean,
): BuildChange[] {
  const out = [
    ...cancelMoves(readMods(after), readMods(before)),
    ...cancelMoves(readArcanes(after), readArcanes(before)),
    ...shardChange(before.shards, after.shards),
  ]
  // Linked builds share one forma set, reported once for the build.
  if (perVariantForma)
    out.push(...formaChange(before.formaPolarities, after.formaPolarities))
  out.push(...settingChanges(before, after))

  // A guide edit is a real change that no +/- line can describe.
  if (
    str(before.guideSummary) !== str(after.guideSummary) ||
    str(before.guideDescription) !== str(after.guideDescription)
  ) {
    out.push({ op: "info", label: "Guide updated" })
  }
  return out
}

function diffBuildWide(
  before: SavedBuildData,
  after: SavedBuildData,
): BuildChange[] {
  const out: BuildChange[] = []

  const reactor = after.hasReactor !== false
  if ((before.hasReactor !== false) !== reactor) {
    out.push({
      op: "modify",
      label: reactor ? "Reactor added" : "Reactor removed",
      detail: "capacity changed",
    })
  }
  if (stamp(before.zawComponents) !== stamp(after.zawComponents)) {
    out.push({ op: "modify", label: "Zaw parts", detail: "changed" })
  }
  if (stamp(before.kitgunComponents) !== stamp(after.kitgunComponents)) {
    out.push({ op: "modify", label: "Kitgun parts", detail: "changed" })
  }
  if (str(before.lichBonusElement) !== str(after.lichBonusElement)) {
    out.push({
      op: "modify",
      label: "Lich element",
      detail: str(after.lichBonusElement) ?? "cleared",
    })
  }

  if (before.guideScope !== after.guideScope)
    out.push({ op: "info", label: "Guide updated" })

  return out
}

/**
 * Change list describing how `after` differs from `before`. Always returns at
 * least one entry — a save that changed nothing still gets a row, because
 * "Cynical saved this and nothing moved" is itself the answer to "what did
 * Cynical do".
 */
export function diffBuildData(before: unknown, after: unknown): BuildChange[] {
  const a = readDoc(before)
  const b = readDoc(after)
  if (!a || !b) return [{ op: "info", label: "Updated" }]

  const byKey = new Map(a.variants.map((v) => [v.key, v]))
  const modeBefore = resolveVariantMode(a.data)
  const modeAfter = resolveVariantMode(b.data)
  // Forma goes per variant when either side is independent: switching to
  // shared overwrites the other variants' forma, which a build-wide compare of
  // the active set can't see. Twin-frame forms each have their own forma even
  // when linked, so a build spanning forms reports forma per variant too.
  const independent =
    modeBefore === "independent" ||
    modeAfter === "independent" ||
    new Set(b.variants.map(({ v }) => v.formIndex)).size > 1

  const out: BuildChange[] = []
  if (modeBefore !== modeAfter) {
    out.push({
      op: "modify",
      label: MODE_LABEL,
      detail: modeAfter === "linked" ? "now shared" : "now per variant",
    })
  }

  b.variants.forEach((av, i) => {
    // Match on the variant's stable id. Position is only a fallback for
    // documents written before variants carried ids — with ids on both sides a
    // miss means the variant is genuinely new, and pairing it with whatever sat
    // at its index would turn "variant added" into a mod-by-mod diff against an
    // unrelated loadout (the editor's Duplicate inserts mid-array, so this is
    // the common case, not a corner one).
    const positional = a.variants[i]
    const positionalMatch =
      positional &&
      byKey.has(positional.key) &&
      (av.key.startsWith("#") || positional.key.startsWith("#"))
        ? positional
        : undefined
    const prev = byKey.get(av.key) ?? positionalMatch
    if (prev) byKey.delete(prev.key)

    if (!prev) {
      // One line instead of an add per slot, which would bury every other change.
      out.push({
        op: "add",
        ...(av.label && { scope: av.label }),
        label: VARIANT_ADDED,
        detail: `${readMods(av.v).length} mods`,
      })
      return
    }

    if (prev.label !== av.label && prev.label && av.label) {
      out.push({
        op: "modify",
        scope: av.label,
        label: "Variant renamed",
        detail: `${prev.label} → ${av.label}`,
      })
    }
    out.push(
      ...diffVariant(prev.v, av.v, independent).map((c) =>
        av.label ? { ...c, scope: av.label } : c,
      ),
    )
  })

  for (const gone of byKey.values()) {
    out.push({
      op: "remove",
      ...(gone.label && { scope: gone.label }),
      label: VARIANT_REMOVED,
    })
  }

  out.push(...diffBuildWide(a.data, b.data))
  if (!independent)
    out.push(...formaChange(a.data.formaPolarities, b.data.formaPolarities))

  if (out.length === 0) return [{ op: "info", label: NO_CHANGES_LABEL }]
  if (out.length > MAX_CHANGES) {
    const kept = out.slice(0, MAX_CHANGES).map(clipChange)
    kept.push({
      op: "info",
      label: `…and ${out.length - MAX_CHANGES} more changes`,
    })
    return kept
  }
  return out.map(clipChange)
}

const ARROW = " → "

/** The two ends of a "rank 5 → 6", "Zenurik → Naramon" or "added Roar" detail.
 *  Null for one that names no ends, or more than one change. */
function ends(detail = ""): [before: string, after: string] | null {
  if (detail.includes(", ")) return null
  const [, word, name] = /^(added|removed) (.+)$/.exec(detail) ?? []
  if (name) return word === "added" ? ["", name] : [name, ""]
  const parts = detail.replace(/^rank /, "").split(ARROW)
  return parts.length === 2 ? [parts[0], parts[1]] : null
}

/** Two changes to one thing, in order, as the single change they add up to.
 *  Null when they cancel out. */
function combine(prior: BuildChange, next: BuildChange): BuildChange | null {
  if (next.label === MODE_LABEL)
    return prior.detail === next.detail ? next : null
  const first = ends(prior.detail)
  const second = ends(next.detail)
  switch (`${prior.op} ${next.op}`) {
    case "add remove":
      return null
    case "remove add":
      if (!prior.detail || prior.detail === next.detail) return null
      return {
        ...next,
        op: "modify",
        detail: `${prior.detail}${ARROW}${next.detail?.replace("rank ", "")}`,
      }
    case "add modify":
      return prior.detail && second
        ? { ...prior, detail: `rank ${second[1]}` }
        : prior
    case "modify remove":
      return first && next.detail
        ? { ...next, detail: `rank ${first[0]}` }
        : next
  }
  if (!first || !second) return next
  const [before, after] = [first[0], second[1]]
  if (before === after) return null
  if (!before) return { ...next, detail: `added ${after}` }
  if (!after) return { ...next, detail: `removed ${before}` }
  const rank = next.detail?.startsWith("rank ") ? "rank " : ""
  return { ...next, detail: `${rank}${before}${ARROW}${after}` }
}

/**
 * Fold consecutive same-editor entries into one change list. A single editing
 * session produces a burst of saves — without this the log fills with
 * "No loadout changes" rows within a week and stops being readable.
 *
 * Ordering matters: `lists` must be oldest-first, so a later op on the same
 * label wins. Adds and removes across the burst cancel exactly as they do
 * within one save (mod in, mod back out = nothing happened).
 */
export function mergeChanges(lists: BuildChange[][]): BuildChange[] {
  const merged = new Map<string, BuildChange>()
  const isRemoval = (c: BuildChange) => c.label === VARIANT_REMOVED
  for (const list of lists) {
    // Variants go by name here. One save that has a name both removed and added
    // swapped two variants, so the old one goes first.
    for (const c of [
      ...list.filter(isRemoval),
      ...list.filter((c) => !isRemoval(c)),
    ]) {
      // Informational lines aren't stateful — one "Guide updated" for the
      // whole burst, no matter how many saves touched it.
      if (c.op === "info") {
        if (c.label === NO_CHANGES_LABEL) continue
        merged.set(`info|${c.scope ?? ""}|${c.label}`, c)
        continue
      }
      const key = `${c.scope ?? ""}|${c.label}`
      // A variant that came and went within the burst, and its edits with it.
      // Not the deletion of an earlier one whose name it had taken.
      if (
        c.scope &&
        isRemoval(c) &&
        merged.has(`${c.scope}|${VARIANT_ADDED}`)
      ) {
        for (const [k, m] of merged)
          if (m.scope === c.scope && !isRemoval(m)) merged.delete(k)
        continue
      }
      const prior = merged.get(key)
      const combined = prior ? combine(prior, c) : c
      if (combined) merged.set(key, combined)
      else merged.delete(key)
    }
  }
  const out = [...merged.values()]
  return out.length > 0 ? out : [{ op: "info", label: NO_CHANGES_LABEL }]
}
