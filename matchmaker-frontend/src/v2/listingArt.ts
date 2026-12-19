/**
 * Game listing pictures (matchmaker spec §11, docs/tech/game-listing-pictures.md).
 *
 * Compile-time map: launcher game name (exact match, as in updatesData.ts) -> picture file + alt text.
 * The image src and alt never come from API data; the API name is only a lookup key (S1).
 *
 * Adding a picture = commit `listing/<file>.webp` (256x256 WebP, <= 40 KB, credited in listing/CREDITS.txt)
 * and add one line below. Vite emits each file as a hashed /assets/ URL (L1). Only .webp files are imported here (L4).
 *
 * Planned (alt = the owner's noun): Bling My Grunt "Grunt wearing a pimp chain", Bounty Hunters "Cloaked assassin,
 * face in shadow", Capture the Flag "Gunner with a winky smile", Castle Squabble "Castle on fire", Checkers
 * "Checkers pieces on a 3x3 board", Chonk Sticks "Chonk hit by a hook: HEADSHOT", Ice Shenanigans "Goblin face-down in a snowbank" (the
 * game's goblin spread-eagled in the bank: tools/listing-bake/starfish.ts, docs/art/ice-shenanigans-icon.md),
 * Polar Pickup "Snowman", Shroom World "Mushroom", Texas Hold'em "7-2 offsuit: ALL IN", Tower Defense "Towers
 * attacking a creep wave", Skimmer Skirmish "Space ship".
 */
export type ListingEntry = { file: string; alt: string }
export type ListingPicture = { src: string; alt: string }

export const LISTING: Record<string, ListingEntry> = {
  'Bling My Grunt': { file: 'bling-my-grunt', alt: 'Grunt wearing a pimp chain' },
  'Bounty Hunters': { file: 'bounty-hunters', alt: 'Cloaked assassin, face in shadow' },
  'Capture the Flag': { file: 'capture-the-flag', alt: 'Gunner with a winky smile' },
  'Castle Squabble': { file: 'castle-squabble', alt: 'Castle on fire' },
  Checkers: { file: 'checkers', alt: 'Checkers pieces on a 3x3 board' },
  Een: { file: 'een', alt: 'Three Een cards on an oak table: EEN!' },
  'Chonk Sticks': { file: 'chonk-sticks', alt: 'Chonk hit by a hook: HEADSHOT' },
  'Ice Shenanigans': { file: 'ice-shenanigans', alt: 'Goblin face-down in a snowbank' },
  'Of Fire and Fang': { file: 'of-fire-and-fang', alt: 'Hero in torchlight, a vampire at the treeline' },
  'Polar Pickup': { file: 'polar-pickup', alt: 'Snowman' },
  'Skimmer Skirmish': { file: 'skimmer-skirmish', alt: 'Space ship' },
  'Shroom World': { file: 'shroom-world', alt: 'Mushroom' },
  "Texas Hold'em": { file: 'texas-holdem', alt: '7-2 offsuit: ALL IN' },
  'Tower Defense': { file: 'tower-defense', alt: 'Towers attacking a creep wave' },
}

/** Every committed picture, keyed by file name without extension. */
export const LISTING_SRC: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('./listing/*.webp', { eager: true, import: 'default' }))
    .map(([path, src]) => [path.replace(/^.*\//, '').replace(/\.webp$/, ''), src]),
)

/** Own-key lookup: "constructor", "__proto__" etc. never match (shared with synopsis.ts). */
export const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)

/** The picture for a game, or undefined (no slot) when it has none. Own keys only: "constructor" etc. never match. */
export function listingPicture(name: string): ListingPicture | undefined {
  if (!own(LISTING, name)) return undefined
  const { file, alt } = LISTING[name]
  if (!own(LISTING_SRC, file)) return undefined
  return { src: LISTING_SRC[file], alt }
}
