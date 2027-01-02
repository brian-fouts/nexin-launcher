/**
 * The launcher's game catalog: launcher game name -> listing picture file + alt text (matchmaker spec §11). Pure data,
 * no imports: the build's per-game link preview pages (src/build/ogPages.ts, sharing-links.md S7 as amended) and
 * tools/og-cards read it too. Edit rules: see listingArt.ts.
 */
export type ListingEntry = { file: string; alt: string }

export const LISTING: Record<string, ListingEntry> = {
  'Bling My Grunt': { file: 'bling-my-grunt', alt: 'Grunt wearing a pimp chain' },
  'Bounty Hunters': { file: 'bounty-hunters', alt: 'Cloaked assassin, face in shadow' },
  'Capture the Flag': { file: 'capture-the-flag', alt: 'Gunner with a winky smile' },
  'Castle Squabble': { file: 'castle-squabble', alt: 'Castle on fire' },
  Checkers: { file: 'checkers', alt: 'Checkers pieces on a 3x3 board' },
  Een: { file: 'een', alt: 'Three Een cards on an oak table: EEN!' },
  'Chonk Sticks': { file: 'chonk-sticks', alt: 'Chonk hit by a hook: HEADSHOT' },
  'Ice Shenanigans': { file: 'ice-shenanigans', alt: 'Goblin face-down in a snowbank' },
  'Nexin Nebula': { file: 'nexin-nebula', alt: 'Small space ship attacking a station gun' },
  'Nexin Siege': { file: 'nexin-siege', alt: 'A soldier running off with the flag under fire' },
  'Nexin Tanks': { file: 'nexin-tanks', alt: 'Two tanks trading shots beside lava' },
  'Of Fire and Fang': { file: 'of-fire-and-fang', alt: 'Hero in torchlight, a vampire at the treeline' },
  'Polar Pickup': { file: 'polar-pickup', alt: 'Snowman' },
  'Skimmer Skirmish': { file: 'skimmer-skirmish', alt: 'Space ship' },
  'Shroom World': { file: 'shroom-world', alt: 'Mushroom' },
  "Texas Hold'em": { file: 'texas-holdem', alt: '7-2 offsuit: ALL IN' },
  'Tower Defense': { file: 'tower-defense', alt: 'Towers attacking a creep wave' },
}
