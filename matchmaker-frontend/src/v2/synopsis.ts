/**
 * How-to-play synopsis per game (matchmaker spec §14, docs/tech/game-synopsis.md).
 *
 * Compile-time map: launcher game name (exact match, as in updatesData.ts and listingArt.ts) -> one or two plain
 * sentences on how the game plays and how you win. Static text only, rendered as React text (S1); the API name is
 * only a lookup key (S2). 60-130 characters, ends with a full stop, no tuned numbers (HP, timers, costs).
 *
 * Rule: any step that changes how a game is played or won (rules, win condition, theme, player count) updates its
 * line here in the same step. Skimmer Skirmish's line is written for the space rework: recheck when it ships.
 */
import { own } from './listingArt'

export const SYNOPSIS: Record<string, string> = {
  'Bling My Grunt': 'Free-for-all base war. Your garage spawns grunts; gold buys bling that all of them wear. Last garage standing wins.',
  'Bounty Hunters': 'Free-for-all stealth knife fight. Cloak, dash and drop decoys; two stabs kill. Most points wins; the crowned streaker pays extra.',
  'Capture the Flag': 'Two teams of black-powder gunners on cliffs and ramps. Grab the enemy flag and carry it home; most captures wins.',
  'Castle Squabble': 'Two teams place buildings that send monster armies down the lane. Counter what they build and smash their castle.',
  Checkers: 'Classic 8x8 checkers for two, against a friend or a bot. Move diagonally, jumps are forced. Take every enemy piece to win.',
  'Chonk Sticks': 'Two teams across a river hook enemies and drag them over to chomp. Each kill makes you bigger. First team to the kill goal wins.',
  'Ice Shenanigans': "Slide through icy mazes as a team or in a race. You can't stop, only steer. Dodge monsters, revive friends, reach the exit.",
  'Polar Pickup': 'Co-op maze, half on foot and half on ice. Grab boots to steer while sliding, dodge seals, get anyone to the exit.',
  'Shroom World': 'Co-op walk down a narrow, trippy road. Step off and you die. Dodge monsters to reach the end; three shrooms at once is a bad trip.',
  "Texas Hold'em": 'No-limit poker tournament for 2 to 9 players. Blinds go up over time; the last player with chips wins.',
  'Tower Defense': 'Solo. Walk your builder around the map, placing and upgrading towers. Survive as many waves as you can before your castle falls.',
  'Of Fire and Fang': 'Humans build and gather by day; vampires hide, then hunt them by night. Last side with units alive wins.',
  Een: 'Card game for two to four: match the colour or number, stack draw-twos and shout Een! at one card. First to empty their hand wins.',
  'Skimmer Skirmish': 'Space laser shooter for two to four teams: fly enemy flags home or hold all the switches; or deathmatch to the kill limit.',
}

/** The synopsis for a game, or undefined (nothing shown) when it has none. Own keys only. */
export function synopsis(name: string): string | undefined {
  return own(SYNOPSIS, name) ? SYNOPSIS[name] : undefined
}
