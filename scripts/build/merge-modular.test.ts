import { describe, expect, it } from "bun:test"

import { mergeModular } from "./merge-modular"

// Minimal slice of Module:Modular/data + the catalog weapon entries needed to
// exercise damage allocation across attack modes.
const MODULAR = {
  KitgunPrimary: {
    Chamber: {
      Sporelacer: {
        CritChance: 0.21,
        CritMultiplier: 2,
        StatusChance: 0.21,
        Magazine: { High: 11, Med: 9 },
        Damage: {
          Base: { Impact: 21, Toxin: 69 },
          Tremor: { Impact: 127, Toxin: 175 },
        },
        FireRate: { Tremor: 3 },
      },
      Tombfinger: {
        CritChance: 0.24,
        CritMultiplier: 2,
        StatusChance: 0.24,
        Magazine: { High: 23 },
        Damage: { Tremor: { Impact: 69, Radiation: 47 } },
        FireRate: { Tremor: 2.13 },
      },
    },
    Loader: {
      Splat: {
        CritChance: 0.14,
        CritMultiplier: 0.3,
        StatusChance: -0.08,
        Reload: 1.7,
        Magazine: "High",
      },
    },
  },
  KitgunSecondary: {
    Chamber: {
      Catchmoon: {
        CritChance: 0.21,
        CritMultiplier: 2,
        StatusChance: 0.21,
        Magazine: { High: 11, Med: 9 },
        Damage: {
          Gibber: { Heat: 119, Impact: 41 },
          Haymaker: { Heat: 269, Impact: 191 },
        },
        FireRate: { Gibber: 3.17, Haymaker: 1.17 },
      },
    },
    Loader: {},
  },
  Zaw: {
    Strike: {
      Dokrahm: {
        CritChance: 0.18,
        CritMultiplier: 2,
        Damage: { Impact: 46.4, Puncture: 108.1, Slash: 154.5 },
        Multi: { OneHanded: { Base: 1 }, TwoHanded: { Base: 0.93 } },
        Speed: 0.083,
        StatusChance: 0.18,
        Type: { OneHanded: "Scythe", TwoHanded: "Heavy Blade" },
      },
    },
    Grip: { Jayap: { Damage: 0, Speed: 0.917, Type: "TwoHanded" } },
    Link: {
      Jai: { CritChance: 0, Damage: -4, Speed: 0.083, StatusChance: 0 },
    },
  },
}

// Catalog weapon entries carry the attack-mode structure (zeroed damage, but
// the damage-type keys reveal which type belongs to which mode).
const WIKI = new Map<string, Record<string, unknown>>([
  [
    "Catchmoon (Secondary)",
    {
      Attacks: [
        { AttackName: "Normal Attack", Damage: { Heat: 0, Impact: 0 } },
      ],
    },
  ],
  [
    "Sporelacer (Primary)",
    {
      Attacks: [
        {
          AttackName: "Normal Attack",
          Damage: { Impact: 0, Puncture: 0, Slash: 0 },
        },
        { AttackName: "Explosion", Damage: { Toxin: 0 } },
      ],
    },
  ],
  [
    "Tombfinger (Primary)",
    {
      Attacks: [
        { AttackName: "Normal Attack", Damage: { Impact: 0, Radiation: 0 } },
        { AttackName: "Quick Shot Explosion", Damage: { Radiation: 0 } },
      ],
    },
  ],
])

describe("mergeModular", () => {
  const data = mergeModular(MODULAR, WIKI)
  const sporelacer = data.kitgun.primary.Sporelacer!
  const tremor = sporelacer.grips.Tremor!

  it("carries chamber base ratios and skips the synthetic 'Base' grip", () => {
    expect(sporelacer.critChance).toBe(0.21)
    expect(sporelacer.critMultiplier).toBe(2)
    expect(sporelacer.statusChance).toBe(0.21)
    expect(Object.keys(sporelacer.grips)).toEqual(["Tremor"])
  })

  it("allocates damage to the attack mode that declares each type", () => {
    expect(tremor.fireRate).toBe(3)
    expect(tremor.attacks).toEqual([
      { name: "Normal Attack", damage: { impact: 127 } },
      { name: "Explosion", damage: { toxin: 175 } },
    ])
  })

  it("drops attack modes with no reconstructable damage", () => {
    // Tombfinger's Radiation belongs to the Normal Attack (first declarer); the
    // explosion's separate magnitude isn't in any verifiable table, so the
    // explosion mode is dropped entirely rather than emitted as a misleading 0.
    const tf = data.kitgun.primary.Tombfinger!.grips.Tremor!
    expect(tf.attacks).toEqual([
      { name: "Normal Attack", damage: { impact: 69, radiation: 47 } },
    ])
  })

  it("reads secondary chambers from KitgunSecondary", () => {
    const cm = data.kitgun.secondary.Catchmoon!
    expect(cm.critChance).toBe(0.21)
    expect(cm.grips.Gibber).toEqual({
      fireRate: 3.17,
      attacks: [{ name: "Normal Attack", damage: { heat: 119, impact: 41 } }],
    })
  })

  it("throws when a kitgun class table is missing", () => {
    const { KitgunSecondary: _, ...rest } = MODULAR
    expect(() => mergeModular(rest, WIKI)).toThrow(/KitgunSecondary/)
  })

  it("carries each zaw strike's two-handed damage multiplier", () => {
    expect(data.zaw.strikes.Dokrahm!.twoHandedMultiplier).toBe(0.93)
  })

  it("throws when a zaw table is missing", () => {
    const { Grip: _, ...zaw } = MODULAR.Zaw
    expect(() => mergeModular({ ...MODULAR, Zaw: zaw }, WIKI)).toThrow(
      /Zaw\.Grip/,
    )
  })

  it("emits loaders with additive modifiers and magazine tier", () => {
    expect(data.kitgun.loaders.Splat).toEqual({
      critChance: 0.14,
      critMultiplier: 0.3,
      statusChance: -0.08,
      reload: 1.7,
      magazine: "High",
    })
  })
})
