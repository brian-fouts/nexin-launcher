# Nexin Nebula (DRAFT)

Status: **owner Q&A done (10/10), Balance v1 written (by formula), Plan v1 written, nothing built.** Started 2026-12-25.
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
- 2026-12-25, art (hard rule):
  > "just so you know.. dev graphics are not allowed"
- 2026-12-25, how long a ship survives:
  > "30 seconds to 3 minutes is about how long i would expect. 90 being median"
- 2026-12-25, bounty (after our note that 2-team matches may run a bit longer than 21 to 25 minutes):
  > "that's fine. if everyone sits still and doesn't play then the game times out after 30 minutes or whatever. maybe we
  > say that the bounty on the ship scales with survival time in addition to number of kills"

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
- It also grows with how long the victim has survived since launching (owner, 2026-12-25). Survival time adds to the streak
  reward and never lowers it.

Filled in by us, until the owner says otherwise:
- *default* You keep your ship's parts when you die. Only unspent gold is at risk, so flying home to spend it is a real
  choice.
- *default* The lost gold disappears; the killer is paid the kill reward only.
- *default* A streak is kills since your last death. A victim with no streak still pays a decent base reward.
- *default* Kill gold = `100 + streak part + survival part` (numbers in Balance v1, section 4). Survival adds 1 gold for every
  second past the first 30, up to 300.
- *default* Survival runs from launch to death. Docking doesn't restart it, but it **pauses inside your home dock's ring**: nobody can
  shoot you there, so that time isn't survived, only waited. Time docked on the station counts, because it can be attacked.
- *default* Everyone's current bounty shows in the scoreboard, never where they are. The log shows what a kill paid. Without
  this a bounty can't tempt anyone.
- *default* From the third kill of the same victim by the same killer within 3 minutes, the base part is 25 instead of 100.
  Streak and survival parts are always paid in full.
- *default* No key or mouse input for 60 s: a bot flies your ship until you touch a control. Its bounty goes on.
- *default* Bots carry and earn bounties exactly like people. No bounty markers over the play view.
- *default* Assists pay a share, and capturing the station pays everyone who sat on it.
- *default* Everyone also gets a small steady income, so a team without the station can still build up.
- *default* Hits alone pay nothing (dropped from the loop: it would reward spraying the station).
- *default* 5 s after dying you are back in your home dock with the shop available. You launch when you first thrust, so every
  death is also a shopping trip, and someone who walked away stays safe in the dock.
- *default* A death counts as a team kill for the last enemy who hit you in the past 10 s. If only arm guns did, the team
  holding the station gets the team kill, and nobody gets kill gold.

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
  faster. Your first thrust launches you, at full speed in the direction you aim.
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
- *default* You are "on the station" when your ship's center is within 160 px of the station's center. The arms stick out past
  that and don't count. Ships fly over the station and never collide with it. Sizes are in Balance v1, section 3.
- *default* Enemy shots fly over bare deck. They stop at an arm, at the orb, or at a sheltering ship: then the station takes the
  hit in its place (the nearest standing arm, or the orb once all arms are gone).
- *default* One shot hurts one part of the station, once: the part it hits, or for a near miss the nearest part in the blast.
  While an arm stands, shots that hit the orb stop there and do nothing.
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
- Tuning by formula, not simulation. Real recorded sounds from the first playable.
- **No dev graphics, ever** (owner, 2026-12-25: "dev graphics are not allowed"). Only finished CC0 art goes on screen: ships,
  station, docks, shots, blasts, background, HUD icons, shop pictures and minimap. If an asset isn't ready, its feature
  waits; it never ships with a stand-in.

## Balance v1 (game-designer)

2026-12-25, revised the same day at plan review. All from the formulas shown: nothing here is simulated or playtested. Every number is a
*default*. Balanced for 2 teams of 6 first, then checked for 3 x 4 and 4 x 3. Distances are world px, a Scout is 30 px wide.

**In short**
- Every class has a job, light ones included, and no class wins everything. The Dreadnought is the best duelist fully built (about 11% above average),
  but the full Scout beats it, and it is the slowest.
- A lone attacker needs about 60 s to break an empty station, a full team 10 s. A full light team needs about two assaults
  to break one with as many defenders sheltering on it.
- First purchase within a minute, first new hull at about 1 minute, a full build at about 17 (Scout) to 28 minutes
  (Dreadnought) in an even match.
- Holding the station the whole match is worth about 1.4 times the power of the other team at worst, not a runaway.
- A kill pays 100, more for the victim's streak and more for how long they survived: 200 on average, 700 at most.
- At the owner's 100 kills and 30 minutes, 2 teams end at about 26 minutes with one team ahead, and between 100 kills and the
  clock when even; 3 and 4 teams end on the clock.

### 1. Ship classes

| Class | Hull | Armor | Effective health | Thrust (px/s²) | Top speed (px/s) | Reverse course | Radius | Price |
|---|---|---|---|---|---|---|---|---|
| Scout | 150 | 0% | 150 | 420 | 340 | 1.6 s | 15 | start |
| Interceptor | 180 | 5% | 189 | 370 | 325 | 1.8 s | 17 | 400 |
| Fighter | 240 | 10% | 267 | 310 | 295 | 1.9 s | 19 | 800 |
| Gunship | 310 | 15% | 365 | 240 | 260 | 2.2 s | 23 | 1,200 |
| Missile frigate | 350 | 15% | 412 | 190 | 235 | 2.5 s | 26 | 1,500 |
| Dreadnought | 560 | 25% | 747 | 140 | 205 | 2.9 s | 32 | 2,600 |

- `effective health = hull / (1 - armor)`; armor cuts every hit by that share, except needles and railgun shots.
- `time to reverse = 2 x top speed / thrust`.
- **Radius** is the hit circle, in world px. All ships grew at plan review (from 12, 14, 16, 20, 23, 30): a Scout is now 25 px
  wide on a 1280 x 720 screen instead of 20, a Dreadnought 53.
- **Friction:** 8% of speed per second when you don't thrust. After 5 s of drifting you still have 67% of your speed.

Parts, one slot each, same price on every hull:

| Step | Price | Engine: thrust / top speed | Shield: extra health | Repair bot: hull per second |
|---|---|---|---|---|
| 1 | 200 | +20% / +10% | +20% | 1% |
| 2 | 500 | +40% / +20% | +40% | 2% |
| 3 | 1,000 | +60% / +30% | +60% | 3% |

- The shield refills over 6 s once you haven't been hit for 6 s; the repair bot starts after 5 s without a hit.
- Docked repair: 10% of hull per second.
- Full build (hull, upgraded weapon, all parts): Scout 5,600, Interceptor 6,100, Fighter 6,700, Gunship 7,300, Frigate
  7,800, Dreadnought 9,200.

### 2. Weapons

| Weapon | Price | Damage | Shots/s | Damage/s | Shot speed | Range | Shot radius | Blast radius | Extra |
|---|---|---|---|---|---|---|---|---|---|
| Light projectiles | - | 5 | 8 | 40 | 800 | 420 | 3 | - | |
| Needle gun | 500 | 7 | 8 | 56 | 900 | 460 | 3 | - | ignores armor; +20% per hit in a row on one ship, up to 2.6x |
| Laser beam | - | 40/s | held | 40 | instant | 260 | 4 | - | |
| Focusing beam | 600 | 46/s | held | 46 | instant | 300 | 4 | - | +25% per second on one ship, up to 2x; cools off target |
| Cannon | - | 35 | 1.6 | 56 | 800 | 520 | 5 | - | |
| Railgun | 800 | 120 | 0.67 | 80 | 2,400 | 700 | 5 | - | 1 s charge; ignores armor; goes through every ship in line |
| Plasma cannon | - | 46 | 1.25 | 58 | 520 | 420 | 8 | 50 | |
| Charged plasma | 1,000 | 170 | 0.5 | 85 | 440 | 460 | 8, 16 at full charge | 95 | values at full charge |
| Ballistic missiles | - | 145 | 0.6 | 87 | 400, up to 1,000 | 600 | 9 | 75 | speeds up 700 px/s² |
| Remote warhead | 1,200 | 150 | 0.6 | 90 | 400, up to 1,000 | 650 | 9 | 115 | click again to set it off |
| Siege gun | - | 170 | 0.4 | 68 | 360 | 520 | 12 | 110 | +25% against the station |
| Shockwave shell | 1,500 | 230 | 0.4 | 92 | 400 | 560 | 12 | 125 | +25% against the station; shoves ships |

- A direct hit does full damage. A near miss or a hit on the deck under a sheltering ship does blast damage: 50% when the
  shot just touches the hull, falling evenly to 15% when its center is a full blast radius from the hull.
- Shot radius is the shot's hit circle: it hits when it comes within `ship radius + shot radius`. Beams use it as half their
  width. Arm-gun shots: 4.
- **The Shockwave's blast is 125, down from 150.** That was 57% of the view's height at 1280 x 720; now it is 48%. It still covers
  most of the deck, and it takes the edge off the strongest full build.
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
| Light projectiles | .63 / .50 | .71 / .59 | .78 / .69 | .88 / .83 | .92 / .90 | .97 / .96 |
| Needle gun | .62 / .51 | .69 / .59 | .75 / .68 | .85 / .81 | .90 / .88 | .96 / .95 |
| Laser beam | .95 / .95 | .97 / .97 | .98 / .98 | 1.00 / 1.00 | 1.00 / 1.00 | 1.00 / 1.00 |
| Focusing beam | .92 / .92 | .94 / .94 | .96 / .96 | .99 / .99 | .99 / .99 | 1.00 / 1.00 |
| Cannon | .53 / .38 | .61 / .47 | .69 / .57 | .80 / .72 | .86 / .81 | .94 / .92 |
| Railgun | .56 / .55 | .60 / .60 | .65 / .64 | .72 / .72 | .77 / .77 | .85 / .85 |
| Plasma cannon | .46 / .29 | .56 / .36 | .67 / .46 | .83 / .65 | .91 / .80 | .97 / .94 |
| Charged plasma | .38 / .23 | .45 / .28 | .57 / .36 | .75 / .52 | .87 / .68 | .97 / .89 |
| Ballistic missiles | .32 / .20 | .39 / .25 | .49 / .32 | .65 / .47 | .76 / .61 | .88 / .80 |
| Remote warhead | .29 / .18 | .35 / .22 | .44 / .29 | .60 / .42 | .71 / .55 | .85 / .75 |
| Siege gun | .17 / .11 | .21 / .13 | .27 / .17 | .39 / .24 | .53 / .33 | .76 / .52 |
| Shockwave shell | .18 / .12 | .22 / .14 | .28 / .18 | .41 / .26 | .56 / .35 | .77 / .55 |

**Time to kill**, one against one: `effective health / (damage per second x (hit chance + blast share) x streak bonus)`.
Two attackers halve it.

Base weapons, no parts (seconds; row shoots column):

| | Scout | Interceptor | Fighter | Gunship | Frigate | Dreadnought |
|---|---|---|---|---|---|---|
| Scout | 5.9 | 6.7 | 8.5 | 10.4 | 11.1 | 19.2 |
| Interceptor | 3.9 | 4.9 | 6.8 | 9.2 | 10.3 | 18.7 |
| Fighter | 5.1 | 5.6 | 6.9 | 8.1 | 8.5 | 14.3 |
| Gunship | 4.0 | 4.6 | 5.8 | 7.0 | 7.5 | 13.2 |
| Frigate | 5.3 | 5.5 | 6.2 | 6.5 | 6.2 | 9.7 |
| Dreadnought | 5.9 | 6.4 | 7.7 | 8.6 | 8.3 | 12.7 |

Upgraded weapons, full engine and shield on both sides:

| | Scout | Interceptor | Fighter | Gunship | Frigate | Dreadnought |
|---|---|---|---|---|---|---|
| Scout | 7.0 | 6.8 | 7.1 | 6.5 | 5.9 | 7.4 |
| Interceptor | 4.0 | 4.6 | 5.9 | 7.5 | 8.2 | 14.0 |
| Fighter | 5.4 | 6.0 | 7.5 | 8.6 | 9.1 | 13.2 |
| Gunship | 6.6 | 7.2 | 8.6 | 9.7 | 9.5 | 15.0 |
| Frigate | 6.2 | 7.0 | 8.6 | 9.9 | 9.8 | 15.4 |
| Dreadnought | 9.2 | 10.2 | 11.9 | 12.5 | 11.9 | 17.5 |

**Each class's job and counter**

| Class | Job | Beaten by |
|---|---|---|
| Scout | first to the station; kills the heaviest ships late (needles ignore armor and rarely miss a big hull) | Interceptor |
| Interceptor | hunts light ships; finishes damaged ones | anything that keeps it past 300 px; heavy ships |
| Fighter | long range; lines up ships crossing the station | Dreadnought in a straight trade; an Interceptor that gets close |
| Gunship | all-rounder; blast reaches sheltering ships | Dreadnought |
| Missile frigate | hits the station from outside its guns; catches dodgers with Remote warhead | light ships that get close early on |
| Dreadnought | breaks the station, clears its deck | a full needle Scout (7.4 s against 9.2 s); being outrun |

**Same gold, who wins?** Average duel ratio against the best build of every class at that budget. Above 1 wins more (repair bots left out):

| Gold | Scout | Interceptor | Fighter | Gunship | Frigate | Dreadnought |
|---|---|---|---|---|---|---|
| 1,000 | 1.14 | 1.07 | 0.82 | - | - | - |
| 2,000 | 1.21 | 1.18 | 1.02 | 0.92 | 0.74 | - |
| 3,500 | 1.07 | 1.07 | 1.04 | 1.01 | 0.97 | 0.85 |
| 5,500 | 0.95 | 1.03 | 1.04 | 0.98 | 0.99 | 1.01 |
| 9,400 | 0.92 | 1.00 | 1.02 | 0.98 | 0.98 | 1.11 |

**Changed at plan review** (duel ratios before -> after, from all changes together):

| Problem | Change | Result |
|---|---|---|
| Fighter weakest | cannon 32 -> 35 damage, railgun 110 -> 120 | full build 0.90 -> 1.02 |
| Bare Frigate a poor buy | price 1,900 -> 1,500, missiles 130 -> 145 damage | 0.56 -> 0.74 at 2,000 gold, 0.90 -> 0.97 at 3,500 |
| Interceptor strong at 2,000 | none of its own: bigger ships and stronger rivals | 1.37 -> 1.18 |
| Scout strong at 2,000, so no reason to buy a hull | needle bonus 25% -> 20% per hit (3x -> 2.6x at most) | 1.34 -> 1.21; full build 0.90 -> 0.92 |
| Dreadnought strongest at full build | Shockwave blast 150 -> 125 | 1.20 -> 1.11 |
| Heavy hulls came late | Gunship 1,400 -> 1,200, Dreadnought 2,800 -> 2,600 | each is reached sooner |

- **Light ships last:** a full Scout beats the Dreadnought and matches the Gunship and Frigate, for 61% of the Dreadnought's
  gold, and it can leave a fight it is losing.
- **Still noted:** a Frigate right at 2,000 gold loses to kitted light ships (0.74); it pays off from about 3,000. The shop's
  comparison of totals should make that plain.
- **Still noted:** the Interceptor beats Scouts all match (that is its job). The table starts at working range, so it leaves
  out the shots it takes while closing in.
- **What the table can't count:** the Fighter's range and shots through two ships, and blasts that hit several ships at once. The
  last one favors the three heavy classes around the station: watch it in play before making them stronger.

### 3. The station

| | Value |
|---|---|
| Total health at the start | `400 x ships per team`: 2,400 (2 x 6), 1,600 (3 x 4), 1,200 (4 x 3) |
| Split | half in 4 arms, half in the orb. With 2 teams: 300 per arm, 1,200 in the orb |
| Growth | +5% per minute, up to double at 20 minutes, to keep up with better weapons |
| Deck (shelter and capture area) | 160 px radius |
| Orb | hit circle of radius 44 at the center |
| Arms | 4, on the diagonals (45°, 135°, 225°, 315°). Each is a capsule 46 px wide: center line from 160 to 217 px from the station's center, rounded tip at 240 |
| Arm guns | at 217 px, in the tip. 12 damage/s each, shot speed 500, shot radius 4, range 320; they shoot the nearest enemy |
| Regeneration | after 12 s without a hit: 1.5% of each part per second; a destroyed arm returns at half health after 45 s |
| After a capture | orb at half health and one arm at once, then another arm every 5 s |
| Gold | 3 per second to every player on the holding team |

- **240 px is confirmed.** On the diagonals the arms reach only `217 x 0.707 + 23 = 176` px up and down, against 263 px from the center to
  the edge of the view at 1280 x 720. So the whole station fits with about 85 px to spare.
- **Weapon ranges fit.** Range counts from your ship to the first thing hit. Every weapon except beams (420 to 700) outranges the
  arm guns (320), so you can shoot an arm from outside them. Beams (260 and 300) can't: a lone Interceptor has to fly into
  the guns, so it is a poor solo breaker. Gun fire reaches 537 px from the center at most, far from any dock's ring.
- **Hitting it is easy but not free.** At 60% of its range a Scout hits an arm pointing straight at it 91% of the time (`R = 23 + 3`,
  aim spread 15 px) and from the side nearly always. The times below count every shot as a hit, so real ones run up to about 10% longer.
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
| Base Scouts, start | 15 | 1.7 | 4.5 | 7 s, lose 2 | 1.1 | 2.1 |
| Gunships with step 1 parts, 5 min | 8 | 14 s, lose 2 | 2.3 | 5 s, lose 1 | 6 s, lose 2 | 1.1 |
| Railgun Fighters with step 1 parts, 10 min | 11 | 1.2 | 3.4 | 5 s, lose 1 | 7 s, lose 4 | 1.7 |
| Full Scouts, late | 19 | 2.1 | 5.7 | 11 s, lose 2 | 1.4 | 2.8 |
| Full Interceptors, late | 25 | 2.8 | 8.0 | 12 s, lose 3 | 2.0 | 3.9 |
| Full Gunships, late | 9 | 20 s, lose 2 | 2.7 | 7 s, lose 1 | 8 s, lose 3 | 1.3 |
| Full Dreadnoughts, late | 3 | 10 s, lose 1 | 1.1 | 5 s, lose 0 | 5 s, lose 1 | 5 s, lose 2 |

Smaller teams, one team attacking alone:

| | 1 defender | 2 defenders | Full team sheltering | All rivals against a full team |
|---|---|---|---|---|
| 4 base Scouts (3 x 4) | 8 s, lose 2 | 1.2 | 2.2 | 4 s, lose 3 |
| 3 base Scouts (4 x 3) | 9 s, lose 2 | 1.5 | 2.2 | 2 s, lose 1 |
| 4 full Gunships (3 x 4) | 7 s, lose 1 | 8 s, lose 2 | 1.3 | 3 s, lose 1 |
| 3 full Gunships (4 x 3) | 7 s, lose 1 | 9 s, lose 2 | 1.3 | 3 s, lose 1 |

- **Can a team of 4 or 3 do it alone? Yes:** 10 s if nobody is home, about two assaults against a whole sheltering team.
- **With 3 or 4 teams the holder faces 8 or 9 enemies** and can't hold for long if they all come. They also shoot each
  other, so the real figure sits between the last two columns.
- **Can a team without heavy ships move a sheltered defender? Yes,** by breaking the station under them. Full Scouts need
  1.6 assaults against six sheltering Dreadnoughts. All-Interceptor teams are worst at it (3.9).
- **Without the double damage rule** six Scouts would need 3.5 assaults instead of 2.1, and hiding would beat fighting.
- **Heavy ships do it directly:** the blast kills a sheltering Scout in 4 to 5 s and a Dreadnought in 17 to 18 s (upgraded
  weapon, no parts), roughly 1.3 to 2 times as long as in the open.

### 4. Economy

| Source | Gold |
|---|---|
| Start | 150 |
| Steady income, everyone | 4 per second |
| Holding the station | +3 per second to each player on the team |
| Kill | `100 + min(300, 25 x victim's streak) + min(300, seconds survived - 30)`, the last part never below 0; 700 at most |
| Assist (damage in the last 10 s) | 50 |
| Breaking the station | 25 per arm and 100 for the orb, split by damage done |
| Capture | `150 + 50 x minutes the last owner held it`, at most 500, to everyone who sat on it |
| Dying | lose half of unspent gold |

- The growing capture reward is the comeback rule. It works like the kill streak: the longer a team holds, the more
  it is worth taking. Nobody's income is cut.
- **First purchase:** 150 + 4 per second reaches 200 (engine or shield step 1) in 13 s, so it waits at your first dock visit,
  well inside a minute. An Interceptor (400) takes 63 s on steady income alone.

**Kill gold.** Streak and survival each have their own cap, so neither pushes the other out. Whole seconds only.

| Victim | Streak 0 | Streak 1 | Streak 3 | Streak 12 or more |
|---|---|---|---|---|
| 30 s life | 100 | 125 | 175 | 400 |
| 90 s | 160 | 185 | 235 | 460 |
| 3 min | 250 | 275 | 325 | 550 |
| 5 min 30 s or more | 400 | 425 | 475 | 700 |

- **It fits the owner's words:** nothing at 30 s, +60% on a plain kill at 90 s, two and a half times at 3 min. The cap at 5:30 is
  beyond all but 1.5% of lives.
- **Idle or docked player as a gold bag:** a bounty grows by 1 gold per second at most, a quarter of everyone's steady income, so
  waiting for one to ripen pays worse than any fight. It pauses in the home dock, and an idle ship gets a bot after 60 s.
- **Two friends trading kills:** lives of 10 to 15 s earn no survival part. The base 100 every 15 s or so would still be 6.7 gold per
  second, more than an average player's whole income, so from the third kill of the same victim in 3 minutes the base is 25:
  1.7 per second. An honest kill in a 2 x 6 match meets that rule about 3% of the time.
- **Hiding all match:** the hider earns nothing from their own bounty; it only makes them worth 400 to whoever finds them. They
  get steady income and no kills, and their team fights one ship short. No extra rule needed.

`net per second = 4 + 3 x hold share + kills x (100 + 25 x victim's streak + survival part) + assists x 50 + captures - deaths x
half of unspent gold`. Uses one death per 113 s (section 5), unspent gold worth 70 s of income at death (65% of a life, as
before), one assist per kill, and an average victim's streak equal to deaths / kills. The average survival part is 77 gold in an even match;
it is 59 for the leaders and 102 for the trailing team, whose victims live longer: a built-in comeback. It counts dock time as
survived, which overstates income by less than 0.1 per second.

| 2 x 6, per player | Hold share | Kills / deaths per min | Average kill | Net gold/s (was) | 1 min | 5 min | 10 min | 15 min | 20 min | 30 min |
|---|---|---|---|---|---|---|---|---|---|---|
| Even match | 40% | .53 / .53 | 202 | 5.4 (5.3) | 480 | 1,780 | 3,410 | 5,040 | 6,670 | 9,930 |
| Leading | 60% | .64 / .43 | 176 | 6.5 (6.3) | 540 | 2,090 | 4,030 | 5,970 | 7,910 | 11,790 |
| Trailing | 20% | .43 / .64 | 240 | 4.5 (4.3) | 420 | 1,490 | 2,830 | 4,160 | 5,500 | 8,180 |
| Lopsided, leading | 80% | .69 / .37 | 165 | 7.2 (7.1) | 580 | 2,290 | 4,440 | 6,580 | 8,730 | 13,020 |
| Lopsided, trailing | 5% | .37 / .69 | 266 | 3.8 (3.6) | 380 | 1,300 | 2,440 | 3,590 | 4,740 | 7,030 |

(Totals include the 150 start. In an even match the station is broken or contested the other 20% of the time.)
Lives are longer than first assumed, so there are fewer kills, but each pays more: nobody's income went down.

**When each hull comes within reach** in an even match, saving for nothing else: Interceptor under 1 minute, Fighter 2, Gunship 3,
Frigate 4, Dreadnought 7 to 8. So the first 10 minutes bring a new choice every minute or two.

**Snowball check.** Best build each side can afford, compared by average duel ratio:

| | 5 min | 10 min | 15 min | 20 min |
|---|---|---|---|---|
| Leading / trailing | 1.10 | 1.16 | 1.23 | 1.16 |
| Lopsided | 1.23 | 1.17 | 1.39 | 1.24 |

- 1.5 times the gold gives about 1.2 times the power, because prices climb faster than strength. The gap peaks at 15 minutes
  and then closes as leaders run out of things to buy.
- **3 and 4 teams:** kills per player stay the same; station gold is shared by more teams, so an even match nets 5.1 (3 teams)
  and 4.9 (4 teams) per second instead of 5.4. With 4 teams, one that holds half the time reaches 5,720 at 15 minutes
  against 4,190 for the others: a power gap of at most 1.16 at any time, no worse than with 2 teams, and it has 9 enemies instead of 6.
- **Joining late:** `150 + 4 x seconds played`: 1,350 at 5 minutes, 2,550 at 10, 3,750 at 15. That is about 75% of an average
  player's total, so a newcomer can compete but staying is still better. They arrive at the dock with the shop available,
  so they can spend it before risking it.

### 5. How matches end

**Owner target:** a ship survives 90 s as the median, and most lives last between 30 s and 3 minutes.

**Spread of lives.** A bell curve on the logarithm of life length: median 90 s, spread (sigma) 0.6. It fits because lives can't go
below zero and a few run very long.

| | Share of lives |
|---|---|
| Under 30 s | 3% |
| **30 s to 3 min** | **84%** |
| Over 3 min | 12% |

`mean = 90 x e^(0.6² / 2) = 108 s`, and with the 5 s respawn each ship dies once per **113 s**, or 0.53 times a minute. (The first version
used 90 s including the respawn, which was too short.) A median life: 6 s flight + two fights of 22 s (10 s approach, 12 s
fight) + 15 s for a dock trip + 25 s around the station.

`team kills per minute = ships per team x 60 / 113`

| | Kills per team per min | Even teams | Best team 20% above average |
|---|---|---|---|
| 2 x 6 | 3.2 | 100 kills would take 31 min: clock at about 96, or 100 just before it | 100 kills at 26 min |
| 3 x 4 | 2.1 | clock, about 64 kills | clock, about 77 kills |
| 4 x 3 | 1.6 | clock, about 48 kills | clock, about 57 kills |

- With normal luck one of two even teams still reaches 100 before the clock in a bit over half of matches. A match where both
  the clock and the limit are close at the end is a good finish.
- The median is the owner's target; the spread is our guess. With sigma 0.5 (90% inside, mean 102 s) even teams reach 100 at 30
  minutes; with 0.7 (78% inside, mean 115 s) at 33. A median of 75 s gives 26 minutes, 120 s gives about 73 kills on the clock.
- Both settings stay at the owner's defaults for every team count; the owner is fine with somewhat longer matches. The clock
  ending a 3 or 4 team match is fine too: the most kills wins.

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
10. In live play: 2 x 6 matches end between 22 and 30 minutes, and the station changes hands 5 to 15 times. If not, first
    compare real lives with the owner's 90 s median (and 84% between 30 s and 3 min) and correct what makes them differ, then the prices.
11. The kill gold table is asserted cell by cell, plus: survival pauses in the home dock ring, runs on the station, and the third
    kill of the same victim in 3 minutes pays a base of 25 with streak and survival in full.

## Plan v1 (planned 2026-12-25)

**Goal:** a play-testable Nexin Nebula in the launcher: 2 to 4 teams, always 12 ships, one station on a wrapping map, in
finished styled art. Everything above is the spec; Balance v1 is the only source of numbers. Art and sound:
[docs/art/nexin-nebula.md](../art/nexin-nebula.md) (art-director, written alongside this plan).
Owner go-ahead: "when the balance is done, start building it".

### Where it lives: the existing arcade service

A new entry in `arcade-backend` and `arcade-frontend`, like Skimmer and Of Fire and Fang. The Room already has the server
clock, sockets, lobby launch, loading gate, rematch, releases and metrics, and the same host serves every arcade game. So
no new pod, image, DNS record, CloudFront or Terraform change, and no extra AWS cost.

Reused: `room.py`, `Sightings` (`games/base.py`), `Hud`, `Shop`, `Snapshots`, the summary table, and Skimmer's methods for a
fixed view area and prediction. Not reused: Skimmer's arenas, stop-when-you-let-go physics, special charges and 2D ships.

What the code needs that it doesn't have (checked 2026-12-25):

| Gap | Where | Fix |
|---|---|---|
| Leavers keep their seat, so after 12 different people a match is full forever | `arcade/nexin.py` registers every game with `roster="locked"`; `registry.seats_taken` also holds every lobby seat | step 1: a per-game `roster` in `GameSpec`, "unlocked" here only; for those games a lobby seat is held only until its player has connected and left |
| Bounty's drop-in removes a bot but never a leaver's ship | `games/bounty.py` | step 1: Nebula's own seat rules |
| Nothing wraps: `Snapshots` blending, `Sightings.guess`, `seg_circle_hit` use plain coordinates | `util.ts`, `games/base.py` | step 1: the wrap helper; shared code stays unchanged |
| A shop without a picture sheet falls back to emoji | `shopLogic.ts` `SHIPPED_ATLASES` | step 5: the sheet ships in step 4, and a test forbids the fallback |
| A match only logs its record when it is won, not when everyone leaves | `room.py` `_log_match` | step 1: also log on abandon |

### Decisions for the build (all *default*)

- **Lobby:** one list of 12, no team picking and no bot count: the owner's rule assigns teams. Start needs one person; the
  server fills up to 12 with bots. `roster_locked=False`, so people keep joining after the start.
- **Settings:** teams (choice 2/3/4), kill limit (20 to 300), length in minutes (5 to 60), bot skill (easy/normal/hard,
  default normal). The server rounds to steps of 10 and 5, and replaces bad values with the defaults.
- **Coming and going:** a joiner takes a bot's ship slot and starts in a Scout at the home dock with the catch-up gold. When
  someone leaves, a bot flies their ship on. If they return while that ship is still a bot's, they take it back as it is;
  otherwise they get their saved ship and gold on their old team. If people now fill that team, they join by the normal
  rule and keep ship and gold.
- **Rendering:** three.js, orthographic, straight down, filling the canvas, 800,000 px² of world on every screen shape (aspect
  clamped as in Skimmer). The camera never clamps.
- **Keys:** WASD thrust, mouse aim, left button fire (hold to charge, click again to set off a missile), B shop while docked.
- **What you see:** ships and shots only inside your own view box. The minimap shows you, teammates, docks and the station
  as you last saw it; enemies only while they are on your screen. Station changes are news only for the team that gains
  or loses it and for people who can see it.
- **Messages:** score and clock in the top bar; capture progress, respawn, kills and hints in the bottom panel. Only the shop
  and the final results may cover the view.

### Rules for every step

- **Finished art first (owner, 2026-12-25: "dev graphics are not allowed").** No placeholder shapes, flat boxes, debug circles,
  untextured models, emoji icons or stand-ins, not even for a moment or on a bench page. If an asset isn't ready, its
  feature waits. A model still downloading keeps the game on "Loading..."; it is never replaced by a shape.
- **Art check on every step with something on screen (steps 2 to 7):** the verifier compares screenshots with
  docs/art/nexin-nebula.md: ships, station, docks, shots, blasts, background, HUD icons, shop pictures and minimap. Any
  placeholder is a FAIL.
- Artist steps run art-director brief -> artist -> art-director review. The artist adds a source, licence and credit line for
  every file (CC0 or clearly compatible); sounds are real recordings from the approved sources.
- **Tests run natively, no Docker:** pytest for `arcade-backend` with `sdk/python` on the path; `npx vitest run` and
  `npx tsc -b` for the frontends. The matchmaker's database tests need Postgres, so here only its registry tests run; the
  full suite runs in CI before the deploy. Tests of 0.3 s or more go in `sim_tests.txt`. Browser runs go through `scripts/harness.sh`,
  muted.
- **Branch only:** every step commits to `work/nexin-nebula`. Nothing goes to main and nothing deploys before step 8.
- **Tuning by formula.** Bot matches are run to measure or to find faults, at most one minute of computing per run.
- Budgets, unless the cto sets others: 12 bots with full shots average at most 2 ms per tick and 5 ms at the 95th
  percentile (Mac); a view message at most 4 KB; at most 150 draw calls; 60 fps on a laptop.

### Steps

1. **Rules core and wrap helper** (game-dev; nothing on screen).
   - **Wrap helper first:** `games/nebula_wrap.py` and `src/games/nebulaWrap.ts`: normalize a position, shortest difference,
     distance, segment against circle, in-view test, blend, and nearest copy to the camera. A shared fixture proves both
     give the same answers.
   - **Numbers:** `games/nebula_data.py` holds all of Balance v1; pytest writes and checks the frontend's copy, as Bounty does.
     `games/nebula_math.py` holds the formulas.
   - **Game:** `games/nebula.py` (plus `nebula_station.py`): flight, all 6 classes and 12 weapons, blasts, shelter, station
     stages, docks, gold, buying, streaks, teams, drop-in, match end, summary, and a view per player.
   - **Wiring:** `catalog.py`, `nexin.py`, `room.py` and `registry.py` (the gaps above), `NEXIN_NEBULA:Nexin Nebula` in
     `infra/k8s/apply.sh`, `infra/k8s/tests/test_k8s.sh`.
   - **Kill rewards:** streak plus survival time, with the game-designer's formula and cap. Survival comes from the same
     launch-to-death timer as the life records. If a bot takes over a ship, or a person takes it back, the ship's bounty goes on.
   - **Life records:** the server records each life from launch to death: length, class, person or bot. They go into the
     match's `MATCHLOG` line and a Prometheus histogram (`game`, class, person/bot; bounds include 30, 90 and 180 s). Lives cut
     short by the match end or by a swap between person and bot are counted apart. Never shown to players.
   - **Bounty tests:** at equal streaks a longer life never pays less, and pays more until the cap; at equal survival a longer
     streak never pays less; survival never lowers the streak reward; death resets both, docking resets neither; bots and
     people pay and earn the same; the reward and the life record read the same timer.
   - **Tests:** `test_nebula_wrap.py`, `test_nebula_balance.py` (Balance v1 "Done means" 1 to 9), `test_nebula.py`,
     `test_nebula_station.py`, `test_nebula_join.py`, `nebulaWrap.test.ts`, plus registry, room and catalog tests. Bad input
     never raises.
   - **Done means:**
     - Flight, every weapon, blast, sight and sitting on the station give the same result across each seam and corner as in
       the middle.
     - No shot turns after launch, nothing enters or leaves a dock's ring, and only blasts reach a sheltering ship.
     - The capture rules pass for 2, 3 and 4 teams: arms, orb, 15 s, pause, drain, retake, 12 s regeneration.
     - 30 people can join and leave one match in turn; there are always 12 ships; ties go to fewest people, then kills, then
       random. Bounty Hunters and the maze games behave as before.
     - A kill pays by streak and survival time, the same for bots and people.
     - A match ends at the kill limit and at the clock, with a draw on equal kills.
2. **Art set A: the first playable match** (artist, with art-director brief and review).
   - Background layers (tile size divides the map width times the layer's parallax, so no join shows), home dock, the
     station in every state (bare, 1 to 4 arms, damaged, cracked, orb dead, rebuilding; neutral and 4 team colours), arm
     guns.
   - Scout in 4 team colours with thrust, damage and explosion; light projectiles, arm-gun shots, impacts, hits on the
     station; dock and launch protection; crosshair; every HUD icon and minimap mark step 3 uses; the sounds for all of it.
   - Files: `src/art/nebula*.ts`, `public/models/nebula/`, `public/art-textures/nebula/`, `public/sprites/nexin-nebula/`,
     `public/sfx/`, credits and `sounds.json`. An art page at `/nexin-nebula?art` shows each piece at game size and camera.
   - **Tests:** every named piece and state exists, file and triangle budgets, credits for every file, background tile sizes,
     sound checks.
   - **Done means:** art-director PASS from the game camera, with ships at all headings, still and moving; teams tell apart at
     game size and for colour-blind players; station states read without text.
3. **First playable match: Scouts and the station** (game-dev; needs step 2).
   - `src/games/nebula.ts`, `nebulaScene.ts`, `nebulaLogic.ts`, `nebulaPredict.ts`, `nebulaHud.ts`; `main.ts`, `info.ts`.
     Your own ship is predicted with the server's formulas; others are blended the short way round.
   - Bots in `games/nebula_bots.py`: fly, fight, attack, sit and capture, retreat to repair. They use only their own view box,
     `Sightings` and public scores, and aim with human-like error.
   - The shop, other hulls and the upgraded gun stay switched off, with no tile or hint for them: their art comes in step 4.
   - **Tests:** prediction matches the server trace, also across the seam; camera centred everywhere; view and minimap across
     the seam; every message lands in a HUD element; HUD size constant; WASD only moves; a bot ignores what it can't see
     (`test_bot_perception.py`); no loading fallback shape; no bounty marker over the play view.
   - **Life check:** one seeded 10-minute bot match reports its median life and the share of lives between 30 s and 3 min,
     against the owner's target. It only measures and doesn't fail the step; the numbers go to the game-designer. With Scouts
     alone it is a first reading; step 5 repeats it with every class.
   - **Done means:** in a local browser, one person plays a full match with 11 bots for each team count, from launch to results.
     The station is broken and captured, crossing the seam shows no jump, a second browser drops in and out, and there are
     no console errors.
4. **Art set B: classes, weapons, upgrades, shop** (artist, with art-director brief and review).
   - Five more hulls in 4 colours, each with its own outline; the visible look of engine, shield and repair bot steps 1 to 3
     and of each upgraded weapon; shots, beams, charge-up, blasts and shockwave for the other 11 weapons, each blast drawn at
     its real radius.
   - The shop's picture sheet (real renders of hulls, weapons and parts), remaining HUD icons and sounds, and the
     launcher picture (`matchmaker-frontend/src/v2/listing/nexin-nebula.webp`).
   - **Tests:** as step 2, plus a picture for every shop item, and the launcher picture's size.
   - **Done means:** art-director PASS; all 6 classes tell apart by outline alone at game size; an upgraded ship is clearly
     different from a base one; the art page shows every piece.
5. **Classes, weapons, gold and shop** (game-dev; needs step 4).
   - Switch on all hulls, weapons and parts in the client. The shop popover opens only by key or click, while docked or on
     your quiet station; free hull swaps; totals compared before buying.
   - Bots buy, pick a class for the team's needs, use every weapon, shelter, break and defend the station.
   - **Tests:** buying rules on both sides, shop closed when undocking or when the station is hit, no buy tile in the action
     bar, no emoji fallback for this game, blast drawn = blast radius, bots buy within their gold and only from what they know.
   - **Life check again** with every class: median, share between 30 s and 3 min, and the same split by class.
   - **Done means:** in a local browser every hull, part and weapon can be bought and used; the first part is affordable
     within a minute; each upgrade shows on the ship; the 95th percentile tick and draw-call budgets hold in a 12-ship fight.
6. **Balance check** (level-designer, with game-designer brief and review).
   - Compare the built rules with Balance v1 for 2x6, 3x4 and 4x3 and correct numbers in `nebula_data.py` by formula only.
     Read the life checks of steps 3 and 5 as evidence, then record results in this doc.
   - **Tests:** `test_nebula_balance.py` still passes, or changes together with the Balance text and a reason.
   - **Done means:** Balance v1 "Done means" 1 to 9 pass; the game-designer confirms the median life target in the formulas; no
     income was cut.
7. **Launcher and full rehearsal** (game-dev).
   - `listingData.ts`, `synopsisData.ts`, the arcade README row, controls and "why it's fun" text, Credits and Sounds pages, and
     the "Watch" and rematch paths.
   - Merge origin/main into the branch, run every fast suite and the arcade tests marked `sim` natively, and rehearse a
     release with two browsers.
   - **Tests:** listing, synopsis and sounds tests; `scripts/tests/test_no_share_in_games.sh`; `infra/k8s/tests/test_k8s.sh`.
   - **Done means:** the launcher shows the finished picture and text; a lobby starts with one person; a second account joins
     a running match; a full match ends in results and rematch; the art check passes on every screen.
8. **Ship: one deploy** (deployer; arcade-backend arcade-frontend matchmaker-backend matchmaker-frontend).
   - Credentials first (next section), then move "New game: Nexin Nebula" from `next` to `new`, merge to main and let CircleCI
     deploy. Before merging, compare the matchmaker's change with games in progress: old sessions must keep their seats.
   - **Done means:** see "Done means (live)".

### Credentials (step 8, before the merge)

`apply.sh` generates `NEXIN_NEBULA_APP_ID` and `NEXIN_NEBULA_SECRET` into the gitignored `infra/secrets/arcade.env`, puts them in
the cluster and registers the game with the matchmaker (`ensure_game_app`). CI refuses to generate secrets: merging first
would fail the apply **for every service**. Of Fire and Fang and Een used this same route; Een's record says its credentials
were already in the cluster when it shipped. No owner step is needed:

1. Update the branch from origin/main and check that no deploy is running, so older image versions aren't applied.
2. From the Mac, run the branch's `apply.sh` with `SECRETS_DIR` and `TF_DIR` pointing at the main checkout's
   `infra/secrets` and `infra/terraform/proxy` (both hold gitignored files): first with `DRY_RUN=1`, then for real. Never print or commit a value.
3. Check that `arcade-backend-secret` and `circleci/nexin-deploy` both have the two new names (names only).
4. Merge. If the run is refused, stop before the merge and report it; don't work around it.

### Done means (live)

One short pass on the live site, two accounts, muted:

- Nexin Nebula is listed with its picture; a match with 2, 3 and 4 teams starts with 12 ships.
- A second person drops into a running match on the team with the fewest people, leaves, and a bot takes over.
- WASD keeps momentum; the ship stays centred across the seam; the minimap doesn't jump; nothing covers the play view.
- The station can be broken, captured, sheltered on and shopped at; the shop opens only on request.
- Kill limit and length follow the settings; results and rematch work.
- The art check passes on every screen, and there are no console errors.
- The life histogram and `MATCHLOG` line hold the match's lives. After about 10 real matches, compare the median with 90 s
  and the share between 30 s and 3 min, people and bots apart; Balance v1 "Done means" 10 is read at the same time.
- Other arcade games still start, and arcade tick time and memory stay within their usual range in Grafana.

### Open points for plan review

- ~~**game-designer:** survival part and cap of the kill reward~~ done 2026-12-25 (Balance v1, section 4).
- ~~**game-designer:** median against mean life~~ done 2026-12-25 (Balance v1, section 5).
- ~~**game-designer:** station shape, shot sizes, Shockwave size, ship sizes (from the art guide)~~ done 2026-12-25 (Balance v1, sections 1 to 3).
- **cto:** the budgets above, the seat change in the matchmaker, and 12 full bot brains next to other rooms on one thread.
- **art-director:** match the asset lists of steps 2 and 4 to docs/art/nexin-nebula.md; the split between them must hold.
