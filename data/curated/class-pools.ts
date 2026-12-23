/**
 * Per-wiki-Class default modPool routing.
 *
 * `modPool = displayClass` only holds for gun-class weapons where the wiki
 * Class name happens to be the same as DE's compatName (Rifle, Shotgun,
 * Pistol, …). For everything else — especially melees, which have 30+ wiki
 * Class values that all collapse to the single "Melee" mod pool — we need
 * an explicit table.
 *
 * This is the **class default**. Per-weapon overrides live in
 * `mod-pools.ts`. The merge step also appends the weapon's own name (and
 * base name for Kuva/Tenet/Coda variants) so weapon-specific augments
 * (Hek, Vulkar, Excalibur, …) match without enumeration here.
 *
 * Stance mod compatNames are PLURAL ("Polearms", "Hammers"). Weapon Class
 * is SINGULAR ("Polearm", "Hammer"). The mapping below handles the
 * plural-singular flip.
 *
 * Every value must be the compatName of some mod; the build checks it
 * (validateCuratedPools in merge-weapons.ts).
 */

import {
  BEAST_CLAW_CLASS,
  BEAST_CLAW_POOL,
} from "@arsenyx/shared/warframe/mods"
import { PLEXUS_POOL } from "@arsenyx/shared/warframe/plexus"

/** Wiki Classes whose primaries take DE's "Assault Rifle" mods (Rifle Ammo
 *  Mutation, Tainted Mag, Tactical Reload, …). The pool is a subset of
 *  "Rifle": bows, crossbows and sniper rifles are excluded, launchers are
 *  in. Per wiki.warframe.com/w/Tainted_Mag ("does not work with Bows/Crossbows
 *  or Sniper Rifles", "will work on launchers like the Tonkor"), verified
 *  2026-11-17. Spearguns and companion (Robotic) weapons are left out until
 *  the wiki confirms them. */
export const ASSAULT_RIFLE_CLASSES: ReadonlySet<string> = new Set([
  "Rifle",
  "Launcher",
])

/** Wiki Class → list of DE mod compatNames the weapon accepts. */
export const CLASS_DEFAULT_POOLS: Record<string, readonly string[]> = {
  // ──────── Primary weapons ────────
  Rifle: ["Rifle"],
  Shotgun: ["Shotgun"],
  "Sniper Rifle": ["Rifle", "Sniper"],
  Bow: ["Rifle", "Bow"],
  Crossbow: ["Rifle"],
  Launcher: ["Rifle"],
  Speargun: ["Rifle"],

  // ──────── Secondary weapons ────────
  Pistol: ["Pistol"],
  "Dual Pistols": ["Pistol"],
  "Dual Shotguns": ["Shotgun", "Pistol"],
  "Shotgun Sidearm": ["Pistol", "Shotgun"],
  Thrown: ["Pistol", "Thrown"],
  Tome: ["Pistol", "Tome"],

  // ──────── Melee weapons (all collapse to "Melee" plus class-specific stances) ────────
  Polearm: ["Melee", "Polearms"],
  Hammer: ["Melee", "Hammers"],
  Sword: ["Melee", "Swords"],
  "Dual Swords": ["Melee", "Dual Swords"],
  "Heavy Blade": ["Melee", "Heavy Blade"],
  "Heavy Scythe": ["Melee", "Heavy Scythe"],
  Scythe: ["Melee", "Scythes"],
  Dagger: ["Melee", "Daggers"],
  "Dual Daggers": ["Melee", "Dual Daggers"],
  Fist: ["Melee", "Fists"],
  Sparring: ["Melee", "Sparring"],
  Staff: ["Melee", "Staves"],
  Nikana: ["Melee", "Nikanas"],
  "Dual Nikanas": ["Melee", "Dual Nikanas"],
  "Two-Handed Nikana": ["Melee", "Two-Handed Nikana"],
  Tonfa: ["Melee", "Tonfas"],
  Rapier: ["Melee", "Rapiers"],
  Glaive: ["Melee", "Thrown Melee", "Glaives"],
  Gunblade: ["Melee", "Gunblade"],
  Machete: ["Melee", "Machetes"],
  Whip: ["Melee", "Whips"],
  "Blade and Whip": ["Melee", "Blade And Whip"],
  Warfan: ["Melee", "Warfans"],
  Nunchaku: ["Melee", "Nunchaku"],
  // The Bayonet stance pool is singular ("Bayonet"), unlike the plural stance
  // compatNames of other classes. Vinquibus is the only Bayonet-class melee and
  // its sole stance (Harrowing Spire, compatName "Bayonet") routes via this
  // pool — omitting it hid the stance entirely. (wiki.warframe.com/w/Harrowing_Spire)
  Bayonet: ["Melee", "Bayonet"],
  "Sword and Shield": ["Melee", "Sword And Shield"],
  Claws: ["Melee", "Claws"],
  "Assault Saw": ["Melee", "Assault Saw"],

  // ──────── Archwing ────────
  Archgun: ["Archgun"],
  Archmelee: ["Archmelee"],

  // ──────── Railjack ────────
  Ordnance: [PLEXUS_POOL],
  Turret: [PLEXUS_POOL],

  // ──────── Companion weapons ────────
  // The Class field on Module:Weapons/data/companion uses a mix of
  // class-style ("Rifle", "Shotgun", "Sniper Rifle", "Glaive") and the
  // generic "Melee". Most pull from the same pools as their player-weapon
  // analogues (a Sweeper takes shotgun mods, a Deth Machine Rifle takes
  // rifle mods); Deconstructor (a thrown glaive) takes Melee + Thrown Melee.
  // Beast claws (Sahasa Claws, Adarza Claws, …) use a separate mod pool
  // from player Claws weapons. The pool name "BeastClaws" is synthesized
  // in merge-mods.ts (DE ships beast mods with compatName "Claws", which
  // would otherwise leak them onto Venka/Garuda Talons/etc.).
  // Deliberately NOT "BEAST": those are precepts equipped on the companion
  // itself, not on its claws — including the pool here offered Fetch and
  // friends in the claws slot (#363).
  [BEAST_CLAW_CLASS]: [BEAST_CLAW_POOL],
  Melee: ["Melee"], // companion weapon variant

  // ──────── Modular Zaw classes ────────
  // Zaws share the "Melee" pool plus their stance-compat class. These are
  // coarse buckets.
  "Zaw Dagger / Staff": ["Melee", "Daggers", "Staves"],
  "Zaw Machete / Hammer": ["Melee", "Machetes", "Hammers"],
  "Zaw Machete / Polearm": ["Melee", "Machetes", "Polearms"],
  "Zaw Nikana / Staff": ["Melee", "Nikanas", "Staves"],
  "Zaw Rapier / Polearm": ["Melee", "Rapiers", "Polearms"],
  "Zaw Scythe / Heavy Blade": ["Melee", "Scythes", "Heavy Blade"],
  "Zaw Scythe / Staff": ["Melee", "Scythes", "Staves"],
  "Zaw Sword / Polearm": ["Melee", "Swords", "Polearms"],
  "Zaw Sword / Staff": ["Melee", "Swords", "Staves"],

  // ──────── Modular / misc ────────
  Amp: [], // no mods; amps aren't emitted
  "Exalted Weapon": [], // resolved per-name via the wielding warframe
  "Fishing Spear": [],
  Parazon: ["Parazon"],
  Enemy: [],
  Unique: [],
}
