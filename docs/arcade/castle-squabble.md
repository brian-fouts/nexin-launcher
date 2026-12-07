# Castle Squabble

Lane auto-battler (genre: "Castle Fight"). Code: `arcade-backend/arcade/games/castle.py`,
`arcade-frontend/src/games/castle.ts`.

## What makes it fun

- **You're the general, not the soldier.** You never micro units: you pick buildings and they spawn armies that
  march and fight on their own. That leaves your head free to read the battle.
- **Counter-building.** A visible rock-paper-scissors table (magic shreds heavy armor, arrows shred light units,
  normal attacks beat medium armor, siege eats buildings). Seeing the enemy mass knights and answering with
  barracks and raiders is the core loop.
- **Economy vs army.** Every building raises your income; banks raise it a lot but fight nobody. Greed early,
  survive the push, out-scale late.
- **The clutch button.** One Rescue Strike per game, near your castle only. Firing it as their big push hits your
  gate swings games, and wasting it hurts.
- **Watching the clash.** Two blobs of little units meeting in the middle is satisfying even when you're losing.

## Rules (v1 defaults)

- 1-8 humans + bots, West vs East, auto-balanced; teammates share a build grid (5x12 behind each castle).
- Starting gold 300 (setting); income every 10 s = 20 + each building's income.
- Buildings: Orc War Camp (Orc Grunt), Centaur Grove (Centaur: melee, gallops in and kicks), Goblin Den (Goblin Raider), Minotaur Pen
  (Minotaur), Shaman Hut (Dark Shaman: the Menagerie's Nightshade, splash), Troll Quarry (Troll Boulder-Hurler, splash, prefers buildings), Arrow
  Tower, Healing Shrine, Bank. Sell for half. (2026-12-07, owner: "real towers and real monsters": the units are the
  art package's monsters, 3D and animated; the code keeps the old keys footman/archer/raider/knight/wizard/catapult.)
- Kill bounty goes to the owner of the killing unit's building; destroying a building pays a quarter of its cost.
- Castles have 4000 HP and a defensive gun. Win: destroy the enemy castle; after 25 minutes, more castle HP wins.

## Fliers (owner, 2026-12-07)

"castle fight needs 2 types of flying characters with different kinds of attacks. one will be optimized to kill ground
(splash), one will be optimized to kill air. melee ground units cant attack air units but ranged ground units can"

- Dragon Roost (260 g) spawns a Fire Dragon (Menagerie fire dragon): flies, breathes fire with a 70-unit splash, full
  damage to ground units, x0.35 to fliers.
- Frost Aerie (220 g) spawns a Frost Dragon (Menagerie ice dragon): flies, long frost bolts, x2.5 to fliers, x0.3 to
  ground; it goes for fliers first.
- Melee ground units (reach 60 or less) can't target or hit fliers. Ranged ground units, towers, the castle gun and
  fliers can.


## Team size (owner, 2026-12-07)

"castle fight has 2 teams, but should support up to 10 players (5 per team). it should also be possible for it to be a
team of players vs a team of bots the same size"

- Up to 10 players, 5 a side (up to 9 bots). Each team shares its build area.
- Seats (owner: "a 4 player game will have either 1 player and 3 bots, 2 players and 2 bots, 3 players and 1 bot, or
  4 players and 0 bots. players may choose what side they are on ... if the host starts before the seats are full, just
  fill in the unfilled seats with bots"): launcher setting "Players" (2/4/6/8/10), two even sides. The session takes at
  most that many players (matchmaker + SDK read `seats`); each player picks West or East in the lobby (a side with a
  free seat); at the start every empty seat is a bot.
