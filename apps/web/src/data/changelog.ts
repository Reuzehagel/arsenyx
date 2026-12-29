// Changelog content for the /changelog route. Data-only (no React/Tailwind)
// so edits here don't churn the route module. Add new entries at the TOP.

export interface ChangelogEntry {
  date: string
  changes: {
    type: "feat" | "fix" | "refactor" | "chore"
    description: string
  }[]
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: "2026-12-29",
    changes: [
      {
        type: "feat",
        description:
          "Condition Overload, Cull the Weak and Galvanized Aptitude, Savvy and Shot now count in weapon damage. Set Statuses on target in the stats panel to how many status types the enemy has, and turn on Max stacks for the Galvanized mods. Explosions and slams don't get the bonus, as in the game. On some weapons the game multiplies this bonus with mods like Serration, and there the real damage is higher than shown.",
      },
      {
        type: "feat",
        description:
          "Weapon stats now count Tau damage, from the Sensate mods and from Haalvu, which used to show 0 damage. Tau combines with a modded physical type into Bind, Marrow or Rend. If you mod for several physical types, the first one in slot order combines.",
      },
      {
        type: "fix",
        description:
          "Elemental damage is no longer too high on weapons that also have an Impact, Puncture or Slash mod.",
      },
      {
        type: "fix",
        description:
          "Cull the Weak's bonus for non-critical hits no longer counts on every hit, so its damage was up to 240% of base too high.",
      },
      {
        type: "fix",
        description:
          "Settings tells you when a display name isn't available, where it used to say \"Saved.\" and keep the old one. The message that a build couldn't be saved no longer disappears by itself.",
      },
      {
        type: "fix",
        description:
          "Weapon damage now counts every pellet: a Hek shows 525 damage instead of 75, and its 7 pellets show as multishot.",
      },
      {
        type: "fix",
        description:
          "Mods that only work when aiming, like Argon Scope, Bladed Rounds and Galvanized Scope, now count when Max stacks is on. So do Arcane Blessing, Arcane Tanker and Arcane Ultimatum.",
      },
      {
        type: "fix",
        description:
          "The bonus element on Kuva, Tenet and Coda weapons counts as base damage, so elemental mods add more on top of it.",
      },
      {
        type: "fix",
        description:
          "More mods and arcanes count in the stats: Blood Rush and Weeping Wounds (at 12x combo), Critical Focus and Molt Efficiency with Max stacks on, and Catalyzing Shields always. Catalyzing Shields leaves the shields from Archon Shards alone, which is how we read the wiki, so tell us if the game disagrees.",
      },
      {
        type: "fix",
        description:
          "Fire rate mods and Rivens count double on bows, as their text says, and magazine mods no longer change a bow's magazine.",
      },
      {
        type: "fix",
        description:
          "Sacrificial Steel and Sacrificial Pressure get their set bonus when both are equipped.",
      },
      {
        type: "fix",
        description:
          "The Parkour Velocity shard no longer raises sprint speed.",
      },
      {
        type: "fix",
        description: "Melee Rivens can have Additional Combo Count Chance.",
      },
      {
        type: "fix",
        description:
          "Reduce forma finds layouts that need no forma at all, by moving a mod onto a polarity the item already has.",
      },
      {
        type: "fix",
        description:
          "Updating a build from Overframe keeps its name and guide again.",
      },
      {
        type: "fix",
        description:
          "Dragging the Riven card onto a slot asks for its stats, and dropping a mod on the slot you're picking an Alternate for sets the Alternate.",
      },
      {
        type: "fix",
        description:
          "Search in the command palette puts an exact item name first, and Enter opens what you typed even if you type fast.",
      },
      {
        type: "fix",
        description:
          "Share links keep a different Helminth ability per variant.",
      },
      {
        type: "fix",
        description:
          "Edits you make while a build is saving are no longer lost. You stay in the editor, and the next save adds them.",
      },
      {
        type: "fix",
        description:
          "Adding builds to an empty build with From builds keeps each one's own forma and Archon Shards.",
      },
      {
        type: "fix",
        description:
          "Turning off separate guides per variant now shows the build's guide on every variant. The variants' own texts are kept in case you turn it back on.",
      },
      {
        type: "fix",
        description:
          "Opening an incomplete or damaged share link now tells you so instead of showing an empty editor.",
      },
      {
        type: "fix",
        description: "Signing in brings you back to the page you were on.",
      },
      {
        type: "fix",
        description:
          "A build only counts as updated when someone edits it, not when its org is deleted or its related builds are rearranged.",
      },
      {
        type: "fix",
        description:
          "Edit history adds up saves made close together, and Restore goes back to before the whole session. A restore keeps its own entry, so it can be undone.",
      },
      {
        type: "fix",
        description:
          "Updating from Overframe offers only builds of the same form, like a Vinquibus rifle or melee.",
      },
      {
        type: "fix",
        description:
          "The mod list shows Health Conversion once. Share links with the other copy open with the real one, and so do builds when you edit them.",
      },
      {
        type: "fix",
        description: "Typing a guide or build name is faster in the editor.",
      },
      {
        type: "fix",
        description:
          "The home page no longer jumps down slightly when the most viewed builds finish loading.",
      },
      {
        type: "fix",
        description:
          "The search and keyboard shortcut buttons in the header stay in place while the page checks whether you're signed in.",
      },
    ],
  },
  {
    date: "2026-12-27",
    changes: [
      {
        type: "fix",
        description:
          "Frost's Avalanche shows its real armor reduction: 60% at base strength, not 40%.",
      },
    ],
  },
  {
    date: "2026-12-25",
    changes: [
      {
        type: "fix",
        description:
          "Build and item cards download much smaller images: about half the data on the builds list.",
      },
      {
        type: "fix",
        description:
          "On slow phones, the home page and the builds list show their heading and controls right away, instead of a blank page until everything has loaded.",
      },
      {
        type: "fix",
        description:
          "The home page, the builds list and item pages show up sooner on slow phones.",
      },
      {
        type: "fix",
        description:
          "Screen readers announce the sort menu's name on Builds and Browse, and the lists have a heading to jump to.",
      },
    ],
  },
  {
    date: "2026-12-24",
    changes: [
      {
        type: "fix",
        description:
          '"Reduce forma" is up to three times faster, so the page freezes for less time.',
      },
      {
        type: "fix",
        description:
          "Filtering, sorting, searching, and paging on My Builds and Bookmarks responds faster: the list no longer waits for a sign-in check first.",
      },
      {
        type: "fix",
        description:
          "You stay signed in as long as you visit at least once a week. Before, you could be signed out after seven days even if you came back every day.",
      },
      {
        type: "fix",
        description:
          "Saving a build opens its page sooner. If the page can't reload the build right after a save, it shows what you saved instead of the old version.",
      },
      {
        type: "fix",
        description:
          "Embedded builds appear sooner, most of all on desktop: the loading text no longer stays up after the build has arrived.",
      },
      {
        type: "fix",
        description:
          "Build cards on the home page and in Community Builds go straight to the current item image, instead of loading an old one first.",
      },
      {
        type: "fix",
        description:
          "Pages show up a little sooner on slow connections: they no longer wait for the Settings window and the Browse filters to download.",
      },
      {
        type: "fix",
        description:
          "The home page, the builds list and build pages open faster, most of all on a first visit.",
      },
      {
        type: "fix",
        description:
          "Opening the site just after an update could leave it blank on every later visit. It now loads again on the next visit.",
      },
      {
        type: "fix",
        description:
          "Embedded builds load faster: the game data they need now downloads alongside the build instead of after it.",
      },
      {
        type: "fix",
        description:
          "The home page no longer jumps down when the featured Warframe image loads on your first visit.",
      },
      {
        type: "fix",
        description:
          "Build lists use less data on phones: card images load as you scroll to them.",
      },
      {
        type: "fix",
        description:
          "Profile photos load faster: they now download at a small size instead of full size.",
      },
      {
        type: "fix",
        description:
          "Scan Aquatic Lifeforms, the third Oxylus precept, is now in the mod list.",
      },
      {
        type: "fix",
        description:
          "Metamorphic Magazine, Combat Reload, Eximus Advantage, and Range Advantage are back. All four are still in the game, but dropped out of the game data export in December, and the editor lost them with it.",
      },
      {
        type: "fix",
        description:
          "Builds open a little faster from a list: the item's data now downloads alongside the build instead of after it.",
      },
    ],
  },
  {
    date: "2026-12-23",
    changes: [
      {
        type: "fix",
        description:
          "Zaw stats now match the wiki: grip damage and speed, the crit or status penalty on Vargeet and Ekwana links, and two-handed damage. Korb is a one-handed grip.",
      },
      {
        type: "fix",
        description:
          "Deleting every variant except Main no longer loses the guide written for Main.",
      },
      {
        type: "fix",
        description:
          "Kullervo Prime's stats at rank 30 are correct: 100 more health and armor than before, and no shields.",
      },
      {
        type: "fix",
        description:
          "Arch-guns now have release dates, so sorting by date puts them in the right place.",
      },
      {
        type: "feat",
        description:
          "Add variants from other builds of the same item: paste their links in the editor and pick the variants you want. It points out settings that differ, like the bonus element.",
      },
      {
        type: "feat",
        description:
          "Once a build fits its capacity, Reduce forma looks for a plan that needs fewer forma. It re-plans the polarities for all variants together and keeps shared mods in the same slots where it can.",
      },
      {
        type: "feat",
        description:
          "Reduce forma also works across variants that each have their own forma: it looks for one set of forma that fits them all, and each keeps its own Archon Shards. It also offers plans with the same number of forma but fewer Omni Forma, and when more regular forma could replace Omni Forma, you can pick Least Omni Forma. The plan is now shown on the mod grid, with changed polarities outlined and moved mods marked.",
      },
      {
        type: "feat",
        description:
          "A Polarities button above the mod grid shows every slot's polarity without the mods, on builds and in the editor.",
      },
      {
        type: "fix",
        description:
          "Auto-fix no longer changes a build's elemental combinations when it moves mods to fit capacity.",
      },
      {
        type: "feat",
        description:
          "When regular forma alone can't fit every variant, Auto-fix lets you choose between moving mods and using Omni Forma with every mod left in place.",
      },
      {
        type: "fix",
        description:
          "Undo right after an edit takes back that edit, not the one before it. Arrow keys in the editor follow the mod grid as it is drawn, on companions and the Plexus too.",
      },
      {
        type: "fix",
        description:
          "Edit history now shows changes to Amps, Focus schools, forms, Rivens and alternate mods, and no longer lists shard changes nobody made.",
      },
      {
        type: "fix",
        description:
          "Page numbers on build, organization and profile lists are real links, so you can open one in a new tab. Organization forms explain what went wrong in plain words.",
      },
      {
        type: "fix",
        description:
          "The guide preview in the editor looks like the published guide, and hovering a mod that uses no capacity no longer shows a drain.",
      },
      {
        type: "fix",
        description:
          "Sirius & Orion now show each form's innate mod slot polarities: Vazarin, Naramon and Any on Sirius, Madurai, Naramon and Any on Orion.",
      },
    ],
  },
  {
    date: "2026-12-20",
    changes: [
      {
        type: "fix",
        description:
          "Overframe imports recognize the mods and arcanes added in Updates 44 and 45, such as the Sensate mods and Shotgun Chipflip.",
      },
      {
        type: "feat",
        description:
          "Overframe imports can update a variant of one of your existing builds instead of making a new one. Pick the build and variant once and it stays linked, so each Overframe build can keep its own variant up to date. The name, shards and other variants stay as they are, and the guide too unless you choose to replace it.",
      },
      {
        type: "fix",
        description:
          "The Overframe bookmarklet works again when the browser blocks clipboard access, and Arcane Thermodynamic now imports.",
      },
      {
        type: "fix",
        description:
          "With a separate guide per variant, a variant you haven't written a guide for no longer shows the build-wide guide.",
      },
    ],
  },
  {
    date: "2026-12-18",
    changes: [
      {
        type: "fix",
        description:
          "Saving right after an edit no longer leaves an unsaved draft behind, so reopening the editor doesn't offer to restore a build you already saved.",
      },
      {
        type: "fix",
        description:
          "Riven values outside what a max-rank riven rolls can be saved again. The range under each stat still flags them.",
      },
    ],
  },
  {
    date: "2026-12-16",
    changes: [
      {
        type: "fix",
        description:
          "Dual Coda Torxica now has a bonus element slot, like the other Coda weapons.",
      },
    ],
  },
  {
    date: "2026-12-13",
    changes: [
      {
        type: "feat",
        description:
          "Reporting a problem is easier to find. Item pages, a build's ⋯ menu and your account menu now have a report link. When a mod search finds nothing, it offers to report the missing mod. Reports from an item page or a mod search come with the type and title filled in.",
      },
      {
        type: "fix",
        description:
          "Corecracker, Brysko's exalted revolver, now takes Pistol mods and secondary arcanes. Before, its mod list was empty and its arcane slot offered melee arcanes.",
      },
    ],
  },
  {
    date: "2026-12-09",
    changes: [
      {
        type: "fix",
        description:
          'Links to Arsenyx shared on Discord and other apps no longer say "Arsenyx" twice in the preview: the title is now just the build or page name.',
      },
    ],
  },
  {
    date: "2026-12-04",
    changes: [
      {
        type: "fix",
        description:
          "Pages no longer jump as they finish loading: the footer used to flash up the screen and get pushed down once the page arrived, most noticeably in the build editor. Build pictures on the home and Builds pages also show up sooner.",
      },
    ],
  },
  {
    date: "2026-12-02",
    changes: [
      {
        type: "fix",
        description:
          "The riven editor no longer saves a stat a riven can't roll, like +999% Critical Damage: Confirm stays off until every value is within its range.",
      },
      {
        type: "feat",
        description:
          "The riven editor now shows the range each stat can roll on your weapon, and warns when a value is outside it. Builds made before Update 44.1.3 removed riven dispositions get a note that their riven's numbers may no longer match the game, until the riven is confirmed again in the editor.",
      },
      {
        type: "fix",
        description:
          "Sniper Ammo Mutation and Primed Sniper Ammo Mutation now show up for every weapon that uses sniper ammo in the game, not just sniper rifles: bows like the Kuva Bramma and Lenz, launchers like the Torid and Ogris, and spearguns like the Ferrox.",
      },
    ],
  },
  {
    date: "2026-11-29",
    changes: [
      {
        type: "fix",
        description:
          "The build editor and build pages open faster, especially on phones: their code downloads alongside the page instead of after it, mod art in the editor's mod list loads as you scroll to it, and the guide's text editor loads only when you reach it.",
      },
      {
        type: "fix",
        description:
          "The home page gets you to builds faster: a search box, links to every item category, this month's most viewed community builds and the newest items in the game.",
      },
      {
        type: "fix",
        description:
          "In the search palette (Ctrl K), hovering a row no longer moves the selection; Enter opens the row you picked with the keyboard.",
      },
    ],
  },
  {
    date: "2026-11-20",
    changes: [
      {
        type: "fix",
        description:
          "The build editor and build pages load faster: the game data they need now downloads alongside the page instead of after it.",
      },
    ],
  },
  {
    date: "2026-11-19",
    changes: [
      {
        type: "fix",
        description:
          "The build editor works better from the keyboard and with screen readers: Tab now reaches the selected mod or arcane slot and the arrow keys carry focus with them, Escape in the mod search takes you back to your slot, and slots, Archon shards and the Reactor/Catalyst switch now say what they are. The Aura, Exilus and Arcane labels on empty slots are easier to read, and the keyboard hints no longer show on phones.",
      },
    ],
  },
  {
    date: "2026-11-17",
    changes: [
      {
        type: "fix",
        description:
          "Rifles and launchers can equip Rifle Ammo Mutation, Primed Rifle Ammo Mutation and the other assault rifle mods again (Tainted Mag, Tactical Reload, Gun Glide, Overview, Guided Ordnance, Spring-Loaded Chamber).",
      },
      {
        type: "feat",
        description:
          "Your recent issue reports now show whether they're still open, closed, not planned or a duplicate, and how many replies they have on GitHub. Reports also include your browser, window size and site version, so problems are easier to reproduce.",
      },
      {
        type: "feat",
        description:
          "Report bugs, wrong game data and ideas right from the site: \"Report an Issue\" in the footer or the command palette opens a quick form with the page you're on already filled in, and your report becomes a GitHub issue that credits your GitHub account, so you're notified when someone replies.",
      },
    ],
  },
  {
    date: "2026-11-15",
    changes: [
      {
        type: "feat",
        description:
          "Org admins can now choose, in the org's settings, whether members may delete the builds they published under the org, and how long an author has to take a build back after publishing it there (off, 15 minutes, an hour, a day or a week). Deletion stays admin-only with an hour to take it back unless an admin changes it.",
      },
      {
        type: "feat",
        description:
          "Builds published under an organization now belong to the organization. Members can still edit them, but only the org's admins can delete one or move it out of the org, and they stay up when their author leaves or deletes their account. Published to the wrong org by mistake? You can still delete it or take it back yourself for an hour. Org admins get a \"Recently deleted\" list in the org's settings to bring back anything deleted in the last 90 days, on its old link and with its likes and bookmarks, and can restore an earlier version of an org build from its edit history if someone edits it into nonsense.",
      },
    ],
  },
  {
    date: "2026-11-10",
    changes: [
      {
        type: "fix",
        description:
          "Mod hover cards now unfold out of the card you're pointing at, the art opening above while the name and stats slide down like a drawer, instead of zooming in from a sliver. A slot's Alternate mod now shows in full right next to it when you hover or tap the slot, so you can compare the two, and its drain now reflects that slot's forma. Dropping a mod into the same slot twice in quick succession shows the landing flash both times, a drag you let go of over empty space slides the mod back to where it came from, and the remove buttons on slots are always visible on touch tablets.",
      },
    ],
  },
  {
    date: "2026-11-07",
    changes: [
      {
        type: "fix",
        description:
          "Long links in build guides now wrap instead of running off the side of the page on phones.",
      },
      {
        type: "fix",
        description:
          "The build editor is harder to trip up. Enter in an empty mod search no longer places a random mod, the mod Enter will place is outlined, and a search with no results says so (and offers to reset filters). When a mod can't go anywhere you're told instead of nothing happening. Escape on a search result or mid-drag no longer also deselects your slot, scrolling mid-drag drops into the right slot, slots that won't take a dragged mod turn red, and +/- after a drag ranks the mod you dropped. Moving a mod keeps its Alternate only where that's allowed.",
      },
      {
        type: "fix",
        description:
          "Riven entry: Enter confirms, a stray click outside no longer throws away your stats, \"12,5\" works, half-filled stats are flagged instead of silently dropped, and fixing a riven's stats keeps its rank. Saving: Retry after a failed save saves your current build (and can't post it twice), errors are plain sentences instead of codes, signing in from Save brings you back to the editor, and edits made just before leaving the page or closing the tab are kept in your draft. The visibility dialog resets when reopened, waits for your orgs to load, and is clear that changes apply when you save. Capacity shows how far over you are, auto-forma says what it changed, and the variant tabs got a cleaner look.",
      },
      {
        type: "fix",
        description:
          "Build pages feel snappier: like and bookmark no longer flash when pressed, the mod hover card pops in faster, the max-rank line no longer replays every time you hover a mod, and the page shows a skeleton while loading. Your own build's like button now explains why it's greyed out, and long build names show in full on hover. Mod drops in the editor land without the bounce, and the Warframes, Operators and Necramechs tabs on Browse drop the label that just repeated the tab name.",
      },
      {
        type: "fix",
        description:
          "Profiles and organizations hold up better too: avatars that fail to load fall back to an initial, names starting with an emoji get a proper initial, long links in bios and descriptions wrap instead of running off the card, and long names show in full on hover, and every card on the page is the same height. Cards on Browse, Profiles and Organizations also respond when pressed.",
      },
      {
        type: "fix",
        description:
          "Build cards hold up better with long names and big numbers: long build, author and org names end in … with the full name on hover, like and view counts are shortened (1.3K, 12M), removed items show a placeholder instead of a broken image, and stats stay on one line. Cards also give a little press feedback, and the list no longer flickers when a page loads quickly.",
      },
      {
        type: "fix",
        description:
          "The build name field in the editor now stops at 120 characters, the most a build can save, instead of failing when you save.",
      },
      {
        type: "fix",
        description:
          "Secondary kitguns (Catchmoon, Gaze, Rattleguts, Sporelacer, Tombfinger, Vermisplicer) show their real crit, status, fire rate and damage in the build editor again, instead of all zeros.",
      },
      {
        type: "fix",
        description:
          "Changing your display name no longer removes your profile picture. If yours disappeared, sign out and back in to get it back.",
      },
      {
        type: "fix",
        description:
          'Switching a build between shared and per-variant forma now shows up in its edit history, along with the forma and Archon Shards it replaced, instead of "No loadout changes".',
      },
      {
        type: "fix",
        description:
          "Switching variants on a build page no longer drops the back link in Related builds.",
      },
      {
        type: "fix",
        description:
          "The polarity picker no longer pops back open by itself after you press Escape and select the slot again.",
      },
    ],
  },
  {
    date: "2026-11-06",
    changes: [
      {
        type: "fix",
        description:
          "Item, mod and arcane images download faster. Most of them now use a smaller image format, so Browse and build pages fill in sooner, especially on slow connections.",
      },
      {
        type: "fix",
        description:
          "The Has guide and Has archon shards filters now work on profile and organization pages.",
      },
      {
        type: "fix",
        description:
          "Adding or switching a variant now saves your draft right away. Share links open with the build's name, and opening one no longer silently replaces your own unsaved draft: you get a toast to restore it.",
      },
      {
        type: "fix",
        description:
          "Build pages show innate Incarnon weapons with Incarnon on, matching the editor, and zaw and kitgun builds without saved parts show their default parts.",
      },
      {
        type: "fix",
        description:
          "Arcane changes now show up in a build's edit history, and partner links to a twin-frame's second form work.",
      },
      {
        type: "fix",
        description:
          "Overframe imports put weapon slots in the right place and no longer turn unknown polarities into Universal Forma.",
      },
      {
        type: "refactor",
        description:
          "A large cleanup under the hood: the header no longer reloads on every page change, and link previews show the same titles and descriptions as the page.",
      },
      {
        type: "feat",
        description:
          'Variants can now each have their own forma and Archon Shards. In the editor, the "Forma & shards" button next to the variant tabs switches between "shared" (the default, like configs of one item in-game) and "per variant". A new variant then starts with no forma, and Auto Forma plans only the variant you\'re editing. Build cards show the highest forma count of any variant.',
      },
    ],
  },
  {
    date: "2026-11-04",
    changes: [
      {
        type: "feat",
        description:
          "Operator and Drifter builds now include a Tektolyst Artifact: five slots for Antique mods (no capacity or Forma, and no duplicates) plus an Artifact Arcane slot for the Zid-An arcanes.",
      },
      {
        type: "fix",
        description:
          "Operator share links keep each arcane in its own slot. An Amp arcane no longer lands in an Operator Arcane slot when the slots before it are empty.",
      },
      {
        type: "fix",
        description:
          "The Operator portrait in build embeds shows the head instead of the torso.",
      },
    ],
  },
  {
    date: "2026-11-03",
    changes: [
      {
        type: "fix",
        description:
          "Pages load faster. Build pages start loading without waiting on the server, the front page's featured Warframe shows up sooner, the site font is served by Arsenyx instead of Google (so it also works where Google is blocked), and mod card art stays cached between visits.",
      },
      {
        type: "fix",
        description:
          "Operator cards on the Browse page now show the Operator's head instead of a close-up of the torso.",
      },
      {
        type: "feat",
        description:
          "Operator and Drifter builds. Pick a Focus School and an Amp (Mote Amp, Sirocco, or any modular Prism-Scaffold-Brace combination such as 7-7-7), then fill two Operator Arcane and two Amp Arcane slots. Embeds show the school and Amp too.",
      },
    ],
  },
  {
    date: "2026-10-31",
    changes: [
      {
        type: "feat",
        description:
          "You can now dislike a build. Like and dislike are either-or: picking one clears the other, and clicking it again takes it back. You still can't like or dislike your own builds.",
      },
      {
        type: "feat",
        description:
          "Situational Incarnon perks now count when you turn on Max stacks in the stats panel. That covers perks like Headcracker, Ready Retaliation, Lethal Impetus, Haven Foray, and Prelude of Might, applied at their full stack count. Perks that trigger on weapon swap or only on weakpoint hits still aren't counted.",
      },
      {
        type: "fix",
        description:
          "Kuva and Tenet weapons with an innate element now combine elements in the same order as the game. The progenitor bonus element counts as a second innate element, so on a Tenet Glaxion (Cold) with bonus Electricity, a Toxin mod now makes Viral + Electricity instead of Corrosive + Cold.",
      },
    ],
  },
  {
    date: "2026-10-27",
    changes: [
      {
        type: "feat",
        description:
          "Hover a Warframe ability to see its stats with your build applied: damage, duration, range, energy cost, and more, scaled by your Strength, Duration, Range, and Efficiency. Subsumed Helminth abilities show their Helminth values. The numbers are max rank and come from the Warframe wiki, which covers most frames; the newest few, like Dante, Koumei, Temple, and Uriel, don't have stats there yet.",
      },
      {
        type: "fix",
        description:
          "Incarnon evolution perks now change your weapon's stats. Always-on bonuses such as Survivor's Edge, Critical Parallel, the +Base Damage tier 2 perks, Rapid Reinforcement, and Extended Volley are counted in the stats panel. Bonuses that only trigger in certain situations are not counted yet.",
      },
      {
        type: "fix",
        description:
          "Weapons with a second Incarnon Form attack, like Braton's AoE, no longer show it in the stats panel while Incarnon is turned off.",
      },
    ],
  },
  {
    date: "2026-10-25",
    changes: [
      {
        type: "fix",
        description:
          'Reopening the editor with an unsaved draft brings back your build name and guide text, not just your mods, and shows the "Draft restored" message with its Discard / Reset to saved button again.',
      },
      {
        type: "fix",
        description:
          "Galvanized mods now count their on-kill stacks. Turn on Max stacks in the stats panel and Galvanized Chamber, Diffusion, Hell, Steel, Elementalist, and Acceleration add their full stacked bonus. The toggle never appeared for them before because any bonus written as lasting a few seconds wasn't being read. The same fix brings in around 60 other timed buffs, such as Kill Switch, Berserker Fury, Merciless, Deadhead, Dexterity, Frostbite, Blight, and Cascadia Flare.",
      },
      {
        type: "fix",
        description:
          "Bonuses that only apply while something is happening no longer count all the time. Arcane Crepuscular's invisibility bonus, Pax Bolt, Biting Frost, Sharpshooter, Cascadia Overcharge, and the Magus arcanes now wait for Max stacks. Buffs for someone else are left out entirely: Shepherd's companion buff, Lohk Canticle's ally fire rate, and Arcane Precision's secondary-weapon damage. Merciless and Deadhead no longer count their passive twice, and Fired Up and Cascadia Flare now stop at 20 and 40 stacks, as the game does.",
      },
      {
        type: "fix",
        description:
          "The Overframe import page goes straight to the bookmarklet. Pasting an Overframe URL hasn't worked since Overframe started blocking automated requests, so that box is gone.",
      },
      {
        type: "fix",
        description:
          "A malformed share link no longer crashes the editor, and the site no longer loads as a blank page in browsers that block site storage.",
      },
      {
        type: "fix",
        description:
          "Unsaved editor drafts keep autosaving after you've worked on many builds. Once browser storage filled up, new drafts silently stopped saving; the oldest drafts now make room instead.",
      },
      {
        type: "fix",
        description:
          'A wrong or broken link now shows a proper page with the site header and a way back, instead of a blank screen reading "Not Found". If liking, bookmarking, forking, deleting, or linking a build fails, you now get a message saying so instead of the button quietly flipping back.',
      },
      {
        type: "feat",
        description:
          "Build cards named after their item show the item's category instead of repeating the name, editor header buttons show proper tooltips (with shortcuts for undo and redo), and the site shows the Arsenyx name while it loads instead of a blank screen.",
      },
    ],
  },
  {
    date: "2026-10-22",
    changes: [
      {
        type: "feat",
        description:
          "A filled mod slot can now carry an Alternate: a second mod you'd consider in its place. Add one with the + alt button in the slot's toolbar, rank it with − and + while hovering it, and remove it with the × on its card. It peeks out from behind the main mod in both the editor and the build page, and saves per variant. Alternates stay out of capacity, stats, and forma counts, so the numbers always describe the build as equipped.",
      },
      {
        type: "feat",
        description:
          "The riven dialog offers the spliced stats from Update 44.1: the six elements, Status Damage, damage against Orokin, Scaldra, and Techrot, plus class-specific stats such as Heavy Attack Wind Up Speed and Parry Angle on melee, and Weakpoint Critical Chance and Ammo Efficiency on guns. Spliced stats are always positive, so they only appear in the positive rows. The spliced elements feed the stats panel. The others show on the card, but the stat engine doesn't model them yet, so they don't change the numbers.",
      },
      {
        type: "fix",
        description:
          "Placing a mod from the search box clears the search. Typing a name and pressing Enter quickly could place whichever mod was at the top of the unfiltered list, because the results hadn't caught up with what you'd typed yet. Enter now always places the first match for the text actually in the box, then empties the box so you can type the next name straight away.",
      },
      {
        type: "fix",
        description:
          "Narin reaches 300 max energy at rank 30 instead of 250. She gains +100 energy at rank 30 rather than the usual +50, and the editor hadn't been told.",
      },
      {
        type: "fix",
        description:
          "Shade Prime, Helios Prime, and Odonata Prime can equip the precepts and mods their base versions can: Ghost, Revenge, and Ambush on Shade Prime, Investigator, Detect Vulnerability, and Targeting Receptor on Helios Prime, and Energy Field on Odonata Prime. They were missing from search on the Primes.",
      },
      {
        type: "fix",
        description:
          "Cold Front can go in the Exilus slot, and eleven mods that were wrongly marked untradable now show as tradable, including Butcher's Revelry, Primed Redirection, Primed Deadly Efficiency, Brood's Oversurge, and Vampiric Grasp. Their game-data IDs had drifted apart from the wiki's, so their flags never got matched up.",
      },
      {
        type: "chore",
        description:
          "Game data refreshed. Steflos Prime and Corufell Prime now have their full stats, polarities, and weapon class, so they show up as a Shotgun and a Heavy Scythe with the right mods. Nunchasa and Aksondol have corrected polarities, and Aksondol fires 4 projectiles a second rather than 10 hitscan shots. Galvanized Scope's second bonus now reads On Weak Point Kill, and Sharpshooter lost its placeholder text.",
      },
    ],
  },
  {
    date: "2026-10-08",
    changes: [
      {
        type: "fix",
        description:
          "Rivens with more than one element combine them in the right order. The game applies a riven's elements from the bottom of the card up, but the stats panel read them top-down, which could produce the wrong combined element.",
      },
    ],
  },
  {
    date: "2026-10-01",
    changes: [
      {
        type: "fix",
        description:
          "Sacrificial Steel adds its critical chance again, and Vigilante Fervor and Vile Precision add their fire rate. A note in brackets after the stat, like (x2 for Heavy Attacks), stopped the stat from being read at all, so the mods contributed nothing.",
      },
    ],
  },
  {
    date: "2026-09-28",
    changes: [
      {
        type: "fix",
        description:
          "Riven Range, Punch Through, Combo Duration, and Initial Combo are flat values, as they are in-game. A +1.5 Range riven read as +1.5% and added 1.5% of the weapon's base range. It now reads +1.5 and adds 1.5 m.",
      },
    ],
  },
  {
    date: "2026-09-25",
    changes: [
      {
        type: "chore",
        description:
          "Update 44 is in: Narin, Citrine Prime, Nunchasa, Steflos Prime, Aksondol, and Corufell Prime, plus the new mods Brood's Oversurge, Cold Front, Gastroparesis, and Infernum. Ability text for around fifteen frames, Banshee and Frost among them, and stats on about thirty weapons follow the update. Augmented Sonar is no longer in the game, so builds that use it will show it as missing. The front page lists the new arrivals, with Narin in the hero spot.",
      },
      {
        type: "fix",
        description:
          "Tapping an Incarnon tier on a build page shows the perk chosen for it. The perk only showed in a hover tooltip, which never opens on a phone.",
      },
    ],
  },
  {
    date: "2026-09-09",
    changes: [
      {
        type: "fix",
        description:
          "Quick Thinking, Maglev, and Clashing Forest are back. All three are still in the game, but dropped out of the game data export in June, and the editor lost them with it.",
      },
    ],
  },
  {
    date: "2026-09-05",
    changes: [
      {
        type: "fix",
        description:
          "Forma counts are lower, and correct, for builds that change their Aura or Exilus polarity. Since Update 38.5 an item that has been polarized once can swap polarities between any slot, Aura and Exilus included, so what matters is which polarities a build needs, not which slot each sits in. The count used to treat Aura, Exilus, and the normal slots separately, and overstated the cost by one or two. The Stance slot still counts on its own, since its polarity can't be swapped.",
      },
      {
        type: "fix",
        description:
          "GitHub accounts with a hyphen in the username can sign up. Sign-in failed before the account was created, every time, so there was no way past it.",
      },
      {
        type: "fix",
        description:
          "Beast claws no longer offer companion precepts such as Fetch and Scavenge. Those go on the companion itself, not on its claws.",
      },
      {
        type: "fix",
        description:
          "Sirius & Orion's ability text no longer shows raw placeholders like |LEFT_ATTACK| and |DAMAGE_TYPE|.",
      },
    ],
  },
  {
    date: "2026-09-03",
    changes: [
      {
        type: "chore",
        description:
          "Each account can now own at most three organizations, and organization names are capped at 32 characters. Someone had been creating organizations in bulk with the name field used as an advert, and the directory turned into their billboard. The create form disappears from settings once you're an admin of three; being invited to other people's orgs is unaffected.",
      },
      {
        type: "chore",
        description:
          "The terms now spell out a rule that was always implied: build titles, org names, descriptions, and profile fields are for naming things, not for self-promotion. Linking your own video or article from inside a guide is still fine.",
      },
    ],
  },
  {
    date: "2026-08-15",
    changes: [
      {
        type: "feat",
        description:
          "Every save on a build now records who saved it and what changed, and a History button in the viewer header opens the log. Each entry lists the mods added, removed, and re-ranked, per variant. Anyone who can edit the build can read it, which on an org build means everyone in the org, so it's clear who touched what. Saves from the same person inside half an hour fold into a single entry, otherwise one editing session would fill the log on its own. The log describes changes rather than storing copies of the build, so it can't roll one back.",
      },
      {
        type: "fix",
        description:
          "Ctrl and Cmd with + or − zoom the browser again while you're in the build editor. With a slot selected, the editor read those as rank up and rank down and swallowed the shortcut before the browser saw it. The bare − and = keys still change the rank of the selected mod.",
      },
      {
        type: "fix",
        description:
          "A riven with a −100% Reload Speed no longer breaks the stats panel. Reload time divides the base time by the reload speed multiplier, which at −100% is a division by zero, so the panel reported an infinite reload — and worse than −100% turned it negative. The riven dialog also keeps the values you type inside a sane range now.",
      },
      {
        type: "fix",
        description:
          "Tab from the mod search box no longer strands you on a mod you can't pick. When nothing in the results was selectable, Tab moved focus onto the first dimmed card, which by design ignores Enter, the arrow keys, and Escape. Tab now passes through and moves focus on as usual.",
      },
      {
        type: "fix",
        description:
          "Pressing / on a build list focuses the search box, which is what the / hint sitting next to it has been promising all along. The hint showed on community builds, your own builds, bookmarks, profiles, and org pages, but no page there ever listened for the key. The ? shortcut list knows about it now too.",
      },
      {
        type: "fix",
        description:
          "The mod search box and the Sort, Rarity, Polarity, and game-mode dropdowns beside it now announce what they do to a screen reader. Until now they were one unlabelled text field and four unlabelled dropdowns in a row.",
      },
      {
        type: "fix",
        description:
          "A build editor link with a malformed item name shows Not Found instead of loading an unrelated data file and rendering a broken editor around it.",
      },
    ],
  },
  {
    date: "2026-08-12",
    changes: [
      {
        type: "feat",
        description:
          "You can now find other people on Arsenyx. A new Profiles directory lists build authors, searchable by display name or username, and the organizations directory gained the same search box. Both sit in the header nav and in Ctrl+K, which can open either directory or run what you've typed as a search against it. Press / to focus the search box on either page.",
      },
      {
        type: "feat",
        description:
          'Starting a second variant as a copy of your current build takes one click. Builds with a single variant now show "+ Copy" beside "+ Variant": Copy duplicates what you have, Variant starts empty. Duplicating used to live only in the gear menu, which doesn\'t appear until a second variant already exists.',
      },
      {
        type: "fix",
        description:
          "Builds you published under an organization now appear on your own profile and count toward your build, like, and view totals. If you published only through an org, your profile showed 0 builds, 0 likes, and 0 views to everyone except you. Builds where you opted out of author attribution at publish time stay off your profile, since that's what the option is for.",
      },
      {
        type: "chore",
        description:
          "Game data refreshed to the latest Warframe build. The Shedu and Bubonico now read as Rifle and Shotgun rather than Arm-Cannon, matching the wiki, and the Balefire Charger, Glory, and Noctua no longer offer pistol mods restricted to non-AoE weapons after an upstream change to how those three are tagged.",
      },
    ],
  },
  {
    date: "2026-08-11",
    changes: [
      {
        type: "fix",
        description:
          'Signing in with GitHub works again. Since 10 August anyone who already had an account was turned away with "username is already taken" — and the name it collided with was their own. An auth library update started re-checking the username on every sign-in, and on the GitHub callback it can\'t yet tell who is signing in, so every returning user looked like a stranger claiming a taken name. Your username is now set once, at sign-up, and left alone after that. Renaming on GitHub no longer moves your profile URL out from under existing links, and no longer overwrites the display name you chose in settings. Your avatar and name still refresh from GitHub each sign-in.',
      },
    ],
  },
  {
    date: "2026-08-08",
    changes: [
      {
        type: "feat",
        description:
          "Following a related build now leaves a way back. Open a build from another build's related strip and the one you came from is pinned to the front of that strip, with a back arrow, on the same variant tab you left. It's tied to that step in your history, so it survives a reload and back/forward, and a build opened from a pasted link or a search result shows no back link at all.",
      },
      {
        type: "fix",
        description:
          "The search box on build lists stops eating characters. Typing quickly could delete what you'd just written: the input was being re-seeded from the URL, which lagged a few hundred milliseconds behind, so the stale value overwrote everything typed since. This affects /builds, your builds, bookmarks, profiles, and org pages.",
      },
      {
        type: "feat",
        description:
          "Rivens start at 18 drain instead of 0, matching a max-rank riven in-game, so a build's capacity readout is right without correcting the field by hand. It's still editable, and existing builds keep the drain they were saved with.",
      },
    ],
  },
  {
    date: "2026-08-04",
    changes: [
      {
        type: "fix",
        description:
          "Universal (Aura Forma) polarity slots show their glyph again and count as polarized: Dante's, Protea's, and Protea Prime's aura slots, plus Vinquibus's normal and stance slots. The wiki spells that polarity \"Aura\" wherever it sits, and the importer passed the token through unrecognized, so those slots rendered empty.",
      },
      {
        type: "fix",
        description:
          "Ash's Shadow Clones and Shadow Clones (Prime) can equip Covert Lethality, which the game allows. Their mods come from the generic Melee pool, so the Daggers-exclusive mod never reached the picker. The other dagger-only mods and stances they can't use stay hidden.",
      },
      {
        type: "fix",
        description:
          'The public API\'s hasGuide and hasShards filters work. Only the literal value "1" ever parsed, and a false value was treated the same as omitting the filter, so there was no way to ask for builds without a guide or without shards. Both now accept 1/0, true/false, yes/no, on/off and filter in either direction.',
      },
      {
        type: "chore",
        description:
          "The API reference documents the ?item and ?limit parameters on /builds (previously undocumented), explains how to look up an item's uniqueName from the static catalog, and lists the anonymous rate limit alongside the per-user ones.",
      },
      {
        type: "chore",
        description:
          "Build and build-list pages open faster: they're cached longer at the edge, and build-page previews no longer re-parse the whole image catalog on every miss. The public read routes also got abuse hardening: a cap on how deep pagination can go, an IP rate limit on auth endpoints, and a cache-eligibility check that can no longer be bypassed with a forged cookie.",
      },
    ],
  },
  {
    date: "2026-08-01",
    changes: [
      {
        type: "fix",
        description:
          "Saving a build updates it everywhere right away. Edits, likes, and admin toggles could keep showing their old values for up to a minute: on build lists, on your profile, and sometimes on the build page itself, because a database-layer cache served the pre-write row back regardless of who was asking.",
      },
    ],
  },
  {
    date: "2026-07-27",
    changes: [
      {
        type: "fix",
        description:
          "Lizzie (Temple's exalted primary) offers Primary arcanes instead of melee ones, and Neutralizer stops offering Secondary arcanes. The arcane pool for exalted weapons used to be guessed from the weapon's name and trigger; it now follows the same slot the weapon mods from. Artemis Bow still gets Longbow Sharpshot, and no exalted gun sees shotgun or kitgun arcanes any more.",
      },
      {
        type: "fix",
        description:
          "Elemental mods now do something on weapons whose only base damage is a combined element: Lizzie's Viral/Magnetic/Cold/Corrosive waves, the Nukor's pure Radiation. Their base counted as zero, so every elemental mod added exactly nothing to the total.",
      },
    ],
  },
  {
    date: "2026-07-22",
    changes: [
      {
        type: "feat",
        description:
          "Build lists can be sorted by name, A-Z or Z-A, on /builds, org pages, profiles, and your bookmarks.",
      },
    ],
  },
  {
    date: "2026-07-17",
    changes: [
      {
        type: "feat",
        description:
          "Profiles now show the organizations a user belongs to as clickable chips under their name. Verified orgs get the purple treatment. No more digging through the directory to find someone's org.",
      },
      {
        type: "feat",
        description:
          "Your organizations are now one click away: the account menu in the header lists every org you're a member of.",
      },
      {
        type: "fix",
        description:
          "The related-builds picker now only suggests builds you can actually link: your own and your org's. It used to search all public builds site-wide, so picking someone else's build always failed with a permission error.",
      },
    ],
  },
  {
    date: "2026-07-16",
    changes: [
      {
        type: "feat",
        description:
          'As the owner you can now drag the related-build chips to reorder them, and each link can point at a specific variant of the partner build, which helps when a companion build only makes sense with one config. For viewers, long strips now collapse behind a "Show all" toggle with a name filter.',
      },
      {
        type: "fix",
        description:
          "Linking, unlinking, or reordering a related build no longer visually reverts a split second after the action. The change always saved; a stale refetch was just clobbering it in the UI until you reloaded.",
      },
      {
        type: "fix",
        description:
          "Incarnon evolution perks now show the values for the variant you're actually building. Perks grant different numbers per variant (Sicarus Feigned Retreat is +50 on Sicarus but +40 on Sicarus Prime), and the planner used to show the base weapon's numbers everywhere. Several wrong base values on Furis, Lato, and Braton perks got fixed along the way, and Dex Furis no longer offers an Incarnon toggle it can't actually use.",
      },
      {
        type: "fix",
        description:
          "The melee riven stat list matches the current game: added Critical Chance for Slide Attack, Initial Combo, Heavy Attack Efficiency, and Chance to Gain Combo Count; dropped the retired pre-Melee-3.0 Channeling stats. Builds saved with the old stat names still parse.",
      },
      {
        type: "fix",
        description:
          "Venari and Venari Prime now offer Kavat Claws mods like Swipe in their mod picker. Their claws are Kavat Claws variants, but a data quirk left the pool empty.",
      },
      {
        type: "fix",
        description:
          "Primed Steady Hands, Primed Rifle Ammo Mutation, and Primed Shotgun Ammo Mutation are exilus-eligible again, matching their base mods. The Primed variants were missing the exilus flag in the source data, so they'd only fit a normal slot.",
      },
      {
        type: "fix",
        description:
          "Eject Magazine, Tactical Reload, and Lock and Load show up in the mod picker's default PvE view. They're internally filed as Conclave mods but are usable in both modes, so the picker was hiding them.",
      },
      {
        type: "fix",
        description:
          "The mod picker's filter bar no longer crushes the search box on smaller screens. The filters now wrap onto their own rows below large-desktop widths.",
      },
    ],
  },
  {
    date: "2026-07-14",
    changes: [
      {
        type: "fix",
        description:
          "Umbral Vitality, Fiber, and Intensify now scale correctly within the Umbral set bonus. They used to share one multiplier, which shorted health and armor and would have overpaid ability strength. Each mod now applies its own rate, matching the in-game numbers.",
      },
      {
        type: "chore",
        description: "Game data refreshed to the latest Warframe build.",
      },
    ],
  },
  {
    date: "2026-07-06",
    changes: [
      {
        type: "fix",
        description:
          "Arcane Crepuscular is back in the warframe arcane picker. A game-data refresh on July 1 fixed its icon but dropped its equip-slot data along the way, so it disappeared from every picker even though it was still in the catalog.",
      },
    ],
  },
  {
    date: "2026-07-03",
    changes: [
      {
        type: "feat",
        description:
          "Organizations can now be marked verified by an admin. Verified orgs render in purple across build cards, the build viewer header, org pages, and the directory, and sort first in the directory. Everyone else now renders in a muted gray instead.",
      },
      {
        type: "fix",
        description:
          "Org members can now see their org's private and unlisted builds on the org page. They used to see only public builds, same as a logged-out visitor.",
      },
      {
        type: "feat",
        description:
          "Ctrl+K and the footer now have a Report an Issue shortcut that jumps straight to a GitHub issue template.",
      },
      {
        type: "fix",
        description:
          "Ability tooltips now render damage-type icons and line breaks correctly instead of showing raw tags like <br> and DT_SENTIENT_COLOR.",
      },
      {
        type: "fix",
        description:
          "Elements now combine in slot order instead of equip order, so modding elements out of sequence no longer shows the wrong combined element until you reload the build.",
      },
      {
        type: "fix",
        description:
          "Directory cards line up their member and build counts at the bottom of the card, even when one card has a longer description than its neighbors.",
      },
    ],
  },
  {
    date: "2026-07-01",
    changes: [
      {
        type: "fix",
        description:
          "The Ballistica, Ballistica Prime, and Rakta Ballistica mod picker now offers pistol mods instead of rifle mods. These sidearm crossbows were being routed to the primary mod pool, so the picker showed things like Serration and Metal Auger they can't actually equip.",
      },
    ],
  },
  {
    date: "2026-06-30",
    changes: [
      {
        type: "fix",
        description:
          "Arcanes Crepuscular, Sculptor, and Steadfast now show their correct art. Crepuscular used to come up as a blank blue glyph, and Sculptor and Steadfast were showing the wrong icons.",
      },
    ],
  },
  {
    date: "2026-06-28",
    changes: [
      {
        type: "feat",
        description:
          "Five more incarnons have their evolution trees in the planner: Vectis, Ballistica, Stug, Destreza, and Obex. Turn on Incarnon and you get the same tier-by-tier perk picker as the rest.",
      },
      {
        type: "fix",
        description:
          "The Incarnon Genesis adapter icon now shows when you enable Incarnon on a Steel Path weapon. Every genesis weapon used to fall back to a blank placeholder there.",
      },
      {
        type: "fix",
        description:
          "The mod picker no longer offers mods a weapon can't actually equip: beam-only mods like Ruinous Extension stay off non-beam pistols such as the Furis, and the semi-auto-only Cannonade mods stay off full-auto weapons.",
      },
      {
        type: "fix",
        description:
          "You can no longer stack two augments for the same ability, for example two of Loki's Decoy augments. Once you slot one, the others grey out, and existing builds that doubled up now flag the conflict.",
      },
    ],
  },
  {
    date: "2026-06-20",
    changes: [
      {
        type: "fix",
        description:
          "Sirius & Orion: you can now subsume a Helminth ability on Orion, not just Sirius. Each brother keeps his own subsume, so it lands on whoever's in front.",
      },
    ],
  },
  {
    date: "2026-06-19",
    changes: [
      {
        type: "feat",
        description:
          "Archon Shards are now per variant: every build variant keeps its own shard set, so changing one variant's shards no longer affects the others. They're saved in the share link too, so a build opens with each variant's shards intact.",
      },
      {
        type: "chore",
        description:
          "Build pages open faster for logged-out visitors. They're now served from a cache instead of being rebuilt on every view.",
      },
      {
        type: "chore",
        description:
          "Likes, edits, and new builds now show up across build lists (and for logged-out visitors) within about a minute, instead of taking several minutes to appear.",
      },
    ],
  },
  {
    date: "2026-06-18",
    changes: [
      {
        type: "feat",
        description:
          "Sirius & Orion (the new twin Warframe) is in the planner as a single frame with a form toggle above the variant tabs. Each form (Sirius and Orion) keeps its own abilities, Helminth, and set of build variants, so you can plan both loadouts side by side under one build and flip between them. Helminth stays on the primary form, matching how the frame works in game.",
      },
      {
        type: "feat",
        description:
          "The latest gear is in the catalog: Sirius & Orion, Styanax Prime, Afentis Prime, and the Pride and Wrath melees, among others. Brand-new weapons the Wiki hasn't documented yet still show up and can be modded; their detailed stats fill in automatically once the Wiki catches up.",
      },
      {
        type: "feat",
        description:
          "The home page now leads with the newest Warframe, and the “Recently added” list reliably shows the latest releases.",
      },
    ],
  },
  {
    date: "2026-06-13",
    changes: [
      {
        type: "feat",
        description:
          "Arsenyx pages are now properly visible to search engines: every item page, build page, and category gets its own title, description, and preview card (instead of one generic title for the whole site), there's a sitemap so Google can find all ~850 item pages, and arsenyx.com now redirects to www.arsenyx.com so links all count toward the same site. Sharing a build or item link anywhere, not just Discord, now shows a proper preview.",
      },
    ],
  },
  {
    date: "2026-06-12",
    changes: [
      {
        type: "feat",
        description:
          'Build guides can now reference mods and arcanes by name: type [[ in the guide editor and pick from the suggestions. Readers who hover the reference (or tap it on a phone) see the full mod card with Wiki and Market links (the same card build slots show), so a guide can say "swap in Adaptation here" without sending anyone off to look it up.',
      },
    ],
  },
  {
    date: "2026-06-11",
    changes: [
      {
        type: "feat",
        description:
          "Set mods (Gladiator, Augur, Vigilante, and the rest) now show their set bonus on the expanded card: the active tier based on how many pieces of the set your build has equipped, or the full-set bonus as a preview while you're still picking.",
      },
    ],
  },
  {
    date: "2026-06-09",
    changes: [
      {
        type: "feat",
        description:
          "Click any mod or arcane on a build to get quick links to the Warframe Wiki and (for tradable items) Warframe Market, so you can check what something does or where to get it without leaving the build. It only shows when viewing a build, never while you're editing.",
      },
      {
        type: "feat",
        description:
          "Community builds can now be sorted by Trending, which ranks them by the views they've picked up over the last 30 days, so builds gaining traction show up, not just the all-time leaders.",
      },
      {
        type: "chore",
        description:
          "The community builds page now opens on Recently Updated by default.",
      },
      {
        type: "chore",
        description:
          "The Ctrl+K quick search no longer shows a list of items before you type. It stays on the page shortcuts until you start searching.",
      },
      {
        type: "feat",
        description:
          "The build-guide editor is rebuilt around a real Markdown editor: a formatting toolbar (headings, bold/italic, lists, quotes, links, images, video embeds, code), a live side-by-side preview that renders exactly like the published guide, and templates, both built-in starters and ones you save yourself in this browser.",
      },
      {
        type: "feat",
        description:
          "Build guides now treat a single line break as an actual line break, so your write-up reads the way you typed it instead of collapsing separate lines into one paragraph.",
      },
      {
        type: "feat",
        description:
          "Keyboard-shortcut hints now show the modifier for your platform — ⌘ on Mac, Ctrl elsewhere — instead of listing both.",
      },
      {
        type: "fix",
        description:
          "Weapon and companion augment mods now show up on every variant of a weapon — Prime, Wraith, Vandal, and the like — instead of only the base version. For example, Velox Conclusion now appears when modding Velox Prime.",
      },
    ],
  },
  {
    date: "2026-06-07",
    changes: [
      {
        type: "chore",
        description: "Game data refreshed to the latest Warframe build.",
      },
    ],
  },
  {
    date: "2026-06-05",
    changes: [
      {
        type: "feat",
        description:
          "Overframe imports now have a paste-and-bookmarklet fallback for builds the server can't fetch directly, so Cloudflare-protected builds still come through.",
      },
      {
        type: "feat",
        description:
          "Overframe imports now pull in the build's guide and any YouTube embeds, not just the mods.",
      },
      {
        type: "fix",
        description:
          "Forma polarities now import from Overframe correctly across universal/Aya, zenurik, and umbra slots, so the forma count matches the original build.",
      },
      {
        type: "fix",
        description:
          "Melee stance, exilus, and arcane mods from Overframe now land in the right slots instead of each shifting down by one.",
      },
      {
        type: "fix",
        description:
          "Forma counts no longer come up short when an aura or exilus slot shares a polarity with a regular mod slot.",
      },
    ],
  },
  {
    date: "2026-06-03",
    changes: [
      {
        type: "feat",
        description:
          "Arsenyx now shows a one-click reload prompt when a new version ships, so you're not stuck on a stale tab.",
      },
      {
        type: "feat",
        description:
          "Embedded builds that don't match a curated highlight strip — plain primaries and secondaries, archwings, and the like — now show a header bar with the item name and a link back to Arsenyx.",
      },
      {
        type: "refactor",
        description:
          "Build embeds now load from a lightweight, router-free entry, so guide pages with many embedded builds load noticeably faster.",
      },
    ],
  },
  {
    date: "2026-06-02",
    changes: [
      {
        type: "feat",
        description:
          "Build cards now show a forma count, and build lists can be sorted by forma.",
      },
      {
        type: "feat",
        description:
          "Mods now settle into their slot with a subtle drop animation when placed.",
      },
    ],
  },
  {
    date: "2026-06-01",
    changes: [
      {
        type: "feat",
        description:
          "Mod validation now flags conflicting and incompatible mods directly in the editor, so you can see why a combination won't work.",
      },
      {
        type: "fix",
        description:
          "Base and Primed versions of the same mod now conflict correctly, and Bayonet stances route to the right slot.",
      },
      {
        type: "fix",
        description:
          "Exodia arcanes are now gated to Zaw melees instead of showing on every melee weapon.",
      },
      {
        type: "fix",
        description:
          "Slot fixes for exalted stances, beast-claw Posture slots, and PvE / Conclave mod visibility.",
      },
      {
        type: "fix",
        description: "Corrected a critical-chance calculation.",
      },
      {
        type: "refactor",
        description:
          "Data and assets are now cached at the edge for faster loads.",
      },
    ],
  },
  {
    date: "2026-05-31",
    changes: [
      {
        type: "feat",
        description: "The build editor now supports undo and redo.",
      },
      {
        type: "feat",
        description:
          "Editor drafts autosave to your browser, so you can pick up where you left off, with restore and reset controls.",
      },
      {
        type: "feat",
        description:
          "The search grid now explains why a mod is dimmed instead of leaving you guessing.",
      },
      {
        type: "refactor",
        description:
          "Build lists now show real empty states instead of a blank panel.",
      },
      {
        type: "refactor",
        description:
          "UI consistency pass: link-button cursors, icon sizing, and accessibility labels, plus toast notifications replacing the old hand-rolled feedback.",
      },
      {
        type: "fix",
        description:
          "Necramech exalted weapons (Arquebex, Ironbride, Mausolon) now show their Exilus and Arcane slots correctly.",
      },
      {
        type: "fix",
        description:
          "Frames with no innate aura polarity now show their aura slot.",
      },
      {
        type: "fix",
        description:
          "The editor re-hydrates correctly when you change a build's structure, and restored drafts re-resolve their mod images.",
      },
      {
        type: "chore",
        description: "Game data refreshed to the latest Warframe build.",
      },
    ],
  },
  {
    date: "2026-05-30",
    changes: [
      {
        type: "feat",
        description:
          "Kitguns are now buildable, with a grip and loader component picker in the editor and viewer that mirrors the Zaw flow.",
      },
      {
        type: "feat",
        description:
          "The mod picker gained a PvE / Conclave game-mode toggle and a working exilus filter, and the rarity, polarity, and game-mode filters now actually narrow the grid instead of just dimming.",
      },
      {
        type: "feat",
        description:
          "Arch-guns now have a Space / Atmosphere toggle on item detail when both stat sets exist.",
      },
      {
        type: "refactor",
        description:
          "Item, mod, and arcane images are now self-hosted and cached on the CDN, so they load faster and no longer break when upstream sources move.",
      },
      {
        type: "refactor",
        description:
          "Saved builds now resolve their images from the live catalog at view time, so old builds self-heal instead of showing broken cards.",
      },
      {
        type: "chore",
        description:
          "Game data is now sourced directly from the official Warframe export and the wiki, so items, mods, and arcanes stay accurate and up to date.",
      },
      {
        type: "fix",
        description:
          "Augment and modular arcane compatibility is now exact: augments only show on weapons and frames that can equip them, and Kitgun/Pax arcanes no longer appear on every primary and secondary.",
      },
      {
        type: "fix",
        description:
          "Universal (any) polarity mods now grant their capacity bonus on every polarized slot, and trade-off auras like Power Donation report the correct stat changes.",
      },
      {
        type: "fix",
        description:
          "The Plexus mod picker is populated again, Jade renders both of her aura slots, and the command palette no longer lists exalted weapons twice.",
      },
    ],
  },
  {
    date: "2026-05-27",
    changes: [
      {
        type: "feat",
        description: "Mod cards now show slot-type and set-crest badges.",
      },
      {
        type: "feat",
        description:
          "Auto-forma button now applies across every variant in a build.",
      },
      {
        type: "fix",
        description:
          "Tome mods are restricted to the Grimoire and Noctua instead of showing up for every secondary.",
      },
      {
        type: "fix",
        description:
          "Innate base elements now fold into the weapon's established element combinations instead of being counted separately.",
      },
      {
        type: "fix",
        description:
          "Weapon stats on item detail pages are capped to two decimals instead of showing long fractions.",
      },
    ],
  },
  {
    date: "2026-05-26",
    changes: [
      {
        type: "feat",
        description:
          "Arcane tooltips show element icons inline. Rarity badge removed.",
      },
      {
        type: "feat",
        description:
          "Mod search matches on target weapon/frame name and type, so you can search by what a mod fits.",
      },
      {
        type: "refactor",
        description:
          "Docs split into a Concepts guide and an API reference, with rewritten privacy and terms pages and a published LICENSE.",
      },
    ],
  },
  {
    date: "2026-05-24",
    changes: [
      {
        type: "feat",
        description:
          "Beast claws (Kavat and Kubrow) are now buildable, with innate element ordering fixed across companion weapons.",
      },
      {
        type: "feat",
        description:
          "Build links unfurl on Discord, Slack, and Twitter with the item, author, and org.",
      },
      {
        type: "feat",
        description:
          "Build headers show the author alongside the org, with a publish-time opt-out for authors who'd rather stay hidden.",
      },
      {
        type: "feat",
        description:
          "Mod pool now reflects the forma count you've actually spent.",
      },
    ],
  },
  {
    date: "2026-05-23",
    changes: [
      {
        type: "feat",
        description:
          "Build variants: pack up to 4 loadouts into a single build for steel-path / starchart / eidolon splits.",
      },
      {
        type: "fix",
        description:
          "Companion weapon mod pools fixed, and the variant guide editor is clearer about which loadout you're editing.",
      },
      {
        type: "fix",
        description:
          "Rank hotkeys now work while the mod picker is open instead of getting swallowed.",
      },
      {
        type: "refactor",
        description:
          "Security hardening pass: auth, image proxy, rate limits, and privileged user fields all locked down.",
      },
      {
        type: "refactor",
        description: "Refreshed the about and organizations copy.",
      },
    ],
  },
  {
    date: "2026-05-21",
    changes: [
      {
        type: "feat",
        description:
          "Zaws now have a dedicated Exodia arcane slot, separate from regular melee arcanes.",
      },
      {
        type: "feat",
        description:
          "YouTube and Vimeo links in build guides now embed inline as players.",
      },
      {
        type: "feat",
        description:
          "Ability stats are reorderable in the editor, and slots auto-advance/skip cleanly as you place mods.",
      },
      {
        type: "feat",
        description:
          "Ability stat order now defaults to Duration / Efficiency / Range / Strength.",
      },
      {
        type: "refactor",
        description:
          "Related-build chips are bigger and wider so titles get room to breathe.",
      },
      {
        type: "fix",
        description:
          "Navigating between builds now resets viewer state instead of carrying over the previous build's selections.",
      },
    ],
  },
  {
    date: "2026-05-17",
    changes: [
      {
        type: "feat",
        description:
          "Melee weapons now have a dedicated Stance mod slot, and Zaw strikes surface their stance slot too.",
      },
      {
        type: "feat",
        description: "Embed mode improvements.",
      },
      {
        type: "fix",
        description:
          "Exalted weapons now compute damage, mod pool, and arcane slot correctly.",
      },
      {
        type: "fix",
        description:
          "Editor regressions fixed: click-to-place, stance capacity, weapon damage calc, and mod-pool leaks between slots.",
      },
      {
        type: "chore",
        description: "Game data updated to the latest Warframe build.",
      },
    ],
  },
  {
    date: "2026-05-16",
    changes: [
      {
        type: "feat",
        description:
          "Mods can now be reordered via drag-and-drop in the editor.",
      },
      {
        type: "feat",
        description: "Partner builds.",
      },
    ],
  },
  {
    date: "2026-05-11",
    changes: [
      {
        type: "feat",
        description:
          "Weapon damage summary now includes combined-element mods.",
      },
      {
        type: "chore",
        description: "Game data updated to the latest Warframe build.",
      },
    ],
  },
  {
    date: "2026-05-10",
    changes: [
      {
        type: "refactor",
        description:
          "Expanded mod card assets preload while you browse, so opening a card no longer waits on images.",
      },
    ],
  },
  {
    date: "2026-05-09",
    changes: [
      {
        type: "fix",
        description:
          "Arch-gun arcane slots are now correctly typed as Primary and Secondary so the right arcanes are offered.",
      },
      {
        type: "feat",
        description:
          "Hovering a build's timestamp shows when it was last updated.",
      },
    ],
  },
  {
    date: "2026-05-08",
    changes: [
      {
        type: "feat",
        description:
          "Item detail pages have been redesigned, along with browse lists and their loading skeletons.",
      },
      {
        type: "feat",
        description:
          "Item, category, and author in the build header are now clickable links.",
      },
      {
        type: "refactor",
        description:
          "Author links stay neutral gray; purple is now reserved for organizations.",
      },
      {
        type: "fix",
        description:
          "Builds list no longer flashes empty on navigation. The prefetched data is reused correctly.",
      },
    ],
  },
  {
    date: "2026-05-05",
    changes: [
      {
        type: "chore",
        description: "Game data updated to Warframe 42.0.9.",
      },
    ],
  },
  {
    date: "2026-05-04",
    changes: [
      {
        type: "feat",
        description:
          "Damage types and currency now use in-game icons instead of generic badges.",
      },
      {
        type: "fix",
        description:
          "Zaw images load again, refreshed to the latest canonical names.",
      },
      {
        type: "fix",
        description:
          "Zaw selector no longer flickers along the right edge on hover.",
      },
    ],
  },
  {
    date: "2026-05-03",
    changes: [
      {
        type: "feat",
        description:
          "Arch-guns now show their atmospheric deployment context where it applies.",
      },
      {
        type: "fix",
        description:
          "Deployment toggle now shows the selected option's label instead of its raw value.",
      },
    ],
  },
  {
    date: "2026-05-01",
    changes: [
      {
        type: "refactor",
        description:
          "Hardened API mutations and retired the standalone screenshot service.",
      },
    ],
  },
  {
    date: "2026-04-30",
    changes: [
      {
        type: "feat",
        description:
          "Redesigned landing page built around real game data instead of placeholder content.",
      },
      {
        type: "feat",
        description:
          "Unified keyboard shortcut system, with a cheat-sheet (press ?) so you can discover what's available.",
      },
      {
        type: "feat",
        description:
          "Embed mode improvements and a broader responsiveness pass.",
      },
      {
        type: "feat",
        description: "profit-taker.com can now embed Arsenyx builds.",
      },
      {
        type: "fix",
        description:
          "Builds sidebar scrolls again, and the embed button has been folded into a single share menu.",
      },
      {
        type: "refactor",
        description:
          "Security fixes across authorization, XSS, and CSRF, plus dependency advisory cleanup.",
      },
    ],
  },
  {
    date: "2026-04-29",
    changes: [
      {
        type: "feat",
        description:
          "Added a favicon and Apple touch icon so Arsenyx looks right in tabs and on home screens.",
      },
      {
        type: "fix",
        description:
          "Saved builds with stale image names now self-heal instead of showing broken cards.",
      },
      {
        type: "fix",
        description:
          "Innate exilus polarity is now counted toward forma usage and mod capacity.",
      },
    ],
  },
  {
    date: "2026-04-25",
    changes: [
      {
        type: "feat",
        description:
          "On tablets and smaller laptops, your stats and abilities now open in a popover so the mods get the full width of the page.",
      },
    ],
  },
  {
    date: "2026-04-24",
    changes: [
      {
        type: "feat",
        description: "Mobile compatibility pass across the app.",
      },
    ],
  },
  {
    date: "2026-04-19",
    changes: [
      {
        type: "feat",
        description:
          "Arsenyx rewrite: new stack, same build planner. More to come.",
      },
    ],
  },
]
