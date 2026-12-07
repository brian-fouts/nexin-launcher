# Bling My Grunt

Free-for-all base wars with visible upgrades (genre: "Pimp My Peon"). Code:
`bling-my-grunt-backend/bling/game.py`, `bling-my-grunt-frontend/src/bling.ts`.

## What makes it fun

- **Your army visibly levels up.** Every upgrade shows on every grunt you own, live: longer and shinier swords,
  helmets (with a plume at level 4), shields, boots, growing wings and a gold chain. Watching your scrappy blob turn
  into a winged, gold-chained horde is the whole point.
- **Kills pay for bling, and bling pays the killer.** A grunt is worth more gold the more blinged its owner is, so
  the rich player is everyone's piñata. That keeps the game from snowballing.
- **Simple orders, big decisions.** You only set a rally point. Who to attack, when to defend, when to go for the
  Bouncer (a big neutral in the middle worth 300 gold) is the game.
- **Free-for-all politics.** Two neighbors fighting each other is your chance to hit the weakened one.

## Rules (v1 defaults)

- 1-8 humans + bots (default 3), bases on a ring around a central arena. Late arrivals watch (bases are placed at
  the start). Eliminated players keep watching.
- The Garage spawns a grunt every 4 s up to 8 grunts. Grunts fight anything hostile within 150 u on the way to
  your rally point. The Garage has 2500 HP and a turret.
- Shop (5 levels each, cost x1.6 per level): Sword +5 dmg, Helmet +20 HP, Shield −8% damage, Boots +10 speed,
  Wings +12% attack speed, Gold Chain +30% bounty and +5% crits, Garage: +3 max grunts, Garage: −0.5 s per grunt.
- Win: last Garage standing; at the time limit (setting, default 20 min) most kills wins.
