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
- *default* **You can pay a hull or its better gun in parts** (added 2026-12-25): docked, you put the gold you carry towards it, and the shop shows what is left. That gold is spent, so
  dying doesn't halve it. It stays with that item, can't be taken back, and is kept when you leave and come back. Engine, shield and repair bot steps are paid whole.
- A kill pays gold that grows with the victim's kill streak: the longer their streak, the bigger the reward.
- It also grows with how long the victim has survived since launching (owner, 2026-12-25). Survival time adds to the streak
  reward and never lowers it.

Filled in by us, until the owner says otherwise:
- *default* **Dying never takes anything you bought.** Every hull you own, its upgraded gun and your engine, shield and repair bot steps stay
  yours. You are back in your home dock in the hull you died in, whole again, and may swap to another one you own before launching. Leaving
  and coming back keeps them too, as in Rules: joining.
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
- **OWNER, a hard rule (2026-12-25): bots don't take control of human ships, ever**, and never decide anything for a person.
  Idle, for any length of time: the ship stays yours and nobody flies it. In flight it coasts and can be shot; in the dock it
  waits. Nothing is aimed, fired, bought, paid in, swapped or launched for you.
- *default* A docked bot buys the first thing on its list that it can pay, all it can pay at once; three lists, so a team isn't all the
  same. With only the Scout on (release 2) it doesn't save up, because dying takes half; with the other hulls on it saves for one
  hull (Balance v1, section 4, "Bots and hulls"). It only ever spends its own gold,
  never a person's.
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
- *default* Bots fill every empty seat, so there are always 12 ships. A person joining takes a bot's seat, not its
  ship: both start with a Scout of their own. When they leave, a new bot sits down there, with its own ship, gold and score.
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
- The mouse aims, WASD thrusts. Two ways to steer, each player's own choice under **Options** (the owner, 2026-12-25: > "the
  controls don't seem quite right. i think forward should engage forward thrust, back should engage backward thrust. but lets
  make an options screen that changes it so people can use either what exists now or this other version"):
  - **Follow the ship** (everybody starts with this): W thrusts the way the ship faces, S straight backwards, A and D to its left
    and right. The ship faces the mouse, so while a key is held the thrust turns with the aim.
  - **Follow the screen** (the only one until then): W, A, S and D thrust up, left, down and right on the screen, so you can
    fly one way and shoot another.
- *default* Every ship has a top speed. Engines raise it and the thrust; heavier hulls take longer to turn around.
- *default* "Sitting on" a station means being anywhere over it, not standing still. Slowing down to stay on it is part
  of the skill.

## Rules: winning

From the owner's Q2 answer:
- A match ends when a team reaches the kill limit or when time runs out, whichever comes first.
- Both are settings chosen when the match is created: 100 team kills and 30 minutes by default, for every team count.

Filled in by us, until the owner says otherwise:
- *default* When time runs out the team with the most kills wins; equal kills at the top is a draw between those teams.
- *default* Allowed range: any whole kill limit from 20 to 300, any whole number of minutes from 5 to 60.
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
- **The docks open together, once, at the start** (decided 2026-12-25). No ship launches until everyone present has pressed
  W, A, S or D, or 15 s after the first of them did, or after 60 s, whichever is first. Alone, your own first press opens them
  at once, and with nobody but bots they open at once. The shop is open meanwhile. Whoever joins during the wait is waited
  for too, but the limits stand; whoever leaves isn't (a reload gets 10 s). When the docks
  open, whoever is idle stays in theirs until they press. Nothing of the match has begun
  yet: no clock, gold, bounty growth or bots. The HUD's message box counts down and says when your press registered.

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
- First purchase within a minute, first new hull at about 1 minute, a full build at about 17 (Scout) to 26 minutes
  (Dreadnought) in an even match.
- Holding the station the whole match is worth about 1.4 times the power of the other team at worst, not a runaway.
- A kill pays 100, more for the victim's streak and more for how long they survived: 200 on average, 700 at most.
- At the owner's 100 kills and 30 minutes, most matches end on the clock; with 2 teams, one that is well ahead reaches 100 just before it.

### 1. Ship classes

| Class | Hull | Armor | Effective health | Thrust (px/s²) | Top speed (px/s) | Reverse course | Radius | Price |
|---|---|---|---|---|---|---|---|---|
| Scout | 165 | 0% | 165 | 420 | 340 | 1.6 s | 15 | start |
| Interceptor | 230 | 5% | 242 | 370 | 325 | 1.8 s | 17 | 400 |
| Fighter | 304 | 10% | 338 | 310 | 295 | 1.9 s | 19 | 800 |
| Gunship | 392 | 15% | 461 | 240 | 260 | 2.2 s | 23 | 1,200 |
| Missile frigate | 443 | 15% | 521 | 190 | 235 | 2.5 s | 26 | 1,500 |
| Dreadnought | 708 | 25% | 944 | 140 | 205 | 2.9 s | 32 | 2,200 |

- **Changed 2026-12-25 (after release 2): every hull +10%** (from 150, 180, 240, 310, 350, 560), for the 90 s median life; see section 5. All
  hulls together, so who beats whom stays the same.
- **Changed again for release 3:** every hull but the Scout +15% (from 198, 264, 341, 385, 616), section 5, "With all hulls". Sizes stay as they are.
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
  7,800, Dreadnought 8,800.

### 2. Weapons

| Weapon | Price | Damage | Shots/s | Damage/s | Shot speed | Range | Shot radius | Blast radius | Extra |
|---|---|---|---|---|---|---|---|---|---|
| Light projectiles | - | 5 | 8 | 40 | 800 | 420 | 3 | - | |
| Needle gun | 500 | 6 | 8 | 48 | 900 | 460 | 3 | - | ignores armor; +20% per hit in a row on one ship, up to 3.4x (the 13th hit) |
| Laser beam | - | 34/s | held | 34 | instant | 260 | 4 | - | |
| Focusing beam | 600 | 38/s | held | 38 | instant | 300 | 4 | - | +25% per second on one ship, up to 2x; cools off target |
| Cannon | - | 31 | 1.6 | 50 | 800 | 520 | 5 | - | |
| Railgun | 800 | 100 | 0.67 | 67 | 2,400 | 700 | 5 | - | 1 s charge; ignores armor; goes through every ship in line |
| Plasma cannon | - | 40 | 1.25 | 50 | 520 | 420 | 8 | 50 | |
| Charged plasma | 1,000 | 145 | 0.5 | 73 | 440 | 460 | 8, 16 at full charge | 95 | values at full charge |
| Ballistic missiles | - | 128 | 0.6 | 77 | 400, up to 1,000 | 600 | 9 | 75 | speeds up 700 px/s² |
| Remote warhead | 1,200 | 135 | 0.6 | 81 | 400, up to 1,000 | 650 | 9 | 115 | click again to set it off |
| Siege gun | - | 150 | 0.4 | 60 | 360 | 520 | 12 | 110 | +25% against the station |
| Shockwave shell | 1,500 | 195 | 0.4 | 78 | 400 | 560 | 12 | 125 | +25% against the station; shoves ships |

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
| Scout | 6.5 | 8.5 | 10.8 | 13.2 | 14.1 | 24.3 |
| Interceptor | 5.1 | 7.3 | 10.1 | 13.6 | 15.4 | 27.8 |
| Fighter | 6.3 | 8.0 | 9.9 | 11.6 | 12.2 | 20.4 |
| Gunship | 5.1 | 6.7 | 8.4 | 10.2 | 11.0 | 19.2 |
| Frigate | 6.6 | 8.0 | 8.9 | 9.2 | 8.9 | 13.9 |
| Dreadnought | 7.3 | 9.3 | 11.0 | 12.3 | 12.0 | 18.1 |

Upgraded weapons, full engine and shield on both sides:

| | Scout | Interceptor | Fighter | Gunship | Frigate | Dreadnought |
|---|---|---|---|---|---|---|
| Scout | 9.0 | 10.0 | 10.4 | 9.1 | 7.9 | 9.1 |
| Interceptor | 5.0 | 6.5 | 8.5 | 10.9 | 12.1 | 20.9 |
| Fighter | 7.2 | 9.2 | 11.3 | 13.1 | 13.8 | 20.0 |
| Gunship | 8.5 | 10.8 | 12.8 | 14.3 | 14.0 | 22.2 |
| Frigate | 7.6 | 9.9 | 12.1 | 13.9 | 13.8 | 21.7 |
| Dreadnought | 12.0 | 15.4 | 17.8 | 18.7 | 17.8 | 26.0 |

**Each class's job and counter**

| Class | Job | Beaten by |
|---|---|---|
| Scout | first to the station; hunts Dreadnoughts late (needles ignore armor and rarely miss a big hull) | Interceptor |
| Interceptor | hunts light ships; finishes damaged ones | anything that keeps it past 300 px; heavy ships |
| Fighter | long range; lines up ships crossing the station | Dreadnought in a straight trade; an Interceptor that gets close |
| Gunship | all-rounder; blast reaches sheltering ships | Dreadnought |
| Missile frigate | hits the station from outside its guns; catches dodgers with Remote warhead | light ships that get close early on |
| Dreadnought | breaks the station, clears its deck | a full needle Scout (9.1 s against 12.0 s); being outrun |

**Same gold, who wins?** Average duel ratio against the best build of every class at that budget. Above 1 wins more (repair bots left out):

| Gold | Scout | Interceptor | Fighter | Gunship | Frigate | Dreadnought |
|---|---|---|---|---|---|---|
| 1,000 | 1.03 | 1.14 | 0.85 | - | - | - |
| 2,000 | 1.12 | 1.25 | 1.00 | 0.94 | 0.76 | - |
| 3,500 | 1.01 | 1.11 | 1.02 | 1.00 | 1.02 | 0.86 |
| 5,500 | 0.88 | 1.05 | 1.00 | 0.97 | 1.02 | 1.09 |
| 9,400 | 0.86 | 1.05 | 1.00 | 0.99 | 1.03 | 1.09 |

**Changed at plan review** (duel ratios before -> after, from all changes together):

| Problem | Change | Result |
|---|---|---|
| Fighter weakest | cannon 32 -> 35 damage, railgun 110 -> 120 | full build 0.90 -> 1.02 |
| Bare Frigate a poor buy | price 1,900 -> 1,500, missiles 130 -> 145 damage | 0.56 -> 0.74 at 2,000 gold, 0.90 -> 0.97 at 3,500 |
| Interceptor strong at 2,000 | none of its own: bigger ships and stronger rivals | 1.37 -> 1.18 |
| Scout strong at 2,000, so no reason to buy a hull | needle bonus 25% -> 20% per hit (3x -> 2.6x at most) | 1.34 -> 1.21; full build 0.90 -> 0.92 |
| Dreadnought strongest at full build | Shockwave blast 150 -> 125 | 1.20 -> 1.11 |
| Ships die a little fast with the garage on (section 5) | every hull +10% | duel table above moves by at most 0.02 |
| Needle gun too deadly in the garage check (section 5) | 7 damage, up to 2.6x -> 6 damage, up to 3.4x | Scout 1.21 -> 1.12 at 2,000; full build 0.92 -> 0.86 |
| Heavy ships end lives and matches too fast (section 5, "With all hulls") | every hull but the Scout +15%, every gun but the Scout's -10 to -17% | all full builds within 0.86 to 1.09 |
| Dreadnought out of reach: saved gold is halved at each death (section 4) | Dreadnought 2,600 -> 2,200 | about 8 minutes of saving instead of 11; full build unchanged at 1.10 |
| Heavy hulls came late | Gunship 1,400 -> 1,200, Dreadnought 2,800 -> 2,600 | each is reached sooner |

- **Light ships last:** a full Scout beats the Dreadnought and matches the Gunship and Frigate, for 64% of the Dreadnought's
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
| After a capture | orb at half health and one arm at once, then another arm every 5 s, clockwise from the direction of the owner's dock with 2 and 4 teams, in a fixed order per dock with 3 (see the docks). (Until 2026-12-25 the lower right arm always came first, which gave the right-hand of two docks 3 of every 4 bot matches) |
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
| 2 x 6, late, full Gunships | 66 s | 22 s | 11 s | 11 s |
| 2 x 6, late, full Dreadnoughts | 49 s | 16 s | 8 s | 8 s |

**With defenders sheltering on it.** Defenders lose nobody while it stands; attackers do, so their fire fades:
- `damage of one assault = S x (1 + p) x A² x E / (2 x (N x d + 6))`
- `A` attackers with effective health `E` and station damage `S`; `N` defenders each dealing `d` per second; 6 is the arm
  guns; `(1 + p)` is the double damage from shots that would have hit someone (`p` = hit chance).
- Damage stays between assaults if the next one arrives within 12 s. Respawn plus flight is 9 to 12 s.

2 x 6. A time means it breaks in one go, with ships lost; otherwise the number of full assaults needed:

| Attackers and defenders alike | 1 on 1 | 3 on 1 | 3 on 3 | 6 on 1 | 6 on 3 | 6 on 6 |
|---|---|---|---|---|---|---|
| Base Scouts, start | 14 | 1.6 | 4.1 | 7 s, lose 2 | 1.0 | 2.0 |
| Gunships with step 1 parts, 5 min | 6 | 14 s, lose 2 | 1.9 | 5 s, lose 1 | 6 s, lose 2 | 0.9 |
| Railgun Fighters with step 1 parts, 10 min | 9 | 1.0 | 2.7 | 5 s, lose 1 | 7 s, lose 4 | 1.3 |
| Full Scouts, late | 18 | 2.0 | 5.3 | 13 s, lose 2 | 1.3 | 2.5 |
| Full Interceptors, late | 22 | 2.4 | 6.9 | 12 s, lose 3 | 1.7 | 3.4 |
| Full Gunships, late | 7 | 20 s, lose 2 | 2.1 | 7 s, lose 1 | 8 s, lose 3 | 1.0 |
| Full Dreadnoughts, late | 3 | 10 s, lose 1 | 1.0 | 5 s, lose 0 | 5 s, lose 1 | 5 s, lose 2 |

(The times and losses in this table are from the first hulls and guns; with today's they are up to a fifth longer for heavy ships.)

Smaller teams, one team attacking alone:

| | 1 defender | 2 defenders | Full team sheltering | All rivals against a full team |
|---|---|---|---|---|
| 4 base Scouts (3 x 4) | 8 s, lose 2 | 1.1 | 2.0 | 4 s, lose 3 |
| 3 base Scouts (4 x 3) | 9 s, lose 2 | 1.4 | 2.0 | 2 s, lose 1 |
| 4 full Gunships (3 x 4) | 7 s, lose 1 | 8 s, lose 2 | 1.3 | 3 s, lose 1 |
| 3 full Gunships (4 x 3) | 7 s, lose 1 | 9 s, lose 2 | 1.3 | 3 s, lose 1 |

- **Can a team of 4 or 3 do it alone? Yes:** 10 s if nobody is home, about two assaults against a whole sheltering team.
- **With 3 or 4 teams the holder faces 8 or 9 enemies** and can't hold for long if they all come. They also shoot each
  other, so the real figure sits between the last two columns.
- **Can a team without heavy ships move a sheltered defender? Yes,** by breaking the station under them. Full Scouts need
  about 1.7 assaults against six sheltering Dreadnoughts. All-Interceptor teams are worst at it (3.4).
- **Without the double damage rule** six Scouts would need 3.2 assaults instead of 2.0, and hiding would beat fighting.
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
| Behind on kills | with all hulls on: +1 per second for every 2 full kills your team is behind the leading team, at most +5. Release 2: every 4 kills, at most +3 |
| Paying in | gold put towards a hull or its better gun while docked is spent: death doesn't touch it |
| Dying | lose half of unspent gold |

- The growing capture reward is the comeback rule. It works like the kill streak: the longer a team holds, the more
  it is worth taking. Nobody's income is cut.
- **Behind on kills** (added 2026-12-25): `extra per second = min(5, floor((most kills of any team - your team's kills) / 2))` with all hulls on (release 2: `/ 4`, at most 3), to every player of the
  team, bots too, whoever holds the station. It stops as soon as the team catches up. Nobody else's income changes, and losing on purpose doesn't
  pay (below). The gold log and HUD need no new element.
  Why: with even sides, 15 of 100 bot matches had one team at 70% or more of the kills after 10 minutes, against 2 of 100 without gold. In a 70 / 30 match
  this starts after 1.6 minutes and is full after 4.8; the trailing team's total at 10 minutes goes from 2,560 to 3,350 (power gap 1.34 to 1.20) against 4,490 for the leaders.
  By formula 1 per 10 kills leaves about 13 in 100, 1 per 5 about 9.5, 1 per 4 about 8.
  **Release 3, decided 2026-12-25: 1 per 2 kills, at most 5.** On the same 200 fresh matches it cut one-sided matches at 10 minutes from 34 to 13. It changes minutes 6 to 10 most: after a one-sided start the side ahead then gets
  54% of the kills instead of 63%.
- **Falling behind on purpose doesn't pay.** The full +5 needs 10 kills behind. With the largest power gap in the snowball check (1.34) a team gets `1.34 / 2.34` = 57% of about 5.5 kills a minute, so winning 10 kills back takes over 12 minutes,
  and that gap first has to be earned while the extra shrinks with every kill won back. In the 25 long matches the side behind at 10 minutes won 8. For one pilot, every deliberate death costs half of the unspent gold and 10 to 15 s of flying,
  and gives an enemy 100 gold or more; two of them add 1 gold a second.
- **Leading isn't punished:** nothing is taken from the leaders and their bounty rules stay the same. The side ahead at 10 minutes went on to lose 8 of 25 (3 of 25 with the old rule), and the median final score is 85 to 71 (82 to 72). It keeps the game open, it doesn't turn it round.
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
  waiting for one to ripen pays worse than any fight. It pauses in the home dock.
- **Two friends trading kills:** lives of 10 to 15 s earn no survival part. The base 100 every 15 s or so would still be 6.7 gold per
  second, more than an average player's whole income, so from the third kill of the same victim in 3 minutes the base is 25:
  1.7 per second. An honest kill in a 2 x 6 match meets that rule about 3% of the time.
- **Hiding all match:** the hider earns nothing from their own bounty; it only makes them worth 400 to whoever finds them. They
  get steady income and no kills, and their team fights one ship short. No extra rule needed.

`net per second = 4 + 3 x hold share + kills x (100 + 25 x victim's streak + survival part) + assists x 50 + captures - deaths x
half of unspent gold`. Uses one death per 129 s (section 5), unspent gold worth 70 s of income at death, one assist per kill, and an average victim's streak equal to deaths / kills. The average survival part is 87 gold in an even match;
it is 69 for the leaders and 110 for the trailing team, whose victims live longer: a built-in comeback. It counts dock time as
survived, which overstates income by less than 0.1 per second.

| 2 x 6, per player | Hold share | Kills / deaths per min | Average kill | Net gold/s (was) | 1 min | 5 min | 10 min | 15 min | 20 min | 30 min |
|---|---|---|---|---|---|---|---|---|---|---|
| Even match | 40% | .47 / .47 | 212 | 5.6 (5.4) | 490 | 1,830 | 3,510 | 5,180 | 6,860 | 10,220 |
| Leading | 60% | .56 / .37 | 186 | 6.6 (6.5) | 540 | 2,120 | 4,090 | 6,060 | 8,040 | 11,980 |
| Trailing | 20% | .37 / .56 | 248 | 4.7 (4.5) | 430 | 1,550 | 2,940 | 4,340 | 5,730 | 8,520 |
| Lopsided, leading | 80% | .60 / .33 | 176 | 7.2 (7.2) | 580 | 2,320 | 4,490 | 6,660 | 8,830 | 13,160 |
| Lopsided, trailing | 5% | .33 / .60 | 272 | 4.0 (3.8) | 390 | 1,350 | 2,560 | 3,760 | 4,960 | 7,370 |

(Totals include the 150 start. In an even match the station is broken or contested the other 20% of the time.)
Lives are longer than first assumed, so there are fewer kills, but each pays more: nobody's income went down.

**When each hull comes within reach** (corrected 2026-12-25). The first version divided the price by net income. That net already counts half of the gold unspent
at death, but only about 70 s worth of it; someone who saves carries much more and loses much more. Now worked out as a chain of lives: gold grows by
the gross 7.7 per second of an even match, every death halves it, lives have the lengths in section 5 (one death per 129 s). No matches are run.

| Saving for nothing else, even match | A quarter have it by | Half | Three quarters |
|---|---|---|---|
| Gunship, 1,200 | 2.3 min | 3.1 | 4.1 |
| Frigate, 1,500 | 3.0 | 4.3 | 6.0 |
| Dreadnought at the old 2,600 | 7 to 8 | 10 to 12 | 15 to 19 |
| **Dreadnought at 2,200** | 5.5 to 6 | **7.6 to 8.4** | 11 to 13 |

- Interceptor under 1 minute, Fighter under 2. Buying 400 gold of parts first adds about half a minute to each.
- **With paying in** (section "Rules: gold and dying") only what you carry since the last dock is at risk, so the net income holds again: `(2,200 - 150) / 5.6` = 6 minutes for the Dreadnought, 7 with 400 gold of parts first.
  The table is for someone who never pays in.
- **Dreadnought 2,600 -> 2,200.** At 2,600 a quarter of players would wait over 15 minutes, half the match. A price cut lowers nobody's income and keeps the rule that
  dying costs half. A decent player on a leading team has it in about 6 minutes, one on a trailing team in about 8 with the behind-on-kills gold.
- Someone who drops in at 8:33 or later has 2,200 in catch-up gold and can fly one at once. Bare it is a poor ship for the money (0.77 at 2,200 gold), so an early one is
  a choice for breaking the station and not a must.

**Bots and hulls** (release 3). Bots save like people do, so every hull is seen in play:
1. **Goal.** At the start of a life without a goal, a bot picks a hull its team needs, from its teammates' hulls, the enemies it has seen and the station as last seen. At most
   one Dreadnought per team (flown or saved for). A team of six flies one of each hull, the Scout too; in smaller teams at most two of any hull (three Scouts), and one ship per team always stays a Scout or an Interceptor.
2. **First 400 gold:** engine step 1, then shield step 1. Both move to the new hull. **A bot saving for a Gunship, Frigate or Dreadnought then buys the needle gun (500)** before it pays anything in: a bare Scout
   takes 13.2 s to kill a Gunship that kills it in 5.1. For an Interceptor or Fighter it goes straight on. A bot whose goal is the Scout buys as in release 2.
3. **Then it pays in** everything it carries towards that hull, every time it is docked, and buys nothing else. As soon as it carries what is left to pay it flies home (or to its own quiet
   station), unless an enemy is on its screen or it is sitting out a capture.
4. **It keeps its goal** however often it dies: what it paid in is safe. Only when `gold + paid in + 7.7 x (seconds left - 300)` is below the price does it settle for the dearest allowed hull it can pay,
   else for Gunship, Fighter or Interceptor, whichever is first below its old goal and allowed.
5. **In the last 3 minutes** nobody saves: it buys whatever it can pay from its list.
6. **After the hull:** repair bot 1, the hull's upgraded gun, then steps 2 and 3 in the order of its taste list. It pays the gun in the same way. An Interceptor buys shield step 2 before its gun. Parts it buys as soon as it can pay.
7. It swaps to another hull it owns when the need changes, only when docked, at most once per life. No second goal within 5 minutes of buying a hull.
8. **Light ships (Scout, Interceptor)** once they have seen a Gunship, Frigate or Dreadnought: they break off at 85% hull instead of 66% (the Interceptor always), go home to repair instead of to their own station's deck,
   and with a teammate near the station they circle an enemy from outside instead of sitting on the deck, unless they are capturing. A sheltered ship still takes the blast, and theirs is the thinnest hull.
   With a beam they circle at 90% of its range, not 62%: a beam needs no lead. The Interceptor still hunts ships while 2 or more arms of an enemy station stand (beam 260, arm guns 320).
9. **3 and 4 teams:** outnumbered means by the largest single enemy team near the station, not by all enemies together. Otherwise a team of 3 waits out half the match.

**Built 2026-12-25** (switch `hulls`, on from release 3). What the rules leave open is set in `nebula_data.py` under `BOT_`: which hull "the team needs" comes from the duel model against the enemy
hulls the bot has seen, half as much weight for breaking an enemy station or holding its own, and less for a hull a teammate already has.

**Checked on fresh seeds, 2026-12-25** (rules 1, 2, 8 and 9 as built; 200 matches of 10 minutes and 25 of 30 with 2 teams, 60 each with 3 and 4; seeds 710001 and up, used by nobody before).
**Both early targets are missed.** The right column is the same matches with the reserve: +1 gold a second per 2 kills behind, at most +5. The reserve has been built since, behind `hulls`, and is the rule (section 4).

| | As built | With the reserve | Target |
|---|---|---|---|
| 2 teams, one side at 70% or more after 10 minutes | **34 of 200** (17%) | 13 of 200 (6.5%) | 10% |
| The same in the first 10 minutes of the 25 long matches | 7 | 2 | |
| One side at 70% or more in minutes 1 to 6, all 225 | **25%** (56) | **24%** (54) | 20% |
| One-sided at the end of 30 minutes | 0 of 25 | 0 of 25 | |
| Median life, 10 / 30 minutes; 30 s to 3 min | 86 / 78 s; 55 / 55% | 86 / 79 s; 55 / 55% | near 90 s |
| 3 teams: median life; 30 s to 3 min; one-sided | 80 s; 58%; 0 of 60 | 81 s; 59%; 0 of 60 | |
| 4 teams: median life; 30 s to 3 min; one-sided | 103 s; 49%; 0 of 60 | 107 s; 48%; 0 of 60 | |
| 3 teams, wins: upper left, lower right, upper right (draws) | 22, 19, 15 (4) | 22, 14, 23 (1) | |

- The designer's own working version of the bots had 30 of 200 on the same seeds: the 9 of 100 measured earlier was partly luck.
- Hulls flown with 2 teams: at 5 minutes 36% Scouts, 17% Interceptors, 17% Fighters, 15% Gunships, 13% Frigates, 2% Dreadnoughts; from minute 10 on a sixth of each.
- What kills Dreadnoughts in the 30-minute matches (132): Scouts 38, Fighters 25, Gunships 23, Dreadnoughts 21, Frigates 14, Interceptors 11.
- In those matches Scouts are 40% of the deaths (median life 49 s), Interceptors 23% (67 s).

**Measured 2026-12-25 with everything above built** (paying in, softer guns, hulls +15%, 1 gold per 3 kills behind, Interceptor rule). First 10 minutes of a
30-minute match unless said otherwise. **The target of at most 10 one-sided matches in 100 is missed at 10 minutes; whole matches are even.** Nothing was tuned after it.

| | Matches | One team at 70% or more | Median life | 30 s to 3 min | Under 30 s |
|---|---|---|---|---|---|
| 2 teams | 100 | **21** | 92 s | 47% | 21% |
| 2 teams, whole 30 minutes | 25 | 0 (largest share 60%) | 74 s | 52% | 23% |
| 3 teams | 90 | 0 (largest 62%) | 108 s | 48% | 18% |
| 4 teams | 60 | 0 (largest 53%) | 146 s | 40% | 17% |

- 3 teams, matches won by dock: left 29, lower right 37, upper right 24 of 90; kill shares 32, 35 and 33%.
- Scouts are gone from minute 10 on in full matches: every team then flies 2 Gunships and one of each other hull. At 5 minutes 10% of ships are Scouts with 2 teams, 24% with 3, 33% with 4.
- Interceptors are a sixth of the ships and 42% of the deaths in full matches (median life 40 s); Dreadnoughts 2% (over 11 minutes).
- With 2 teams the left dock won 60 of 100 and 15 of 25, with 52 and 50.5% of the kills.

**Before that: measured with the first hulls and guns, without paying in, first 10 minutes of a 30-minute match. "Done means" 13 fails with the hulls on:**

| | Matches | One team at 70% or more | Median life | Lives under 30 s |
|---|---|---|---|---|
| 2 teams, Scouts and garage (live) | 50 | 0 | 88 s | 17% |
| **2 teams, all hulls** | 50 | **38** | **35 s** | 46% |
| 2 teams, all hulls, nobody buys a Dreadnought (test) | 50 | 32 | 38 s | 43% |
| 2 teams, all hulls, blasts hurt only the ship they hit (test) | 50 | 30 | 58 s | 33% |
| 3 teams, all hulls | 270 | 35 | 64 s | 28% |

- **The side that gets its heavy hulls first keeps winning:** the others die in bare Scouts and Interceptors (22 to 23 s median over 30 minutes, 2 teams), lose half of the savings each time and never catch up.
  Median lives of the big ones: Fighter 59 s, Gunship 48 s, Frigate 117 s, Dreadnought 356 s. Neither the Dreadnought nor the blasts alone explain it.
- First Dreadnought after 4.8 minutes with 2 teams (median of 50; earliest 3.9), 5.5 with 3, 6.2 with 4. Never two in a team. All six hulls flown in 50 of 50, 49 of 50 and 7 of 25 matches (2, 3, 4 teams).
- 2 teams are fair by side (27 and 23). With 3 teams the upper right dock wins 50 of 270, the lower right 115 and the upper left 105.
- No number was changed for this; it is step 12's work.

**Snowball check.** Best build each side can afford, compared by average duel ratio:

| | 5 min | 10 min | 15 min | 20 min |
|---|---|---|---|---|
| Leading / trailing | 1.10 | 1.13 | 1.22 | 1.04 |
| Lopsided | 1.23 | 1.34 | 1.36 | 1.18 |

- 1.5 times the gold gives about 1.2 times the power, because prices climb faster than strength. The gap peaks at 15 minutes
  and then closes as leaders run out of things to buy.
- **3 and 4 teams:** one death per 114 and 117 s (section 5, with the garage); station gold is shared by more teams, so an even match nets 5.1 (3 teams)
  and 4.9 (4 teams) per second instead of 5.6. With 4 teams, one that holds half the time reaches 5,750 at 15 minutes
  against 4,210 for the others: a power gap of at most 1.16 at any time, no worse than with 2 teams, and it has 9 enemies instead of 6.
- **Joining late:** `150 + 4 x seconds played`: 1,350 at 5 minutes, 2,550 at 10, 3,750 at 15. That is about 75% of an average
  player's total, so a newcomer can compete but staying is still better. They arrive at the dock with the shop available,
  so they can spend it before risking it.

### 5. How matches end

**Owner target:** a ship survives 90 s as the median, and most lives last between 30 s and 3 minutes.

**Corrected 2026-12-25 after the first playable match.** 10-minute bot matches with Scouts only gave a median of 44, 45 and 68 s (2, 3 and
4 teams), with 47 to 57% of lives inside 30 s to 3 min (ended lives only).

Why the first version said 90 s: it added up the parts of a life and took a fight to be one against one, 12 s long. One observed
match per team count shows what really happens:

| | Assumed | Seen (2 / 3 / 4 teams) |
|---|---|---|
| Enemies hitting a ship in its last second | 1 | 4.1 / 3.2 / 3.2 |
| Last burst of hits before death | 12 s | 2 to 3 s |
| Deaths while already breaking off to repair | - | 93 / 73 / 90% |
| Lives over within 13 s of launching | almost none | 24 / 39 / 12%, all match long |
| Damage from arm guns | - | 1% at most: they are not the cause |

The deck is 320 px across, so everybody is in range of everybody. Four Scouts do `4 x 25 = 100` damage per second. A bot that broke off at
66% of 150 hull had one second left and needed 1 to 1.5 s to get out of range. And ships that had just respawned flew
one by one into the enemies waiting at the station.

**Formula.** A life is a row of fights, and each fight ends in death with chance `q = e^(-x)`, where `x = hull left when breaking off /
damage taken while getting away`. The number of fights in a life is about `1 / q`. The seen `q` of .41 (2 teams) and .43 (3 teams) gives `x` = 0.90 and
0.83. More hull, fewer guns on one target or an earlier break-off all raise `x`, and a small rise makes lives much longer.

**Changes: two bot rules, nothing else.** Hulls, the break-off point (66% hull, 40% with nobody near), aim, arm guns, station health and all
weapons stay as they were.
1. **Bots spread their fire:** when choosing a target, each teammate beyond the first already shooting that ship, and visible on the bot's own
   screen, makes it look 150 px farther away.
2. **Bots don't come back one by one:** after the first 12 s of the match, a bot more than 220 px from the station's center that remembers more enemies
   within 620 px of it (seen in the last 3 s) than it has friends there, itself included, goes to its team's rally point,
   900 px out. This holds for an open station and for its own; attacking an enemy station already gathers first.

**Tried and taken back: hulls +33%** (Scout 200). They were recommended together with the two rules, but the check that was reported for all
three had run with the old hulls by mistake. Built and measured, the larger hulls were too much.

**How lives are counted.** A 10-minute match ends with about 12 ships still flying, some for the whole match. A median over ended lives
only leaves those out and comes out too short. Below, running lives count as "at least this long" (Kaplan-Meier). Scouts and bots only,
seeds 1 to 3, 10 minutes each:

| | Teams | Median life | Under 30 s | 30 s to 3 min | Over 3 min | One death per ship | Kills in 10 min, all teams |
|---|---|---|---|---|---|---|---|
| **Two bot rules, Scout hull 150** | 2 | **95 s** | 18% | 59% | 24% | 134 s | 51, 50, 60 |
| | 3 | **91 s** | 15% | 59% | 26% | 151 s | 48, 45, 50 |
| | 4 | **113 s** | 13% | 55% | 31% | 164 s | 40, 46, 46 |
| Same with Scout hull 200 | 2 | 165 s | 10% | 43% | 47% | 254 s | 31, 34, 20 |
| | 3 | 151 s | 13% | 45% | 42% | 204 s | 33, 30, 43 |
| | 4 | 205 s | 4% | 44% | 52% | 288 s | 26, 20, 29 |

- **Why the larger hulls did so much:** by the formula above the number of fights in a life grows with `e^x`, not in step with hull. A third more
  hull nearly doubled the time between deaths with 2 teams. It also made matches dull: each player got a kill about every 4 minutes, and there were
  gaps of 70 to 100 s without a single kill.
- **Long lives are healthy, not hiding:** ships that live over 3 minutes spend the same share of time in a fight as the others (about a third with 2
  teams) and go home to repair about as often. They win their escapes.
- **4 teams** run longer because a team of 3 faces 9 enemies and gathers more (over 40% of the time, against under 20% with 2 teams). 113 s is close
  enough to the target; nothing changes for it now.

**With the garage on (release 2).** Gold, parts and the needle gun, Scouts only, checked on the code as built. Everybody owns a
needle gun after 5 to 10 minutes and nearly every ship is full after 20. Without the needle gun, engine, shield and repair bot together
stretched the median to 219, 136 and 180 s; with it, it fell to 59, 57 and 88 s.
- **Why:** seen over whole matches, a needle did 3.6 damage per shot fired against 2.2 for the light gun, 1.6 times as much.
  In the formula `x` above, parts raise the health side and the gun the damage side; the runs give `x` = 2.7 for bare Scouts and 2.3 with
  the garage. To get back, a needle shot has to do about 1.35 to 1.4 times a light one: 6 damage instead of 7.
- **Change: needle damage 7 -> 6, longest streak bonus 2.6x -> 3.4x.** Still +20% per hit and still 500 gold. Almost half of all needle hits by bots
  are the first of a row, so they lose a seventh; someone who keeps hitting gets past the old gun's best hit (18.2) from the 12th hit
  on, up to 20.4. The gun now pays for aim, not for owning it. The longer streak also keeps the Scout useful against big hulls in release 3.
- Engine, shield, repair bot, all prices and all income stay as they were.

One confirming run, nothing adjusted afterwards, running lives counted, seeds 1 to 3 for 10 minutes and seed 1 for 30:

| Teams | Median, 10 min (needle 7) | Under 30 s | 30 s to 3 min | Over 3 min | Median, 30 min | Kills per team in 30 min |
|---|---|---|---|---|---|---|
| 2 | **81 s** (59) | 24% | 54% | 22% | 75 s | 88 |
| 3 | **92 s** (57) | 17% | 65% | 18% | 77 s | 63 |
| 4 | **74 s** (88) | 26% | 51% | 22% | 82 s | 46 |

- Seeds differ a lot, so read this as "80 s, give or take 10", for every team count and at every stage of the match.
- One death per ship every 123, 114 and 117 s in the 30-minute matches. The income table uses 129 s, so it still holds for 2 x 6; the 3 and 4 team incomes in
  section 4 use the seen values.
- **Still noted:** the repair bot heals little: about a fourteenth of what docks heal. It saves some flights home and is the weakest of the three
  parts. Making it stronger would lengthen lives again, so it stays until people have played with it.

**Longer lives and closer matches (2026-12-25, for the update after release 2).** Once the arms' order was fixed, 100 bot matches with 2 teams gave a median of
78 s in the first 10 minutes. The two hull tests above give `median grows with hull ^ 1.9`, so 90 s needs about +8 to 12% hull: **every hull +10%**, Scout 165.
Measured together with the behind-on-kills gold (section 4) and, for 3 teams, the new docks (section 6). Bots, running lives counted:

| | Matches | Median, first 10 min (95% range) | 30 s to 3 min | Median, 30 min | Kills in 10 min, all teams | 70% or more of the kills at 10 min |
|---|---|---|---|---|---|---|
| 2 teams, before | 100 | 78 s (76 to 80) | 59% | - | 63 | 15 |
| **2 teams** | 100, same seeds | **88 s** (85 to 90) | 57% | 97 s | 53 | **5** |
| **3 teams** | 100 | **84 s** (82 to 86) | 58% | 90 s | 57 | 0 |
| **4 teams** | 40 | **95 s** (85 to 100) | 52% | 93 s | 52 | 0 |

- No 2-team match ended with 70% or more on one side; the median final score is 74 to 63, and in 17 of 100 the team behind at 10 minutes won or drew level.
- The cost is fewer kills: none of these matches reached 100 before the clock (15 of 100 did before). Both limits stay the owner's.
- **How many matches to steer by:** one 10-minute match's median is off by about 18%. So 3 seeds are good to 20%, 13 to 10%, 50 to 5%. To see
  a 10% difference between two versions takes 25 matches each. Judge life on 25 or more per team count from now on, never on 3.

**With all hulls (release 3, corrected 2026-12-25).** The first build had one team at 70% or more of the kills in 38 of 50 bot matches after 10 minutes, and a median life of 35 s. Why, from
match records and switching one rule off at a time (20 matches each, 2 teams):

| Test | One-sided | Median life |
|---|---|---|
| As built (24 matches) | 20 of 24 | 35 s |
| **Death takes no gold** | **2 of 20** | **62 s** |
| Everybody the same flat income | 0 of 20 | 66 s |
| Bots never save | 10 of 20 | 45 s |
| No better guns for the five hulls | 14 of 20 | 66 s |

- **Main cause: saving and the halving of gold together.** Behind, a bot died every half minute in a Scout without needle gun or second shield, and each death took half of its savings. At 10 minutes the
  leaders owned 2.3 times as much; in release 2 both sides own the same by then. People who save for a big ship would fall into the same hole; what is a bot problem is that bots went on
  saving whatever happened. Paying in closes it and leaves the owner's rule as it is.
- **Second cause: the heavy guns.** Charged plasma, the railgun and the siege gun did 120 to 170 to a 165 hull, so a light ship was dead before it could turn away. Charged plasma and the railgun alone did 41% of all last hits' damage.
- **Third: the Interceptor,** a sixth of the ships and over a third of the deaths. Half of this is a bot problem: bots sent it against arm guns that outrange it and broke off too late. People choose their fights.

Measured with paying in, the guns at -10 to -17% (beams 36 and 40) and rule 8 in part, hulls not yet raised:

| | Matches | One-sided at 10 min | Median life | 30 s to 3 min |
|---|---|---|---|---|
| 2 teams, first run | 100 | 11 | 72 s | 49% |
| 2 teams, light ships break off earlier | 100, same seeds | 15 | 95 s | 46% |
| the same, whole 30-minute matches | 25 | 5, and **0 at the end** (86 to 75 kills) | 69 s | 54% |
| 3 teams, both runs | 60 | 0 | 80 and 111 s | 52 and 47% |
| 4 teams, both runs | 60 | 0 | 124 and 145 s | 45 and 39% |

- After the fifth minute lives settle at 60 to 64 s with 2 teams. By `median grows with hull ^ 1.9`, **+15% on the five hulls** gives 1.3 times that, about 80 s. The Scout stays at 165: it is flown early, when lives are long
  enough. This last step, the beams at 34 and 38 and the higher behind-on-kills gold are by formula; the next part has the measurements.
- Early lead: the leaders' share peaks in minutes 4 to 6, when the first hulls arrive, and is back near 55% by minute 10.

**The minutes when the first hulls arrive (2026-12-25).** The build with all of this had 21 of 100 bot matches one-sided at 10 minutes and none after 30. Replaying them shows what a player on the losing side goes through:

| 2 teams | Losers' deaths per ship per minute, minutes 3 to 6 | Winners' | Losers' median life | Winners own |
|---|---|---|---|---|
| The 21 one-sided matches | 0.80 | 0.10 | 43 s | 1.5 times as much |
| The other 79 | 0.51 | 0.26 | 87 s | 1.2 times |

- **So yes, a player feels it:** the unluckiest pilot dies 4 times in those 3 minutes and hardly anyone on the other side does. By minute 6 to 10 it is 0.54 against 0.29, after minute 10 it is even. The 10-minute test stays, and a second one
  measures the feeling itself: **matches in which one team gets 70% or more of the kills of any five minutes.**
- **Cause:** savers flew a Scout without needle gun for 5 minutes and met the first hulls in it.
- **The Interceptor** was mostly badly flown: it sat on the deck under blasts, sheltered there when hurt, and circled at 161 px. It is also weak at killing (below).

Rules 1, 2, 8 and 9 above, measured. Same seeds; no hull, gun, price or income changed:

| | Release 2, no hulls | Before | **Now** |
|---|---|---|---|
| 2 teams, one-sided at 10 minutes | 2 of 50 | 21 of 100 | **9 of 100**, and 5 of the 25 full matches |
| 2 teams, one-sided at the end of 30 minutes | - | 0 of 25 | **0 of 25** (85 to 69 kills) |
| One team at 70% in minutes 0-5 / 1-6 / 2-7 / 5-10 | 18 / 16 / 8 / 10% | 46 / 50 / 45 / 13% | **28 / 29 / 22 / 10%** |
| Median life, 10 / 30 minutes; 30 s to 3 min | 89 s / -; 58% | 92 / 74 s; 47 / 52% | **84 / 81 s; 55 / 57%** |
| 3 teams, 10 minutes (40 matches now) | - | 108 s, 48% | **81 s, 59%**, 0 one-sided |
| 4 teams, 10 minutes (40 matches now) | - | 146 s, 40% | **111 s, 47%**, 0 one-sided |
| Interceptor's share of deaths, median life, full matches | - | 42%, 40 s | **26% after minute 10, 67 s** |

- **Checked on fresh seeds by the game-dev** (200 matches of 10 minutes, 25 of 30, 2 teams): 34 of 200 one-sided at 10 minutes with these rules, **13 of 200 (6.5%) with 1 gold per 2 kills behind, at most +5**, which is now the rule. The 9 of 100 above was partly
  luck. Median life 86 s (10 minutes) and 79 s (30), 55% of lives between 30 s and 3 min. 3 and 4 teams: 81 and 107 s, none one-sided. No long match ended one-sided.
- **Minutes 1 to 6: 24% (54 of 225) against the target of 20%. Missed, and accepted for the release** (decided 2026-12-25), for these reasons:
  - 225 matches put it between 18 and 30%. Release 2's 16% is 8 of 50, so anywhere from 7 to 29%. The two can't be told apart yet; pure luck alone would give 4%.
  - It is a bad spell, not a lost match: the worst quarter goes about 22 to 7 in those 5 minutes, but the side behind gets 46% of the kills in minutes 6 to 10, and none of the 10 long matches that began like this ended one-sided.
  - The lead starts in minute 1, before most hulls and before any gold for being behind can work (7 kills behind at minute 3). No single small number moves it by formula, and showing a 4 point gain would take some 1,700 matches per version.
  - **It stays an open target.** First look at real matches: bots all buy in the same order and people don't. If more than 30% of the first 40 matches with people on both sides are like this, it comes before any new content.
- **A Scout after minute 10:** it is the Dreadnought hunter. It is 17% of the ships and gets 10% of all kills but the most Dreadnoughts of any hull: 30 of 91, and 38 of 132 on fresh seeds. All it needs is the needle gun. It dies a lot (32% of deaths, median life 58 s), so it is a choice for people who can dodge.
- **The Interceptor still kills little:** 5% of kills with 17% of the ships after minute 10, because there are few light ships left to hunt. Its strength is early: the best buy at 2,000 gold (1.25). More beam damage would mostly
  kill Scouts, so its numbers wait until people have flown it.
- **Left and right are even:** over 500 matches in five versions left won 241 and right 244. The 60 of 100 counted two draws for the left; 58 to 40 is chance.
- **3 teams:** over the last five checks the upper right dock won 61 of 224, the upper left 78 and the lower right 85. It lies between the other two. The random deal shares it out; still open.

**Dropping in late.** Against a full Scout, by formula (1 = even):

| Newcomer | Duel ratio |
|---|---|
| Bare Scout, nothing bought | 0.32: falls in 4.2 s, needs 13 s |
| 5 minutes in, 1,350 gold: needle gun, shield 2 | 0.66 |
| 10 minutes in, 2,550 gold: needle gun, engine 2, shield 2 | 0.79 |
| 15 minutes in, 3,750 gold: needle gun, engine 3, shield 2, repair bot 2 | 0.88 |

- A newcomer starts in the dock with this gold, so the bare Scout exists only for someone who doesn't open the shop. The dock hint must
  say so on a first launch with gold to spend.
- Two bare Scouts together beat one full one (`2² x 0.32 = 1.3`), and a full ship's bounty is usually bigger.

**Spread.** Each fight is a new throw of the dice, so lives vary a lot. The model is a bell curve on the logarithm of life length with median
90 s and sigma 0.8: 8% under 30 s, 72% between 30 s and 3 min, 19% over. The matches spread wider than that, with about 58% inside.

`mean = 90 x e^(0.8² / 2) = 124 s`; with the 5 s respawn one death per ship every **129 s**. Seen with 2 teams: 134 s, so the income table (2 x 6) holds
within 4%. With 3 and 4 teams the seen 151 and 164 s are used here (no garage).

`team kills in a match = ships per team x 1,800 / seconds per death`

| | Kills per team per min | Even teams at 30 min | Best team 20% above average |
|---|---|---|---|
| 2 x 6 | 2.7 | about 80 kills | about 97: on the clock, or 100 just before it |
| 3 x 4 | 1.6 | about 48 kills | about 57 kills |
| 4 x 3 | 1.1 | about 33 kills | about 40 kills |

- Most matches end on the clock, and the most kills wins. A 2 x 6 team has to be well ahead to reach 100 first.
- Both settings stay at the owner's defaults. Someone who wants a kill race sets a lower limit when creating the match.
- With more classes and upgraded guns fights change again, so the life check is repeated in releases 2 and 3, counting running lives too.

**With gold on, needle still at 7 damage and 2.6x (step 8 measurement, 2026-12-25; why the needle changed, see above).** Scouts only, bots buying, the same count, seeds 1 to 3, 10 minutes each
(`python -m arcade.tools.nebula_life --seeds 1 2 3 --garage`):

| | 2 teams | 3 teams | 4 teams |
|---|---|---|---|
| Gold off, same code | 95 s, 58% inside 30 s to 3 min, 54 kills a match | 82 s, 54%, 59 | 117 s, 50%, 45 |
| **Gold on** | **59 s**, 57% inside, 30% shorter, 80 kills | **57 s**, 52%, 30% shorter, 71 | **88 s**, 59%, 21% shorter, 62 |
| Gold on, no needle gun | 219 s, 19 kills | 136 s, 38 | 180 s, 25 |
| Gold on, needle gun only | 36 s, 121 kills | 35 s, 119 | 70 s, 67 |

The needle gun kills a bare Scout in 3.3 s against 5.9 s with the light guns (formula), and 500 gold is reached at the second or third dock visit. Engine and
shield stretch it back to 4.3 s at step 1 and 7.0 s at step 3, but those come later. The first purchase comes after 10 to 75 s, for most ships within 15 s
(the first death), and a ship has spent about 2,000 gold at 5 minutes with 2 teams.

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
| 3 | upper left (-1,299, -750), upper right (1,299, -750), lower right (1,299, 750); the lower left stays empty | 1,500 to 3,000 |
| 4 | the diagonals (±1,061, ±1,061) | 2,121 to two, 3,000 to the third, the same for every team |

- **3 teams (changed 2026-12-25).** With docks 120° apart the team straight below the station won 5 of 60 bot matches: the view is wider than tall, so
  coming from below you see 289 px ahead, from the side 693. All three docks now lie 30° above or below the horizontal (angles 210, 330 and
  30), so every team sees equally far on its way in, on any screen shape. A square view would need no such thing, but people have wide screens too.
  Station arms after a capture, by dock: upper left 225, 135, 315, 45; upper right 315, 135, 45, 225; lower right 45, 135, 225, 315: the own arm first, then
  the empty corner's, then the enemies'. 2 and 4 teams keep the clockwise order.
- **Measured, 100 bot matches: 29, 24 and 44 wins, 3 draws** (52, 51 and 57 kills on average). Far better than 5, 25 and 30, but the lower right dock still has an edge.
  Docks at 45° instead were worse (14, 13, 29 of 60), and the edge stays with the dock when the teams swap places, so it is the
  place and not the team. The likely reason is that its nearest rival is above it, where both see little; that is not proven.
- **No layout can be exactly fair to 3 teams:** on a wide view only mirroring and half a turn change nothing, and neither can swap three docks round. So the rest is shared
  out: each 3-team match deals the three docks to the teams at random.
- **Measured 2026-12-25, bot matches with the garage on, before the +10% hulls:** 2 docks are even: right 100, left 95 of 200, half of
  them with the teams swapped. 4 docks are even within chance: 20, 10, 15 and 10 of 60.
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
10. In live play: 2 x 6 matches end between 25 and 30 minutes, and the station changes hands at least 5 times. If not, first
    compare real lives with the owner's 90 s median (and most lives between 30 s and 3 min) and correct what makes them differ, then the prices.
11. The kill gold table is asserted cell by cell, plus: survival pauses in the home dock ring, runs on the station, and the third
    kill of the same victim in 3 minutes pays a base of 25 with streak and survival in full.
12. Behind on kills: with all hulls on 0 extra at 1 kill behind, 1 at 2, 4 at 9, 5 at 10 and at 40; with the Scout alone 0 at 3, 1 at 4, 3 at 12 and at 40; nobody's income is ever below what it was without the rule.
13. 100 bot matches with 2 teams: at most 10 with 70% or more of the kills on one side after 10 minutes, and at most 20 with that in minutes 1 to 6 (measured 6.5 and 24, so the second is **not met**; accepted for release 3, see section 5). Median life 80 to 100 s over 25 or more matches.
14. 100 bot matches with 3 teams and the docks dealt at random: each team wins 23 to 43.
15. A saver in an even match has the Dreadnought's price after 7 to 9 minutes in the median, by the chain of lives in section 4.
16. In a 30-minute bot match with 2 teams and the hulls on, every hull, the Scout included, is flown at 15 minutes (teams of 3 and 4 have too few ships for that), and no team flies two Dreadnoughts by the bots' own choice.
17. Dying changes no owned hull, gun or part; the ship is back in the hull it died in.

## Plan v1 (planned 2026-12-25)

**Goal:** Nexin Nebula in the launcher: 2 to 4 teams, always 12 ships, one station on a wrapping map, in finished styled art.
It ships in three releases, so the owner can play as early as possible:

| Release | What players get | Steps |
|---|---|---|
| **1. Scouts and the station** | full matches with Scouts: fly, fight, break and capture the station, drop in and out | 1 to 6 |
| **2. Scout garage** | gold, bounties, the shop, engine, shield, repair bot, needle gun | 7 to 9 |
| **3. The full game** | the other five hulls and their ten guns, then the balance check | 10 to 14 |

Owner go-ahead: "when the balance is done, start building it". Which document decides what:
- **Rules and numbers:** the sections above. Balance v1 is the only source of numbers, ship and station sizes included.
- **Tech:** [docs/tech/nexin-nebula.md](../tech/nexin-nebula.md) (cto). Its requirements win over this plan. IDs such as T2 or P1
  below point there.
- **Art and sound:** [docs/art/nexin-nebula.md](../art/nexin-nebula.md) (art-director). Its "Must have, by release" lists decide
  what each art step makes. Where its performance limits differ from the cto's F1 to F7, the cto's count.

The tech doc was written against the first, 8-step plan. Its step numbers read as follows:

| Step in the tech doc | 1, 2, 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|
| Step here | 1, 2, 3 | 7 and 10 | 8 and 11 | 12 | 5 and 13 | 6 (also 9 and 14, without the credentials) |

### Where it lives: the existing arcade service

A new entry in `arcade-backend` and `arcade-frontend`, like Skimmer and Of Fire and Fang. The Room already has the server
clock, sockets, lobby launch, loading gate, rematch, releases and metrics, and the same host serves every arcade game. So
no new pod, image, DNS record, CloudFront or Terraform change, and no extra AWS cost.

Reused: `room.py`, `Sightings` (`games/base.py`), `Hud`, `Shop`, the summary table, and Skimmer's method for a fixed view area.
Not reused: Skimmer's arenas, its stop-when-you-let-go physics and predictor (P4), special charges and 2D ships.

What the code needs that it doesn't have (checked 2026-12-25):

| Gap | Where | Fix |
|---|---|---|
| Leavers keep their seat, so after 12 different people a match is full forever | `arcade/nexin.py`, `registry.py`, `room.py` | step 1: J1 to J11; no change in `sdk/python` (J2) |
| Bounty's drop-in removes a bot but never a leaver's ship | `games/bounty.py` | step 1: 12 fixed ship slots (J9) |
| Nothing wraps: snapshot blending, `Sightings.guess`, `seg_circle_hit` use plain coordinates | `util.ts`, `games/base.py` | step 1: the wrap helper (P7); shared code stays unchanged |
| A shop without a picture sheet falls back to emoji | `shopLogic.ts` `SHIPPED_ATLASES` | step 8: the sheet comes from step 7, and a test forbids the fallback |
| A match only logs its record when it is won, not when everyone leaves | `room.py` `_log_match` | step 1: opt-in log on abandon (L5) |

### Decisions for the build (all *default*)

- **Lobby:** one list of 12, no team picking and no bot count: the owner's rule assigns teams. Start needs one person; the
  server fills up to 12 with bots. `roster_locked=False`, so people keep joining after the start.
- **Settings:** teams (choice 2/3/4), kill limit (20 to 300), length in minutes (5 to 60), bot skill (easy/normal/hard,
  default normal). The match runs with exactly what was typed; the server replaces bad values with the defaults (S8).
- **Coming and going:** a joiner takes a bot's slot on their team and starts in a Scout in the home dock, with the catch-up gold
  once gold is on. When someone's line breaks, their ship stays theirs, flown by nobody, for the 10 s a reload gets. After that, or at
  once with the Launcher link, the ship leaves the match with them: no kill, no bounty and no score for anyone, and a new bot
  with its own Scout sits down in the free seat. Coming back in the same match gives them their own ship, gold, parts, paid-in
  amounts, score and streak, in the dock of their old team; if people fill that team, by the normal rule. Leaving saves nothing:
  within 10 s of a hit it counts as a death (half of the unspent gold and the streak go, nobody is paid), no gold comes in
  while away, and no time is won: a respawn goes on when they are back, and whoever left in flight waits 5 s, as after a death.
- **Start of a life:** you are docked, at the match start and 5 s after each death. The first thrust launches you. A thrust key
  that was down when the ship docked doesn't: it must come up and be pressed again, so whoever steers on while dead still gets to shop.
  At the start of a match and on a new page every press counts, tapped or held, also one made while the match loads.
  The server decides this (`Ship.loose`), and holds the page to it with `me.wait`.
- **Late starters and lone pilots** (2026-12-25; measured with a scripted pilot who dives in alone, 6 minutes, two teams, one
  person; "rout" = the pilot's team got 30% of the kills or less). Before, the bots flew off at once while people were still
  reading, and took the station six against five. Launching 0.5 / 4.5 / 28 s after the start gave routs in 38 / 51 / 64% of 200
  matches each. **With the docks opening together: 34 / 31 / 41%.** Then the bots stopped waiting for people at their meeting
  places (`_crew` in `nebula_bots.py`): **37% to 29%** over 1,000 matches. With three teams (300 matches) 43% to 38%; in teams of
  three the same change made it 62% to 67%, so there a person still counts as one of the group. Matches of bots only are identical,
  and with an equally good pilot on each side the kills stay 50:50 even when one launches 8 s later.
  Diving in alone still loses: about 16 deaths in 6 minutes. That is a question for the owner, not a number to tune here.
- **Two deaths within 30 s:** the message box says to break off and fly home when the hull is low, until you have flown for a minute
  (`Careful` in `nebulaLogic.ts`). Nothing else changes: same gold, score, bounties and 5 s respawn.
- **Release switches:** the server has all rules from step 1, with switches in `nebula_data.py` for gold with shop and parts, and
  for the other hulls. While one is off, the server refuses the act, and nothing about it is sent, shown or mentioned.
- **Rendering:** three.js, orthographic, straight down, filling the canvas, 800,000 px² of world on every screen shape (aspect
  clamped as in Skimmer). The camera never clamps.
- **Keys:** WASD thrust (with the ship or with the screen: Options), mouse aim, left button fire (hold to charge, click again to
  set off a missile), B shop while docked, O options.
- **Options** (`nebulaOptions.ts`): a popover like the shop, opened by O or the small button in the bottom panel's lowest row,
  above that button so your ship stays in sight. Closes with O, Esc, its cross or a click elsewhere; one popover at a time; the
  match goes on. The browser remembers the choice (`nexin-nebula-options`). One more option is one more entry in `OPTIONS`.
  - The page turns the keys into a thrust on the map; the server only ever gets that vector, so it knows nothing of the two ways.
    The thrust is worked out with the aim it is sent with (N3), so prediction and server agree, and no extra messages go out.
  - Until the mouse has moved, "forward" is the heading the server gave the ship.
  - After a change of steering, a key that is still down rests until it is pressed again, as after docking.
- **What you see:** V1 to V7. Ships and shots only inside your own view box. The minimap shows you, teammates, docks and the
  station as you last saw it; enemies only while they are on your screen.
- **Messages:** score and clock in the top bar; capture progress, respawn, kills and hints in the bottom panel. Only the shop
  and the final results may cover the view.
- **After a death:** one plain hint in the bottom panel about what just happened, e.g. "Arm guns got you: break the arms from
  further away". It names only things the player could know, and only what this release contains.
- **Bounties, once gold is on:** each player's bounty stands in the scoreboard and the log shows the gold a kill paid. Both stay
  out of the ship rows (V2) and off the play view.

### Rules for every step

- **Finished art first (owner, 2026-12-25: "dev graphics are not allowed").** No placeholder shapes, flat boxes, debug circles,
  untextured models, emoji icons or stand-ins, not even for a moment or on a bench page. If an asset isn't ready, its
  feature waits.
- **A file that is still loading or fails to load keeps the game on the loading screen.** The page doesn't report "loaded" and
  never draws a stand-in. A test makes each kind of file fail.
- **Art check at every step with something on screen:** the art-director judges stills **and film from the real game**, at 1280x720
  and 1920x1080, against the checklist in the art guide. An art page alone isn't enough. Any placeholder is a FAIL. The
  verifier makes the same comparison with its own screenshots.
- Artist steps run art-director brief -> artist -> art-director review. The artist adds a source, licence and credit line for
  every file (CC0 or clearly compatible); sounds are real recordings from the approved sources. Epidemic files never go
  into git (`scripts/private-sfx.sh`).
- **Tests run natively, no Docker:** pytest for `arcade-backend` with `sdk/python` on the path; `npx vitest run` and
  `npx tsc -b` for the frontends. The matchmaker's database tests need Postgres, so here only its registry tests run; the
  full suite runs in CI before the deploy. Tests of 0.3 s or more go in `sim_tests.txt`. Browser runs go through
  `scripts/harness.sh`, muted.
- **Branches:** step 1 builds on `work/nexin-nebula-game`, step 2 on `work/nexin-nebula-art`; both merge into
  `work/nexin-nebula`, where every later step works. Main is touched only by the three ship steps (6, 9 and 14).
- **Tuning by formula.** Bot matches are run to measure or to find faults, at most one minute of computing per run.
- **Limits (cto):** server tick T2, view size N1, draw calls F1, and the frame gate at the top of section F: at 4x CPU slowdown in
  the heaviest fight a median of at least 30 fps and a 95th percentile of at most 33 ms, and 60 fps on a normal laptop.
- **One Raspberry Pi tick measurement before every backend deploy** (T2): a pure-Python run on a worker over ssh, at most one
  minute, in a temp folder that is removed afterwards. The number goes in the commit message.

### Release 1: Scouts and the station

1. **Rules core and wrap helper** (game-dev; running; nothing on screen).
   - **Wrap helper first (P7):** `games/nebula_wrap.py` and `src/games/nebulaWrap.ts`, with one shared fixture that proves both give
     the same answers.
   - **Numbers:** `games/nebula_data.py` holds all of Balance v1 and the release switches; pytest writes and checks the frontend's
     copy, as Bounty does. `games/nebula_math.py` holds the formulas.
   - **Game:** `games/nebula.py` (plus `nebula_station.py`): flight, all 6 classes and 12 weapons, blasts, shelter, station
     stages, docks, gold, buying, streaks, teams, drop-in, idle people, match end, summary, and a view per player (N, V, S).
   - **Wiring:** `catalog.py`, `nexin.py`, `room.py` and `registry.py` (J1 to J13), `NEXIN_NEBULA:Nexin Nebula` in
     `infra/k8s/apply.sh`, `infra/k8s/tests/test_k8s.sh`.
   - **Kill rewards:** the formula and caps in Balance v1, section 4, the repeat-kill rule included. One clock starts at launch: the
     life record is its full length, and the survival part leaves out the time spent in the home dock's ring. Leaving
     and coming back lowers no bounty.
   - **Life records (L1 to L5):** a Prometheus histogram and one short `MATCHLOG` line per match. Never shown to players.
   - **Tests:** `test_nebula_wrap.py`, `test_nebula_balance.py` (Balance v1 "Done means" 1 to 9 and 11), `test_nebula.py`,
     `test_nebula_station.py`, `test_nebula_join.py`, `nebulaWrap.test.ts`, plus registry, room and catalog tests; the step 1 row
     of the tech doc's section B. The switches are tested on and off.
   - **Done means:**
     - Flight, every weapon, blast, sight and sitting on the station give the same result across each seam and corner as in
       the middle.
     - No shot turns after launch, nothing enters or leaves a dock's ring, and only blasts reach a sheltering ship.
     - The capture rules pass for 2, 3 and 4 teams: arms, orb, 15 s, pause, drain, retake, 12 s regeneration.
     - Respawned ships sit docked until the first thrust.
     - 30 people can join and leave one match in turn; there are always 12 ships; ties go to fewest people, then kills, then
       random. Bounty Hunters and the maze games behave as before.
     - A kill pays by streak and survival time, the same for bots and people; death resets both, docking resets neither.
     - A match ends at the kill limit and at the clock, with a draw on equal kills.
2. **Art for release 1** (artist, with art-director brief and review; running).
   - The art guide's "Release 1" list, except the launcher picture (step 4). Its first gate comes first: one real view with the
     Scout, the held station and the background, reviewed before the rest is made.
   - Sizes come from Balance v1, sections 1 to 3: a Scout's hit circle is now 15 px, the station's deck 160 and arms 240.
   - Files: `src/art/nebula*.ts`, `public/art-textures/nebula/` (models too), `public/sprites/nexin-nebula/`, sounds,
     credits and `sounds.json`. An art page at `/nexin-nebula?art` shows each piece at game size.
   - **Limits:** F2 triangles, F3 textures, F4 lights, F5 particles, F6 warm-up and pixel ratio, F7 download size.
   - **Tests:** every named piece and state exists; F2, F3 and F7 as file checks; draw calls per piece within F1; background tiles
     divide the map width times the layer's parallax (P8); credits and sound checks.
   - **Done means:** art-director PASS for every piece, at all headings, still and moving; teams tell apart at game size and for
     colour-blind players; station states read without text.
3. **First playable match** (game-dev; needs steps 1 and 2).
   - `src/games/nebula.ts`, `nebulaScene.ts`, `nebulaLogic.ts`, `nebulaPredict.ts`, `nebulaHud.ts`; `main.ts`, `info.ts`.
   - **Every ship is drawn on the player's own timeline (P1 to P6):** other ships and shots are carried forward to the moment your
     predicted ship is drawn at, not blended in the past. A new life never slides across the map.
   - Bots in `games/nebula_bots.py`: launch, fight, attack, sit and capture, shelter, go home to repair. They use only their own
     view box, `Sightings` and public scores, aim with human-like error, and keep to T5 and T6.
   - **Hidden in this release:** gold counter, shield bar, "+gold" texts, bounties, the shop and its hint, other hulls and guns.
   - The one-line hint after a death, for guns, ships and leaving the station too early.
   - **Tests:** P2, P3, P5, P6, P8 and P9; camera centred everywhere; minimap across the seam; every message lands in a HUD element;
     HUD size constant and quiet (F8); WASD only moves; a bot ignores what it can't see (`test_bot_perception.py`); no trace of
     gold, shop or bounty in the view or HUD; a file that fails to load keeps the loading screen.
   - **Life check:** a script run by hand, `arcade/tools/nebula_life.py`, never a CI test. It plays one seeded 10-minute bot match in
     at most one minute and prints the median life and the share of lives between 30 s and 3 min. It measures and doesn't fail
     the step; the numbers go to the game-designer.
   - **Playtest question for the game-designer:** do shots coming from outside the view feel unfair? The answer, with any change
     to numbers, is recorded in this doc before step 6.
   - **Done means:** in a local browser one person plays a full match with 11 bots for each team count, from launch to results. The
     station is broken and captured, crossing the seam shows no jump, a second browser drops in and out, there are no console
     errors, and the art-director passes stills and film of that match. T2 on Mac and Pi, N1 and the frame gate are recorded.
4. **Launcher picture** (artist, with art-director brief and review).
   - 256 x 256, rendered from the game's own Scout and station models:
     `matchmaker-frontend/src/v2/listing/nexin-nebula.webp`, its bake script and credit line.
   - **Tests:** the listing picture tests (size, credit).
   - **Done means:** art-director PASS at 96 and 128 px, next to the other games' pictures.
5. **Listing and release 1 rehearsal** (game-dev).
   - `listingData.ts`, `synopsisData.ts`, the arcade README row, controls and "why it's fun", Credits and Sounds pages, the "Watch"
     and rematch paths. **Every text promises only what release 1 contains:** no gold, shop, upgrades or other ships.
   - `updatesData.ts`: under `next`, "Scout garage: gold and ship upgrades" and "Five more ships, each with its own guns".
   - Merge origin/main into the branch, then run every fast suite and the arcade tests marked `sim` natively.
   - **Tests:** listing, synopsis and sounds tests; `scripts/tests/test_no_share_in_games.sh`; `infra/k8s/tests/test_k8s.sh`.
   - **Done means:** the launcher shows picture and text; a lobby starts with one person; a second account joins a running match; a
     full match ends in results and rematch; the frame gate and the art check pass on every screen.
6. **Ship release 1** (deployer; arcade-backend arcade-frontend matchmaker-backend matchmaker-frontend).
   - **Ship gate:** every piece on the art guide's Release 1 list has an art-director PASS, and the match works from launch to
     results. One missing piece holds the release. The owner's defaults stay: 100 kills, 30 minutes.
   - Credentials first (below). Move "New game: Nexin Nebula" from `next` to `new`; the two later bullets stay in `next`. Then
     merge to main and let CircleCI deploy.
   - **Done means:** "Done means (live)", all releases and release 1.

### Release 2: Scout garage

7. **Art for the Scout garage** (artist, with art-director brief and review).
   - The art guide's "Release 2" list: engine, shield and repair bot steps 1 to 3 and the needle gun on the Scout, the shop's 10
     pictures, gold and shield in the HUD, their sounds, the finer states left out of release 1, and Menagerie entries for the
     Scout, station and dock with a button per state.
   - **Limits and tests:** as step 2, plus a picture for every shop item this release sells.
   - **Done means:** art-director PASS; an upgraded Scout is clearly stronger-looking than a bare one at game size.
8. **Gold, shop and Scout upgrades** (game-dev; needs step 7).
   - Turn on gold, parts and the needle gun. The shop popover opens only by key or click, while docked at home or on your
     quiet station. No hull row and no "coming soon" tiles.
   - Show gold, the shield bar, each player's bounty in the scoreboard, and the gold paid in the log.
   - Bots buy parts and the needle gun within their gold, only while docked (T5).
   - **Tests:** S2, S3 and S5; the shop closes when you undock or the station is hit; no buy tile in the action bar; no emoji
     fallback for this game; bounty only in scoreboard and log; a returning player keeps ship and gold.
   - **Done means:** in a local browser the first part can be bought within a minute, and each upgrade works and shows on the ship.
     The life check is repeated. T2 on Mac and Pi, N1, the frame gate and an art-director PASS on stills and film are recorded.
9. **Ship release 2** (deployer; arcade-backend arcade-frontend matchmaker-frontend).
   - Update from origin/main, run the suites, add gold and upgrades to the listing text, move "Scout garage..." to `new`, merge.
   - **Done means:** "Done means (live)", all releases and release 2.

### Release 3: the full game

10. **Art for the other five hulls** (artist, with art-director brief and review).
    - The art guide's "Release 3" list: five hulls in 4 team paints with every part, their 10 guns, shots, beams, charge and blasts,
      the remaining shop and HUD pictures, sounds, credits and Menagerie entries.
    - **Limits and tests:** as step 7, plus each blast drawn within 3% of its real radius, and F7 with all six hulls counted.
    - **Done means:** art-director PASS; all six classes are named correctly by outline alone at game size.
11. **Five hulls and their weapons** (game-dev; needs step 10).
    - Turn on the hulls and their guns: hull row in the shop, free swaps while docked (S4), totals compared before buying.
    - Bots pick a class for the team's needs, use every weapon, and break, shelter on and defend the station.
    - **Tests:** S2 to S5 for all classes, hold-to-charge and click-again, blast drawn = blast radius, bots buy only within their gold
      and from what they know.
    - **Done means:** in a local browser every hull, part and weapon can be bought and used. The life check is repeated, now also
      split by class. T2 on Mac and Pi with every weapon in use, N1, the frame gate and an art-director PASS are recorded.
12. **Balance check** (level-designer, with game-designer brief and review).
    - Compare the built rules with Balance v1 for 2x6, 3x4 and 4x3 and correct numbers in `nebula_data.py` by formula only. The
      life checks and the live lives of releases 1 and 2 are the evidence. Record the results in this doc.
    - **Tests:** `test_nebula_balance.py` still passes, or changes together with the Balance text and a reason.
    - **Done means:** Balance v1 "Done means" 1 to 9 and 11 pass, and no income was cut.
13. **Full rehearsal** (game-dev).
    - Listing, synopsis, controls, Credits and Sounds for the full game. Merge origin/main into the branch; run every fast suite and
      the arcade tests marked `sim`.
    - **Tests:** as step 5.
    - **Done means:** two browsers play a full match with every class; the frame gate holds in the heaviest 12-ship fight; if step
      12 changed the code, the Pi tick is measured again; the art check passes on every screen.
14. **Ship release 3** (deployer; arcade-backend arcade-frontend matchmaker-frontend).
    - Move "Five more ships..." to `new`, merge.
    - **Done means:** "Done means (live)", all releases and release 3.

### Credentials (step 6, before the merge)

`apply.sh` generates `NEXIN_NEBULA_APP_ID` and `NEXIN_NEBULA_SECRET` into the gitignored `infra/secrets/arcade.env`, puts them in
the cluster and registers the game with the matchmaker (`ensure_game_app`). CI refuses to generate secrets, so merging first
would block the deploy of **every service**. Of Fire and Fang and Een used this same route; Een's record says its credentials
were already in the cluster when it shipped. No owner step is needed:

1. **Before the run (C1):** the branch holds the newest origin/main, no pipeline is building or deploying, and
   `git diff origin/main -- infra/k8s` shows only the `ARCADE_GAMES` line and its tests.
2. **Dry run:** from the Mac, run the branch's `apply.sh` with `DRY_RUN=1`, and with `SECRETS_DIR` and `TF_DIR` pointing at the main
   checkout's `infra/secrets` and `infra/terraform/proxy`. It already writes the new id and secret into `arcade.env`; that is
   expected and harmless (C2).
3. **Check its output before going on (C3):** only `arcade-backend-secret` and `nexin-deploy` may say "configured". Any other Secret,
   or a Deployment: stop and report.
4. **Real run**, after checking origin/main once more.
5. **Check the names (C4):** the `arcade.env` entry inside `circleci/nexin-deploy` holds both new names. Decode it on the server and
   print only the part before `=`.
6. **Right before merging:** repeat check 5. `arcade-backend-secret` may have lost the names to another deploy; that is fine (C5).
   `scripts/ci/plan.sh` must list exactly the four services of step 6 (C9).
7. Never print, commit or report a value (C6). If the run is refused, stop before the merge and report; don't look for another way
   (C8).

### Done means (live)

One short pass per release on the live site, two accounts, muted.

**Every release**
- A match with 2, 3 and 4 teams starts with 12 ships. The launcher's text matches what is in the game.
- The art check passes on every screen; nothing covers the play view except the docked shop and the results; no console errors.
- With a match running, `arcade_loop_lag_seconds` stays under 10 ms at the 95th percentile (T4), and arcade-backend under 256Mi.
- Other arcade games still start, and running matches survived the deploy.

**Release 1**
- Nexin Nebula is listed with its picture, and "New game: Nexin Nebula" is in What's new.
- A second person drops into a running match on the team with the fewest people, leaves, and a bot of its own takes the seat.
- WASD keeps momentum; the ship stays centred across the seam; the minimap doesn't jump.
- The station can be broken, captured and sheltered on. After a death you are docked and launch with the first thrust.
- Kill limit and length follow the settings; results and rematch work. No gold, shield bar, bounty or shop anywhere.
- Finished lives arrive in `arcade_life_seconds`. After about 10 real matches, compare the median with 90 s, and the share between
  30 s and 3 min with the target, people and bots apart. Read it from Prometheus, which keeps 15 days; log lines go when a
  drained version is removed (L4).

**Release 2**
- Gold comes in, the shop opens only on request while docked or on your quiet station, and each upgrade works and shows.
- The scoreboard shows bounties and the log the gold paid; neither appears over the play view.

**Release 3**
- Every hull and weapon can be bought and used, and each class is recognizable.
- After about 10 real matches, read Balance v1 "Done means" 10: match length and station captures.

### Plan reviews (2026-12-25)

- **cto:** CHANGES, folded in: its limits, one timeline for all ships, life check as a script, Pi measurement, credentials checks.
- **art-director:** CHANGES, folded in: art lists per release, stills and film from the real game, nothing shown that isn't in the
  release, loading failures, Menagerie in release 2.
- **game-designer:** CHANGES, folded in: docked respawn, a hint after a death, bounties in scoreboard and log, playtest question.
- **Order:** three releases, so the owner can play after step 6.

## Follow-ups for another session (left 2026-12-26)

The build session ended here: everything planned is live. Nobody plays Nebula regularly yet, so nothing below is urgent. Owner feedback comes before all of it.

- **Balance from real matches: only once people play.** Open target: one side has 70% or more of the kills in minutes 1 to 6 in 24% of bot matches, target 20% (section 5). In the 3 days to 2026-12-26 people were connected for about 33 minutes, never more than 2 at once, our own live checks included.
  - How to see if people play: Prometheus (docs/monitoring.md), `sum(arcade_humans_connected{game="nexin-nebula"})`.
  - Missing first: `match_log()` in `arcade/games/nebula.py` only writes a MATCHLOG line to the pod's log, which is lost at every deploy. It has the final score and the total number of people, but no score at minute 6 or 10 and no people per team. Those have to be kept somewhere lasting (for example a metric in `arcade/metrics.py`, no names) before 40 matches can be counted.
- **Pressing S first** launches the ship backward out of the dock. The owner was asked whether that is wanted and has not answered.
- **Small looks:** the dock edge with 3 teams; the plasma splash rim is drawn slightly off its real radius.
- **Turning the bigger ships off** if they ever break: `SWITCHES["hulls"] = False` in `arcade/games/nebula_data.py`.
