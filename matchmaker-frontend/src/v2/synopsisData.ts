/**
 * The launcher's game catalog text (matchmaker spec §14, docs/tech/game-synopsis.md): launcher game name -> how-to-play
 * synopsis. Pure data, no imports: the build's per-game link preview pages (src/build/ogPages.ts, sharing-links.md S7)
 * read it at build time too. Edit rules: see synopsis.ts.
 */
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
  'Nexin Nebula': 'Two to four teams of space ships fight over one station. Earn gold, buy bigger ships and better guns, be first to the kill limit.',
  'Nexin Tanks': 'Build a city with bots or friends, raid the others by tank and blow them up with an orb. No end: come and go as you like.',
  'Nexin Siege': 'Soldiers fight over a flag in steel bases, alone or in teams, with bots. Take it, hold it for half a minute, win.',
  'Of Fire and Fang': 'Humans build and gather by day; vampires hide, then hunt them by night. Last side with units alive wins.',
  Een: 'Card game for two to four: match the colour or number, stack draw-twos and shout Een! at one card. First to empty their hand wins.',
  'Skimmer Skirmish': 'Space laser shooter for two to four teams: fly enemy flags home or hold all the switches; or deathmatch to the kill limit.',
}
