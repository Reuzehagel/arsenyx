import { describe, expect, it } from "vitest"

import { diffBuildData, mergeChanges, type BuildChange } from "./build-diff"

const mod = (name: string, rank = 5) => ({ mod: { name }, rank })

/** Minimal persisted document with one named variant. */
function doc(
  variant: Record<string, unknown>,
  top: Record<string, unknown> = {},
) {
  return {
    hasReactor: true,
    ...top,
    variants: [{ id: "v1", label: "Steel Path", ...variant }],
  }
}

const labels = (cs: BuildChange[]) => cs.map((c) => `${c.op} ${c.label}`)

describe("diffBuildData", () => {
  it("reports a mod swap as a remove and an add", () => {
    const before = doc({ slots: { n0: mod("Reach") } })
    const after = doc({ slots: { n0: mod("Pressure Point") } })
    expect(labels(diffBuildData(before, after))).toEqual([
      "remove Reach",
      "add Pressure Point",
    ])
  })

  it("scopes changes to the variant label", () => {
    const before = doc({ slots: { n0: mod("Reach") } })
    const after = doc({ slots: { n0: mod("Pressure Point") } })
    expect(diffBuildData(before, after)[0].scope).toBe("Steel Path")
  })

  it("reports a rank change as a modify, not a swap", () => {
    const before = doc({ slots: { n0: mod("Blind Rage", 6) } })
    const after = doc({ slots: { n0: mod("Blind Rage", 4) } })
    expect(diffBuildData(before, after)).toEqual([
      {
        op: "modify",
        scope: "Steel Path",
        label: "Blind Rage",
        detail: "rank 6 → 4",
      },
    ])
  })

  it("reports arcane swaps and rank changes from saved { arcane, rank } entries", () => {
    const arc = (name: string, rank = 5) => ({ arcane: { name }, rank })
    const before = doc({
      arcanes: [arc("Arcane Energize"), arc("Molt Augmented")],
    })
    const after = doc({
      arcanes: [arc("Arcane Energize", 3), arc("Arcane Avenger"), null],
    })
    expect(labels(diffBuildData(before, after))).toEqual(
      expect.arrayContaining([
        "remove Molt Augmented",
        "add Arcane Avenger",
        "modify Arcane Energize",
      ]),
    )
  })

  it("ignores a mod moved between slots", () => {
    const before = doc({ slots: { n0: mod("Reach"), n1: mod("Fury") } })
    const after = doc({ slots: { n1: mod("Reach"), n2: mod("Fury") } })
    expect(diffBuildData(before, after)).toEqual([
      { op: "info", label: "No loadout changes" },
    ])
  })

  it("collapses a newly added variant instead of listing every slot", () => {
    const before = doc({ slots: { n0: mod("Reach") } })
    const after = {
      hasReactor: true,
      variants: [
        { id: "v1", label: "Steel Path", slots: { n0: mod("Reach") } },
        {
          id: "v2",
          label: "Exterminate",
          slots: { n0: mod("Serration"), n1: mod("Split Chamber") },
        },
      ],
    }
    expect(diffBuildData(before, after)).toEqual([
      {
        op: "add",
        scope: "Exterminate",
        label: "Variant added",
        detail: "2 mods",
      },
    ])
  })

  // The editor's Duplicate inserts the copy at activeIndex + 1, so the new
  // variant lands ahead of existing ones. Matching by position here would diff
  // the copy against whatever it displaced.
  it("collapses a variant inserted ahead of an existing one", () => {
    const before = {
      variants: [
        { id: "v1", label: "A", slots: { n0: mod("Reach") } },
        { id: "v2", label: "B", slots: { n0: mod("Fury") } },
      ],
    }
    const after = {
      variants: [
        { id: "v1", label: "A", slots: { n0: mod("Reach") } },
        { id: "v3", label: "A (copy)", slots: { n0: mod("Reach") } },
        { id: "v2", label: "B", slots: { n0: mod("Fury") } },
      ],
    }
    expect(diffBuildData(before, after)).toEqual([
      {
        op: "add",
        scope: "A (copy)",
        label: "Variant added",
        detail: "1 mods",
      },
    ])
  })

  it("reports a variant swapped out in one save as one removal and one add", () => {
    const before = {
      variants: [
        { id: "v1", label: "A", slots: {} },
        { id: "v2", label: "B", slots: { n0: mod("Fury") } },
      ],
    }
    const after = {
      variants: [
        { id: "v1", label: "A", slots: {} },
        { id: "v3", label: "C", slots: { n0: mod("Serration") } },
      ],
    }
    expect(labels(diffBuildData(before, after))).toEqual([
      "add Variant added",
      "remove Variant removed",
    ])
  })

  it("keeps matching by position for documents whose variants have no ids", () => {
    const before = { slots: { n0: mod("Reach") } }
    const after = { variants: [{ label: "Steel Path", slots: {} }] }
    expect(labels(diffBuildData(before, after))).toEqual(["remove Reach"])
  })

  it("cancels duplicate placements of one name against each other", () => {
    const dupes = { n0: mod("Reach"), n1: mod("Reach") }
    expect(diffBuildData(doc({ slots: dupes }), doc({ slots: dupes }))).toEqual(
      [{ op: "info", label: "No loadout changes" }],
    )
  })

  it("reports a removed variant", () => {
    const before = {
      variants: [
        { id: "v1", label: "A", slots: {} },
        { id: "v2", label: "B", slots: {} },
      ],
    }
    const after = { variants: [{ id: "v1", label: "A", slots: {} }] }
    expect(diffBuildData(before, after)).toEqual([
      { op: "remove", scope: "B", label: "Variant removed" },
    ])
  })

  it("describes shard and helminth edits in prose", () => {
    const before = doc({
      shards: [{ color: "crimson", stat: "str", tauforged: false }, null],
      helminth: { 1: { name: "Roar" } },
    })
    const after = doc({
      shards: [{ color: "crimson", stat: "duration", tauforged: true }, null],
      helminth: { 1: { name: "Xata's Whisper" } },
    })
    expect(diffBuildData(before, after)).toEqual([
      {
        op: "modify",
        scope: "Steel Path",
        label: "Archon Shards",
        detail: "1 of 2 changed",
      },
      {
        op: "modify",
        scope: "Steel Path",
        label: "Helminth",
        detail: "Roar → Xata's Whisper",
      },
    ])
  })

  it("flags a guide-only edit, which no +/- line can describe", () => {
    const before = doc({ slots: {}, guideDescription: "old" })
    const after = doc({ slots: {}, guideDescription: "new" })
    expect(diffBuildData(before, after)).toEqual([
      { op: "info", scope: "Steel Path", label: "Guide updated" },
    ])
  })

  it("returns a single line for a save that changed nothing", () => {
    const same = doc({ slots: { n0: mod("Reach") } })
    expect(diffBuildData(same, structuredClone(same))).toEqual([
      { op: "info", label: "No loadout changes" },
    ])
  })

  it("degrades to one line rather than throwing on unreadable data", () => {
    expect(diffBuildData(null, undefined)).toEqual([
      { op: "info", label: "Updated" },
    ])
    expect(diffBuildData("nonsense", 42)).toEqual([
      { op: "info", label: "Updated" },
    ])
  })

  it("handles legacy documents with no variants array", () => {
    const before = { slots: { n0: mod("Reach") }, hasReactor: true }
    const after = { slots: { n0: mod("Reach") }, hasReactor: false }
    expect(diffBuildData(before, after)).toEqual([
      { op: "modify", label: "Reactor removed", detail: "capacity changed" },
    ])
  })

  it("caps a mass edit", () => {
    const many = (prefix: string) =>
      Object.fromEntries(
        Array.from({ length: 60 }, (_, i) => [`n${i}`, mod(`${prefix}${i}`)]),
      )
    const changes = diffBuildData(
      doc({ slots: many("a") }),
      doc({ slots: many("b") }),
    )
    expect(changes).toHaveLength(41)
    expect(changes.at(-1)).toEqual({
      op: "info",
      label: "…and 80 more changes",
    })
  })

  it("caps stored size when a huge label is stamped onto every change", () => {
    const label = "x".repeat(400_000)
    const slots = Object.fromEntries(
      Array.from({ length: 45 }, (_, i) => [`n${i}`, mod(`m${i}`)]),
    )
    const changes = diffBuildData(
      doc({ label, slots: {} }),
      doc({ label, slots }),
    )
    expect(changes).toHaveLength(41)
    expect(JSON.stringify(changes).length).toBeLessThan(10_000)
  })

  it("reports linked forma once, build-wide", () => {
    const before = doc({}, { formaPolarities: { n0: "madurai" } })
    const after = doc({}, { formaPolarities: { n0: "naramon", n1: "vazarin" } })
    expect(diffBuildData(before, after)).toEqual([
      { op: "modify", label: "Forma", detail: "2 slots changed" },
    ])
  })

  it("reports independent forma per variant", () => {
    const before = doc(
      { formaPolarities: { n0: "madurai" } },
      { variantMode: "independent" },
    )
    const after = doc(
      { formaPolarities: { n0: "naramon" } },
      { variantMode: "independent" },
    )
    expect(diffBuildData(before, after)).toEqual([
      {
        op: "modify",
        label: "Forma",
        detail: "1 slot changed",
        scope: "Steel Path",
      },
    ])
  })

  it.each([
    ["Amp", { operatorAmp: "sirocco" }, "Mote Amp → Sirocco"],
    ["Focus school", { focusSchool: "zenurik" }, "none → Zenurik"],
    ["Deployment", { deploymentContext: "archwing" }, "atmospheric → archwing"],
    ["Form", { formIndex: 1 }, "changed"],
    ["Incarnon", { incarnonPerks: [null, "Perk"] }, "perks changed"],
  ])("reports a %s change", (label, change, detail) => {
    expect(diffBuildData(doc({}), doc(change))).toEqual([
      { op: "modify", scope: "Steel Path", label, detail },
    ])
  })

  it("reports a rerolled riven and a new Alternate", () => {
    const riven = (stat: string, extra = {}) => ({
      n0: {
        mod: {
          name: "Riven Mod",
          rivenStats: { positives: [{ stat, value: 1 }], negatives: [] },
        },
        rank: 8,
        ...extra,
      },
    })
    const before = doc({ slots: riven("Damage") })
    const after = doc({ slots: riven("Zoom", { alternate: mod("Serration") }) })
    expect(diffBuildData(before, after)).toEqual([
      {
        op: "modify",
        scope: "Steel Path",
        label: "Riven Mod",
        detail: "riven changed, alternate Serration",
      },
    ])
  })

  it("ignores the key order the database gives a riven's stats", () => {
    const riven = (positive: object) =>
      doc({
        slots: {
          n0: {
            mod: { name: "R", rivenStats: { positives: [positive] } },
            rank: 8,
          },
        },
      })
    expect(
      diffBuildData(
        riven({ stat: "Zoom", value: 1 }),
        riven({ value: 1, stat: "Zoom" }),
      ),
    ).toEqual([{ op: "info", label: "No loadout changes" }])
  })

  // What the editor fills in when it loads an old build and saves it back.
  it("logs nothing when an old build is re-saved untouched", () => {
    const shard = { color: "azure", stat: "Health", tauforged: false }
    const shards = [shard, null, null, null, null]
    const forma = { "aura-0": "madurai" }
    const variant = (id: string) => ({ id, label: id, slots: {}, arcanes: [] })
    const before = {
      shards: [shard],
      formaPolarities: { aura: "madurai" },
      variants: [variant("a"), variant("b")],
    }
    const saved = {
      shards,
      formaPolarities: forma,
      helminth: {},
      incarnonPerks: [],
      deploymentContext: "atmospheric",
    }
    const after = {
      ...saved,
      hasReactor: true,
      variantMode: "linked",
      variants: before.variants.map((v) => ({ ...v, ...saved })),
    }
    expect(diffBuildData(before, after)).toEqual([
      { op: "info", label: "No loadout changes" },
    ])
    expect(
      diffBuildData({ slots: {} }, { slots: {}, shards: Array(5).fill(null) }),
    ).toEqual([{ op: "info", label: "No loadout changes" }])
  })

  it("never throws on malformed containers", () => {
    const junk = [null, 3, "x", [], [null], ["x"], { a: null }, { a: [3] }]
    for (const key of [
      "slots",
      "arcanes",
      "shards",
      "formaPolarities",
      "helminth",
      "incarnonPerks",
      "formShards",
      "variants",
      "formIndex",
      "variantMode",
    ])
      for (const value of junk)
        for (const bad of [{ [key]: value }, doc({ [key]: value })]) {
          expect(diffBuildData(bad, doc({})).length).toBeGreaterThan(0)
          expect(diffBuildData(doc({}), bad).length).toBeGreaterThan(0)
        }
  })

  const twoVariants = (
    mode: string | undefined,
    second: Record<string, unknown>,
  ) => ({
    ...(mode && { variantMode: mode }),
    formaPolarities: { n0: "madurai" },
    variants: [
      { id: "a", label: "A", formaPolarities: { n0: "madurai" } },
      { id: "b", label: "B", ...second },
    ],
  })

  it("reports a switch to shared and the forma and shards it overwrote", () => {
    const before = twoVariants("independent", {
      formaPolarities: { n0: "naramon" },
      shards: [{ color: "crimson", stat: "x" }],
    })
    const after = twoVariants("linked", {
      formaPolarities: { n0: "madurai" },
    })
    expect(diffBuildData(before, after)).toEqual([
      { op: "modify", label: "Forma & shards", detail: "now shared" },
      {
        op: "modify",
        scope: "B",
        label: "Archon Shards",
        detail: "1 of 1 changed",
      },
      { op: "modify", scope: "B", label: "Forma", detail: "1 slot changed" },
    ])
  })

  it("reports a switch to per variant even when nothing was overwritten", () => {
    const same = { formaPolarities: { n0: "madurai" } }
    expect(
      diffBuildData(
        twoVariants("linked", same),
        twoVariants("independent", same),
      ),
    ).toEqual([
      { op: "modify", label: "Forma & shards", detail: "now per variant" },
    ])
  })

  it("infers the mode of builds saved before it was stored", () => {
    const same = { formaPolarities: { n0: "madurai" } }
    expect(
      diffBuildData(twoVariants(undefined, same), twoVariants("linked", same)),
    ).toEqual([{ op: "info", label: "No loadout changes" }])
    const differ = { formaPolarities: { n0: "naramon" } }
    expect(
      diffBuildData(
        twoVariants(undefined, differ),
        twoVariants("independent", differ),
      ),
    ).toEqual([{ op: "info", label: "No loadout changes" }])
  })
})

it("logs switching between one guide and one per variant", () => {
  expect(diffBuildData(doc({}), doc({}, { guideScope: "build" }))).toEqual([
    { op: "info", label: "Guide updated" },
  ])
})

describe("mergeChanges", () => {
  it("cancels a mod added then removed across a burst", () => {
    expect(
      mergeChanges([
        [{ op: "add", label: "Reach" }],
        [{ op: "remove", label: "Reach" }],
      ]),
    ).toEqual([{ op: "info", label: "No loadout changes" }])
  })

  it("cancels a Variant mode switch undone within the burst", () => {
    const toShared = {
      op: "modify",
      label: "Forma & shards",
      detail: "now shared",
    } as const
    const toPer = { ...toShared, detail: "now per variant" }
    expect(mergeChanges([[toShared], [toPer]])).toEqual([
      { op: "info", label: "No loadout changes" },
    ])
    expect(mergeChanges([[toShared], [toPer], [toShared]])).toEqual([toShared])
  })

  // Each burst is saved step by step, the way the API stores it.
  const NOTHING = [{ op: "info", label: "No loadout changes" }]
  const slots = (...mods: unknown[]) =>
    doc({
      slots: Object.fromEntries(mods.map((m, i) => [`normal-${i}`, m])),
    })
  const burst = (...docs: unknown[]) =>
    mergeChanges(docs.slice(1).map((d, i) => diffBuildData(docs[i], d))).map(
      (c) => ({
        op: c.op,
        label: c.label,
        ...(c.detail && { detail: c.detail }),
      }),
    )

  it("adds up what happened to one mod", () => {
    const add = slots(mod("Serration", 10))
    const lower = slots(mod("Serration", 8))
    expect(burst(slots(), add, lower)).toEqual([
      { op: "add", label: "Serration", detail: "rank 8" },
    ])
    expect(burst(slots(), add, lower, slots())).toEqual(NOTHING)
    expect(burst(add, lower, add)).toEqual(NOTHING)
    expect(burst(add, lower, slots(mod("Serration", 5)))).toEqual([
      { op: "modify", label: "Serration", detail: "rank 10 → 5" },
    ])
    expect(burst(add, lower, slots())).toEqual([
      { op: "remove", label: "Serration", detail: "rank 10" },
    ])
    expect(burst(add, slots(), lower)).toEqual([
      { op: "modify", label: "Serration", detail: "rank 10 → 8" },
    ])
  })

  it("adds up a setting's changes", () => {
    const school = (focusSchool: string) => doc({ focusSchool })
    expect(
      burst(school("zenurik"), school("naramon"), school("zenurik")),
    ).toEqual(NOTHING)
    expect(
      burst(school("zenurik"), school("naramon"), school("unairu")),
    ).toEqual([
      { op: "modify", label: "Focus school", detail: "Zenurik → Unairu" },
    ])
  })

  it("drops a variant that came and went, edits included", () => {
    const two = (...mods: unknown[]) => ({
      variants: [
        { id: "v1", label: "Main" },
        { id: "v2", label: "Extra", slots: { "normal-0": mods[0] } },
      ],
    })
    const one = { variants: [{ id: "v1", label: "Main" }] }
    expect(burst(one, two(), two(mod("Reach")), one)).toEqual(NOTHING)
  })

  describe("a new variant that takes a deleted one's name", () => {
    const main = { id: "v1", label: "Main" }
    const doc = (id?: string, ...mods: unknown[]) => ({
      variants: [
        main,
        ...(id
          ? [{ id, label: "Variant 2", slots: { "normal-0": mods[0] } }]
          : []),
      ],
    })
    const removed = { op: "remove", label: "Variant removed" }
    const added = { op: "add", label: "Variant added" }

    it("leaves the deletion when it came and went", () => {
      expect(
        burst(doc("v2"), doc(), doc("v3"), doc("v3", mod("Reach")), doc()),
      ).toEqual([removed])
    })

    it("leaves both when it stays, swapped in over one save or two", () => {
      expect(burst(doc("v2"), doc(), doc("v3"))).toMatchObject([removed, added])
      expect(burst(doc("v2"), doc("v3"))).toMatchObject([removed, added])
    })

    it("leaves the last one of a burst that adds and swaps it", () => {
      expect(burst(doc(), doc("v2"), doc("v3"))).toMatchObject([added])
    })
  })

  it("drops no-op saves but keeps real ones alongside them", () => {
    expect(
      mergeChanges([
        [{ op: "info", label: "No loadout changes" }],
        [{ op: "add", label: "Serration" }],
        [{ op: "info", label: "No loadout changes" }],
      ]),
    ).toEqual([{ op: "add", label: "Serration" }])
  })

  it("keeps same-label changes in different variants apart", () => {
    const merged = mergeChanges([
      [{ op: "add", scope: "A", label: "Reach" }],
      [{ op: "remove", scope: "B", label: "Reach" }],
    ])
    expect(merged).toHaveLength(2)
  })
})
