/**
 * In-game mods missing from DE's PublicExport (issue #377).
 *
 * `ExportUpgrades_en.json` lost Quick Thinking, Maglev and Clashing Forest in
 * June 2026, and four Nightwave weapon augments in December 2026 (absent from
 * the 2026-12-10 mirror). Scan Aquatic Lifeforms has never been in our catalog.
 * The wiki still lists all of them. The build injects these into the raw DE
 * list before `mergeMods` (see scripts/build/de-missing-mods.ts), so they flow
 * through the same polarity / rarity / wiki-flag / image pipeline as every
 * other mod. Images come from the wiki fallback in resolve-images.ts.
 *
 * Records are verbatim copies of DE's last-shipped rows (the pre-#241
 * catalog reproduces them exactly), except Scan Aquatic Lifeforms, which comes
 * from its wiki page. Keep DE's raw enum spellings
 * (`AP_DEFENSE`, `RARE`, `WARFRAME`, …) — the merge maps them.
 *
 * The build warns when DE ships one of these again; delete the entry then.
 */

import type { DeUpgrade } from "../../scripts/build/de-types"

const quickThinking = (pct: number) =>
  `Drains Energy to stop Lethal Damage with +${pct}% Efficiency.`

export const DE_MISSING_MODS: readonly DeUpgrade[] = [
  {
    uniqueName: "/Lotus/Upgrades/Mods/Warframe/AvatarPowerToHealthOnDeathMod",
    name: "Quick Thinking",
    polarity: "AP_DEFENSE",
    rarity: "RARE",
    codexSecret: false,
    baseDrain: 10,
    fusionLimit: 5,
    compatName: "WARFRAME",
    type: "WARFRAME",
    levelStats: [40, 80, 120, 160, 200, 240].map((p) => ({
      stats: [quickThinking(p)],
    })),
  },
  {
    uniqueName: "/Lotus/Upgrades/Mods/Warframe/AvatarSlideBoostMod",
    name: "Maglev",
    polarity: "AP_TACTIC",
    rarity: "UNCOMMON",
    codexSecret: false,
    baseDrain: 6,
    fusionLimit: 5,
    compatName: "WARFRAME",
    type: "WARFRAME",
    levelStats: [5, 10, 15, 20, 25, 30].map((p) => ({
      stats: [`+${p}% Slide`, `-${p}% Friction`],
    })),
  },
  {
    uniqueName: "/Lotus/Weapons/Tenno/Melee/MeleeTrees/StaffCmbOneMeleeTree",
    name: "Clashing Forest",
    polarity: "AP_ATTACK",
    rarity: "UNCOMMON",
    codexSecret: false,
    baseDrain: -2,
    fusionLimit: 3,
    compatName: "Staves",
    type: "STANCE",
    description: ["Arcing strikes and focused combos."],
  },
  {
    uniqueName:
      "/Lotus/Upgrades/Mods/Rifle/Event/Nightwave/NightwaveGorgonAugmentMod",
    name: "Metamorphic Magazine",
    polarity: "AP_TACTIC",
    rarity: "RARE",
    codexSecret: false,
    baseDrain: 2,
    fusionLimit: 5,
    compatName: "Gorgon",
    type: "PRIMARY",
    levelStats: [15, 30, 45, 60, 75, 90].map((p) => ({
      stats: [
        `+${p}% Magazine Capacity`,
        `+${p}% Ammo Maximum`,
        "Inflicting 20 cumulative attacks on an enemy will petrify them for 5s.",
      ],
    })),
  },
  {
    uniqueName:
      "/Lotus/Upgrades/Mods/Rifle/Event/Nightwave/NightwaveTigrisAugmentMod",
    name: "Combat Reload",
    polarity: "AP_TACTIC",
    rarity: "RARE",
    codexSecret: false,
    baseDrain: 4,
    fusionLimit: 5,
    compatName: "Tigris",
    type: "PRIMARY",
    levelStats: [20, 40, 60, 80, 100, 120].map((p) => ({
      stats: [
        `If 5 pellets are headshots, increase reload speed by +${p}% for 3s.`,
      ],
    })),
  },
  {
    uniqueName:
      "/Lotus/Upgrades/Mods/Rifle/Event/Nightwave/NightwaveZylokAugmentMod",
    name: "Eximus Advantage",
    polarity: "AP_ATTACK",
    rarity: "RARE",
    codexSecret: false,
    baseDrain: 2,
    fusionLimit: 5,
    compatName: "Zylok",
    type: "SECONDARY",
    levelStats: [100, 200, 300, 400, 500, 600].map((p) => ({
      stats: [
        `Headshots on Eximus enemies increase Secondary Damage by +${p}% for 10 secs.`,
      ],
    })),
  },
  {
    uniqueName:
      "/Lotus/Upgrades/Mods/Rifle/Event/Nightwave/NightwaveAkjagaraAugmentMod",
    name: "Range Advantage",
    polarity: "AP_ATTACK",
    rarity: "RARE",
    codexSecret: false,
    baseDrain: 4,
    fusionLimit: 5,
    compatName: "Akjagara",
    type: "SECONDARY",
    levelStats: [50, 100, 150, 200, 250, 300].map((p) => ({
      stats: [`+${p}% damage if no enemies are within 10m.`],
    })),
  },
  {
    uniqueName: "/Lotus/Types/Sentinels/SentinelPrecepts/LocateCreatures",
    name: "Scan Aquatic Lifeforms",
    polarity: "AP_PRECEPT",
    rarity: "COMMON",
    codexSecret: false,
    baseDrain: 0,
    fusionLimit: 3,
    compatName: "Oxylus",
    type: "SENTINEL",
    levelStats: [1, 2, 3, 4].map((r) => ({
      stats: [
        `Reveals hotspots within ${r * 25}m and applies Luminous Dye to fish within ${r * 10}m.`,
      ],
    })),
  },
]
