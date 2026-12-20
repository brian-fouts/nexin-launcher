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
import { SYNOPSIS } from './synopsisData'

export { SYNOPSIS }

/** The synopsis for a game, or undefined (nothing shown) when it has none. Own keys only. */
export function synopsis(name: string): string | undefined {
  return own(SYNOPSIS, name) ? SYNOPSIS[name] : undefined
}
