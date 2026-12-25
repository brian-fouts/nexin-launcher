# Nexin Nebula (DRAFT)

Status: **owner Q&A done (10/10), balance numbers next, nothing planned or built.** Started 2026-12-25. Owner input comes first: every rule marked
*Proposal* is a suggestion until the owner answers the matching open question. No building before the Q&A is done.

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
| Goal | carry flags, hold switches | take and hold stations |
| Ship | everyone has the same kit, no shop | you build your ship from parts |
| Money | none | credits, earned all match |
| Space | walled arenas | open space, stations are the landmarks |
| Flight | stops when you let go | keeps its momentum |
| Skill | dodging and bank shots | what to buy, where to fight, dodging |

Test for every new rule: if it would fit Skimmer just as well, it probably isn't what makes this game worth making.

## The loop (*Proposal*)

1. Launch from a station your team holds.
2. Fight for the next station; earn credits for hits, kills, captures and defending.
3. Dock at a friendly station: repair, and spend credits on parts.
4. Go back out in a visibly stronger ship. Losing stations means fewer places to launch, repair and refit.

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

## Look

Agreed by the owner (Q9):
- Realistic 3D ships and stations seen from straight above, over a deep space background like Skimmer's.
- Each class has its own outline, upgrades show on the ship, and each team has a color.
- Stations visibly lose their arms, crack, and change color when captured.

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

## Ship classes and weapons

Owner: 6 classes, each with a base weapon and an upgraded weapon; light projectiles, ballistic missiles, laser beam and
plasma cannon are in. The rest is *proposal* (class names, order, cannon, siege gun and every upgraded weapon). No
numbers yet: the game-designer sets them. Lightest to heaviest:

| Class | Base weapon | Upgraded weapon | What the upgrade adds |
|---|---|---|---|
| Scout | Light projectiles: fast stream of small shots | Needle gun | each hit in a row on one target hurts more; a miss resets it |
| Interceptor | Laser beam: instant, short range, held on the target | Focusing beam | burns hotter the longer it stays on one target |
| Fighter | Cannon: single hard shots | Railgun | charge up, then a long shot that goes through every ship in line |
| Gunship | Plasma cannon: slow bolts, small blast | Charged plasma | hold to grow the bolt: bigger and stronger, but slower |
| Missile frigate | Ballistic missiles: fly straight, speed up, blast | Remote warhead | click again to set it off in flight, next to a dodging ship |
| Dreadnought | Siege gun: huge slow shell, large blast, best against stations | Shockwave shell | the blast also shoves ships away, even off a station they are holding |

- All of them need aim: no homing, no mines, no spread.
- *default* Only plasma, missiles and siege shells have a blast, so only the three heaviest classes can hurt a ship
  sheltering on its own station. Beams and railgun shots stop at the station.
- The shockwave uses the momentum rule: a shoved ship keeps drifting until it thrusts back.

## Rules: ships

From the owner's Q6 answer:
- Heavier ships accelerate slowly, have more armor and carry bigger weapons.
- Lighter ships accelerate quickly, have less armor and carry smaller weapons.
- The game-designer balances this (by formula, before any building starts). Goal: light and heavy ships are both worth
  flying all match, so buying a heavier ship is a choice and not simply the next step up.

Filled in by us, until the owner says otherwise:
- *default* Six classes (see Ship classes and weapons), bought with gold at a station your team holds.
- *default* Every class also has a slot each for an engine, a shield and a repair bot, each upgraded in steps.
- *default* The weapon belongs to the class: you start with its base weapon and buy its upgraded weapon.
- *default* Everyone starts in a Scout.

## Scope: objectives

- The first version has one kind of objective: space stations. Others may come later; none are designed yet.
- *default* Stations are built as one type of objective, so another type can be added without reworking the match.

## Rules: gold and dying

From the owner's Q5 answer:
- Dying costs you about half of your unspent gold (the owner's "half?": a number to tune).
- A kill pays gold that grows with the victim's kill streak: the longer their streak, the bigger the reward.

Filled in by us, until the owner says otherwise:
- *default* You keep your ship's parts when you die. Only unspent gold is at risk, so flying home to spend it is a real
  choice.
- *default* The lost gold disappears; the killer is paid the kill reward only.
- *default* A streak is kills since your last death. A victim with no streak still pays a decent base reward.
- *default* Assists pay a share, and capturing a station pays everyone who sat on it.
- *default* Everyone also gets a small steady income, so a team with no stations can still build up.
- *default* You launch again a few seconds after dying.

## Rules: joining

From the owner's answer:
- No fixed roster: people drop in, play a few minutes and leave whenever they like.
- 2 teams of 6, with bots.
- A new player goes to the team with the fewest players; if tied, the team with the fewest kills; if still tied, random.

Filled in by us, until the owner says otherwise:
- *default* Bots fill every empty seat, so it is always 6 against 6. A person joining replaces a bot on their team; when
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
- A match ends when a team reaches the kill limit (about 100) or after 30 minutes.

Filled in by us, until the owner says otherwise:
- *default* At 30 minutes the team with more kills wins; equal kills is a draw.
- *default* Both numbers are lobby settings. The game-designer checks by formula whether 100 kills suits small teams.
- *default* Stations don't win the match directly: they pay for the ships that get the kills.
- *default* 5 stations on the first map.

## Rules: stations

From the owner's Q1 answer:
- A station belongs to a team and pays that team gold every second it is held.
- Taking one has three stages: destroy the arms, then the orb (it can't be hurt while an arm stands), then your team
  sits on the station for 15 seconds.
- Sitting on your own station shields you: most enemy weapons hit the station instead of you. Your own team's shots
  pass through it, so you can fire out.
- A station regenerates over time, but not while it is being attacked.

Filled in by us, until the owner says otherwise:
- *default* "Most weapons": the exception is the blast of heavy weapons, which reaches ships sitting on their station
  near the impact. Direct hits still land on the station.
- *default* The cover ends when the orb dies, so nobody is shielded during the 15 second capture.
- *default* Regeneration starts a few seconds after the last hit. Damaged arms and the orb heal; a destroyed arm
  comes back only after a longer quiet spell.
- *default* Each player on the team gets the station's gold in full, so nobody competes with teammates for it.
- *default* An enemy on the station pauses the 15 seconds; leaving it lets the progress drain, not reset.
- *default* More teammates on it don't make it faster.
- *default* Once the orb is dead the station pays nobody until it is captured. The old owner can sit on it to retake it.
- *default* On capture the orb and arms rebuild for the new owner over a short time.
- *default* Arms carry guns, so killing them also makes the station safer to approach.
- *Proposal, not answered:* a held station is also where the team launches, repairs and buys parts.

## House rules that already apply

- The shop is a popover, opened when docked; the action bar only holds things you use.
- No messages or indicators over the play view; the view fills the screen; the HUD never resizes.
- WASD is movement only. The camera keeps your ship centred.
- Income is never cut to fix balance. Upgrades must feel big.
- Out of sight, a station shows as you last saw it. Bots know only what a player in their seat would.
- Small map: never a long flight with nothing to do.
- Tuning by formula, not simulation. Finished CC0 art and real recorded sounds from the first playable.
