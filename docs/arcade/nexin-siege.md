# Nexin Siege (DRAFT)

Status: **steps 1 to 6b are live (2027-01-02); step 7, the car, and the first part of Bug Hunt are being built.** Started 2027-01-02. Owner quotes are fixed; lines marked *default* or
*proposal* are ours and stand until the owner says otherwise. Build steps: [Plan v1](#plan-v1).

| Part | Where |
|---|---|
| Every number (health, damage, prices, weights, times) | [nexin-siege-balance.md](nexin-siege-balance.md), which wins over numbers here |
| Technical requirements | [docs/tech/nexin-siege.md](../tech/nexin-siege.md) |
| Art guide | [docs/art/nexin-siege.md](../art/nexin-siege.md) |
| Second map, co-op against creatures | [nexin-siege-bug-hunt.md](nexin-siege-bug-hunt.md) |

## Owner's brief (verbatim, 2027-01-02)

> "we're going to build another game. lets start with the design doc. this is a remake of Infantry, which was/is an
> online game hosted by Sony from like 20 years ago"

Said earlier about the same game (2026-12-31, [nexin-tanks.md](nexin-tanks.md)):

> "there was a mechanic in the game Infantry where you could join another person's tank as a gunner that can shoot in
> other directions. i really liked that mechanic and we should design for that possibility later"

## The inspiration: Infantry Online

**Confirmed by the pages we read** (sources at the end):
- Made in the late 1990s by Harmless Games, formed by people from the SubSpace team. Sony Online Entertainment bought
  it in October 2000 and shut it down in March 2012. Fans run it today as FreeInfantry, free on Steam.
- Seen from above at an angle, with sprite soldiers, ground vehicles and space ships on detailed terrain.
- You pick a **zone**, and each zone is its own game: big vehicle battles (Mechanized Skirmish, over 100 players),
  squad against squad, capture the flag (Twin Peaks), co-op against aliens (Bug Hunt), boarding ships (Fleet).
- Momentum matters, bullets and shrapnel ricochet, and fog of war lets you ambush from the dark.
- Today's fan zones have medics, engineers who build turrets, jump troopers and infiltrators, and pay cash and experience.

**Remembered, not confirmed:** the original's class list, weapons, armour, controls and vehicle seats. (Energy, carried
weight and teams ranked by kills are confirmed by the owner's screenshots, see Look.) The pages that might describe them were unreachable. Where the owner's memory and this doc differ, the owner wins.

**Originality:** our own name, classes, weapons, maps, art, sounds, text and numbers. FreeInfantry's code and zone files
show no licence we could find, so nobody building this opens them. "Infantry" is not the launcher name.

## What makes it fun (*proposal*)

- **A squad of different jobs.** You win because the medic, the engineer and the heavy each did their part.
- **Ground you can read.** Walls, corners and a turret's reach decide fights before aim does.
- **Shots are real objects.** They travel, bounce and can be dodged, and grenades go over what bullets can't.
- **Climbing into a friend's vehicle.** One drives, one shoots, and both are in trouble when it burns.

## Why it isn't a game we already have

| | Capture the Flag | Nexin Tanks | This game |
|---|---|---|---|
| You are | a Gunner; everyone is the same | a tank | a soldier with a job |
| Fight over | flags | cities you build | flags and fortified bases first; each map has its own mode |
| Teamwork | escort and defend | builder and raiders | classes that need each other |
| Vehicles | none | everyone has one | shared, with seats |
| Setting | black powder | tanks and cities | future war (*proposal*) |

Test for every new rule: if it would fit Capture the Flag just as well, it probably isn't what makes this game worth making.

## The loop (*proposal*)

1. Pick a class and gear in the safe area.
2. Move out with your squad, on foot or in a vehicle.
3. Fight over the objective; engineers dig in, medics keep people alive.
4. Earn money, go back in better equipped or as a different class.

## Open questions (fixed list of 10, asked in order, shown as "n/10")

The list does not grow. Follow-ups get a default written here (marked *default*) unless they block the build.

1. ~~Which Infantry?~~ answered 2027-01-02: Twin Peaks first, the other modes through the map selector.
2. ~~Winning and match length~~ answered 2027-01-02: hold every flag for a set time; 20 minutes at most.
3. ~~Players~~ answered 2027-01-02: about 50 in a match, any number of teams, 1 to about 10 in each.
4. ~~Classes~~ answered 2027-01-02: rifleman, heavy, medic, engineer, infiltrator; jump trooper later.
5. ~~Gear and money~~ answered 2027-01-02: money and gear reset every match; your score is kept for good.
6. ~~Moving and shooting~~ answered 2027-01-02: mouse aim, strafing to dodge, a small amount of momentum, energy bar.
7. ~~Getting shot~~ answered 2027-01-02: dead at once, back after about 10 seconds, no reviving.
8. ~~Vehicles, gunner seats and turrets~~ answered 2027-01-02: vehicles are in, and players have to build them.
9. ~~Look~~ answered 2027-01-02: infiltrators turn invisible, they don't hide in shadows; the rest of the look is our default.
10. ~~Name~~ answered 2027-01-02: **Nexin Siege** (slug `nexin-siege`). A quick web search found no game with that
    name; not a trademark check.

## Owner answers

- 2027-01-02, Q1/10 which Infantry:
  > "lets start with twin peaks, but i want the other modes available through the map selector"
- 2027-01-02, Q2/10 winning and match length:
  > "Hold to win, 20 min. Holding every flag for a set time wins; 20-minute limit as backstop"
- 2027-01-02, Q3/10 players:
  > "there aren't 2 sides. there can be like 50 people in the match and there isn't a fixed team size. you can go it
  > alone, or you can have a team of at most like 10"
- 2027-01-02, Q4/10 classes:
  > "Those five. Start with rifleman, heavy, medic, engineer and infiltrator; jump trooper comes later"
- 2027-01-02, Q5/10 gear and money:
  > "lets say resources reset but your score isnt. veterens earn credibility through their score over many games"
- 2027-01-02, Q6/10 moving and shooting (A = mouse aim with a little weight, bouncing bullets, energy bar):
  > "A. you can strafe with A and D, which is the main way that bullets are dodged. the players have a small amount of
  > momentum, so without any user input, they will stop gradually over about 1 second"
- 2027-01-02, Q7/10 getting shot:
  > "Dead at once. You respawn after about 10 seconds; medics only heal the living"
- 2027-01-02, Q8/10 vehicles and turrets:
  > "vehicles sound good. we need a process for building them though. they shouldn't just appear out of nowhere"
- 2027-01-02, Q9/10 look (our offer had infiltrators hiding in dark bases; the owner corrected that and said nothing
  against the setting, camera or walls blocking sight):
  > "infiltrators dont hide in shadows. they have invisibility. they can sneak up and attack from behind without being
  > seen, and they can snipe a plasma weapon from very far away"
- 2027-01-02, number of flags (after the screenshots):
  > "the number of flags should be configurable when you start the match. i think 1 is fine for now"
- 2027-01-02, carried weight:
  > "you can buy weapons, armor, consumables, etc. going over the weight limit for your class will cause you to move
  > considerably slower. exceed it by too much and you cant move at all"
- 2027-01-02, after playing step 5:
  > "move speed is too fast. and enemies are skipping around too much. feels very laggy"
- 2027-01-02, two kinds of weapons:
  > "there are 2 basic types of weapons: ballistic and energy. ballistic has ammo that you have to purchase. energy does
  > not have ammo, but you do have to have an energy core which takes up some extra weight capacity"
- 2027-01-02, the dropship, selling and ammo packs (after step 6b; replaces the four safe areas as the place to start, come back and shop):
  > "when you die, you are teleported to a "dropship" which is like a neutral area outside of the map's play area. this is
  > where all players and bots start and this is where they all go when they die
  > at the dropship. you can change your class and buy/sell your items (selling gives 50% return)
  >
  > ammo is limited, but engineers are able to build ammo packs using harvested minerals"
- 2027-01-02, the teleporter in the dropship (replaces choosing where you come back, open decision 16):
  > "in the middle of the dropship there is a big glowing white pit that represents the teleporter. this teleporter will
  > put you at a randomized spawn point on the map. in general, it tries to spawn you close to the center of the map but
  > not near other players. your first minute or so of running around should probably not lead to combat"
- 2027-01-02, minerals (everything an engineer builds needs them, not only ammo packs):
  > "mineral resources are somewhat scarce. they spawn in only a hand full of places and are highly sought because they
  > are needed for engineers to build anything."
- 2027-01-02, harvesting, carrying and building:
  > "engineers don't sit still and harvest resources. instead, they place a device on top of them that harvests it over
  > time. the player can come by to pick up those resources. they do have a certain weight to them though, so they can't
  > just hold as much as they want. if they are building something big, then they probably are walking around slower due
  > to the extra weight they are carrying from the harvested resources. they can drop some on the ground to speed back up,
  > but they need to be holding the full cost of the item they intend to make in order to make it. building doesn't happen
  > instantly but it does happen quite fast. anywhere from a few seconds for something small like a barricade to about a
  > minute for a vehicle. they can walk away from a partially built item, which will be very easy to destroy if attacked,
  > but will not lose build progress"
- 2027-01-02, grenades:
  > "grenades are extremely important. this is how you attack around corners (by bouncing grenades off a wall), and how
  > you damage most things the engineer builds"
- 2027-01-02, two kinds of grenades (their blast hurts your own side and yourself):
  > "there are 2 types of grenades: frag grenades (as described) and smoke grenades that do damage over time and limit
  > visibility. grenades will damage yourself and your allies if in range of the blast"
- 2027-01-02, engineers' plans, and one key for building:
  > "engineers can purchase "plans" at the dropship. these plans are how the engineer is able to build specific things.
  > without plans, they can only build basic things like ammo and baracades"
  >
  > "this means that engineers can theoretically have 100 different things they can build but we don't need a specific
  > inventory slot or distinct hotkey for everything"
- 2027-01-02, primary and secondary weapons:
  > "every class has a primary weapon and a secondary weapon. the primary weapon is generally a basic pistol or assault
  > rifle of some kind. secondary weapons are the special ones.
  >
  > * infiltrator gets a sniper rifle
  > * infantry might get a shotgun
  > * heavy gets a big cannon, either ballistic or energy depending on what they have purchased
  >
  > the other classes have some sort of secondary but i don't remember what it is. i think medics and engineers remain
  > without a defined secondary"
  >
  > "we could just say their secondary is to repair people or buildings for now"
- 2027-01-02, hand to hand combat:
  > "each player has the ability to do hand to hand combat. this has a very wide angle in the direction the player is
  > facing. they don't need to precisely face their enemy - just mostly facing in that direction. lets say it works within
  > a certain number of units in a 135 degree cone in front of them"
  >
  > "infiltrator can do hand to hand from behind and not be seen if they are careful. or they can fire their main weapon"
  >
  > "every class has the same hand to hand capability. no one has a special blade. everyone has the same one that does the
  > same damage"
- 2027-01-02, nobody sees behind himself, and attacking breaks invisibility (replaces any "careful strike" that keeps the cloak):
  > "to be clear, anyone can sneak up from behind and not be seen. attacking breaks invisibility. the infiltrator is able
  > to get behind a person more easily because they move fast and have stealth. but in general if an enemy is behind you,
  > then you don't see them"
  >
  > "you see allies behind you. and if an ally sees the enemy, lets say that you do too"
- 2027-01-02, the sniper's scope, a firm rule for whoever holds a sniper rifle:
  > "anyone using a sniper rifle needs to be able to see far off of their screen with the scope"
  >
  > "lets say the cap is 3 screens of scope distance"
- 2027-01-02, two types of turrets:
  > "there are 2 types of turrets: automatic and player controlled. automatic turrets will fight enemies within range and
  > line of sight. player controlled are basically vehicles that cannot move. they only control the direction and when to
  > shoot. automatic turrets have unlimited ammo. player controlled have limited ammo"
- 2027-01-02, bounties:
  > "kill streaks lead to bounties that increase exponentially. scoring the killing blow on an enemy with a high bounty
  > should result in a huge payout"
- 2027-01-02, going back up to the dropship alive:
  > "there should be some kind of ability to teleport back to the dropship. you should not be able to do this while in
  > combat. if you have taken damage or fired your weapon within the past 15 seconds, you are unable to teleport back."
- 2027-01-02, the larger map (after seeing the first plan):
  > "the map should not be symmetrical. each corner should offer something unique"
  > "i said corners but it was just a callout about symetry. there shouldn't be any symetry in the map design. perhaps a
  > balance so that all of something isn't just on 1 side of the map and not the other, but certainly not mirror images"
- 2027-01-02, the repelling pulse:
  > "each player is able to hold 1 or 2 charges of a repelling pulse. heavies get 2, everyone else gets 1. this will fling
  > any enemy projectile away that is within its area of effect. when used effectively, this can basically kill an enemy
  > with their own grenade that they threw at you"
- 2027-01-02, supplies in buildings ("recoil charges" are the repelling pulse's charges):
  > "in buildings, and only in buildings.. consumable items should spawn randomly. this should not happen when the building
  > is occupied though. you should be able to find ammo, grenades, and recoil charges. this should happen infrequently but
  > regularly to keep the game from being full of people with no ammo. this also makes buildings good places to find people
  > to kill who are looking for supplies"
- 2027-01-02, last questions 1/3, holding a flag:
  > "Carry it freely. The count runs while your team has it, even on the move; it drops on death"
- 2027-01-02, last questions 2/3, catching an infiltrator:
  > "Shimmer and sensor. Faint shimmer up close for everyone, plus a sensor engineers can build"
- 2027-01-02, last questions 3/3, name: > "something that sounds like a war game", then > "Nexin Siege"
- 2027-01-02, the sniper's scope (after Plan v1; settles how far the sniper reaches):
  > "snipers can activate their scope, which causes them to see beyond their current screen. they become very
  > vulnerable, and if they dont have line of sight then they cant see the enemy"

- 2027-01-02, build order:
  > "do the load test to determine what the actual capacity of the game is. then build it with real art. start with twin
  > peaks, and then move onto bug hunt"

## Rules: the infiltrator

- **Invisibility, not shadows.** Light and dark never hide anyone. An invisible infiltrator is unseen by enemies
  anywhere, in the open too, except by the shimmer and sensor below; teammates still see them (*default*).
- **From behind:** they can walk up to someone unseen and attack from behind, for much more damage than from the
  front (*default*).
- **Plasma sniper:** reaches much further than any other weapon, and fires slowly (*default*). Without
  the scope that is to the edge of the screen; with it, far beyond. The bolt can be seen in
  flight, so it can still be dodged by strafing (*default*).
- **Scope** (owner): switch it on and your view moves toward where you aim, past the edge of your normal screen.
  - **Line of sight still counts** (owner): walls between your soldier and the enemy hide them, scope or not.
  - **You are very vulnerable** (owner). How (*default*): you can't move or turn invisible, and you no longer see what
    is around your own soldier. Switching it off takes half a second before you can move.
  - It is the one exception to the camera staying centred on your soldier.
  - The target still sees the bolt cross their own screen, so they can dodge it (*default*).
- Attacking ends the invisibility for a moment (*default*). Staying invisible drains the energy bar (*default*), so it
  has to be planned. Being hit also shows them briefly (*default*).
- **Shimmer:** up close, every player sees a faint shimmer where an invisible infiltrator is (owner). Only in front of
  the soldier, not behind (*default*), so sneaking up from behind still works. No marker, name or sound goes with it
  (*default*).
- **Sensor:** engineers can build one (owner). It shows infiltrators near it to the engineer's whole team, and that
  team's turrets can then shoot them (*default*). Enemies can see it and destroy it, from outside its reach too
  (*default*). It has weight and a price like other parts (*default*).
- Without a sensor, turrets can't see an invisible infiltrator. Bots notice the shimmer only where a player would
  (*default*).

## Look

All *default*, offered with Q9 and not objected to:
- **Setting:** a gritty future war; armoured soldiers, worn metal bases, a rocky frontier planet.
- **Camera:** real 3D from above, your soldier always centred. Steep, as in the screenshots: you look down on heads and
  floors and see only a low strip of the walls that face you. Things don't shrink with distance.
- **Sight:** walls block it, so you don't see enemies behind them. Lighting is for mood only and must never make an
  enemy hard to see.

### The owner's screenshots of Infantry (5, sent 2027-01-02, no comment with them)

The reference for the look, described here because the pictures are other people's work and stay out of the repo.

| # | What it shows |
|---|---|
| 1 | Brown, rocky open ground. Bases are outlined by thick green walls with olive floors, gaps as entrances, and paths running through. Top right: both teams' scores and the time left. Map bottom right, chat along the bottom |
| 2 | The same ground in a fight: boulders, explosions, a group of soldiers outside a base corner around a larger machine (too blurred to name) |
| 3 | Inside a metal base: a wide doorway between two rooms. One side pours through while the other holds it. A long blue lightning shot, rockets, bullets, smoke |
| 4 | Holding a room: a cluster of tripod guns and crewed guns behind a doorway, consoles, stacked crates as cover. Each gun shows its health |
| 5 | A large hall with doors, consoles and two big blasts throwing shrapnel in all directions. 109 players, "Flags 0/5", a ranking of teams by kills, a detailed map of the base with dots on it |

What we take from them (*default*, in our own designs):
- **Bases are buildings you fight inside:** metal halls, corridors and doorways, standing in rough open country.
  **The doorway is where the fight happens**, and a defended room with guns behind one is the thing to break.
- **Colour tells sides apart at a glance.** Your team in one colour and enemies in another, soldiers and names alike.
- **Names under soldiers**, with health shown for your own team and for your team's guns, not for enemies.
- **Busy but readable fights:** dark floors, small bright bullets, blasts with flying shrapnel, smoke, blood and bodies.
- **A map of the base** in the HUD corner, and a list of who killed whom in the HUD's log.

Also seen:
- A carried weight ("kg") next to energy and health: now a rule, see Rules: carried weight.
- Shots 1 and 2 show two named teams. The owner's answer stands: no fixed sides, teams of 1 to about 10.

## Rules: grenades and the pulse (step 6c)

Owner's words: [Owner answers](#owner-answers), 2027-01-02. Numbers and sums: balance doc, "Grenades and the pulse". **Keys: G frag, H smoke, F medkit, Space pulse.**

**Frag grenade** (owner: extremely important; the way to attack round corners, off a wall, and to damage most of what engineers build)
- It flies to where you point, **10 m** at most, in 1 s, and goes off 1.5 s after the throw: 60 in the middle to 20 at 3 m.
- **A wall is a mirror:** it loses no speed. So you point at where your target would stand if the wall were a mirror, and it lands on him. Same throw, same result: no chance, and your own walking adds nothing.
  There is no aiming line (the owner hasn't asked for one).
- **Against what engineers build:** bullets and the plasma sniper do a quarter (until now all), plasma rifle and carbine three quarters (until now 1.5 times), frags double, rockets 2.5 times, the blade as it was.
- Not the way to break a car: 10 frags.

**Smoke grenade** (owner: damage over time, limits sight)
- Thrown the same way. The cloud grows to **3.5 m** in 1 s, hurts for **10 s** in all at **8 health a second**, then is gone. Armour doesn't help, a second cloud on top doesn't add. It follows the floor and stops at walls.
- **Nobody sees through more than 2 m of smoke:** not into it, not out, not across, not in it. The same for turrets, sensors, the sniper's scope, bots and creatures. What it hides the server doesn't send; you keep what you saw last.
- Shots fly through it and are seen; muzzle flashes inside aren't. The flag stays on everyone's small map.
- It hurts nothing that is built. Creatures take half. An invisible infiltrator is shown while it hurts him, as by any hit: to those within 2 m.

**Both hurt everybody in reach, yourself and your team included, in full** (owner)
- Only grenades; rockets stay as they are (*default*). Your own team's turrets and barricades take nothing (*default*).
- Killing your own side pays nothing and costs nobody money; the log says it. Enough while a team is a lobby squad. From step 8, when strangers share teams: who killed three of his own can be put out of the team by the others (*default*).

**The repelling pulse** (owner: flings every enemy projectile within its area away; a heavy holds 2 charges, everyone else 1)
- **Space:** everything within **3 m of your edge**, all round, for **0.2 s**. Not through walls. That is exactly as far as a frag's blast would reach you.
- **Flung:** bullets, plasma, rockets, frags and smoke grenades in the air or on the floor, shots of turrets and cars, the Slinger's lumps. Not a cloud that stands, not a blade, not people, not your own side's grenades.
- **Straight away from you.** Shots keep their speed and start their reach anew. A grenade flies 6 m in 0.5 s, off walls too, and **its fuse runs on**.
- **It is yours from then on:** it hurts the one who shot it and his team, passes through yours (a grenade hurts both, as always), and the kill and its pay are yours. An enemy can fling it once more.
- **Charges** are full with each new life. They don't come back by themselves and aren't sold: from step 6d you find more in buildings (owner). They weigh nothing.
- It works while running, carrying a flag, building or healing. Not in a car, not while looking through the scope. It shows an infiltrator for 2 s, as an attack does.

**Who has what** (*default*): frag 20 money (until now 30), smoke 30; 1 kg each; 6 of each at most.

| | Free in each life | | |
|---|---|---|---|
| Rifleman | 3 frags | Engineer | 2 frags |
| Heavy | 2 frags | Infiltrator | 2 frags |
| Medic | 1 frag, 1 smoke | | |

**HUD:** the grenade tile is split into frag and smoke, the medkit tile into medkit and pulse, by the art guide. Nothing grows.

**Bots**
- **Round a corner:** at somebody they saw go there less than 3 s ago, at the place where he would be by then, never knowing. They try a few angles off the walls they see; easy bots don't, normal ones at one chance in four, hard ones at half. They miss by their usual error.
- **At built things in their way:** grenades before bullets; one frag is kept for people. Smoke on a turret they have to pass, on a doorway two or more enemies hold, and behind them when they flee.
- Never with a team-mate or themselves within 3.5 m of where it lands, as far as they see. Out of smoke by the shortest way.
- **Pulse:** only at a projectile they see that would hit them for 40 or more (a grenade, rocket, bolt, or shotgun blast), after their reaction time, at 25, 50 or 75% of the chances by skill.

**Done means (6c)**
1. The same throw lands within 1 cm, always. The three worked examples in the balance doc land as written; of 50 hidden places behind doorways at least 25% can be hit off a wall with 8 degrees to spare (6% before).
2. Times and numbers to break each built thing come from the data and match the table; no gun with bullets breaks a turret in under 20 s; every class has a way with its free grenades to finish off a sensor, harvester or anything unfinished.
3. Nothing behind more than 2 m of smoke is in any message: people, turrets' aims, bots' knowledge, the scope.
4. Nobody at full health dies of one cloud. Two clouds hurt as one.
5. A flung grenade hurts its thrower for 39 or more if pulsed 1.0 s after a throw from 5, 6.5 or 8 m and he stands still; pulsed at 1.4 s it still hurts who pulsed. At 180 ms delay a bullet seen 2 to 5 m away is caught.
6. In 24 bot matches: grenades 20 to 30% of the kills, smoke at most 5% of that; 40 to 60% of the damage to built things by frags; own-side kills under 5%; every turret still makes its engineer's side win a fight more often than without.

**Who makes what:** game-dev all numbers, sight through smoke, the pulse, bots, texts. Artist: as the art guide says, its bench values hold (3.5 m, 10 s, 1 s, 2 m; 3 m all round). cto: cost of sight through clouds; 24 clouds at most, the oldest goes first.
If the art takes longer, the frag's numbers and the damage to built things can go live first.

## Rules: no eyes in the back (step 6c2)

**Owner:** if an enemy is behind you, you don't see him; anyone can sneak up from behind. You see allies behind you, and **if an ally sees an enemy, you do too**. All else here is *default*.
- **You see 220 degrees:** 110 to each side of where you point, the same for every class. So running sideways you still see where you go; the 140 behind you are blind at **every** distance, down to somebody at your back.
- **Your eyes follow the mouse at 460 degrees a second at most** (today's limit for the shimmer); your gun turns at once, as now. Who is straight behind you comes into sight after 0.15 s. Without that limit a jittering mouse would see all round.
- **What counts:** enemy soldiers, creatures, cars, turrets and other built things, harvesters, supplies, bodies, **and enemy shots and grenades**. Turned away from, they stay as last seen, like behind a wall.
  Your own side and its things and shots you always see.
- **The team sees together** (owner): what one living team-mate sees, all of the team see, behind them and behind walls too, as far as it lies within their own screen. Any team size, any distance. Until now everybody saw only for himself.
  - **Eyes are** also the team's automatic turrets (all round, within their reach), whoever sits in its cars and manned turrets, and sensors for the invisible, as now. Not eyes: the dead, and who is aboard.
  - **What a sniper sees through his scope** counts too; it is rarely on anybody else's screen.
  - **A shimmer** only shows to whoever is near enough himself: it is a doubt, not a sighting.
  - **Bots** both share and use it, with their reaction time from when it comes onto their screen. They still can't shoot through walls; they may bank a grenade.
- **The screen:** what nobody of the team sees gets the usual shade. Nobody's view is marked; no line, cone or marker, and the camera stays centred on you.
- **You hear what nobody sees,** with its side and roughly how near, never a picture of it:

| | Walking | Sprinting | Blow, grenade bouncing | Building | Guns, blasts |
|---|---|---|---|---|---|
| Heard within | **3 m** | **10 m** | 12 m, 6 m | 12 m | 20 m |

  So walking is sneaking, and sprinting gives you away 1.4 s before you arrive. No key for it. Invisible men sound the same. Your team's steps are clearly softer, so that a loud one is an enemy's.
- **A hit from behind** shows its direction as now. The pulse also flings what you can't see.
- **Running away** you choose: look ahead, sprint, and only hear them; or point back at them, walk (at full walking speed) and not see the way. The same for the flag carrier, who can't sprint anyway; his escort looks back for him.
- **Scope:** it always sees far off the screen (owner), see [the sniper rifle's scope](#the-sniper-rifles-scope-step-6f). The blind area never shortens it, since he looks where he points. What the team sees within his scoped view he sees too.
- Everybody in a car or manned turret sees 220 degrees round where he points. Landing points and supplies still keep away from anybody's sight all round.
- **A man alone** has only his own eyes. He gets nothing for it (see the sums): he is heard less, lands away from everybody, and picks his fights. His own turret watches his back.
- **Bots** have the same blind area and the same ears. With no enemy in sight they look round for 0.4 s every 3 to 6 s (easy ones 6 to 10), and turn to a hit or a sound after their reaction time. Two who hold a room face different doors.
- **Bug Hunt:** the same, the squad sees together. Creatures come from behind unseen, so they must be heard: each kind has its own steps, within 8 m. Creatures see only their front half already and don't share it beyond the call within 10 m they have. The 4 m they notice behind them become hearing: who is slowed by his load or stands isn't noticed beyond 2 m.

**Done means (6c2):** 1. Nothing of an enemy that nobody of the team sees is in any message, except a sound with one of 8 directions and near or far; test with 16 soldiers turning at random. 2. What a team-mate sees on your screen reaches you in the same update as him. 3. Somebody straight
behind is drawn within 0.35 s of the mouse coming round, at 180 ms. 4. Mouse jitter of any kind shows nobody more than the 460 degrees a second would. 5. In 24 bot matches 10 to 30% of the kills start unseen from behind, and the one attacked wins at least 20% of those fights. 6. Median hold of a flag falls by a quarter at most, and
loners win at least three quarters of what they win now.

**Who makes what:** game-dev sight, ears, bots. Artist: steps walking and sprinting, for soldiers and each creature, low recorded ones. cto: who sees whom is worked out once a step for each team, not for each page; sounds must not give away places.

## Rules: supplies in buildings (step 6d)

- **Ammo, grenades and pulse charges appear at random inside buildings, only there, and never while a building is occupied** (owner). Seldom, but regularly, so that nobody stays without ammo for long.
- **How often** (*default*): one new item on the map every `240 / soldiers` s, drawn between 0.6 and 1.4 times that: about 30 s with 8, 20 with 12, 10 with 24, 7.5 with 32. Bots count as soldiers. It goes to one
  free building at random. Two at most lie in a base, one in an outpost or shed. What nobody takes is gone after 2 minutes, not while somebody is inside.
- **Occupied** is a building with anybody alive inside its outer walls, invisible ones and bots too. A turret or a dead man doesn't count. All occupied or full: it tries again 5 s later.
- **Keystone** counts as one building like the others. It is nearly always fought over, so supplies lie elsewhere: a reason to leave the flag.
- **Where:** on free floor anywhere inside, 2 m from a door at least, never in a wall, on something built, or **in somebody's sight**. So nothing pops up before your eyes, and nothing that appears or doesn't tells you of an invisible enemy.
- **What** (*default*): ammo 60%, frag 20%, smoke 10%, pulse charge 10%. No medkits: he didn't name them.
  Ammo is **two magazines** (a belt, a rocket) for the gun in your hands, or for your other gun if the first is full or an energy gun. Whoever has only energy guns leaves it.
- **Taking:** walk over it. It stays there if you have the most you may carry (2 or 1 charges, 6 grenades, 6 spares) or if it would put you over your weight limit.
- **Seen like anything else:** only in sight, then as last seen. Never on the small map; the page isn't told of what you don't see. What you took appears in your tiles; no message over the play view.
- **Bots** with less than one spare magazine, or no frag, and no enemy in sight, look into the next building they haven't seen for 60 s, and take only what they see there.
- Engineers' packs give three times as much where the fight is, the dropship gives everything for money; a building gives a little, at random, to who dares to go in.

**Done means (6d):** 1. In 24 bot matches living soldiers have no round for their main gun in under 8% of the time (13% by the sums without supplies), for 50 s on average at most. 2. 10,000 items: all on inside floor, none in an occupied building
or in sight. 3. No message tells of an item out of sight. 4. At least 10% of kills happen in buildings other than the flag's. 5. Each building gets its share within a third of the average of its kind, if it is empty as often.

**Who makes what:** game-dev the rule and bots. Artist: four items on the floor (an ammo box, frag, smoke, the cuff), to be told apart from 10 m, each with a low pick-up sound; no glow or ring.

## Rules: bounties (step 6e)

- **A streak of kills puts a bounty on you that grows exponentially; who lands the killing blow gets it all, a huge payout** (owner). The amounts are *default*:

| Kills in this life | 3 | 4 | 5 | 6 | 7 and more |
|---|---|---|---|---|---|
| Bounty | 100 | 200 | 400 | 800 | **1,600**: a full kit at once |

- New money, on top of the 100 for a kill; nobody loses any. Assists pay as always and get nothing of it.
- **It ends with your death.** It stays when you go up to the dropship alive, change class, or leave and come back.
- **For yourself** a streak gives the normal pay, your name in the log, and everybody after you. No extra power.
- Your turret's and your car's kills count for you; a hunted man killed by them pays you. Who dies by himself or by his own side takes the bounty with him.
- **Against feeding:** the same victim counts once in a streak, so 1,600 needs seven different enemies. Kills on your own side never count or pay.
- Bots count like people, as hunters and as hunted. They prefer a hunted man only among those they see.
- **Shown:** the amount beside the name in the score table, and at the name of an enemy you see anyway; the log says "Mara: 5 kills, bounty 400" and who got it. Never his place, nothing new over the play view.
- The lasting score (step 9) counts such a kill like any other; money doesn't count there. Bug Hunt: no bounties.

**Done means (6e):** amounts come from one table; the sum paid in 24 bot matches is 5 to 25% of all kill money, and nobody earns less than before; 1,000 random orders of kill, death, class change, leaving and going up never pay one bounty twice.

## Rules: primary and secondary weapons (step 6f)

- **Every class has a primary and a secondary weapon. The primary is a basic gun, the secondary the special one** (owner). The infiltrator's is a sniper rifle, the rifleman's a shotgun, the heavy's a big cannon, ballistic or energy by what he bought.
  Medic and engineer: healing people and repairing what is built, for now (owner).
- **R** takes the primary, or reloads it if it is in your hands. **Q** the same for the secondary. The wheel changes between them.

| | Primary, in the start kit | Primaries he can buy | Secondary (Q) |
|---|---|---|---|
| **Rifleman** | Assault rifle | Battle rifle 500; plasma rifle 400 + core | **Shotgun** 300 |
| **Heavy** | Machine gun | - | **Cannon:** ballistic, today's rocket launcher, 400; **or energy, new,** 300 + core |
| **Medic** | Submachine gun | Assault rifle 250 (new for him); plasma carbine 200 + core | **Heal tool**, free |
| **Engineer** | Submachine gun | Assault rifle 250 (new for him); plasma carbine 200 + core | **Build and repair tool**, free |
| **Infiltrator** | Submachine gun | Plasma carbine 200 + core | **Plasma sniper** 300 (until now 400) + core |

All but the owner's words above is *default*:
- **Special from the first minute:** the slot is empty until you buy, but the 400 you start with pays any of them, core (100) included. "Ready to go" offers two first sets: the special weapon, or armour; the other follows after about 2 minutes.
- **One gun in each slot.** A new one puts the old one into your locker aboard; you can take it again or sell it. Everybody keeps the choice between ammo and energy.
- **The pistol is no weapon of choice any more, but the reserve:** when your primary has no round left, R draws it. Endless, 1 kg, no slot.
- **Heavy:** the machine gun stays his primary: free as today, and without it he would be the weakest at the start. The **ballistic cannon** is for cars, turrets and barricades. The **energy cannon** is for rooms: a fat, slow ball of plasma, no ammo.
  Hold the button for 0.6 s with a growing low hum, then it goes off; he can't sprint meanwhile. From 4 m on, who sees it can step aside, but not if a wall is right behind him. The pulse sends it back.
- **Medic and engineer:** with the tool in hand (Q) the mouse button heals, repairs or builds what you point at, at today's reach and speed. **E does the same as now** and takes the tool out and away by itself. So no key loses its meaning.
- **The infiltrator** strikes hand to hand like everybody, see below. He may carry 26 kg instead of 22, so that the sniper doesn't cost him his primary.
- **What goes:** the infiltrator's own blade with its 85 damage from behind (owner); the shotgun for medic, engineer and infiltrator; the submachine gun for rifleman and heavy; a second primary on you. Purchases only last one match, so nobody loses anything he has.
- **Bots:** two in three take the special weapon first. Shotgun within 6 m, cannon at built things, cars and two or more people together, sniper at people standing still beyond 12 m, tool when nobody is in sight.
- **Supplies, packs and bought ammo** fill the gun in your hands; with a tool, an energy gun or a full one there, the other.

### The sniper rifle's scope (step 6f)

**Owner:** anyone with a sniper rifle can see far off his screen with the scope, up to **3 screens** away. It belongs to the rifle, not to the class. All else here is *default*.
- **3 screens are 117 m, the same in every direction** (3 times a screen's width of 39 m). By height it would be 60 m to the north and worth half.
- **The cursor pushes the view:** near an edge of the screen it moves that way, up to 40 m a second, in the middle it stands still and you aim with it. So you can aim to the pixel at any distance, and search sideways too. 117 m take 3 s. T brings you back at once.
  Until now the cursor's place set the distance: over 117 m one pixel would be a quarter of a metre.
- **The shot reaches as far as you see.** Through the scope the bolt flies at **26 m/s** (13 without, as now): 0.8 s for 20 m, 1.3 for 35, 4.5 for 117.
  Somebody who strafes from 16 m on isn't hit; who stands still is; who walks straight on can be led.
- **Who is hit** loses 85 less his armour, so nobody at full health dies of one, and the next comes after 2.5 s. He feels the direction, as with every hit, and hears nothing of the gun beyond 20 m. If he looks that way, he sees the bolt for 0.75 s: just enough to step aside.
- **As now:** 0.6 s of aiming before each shot; he can't move or be invisible, sees nothing within 10 m, and walls block. So does smoke. Shooting shows him.
- **Ships with 6f** on today's map: walls end most lines there at 35 m, and the rule is the same later. If the cto's limit for what a page gets needs more time, 6f goes without waiting for it, and the scope follows by itself.
- **Bots** use it up to 40, 60 or 80 m by skill, at people standing still whom they see in the view.

**Hand to hand** (owner: every class has the same, with the same damage, and nobody a special blade; in a 135 degree cone before him, mostly facing is enough)
- **Right mouse button**, for every class. The scope of the sniper, until now on that button too, is on T alone. No other key changes.
- It hits **the nearest enemy** within **1.5 m** (from your middle to his edge), up to 67.5 degrees to each side, in your sight. A wall or a closed barricade between stops it.
- **50 damage** (armour helps), from any side, **0.4 s after the press**, where you face then; the next after 1 s. The arm goes back visibly first, and the blow is heard within 12 m. Who is already moving away escapes the first one, everybody can answer the second.
  It takes three blows for anybody in a vest or combat armour, four for plate or a heavy, two for an infiltrator without armour. All use the same knife, the one the infiltrator has today (*default*).
- **When:** the gun is empty or reloading, somebody comes round a door, or he has one hit left. A reload goes on meanwhile. It beats the pistol; a loaded gun beats it.
- Works with a flag, with heavy minerals and with a tool in hand; building stops for it. Not from a seat, through the scope or aboard. It counts as firing for going up (7b). It can't be flung by the pulse. Never hurts your own side.
- **Built things** take a quarter, as from bullets; unfinished ones all of it: one blow, a car's frame three. Creatures take all of it.
- **The infiltrator: every attack shows him for 2 s** (owner), a strike from behind too; being hit for 1 s. He lives from getting there: the fastest legs, and unseen from the front as well. His way: a strike from behind, then the gun in his hand.
  Invisibility costs 8 energy a second on the move instead of 10: 12.5 s instead of 10.
- **Bots** strike within 1.3 m after their reaction time, at 50, 70 or 85% of the chances by skill, and when empty they go for it if the enemy is within 4 m.

**Done means (6f):** 0. Hand to hand makes 3 to 12% of the kills; any attack of an invisible man shows him to all who can see the place, in the same step; infiltrators make at least 1.2 kills a minute alive, as before. 1. Every class has its secondary in use within 60 s of its first drop, if it is bought. 2. No order of buying and changing puts two guns into one slot. 3. Every pair with its start armour is at most at the weight limit. 4. In 24 bot matches:
primaries 40 to 55% of the kills, secondaries 20 to 35%, no gun over 35%, shotgun at most 25%, sniper at least 2%. 5. The energy cannon misses a strafing man beyond 4 m in the open.
6. Through the scope you see and hit a standing target at 117 m on an empty test map, in all 8 directions; a strafing one at 20 m and more is never hit in 1,000 shots aimed at where he is.

**Who makes what:** game-dev slots, prices, hand to hand, cannon, bots, shop in two headings "Primary" and "Secondary". Artist: **one new gun**, the energy cannon, carried at the hip (the shoulder is the rocket launcher's), clearly bigger than any rifle, its ball and sound (low, heavy, recorded); for hand to hand one wide cut with the same knife for every class, arm back 0.4 s first, and a dull recorded thud; everything else exists. Until it is there the heavy's choice is the ballistic one alone.

## Rules: the dropship (steps 7b and 7c)

Owner's words: [Owner answers](#owner-answers), 2027-01-02. Only the lines marked (owner) are his. Numbers and sums: balance doc, "Dropship and minerals".
Until 7b is live, the four safe areas below stay as they are.

- **One neutral place outside the play area** where all players and bots start, and where they go when they die (owner). All teams share it. Nobody can
  be hurt: no shot, blade, grenade, building or invisibility works there (*default*). You arrive with full health.
- **Only there** you change class and buy or sell (owner). The shop and class popovers stay as they are (*default*).
- **A big glowing white pit in the middle is the teleporter** (owner). You walk into it yourself. After a death it takes you from 10 s after you died;
  the status box counts. At the start of a match it takes you at once. You may stay aboard as long as you like (*default*).
- **It puts you at a random point on the map, close to the centre but not near other players** (owner). The rule (*default*):
  1. The map has about 150 landing points: open ground, no base, no road, 30 to 75 m from the centre (20 to 48 on today's map).
  2. Out go those with a living enemy within 50 m, an enemy turret within 20 m or in its sight, a flag within 30 m, a mineral place within 20 m, or in sight of an enemy.
     An invisible enemy and the people in a car count like any other.
  3. One of the rest at random: a point at 30 m is twice as likely as one at 75 m, and one within 60 m of a living team-mate three times as likely.
  4. Fewer than 6 left: the 50 m become 45, 40 and so on down to 25. Still none: the point furthest from every enemy.
- **Fair:** the same for bots. The page is never told why it was this point, nor that the distance had to shrink. All you can conclude is what the public rule says.
- **Team-mates** who walk in within 10 s of each other land together, within 6 m (*default*). Otherwise each lands alone, sooner near his team than not.
- **You can go back up alive, but not in combat: not within 15 s of taking damage or firing** (owner). How (*default*):
  - Press **U** and stand still for 5 s. Moving, harm or firing breaks it off. Within 12 m a low hum is heard, and you are visible: who is hunted but not hit yet can still be caught.
  - **Firing** is any gun, the blade, a grenade, the pulse, a car's or turret's gun you man. Your automatic turret's shots and a cloud you threw longer ago don't count. Smoke that hurts you is harm.
  - Not with a flag, and not from a car or a turret's seat. Over the weight limit is fine. An invisible infiltrator becomes visible.
  - **Picked-up minerals stay on the ground** where you stood: the ship is no bank.
  - The status box says why not: "Dropship in 11 s", "Not with a flag". With an empty gun it says "U: to the dropship". No new box.
  - Aboard you get your health back. **What comes free comes only after a death:** no new grenades, medkits, charges, minerals or standard spares. The pit takes you 10 s after you came up, as after a death.
    So a trip costs 15 s and your place on the map: no short cut, no healing in a fight.
  - Bots go up by the same rule when they are out of ammo and see nobody, or can pay the next thing on their list (once in 2 minutes at most).
- **Selling gives half the price back** (owner). Only what you paid for can be sold: never the start kit, what comes free, the loose rounds in a gun or ammo from a pack.
  You can still leave a gun or armour aboard and take it again later; single grenades, medkits and magazines are sold instead of left (*default*).
- **Ammo bought by itself** stays: when you walk into the pit, up to the standard, from the money you have left (*default*).
- **What goes:** the four safe areas, their healing, keys 1 to 4, the distances that turrets, barricades and sensors kept from them, and the flag rules about them.
  Landing points move with the fight, so nobody can wait at a known exit. In the field only medics and medkits heal.
- **The calm first minute** (owner: "should probably not lead to combat"): a goal. It holds for who doesn't walk to the flag or to minerals; those are where people
  meet. Today's map is too small for it: see [the larger map](#the-larger-map-step-7c).

**The first 20 seconds:** 0 s aboard, everybody around the pit; the status box says "B: shop. Then walk into the light". 3 to 6 s: one click buys the first set.
6 to 8 s: into the pit, your squad beside you. 8 s: outside, nobody near; the small map shows the flag and the mineral places. By 15 to 20 s an engineer stands at minerals (from 7c), the others with him or on the way to the centre.

## Rules: minerals (step 7c)

- **Engineers need minerals for everything they build** (owner). Turrets, barricades and sensors are no longer sold for money, a car no longer costs money, and the free gun turret goes (*default*).
- **Scarce, in a handful of places, highly sought** (owner): **five places** (*default*). Everybody sees on the small map where they are, never how much is there.

**The harvester** (owner: a device the engineer places on them; it harvests over time; the player comes by to pick up)
- Every engineer has one, for nothing, 1 kg (*default*). T puts it on a place, E builds it in 3 s. One on a place, one standing for each engineer, two for a team.
- It makes one mineral every `180 / soldiers` s, between 6 and 15: 4 a minute with 12 soldiers, 8 with 24. It holds 12 and then stops. Without a harvester there is nothing to take.
- **Anybody can empty it, enemies too** (*default*), so it wants a guard; a turret may stand beside it. Each mineral taken out of a harvester pays 4 money, whoever takes it.
- **An enemy's harvester** keeps you off that place. Steal from it or break it: 80 health, one frag. What it held falls down beside it.
- Its engineer dies: it goes on. He can take it up again himself (E, 2 s) to use it elsewhere. Broken: he brings a new one on his next drop. He changes class or leaves: it stands 60 s, as everything he built.

**Carrying** (owner: they weigh something; for something big you are slower; you can drop some)
- One mineral weighs 1 kg. Anybody can carry, 16 at most (*default*). Over your limit you slow down as with everything else; no extra rule. Enemies see that somebody carries a bag, never how much.
- **Z, held,** takes them, four a second, from a harvester or the ground. Never by itself, so nobody is slowed by surprise. **N** drops four; they lie there 2 minutes for anyone.
- **When you die, all you picked up falls there.** What an engineer brought himself doesn't, and can't be dropped.
- So minerals can be passed on, and a big load can be moved in piles: for a car, put them down at the workshop and take all 16 up there.

**Building** (owner: hold the full cost; fast, but not at once; you can walk away; unfinished is easy to destroy and loses no progress)
- **The engineer himself must hold the full cost.** It is taken when he puts the thing down, all at once (*default*). Team-mates help by dropping theirs for him.
- **An engineer brings 4 on his first drop of the match and 2 after each death** (*default*): a gun turret at once, later two barricades or a sensor.
- **Unfinished** it keeps its progress for good and has **40 health** whatever the progress (a car 150). Bullets do full damage to it: a rifle needs 0.6 s, for a car 3 s; one frag, for a car two. Finished, it gets its full health at once.
- Any engineer of the team goes on with it; a second one makes it 1.6 times as fast. A car's frame may be finished by whoever holds the workshop, enemies included, as until now.
- Nothing comes back: you can't tear things down, and what breaks is gone, finished or not (*default*).

| | Minerals = kg | Seconds to build (today) | His speed with that load: first set / with a shotgun too |
|---|---|---|---|
| Harvester | 0 (1 kg) | 3 | full |
| Barricade | 1 | 3 (3) | full |
| Sensor | 2 | 5 (5) | full |
| Ammo pack | 3 | 5 | full |
| Gun turret | 4 | 8 (8) | full |
| Rocket turret | 5 | 12 (12) | full |
| Manned turret | 5 | 12 | full |
| **Armoured car** | **16** | **60** (45), two engineers 37 (28) | **36% / 20%** |

- **Ammo pack** (owner): it holds **6 magazines**; a belt, a rocket or a grenade counts as two. His team stands within 2 m, not shooting, and gets one magazine a second up to what it starts a life with. Enemies can't use
  it, but can break it (80 health). Two for each engineer, four for a team; empty ones vanish. The engineer gets 5 money for each magazine a team-mate takes.
- **Ammo is limited** (owner): you carry what you brought, 6 spare magazines at most (4 belts, 6 rockets). After that: a pack, the pistol, or the next life.

## Rules: vehicles and turrets

**Vehicles are built on the map by players; they never just appear** (owner). Which vehicles and how they are built is
our *proposal*:

1. **Workshop:** some bases have one. Any engineer who gets there can use it, so a team has to hold
   the base to keep it.
2. **Start:** an engineer picks a vehicle at the workshop and pays for it with match money. Teammates can chip in. **From step 7c** he must hold its 16 minerals himself and it costs no
   money; building takes 60 s. See Rules: minerals.
3. **Build:** a frame appears in the bay and the vehicle takes shape in visible stages, about 45 seconds of work for
   one engineer. It only moves forward while an engineer is working on it; a second engineer makes it faster.
4. **Risk:** everyone nearby can see and hear it. Enemies can shoot the unfinished vehicle to pieces, or take the base
   and finish it for themselves.
5. **Done:** it stands in the bay until someone drives it out. One vehicle per workshop bay at a time.

- **First vehicle: an armoured car** with a driver's seat and a gunner's seat. The gunner turns the gun on top in any
  direction. One person can drive or shoot, not both at once.
- **Any class can drive or shoot**, and an empty vehicle can be taken by anyone, enemies included.
- Vehicles can't enter the halls: doorways have a raised sill, only the workshop gate is open (*default*).
- Engineers repair it. Heavies and rocket turrets are the answer to it. When it is destroyed, those inside die.
- **Turrets**, also built by engineers in visible stages: a machine gun against soldiers, a rocket turret against vehicles.
- Seats, building and workshops are made so that a tank, a bike and others can be added later.

## Rules: health and dying

- At zero health you are **dead at once**. There is no downed state and no reviving.
- You come back after **about 10 seconds**, in a safe area (*default*), and can change class and shop while you wait
  (*default*). From step 7b: see Rules: the dropship.
- You keep your money and bought gear when you die; ammo and grenades you used stay used. The start kit's grenades and
  medkits come back free (*default*), ammo doesn't.
- About 2 to 3 seconds of steady hits kill a rifleman (*default*), so there is time to dodge, fall back or be healed.
- Health doesn't come back on its own in a fight. A medic is the quick way; the safe area also heals (*default*).

## Rules: moving and shooting

- **The mouse aims**, and your soldier faces the cursor.
- **A and D strafe**: sideways to the way you face. W goes forward, S goes back (*default*: all four follow your facing,
  not the screen).
- **Strafing is the main way to dodge.** So bullets must be slow enough to see and sidestep at normal fighting range,
  and a soldier must change strafe direction fast enough for it to work. Both numbers are set together, by formula.
- **A small amount of momentum:** let go of the keys and you slow to a stop over about 1 second. Pressing the
  opposite key turns you round sooner than that (*default*).
- **Bullets travel and bounce off walls.** Each weapon says how many times (*default*). Grenades go over low cover.
- **Energy bar:** sprinting and special gear drain it, and it refills when you don't (*default*). Ordinary strafing
  costs nothing, so dodging is always possible (*default*).

## Rules: money and score

- **Money and gear last one match.** Everyone starts with the same basic kit for their class.
- You earn money for kills, taking and holding flags, healing, building and repairing (*default*). It buys weapons,
  armour, ammo, consumables and turret parts in the shop, and all of it has weight (see Rules: carried weight).
- **Your score is kept for good**, added up over all your matches. It shows experience and **never makes you stronger**.
- Everyone can see it: next to your name on the scoreboard, and when you ask to join a team (*default*).
- Score comes from the same deeds as money, so medics and engineers earn it too, plus a bonus for winning (*default*).
  It never goes down (*default*). Leaving early keeps what you earned (*default*).
- Kills and heals on bots count for less than on people, so nobody builds a score in an empty match (*default*).

## Rules: classes

| Class | Job |
|---|---|
| Rifleman | the all-rounder, and the best choice when playing alone |
| Heavy | slow and armoured; big guns and rockets against turrets and vehicles |
| Medic | heals living teammates; can't bring back the dead |
| Engineer | builds and repairs turrets, sensors, barricades and vehicles, which is how a base gets held |
| Infiltrator | turns invisible; attacks from behind unseen, or snipes with a plasma weapon from very far away |
| Jump trooper (later) | hops over walls |

- You can change class each time you respawn (*default*). No limit on how many of one class a team has (*default*).
- **Every class must be playable alone**, since playing alone is a normal way to play. A medic can heal themselves, more
  slowly than a teammate (*default*).

## Rules: players and teams

- **Up to about 50 people in one match**, on any number of teams. There are no two sides.
- **A team is 1 to about 10 people**, and teams needn't be equal. Playing alone is a normal way to play.
- Everyone outside your team is an enemy (*default*).
- **Teams are made inside the match** (*default*): start one, ask to join one, or leave one. Friends who come from the
  launcher together start on the same team.
- **People join and leave at any time** during the match (*default*).
- **Bases belong to the map, not to a team** (*default*, follows from having no sides): flags start in some of them, and
  anyone can fortify a base they have taken. There are four safe areas where nobody can be
  shot; you pick one each time you come back.
- **Bots** (*default*): the host picks how many; they form teams of their own, and make room when people join.
- **Version 1 promises 32 people plus 16 bots** (measured 2027-01-02 on a Pi 5, everyone in one fight: 39% of one core, all limits
  kept in 3 runs of 3). About 50 stays the goal: 50 took 53%, but one send in one run was 0.7 ms over its limit, and turrets, cars,
  grenades and the shop still have to fit. Measured again at step 7, then decided. Technical requirements, Verdict, has the table.
- Changing teams has a 60 s wait and drops a carried flag (*default*). Team-mates' shots don't hurt (*default*).
- Enemies don't block each other's way, so a bump never gives an infiltrator away (*default*).

## Rules: carrying a flag

- Touch a flag to pick it up, and take it anywhere (owner). Your team **has** it while one of you carries it.
- **The count runs while your team has every flag, even on the move** (owner). There is no need to bring it to a base;
  a base is simply a good place to defend the carrier.
- **It drops where the carrier dies** (owner), or leaves the match. Anyone can pick it up at once (*default*).
- While it lies on the ground the count pauses. It goes on if the same team picks it up again and starts over when
  another team does (*default*).
- So that running away isn't the best plan (all *default*):
  - everyone sees where each flag is on the map, carried or not;
  - a carrier can't ride in a vehicle or turn invisible;
  - a flag can't be taken into a safe area;
  - the carrier can't sprint and is a little slower than most soldiers.
- The carrier can still shoot, and the flag weighs nothing (*default*).

## Rules: ballistic and energy weapons

Owner 2027-01-02. Built as step 6b, with the plasma rifle and the plasma carbine.

- **Ballistic** (rifles, submachine gun, shotgun, machine gun, rockets): uses ammo that you buy. Ammo has a price and a weight.
- **Energy** (plasma): no ammo, ever. It only works while you carry an **energy core**, which takes up weight. One core
  serves every energy weapon you carry (*default*).
- So ballistic costs money again and again, and energy costs carrying capacity all the time.
- This replaces the free magazines on coming back and in a safe area. The start kit brings its first magazines once, at the start of the
  match (*default*). The pistol stays endless, so nobody is ever without a gun (*default*).
- Numbers: balance doc, "Ballistic and energy weapons". Apart from the core's weight, only a charge that refills for nothing limits an energy weapon.

## Rules: carried weight

- Everything you buy and carry has a weight in kg: weapons, armour, ammo, grenades, consumables and turret parts.
- **Each class has its own limit** (owner). The heavy's is the highest and the infiltrator's the lowest (*default*).
- **Up to the limit** you move at full speed for your class (*default*).
- **Over the limit** you move considerably slower (owner): half speed as soon as you pass it, and slower the more you
  add (*default*). Strafing slows just as much, so an overloaded soldier can hardly dodge (*default*).
- **Too far over** you can't move at all (owner): from 50% over the limit (*default*). You can still aim, shoot and
  drop things (*default*).
- Using up ammo and consumables makes you lighter, and in a safe area you can leave anything behind (*default*). You only get heavier in the shop, so nobody gets stuck out in the field.
- The HUD always shows your weight and limit. The shop shows what you would weigh before you buy, and warns when that
  would slow or stop you, but lets you buy it (*default*).
- Changing to a class with a lower limit keeps your gear, so you may need to leave some behind (*default*).

## Rules: winning (first map)

- **The number of flags is a setting** when the match is created, **1 by default** (owner). It goes up to 5 (*default*,
  the number in the owner's screenshot 5).
- A team that holds **all of them** for a set time wins at once. With 1 flag: take it and keep it.
- The map has 5 bases whatever the setting (*default*). With 1 flag it always starts in the most central base; more flags
  start in the other bases in a fixed order.
- The set time is `30 + 3 x members` s: 33 s alone, 60 s for a team of 10, counting the team's largest size in the last 5 minutes (*default*, tuned later). The flag can first be taken after 20 s, with the shop too (*default*; why: open decision 12). **With the larger map (7c):** `50 + 3 x members` s (53 s alone, 80 s for ten), and the flag opens after 60 s, because the dead need longer to come back and the first minute then has something in it. Dropping or losing a flag: see Rules: carrying a
  flag.
- The HUD shows everyone the count and which team it is for as soon as it starts (*default*).
- After **20 minutes** the match ends. Whoever has more flags wins (with 1 flag, whoever has it), counting only flags held for
  at least 10 s, so a last-second grab can't undo the match (*default*); if equal, whoever held flags longest in total;
  if still equal, a draw (*default*).
- The flag unlocks 20 s into the match: enough to buy the ready-made set with one click and walk to the centre (*default*).
- Other maps can have their own way to win.

## Rules: maps and modes

- **The map decides the mode.** Whoever creates the game picks a map, and the map brings its mode, teams and objective.
  There is no separate mode setting (*default*).
- **First: the Twin Peaks kind.** Any number of teams fight over the flags and the bases around them (see Rules: winning).
- **Later, each as its own map:** squad against squad on foot (Skirmish), big vehicle battles (Mechanized Skirmish),
  co-op against aliens (Bug Hunt), boarding ships (Fleet). **Bug Hunt is second** (owner); the rest is not decided. The selector lists only maps that can be
  played (*default*).
- **One set of soldiers, weapons and vehicles** shared by all modes (*default*). So the first version must not build
  flags or team rules into the soldier rules: those belong to the map's mode.
- **Our own map names and layouts**; the Infantry zone names are only used in this doc.
- Capture the Flag already exists here, so base building, turrets and classes have to carry this mode, not the flag alone.

## First map: Cinder Basin

Made by `arcade/tools/siege_map_basin.py`; `python -m arcade.tools.siege_map_check cinder-basin <folder>` prints its numbers and draws it.
Every number below is computed and held by `test_siege_basin.py`; nothing was played. Names, layout and numbers are ours (*default*).

| Flag | Base | What it is for | Plan and landmark | Floor |
|---|---|---|---|---|
| 1 | **Keystone**, centre, 34 x 28 m | the largest, and the flag's home. Hold its hall, or break in from five sides | a hall with four rooms round it; the flag stands between the **two slabs of the vault** | grey hall, olive rooms north and south, rust rooms at the sides |
| 2 | **The Cistern**, west, 24 x 20 | a workshop: take it to build a car. Six ways into the hall, so it takes a team to keep | the car's bay beside one hall round the **tank block** | olive |
| 3 | **The Dynamo**, east, 22 x 20 | the other workshop | the bay beside a horseshoe hall round the **generator wall** | rust |
| 4 | **Signal House**, north, 26 x 20 | the open one: quick to raid, hard to close | an **H**: two long wings, the flag in the bar between two yards | olive wings, grey bar |
| 5 | **The Stacks**, south, 24 x 20 | fighting between shelves, short sight lines | one store with **three long stacks** | grey and rust |

- **Getting in:** 4 to 6 ways into every base and 5 or 6 into every flag's room, all 4 m. Wherever two turrets stand, at least one way in stays
  open, and a start rifle can hit each turret from outside its reach.
- **From each of the four safe areas** to Keystone's flag: 49.9 to 50.3 m, 6.6 s for a rifleman. To the nearest workshop base 3.8 to 4.4 s, to the
  nearest other base 3.8 to 4.8 s. Each has three ways out, and one enemy with a rifle covers at most one of them.
- **Open ground:** cover at most 6 m away, a doorway or a safe area at most 3.5 s. Roads 4 m wide for the car go round Keystone and through both workshops, and into no hall.
- **Snipers** get lines of 35 m; on the larger map also two to four of 60 to 90 m in different directions, with cover every 8 m along them, and never over a landing point or a mineral place. Whoever they see from 20 m or more is out of sight again within 8.1 m, 1 s of sprinting; the bolt alone needs 1.5 s.
- **Doorways in walls that run north to south:** the first wall cell south of the doorstep is only a **kerb**, 0.3 m high: it stops feet and wheels, not
  sight or shots. A full wall there would hide whoever stands in the doorway. The map test refuses a map without it.
- The layout the engine is tested on, Twin Ridge, stays in the code and is never offered.

### Rules: plans and the build list (step 7c)

- **Engineers buy plans at the dropship; a plan lets them build that thing. Without plans they build only the basics, like ammo and barricades** (owner). Money buys the plan once, minerals pay for each thing.

| Free (*default*) | Plan (*default*) | Price |
|---|---|---|
| ammo pack, barricade, harvester | Gun turret | 100 |
| | Sensor | 100 |
| | Manned turret | 150 |
| | Rocket turret | 200 |
| | Armoured car | 600 |

- **Yours for the whole match**, also after death and in another class and back. No weight. Sells for half; what stands stays (*default*).
- **Starting a thing needs the plan, going on with it doesn't:** any engineer of the team can help or finish.
- **First minute:** "Ready to go" is combat armour and the gun turret plan: 400, all he has at the start. Sensor, manned turret or shotgun after 1 to 2 minutes, all five plans (1,150) after about 7. Turrets cost no money each after that, so he has more left than today.
- **Plans come with 7c, not 7b:** until then turret parts are sold and the free turret comes with each drop, as now. Otherwise the shop, the sets and the bots would be changed twice. With 7c turret parts and the free turret go.
- Bots buy the gun turret plan first, then the sensor after they met an infiltrator, the car, the rocket turret once they saw a car.
- **Bug Hunt:** the same plans and prices. Its engineer has his turret plan before he lands, and the mineral place 20 m from the camp feeds him. The car's plan is the squad's big purchase.

**One key, one list** (owner: possibly 100 things, without a slot or a key for each)
- **T opens the list** right above the bottom bar, at its left end, like the shop: 6 pictures in a row, 3 rows, then it scrolls. Nothing of the HUD moves or grows. It is there only while open, and you can walk on with WASD.
- **T again builds the last thing once more.** So "T T" is a second barricade in half a second. The list always opens with that one chosen.
- **Order:** first a row with the six you used last, then groups, each with its heading: Supplies, Cover, Turrets, Sensors, Vehicles; cheapest first inside. Places never move, so the hand learns them.
- **An entry** shows picture, name, minerals "4" (also its weight) and seconds "8 s". Not enough minerals: dark, with "2 of 4". Limit reached: dark, "2 of 2". Not here (no workshop, no room): the status box says why. Plans you don't have aren't in it; the shop shows them.
- **Picking:** click it, or wheel or arrow keys and then T. It is put down before you at once, as today; **E goes on building**. Escape, a shot or damage closes the list, so you never stand there blind.
- **Keys:** X (change what T builds) goes with 7c, and the workshop no longer needs a key of its own; V only gets you in and out of a seat. Neither gets a new meaning before two more releases. Keys 1 to 4, free since 7b, stay empty too.

## Rules: automatic and manned turrets (step 7c)

Owner: automatic turrets fight enemies within range and line of sight, with unlimited ammo. Player-controlled ones are "basically vehicles that cannot move": you control only direction and trigger, and their ammo is limited.
- **Automatic:** today's gun and rocket turrets, unchanged. They hold a place while nobody is there.
- **Manned** (*default*: one kind to begin with, the heavy gun):

| | Manned turret | Gun turret, automatic | Assault rifle |
|---|---|---|---|
| Damage a second, reach | **72, 14 m** | 40, 10 m | 50, 12 m |
| Shots | 120, 20 s of fire | no limit | 30, and spares |
| Turns | 90 degrees a second, all round | at once | at once |
| Protection | a shield over the front third: shots there hit the turret, 300 health. **From the sides and behind they hit you** | 250 health | you can dodge |

- **Seat:** V in and out, 0.5 s, anybody of any class, **enemies too** when it is empty. You see as far as on foot. No grenades, pulse, flag or going up from the seat. You can still use a medkit.
- **Ammo:** R puts in one of your own spare magazines for 30 shots (a belt fills it). Beside an ammo pack it takes one magazine a second. Empty: the gun hangs down and the status box says "Empty: R loads your magazine, 30 shots".
- **How to beat it:** run round it, within 2.8 m you are faster than it turns; a frag behind the shield (60 to the gunner, double to the turret; three break it); two rockets; smoke, which blinds the gunner like anyone. Destroyed: the gunner stands there unhurt.
- **Automatic ones in smoke** see 2 m like everybody, and keep firing for no longer than they see.
- It counts with the automatic turrets: 2 for an engineer, 4 for a team, the same distances. Bullets do a quarter to it, as to all that is built. It works for who left it until 60 s after its engineer is gone.
- **Bots** man one that stands within 10 m of where they fight or guard anyway, shoot only at what they see, and get out when somebody is behind them, smoke lies on them or it is empty. They never take it before a person within 5 m, and get out if a team-mate asks with V.

## The larger map (step 7c)

**The map has to grow: 200 x 200 m instead of 100 x 100** (*default*). On today's map 12 soldiers in teams of three meet an enemy within gun range after about 18 s, 24 after 8 s,
even if nobody looks for a fight. At 200 m it is about 67 and 30 s. A full minute for 24 would take 290 m, and for 24 loners 470 m; that would be empty.

| For the level-designer | |
|---|---|
| Size | 200 x 200, landscape outside as now |
| Bases | the same five plans. Keystone stays in the centre; the outer four move from 36 to 60 m from it: 14 s on foot, about 9 s by car |
| Mineral places | five, 35 to 65 m from the centre, at least 45 m apart and 15 m from any base's door, never on a road. Low rocks on two sides, two ways off |
| Landing points | about 150, 30 to 75 m from the centre, at least 20 m from a mineral place, 4 m from roads; cover within 6 m of each |
| Never empty | from any landing point a mineral place or a base within 40 m; cover at most 6 m away everywhere; landmarks, so that each side is known without text |
| Safe areas | none. Their yards go |
| **No symmetry** (owner) | no mirrored or turned copies. Balanced all the same: no side has all of one thing |
| Nothing else | no loot outside: supplies lie only in buildings (6d). Minerals, the way to the flag and building fill the first minute |

### The larger map as built (7c, 2027-01-02)

- `python -m arcade.tools.siege_map_large` makes it: id `cinder-basin-200`, in `siege_map.COMING`, so no lobby offers it until 7c. Today's 100 m map is untouched. `test_siege_large.py` holds the designer's limits.
- **For 7b and 7c:** `SiegeMap.minerals` (five cells, also named "mineral 1" to "mineral 5"), `starts` (the 150 landing points, `has_safe` is false), `workshop` in the bases west and east.
- **Places:** Keystone at (106, 96), the Cistern north-west, Signal House north, the Dynamo south-east, the Stacks south, the Warren (a maze of walls with a mineral place inside) west, nine small buildings, 13 ruins. Every building has 3 ways in or more.
- **No symmetry:** turned or mirrored, every large place, workshop and mineral place is over 20 m from the nearest of its kind.
  Keystone inside: west a long hall, north a gallery, north-east a store, east a hall, south a gallery and the annex; the vault is an L, its two slabs staggered. From just outside any of its doors the flag is 2.8 to 3.8 s away.
  Two turrets hold four of the vault's five doorways (one in the north or west of the vault or behind the middle slab, one in its east arm). `Check.banked`: every spot for a turret there can be hurt by a grenade off a wall, thrown from outside the vault and out of its sight. Signal House has wings of different lengths, the Warren an outline of its own.
- **Roads:** three dirt roads, `roads` in the file (`SiegeMap.roads`), 4 m wide and clear of stones; they run through the Toll Gate and the eastern workshop. `siegeRoad.ts` paints them in the ground's own shader (pale dust, two wheel lines) at no triangles, and the small map shows them. No rule knows them.
- **Snipers:** three lanes of 81, 63 and 70 m, 55 degrees or more apart. At most 30 m2 beyond 60 m see a mineral place, and there is always a way in with 2 m or less in such a sniper's sight. The flag is not seen from beyond 60 m.
- **Cost:** 204,160 triangles, 26,411 in the worst view, 43 KB. First direction for a bot 0.03 s, worst of 150 0.07 s; sixteen at once 0.27 s, worst 0.40 s. In five bot matches nobody stood still for 3 s.
- **Until 7c** tests play it with six small safe areas on landing points (`siege_ways_check.with_yards`): the engine still needs safe areas to let anybody in.

## House rules that already apply

- **Bots** see only what a player in that seat would see, and never take over a person's decisions.
- **Screen:** the shared HUD at its fixed size, a view that fills the screen, messages in the HUD and never over the
  play area, buying in a separate shop popover.
- **Camera** keeps your soldier centred (except in the sniper's scope); the world's edge never shows.
- **Keys:** WASD is movement only.
- **Fog** shows things as you last saw them.
- **Art and sound:** styled, licensed art from the first playable build, and recorded sounds only.
- **Launcher:** settings and rejoining work as in the other arcade games.

## Open decisions (owner)

None of these holds up the first steps.

| # | Decision | What we do until then | Needed by |
|---|---|---|---|
| 1 | **Should small teams need less time with the flag?** With 60 s for all, someone alone wins about 1 match in 200 to 300 against teams of 10 (by formula, with assumed hold times). `30 + 3 x members` seconds makes that about 1 in 40 to 60 | **Taken 2027-01-02, owner away: `30 + 3 x members` s** (33 s alone, 60 s for a team of 10), by the team's largest size in the last 5 minutes. He can turn it back | step 3 |
| 2 | **Sign-in for the lasting score.** A score needs an account; Discord sign-in is switched off and needs a Discord application that only the owner can make | the page says the score lasts one visit | step 9 |
| 3 | **How many bots?** | taken 2027-01-02: bots fill up to 12 soldiers, in their own teams of 2 or 3, never in yours; the host picks 0 to 24 and how good they are (easy, normal, hard) | when he has played |
| 4 | **Lobby:** 4 squads of 3 for 12 people; with 20 or more we need more squads | as it is; who joins a running match plays alone | step 8 |
| 5 | **Ammo** | **changed by the owner 2027-01-02: ballistic ammo is bought, see Rules: ballistic and energy weapons** (built in step 6b). The pistol never runs out. Every gun brings its standard spares once in a match | when he has played |
| 6 | **Safe areas** | until 7b: nobody shoots in or out, you heal 25 a second, and keys 1 to 4 pick where you come back. **Then replaced by the owner's dropship** | settled |
| 7 | **Sprint** | straight ahead only, 35% faster, 5 s of energy, no shooting, not with the flag | when he has played |
| 8 | **Somebody's connection drops** | the soldier stands still for 10 s and is then gone; whoever comes back gets the same team and score; nobody else, bots included, gets into that team meanwhile | when he has played |
| 9 | **Several flags:** with one flag each, a team of 3 could never hold 4 or 5 | taken 2027-01-02: one soldier can carry any number, as slow as with one and without sprinting. Dying, leaving or entering a safe area drops them all, a step apart | when he has played |
| 10 | **Flags at a safe area** | a dropped flag comes to rest at least 2 m from any safe area, and nobody inside can touch one | when he has played |
| 11 | **The game open in two tabs** | the newest plays, the older one stops and says so | when he has played |
| 12 | **The flag's wait at the start** | stays **20 s**. 90 s were meant for shopping, but one click buys a good set at second 0 and the centre is 7 s away (9 for a heavy): the other 80 s would be waiting. **Looked at again with turrets (step 5): still 20 s.** Running there and building a turret takes an engineer 16 s at best, so one can just stand when the flag opens, and every rifle outreaches it | when he has played |
| 19 | **Which keys build** | T puts down, X changes what, E builds and repairs: E is already the medic's tool, and none of them is a walking key | when he has played |
| 20 | **How close to a safe area** (until 7b) | turrets 12 m (the gun turret reaches 10), barricades 4 m, so nobody is shot or shut in where he comes back | when he has played |
| 21 | **The free turret** (until 7c; then minerals, decision 36) | one in each life, not paid for when built. The balance doc says one per life; the one more in a safe area, when you have none left, is new | when he has played |
| 22 | **Rocket turrets before there are cars** | they shoot at enemy turrets and barricades (100 damage a rocket), never at people, so that they are worth buying before step 7 | step 7 |
| 23 | **Invisible with a flag** | not possible: who carries one is seen | when he has played |
| 24 | **Keys of the infiltrator** | E invisible on and off, T the scope on and off (until 6f the right mouse button too). Neither has to be held | when he has played |
| 25 | **How little a sniper sees near him** | nothing within 10 m while the scope is up, not even a shimmer; he still hears that he is hit | when he has played |
| 26 | **Sensors and walls** | a sensor doesn't see through walls, and stands at least 8 m from a camp. It fits an engineer's weight with armour only without the barricade or once his turret stands | when he has played |
| 27 | **Bots and the scope** | bots shoot the plasma sniper without its scope for now | when he has played |
| 28 | **Buying ammo by itself** | "Buy ammo when I come back" is on from the start, and the log in the bottom bar says what it cost. It buys whole magazines up to the standard and never more than you left yourself in the shop | when he has played |
| 29 | **Ammo and your weight limit** | ammo bought by itself never puts you over your limit, except one magazine when all your guns are empty | when he has played |
| 30 | **The sniper and the submachine gun** | the ready-made set leaves the submachine gun behind, since both with the core are too heavy. It stays yours | when he has played |
| 31 | **The key of the workshop and the car** | V starts a car, pays, gets in and gets out; Q changes the seat. One press pays 200 | when he has played |
| 32 | **Whose car an empty one is** | anybody's. It belongs to who sits in it, an unfinished one to who builds it once its own team has left it for a second | when he has played |
| 33 | **Bots and cars** | bots never build or ride one. They walk round cars, jump out of a fast one's way and shoot at cars with people in them | when he has played |
| 34 | **A driver's connection drops** | his seat is empty at once and he stands beside the car | when he has played |
| 35 | **Shots of team-mates and your own car** | fly through it | when he has played |
| 36 | **The way out of a workshop** | nothing can be built in it, so nobody shuts a car in | when he has played |
| 13 | **Money at the start** | 400 instead of 300, so that the first ready-made set of each class can be bought at once: more money rather than less | when he has played |
| 14 | **Where you choose your class** | a popover of its own (key C), beside the shop (key B), since you asked for that split in Capture the Flag. Neither ever opens by itself; the status box says which key. Everybody starts as a rifleman | when he has played |
| 15 | **No money back** | **changed by the owner 2027-01-02: selling gives 50% back, at the dropship (step 7b).** Until then: what you bought is yours for the match; you can leave it behind and pick it up again, but not sell it | when he has played |
| 16 | **Choosing where you come back** (until 7b; then the owner's random point) | a click on the small map, or keys 1 to 4. The four tiles it had are now your second gun, grenades, medkits and the shop | when he has played |
| 17 | **Large guns** | you carry one (assault or battle rifle, or the machine gun); launcher, shotgun and submachine gun come on top | when he has played |
| 18 | **Length of a match with 1 flag** | bots win in 1 to 4 minutes: 33 s with the flag alone, 36 s for two. Holding for 50 s instead of 30 s would give about 4 minutes for pairs, but makes it harder to win alone | when you have played: longer, or good like this? |

**New with the dropship and minerals** (all ours until he says otherwise)

| # | Decision | What we do until then |
|---|---|---|
| 31 | **How large the map** | 200 x 200 m, from 7c. Gives the calm minute to 12 soldiers, about half of it to 24 |
| 32 | **Does a team land together?** | yes, if they walk into the pit within 10 s of each other. Landing alone would also cut the calm time to a third: 24 s instead of 67 for 12 soldiers |
| 33 | **Going up alive** | owner: not within 15 s of harm or firing. Default: U, 5 s standing still, minerals stay behind, not with a flag, 10 s aboard |
| 34 | **What can be sold** | what you paid for, at half, in whole pieces; nothing that came free |
| 35 | **The harvester** | one free for each engineer, two a team, back with the next drop if it breaks. Anybody can empty it, enemies too; 4 money for each mineral |
| 36 | **What an engineer brings** | 4 minerals the first time, 2 after each death, instead of a free turret in each life |
| 37 | **Money for building** | none any more, minerals only |
| 38 | **Minerals on the ground** | after dropping or dying, anybody can take them for 2 minutes. Keys: Z takes, N drops (V is the car's) |
| 39 | **Who may use an ammo pack** | the team of who built it |
| 40 | **Holding the flag longer** | `50 + 3 x members` s and the flag opens at 1:00, from 7c |
| 41 | **The pistol** | never runs out, as now |
| 42 | **Bug Hunt** | same dropship; you land at its camp. Its ammo crates stay |
| 43 | **Tearing down** | not possible, and nothing comes back for what breaks |
| 44 | **Whose blast hurts your own side** | only grenades; rockets don't. Your own turrets and barricades take nothing from your side's grenades |
| 45 | **How the pulse comes back** | full with each life; after that only found in buildings (6d). No timer, no price, no weight |
| 46 | **Bullets against what engineers build** | a quarter of their damage, so that grenades and rockets are the way |
| 47 | **Somebody who keeps killing his own team** | no pay and a line in the log; from step 8 the team can put him out after three |
| 48 | **Supplies** | one item every `240 / soldiers` s; ammo 60, frags 20, smoke 10, charges 10%; no medkits |
| 49 | **Bounties** | from the third kill 100, doubling to 1,600 at seven; the same victim counts once |
| 50 | **Plans** | gun turret 100, sensor 100, manned turret 150, rocket turret 200, car 600, for the whole match, from 7c |
| 51 | **Manned turret** | one kind; anybody may sit in it, enemies too; its ammo comes from your magazines or a pack |
| 52 | **Before you can pay the secondary** | an empty slot, but the 400 at the start pay any of them |
| 53 | **The heavy's guns** | machine gun as primary; rocket launcher as the ballistic cannon; a new energy cannon |
| 54 | **Hand to hand** | right mouse button; 1.5 m, 50 damage after 0.4 s, the same for all. Every attack shows an invisible man (owner) |
| 55 | **Who loses a gun** | the shotgun is the rifleman's alone; medics and engineers can buy the assault rifle instead |
| 56 | **How much you see** | 220 degrees, for every class; eyes turn at most 460 degrees a second; walking is heard within 3 m, sprinting within 10 |
| 57 | **Whose eyes you share** | the whole team's, its turrets' and crews', within your own screen; not the shimmer, not the dead |
| 58 | **The scope's 3 screens** | 117 m in every direction; the shot reaches as far, at 26 m/s through the scope; the cursor at the edge moves the view |

## Plan v1

**Started 2027-01-02** (owner's go). Order: **step 2 first** (the load test sets the player count), then step 1 and steps 3 to
10 for the Twin Peaks kind, then **Bug Hunt** as the second map: co-op against aliens. The owner is away
until 2027-01-03 and said "dont wait for me on anything. no approvals, no questions, no feedback": open points get a sensible
default written here, Bug Hunt's design included. Art (step 1) runs beside the load test, since neither needs the other.

### Rules for every step

- Built on `work/siege-<step>` branches; only finished, tested work reaches `main`, which deploys it.
- Each step ships its art and sound with it. No placeholder graphics: a feature without finished art waits.
- Tests come with the code; the other arcade games' tests stay green. Load is only ever run on our own machines, never
  on the live site. Live check: one short pass.
- Every step moves its line from "What's next" to "What's new".
- Review after each step: cto against the technical requirements (its step table uses these numbers), art-director from
  the game camera, game-designer against the numbers.

### Steps

| # | Step | What you can do when it's done | Who | Ships |
|---|---|---|---|---|
| 1 | **The soldier and one room** | See the rifleman run, strafe, reverse, brake, shoot and die in a finished base room, on the Menagerie page | art-director, artist, game-dev | arcade-frontend |
| 2 | **Engine and load test** | Nothing to play yet. Map file with its mode, movement that matches in server and browser, sight through walls, then 24, 32 and 50 scripted players on one Pi and the home uplink measured. **The result sets the promised player count** | game-dev, cto | nothing |
| 3 | **First playable** | Play from the launcher, alone or with friends: the whole map with five bases, rifleman, bouncing bullets, dying and coming back, the flag (1 to 5), winning, bots. Up to 12 people | game-builder, level-designer, artist | arcade-backend, arcade-frontend, matchmaker-frontend |
| 4 | **Money, weight, heavy and medic** | Earn and spend, shop, overload yourself, grenades and rockets, healing | game-dev, artist | arcade-backend, arcade-frontend |
| 5 | **Engineer** | Build and repair gun turrets, rocket turrets and barricades; hold a room | game-dev, artist | same |
| 6 | **Infiltrator** | Invisibility, shimmer, the engineer's sensor, the blade from behind, the plasma sniper and its scope | game-dev, artist | same |
| 6b | **Ballistic and energy weapons** | Buy ammo; energy core; plasma sniper without ammo; then the plasma rifle and carbine, once their models and sounds are made | game-dev, artist | same |
| 7 | **Workshop and armoured car** | Build a car in stages, pay together, drive, sit at the gun, steal one | game-dev, artist | same |
| 6c | **Grenades and the pulse** | A repelling pulse (heavies hold 2 charges, everyone else 1) that flings enemy projectiles away, grenades too. Frag grenades that reach round corners and break what engineers build; smoke grenades that do damage over time and limit sight; both hurt your own side too | game-designer, game-dev, artist | same |
| 6c2 | **No eyes in the back** | You see enemies only in front of you and to your sides, not behind; everybody can be sneaked up on. Allies are always seen, and what one of them sees, you see too. Right after 6c | game-designer, cto, game-dev | same |
| 6d | **Supplies in buildings** | Ammo, grenades and pulse charges appear at random inside buildings nobody is in: seldom, but regularly | game-designer, game-dev, artist | same |
| 6e | **Bounties** | A kill streak puts a price on your head that grows exponentially; the killing blow takes all of it | game-designer, game-dev | same |
| 6f | **Weapon slots and hand to hand** | Everybody can hit in a 135 degree cone in front of him. A basic primary gun for each class; secondaries are the special ones: sniper (infiltrator), shotgun (rifleman), big cannon, ballistic or energy (heavy), and for now healing people (medic) and repairing what is built (engineer) | game-designer, game-dev, artist | same |
| 7b | **Dropship** | One neutral place outside the play area where everybody starts and goes when they die; class, buying and selling (half the price back) only there; the white pit puts you at a random quiet point of today's map; you can go back up alive, 15 s after the last harm or shot; the four safe areas go | game-dev, artist | same |
| 7c | **Larger map, minerals and ammo packs** | Cinder Basin at 200 x 200 m; scarce minerals in five places; engineers need them for everything they build: turrets, barricades, sensors, cars and the new ammo packs. Plans bought at the dropship decide what an engineer can build; one build key with a list; automatic and manned turrets | level-designer first (can start now), game-dev, artist, cto | same |
| 8 | **Teams and big matches** | Start, join and leave teams of up to 10 inside the match; up to 32 people (the launcher's limit of 24 goes up); a match keeps its own server, survives updates and lets you back in | game-dev, cto | arcade, matchmaker, fleet |
| 9 | **Score kept for good** | Your score adds up over matches and shows next to your name. Shared with Nexin Tanks: whichever gets there first builds it | game-dev | matchmaker, arcade |
| 10 | **Version 1** | Tuned from real matches, speed and download limits met, listing picture and how-to done | all | all touched |

- Step 3 is the first real test of the fun: does strafing beat aiming, and is holding the room exciting? If not, we
  change it before building classes on top.
- Steps 4 to 7 can change order after step 3, except that the sensor needs the engineer (5 before 6).
- Until step 8, friends play together by sitting in the same squad in the launcher lobby (4 squads of 6).

### Steps 7b and 7c: who makes what

**7b is the smallest release that is fun by itself:** the ship, the pit, selling, going back up, a surprise landing every time. Rules and prices of building stay as they are (the free turret comes with each drop), and today's map stays.

| | 7b, today's map | 7c |
|---|---|---|
| **game-dev** | the ship as a room of its own that nothing crosses; the pit; the landing rule; shop and class only aboard; selling; going up alive; safe areas and their rules out (shots, healing, keys 1 to 4, building distances, flag); bots aboard; texts of the status box and log | plans; the build list on T; the manned turret; minerals: places, harvester, taking and dropping (Z, N), piles, falling on death; building from what the engineer holds, unfinished health, build times; the car (below); ammo packs; carry limits; hold time and flag lock; bots |
| **artist** | the ship, 36 x 18 m: a worn troop hold, the white pit 6 m across in the middle, hull and open sky outside; arriving and leaving (light, one low recorded sound) | mineral rock; the harvester, packed, being built, working, full, broken, with a low recorded working sound; a pile on the ground; a bag on a soldier's back; ammo pack with three fill states; the manned turret with its shield, seat and hanging gun when empty; list pictures |
| **level-designer** | landing points for today's map, 20 to 48 m from the centre; the four yards stay as open yards with their crates. **Starts on the larger map at once** | Cinder Basin at 200 x 200 m, by the table under First map |
| **cto** | the page's messages say nothing about why a point was chosen; 48 soldiers aboard at the start | memory and search time of ways on four times the cells; load with 32 people and 16 bots |

**What changes on the car of step 7:** its price of 800, paying in parts and the list of who paid go. The start asks for an engineer holding 16 minerals at the workshop. 60 s of work instead of 45, 37 instead of 28 for two.
The frame has 150 health until it is finished (today it grows to 600 with the work) and takes full damage from bullets. Pay for finishing it (150, by work done) and for destroying it (200) stays. Step 7 can go live as it is; this comes with 7c.

**Bug Hunt** (default 42): death and start as here, but the pit always puts you in the camp, 10 m or more from a creature, since the camp is what you defend. Going up alive works by the
same rule (U, 15 s without combat), which makes every Quiet the time for the shop; no ring or special rule is needed. The camp, generator and workshop stay; the safe pad becomes ordinary ground. The ammo crates stay, since a squad without an engineer
must be able to go on. With 7c it gets five mineral places: one at each nest, one in the centre hall's yard, one 20 m from the camp.

**Done means (7b)**
1. Nobody aboard can be hurt, or shoot, build, hide or throw; nothing on the map can be bought, sold or changed.
2. 1,000 landings with 12 soldiers at random places: none in sight of an enemy, none nearer than 25 m while any such point exists, at least 30 different points used; the same function for people and bots.
3. No message to the page differs by where others are, except the landing point itself.
4. No order of buying, selling, changing class, leaving and dying ever brings more money than was paid: every sale gives half of one earlier purchase. A test tries 10,000 random orders.
5. Soonest back on the map 10 s after death; from the last click in the shop into the pit at most 3 s for a heavy.
6. Money earned in the first 10 minutes is at least what it is today.
7. Going up: never within 15 s of harm or firing, never with a flag or from a seat; 10,000 random trips bring no free item, mineral or money.

**Done means (7c)**
1. By formula, first meeting for 12 soldiers in teams of three: 60 s or more; the map table above holds, checked by the map test.
2. Every number in Rules: minerals comes from one table; nothing built costs money, and no money or mineral loop exists (same random test, with harvesters, piles and packs).
   Nobody with the first set or a shotgun besides stands still under a car's cost; every other cost leaves him at full speed.
3. Alone, an engineer can have a turret standing 10 s after landing, and a harvester with a turret beside it 40 s after.
4. In bot matches with 12 and 24: every team with an engineer has a harvester up within 2 minutes, and a car is built in most matches within 8; no team gets more than twice its share of minerals over a match; a lone engineer builds at least 3 things in 10 minutes.
5. Median match with one flag 5 to 12 min; the flag holder's gun runs out at times, and packs give 10 to 40% of the ammo used.
6. Bots harvest and build from what a person in their place could see.
7. The build list works with 100 made-up entries: the last one again in two presses, any other within 3 s; no HUD box moves.
8. By sums and in bot matches: a manned turret wins against one rifle from the front, loses to one man who gets beside it, and makes under 15% of the kills.

### Left by the review of step 3

- ~~With step 4: count crashed rooms and dropped messages, with a Grafana panel~~ done 2027-01-02. **Still open:** run G1 again on a Pi (only ever at home).
- **Before the map first changes:** the page compares the map file's hash with the server's, so old maps have to stay, by hash, while old servers run.
- **With step 8:** a limit on Siege matches in one pod: about 3 full ones fill the thread they share.

### Step 3 as built (2027-01-02)

- In the arcade for up to 12 people, alone or in lobby squads, with bots. Riflemen only, map Cinder Basin, one to five flags.
- Played on this Mac with `scripts/siege-play.mjs` (stand-ins with real keys and mouse): a win by holding the flag for 33 s, a match to
  its (shortened) time limit, a player who leaves and comes back, 12 players with 12 bots, 1280x720 and 1920x1080, 100 ms of ping.
- 14 matches of bots: 2 to 20 minutes, 2 of them to the limit, about 20 deaths a minute, the flag changing hands every 10 to 25 seconds.
- With several flags (12 bots, 18 matches each): a team holds all 3 long enough in 14 of 18 matches, all 5 in 12 of 18; the rest go to the time limit.
- **For the owner to judge:** whether slow bullets feel right, and whether a match that bots win within a minute or two is too short.

### Step 4 as built (2027-01-02)

- Three classes, seven guns, grenades, rockets, medkits, three kinds of armour, carried weight, money and a shop, by the numbers of the balance doc. Rules and prices sit in
  `siege_data.py`; the page gets them from there (`siegeGear.json`), so each number exists once.
- **First minute:** the status box says "Press B: one click buys all you need". The green button on top of the shop does: combat armour, 2 grenades and a medkit for the rifleman, the
  rocket launcher for the heavy, combat armour and a medkit for the medic, each within the start money and the class's limit. After that it offers the next useful thing.
- **Weight:** a third meter says "49 / 35 kg" and turns rust red, the status box says "Too heavy: 10% speed" or "Too heavy to move". Each card says its kilos, and the line under the cards
  what you would weigh and how fast you would be before you buy.
- **Blasts** stop at walls: you are hurt if a straight line reaches your middle or a side. Team-mates are never hurt, you half. Healing works on the living only and pays for enemy damage only.
- **Bots** buy the same sets with the same money, in the safe area or while dead. A squad has at most one heavy and one medic. Medics go to hurt team-mates, and grenades go only at somebody the bot has seen.
- Played with `scripts/siege-play.mjs --shop`, `--heal`, `--blast` and `--throw` beside the earlier runs, at 1280x720 and 1920x1080.
- **Watch first:** the shotgun makes 52% of the kills among bots with 1 flag and 56% with 3 (16 matches each), far over the balance doc's 35%. They fight at the flag, inside its 6 m, and it is their last set. Look again
  with people before its damage changes.

### Step 5 as built (2027-01-02)

- **The engineer:** T puts down what he carries at the cursor (2.2 m away at most), X changes what that is, E held beside it builds and repairs. Building costs no energy, he walks at 60% meanwhile and can't shoot. He has one
  free gun turret in each life, and gets another in a safe area when he has none on him or standing. Numbers: balance doc 7, in `siege_data.py`; the rules sit in `siege_works.py`.
- **HUD:** nothing new over the play view. His E tile says Build, the sixth tile is the shop where you may shop and what T puts down everywhere else. The status box counts ("Building: 41%", "Repairing: 80%") and says why
  nothing was put down ("That would close the only way through").
- **Nobody can be walled in:** nothing may be put down that cuts any piece of floor off from the rest. That covers every base, every camp, every flag and every person at once. A test puts down hundreds at random and in doorways and
  walks the map each time. Besides that: turrets 12 m from a camp, barricades 4 m, nothing within 1 m of a flag or on top of somebody.
- **Turrets are fair:** they see exactly what a soldier standing there would see, never into a camp, need half a second to lock on, and only work when finished. Their kills and pay are their engineer's.
- **Out of sight:** you see an enemy's turret as you last saw it until you look again, and only how damaged it looks. Your own team's you always know.
- **Breaking them:** every gun works, rockets do 2.5 times the damage, a rifle and the machine gun outreach the gun turret. A third turret of one engineer replaces his oldest.
- **Bots:** each squad has one heavy, one medic and one engineer, then riflemen. Bot engineers build on their way to the flag, finish and repair; all bots shoot turrets, from out of their reach if their gun can, and walk round barricades
  or shoot through them when there is no way round in sight.
- **Also in this step:** changing guns no longer lets you shoot sooner; the status box tells a medic when he is out of energy, and fits while dead; bots' ways cost a fifth of what they did.
- Played with `scripts/siege-play.mjs --build`: two engineers of one team and an enemy on three pages, at 1280x720 and 1920x1080.
- **Watch first:** bot engineers finish about one turret in three, because fights come to them, and turrets make 1 to 2% of the kills among bots. With people it will be more. Teams of bots hold the flag 10 to 12 s on average, far from the
  40 s at which the balance doc would take a turret away. The battle rifle makes 34% of the kills after minute 4 with 1 flag and 30% with 3 (40 matches each; goal 35% at most).

### Step 6 as built (2027-01-02)

- **The infiltrator:** 90 health, the fastest, carries 22 kg. E makes him invisible and back. It takes 0.5 s and uses energy (10 s of it on the move, 20 s standing). An attack shows him for 2 s, a hit for 1 s; after that he turns
  invisible again by himself while he still wants to be. His own team always sees him, at half strength.
- **Nobody is told of him:** an enemy's page gets no row, place, name, sound or map dot of an invisible soldier, and no hint by other ways (a turret's aim, an enemy medic at work, "no room" where he stands). Within 6 m, in front and in
  plain sight, it gets a shimmer: a place rounded to half a metre and one of three strengths. Tests read every message of whole matches with 16 soldiers, and the browser run keeps and reads the enemy page's messages.
- **The sensor:** an engineer's fourth thing to build (100 money, 6 kg, 5 s). Within 7.5 m and where no wall is between, his team sees infiltrators as anybody else, and its turrets may shoot them.
- **The blade:** 34 from the front, 85 from behind, 1.5 blows a second, 1.2 m. It also breaks what enemies built.
- **The plasma sniper and its scope:** 0.6 s of aiming before each shot. T or the right mouse button: the view moves up to 25 m (from 6f up to 117 m) along the aim, by where the cursor is on the screen, never faster than 40 m/s. Lines of sight start at the
  soldier. He can't walk or be invisible, and sees nothing within 10 m of himself.
- **HUD:** nothing new over the play view. His E tile says Invisible, the sixth tile is Scope while he holds the plasma sniper, and the status box says what goes on ("Invisible", "They can see you", "Aiming", "Looking through your scope").
- **Bots** see what a page would be told: a shimmer they notice only sometimes (8 to 45% a look, by its strength) and after their reaction time, and then know a place, not a person. Bot infiltrators turn invisible near enemies, go for backs
  and fight on with the gun. Bot engineers bring a sensor once their turret stands.
- **Also in this step:** all bots together look for two ways round a barricade a step at most; wrecks are forgotten after a while; a dropped flag never lands in a cell that is closed in; a turret waits while a wall's corner is in its line;
  an unfinished barricade is said to block already.
- Played with `scripts/siege-play.mjs --hide`: the infiltrator, a teammate and an enemy engineer on three pages, at 1280x720 and 1920x1080.
- **Watch first:** among bots (32 matches each with 1 and 3 flags) infiltrators make 1.5 kills a minute alive against 2.2 to 2.4 for riflemen, and the blade 5 to 6% of all kills. Bots hardly use the plasma sniper (0.3%), so only people
  will show whether it is too strong. The battle rifle makes 29% of the kills after minute 4 (goal 35% at most).

### Step 6b as built (2027-01-02)

- **Ammo costs money.** A gun brings its standard spares once in a match; safe areas and coming back give none for nothing. Your own spares load the guns first, then ammo is bought up to the standard, the start gun's first, as far as the money
  goes. The shop has a button for it, "Fill up ammo for 40", and a switch, "Buy ammo when I come back". Ready-made sets start with the ammo you lack.
- **Nobody is stuck:** the pistol never runs out, 1.25 money a second pays a magazine in 6 to 16 s, and the status box says what to do when the ammo is out.
- **Energy:** the plasma sniper has a charge of 5 that comes back for nothing in 4 s. The first energy gun is sold with the energy core (5 kg, 100), which then shows in the shop and in your weight while you carry an energy gun.
- **Plasma rifle and carbine** are sold: the rifleman's shop offers "More punch" or "Never runs dry", medics, engineers and infiltrators find the carbine among the guns. Half the bot riflemen take the rifle and a third of the bot medics and engineers the
  carbine. `OFF` in `siege_data.py` takes a gun out of the shop again. A recharge that is cut short (another gun, death) falls silent in 0.15 s, so its closing switch always means "ready". A sprint and the scope don't
  cut a reload short in the rules: it goes on, and so does its sound.
- **Ammo in words:** in a safe area "Your ammo is low. Press B: fill up for 40", on the last magazine "Last magazine. A safe area sells more", and while you wait "Back in 7 s with ammo for 50". A set never buys ammo for a gun it replaces or leaves behind.
- **The free gun turret waits** while it would put an engineer over his weight (an unplaced sensor or a second turret on him): he gets it in the next safe area where it fits.
- **Watched** in 24 bot matches: the battle rifle makes 26% of the kills, infiltrators 1.2 to 1.4 kills a minute alive against 2.4 for riflemen. The plasma sniper is still rare with bots (0.4 to 0.7%). In 6 more, looked at every second, no bot was without ammo.
- **Bots** pay for ammo like everybody. With only the pistol left one fights on with it, and goes to a safe area once it can pay three magazines. Before, it hid for good.

### Step 7 as built (2027-01-02)

- **The workshop:** two bases have one, west and east. An engineer beside it presses V: a frame stands in the bay. It costs 800, paid in parts of 200 by anybody of the team, and it is built only as far as it is paid. E builds, a second
  engineer makes it faster (45 s alone, 28 s for two), and everybody who sees it sees and hears every stage. One car a team, four on the map.
- **Driving:** V gets in, W and S drive, A and D turn. The driver's own car answers his keys at once and runs ahead of the server like his soldier does. Others see it a moment later on the way it really went, as they see people.
- **The gun:** the second seat, turns any way, never runs out. Q changes the seat when the other one is free. The status box says what each key does, and the health bar shows the car's health.
- **Damage:** rockets and grenades in full, rifles and plasma guns a quarter. Shots look back for cars as for people. Engineers repair it with E. When it is destroyed, those in it die. It pays who destroyed it 200 among those who did it.
- **Where it can go:** only the workshop's gate is open for it, every other doorway has its sill. It slides along walls, is never in two places, and people are pushed aside, never into a wall. Above 4 m/s it runs enemies over: 50, once a second.
- **Crew:** leaving, dying, a lost connection: the seat is free at once. Who gets out stands beside it, where there is room. Nobody who carries a flag can ride, and who rides can't pick one up.
- Played with `scripts/siege-play.mjs --car`: two people build, one drives and one shoots, a third watches, shoots at it and steals it.

### Step 6e as built (2027-01-02)
- **Bounties** as in the rules, for everybody, bots too. The amount stands behind an enemy's name while you see him ("Mara: 400"), in the score table and in "Your team"; the log tells "Mara: 5 kills, bounty 400" and "You shot Mara: +100, bounty +400".
  With the cursor on him the status box says "Mara: bounty 400. Whoever lands the killing blow gets all of it".
- **Counted in 24 matches** with 16 bots each (1, 3 and 5 flags, 9,048 lives in 262 minutes; the estimate was 13% of the kill money):

| Kills in one life | Share of all lives | A match (11 minutes on average) | Bounties paid |
|---|---|---|---|
| 3 or more | 9.1% | 34 | 542 of 100, 188 of 200 |
| 5 or more | 0.9% | 3.3 | 59 of 400, 14 of 800 |
| 7 or more | 0.06% | 1 in 5 matches | 5 of 1,600 |

- Bounties are **15% of all kill money** (4 to 24% in a single match; asked: 5 to 25) and add 7% to all incomes: 5% for the soldier in the middle, over 14% for one in ten, nothing for a third. The best earner of 16 has 9.5% of all money instead of 9.1%: they spread about, and nobody gets less.
- **Bots rarely get far** (they fight on until they die), so the huge payout is rare among them. People who hold a room well should reach seven more often; look at it again with real matches.

### Main risks

1. **Bullets may feel slow.** At 11 m/s they are dodgeable, as asked, but less than twice running speed. Step 3 shows it.
   The fix is more damage per hit, not faster bullets.
2. **Telling class and side apart** on a soldier 35 to 60 pixels tall. Step 1 tests it before anything else is drawn.
3. **The server numbers are estimates** until step 2. Never more than 2 people at once were in an arcade game in the
   two weeks before 2027-01-02.
4. **Turrets may make a room impossible to take.** Watched in step 5: at most 4 a team, fewer if needed.

### Done means (live, step 10)

- Two people on different connections and bots play a whole match: shop, hold the flag for 60 s, win.
- Each class does its own job in that match, and each can be played alone.
- A car is built, driven and shot from by two people.
- An invisible infiltrator is never in what an enemy's page receives, except by shimmer or sensor.
- 32 scripted players plus 16 bots stay within the server limits on a Pi (run at home, not on the live site).
- An update during a match doesn't end it.

## Sources (read 2027-01-02)

- [Wikipedia: Infantry (video game)](https://en.wikipedia.org/wiki/Infantry_(video_game))
- [FreeInfantry: development history](https://freeinfantry.com/history/infantry/devhistory.html)
- [FreeInfantry](https://www.freeinfantry.com/) and [its Steam page](https://store.steampowered.com/app/2830720/FreeInfantry/)
- [Zone-Assets](https://github.com/RunDLL32-Steve/Zone-Assets): README only, no zone files opened
