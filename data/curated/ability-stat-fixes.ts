/** Ability stats where the wiki's `Module:Ability/data/stats` is out of date
 *  but its ability article and patch history agree on another value. Keyed by
 *  the ability's asset name (last path segment). A fix applies only while the
 *  module still says `wiki`; after that the build lists it under
 *  `abilityStatsUnhandled` in _report.json, and it can be deleted. */
export interface AbilityStatFix {
  /** The module's `Label`, verbatim. */
  label: string
  wiki: readonly number[]
  actual: readonly number[]
}

export const ABILITY_STAT_FIXES: Readonly<
  Record<string, readonly AbilityStatFix[]>
> = {
  // Update 32.0: "Increased Frost's Avalanche armor reduction from 40% to 60%"
  // (wiki.warframe.com/w/Frost/Patch_History).
  AvalancheAbility: [
    { label: "Armor Reduction: |val1|%", wiki: [40], actual: [60] },
  ],
}
