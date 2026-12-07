# Bounty Hunters

Stealth arena deathmatch (genre: WC3 "Assassins"). Code: `arcade-backend/arcade/games/bounty.py`,
`arcade-frontend/src/games/bounty.ts`.

## What makes it fun

- **Mind games in every fight.** Cloak, decoy and dash mean you never fully trust what you see: is that a hunter or
  a decoy walking off on its own? Did the cloaked one go left or right?
- **Hit and run.** You stand still to stab, then run before they stab back (owner, 2026-12-07: "you stand still,
  attack, and then try to run away before they attack you back"). You survive one hit; the second kills.
- **The bounty crown stops runaway leaders.** A 3-kill streak puts a crown on you (visible to everyone); whoever
  claims it scores 3 instead of 1. The best player becomes everyone's target, so comebacks are always possible.
- **Short respawns, fast rounds.** 3 s respawn with a spawn shield, first to 15: you're always back in the action.

## Rules (v1 defaults)

- 1-8 humans + bots (host sets bots in the lobby; default 3). Free-for-all. Drop-in allowed.
- WASD move (240 u/s), mouse aim, click = dagger stab: melee only (owner, 2026-12-07: "the weapons used in this game should be melee"). stab roots you (and your facing) for 0.4 s, 0.5 s cooldown, no lunge, hits everyone within 58 units (centre to centre) in a 55° arc each side of your facing; not through walls; pops decoys.
- Space = dash 170 u (4 s), Q = cloak 3 s (11 s; invisible to enemies further than 120 u, can't be stabbed at all (owner), +15% speed,
  attacking breaks it), E = decoy (8 s; a copy of you walks off in your move direction for 3.5 s; you cloak for 1.5 s).
- Two hits kill (owner: "you can survive 1 hit, you die after the second hit"); no backstab bonus. Bots step in, stab, then run away for ~1 s (no circling).
- Health orbs (heal one hit) appear at 5 spots. Map 1600x1000 with pillars and walls that block stabs.
- Win: first to the point limit (setting, default 15) or most points after 10 minutes.
- Anti-cheat: cloaked enemies out of reveal range are not sent to your browser at all.
- Fog of war (owner, 2026-12-07: "assassins needs fog of war"): you see 520 u and walls block line of sight; hunters and
  decoys in the fog are not sent to you; bots play by the same fog. Watchers see everything.
