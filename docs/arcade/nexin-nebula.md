# Nexin Nebula (DRAFT)

Status: **owner Q&A done (10/10), Balance v1 written (by formula), nothing planned or built.** Started 2026-12-25.
"Owner answers" are fixed. Lines marked *default* or *proposal* are ours and stand until the owner says otherwise.

## Owner's brief (verbatim, 2026-12-25)

> "there is another game i used to play called silent death. it was a space ship game where you had to capture space
> stations and upgrade ships."

> "this was an online game in the late 90s"

Then a trailer for it, and "Yes, design it" to: a Nexin game inspired by it.

## The inspiration: Silent Death Online (Mythic Entertainment, 1999-2000)

Seen in the owner's trailer (six stills, no sound):
- Top-down arcade dogfights between several named players; ring-shaped trails, big explosions, a hex-grid minimap in
  the corner, kill messages along the top.
- Fighting around a large station (sphere with docking arms), captioned "multiple mission objectives".
- A "Ship Info" screen, captioned "ship upgrades": tabs for hulls, engines, weapons, bots and shields, priced in
  credits. The ship shown has one hull, engine, repair bot and shield slot, and four weapon slots.

Reported by a fan wiki and game databases (thin, not checked further): credits for destroying players, spent on
weapons or a better ship; four factions; a mode where teams defend construction bots while building three stations.

**Not confirmed:** that stations could be captured. The owner remembers it; the sources only mention building them.
The owner's memory decides what we make.

**Originality:** our own name, ships, stations, maps, art, sounds and UI. The mechanics are inspiration only; "Silent
Death" is marked as Mythic's trademark in the trailer, so it never appears in the game or its listing.

## Why it isn't Skimmer Skirmish

Skimmer Skirmish is already a top-down space ship team game, so this one must play differently:

| | Skimmer Skirmish | This game |
|---|---|---|
| Goal | carry flags, hold switches | take and hold the one station in the middle |
| Ship | everyone has the same kit, no shop | you buy one of 6 hulls and upgrade it |
| Money | none | gold, earned all match |
| Space | walled arenas | open space that wraps, with the station as the landmark |
| Flight | stops when you let go | keeps its momentum |
| Skill | dodging and bank shots | what to buy, where to fight, dodging |

Test for every new rule: if it would fit Skimmer just as well, it probably isn't what makes this game worth making.

## The loop (*proposal*)

1. Launch from your team's home dock, about 5 s of flight from the station.
2. Fight for the station; earn gold for kills, assists, breaking and capturing it, and every second your team holds it.
3. Dock (at home, or on the station while you hold it and it is quiet): repair, and spend gold.
4. Go back out in a visibly stronger ship. Losing the station means losing its gold, its cover and its forward shop.

## Open questions (fixed list of 10, asked in order, shown as "n/10")

The list does not grow; follow-ups get a default written here (marked *default*) unless they block the build.

1. ~~Stations~~ answered 2026-12-25 (see Rules: stations).
2. ~~Winning and match length~~ answered 2026-12-25 (see Rules: winning).
3. ~~Flight~~ answered 2026-12-25 (see Rules: flight).
4. ~~Upgrades~~ answered 2026-12-25 (see Rules: upgrades).
5. ~~Gold and dying~~ answered 2026-12-25 (see Rules: gold and dying).
6. ~~Ship building~~ answered 2026-12-25 (see Rules: ships).
7. ~~Weapons~~ answered 2026-12-25 (see Rules: weapons).
8. ~~Players~~ answered 2026-12-25 (see Rules: joining).
9. ~~Look~~ answered 2026-12-25 (see Look).
10. ~~Name~~ answered 2026-12-25: **Nexin Nebula** (slug `nexin-nebula`).

## Owner answers

- 2026-12-25, Q1/10 stations:
  > "the game is split into teams. having a space station gives the team gold for every second. its held by the team.
  > you take it by killing the arm things, and then killing the orb. once the orb is killed, it can be captured. you
  > capture it by having your team sit on it for some amount of time (lets say 15 seconds)"
- 2026-12-25, more on Q1/10 (stations as cover):
  > "if you are sitting on your space station, then most weapons will not hit you - it will hit your space station.
  > your own weapons do not hit your own space station - so it is effectively a shield as long as you can hold it. it
  > does regenerate over time, but not while it's being attacked"
- 2026-12-25, Q2/10 winning and match length:
  > "the original game had no end - you accumulate gold over multiple play sessions. for our version, i think we want
  > it to cap out at like 30 minutes or first team to a certain number of kills (100?)"
- 2026-12-25, Q3/10 flight:
  > "its space. you keep most of your momentum. there might be a slight amount of friction, but generally you keep
  > going until you thrust another way"
- 2026-12-25, Q4/10 upgrades (keep gold between matches, or start fresh?): > "Start fresh"
- 2026-12-25, part of Q8/10 (drop-in play):
  > "this game will not have a fixed roster. people can drop in and play for a few minutes and then leave. they will be
  > assigned to a team that has the fewest players. ties will be broken by the number of kills (fewest). after that,
  > random"
- 2026-12-25, Q5/10 gold and dying:
  > "when you die you lose (half?) of your unspent gold. when you get a kill, you get an amount that scales depending
  > on the kill streak the person that died has."
- 2026-12-25, objectives:
  > "the space stations are the objectives we will start with, but maybe there will be other objectives later"
- 2026-12-25, Q6/10 ship building:
  > "heavier ships accelerate slow, lighter ships accelerate faster
  > heavy ships have more armor and shoot bigger weapons. light ships have less armor and shoot smaller weapons
  > the game designer is going to have to help balance this"
- 2026-12-25, Q7/10 weapons:
  > "heavy weapons have a blast radius which can damage ships that are close to the impact area.
  > there are absolutely no homing missiles. everything must be shot with precision. there are no mines either. these
  > are ships"
- 2026-12-25, Q8/10 teams: > "2 teams of 6, with bots"
- 2026-12-25, more on Q6 and Q7 (classes and weapons):
  > "the weapons will include:
  > light projectiles
  > ballistic missiles
  > laser beam
  > plasma cannon
  >
  > come up with some others that are interesting for game play. lets say there are 6 ship classes and each class has a
  > base weapon and an upgraded weapon"
- 2026-12-25, Q9/10 look (to the proposal under Look): > "Yes, that look"
- 2026-12-25, Q10/10 name: > "how about nexin nebula"
- 2026-12-25, first map (replaces our 5-station default):
  > "lets say there is just 1 space station for the first iteration and everyone has to fight over it. it's in the middle of the map, which goes on for about 10 seconds in any direction from there. lets also say the map has no edges - it just wraps"
- 2026-12-25, number of teams:
  > "the number of teams is configurable at start. default 2, up to 4"
- 2026-12-25, team sizes (updates Q8's "2 teams of 6"):
  > "lets say the max players is 12. 2 teams of 6, 3 teams of 4, 4 teams of 3"
- 2026-12-25, match end:
  > "lets say the kill limit is configurable. it defaults to 100. same for game length. defaults to 30"

## Look

Agreed by the owner (Q9):
- Realistic 3D ships and stations seen from straight above, over a deep space background like Skimmer's.
- Each class has its own outline, upgrades show on the ship, and each team has a color.
- The station visibly loses its arms, cracks, and changes color when captured.

The art-director writes the style guide before any art or code step.

## Rules: weapons

From the owner's Q7 answer:
- **No homing weapons of any kind.** Every shot goes where it was aimed; hitting is the player's skill.
- **No mines.**
- Heavy weapons have a blast radius that also damages ships close to the impact.

Filled in by us, until the owner says otherwise:
- *default* No aim assist, and no spread weapon that hits without careful aim.
- *default* Shots fly exactly where aimed; your ship's own drift doesn't bend them.
- *default* A blast doesn't hurt your own team or your own ship.
- *default* Bots aim the same way, with human-like error.
- *default* Plasma bolts and siege shells burst at the distance you aimed, or on the first thing they hit. Missiles fly
  on until they hit or run out of range; setting them off yourself is what the Remote warhead adds.

## Ship classes and weapons

Owner: 6 classes, each with a base weapon and an upgraded weapon; light projectiles, ballistic missiles, laser beam and
plasma cannon are in. The rest is *proposal* (class names, order, cannon, siege gun and every upgraded weapon). Numbers
are in Balance v1. Lightest to heaviest:

| Class | Base weapon | Upgraded weapon | What the upgrade adds |
|---|---|---|---|
| Scout | Light projectiles: fast stream of small shots | Needle gun | each hit in a row on one target hurts more; a miss resets it |
| Interceptor | Laser beam: instant, short range, held on the target | Focusing beam | burns hotter the longer it stays on one target |
| Fighter | Cannon: single hard shots | Railgun | charge up, then a long shot that goes through every ship in line |
| Gunship | Plasma cannon: slow bolts, small blast | Charged plasma | hold to grow the bolt: bigger and stronger, but slower |
| Missile frigate | Ballistic missiles: fly straight, speed up, blast | Remote warhead | click again to set it off in flight, next to a dodging ship |
| Dreadnought | Siege gun: huge slow shell, large blast, best against the station | Shockwave shell | the blast also shoves ships away, even off a station they are holding |

- All of them need aim: no homing, no mines, no spread.
- *default* Only plasma, missiles and siege shells have a blast, so only the three heaviest classes can hurt a ship
  sheltering on its own station. Beams and railgun shots stop at the station.
- The shockwave uses the momentum rule: a shoved ship keeps drifting until it thrusts back.

## Rules: ships

From the owner's Q6 answer:
- Heavier ships accelerate slowly, have more armor and carry bigger weapons.
- Lighter ships accelerate quickly, have less armor and carry smaller weapons.
- The game-designer balances this (Balance v1). Goal: light and heavy ships are both worth flying all match, so
  buying a heavier ship is a choice and not simply the next step up.

Filled in by us, until the owner says otherwise:
- *default* Six classes (see Ship classes and weapons), bought with gold at your home dock, or on the station while your
  team holds it and it is quiet.
- *default* Every class also has a slot each for an engine, a shield and a repair bot, each upgraded in steps.
- *default* The weapon belongs to the class: you start with its base weapon and buy its upgraded weapon.
- *default* Everyone starts in a Scout.
- *default* Hulls you bought stay yours: swap for free when docked, keeping the same share of health. Engine, shield and
  repair bot work in percent and move with you to any hull; an upgraded weapon stays with its class. So a new hull adds a
  choice and never throws gold away.

## Scope: objectives

- The first version has one objective: one space station in the middle. More may come later; none are designed yet.
- *default* The station is built as one type of objective, so more stations or another type can be added later.

## Rules: gold and dying

From the owner's Q5 answer:
- Dying costs you about half of your unspent gold (the owner's "half?": a number to tune).
- A kill pays gold that grows with the victim's kill streak: the longer their streak, the bigger the reward.

Filled in by us, until the owner says otherwise:
- *default* You keep your ship's parts when you die. Only unspent gold is at risk, so flying home to spend it is a real
  choice.
- *default* The lost gold disappears; the killer is paid the kill reward only.
- *default* A streak is kills since your last death. A victim with no streak still pays a decent base reward.
- *default* Assists pay a share, and capturing the station pays everyone who sat on it.
- *default* Everyone also gets a small steady income, so a team without the station can still build up.
- *default* Hits alone pay nothing (dropped from the loop: it would reward spraying the station).
- *default* You launch again a few seconds after dying.

## Rules: joining

From the owner's answer:
- No fixed roster: people drop in, play a few minutes and leave whenever they like.
- 2, 3 or 4 teams, chosen when the match is created; 2 is the default.
- Always 12 ships at most: 2 teams of 6, 3 teams of 4 or 4 teams of 3, with bots.
- A new player goes to the team with the fewest players; if tied, the team with the fewest kills; if still tied, random.

Filled in by us, until the owner says otherwise:
- *default* Bots fill every empty seat, so there are always 12 ships. A person joining replaces a bot on their team; when
  they leave, a bot takes the seat.
- *default* "Fewest players" counts people, not bots.
- *default* Someone joining mid-match gets extra starting gold for the time already played, so they aren't stuck in a
  basic ship against built-up ones.
- *default* Someone who leaves and comes back to the same match gets their old team, gold and ship back, so leaving is
  no way to switch teams.
- *default* A team's kills stay when the player who made them leaves.

## Rules: upgrades

From the owner's Q4 answer:
- Every match starts fresh: no gold or ship parts carry over from earlier matches.

Filled in by us, until the owner says otherwise:
- *default* Everyone starts with the same basic ship.
- *default* The first upgrade is affordable within the first minute or two, so the early game is already fun.

## Rules: flight

From the owner's Q3 answer:
- Ships keep most of their momentum: you keep going until you thrust another way. At most a slight friction.

Filled in by us, until the owner says otherwise:
- *default* WASD thrusts up, left, down and right on the screen; the mouse aims. You can fly one way and shoot another.
- *default* Every ship has a top speed. Engines raise it and the thrust; heavier hulls take longer to turn around.
- *default* "Sitting on" a station means being anywhere over it, not standing still. Slowing down to stay on it is part
  of the skill.

## Rules: winning

From the owner's Q2 answer:
- A match ends when a team reaches the kill limit or when time runs out, whichever comes first.
- Both are settings chosen when the match is created: 100 team kills and 30 minutes by default, for every team count.

Filled in by us, until the owner says otherwise:
- *default* When time runs out the team with the most kills wins; equal kills at the top is a draw between those teams.
- *default* Allowed range: kill limit 20 to 300 in steps of 10, game length 5 to 60 minutes in steps of 5.
- *default* The station doesn't win the match directly: it pays for the ships that get the kills.

## Rules: map

From the owner's answer:
- One station, in the middle of the map, and everyone fights over it.
- About 10 seconds of flight from the station to the edge in any direction.
- The map has no edges: it wraps.

Filled in by us, until the owner says otherwise:
- *default* "10 seconds" is the Fighter's top speed (a middle ship): 3,000 px to the wrap line, a 6,000 x 6,000 px map.
- *default* Ships, shots, blasts and the camera cross the seam as if it weren't there. Nothing marks it, and the background
  repeats without a visible join.
- *default* All distances (sight, blast, bots) are measured the shortest way round.
- *default* The minimap is centred on your ship and wraps too, so it never jumps at the seam. The station always shows on it.
- *default* Each team has a **home dock** 1,500 px from the station, halfway to the wrap line. It can't be attacked or
  captured and pays no gold. You launch, repair and shop there, whoever holds the station.
- *default* Everyone launches from their home dock, including the team that holds the station, so nobody reinforces it
  faster. You leave at full speed in the direction you aim.
- *default* No enemy shot gets inside a dock's ring (250 px), and nobody can fire out of it. Leaving gives 2 s of
  protection that ends when you shoot.
- *default* The station starts neutral with no arms or orb, so the match opens with a race to sit on it.

## Rules: stations

From the owner's Q1 answer:
- The station belongs to a team and pays that team gold every second it is held.
- Taking one has three stages: destroy the arms, then the orb (it can't be hurt while an arm stands), then your team
  sits on the station for 15 seconds.
- Sitting on your own station shields you: most enemy weapons hit the station instead of you. Your own team's shots
  pass through it, so you can fire out.
- The station regenerates over time, but not while it is being attacked.

Filled in by us, until the owner says otherwise:
- *default* "Most weapons": the exception is the blast of heavy weapons, which reaches ships sitting on their station
  near the impact. Direct hits still land on the station.
- *default* The cover ends when the orb dies, so nobody is shielded during the 15 second capture.
- *default* A shot that would have hit a sheltering ship does double damage to the station. Without this a sheltered team
  is too hard to move (see Balance v1).
- *default* Regeneration starts 12 seconds after the last hit, long enough for a beaten attacker to fly back.
  Damaged arms and the orb heal; a destroyed arm comes back only after a longer quiet spell.
- *default* Each player on the team gets the station's gold in full, so nobody competes with teammates for it.
- *default* The 15 seconds run only while exactly one team is on the station. Two or more teams on it, whoever they are,
  pause it for everyone. One team's progress drains (1 s per second) while the station is empty, and twice as fast while
  another team has it alone; only then does the new team's own count start.
- *default* More teammates on it don't make it faster.
- *default* Once the orb is dead the station pays nobody until it is captured. The old owner can sit on it to retake it.
- *default* On capture the orb and arms rebuild for the new owner over a short time.
- *default* Arms carry guns, so killing them also makes the station safer to approach.
- *default* The team that holds the station can repair and shop on it, but only when it hasn't been hit for 12 seconds.
  Launching stays at the home dock (changed from our earlier proposal: with one station, launching on it would give the
  holder instant reinforcements).

## House rules that already apply

- The shop is a popover, opened when docked; the action bar only holds things you use.
- No messages or indicators over the play view; the view fills the screen; the HUD never resizes.
- WASD is movement only. The camera keeps your ship centred.
- Income is never cut to fix balance. Upgrades must feel big.
- Out of sight, the station shows as you last saw it. Bots know only what a player in their seat would.
- Never a long flight with nothing to do: the home docks are close to the station for this reason.
- Tuning by formula, not simulation. Finished CC0 art and real recorded sounds from the first playable.

## Balance v1 (game-designer)

2026-12-25. First numbers, all from the formulas shown: nothing here is simulated or playtested. Every number is a
*default*. Balanced for 2 teams of 6 first, then checked for 3 x 4 and 4 x 3. Distances are world px, a Scout is 24 px wide.

**In short**
- Every class has a job, light ones included, and no class wins everything. The Dreadnought is the best duelist fully built (about 20% above average),
  but the full Scout beats it, and it is the slowest.
- A lone attacker needs about 60 s to break an empty station, a full team 10 s. A full light team needs about two assaults
  to break one with as many defenders sheltering on it.
- First purchase within a minute, first new hull at about 1 minute, a full build at about 17 (Scout) to 29 minutes
  (Dreadnought) in an even match.
- Holding the station the whole match is worth about 1.4 times the power of the other team at worst, not a runaway.
- At the owner's 100 kills and 30 minutes, 2 teams end on kills; 3 and 4 teams usually end on the clock.

### 1. Ship classes

| Class | Hull | Armor | Effective health | Thrust (px/s²) | Top speed (px/s) | Reverse course | Radius | Price |
|---|---|---|---|---|---|---|---|---|
| Scout | 150 | 0% | 150 | 420 | 340 | 1.6 s | 12 | start |
| Interceptor | 180 | 5% | 189 | 370 | 325 | 1.8 s | 14 | 400 |
| Fighter | 240 | 10% | 267 | 310 | 295 | 1.9 s | 16 | 800 |
| Gunship | 310 | 15% | 365 | 240 | 260 | 2.2 s | 20 | 1,400 |
| Missile frigate | 350 | 15% | 412 | 190 | 235 | 2.5 s | 23 | 1,900 |
| Dreadnought | 560 | 25% | 747 | 140 | 205 | 2.9 s | 30 | 2,800 |

- `effective health = hull / (1 - armor)`; armor cuts every hit by that share, except needles and railgun shots.
- `time to reverse = 2 x top speed / thrust`.
- **Friction:** 8% of speed per second when you don't thrust. After 5 s of drifting you still have 67% of your speed.

Parts, one slot each, same price on every hull:

| Step | Price | Engine: thrust / top speed | Shield: extra health | Repair bot: hull per second |
|---|---|---|---|---|
| 1 | 200 | +20% / +10% | +20% | 1% |
| 2 | 500 | +40% / +20% | +40% | 2% |
| 3 | 1,000 | +60% / +30% | +60% | 3% |

- The shield refills over 6 s once you haven't been hit for 6 s; the repair bot starts after 5 s without a hit.
- Docked repair: 10% of hull per second.
- Full build (hull, upgraded weapon, all parts): Scout 5,600, Interceptor 6,100, Fighter 6,700, Gunship 7,500, Frigate
  8,200, Dreadnought 9,400.

### 2. Weapons

| Weapon | Price | Damage | Shots/s | Damage/s | Shot speed | Range | Blast radius | Extra |
|---|---|---|---|---|---|---|---|---|
| Light projectiles | - | 5 | 8 | 40 | 800 | 420 | - | |
| Needle gun | 500 | 7 | 8 | 56 | 900 | 460 | - | ignores armor; +25% per hit in a row on one ship, up to 3x |
| Laser beam | - | 40/s | held | 40 | instant | 260 | - | |
| Focusing beam | 600 | 46/s | held | 46 | instant | 300 | - | +25% per second on one ship, up to 2x; cools off target |
| Cannon | - | 32 | 1.6 | 51 | 800 | 520 | - | |
| Railgun | 800 | 110 | 0.67 | 73 | 2,400 | 700 | - | 1 s charge; ignores armor; goes through every ship in line |
| Plasma cannon | - | 46 | 1.25 | 58 | 520 | 420 | 50 | |
| Charged plasma | 1,000 | 170 | 0.5 | 85 | 440 | 460 | 95 | values at full charge |
| Ballistic missiles | - | 130 | 0.6 | 78 | 400, up to 1,000 | 600 | 75 | speeds up 700 px/s² |
| Remote warhead | 1,200 | 150 | 0.6 | 90 | 400, up to 1,000 | 650 | 115 | click again to set it off |
| Siege gun | - | 170 | 0.4 | 68 | 360 | 520 | 110 | +25% against the station |
| Shockwave shell | 1,500 | 230 | 0.4 | 92 | 400 | 560 | 150 | +25% against the station; shoves ships |

- A direct hit does full damage. A near miss or a hit on the deck under a sheltering ship does blast damage: 50% at the
  hull, falling evenly to 15% at the blast's edge.
- Weapon streaks (needle, focusing beam) build only on ships, never on the station.
- No ammo and no energy bar: fire rate and range are the limits.
- Shove: 320 px/s at the center of the blast, 100 at its edge. `distance = shove² / (2 x thrust)`: Scout 122 px,
  Interceptor 138, Fighter 165, Gunship 213, Frigate 269, Dreadnought 366. The station's deck has a radius of 160 px, so
  the shell clears heavy ships off it while light ones hold on. A full engine cuts these by 38%.

**Hit chance.** The shooter leads the target's current drift; the target thrusts sideways while the shot is in the air.
- Dodge: `D = ½ x thrust x t²`, for flight time `t`. Once the target reaches top speed `v`: `D = v x t - v² / (2 x thrust)`.
- Aim spread: `s = distance x tan(3.5°)`, the Normal bot from Skimmer. A good player is steadier.
- `P = average over u in (-D, D) of [Phi((R - u) / s) - Phi((-R - u) / s)]`, where `R` = ship radius + shot radius.
- Measured at each weapon's working range, 60% of its maximum. A beam has no flight time, so only aim matters.

Direct hit chance on a ship with no parts / a ship with a full engine:

| Weapon | Scout | Interceptor | Fighter | Gunship | Frigate | Dreadnought |
|---|---|---|---|---|---|---|
| Light projectiles | .55 / .42 | .63 / .52 | .71 / .62 | .83 / .77 | .89 / .86 | .96 / .95 |
| Needle gun | .53 / .43 | .61 / .52 | .68 / .61 | .80 / .75 | .86 / .83 | .94 / .93 |
| Laser beam | .91 / .91 | .94 / .94 | .96 / .96 | .99 / .99 | 1.0 / 1.0 | 1.0 / 1.0 |
| Focusing beam | .85 / .85 | .90 / .90 | .93 / .93 | .97 / .97 | .99 / .99 | 1.0 / 1.0 |
| Cannon | .46 / .33 | .54 / .41 | .62 / .50 | .75 / .66 | .82 / .77 | .92 / .90 |
| Railgun | .49 / .48 | .54 / .53 | .58 / .58 | .67 / .67 | .72 / .72 | .83 / .83 |
| Plasma cannon | .40 / .25 | .49 / .32 | .61 / .41 | .78 / .60 | .88 / .75 | .97 / .92 |
| Charged plasma | .34 / .21 | .41 / .26 | .52 / .33 | .71 / .48 | .84 / .64 | .96 / .87 |
| Ballistic missiles | .28 / .18 | .35 / .22 | .44 / .29 | .60 / .42 | .72 / .56 | .86 / .77 |
| Remote warhead | .25 / .16 | .31 / .20 | .40 / .25 | .55 / .38 | .67 / .51 | .82 / .72 |
| Siege gun | .15 / .10 | .19 / .12 | .24 / .15 | .35 / .22 | .49 / .31 | .73 / .50 |
| Shockwave shell | .16 / .11 | .20 / .13 | .26 / .16 | .38 / .24 | .51 / .33 | .75 / .53 |

**Time to kill**, one against one: `effective health / (damage per second x (hit chance + blast share) x streak bonus)`.
Two attackers halve it.

Base weapons, no parts (seconds; row shoots column):

| | Scout | Interceptor | Fighter | Gunship | Frigate | Dreadnought |
|---|---|---|---|---|---|---|
| Scout | 6.9 | 7.5 | 9.4 | 11.0 | 11.6 | 19.4 |
| Interceptor | 4.1 | 5.0 | 6.9 | 9.2 | 10.3 | 18.7 |
| Fighter | 6.4 | 6.9 | 8.4 | 9.5 | 9.8 | 15.9 |
| Gunship | 4.2 | 4.8 | 6.0 | 7.3 | 7.7 | 13.2 |
| Frigate | 6.8 | 6.9 | 7.7 | 7.8 | 7.4 | 11.1 |
| Dreadnought | 5.8 | 6.4 | 7.7 | 8.8 | 8.6 | 12.9 |

Upgraded weapons, full engine and shield on both sides:

| | Scout | Interceptor | Fighter | Gunship | Frigate | Dreadnought |
|---|---|---|---|---|---|---|
| Scout | 8.4 | 7.9 | 8.1 | 7.0 | 6.1 | 6.9 |
| Interceptor | 4.4 | 4.9 | 6.1 | 7.6 | 8.3 | 14.0 |
| Fighter | 6.8 | 7.4 | 9.0 | 10.2 | 10.6 | 14.8 |
| Gunship | 6.4 | 7.1 | 8.7 | 9.9 | 9.7 | 15.1 |
| Frigate | 6.3 | 7.1 | 8.9 | 10.2 | 10.2 | 15.7 |
| Dreadnought | 8.1 | 9.0 | 10.8 | 12.2 | 11.9 | 17.6 |

**Each class's job and counter**

| Class | Job | Beaten by |
|---|---|---|
| Scout | first to the station; kills the heaviest ships late (needles ignore armor and rarely miss a big hull) | Interceptor |
| Interceptor | hunts light ships; finishes damaged ones | anything that keeps it past 300 px; heavy ships |
| Fighter | long range; lines up ships crossing the station | Interceptor up close, heavy ships in a straight trade |
| Gunship | all-rounder; blast reaches sheltering ships | Dreadnought; Scout once kitted, about even |
| Missile frigate | hits the station from outside its guns; catches dodgers with Remote warhead | light ships that get close early on |
| Dreadnought | breaks the station, clears its deck | a full needle Scout (6.9 s against 8.1 s); being outrun |

**Same gold, who wins?** Average duel ratio against the best build of every class at that budget. Above 1 wins more (repair bots left out):

| Gold | Scout | Interceptor | Fighter | Gunship | Frigate | Dreadnought |
|---|---|---|---|---|---|---|
| 1,000 | 1.16 | 1.15 | 0.74 | - | - | - |
| 2,000 | 1.34 | 1.37 | 1.03 | 0.94 | 0.56 | - |
| 3,500 | 1.10 | 1.14 | 0.96 | 1.08 | 0.90 | 0.86 |
| 5,500 | 0.93 | 1.04 | 0.92 | 1.03 | 1.01 | 1.08 |
| 9,400 | 0.90 | 1.02 | 0.90 | 1.03 | 1.00 | 1.20 |

- **Light ships last:** a full Scout beats the Dreadnought and matches the Frigate late, for 60% of the Dreadnought's gold,
  and it can leave a fight it is losing.
- **Watch the Interceptor at 2,000 gold.** It wins most duels, and beats Scouts all match. The table starts at working
  range, so it leaves out the shots it takes while closing in; a Fighter that backs away has only 30 px/s less speed.
- **Watch the Dreadnought at full build.** If it takes over, lower its hull first.
- **A bare heavy hull is a poor buy.** 1,900 gold for a Frigate with no parts loses to a kitted light ship. The shop should
  show this simply by comparing totals before you buy.
- **The Fighter looks weakest on paper** (0.90). The formula can't count its range or shots through two ships.

### 3. The station

| | Value |
|---|---|
| Total health at the start | `400 x ships per team`: 2,400 (2 x 6), 1,600 (3 x 4), 1,200 (4 x 3) |
| Split | half in 4 arms, half in the orb. With 2 teams: 300 per arm, 1,200 in the orb |
| Growth | +5% per minute, up to double at 20 minutes, to keep up with better weapons |
| Deck (shelter and capture area) | 160 px radius |
| Arm guns | 12 damage/s each, shot speed 500, range 320; they shoot the nearest enemy |
| Regeneration | after 12 s without a hit: 1.5% of each part per second; a destroyed arm returns at half health after 45 s |
| After a capture | orb at half health and one arm at once, then another arm every 5 s |
| Gold | 3 per second to every player on the holding team |

- Every weapon except beams outranges the arm guns. A lone Interceptor has to fly into them, so it is a poor solo breaker.
- Station health follows team size so that a team can always do the job alone.

**Nobody on it:** `time = health / (attackers x damage per second)`. The station can't dodge. Add 15 s to capture.

| | 1 attacker | 3 attackers | Full team | Every rival team at once |
|---|---|---|---|---|
| 2 x 6, start, base Scouts | 60 s | 20 s | 10 s (6) | 10 s (6) |
| 3 x 4, start, base Scouts | 40 s | 13 s | 10 s (4) | 5 s (8) |
| 4 x 3, start, base Scouts | 30 s | 10 s | 10 s (3) | 3 s (9) |
| 2 x 6, late, full Gunships | 56 s | 19 s | 9 s | 9 s |
| 2 x 6, late, full Dreadnoughts | 42 s | 14 s | 7 s | 7 s |

**With defenders sheltering on it.** Defenders lose nobody while it stands; attackers do, so their fire fades:
- `damage of one assault = S x (1 + p) x A² x E / (2 x (N x d + 6))`
- `A` attackers with effective health `E` and station damage `S`; `N` defenders each dealing `d` per second; 6 is the arm
  guns; `(1 + p)` is the double damage from shots that would have hit someone (`p` = hit chance).
- Damage stays between assaults if the next one arrives within 12 s. Respawn plus flight is 9 to 12 s.

2 x 6. A time means it breaks in one go, with ships lost; otherwise the number of full assaults needed:

| Attackers and defenders alike | 1 on 1 | 3 on 1 | 3 on 3 | 6 on 1 | 6 on 3 | 6 on 6 |
|---|---|---|---|---|---|---|
| Base Scouts, start | 14 | 1.6 | 4.1 | 7 s, lose 1 | 1.0 | 2.0 |
| Gunships with step 1 parts, 5 min | 8 | 14 s, lose 2 | 2.3 | 5 s, lose 1 | 6 s, lose 2 | 1.1 |
| Railgun Fighters with step 1 parts, 10 min | 10 | 1.2 | 3.2 | 6 s, lose 1 | 7 s, lose 3 | 1.6 |
| Full Scouts, late | 17 | 1.9 | 5.1 | 12 s, lose 2 | 1.3 | 2.5 |
| Full Interceptors, late | 25 | 2.7 | 7.7 | 12 s, lose 3 | 1.9 | 3.8 |
| Full Gunships, late | 9 | 21 s, lose 2 | 2.7 | 7 s, lose 1 | 8 s, lose 3 | 1.3 |
| Full Dreadnoughts, late | 3 | 10 s, lose 1 | 1.1 | 5 s, lose 0 | 5 s, lose 1 | 5 s, lose 2 |

Smaller teams, one team attacking alone:

| | 1 defender | 2 defenders | Full team sheltering | All rivals against a full team |
|---|---|---|---|---|
| 4 base Scouts (3 x 4) | 8 s, lose 2 | 1.1 | 2.0 | 4 s, lose 2 |
| 3 base Scouts (4 x 3) | 9 s, lose 2 | 1.4 | 2.1 | 2 s, lose 1 |
| 4 full Gunships (3 x 4) | 7 s, lose 1 | 8 s, lose 2 | 1.3 | 4 s, lose 2 |
| 3 full Gunships (4 x 3) | 7 s, lose 1 | 10 s, lose 2 | 1.3 | 3 s, lose 1 |

- **Can a team of 4 or 3 do it alone? Yes:** 10 s if nobody is home, about two assaults against a whole sheltering team.
- **With 3 or 4 teams the holder faces 8 or 9 enemies** and can't hold for long if they all come. They also shoot each
  other, so the real figure sits between the last two columns.
- **Can a team without heavy ships move a sheltered defender? Yes,** by breaking the station under them. Full Scouts need
  1.9 assaults against six sheltering Dreadnoughts. All-Interceptor teams are worst at it (3.8).
- **Without the double damage rule** six Scouts would need 3.1 assaults instead of 2.0, and hiding would beat fighting.
- **Heavy ships do it directly:** the blast kills a sheltering Scout in about 4 s and a Dreadnought in 17 to 18 s (upgraded
  weapon, no parts), roughly 1.3 to 2 times as long as in the open.

### 4. Economy

| Source | Gold |
|---|---|
| Start | 150 |
| Steady income, everyone | 4 per second |
| Holding the station | +3 per second to each player on the team |
| Kill | `100 + 25 x victim's streak`, at most 400 |
| Assist (damage in the last 10 s) | 50 |
| Breaking the station | 25 per arm and 100 for the orb, split by damage done |
| Capture | `150 + 50 x minutes the last owner held it`, at most 500, to everyone who sat on it |
| Dying | lose half of unspent gold |

- The growing capture reward is the comeback rule. It works like the kill streak: the longer a team holds, the more
  it is worth taking. Nobody's income is cut.
- **First purchase:** 150 + 4 per second reaches 200 (engine or shield step 1) in 13 s, so it waits at your first dock visit,
  well inside a minute. An Interceptor (400) takes 63 s on steady income alone.

`net per second = 4 + 3 x hold share + kills x (100 + 25 x victim's streak) + assists x 50 + captures - deaths x half of
unspent gold`. Assumes one death per 90 s, unspent gold worth 55 s of income at death, one assist per kill, and an average
victim's streak equal to deaths / kills.

| 2 x 6, per player | Hold share | Kills / deaths per min | Net gold/s | 1 min | 5 min | 10 min | 15 min | 20 min | 30 min |
|---|---|---|---|---|---|---|---|---|---|
| Even match | 40% | .67 / .67 | 5.3 | 470 | 1,730 | 3,310 | 4,890 | 6,470 | 9,630 |
| Leading | 60% | .80 / .54 | 6.3 | 530 | 2,050 | 3,950 | 5,860 | 7,760 | 11,560 |
| Trailing | 20% | .54 / .80 | 4.3 | 410 | 1,430 | 2,710 | 3,990 | 5,270 | 7,830 |
| Lopsided, leading | 80% | .87 / .47 | 7.1 | 570 | 2,270 | 4,400 | 6,520 | 8,640 | 12,890 |
| Lopsided, trailing | 5% | .47 / .87 | 3.6 | 370 | 1,230 | 2,310 | 3,390 | 4,470 | 6,630 |

(Totals include the 150 start. In an even match the station is broken or contested the other 20% of the time.)

**Snowball check.** Best build each side can afford, compared by average duel ratio:

| | 5 min | 10 min | 15 min | 20 min |
|---|---|---|---|---|
| Leading / trailing | 1.10 | 1.15 | 1.21 | 1.18 |
| Lopsided | 1.23 | 1.31 | 1.43 | 1.31 |

- 1.5 times the gold gives about 1.2 times the power, because prices climb faster than strength. The gap peaks at 15 minutes
  and then closes as leaders run out of things to buy.
- **3 and 4 teams:** kills per player stay the same; station gold is shared by more teams, so an even match nets 4.9 (3 teams)
  and 4.7 (4 teams) per second instead of 5.3. With 4 teams, one that holds half the time reaches 5,690 at 15 minutes
  against 4,010 for the others: a 1.18 power gap, no worse than with 2 teams, and it has 9 enemies instead of 6.
- **Joining late:** `150 + 4 x seconds played`: 1,350 at 5 minutes, 2,550 at 10, 3,750 at 15. That is about 75% of an average
  player's total, so a newcomer can compete but staying is still better. They arrive at the dock with the shop available,
  so they can spend it before risking it.

### 5. How matches end

`team kills per minute = ships per team x 60 / seconds per life`. One life is about 90 s: 5 s respawn + 6 s flight + two
fights of 22 s (10 s approach, 12 s fight) + 15 s for a dock trip + 20 s around the station.

| | Kills per team per min | Even teams | Best team 20% above average |
|---|---|---|---|
| 2 x 6 | 4.0 | 100 kills at 25 min | 100 kills at 21 min |
| 3 x 4 | 2.7 | clock, about 80 kills | clock, about 96 kills |
| 4 x 3 | 2.0 | clock, about 60 kills | clock, about 72 kills |

- The life length is the biggest guess. At 75 s, 2 x 6 ends at 20 minutes; at 120 s it ends on the clock with 90 kills.
- Both settings stay at the owner's defaults for every team count. The clock ending a 3 or 4 team match is fine: the most
  kills wins.

### 6. Map

**View:** 800,000 px² of world on every screen, the same method as Skimmer but 3 times the area, because ships here are faster
and keep drifting. At a 2.4 wide canvas that is 693 px to each side and 289 px up and down.

**Flight times** at top speed (distance / speed):

| | Dock to station (1,500) | Station to wrap line (3,000) | Station to corner (4,243) | Once around (6,000) |
|---|---|---|---|---|
| Scout | 4.4 s | 8.8 s | 12.5 s | 17.6 s |
| Interceptor | 4.6 s | 9.2 s | 13.1 s | 18.5 s |
| **Fighter (the owner's 10 s)** | 5.1 s | **10.2 s** | 14.4 s | 20.3 s |
| Gunship | 5.8 s | 11.5 s | 16.3 s | 23.1 s |
| Missile frigate | 6.4 s | 12.8 s | 18.1 s | 25.5 s |
| Dreadnought | 7.3 s | 14.6 s | 20.7 s | 29.3 s |

**Wrapping**
- The longest distance between two points is 3,000 px along an axis. The longest weapon reaches 700 px, so nothing shoots
  around the map.
- The widest view (3.0 canvas) shows 775 px to each side, so you never see the same ship twice.

**Home docks**, all 1,500 px from the station:

| Teams | Positions from the station | Distance to rival docks |
|---|---|---|
| 2 | left and right (±1,500, 0) | 3,000 both ways round: exactly even |
| 3 | 120° apart: (0, 1,500), (±1,299, -750) | 2,598 to both |
| 4 | the diagonals (±1,061, ±1,061) | 2,121 to two, 3,000 to the third, the same for every team |

- With 3 teams a square map can't be perfectly even: the routes through the wrap differ (3,402 against 3,969 px), and the
  team straight above or below the station sees it a little later. The route that matters, dock to station, is equal.
- With 4 teams the diagonals beat up, down, left and right, because the view is wider than it is tall.

**Is the flight in empty? No.** With 2 teams the station comes into view after about 645 px: 1.9 s in a Scout, 3.1 s in a
Dreadnought. From a diagonal dock it takes about 870 px: 2.5 to 4.2 s. Ships fighting around it show up sooner. The space
behind the docks is for flanking and escaping, and nobody has to cross it.

**Opening minute:** Scouts reach the open station about 4 s after launch, so the first fight and the first 150 gold capture
reward come at once.

### 7. Done means

1. Every value in sections 1 to 4 lives in one data file, and tests assert it.
2. A test recomputes both time-to-kill tables from the formulas, within 5%.
3. No class is above 1.25 or below 0.85 in average duel ratio at 5,500 and 9,400 gold.
4. A full Scout beats a full Dreadnought, and a full Dreadnought beats every other class.
5. An empty station falls to one full team of base Scouts in 9 to 11 s, for 2 x 6, 3 x 4 and 4 x 3.
6. Equal base Scout teams, all defenders sheltering: 1.5 to 2.5 assaults.
7. Power gap at 15 minutes: at most 1.25 for leading / trailing, 1.5 for lopsided.
8. The first part is affordable within 60 s with no kills and no captures.
9. No weapon range is above 1,000 px, and shots, blasts and sight work the same across the seam.
10. In live play: 2 x 6 matches end between 18 and 30 minutes, and the station changes hands 5 to 15 times. If not, correct
    the 90 s life first, then the prices.
