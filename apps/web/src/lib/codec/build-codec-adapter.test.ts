import {
  decodeBuildDoc,
  encodeBuildDoc,
} from "@arsenyx/shared/warframe/build-codec"
import type {
  SavedBuildData,
  SavedVariant,
  PlacedArcane,
  PlacedMod,
  SlotId,
} from "@arsenyx/shared/warframe/build-data"
import { RIVEN_IMAGE_NAME } from "@arsenyx/shared/warframe/rivens"
import type {
  Arcane,
  Mod,
  HelminthAbility,
} from "@arsenyx/shared/warframe/types"
import { selectVariant } from "@arsenyx/shared/warframe/variants"
import { describe, expect, it } from "vitest"

import {
  buildDocFromVariants,
  loadBuildData,
  savedDataFromBuildDoc,
  stripPersistedImages,
} from "./build-codec-adapter"

function mod(uniqueName: string, imageName?: string): Mod {
  return {
    uniqueName,
    name: uniqueName,
    polarity: "madurai",
    rarity: "Common",
    baseDrain: 4,
    fusionLimit: 5,
    type: "Warframe",
    compatName: "WARFRAME",
    tradable: true,
    ...(imageName ? { imageName } : {}),
  }
}

function placedMod(uniqueName: string, imageName?: string): PlacedMod {
  return { mod: mod(uniqueName, imageName), rank: 5 }
}

function rivenPlaced(imageName: string): PlacedMod {
  return {
    mod: {
      uniqueName: "/Riven/stub",
      name: "Riven Mod",
      imageName,
      polarity: "madurai",
      rarity: "Riven",
      baseDrain: 9,
      fusionLimit: 8,
      compatName: "RIFLE",
      type: "RifleRiven",
      tradable: false,
      rivenStats: {
        positives: [{ stat: "damage", value: 1 }],
        negatives: [],
      },
    },
    rank: 8,
  }
}

function arcane(uniqueName: string, imageName?: string): Arcane {
  return {
    uniqueName,
    name: uniqueName,
    type: "Offensive",
    tradable: true,
    ...(imageName ? { imageName } : {}),
  }
}

function placedArcane(uniqueName: string, imageName?: string): PlacedArcane {
  return { arcane: arcane(uniqueName, imageName), rank: 5 }
}

describe("buildDocFromVariants ⇄ savedDataFromBuildDoc round trip", () => {
  const roar: HelminthAbility = {
    uniqueName: "/Abilities/Roar",
    name: "Roar",
    source: "Rhino",
    description: "",
  }
  // Build-wide editor state (the share base).
  const base = {
    item: { uniqueName: "/Warframes/Rhino", name: "Rhino" },
    category: "warframes" as const,
    buildName: "Test Build",
    hasReactor: true,
    lichBonusElement: "Heat" as const,
    normalSlotCount: 2,
    auraSlotCount: 0,
    showStance: false,
  }
  const variants: SavedVariant[] = [
    {
      id: "v0",
      label: "Main",
      slots: { "normal-0": placedMod("/Mods/Serration") },
      arcanes: [placedArcane("/Arcanes/Avenger")],
      helminth: { 0: roar },
      incarnonEnabled: true,
      incarnonPerks: ["perk-a"],
    },
    {
      id: "v1",
      label: "Alt",
      slots: { "normal-1": placedMod("/Mods/Vitality") },
      arcanes: [],
      incarnonEnabled: false,
      incarnonPerks: [],
    },
  ]
  const catalog = [mod("/Mods/Serration"), mod("/Mods/Vitality")]
  const arcaneCatalog = [arcane("/Arcanes/Avenger")]

  it("round-trips per-variant slots/arcanes/incarnon back to SavedBuildData", () => {
    const doc = buildDocFromVariants(base, variants)
    const saved = savedDataFromBuildDoc(doc, catalog, arcaneCatalog)
    expect(saved.variants).toHaveLength(2)
    expect(
      saved.variants?.[0]?.slots["normal-0" as SlotId]?.mod.uniqueName,
    ).toBe("/Mods/Serration")
    expect(
      saved.variants?.[1]?.slots["normal-1" as SlotId]?.mod.uniqueName,
    ).toBe("/Mods/Vitality")
    expect(saved.variants?.[0]?.arcanes[0]?.arcane.uniqueName).toBe(
      "/Arcanes/Avenger",
    )
    expect(saved.variants?.[0]?.incarnonEnabled).toBe(true)
    expect(saved.variants?.[1]?.incarnonEnabled).toBe(false)
  })

  it("keeps each variant's own Helminth ability through a link", () => {
    const eclipse = { ...roar, uniqueName: "/Abilities/Eclipse" }
    const link = encodeBuildDoc(
      buildDocFromVariants(base, [
        variants[0],
        { ...variants[1], helminth: { 2: eclipse } },
        { ...variants[1], id: "v2", helminth: {} },
      ]),
      1,
    )
    const saved = savedDataFromBuildDoc(
      decodeBuildDoc(link)!,
      catalog,
      arcaneCatalog,
    )
    expect(
      saved.variants?.map((v) =>
        Object.entries(v.helminth ?? {}).map(([i, a]) => [i, a.uniqueName]),
      ),
    ).toEqual([[["0", "/Abilities/Roar"]], [["2", "/Abilities/Eclipse"]], []])
  })

  it("carries the build-wide fields", () => {
    const doc = buildDocFromVariants(base, variants)
    const saved = savedDataFromBuildDoc(doc, catalog, arcaneCatalog)
    expect(saved.hasReactor).toBe(true)
    expect(saved.lichBonusElement).toBe("Heat")
  })

  it("encodes each variant's own per-variant fields, never the active one's", () => {
    const own: SavedVariant[] = [
      {
        ...variants[0]!,
        deploymentContext: "atmospheric",
        operatorAmp: "amp-a",
        focusSchool: "zenurik",
        formIndex: 1,
      },
      // Leaves every per-variant field undefined: it must decode undefined,
      // not inherit the active variant's values from `base`.
      { id: "v1", label: "Alt", slots: {}, arcanes: [] },
    ]
    const doc = buildDocFromVariants(base, own)
    const saved = savedDataFromBuildDoc(doc, catalog, arcaneCatalog)
    const [v0, v1] = saved.variants ?? []
    expect(v0).toMatchObject({
      incarnonEnabled: true,
      incarnonPerks: ["perk-a"],
      deploymentContext: "atmospheric",
      operatorAmp: "amp-a",
      focusSchool: "zenurik",
      formIndex: 1,
    })
    expect(v1?.incarnonEnabled).toBeUndefined()
    expect(v1?.deploymentContext).toBeUndefined()
    expect(v1?.operatorAmp).toBeUndefined()
    // Same answer the saved-build path gives for that variant.
    const fromSaved = selectVariant({ version: 1, variants: own }, 1)
    expect(fromSaved.operatorAmp).toBe(v1?.operatorAmp)
    expect(fromSaved.incarnonEnabled).toBe(v1?.incarnonEnabled)
  })

  it("carries each variant's own forma", () => {
    const madurai = { "normal-0": "madurai" } as const
    const naramon = { "normal-0": "naramon" } as const
    const doc = buildDocFromVariants(base, [
      { ...variants[0]!, formaPolarities: naramon },
      { ...variants[1]!, formaPolarities: madurai },
    ])
    const saved = savedDataFromBuildDoc(doc, [], [])
    expect(saved.variants?.map((x) => x.formaPolarities)).toEqual([
      naramon,
      madurai,
    ])
  })
})

// The build dropped DE's broken second Health Conversion (mod-drops.ts).
describe("a mod the catalog dropped for another", () => {
  const OLD = "/Lotus/Upgrades/Tau/HealthPickupGivesArmourMax"
  const NEW = "/Lotus/Upgrades/Mods/Warframe/HealthPickupGivesArmourMod"
  const current = { ...mod(NEW), name: "Health Conversion" }
  const saved: SavedBuildData = {
    version: 1,
    slots: {
      "normal-0": { ...placedMod(OLD), alternate: placedMod(OLD) },
    },
    variants: [
      {
        id: "v0",
        label: "A",
        slots: { "normal-0": placedMod(OLD) },
        arcanes: [],
      },
    ],
    guideRefs: { mods: [mod(OLD)] },
  }

  it("opens as its replacement from a share link", () => {
    const doc = {
      itemUniqueName: "/Rhino",
      itemCategory: "warframes" as const,
      hasReactor: true,
      variants: [
        {
          id: "v0",
          label: "A",
          auraSlots: [],
          normalSlots: [{ mod: { uniqueName: OLD, rank: 3 } }],
          arcaneSlots: [],
          shardSlots: [],
        },
      ],
    }
    expect(
      savedDataFromBuildDoc(doc, [current], []).slots?.["normal-0"],
    ).toEqual({ mod: current, rank: 3 })
  })

  it("is replaced everywhere in a saved build the editor opens", () => {
    const data = loadBuildData(saved, { mods: [current] })
    const placed = data.slots?.["normal-0"]
    expect(placed).toEqual({
      mod: current,
      rank: 5,
      alternate: { mod: current, rank: 5 },
    })
    expect(data.variants?.[0].slots["normal-0"]?.mod).toEqual(current)
    expect(data.guideRefs?.mods).toEqual([current])
  })

  it("keeps its image in the viewer, which has no catalog", () => {
    const data = loadBuildData(saved, { imageMap: { [NEW]: "new.jpg" } })
    expect(data.slots?.["normal-0"]?.mod).toMatchObject({
      uniqueName: NEW,
      imageName: "new.jpg",
    })
  })
})

describe("stripPersistedImages", () => {
  it("drops imageName from mods, arcanes, and helminth", () => {
    const data: SavedBuildData = {
      version: 1,
      slots: { "normal-0": placedMod("/Mods/Serration", "serration.png") },
      arcanes: [placedArcane("/Arcanes/Avenger", "avenger.png")],
      helminth: {
        0: {
          uniqueName: "/Abilities/Roar",
          name: "Roar",
          source: "Rhino",
          imageName: "roar.png",
          description: "",
        },
      },
    }
    const stripped = stripPersistedImages(data)
    expect(stripped.slots?.["normal-0"]?.mod.imageName).toBeUndefined()
    expect(stripped.arcanes?.[0]?.arcane.imageName).toBeUndefined()
    expect(stripped.helminth?.[0]?.imageName).toBeUndefined()
    // Identity fields survive for snapshot fidelity.
    expect(stripped.slots?.["normal-0"]?.mod.uniqueName).toBe("/Mods/Serration")
    expect(stripped.slots?.["normal-0"]?.rank).toBe(5)
  })

  it("keeps riven imageName (stub uniqueName isn't in the catalog/map)", () => {
    const data: SavedBuildData = {
      version: 1,
      slots: { "normal-0": rivenPlaced("riven-placeholder.png") },
    }
    const stripped = stripPersistedImages(data)
    expect(stripped.slots?.["normal-0"]?.mod.imageName).toBe(
      "riven-placeholder.png",
    )
  })

  it("strips inside variants too", () => {
    const data: SavedBuildData = {
      version: 1,
      variants: [
        {
          id: "v0",
          label: "Main",
          slots: { "normal-0": placedMod("/Mods/Serration", "serration.png") },
          arcanes: [placedArcane("/Arcanes/Avenger", "avenger.png")],
        },
      ],
    }
    const stripped = stripPersistedImages(data)
    expect(
      stripped.variants?.[0]?.slots["normal-0" as SlotId]?.mod.imageName,
    ).toBeUndefined()
    expect(stripped.variants?.[0]?.arcanes[0]?.arcane.imageName).toBeUndefined()
  })
})

describe("strip → re-resolve round trip", () => {
  const data: SavedBuildData = {
    version: 1,
    slots: { "normal-0": placedMod("/Mods/Serration", "old-serration.png") },
    arcanes: [placedArcane("/Arcanes/Avenger", "old-avenger.png")],
  }

  it("loadBuildData restores images from the image map after strip (viewer path)", () => {
    const stripped = stripPersistedImages(data)
    const resolved = loadBuildData(stripped, {
      imageMap: {
        "/Mods/Serration": "https://img.arsenyx.com/Serration-abc.png",
        "/Arcanes/Avenger": "https://img.arsenyx.com/Avenger-def.png",
      },
    })
    expect(resolved.slots?.["normal-0"]?.mod.imageName).toBe(
      "https://img.arsenyx.com/Serration-abc.png",
    )
    expect(resolved.arcanes?.[0]?.arcane.imageName).toBe(
      "https://img.arsenyx.com/Avenger-def.png",
    )
  })

  it("loadBuildData re-resolves images from a supplied catalog (editor path)", () => {
    const stripped = stripPersistedImages(data)
    const normalized = loadBuildData(stripped, {
      mods: [
        mod("/Mods/Serration", "https://img.arsenyx.com/Serration-abc.png"),
      ],
      arcanes: [
        arcane("/Arcanes/Avenger", "https://img.arsenyx.com/Avenger-def.png"),
      ],
    })
    expect(normalized.slots?.["normal-0"]?.mod.imageName).toBe(
      "https://img.arsenyx.com/Serration-abc.png",
    )
    expect(normalized.arcanes?.[0]?.arcane.imageName).toBe(
      "https://img.arsenyx.com/Avenger-def.png",
    )
  })

  it("loadBuildData leaves images unresolved when nothing resolves them", () => {
    const stripped = stripPersistedImages(data)
    const normalized = loadBuildData(stripped, {})
    expect(normalized.slots?.["normal-0"]?.mod.imageName).toBeUndefined()
  })

  it("loadBuildData refreshes helminth images from the helminth catalog", () => {
    const resolved = loadBuildData(
      {
        version: 1,
        helminth: {
          0: {
            uniqueName: "/Roar",
            name: "Roar",
            source: "Rhino",
            description: "",
            imageName: "old.png",
          },
        },
      },
      {
        helminth: [
          {
            uniqueName: "/Roar",
            name: "Roar",
            source: "Rhino",
            description: "",
            imageName: "new.png",
          },
        ],
      },
    )
    expect(resolved.helminth?.[0]?.imageName).toBe("new.png")
  })

  it("pins rivens to RIVEN_IMAGE_NAME, healing a stale/dead stored image", () => {
    // Rivens have a stub uniqueName that's never in the map, and old builds
    // stored a now-dead image (the bare "OmegaMod.png"). Render must override
    // it with the current constant rather than fall back to the dead value.
    const resolved = loadBuildData(
      { version: 1, slots: { "normal-0": rivenPlaced("OmegaMod.png") } },
      // Non-empty map (riven absent) so the early no-op return doesn't apply.
      {
        imageMap: {
          "/Mods/Serration": "https://img.arsenyx.com/Serration-abc.png",
        },
      },
    )
    expect(resolved.slots?.["normal-0"]?.mod.imageName).toBe(RIVEN_IMAGE_NAME)
  })
})

describe("Alternate mods persist through the save/load pipeline", () => {
  function withAlt(
    slot: PlacedMod,
    altUniqueName: string,
    imageName?: string,
  ): PlacedMod {
    return {
      ...slot,
      alternate: { mod: mod(altUniqueName, imageName), rank: 3 },
    }
  }

  const withAlternates: SavedBuildData = {
    version: 1,
    slots: {
      "normal-0": withAlt(
        rivenPlaced("riven.png"),
        "/Mods/PointBlank",
        "pb.png",
      ),
      "normal-1": placedMod("/Mods/Blaze", "blaze.png"),
    },
    variants: [
      {
        id: "v0",
        label: "Main",
        slots: {
          "normal-0": withAlt(
            rivenPlaced("riven.png"),
            "/Mods/PointBlank",
            "pb.png",
          ),
          "normal-1": placedMod("/Mods/Blaze", "blaze.png"),
        },
        arcanes: [],
      },
      {
        id: "v1",
        label: "Alt",
        slots: {
          "normal-0": withAlt(
            placedMod("/Mods/PrimedPointBlank", "ppb.png"),
            "/Mods/Blaze",
            "blaze.png",
          ),
        },
        arcanes: [],
      },
    ],
  }

  it("strips the nested Alternate's imageName like the slot's own mod", () => {
    const stripped = stripPersistedImages(withAlternates)
    const alt = stripped.slots?.["normal-0"]?.alternate
    expect(alt?.mod.uniqueName).toBe("/Mods/PointBlank")
    expect(alt?.mod.imageName).toBeUndefined()
    expect(alt?.rank).toBe(3)
    expect(
      stripped.variants?.[1]?.slots["normal-0" as SlotId]?.alternate?.mod
        .imageName,
    ).toBeUndefined()
  })

  it("round-trips Alternates per Variant through JSON save → reload", () => {
    const persisted = JSON.parse(
      JSON.stringify(stripPersistedImages(withAlternates)),
    ) as unknown
    const reloaded = loadBuildData(persisted, {
      imageMap: {
        "/Mods/PointBlank": "https://img/pb.png",
        "/Mods/Blaze": "https://img/blaze.png",
        "/Mods/PrimedPointBlank": "https://img/ppb.png",
      },
    })
    const v0 = reloaded.variants?.[0]?.slots["normal-0" as SlotId]
    const v1 = reloaded.variants?.[1]?.slots["normal-0" as SlotId]
    expect(v0?.mod.rivenStats).toBeDefined()
    expect(v0?.alternate?.mod.uniqueName).toBe("/Mods/PointBlank")
    expect(v0?.alternate?.mod.imageName).toBe("https://img/pb.png")
    expect(v0?.alternate?.rank).toBe(3)
    expect(v1?.mod.uniqueName).toBe("/Mods/PrimedPointBlank")
    expect(v1?.alternate?.mod.uniqueName).toBe("/Mods/Blaze")
    expect(v1?.alternate?.mod.imageName).toBe("https://img/blaze.png")
    expect(
      reloaded.variants?.[0]?.slots["normal-1" as SlotId]?.alternate,
    ).toBeUndefined()
  })

  it("re-resolves Alternate images from the editor catalog", () => {
    const normalized = loadBuildData(stripPersistedImages(withAlternates), {
      mods: [mod("/Mods/PointBlank", "https://img/pb.png")],
    })
    expect(normalized.slots?.["normal-0"]?.alternate?.mod.imageName).toBe(
      "https://img/pb.png",
    )
  })

  it("leaves a build without Alternates unchanged by the round trip", () => {
    const plain: SavedBuildData = {
      version: 1,
      slots: { "normal-0": placedMod("/Mods/Serration") },
    }
    const reloaded = loadBuildData(
      JSON.parse(JSON.stringify(stripPersistedImages(plain))) as unknown,
      {},
    )
    expect(reloaded).toEqual(plain)
    expect("alternate" in (reloaded.slots?.["normal-0"] ?? {})).toBe(false)
  })
})
