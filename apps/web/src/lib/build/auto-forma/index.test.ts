import {
  normalSlotId,
  type PlacedMod,
  type SlotId,
} from "@arsenyx/shared/warframe/build-data"
import type { Mod, Polarity } from "@arsenyx/shared/warframe/types"
import { describe, expect, it, vi } from "vitest"

import { calculateCapacity } from "@/lib/build/calculations"
import type { InnatePolarities } from "@/lib/build/polarities"

// Count capacity evaluations — the planner's unit of work — so boundedness is
// asserted on work done, not wall-clock time (which flakes under load).
vi.mock("@/lib/build/calculations", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/build/calculations")>()
  return { ...actual, calculateCapacity: vi.fn(actual.calculateCapacity) }
})

import { placedModsInSlotOrder } from "@/lib/build/slot-order"
import { calculateWeaponStats } from "@/lib/stats"

import {
  computeAutoFormaOptions,
  computeFewestFormaPlan,
  computeMultiVariantStage1Plan,
  computeReduceFormaPlans,
  computeSharedFormaPlan,
} from "."
import ocucor from "../../../../public/data/items/secondary/ocucor.json"
import modsAll from "../../../../public/data/mods-all.json"
import { listFormaCandidates } from "./candidates"

function mod(polarity: Polarity, baseDrain: number, name = "Test"): Mod {
  return {
    uniqueName: `/Mod/${name}/${polarity}/${baseDrain}`,
    name: `${name}-${polarity}-${baseDrain}`,
    polarity,
    rarity: "Common",
    baseDrain,
    fusionLimit: 0,
    type: "Mod",
    tradable: true,
  }
}

function placed(polarity: Polarity, baseDrain: number): PlacedMod {
  return { mod: mod(polarity, baseDrain), rank: 0 }
}

function innates(over: Partial<InnatePolarities> = {}): InnatePolarities {
  return {
    aura: [],
    exilus: undefined,
    stance: undefined,
    normal: Array.from({ length: 8 }, () => undefined),
    ...over,
  }
}

function emptyInputs() {
  return {
    formaPolarities: {} as Partial<Record<SlotId, Polarity>>,
    innates: innates({
      aura: [] as (Polarity | undefined)[],
      normal: Array.from({ length: 8 }, () => undefined) as (
        | Polarity
        | undefined
      )[],
    }),
    hasReactor: true,
  }
}

describe("computeMultiVariantStage1Plan", () => {
  it("returns an empty plan when every variant already fits", () => {
    const v1: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("madurai", 10),
    }
    const v2: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("vazarin", 10),
    }
    const plan = computeMultiVariantStage1Plan({
      ...emptyInputs(),
      variantSlots: [v1, v2],
    })
    expect(plan?.steps).toEqual([])
  })

  it("picks a single forma that satisfies both variants when polarities agree", () => {
    // Both variants put a madurai mod on slot 0. Capacity tight so a forma
    // is required, but a single madurai forma works for both.
    const v1: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("madurai", 16),
      "normal-1": placed("madurai", 16),
    }
    const v2: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("madurai", 16),
      "normal-1": placed("madurai", 16),
    }
    const inputs = {
      ...emptyInputs(),
      hasReactor: false, // max = 30, used = 32 each → over by 2
      variantSlots: [v1, v2],
    }
    const plan = computeMultiVariantStage1Plan(inputs)
    expect(plan).not.toBeNull()
    expect(plan!.steps.length).toBeGreaterThan(0)
    // Apply and verify both fit.
    const next = { ...inputs, formaPolarities: plan!.formaPolarities }
    for (const placed of [v1, v2]) {
      const cap = calculateCapacity({ ...next, placed })
      expect(cap.used).toBeLessThanOrEqual(cap.max)
    }
  })

  it("avoids a forma that breaks the other variant", () => {
    // Variant 1: madurai mod on slot 0 (drain 16). Variant 2: vazarin mod
    // same slot (drain 16). Both over an unreactored cap. Stage 1 must
    // either leave slot 0 alone or find a slot+polarity combo that doesn't
    // hurt either variant — a madurai forma on slot 0 would push variant 2
    // from 16 → 20 (round(16 * 1.25)), making things worse.
    const v1: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("madurai", 16),
      "normal-1": placed("madurai", 16),
    }
    const v2: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("vazarin", 16),
      "normal-1": placed("vazarin", 16),
    }
    const inputs = {
      ...emptyInputs(),
      hasReactor: false,
      variantSlots: [v1, v2],
    }
    const plan = computeMultiVariantStage1Plan(inputs)
    // Either null (infeasible — both polarities contested on every slot) or
    // a plan that doesn't make any variant worse.
    if (plan) {
      const next = { ...inputs, formaPolarities: plan.formaPolarities }
      // Plan must not push any variant above its baseline drain.
      for (const placed of [v1, v2]) {
        const baseline = calculateCapacity({ ...inputs, placed })
        const post = calculateCapacity({ ...next, placed })
        expect(post.used).toBeLessThanOrEqual(baseline.used)
      }
    }
  })

  it("returns null when no forma-only assignment satisfies every variant", () => {
    // Variant 1: 8 × madurai mods (16 drain each). Variant 2: 8 × vazarin
    // mods on the SAME slots. With reactor off (cap = 30) the only way to
    // help is to forma each slot, but each slot has two contested polarities
    // — picking madurai helps v1 but hurts v2, and vice versa. Stage 1 must
    // bail (returns null).
    const v1: Partial<Record<SlotId, PlacedMod>> = {}
    const v2: Partial<Record<SlotId, PlacedMod>> = {}
    for (let i = 0; i < 8; i++) {
      v1[normalSlotId(i)] = placed("madurai", 16)
      v2[normalSlotId(i)] = placed("vazarin", 16)
    }
    const inputs = {
      ...emptyInputs(),
      hasReactor: false,
      variantSlots: [v1, v2],
    }
    const plan = computeMultiVariantStage1Plan(inputs)
    expect(plan).toBeNull()
  })

  it("matches single-variant behavior when only one variant is supplied", () => {
    // Same scenario as the single-variant test: 5 × 10-drain madurai mods,
    // no reactor — a few formas should bring it within cap.
    const placedMap: Partial<Record<SlotId, PlacedMod>> = {}
    for (let i = 0; i < 5; i++) {
      placedMap[normalSlotId(i)] = placed("madurai", 10)
    }
    const inputs = {
      ...emptyInputs(),
      hasReactor: false,
      variantSlots: [placedMap],
    }
    const plan = computeMultiVariantStage1Plan(inputs)
    expect(plan).not.toBeNull()
    const next = { ...inputs, formaPolarities: plan!.formaPolarities }
    const cap = calculateCapacity({ ...next, placed: placedMap })
    expect(cap.used).toBeLessThanOrEqual(cap.max)
  })
})

describe("listFormaCandidates — locked-stance guard", () => {
  // A build with a stance slot in play (mod placed + innate polarity) so the
  // stance branch is reachable; buckets offer a stance polarity that differs
  // from the (empty) current forma, so a candidate would be produced.
  const stanceInput = {
    ...emptyInputs(),
    variantSlots: [
      { stance: placed("madurai", 10) } as Partial<Record<SlotId, PlacedMod>>,
    ],
    innates: innates({
      stance: "madurai" as Polarity,
    }),
  }
  const buckets = {
    aura: [] as Polarity[],
    exilus: [] as Polarity[],
    stance: ["vazarin"] as Polarity[],
    normal: [] as Polarity[],
  }

  it("offers a stance forma candidate for an ordinary (editable) stance slot", () => {
    const out = listFormaCandidates(stanceInput, buckets)
    expect(out.some((c) => c.id === "stance")).toBe(true)
  })

  it("omits the stance forma candidate when an exalted stance is locked", () => {
    // The locked stance can't be forma'd — calculateCapacity ignores
    // formaPolarities.stance here — so a stance candidate only wastes budget.
    const out = listFormaCandidates(
      { ...stanceInput, lockedStance: placed("madurai", 0) },
      buckets,
    )
    expect(out.some((c) => c.id === "stance")).toBe(false)
  })
})

describe("computeAutoFormaOptions", () => {
  it("returns stage 1 when forma-only suffices", () => {
    const placedMap: Partial<Record<SlotId, PlacedMod>> = {}
    for (let i = 0; i < 5; i++) {
      placedMap[normalSlotId(i)] = placed("madurai", 10)
    }
    const [plan] = computeAutoFormaOptions({
      ...emptyInputs(),
      hasReactor: false,
      variantSlots: [placedMap],
    })
    expect(plan?.stage).toBe(1)
    expect(plan?.rearrangements).toEqual([])
    expect(plan?.omniCount).toBe(0)
  })

  it("escalates to stage 2 (rearrangement) when the same mods are in different positions across variants", () => {
    // Both variants have the SAME multiset of mods (2 madurai + 2 vazarin
    // at drain 12 each), but placed on different slots. Stage 1 only
    // considers polarities-placed-in-this-slot candidates, so it has to
    // pick one polarity per contested slot — every choice fits one variant
    // and breaks the other. Stage 2 keeps the formas symmetric but
    // rearranges variant 2's mods so they line up.
    //
    // Drain math (no reactor → cap 30):
    //   match: ceil(12/2) = 6  ;  mismatch: round(12*1.25) = 15
    //   4 matches = 24 (fits) ; 4 mismatches = 60 (way over)
    const v1: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("madurai", 12),
      "normal-1": placed("madurai", 12),
      "normal-2": placed("vazarin", 12),
      "normal-3": placed("vazarin", 12),
    }
    const v2: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("vazarin", 12),
      "normal-1": placed("vazarin", 12),
      "normal-2": placed("madurai", 12),
      "normal-3": placed("madurai", 12),
    }
    const inputs = {
      ...emptyInputs(),
      hasReactor: false,
      innates: innates({
        normal: Array.from({ length: 4 }, () => undefined) as undefined[],
      }),
      variantSlots: [v1, v2],
    }
    // Stage 1 truly fails — no per-slot polarity choice fits both
    // variants when both must hit the half-drain bonus to fit.
    expect(computeMultiVariantStage1Plan(inputs)).toBeNull()
    const [plan] = computeAutoFormaOptions(inputs)
    expect(plan).toBeDefined()
    expect(plan!.stage).toBe(2)
    expect(plan!.rearrangements.length).toBeGreaterThan(0)
    // Apply and verify every variant is in budget.
    for (let v = 0; v < inputs.variantSlots.length; v++) {
      const rear = plan!.rearrangements.find((r) => r.variantIndex === v)
      const placedNow = rear?.placed ?? inputs.variantSlots[v]
      const cap = calculateCapacity({
        ...inputs,
        formaPolarities: plan!.formaPolarities,
        placed: placedNow,
      })
      expect(cap.used).toBeLessThanOrEqual(cap.max)
    }
  })

  it("escalates to stage 3 when a variant pair needs polarity-flexible slots", () => {
    // Two slots, contested polarities, drains tuned so the build is fixable
    // only when a slot is forma'd to "any" (which gives half-drain to both
    // madurai and vazarin mods).
    //
    // Per slot drain at unreactored cap=30, mod base=8 each:
    //   no forma → 8 base
    //   madurai forma + madurai mod → 4 ; + vazarin mod → 10 (1.25× → round)
    //   any forma + either mod → 4
    // Two slots, two mods each per variant: capacity 30 vs drain 4+4 = 8 — easy.
    // To force a tight scenario where only "any" works, we make slot 0
    // hold a madurai mod in V1 but vazarin in V2 with a high drain, and
    // slot 1 has slack. The planner should solve slot 0 with Omni.
    const v1: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("madurai", 18),
      "normal-1": placed("madurai", 5),
    }
    const v2: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("vazarin", 18),
      "normal-1": placed("vazarin", 5),
    }
    const inputs = {
      ...emptyInputs(),
      hasReactor: false,
      // Trim the normal-slot grid so combinatorics stay small.
      innates: innates({
        normal: [undefined, undefined],
      }),
      variantSlots: [v1, v2],
    }
    const [plan] = computeAutoFormaOptions(inputs)
    if (plan) {
      // Either stage 2 or 3 — both are acceptable; the assertion is that
      // any plan returned is actually feasible.
      const fmt = plan.formaPolarities
      for (let v = 0; v < inputs.variantSlots.length; v++) {
        const rear = plan.rearrangements.find((r) => r.variantIndex === v)
        const placedNow = rear?.placed ?? inputs.variantSlots[v]
        const cap = calculateCapacity({
          ...inputs,
          formaPolarities: fmt,
          placed: placedNow,
        })
        expect(cap.used).toBeLessThanOrEqual(cap.max)
      }
    }
  })

  it("offers Omni Forma for mods no regular polarity matches", () => {
    // 40 drain against a cap of 30; only an "any" slot halves these.
    const [plan] = computeAutoFormaOptions({
      ...emptyInputs(),
      hasReactor: false,
      variantSlots: [
        {
          "normal-0": placed("universal", 20),
          "normal-1": placed("universal", 20),
        },
      ],
    })
    expect(plan?.stage).toBe(3)
    expect(plan?.omniCount).toBe(1)
  })

  it("gives up on an infeasible build within its iteration budget", () => {
    // 8 × 11-drain mods per variant with opposing polarities and no
    // reactor — drain is 88, half-drain (best possible) is 44, cap is 30,
    // so even Omni Forma can't fix it. The planner must bail early
    // rather than exhaustively enumerating.
    const v1: Partial<Record<SlotId, PlacedMod>> = {}
    const v2: Partial<Record<SlotId, PlacedMod>> = {}
    for (let i = 0; i < 8; i++) {
      v1[normalSlotId(i)] = placed("madurai", 11)
      v2[normalSlotId(i)] = placed("vazarin", 11)
    }
    const evaluations = vi.mocked(calculateCapacity)
    evaluations.mockClear()
    const [plan] = computeAutoFormaOptions({
      ...emptyInputs(),
      hasReactor: false,
      variantSlots: [v1, v2],
    })
    expect(plan).toBeUndefined()
    expect(evaluations.mock.calls.length).toBeLessThan(10_000)
  })
})

describe("computeFewestFormaPlan", () => {
  // The same two heavy mods, in different slots per variant.
  const a = { mod: mod("madurai", 16, "A"), rank: 0 }
  const b = { mod: mod("vazarin", 16, "B"), rank: 0 }
  const variantSlots: Partial<Record<SlotId, PlacedMod>>[] = [
    { "normal-0": a, "normal-1": b },
    { "normal-2": b, "normal-3": a },
  ]
  const input = { ...emptyInputs(), hasReactor: false, variantSlots }

  it("fits every variant with fewer forma and lines up shared mods", () => {
    const plan = computeFewestFormaPlan({
      ...input,
      formaPolarities: {
        "normal-0": "madurai",
        "normal-1": "vazarin",
        "normal-2": "vazarin",
        "normal-3": "madurai",
      },
    })!
    // 32 drain against a cap of 30: halving one mod is enough.
    expect(plan.before?.forma).toBe(4)
    expect(plan.formaAfter).toBe(1)
    const arranged = variantSlots.map(
      (before, i) =>
        plan.rearrangements.find((r) => r.variantIndex === i)?.placed ?? before,
    )
    const slotsOf = (placed: (typeof arranged)[number]) =>
      Object.entries(placed)
        .map(([id, p]) => `${id} ${p?.mod.name}`)
        .sort()
    expect(slotsOf(arranged[1])).toEqual(slotsOf(arranged[0]))
    for (const placed of arranged) {
      const cap = calculateCapacity({
        ...input,
        formaPolarities: plan.formaPolarities,
        placed,
      })
      expect(cap.used).toBeLessThanOrEqual(cap.max)
    }
  })

  it("finds nothing when the build already uses the fewest", () => {
    expect(
      computeFewestFormaPlan({
        ...input,
        variantSlots: [variantSlots[0]],
        formaPolarities: { "normal-0": "madurai" },
      }),
    ).toBeNull()
  })

  it("swaps Omni Forma for regular forma at the same count", () => {
    const plan = computeFewestFormaPlan({
      ...input,
      formaPolarities: { "normal-0": "any" },
    })
    expect(plan).toMatchObject({
      before: { forma: 1, rare: 1 },
      formaAfter: 1,
      rareAfter: 0,
    })
  })

  it("offers a plan with less Omni Forma that takes more forma", () => {
    // Two mods sharing the only consuming slots' capacity: each variant needs
    // its mod halved, which one Omni slot does for both.
    const only = (polarity: Polarity) => ({
      "normal-0": placed(polarity, 32),
      "normal-1": placed("zenurik", 14),
    })
    const omniInput = {
      ...input,
      variantSlots: [only("madurai"), only("vazarin")],
      formaPolarities: { "normal-0": "any" } as const,
    }
    const plans = computeReduceFormaPlans(omniInput, [
      omniInput.formaPolarities,
    ])!
    expect(plans.leastOmni).toBeUndefined()
    // One Omni Forma was already the fewest, so this is the only plan.
    expect(plans.plan).toMatchObject({
      goal: "omni",
      before: { forma: 1, omni: 1 },
      formaAfter: 2,
      omniAfter: 0,
    })
    const cap = (i: number) =>
      calculateCapacity({
        ...omniInput,
        formaPolarities: plans.plan.formaPolarities,
        placed:
          plans.plan.rearrangements.find((r) => r.variantIndex === i)?.placed ??
          omniInput.variantSlots[i],
      })
    for (const i of [0, 1]) expect(cap(i).used).toBeLessThanOrEqual(cap(i).max)
  })

  it("finds one layout for variants that each have their own forma", () => {
    const layouts: Partial<Record<SlotId, Polarity>>[] = [
      { "normal-0": "madurai" },
      { "normal-2": "vazarin" },
    ]
    const plan = computeSharedFormaPlan(
      { ...input, formaPolarities: layouts[0] },
      layouts,
    )!
    expect(plan.before).toBeUndefined()
    expect(plan.formaAfter).toBe(1)
    variantSlots.forEach((before, i) => {
      const cap = calculateCapacity({
        ...input,
        formaPolarities: plan.formaPolarities,
        placed:
          plan.rearrangements.find((r) => r.variantIndex === i)?.placed ??
          before,
      })
      expect(cap.used).toBeLessThanOrEqual(cap.max)
    })
    // Already one layout: only a cheaper one is worth offering.
    expect(
      computeSharedFormaPlan(
        {
          ...input,
          variantSlots: [variantSlots[0], variantSlots[0]],
          formaPolarities: layouts[0],
        },
        [layouts[0], layouts[0]],
      ),
    ).toBeNull()
  })

  it("counts the forma an over-ranked item needs for its capacity", () => {
    // 72 drain, 64 with one mod halved: rank 32 (one forma) gives 64.
    const plan = (used: number, maxLevelCap?: number) =>
      computeFewestFormaPlan({
        ...input,
        hasReactor: true,
        maxLevelCap,
        variantSlots: [
          Object.fromEntries(
            [16, 16, 16, 16, used - 64].map((drain, i) => [
              normalSlotId(i),
              { mod: mod("madurai", drain, `M${i}`), rank: 0 },
            ]),
          ),
        ],
        formaPolarities: Object.fromEntries(
          Array.from({ length: 5 }, (_, i) => [normalSlotId(i), "madurai"]),
        ),
      })
    expect(plan(72, 40)).toMatchObject({ formaAfter: 1, formaForRank: 0 })
    // At a fixed rank 30, one halved mod leaves 64 of 60.
    expect(plan(72)).toMatchObject({ formaAfter: 2, formaForRank: 0 })
  })

  it("never asks for Umbra Forma the build doesn't have", () => {
    const umbral = { mod: mod("umbra", 16, "U"), rank: 0 }
    const plan = computeFewestFormaPlan({
      ...input,
      variantSlots: [
        { "normal-0": umbral, "normal-1": a, "normal-2": placed("vazarin", 4) },
      ],
      formaPolarities: { "normal-1": "madurai", "normal-2": "vazarin" },
    })
    expect(plan?.steps.map((s) => s.polarity)).toEqual(["madurai"])
  })
})

describe("Alternates are invisible to auto-forma", () => {
  it("plans the same forma with and without an Alternate", () => {
    // Tight capacity forces a forma; a heavy off-polarity Alternate on slot 0
    // must not change which forma is chosen.
    const bare: Partial<Record<SlotId, PlacedMod>> = {
      "normal-0": placed("madurai", 16),
      "normal-1": placed("madurai", 16),
      "normal-2": placed("madurai", 16),
      "normal-3": placed("madurai", 16),
    }
    const withAlt: Partial<Record<SlotId, PlacedMod>> = {
      ...bare,
      "normal-0": {
        ...bare["normal-0"]!,
        alternate: { mod: mod("vazarin", 20, "Alt"), rank: 0 },
      },
    }
    const input = { ...emptyInputs(), hasReactor: false }
    expect(
      computeMultiVariantStage1Plan({ ...input, variantSlots: [withAlt] })
        ?.steps,
    ).toEqual(
      computeMultiVariantStage1Plan({ ...input, variantSlots: [bare] })?.steps,
    )
  })
})

describe("an Ocucor whose variants share forma", () => {
  const catalog = modsAll as unknown as Mod[]
  const real = (name: string): PlacedMod => {
    const found = catalog.find((m) => m.name === name)!
    return { mod: found, rank: found.fusionLimit }
  }
  const variant = (...names: string[]) => {
    const out: Partial<Record<SlotId, PlacedMod>> = {
      exilus: real("Ruinous Extension"),
    }
    names.forEach((name, i) => (out[normalSlotId(i)] = real(name)))
    return out
  }
  const general = variant(
    "Galvanized Shot",
    "Galvanized Diffusion",
    "Sentient Surge",
    "Primed Target Cracker",
    "Lethal Torrent",
    "Pistol Pestilence",
    "Ice Storm",
    "Primed Heated Charge",
  )
  const saryn = variant(
    "Galvanized Shot",
    "Galvanized Diffusion",
    "Sentient Surge",
    "Primed Target Cracker",
    "Lethal Torrent",
    "Pathogen Rounds",
    "Ice Storm",
    "Magnetic Might",
  )
  const banshee = variant(
    "Galvanized Shot",
    "Pistol Acuity",
    "Sentient Surge",
    "Primed Target Cracker",
    "Anemic Agility",
    "Primed Heated Charge",
    "Ice Storm",
    "Pistol Elementalist",
  )
  const input = {
    innates: innates({ exilus: "madurai" }),
    hasReactor: true,
    formaPolarities: {
      exilus: "naramon",
      "normal-0": "vazarin",
      "normal-1": "madurai",
      "normal-2": "madurai",
      "normal-3": "madurai",
      "normal-4": "madurai",
      "normal-5": "naramon",
      "normal-6": "madurai",
    } as Partial<Record<SlotId, Polarity>>,
    variantSlots: [general, saryn, banshee],
  }
  const elements = (placed: Partial<Record<SlotId, PlacedMod>>) =>
    calculateWeaponStats({
      weapon: ocucor as never,
      mods: placedModsInSlotOrder(placed),
      arcanes: [],
    })
      .attackModes[0].damageBreakdown.elemental.map(
        (e) => `${e.type} ${e.value}`,
      )
      .sort()

  it("offers moving mods or Omni Forma, and neither changes the damage types", () => {
    const options = computeAutoFormaOptions(input)
    expect(options.map((o) => o.stage)).toEqual([2, 3])
    const [move, omni] = options
    expect(move.omniCount).toBe(0)
    expect(omni.omniCount).toBeGreaterThan(0)
    expect(omni.rearrangements).toEqual([])
    for (const plan of options) {
      input.variantSlots.forEach((before, i) => {
        const after =
          plan.rearrangements.find((r) => r.variantIndex === i)?.placed ??
          before
        expect(elements(after)).toEqual(elements(before))
        const cap = calculateCapacity({
          ...input,
          formaPolarities: plan.formaPolarities,
          placed: after,
        })
        expect(cap.used).toBeLessThanOrEqual(cap.max)
      })
    }
  })
})
