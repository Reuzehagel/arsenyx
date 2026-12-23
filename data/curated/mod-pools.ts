/**
 * Per-name modPool overrides, for weapons whose wiki Class and Slot don't say
 * which mods they take: mostly exalted weapons (Class "Exalted Weapon") and
 * the sidearm crossbows. Routing order: computeModPools in
 * scripts/build/merge-weapons.ts.
 *
 * Each override REPLACES the class-default pool list. The weapon's own name
 * is still appended for augment compatibility.
 */

export const MOD_POOL_OVERRIDES: Record<string, readonly string[]> = {
  // Same as its class default, but an override also keeps the "Assault Rifle"
  // pool off it (addAssaultRiflePool): the wiki doesn't say whether Shedu takes
  // those mods.
  Shedu: ["Rifle"],

  // Ballistica family — sidearm crossbows. Wiki Class is "Crossbow", which
  // the class default routes to the Rifle pool (correct for the primary
  // crossbows Attica/Zhuge). These are Secondary-slot and take Pistol mods.
  // Verified 2026-07-01 against wiki.warframe.com/w/Ballistica.
  Ballistica: ["Pistol"],
  "Ballistica Prime": ["Pistol"],
  "Rakta Ballistica": ["Pistol"],

  // Exalted weapons — wiki Class is "Exalted Weapon" with no per-frame
  // routing data, so we override with the actual mod pools each draws
  // from. The build adds the weapon's own name on top for augment hooks.
  Noctua: ["Pistol", "Tome"],
  "Exalted Blade": ["Melee", "Swords"],
  "Exalted Umbra Blade": ["Melee", "Swords"],
  "Exalted Prime Blade": ["Melee", "Swords"],
  "Valkyr Talons": ["Melee", "Claws"],
  "Valkyr Prime Talons": ["Melee", "Claws"],
  "Shadow Claws": ["Melee", "Claws"],
  "Shadow Claws Prime": ["Melee", "Claws"],
  "Iron Staff": ["Melee", "Staves"],
  "Iron Staff Prime": ["Melee", "Staves"],
  Diwata: ["Melee", "Swords"],
  "Diwata Prime": ["Melee", "Swords"],
  "Desert Wind": ["Melee", "Sparring"],
  "Desert Wind Prime": ["Melee", "Sparring"],
  Whipclaw: ["Melee"],
  "Whipclaw Prime": ["Melee"],
  // Pseudo-exalted abilities — independently moddable with melee mods. They
  // carry a *locked* exalted stance (its own +10-capacity Zenurik mod that the
  // player can't change — handled via `data/curated/exalted-stances.ts`), so
  // there's still no stance sub-pool here: the picker offers no class stances.
  // (Verified against wiki.warframe.com/w/Exalted_Weapon.)
  "Landslide Fists": ["Melee"],
  "Landslide Fists Prime": ["Melee"],
  "Shattered Lash": ["Melee"],
  "Shattered Lash Prime": ["Melee"],
  "Shadow Clones": ["Melee"],
  "Shadow Clones Prime": ["Melee"],
  // Glory (Jade) uses Pistol mods; Lizzie (Temple) uses Rifle mods.
  Glory: ["Pistol"],
  Lizzie: ["Rifle"],
  // Exalted ranged weapons that route to the Pistol pool: Balefire
  // (Hildryn), Corecracker (Brysko), Dex Pixia (Titania), Regulators (Mesa).
  "Balefire Charger": ["Pistol"],
  "Balefire Charger Prime": ["Pistol"],
  Corecracker: ["Pistol"],
  "Dex Pixia": ["Pistol"],
  "Dex Pixia Prime": ["Pistol"],
  Regulators: ["Pistol"],
  "Regulators Prime": ["Pistol"],
  // Ivara's exalted bow is Primary/Bow:
  "Artemis Bow": ["Rifle", "Bow"],
  "Artemis Bow Prime": ["Rifle", "Bow"],
  // Cyte-09's exalted sniper rifle:
  Neutralizer: ["Rifle", "Sniper"],
}
