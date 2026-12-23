import { describe, expect, it } from "vitest"

import { decodeBuildDoc, encodeBuildDoc } from "./build-codec"
import {
  MAX_VARIANTS,
  type BuildDoc,
  type BuildVariant,
  type LinkMod,
  type ModSlot,
} from "./build-doc"
import { FOCUS_SCHOOLS } from "./operator-loadout"
import { POLARITIES } from "./polarities"
import { SHARD_COLORS, SHARD_STATS } from "./shards"
import {
  DEFAULT_DEPLOYMENT_CONTEXT,
  LICH_BONUS_ELEMENTS,
  type PlacedShard,
} from "./types"

// Property tests over generated builds, seeded so a failure reproduces: the
// message names the seed. Examples and old links live in build-codec.test.ts
// and build-codec.golden.test.ts; these cover the combinations nobody wrote.

const RUNS = 400

function rng(seed: number) {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
  const int = (lo: number, hi: number) =>
    lo + Math.floor(next() * (hi - lo + 1))
  const bool = () => next() < 0.5
  const pick = <T>(xs: readonly T[]): T => xs[int(0, xs.length - 1)]
  const maybe = <T>(f: () => T): T | undefined => (bool() ? f() : undefined)
  // Non-ASCII on purpose: links percent-encode before base64.
  const CHARS = ["a", "Z", "7", " ", "%", '"', "\\", "\n", "é", "→", "🔥", "+"]
  const str = () =>
    Array.from({ length: int(1, 12) }, () => pick(CHARS)).join("")
  return { next, int, bool, pick, maybe, str }
}
type Rng = ReturnType<typeof rng>

function genMod(r: Rng): LinkMod {
  if (r.int(0, 4) === 0) {
    return {
      uniqueName: "/riven",
      polarity: r.pick(POLARITIES),
      baseDrain: r.int(0, 18),
      rank: r.int(0, 8),
      rivenStats: {
        positives: Array.from({ length: r.int(1, 3) }, () => ({
          stat: r.str(),
          value: r.int(1, 3000) / 10,
        })),
        negatives: Array.from({ length: r.int(0, 1) }, () => ({
          stat: r.str(),
          value: -r.int(1, 1000) / 10,
        })),
        ...(r.bool() ? { checkedAgainstRanges: true } : {}),
      },
    }
  }
  return {
    uniqueName: `/Lotus/Upgrades/Mods/${r.str()}`,
    rank: r.int(0, 10),
  }
}

function genSlot(r: Rng): ModSlot {
  const slot: ModSlot = {}
  const forma = r.maybe(() => r.pick(POLARITIES))
  if (forma) slot.formaPolarity = forma
  const mod = r.maybe(() => genMod(r))
  if (mod) slot.mod = mod
  return slot
}

function genShard(r: Rng): PlacedShard | null {
  if (r.bool()) return null
  const color = r.pick(SHARD_COLORS)
  return { color, stat: r.pick(SHARD_STATS[color]).name, tauforged: r.bool() }
}

function genVariant(r: Rng, i: number): BuildVariant {
  const v: BuildVariant = {
    id: `v${i}`,
    label: r.str(),
    auraSlots: Array.from({ length: r.int(0, 2) }, () => genSlot(r)),
    exilusSlot: r.maybe(() => genSlot(r)),
    stanceSlot: r.maybe(() => genSlot(r)),
    normalSlots: Array.from({ length: r.int(0, 12) }, () => genSlot(r)),
    arcaneSlots: Array.from({ length: r.int(0, 3) }, () =>
      r.bool() ? null : { uniqueName: r.str(), rank: r.int(0, 5) },
    ),
    shardSlots: Array.from({ length: 5 }, () => genShard(r)),
  }
  const enabled = r.maybe(() => r.bool())
  if (enabled !== undefined) v.incarnonEnabled = enabled
  const perks = r.maybe(() =>
    Array.from({ length: r.int(1, 5) }, () => (r.bool() ? null : r.str())),
  )
  if (perks) v.incarnonPerks = perks
  // What the editor stores: a prebuilt Amp or modular `prism-scaffold-brace`
  // (its "custom" option is a picker state, never saved).
  const amp = r.maybe(() =>
    r.bool()
      ? r.pick(["mote-amp", "sirocco"])
      : `${r.int(1, 7)}-${r.int(1, 7)}-${r.int(1, 7)}`,
  )
  if (amp) v.operatorAmp = amp
  const school = r.maybe(() => r.pick(FOCUS_SCHOOLS).value)
  if (school) v.focusSchool = school
  const dc = r.maybe(() => r.pick(["archwing", "atmospheric"] as const))
  if (dc) v.deploymentContext = dc
  const gs = r.maybe(r.str)
  if (gs) v.guideSummary = gs
  const gd = r.maybe(r.str)
  if (gd) v.guideDescription = gd
  const fi = r.maybe(() => r.int(0, 2))
  if (fi !== undefined) v.formIndex = fi
  return v
}

function genDoc(r: Rng): { doc: BuildDoc; activeIndex: number } {
  const variants = Array.from({ length: r.int(1, MAX_VARIANTS) }, (_, i) =>
    genVariant(r, i),
  )
  const doc: BuildDoc = {
    itemUniqueName: `/Lotus/${r.str()}`,
    itemCategory: r.pick(["warframes", "primary", "melee"] as const),
    hasReactor: r.bool(),
    variants,
  }
  const helminth = r.maybe(() => ({
    slotIndex: r.int(0, 3),
    ability: {
      uniqueName: r.str(),
      name: r.str(),
      source: r.str(),
      imageName: r.maybe(r.str),
      description: r.maybe(r.str),
    },
  }))
  if (helminth) doc.helminthAbility = helminth
  const zaw = r.maybe(() => ({ grip: r.str(), link: r.str() }))
  if (zaw) doc.zawComponents = zaw
  const kitgun = r.maybe(() => ({ grip: r.str(), loader: r.str() }))
  if (kitgun) doc.kitgunComponents = kitgun
  const lb = r.maybe(() => r.pick(LICH_BONUS_ELEMENTS))
  if (lb) doc.lichBonusElement = lb
  const name = r.maybe(r.str)
  if (name) doc.buildName = name
  return { doc, activeIndex: r.int(0, variants.length - 1) }
}

/** What a link keeps of `doc`: values equal to their default are left out to
 *  keep the URL short. */
function linked(doc: BuildDoc, activeIndex: number): BuildDoc {
  // A lone variant on the primary form uses the short v1 link, which has no
  // room for a variant's id, label or guide.
  const v1 = doc.variants.length === 1 && !doc.variants[0].formIndex
  const filled = (s: ModSlot | undefined) =>
    s?.mod || s?.formaPolarity ? s : undefined
  return {
    ...doc,
    activeIndex: v1 || activeIndex === 0 ? undefined : activeIndex,
    variants: doc.variants.map((v) => ({
      ...v,
      ...(v1 && {
        id: "v0",
        label: "Main",
        guideSummary: undefined,
        guideDescription: undefined,
      }),
      exilusSlot: filled(v.exilusSlot),
      stanceSlot: filled(v.stanceSlot),
      // Known limit: links drop empty arcane slots, so later arcanes move up.
      // `resolveInitialArcanes` (apps/web) re-sorts them by type on load.
      arcaneSlots: v.arcaneSlots.filter((a) => a !== null),
      shardSlots: v.shardSlots.some(Boolean) ? v.shardSlots : [],
      incarnonPerks: v.incarnonPerks?.some(Boolean)
        ? v.incarnonPerks
        : undefined,
      deploymentContext:
        v.deploymentContext === DEFAULT_DEPLOYMENT_CONTEXT
          ? undefined
          : v.deploymentContext,
      formIndex: v.formIndex || undefined,
    })),
  }
}

describe("build codec properties", () => {
  it("a decoded link holds everything the build did", () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const { doc, activeIndex } = genDoc(rng(seed))
      expect(
        decodeBuildDoc(encodeBuildDoc(doc, activeIndex)),
        `seed ${seed}`,
      ).toEqual(linked(doc, activeIndex))
    }
  })

  it("never throws on a damaged link, and what it returns is safe to load", () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const r = rng(seed)
      const link = encodeBuildDoc(genDoc(r).doc)
      // By code point, so a splice never splits an emoji's surrogate pair.
      const json = Array.from(decodeURIComponent(atob(link)))
      // Damage the JSON (keeps it parseable often enough to reach the decoder)
      // and the base64 itself.
      const at = r.int(0, json.length - 1)
      const junk = r.pick(['"', "1", "null", "[]", "{}", "-", "x", ""])
      const damaged = [
        btoa(
          encodeURIComponent(
            [...json.slice(0, at), junk, ...json.slice(at + 1)].join(""),
          ),
        ),
        link.slice(0, r.int(0, link.length)),
        btoa(
          encodeURIComponent(JSON.stringify({ v: r.int(1, 2), vs: [junk] })),
        ),
        // Every rank (mods and arcanes) swapped for a value of the wrong type.
        btoa(
          encodeURIComponent(
            json
              .join("")
              .replace(
                /"r":\d+/g,
                `"r":${r.pick(['"x"', "{}", "[]", "true"])}`,
              ),
          ),
        ),
      ]
      for (const d of damaged) {
        const doc = decodeBuildDoc(d)
        if (!doc) continue
        expect(doc.variants.length, `seed ${seed}`).toBeGreaterThan(0)
        for (const v of doc.variants) {
          const mods = [
            ...v.normalSlots,
            ...v.auraSlots,
            v.exilusSlot,
            v.stanceSlot,
          ].flatMap((s) => (s?.mod ? [s.mod] : []))
          for (const m of mods) {
            expect(
              Number.isInteger(m.rank),
              `seed ${seed}: rank ${m.rank}`,
            ).toBe(true)
            expect(m.rank).toBeGreaterThanOrEqual(0)
            expect(m.rank).toBeLessThanOrEqual(10)
          }
          for (const a of v.arcaneSlots) {
            if (!a) continue
            expect(
              Number.isInteger(a.rank),
              `seed ${seed}: arcane ${a.rank}`,
            ).toBe(true)
            expect(a.rank).toBeGreaterThanOrEqual(0)
            expect(a.rank).toBeLessThanOrEqual(5)
          }
        }
        if (doc.activeIndex !== undefined)
          expect(doc.activeIndex).toBeLessThan(doc.variants.length)
      }
    }
  })
})
