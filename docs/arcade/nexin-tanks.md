# Nexin Tanks

Status: **being built in small steps** (2026-12-31). Build 1: driving, shooting, the holding cell. Build 2: cities, coins, research,
factories, turrets, traps, mayors and joining. Build 3: orbs, rockets, city pointers, bots, scores. Where the game differs from the
plan below, [As built](#as-built) says so.

An endless game: whoever creates it picks the map size, four city sites by default. Each city is a team of up to four tanks. You build up your city, use what it makes
to break into a rival's, and drop an **orb** on their command centre to blow the whole city up.

It is an original game in the genre of a 1990s online tank-and-city game. The owner's request: "write a design doc of
how you'd build this game. it should have the same basic UI elements as the rest of the nexin launcher games".
Everything else here is a *proposal*. The owner's answers are in [Questions](#questions).

## Originality rules

The earlier versions are GPLv3 ([Deceth/Battle-City](https://github.com/Deceth/Battle-City),
[battlecity-js-remake](https://github.com/Alan01252/battlecity-js-remake)). Nexin's version stays independent:

- **Nobody building this opens those repositories**: no code, maps, art, sounds, data files or number tables.
- This doc was written from the public wiki's rules pages, the remake's README and the opening part of its rules file.
  No source code was read. Every number below was worked out here.
- Our own name, map, city names, building names, art, sounds and text. "Battle City" is Namco's title: don't use it.

## What makes it fun

- **Your city is your weapon.** Every building gives your team something to carry into a fight, so losing one hurts.
- **Break-ins are plans, not brawls.** Scout, find the gap, bomb a way in, keep the orb carrier alive.
- **The last run is everything.** An orb works the instant it is dropped, so the fight is about stopping the carrier.
- **Two jobs, one team.** One player shapes the city while the others raid and defend. The builder still has a tank.

## The core loop

1. **Build:** spend coins on houses, research and factories.
2. **Stock up:** drive to a factory's bay and pick up what it made.
3. **Defend:** place turrets, walls and mines around the gaps.
4. **Raid:** shoot turrets, bomb buildings, kill defenders. Raids earn coins.
5. **Orb:** carry an orb to a rival's command centre and drop it. The city is gone at once.

**A game has no end** (owner, 2026-12-31: "this would be one of the few games that doesn't have a time limit. the game
can go on indefinitely"). There is no winner and no clock. You join, play as long as you like and leave. What you keep
is your **score**.

**A city is destroyed in two ways**, and either way its whole team goes back to the main menu:

- **Orbed:** a rival drops an orb on its command centre (owner: "if the orb is dropped on the city center, the city dies
  immediately"). There is no fuse and no undoing it. Everyone on that team dies at once and goes to the main menu as if
  fired, skipping the holding cell. All its buildings, turrets, walls, mines and items disappear.
- **Wiped out:** there is nobody left who can be mayor (owner: "there must always be a mayor that is alive and out of the
  holding cell. if there is no one suitable to fill that role, then the team has lost"). It happens at that instant, without
  waiting for anyone's 15 s.
  - Suitable means anyone on the team who is in a tank, person or bot (owner: "bots will need to be mayors"). People come
    first; a bot takes over only when no person is in a tank.
  - If the whole team is in the holding cell, it has lost.
  - A disconnected player's tank stays where it is, standing still, for their 60 seconds. It is still a tank and can be shot.

So a team should never all fight at once, and **a mayor with no teammates, person or bot, loses the city on their first
death**. That follows from the rules as given; see [Main risks](#main-risks).

### Creating a game

- Anyone can create a game from the launcher, as with the other games, and people join and leave it all the time.
- **Map size** is chosen when creating it, as the number of city sites (owner, 2026-12-31: "when you create the game, you
  should be able to decide the map size. default should be 4 city centers"; "smallest map is 2x2 (4 cities)"):

| City sites | Layout | Map (tiles) | Most players |
|---|---|---|---|
| **4 (default, smallest)** | 2 x 2, off line | 352 x 352 | 16 |
| 6 (not drawn yet) | 2 x 3, off line | about 540 x 352 | 24 |
| 8 (not drawn yet) | 2 x 4, off line | about 730 x 352 | 32 |

- Neighbouring centres are about half a minute apart at every size (was 60 s, see [Map](#map)). On 6 and 8, the middle sites have three neighbours and the corners
  two, so sites aren't quite equal there. The size can't change once the game has started.
- Whoever creates the game has no special powers in it. Map size is the only setting.
- **When a game ends** (owner: "when that 1 player leaves, the server terminates the session. the game should never terminate
  while 1 human remains alive on the map"):
  - It ends when its last person leaves: at once if they leave on purpose, or when their 60 seconds run out if they
    disconnect. Bots never keep it open. This replaces the arcade's normal 90 s wait. Scores are saved first.
  - While one person is in the game it never ends, whatever else happens. Someone in the holding cell or the main menu counts
    too.

### Coming and going

- **Main menu:** a screen inside the game, shown when you arrive and again when your city is destroyed (owner: "when your city
  is orbed, you go back to a main menu within the game that invites you to make a new city or join an existing one"). It
  offers two things:
  - **Start a city** on a free site. You become its mayor, with a fresh starter city.
  - **Ask to join** a city with a free seat (4 players at most, mayor included). Its mayor accepts or declines. You can cancel and ask another.
- After losing a city, the menu also says who destroyed it and how. Teammates choose separately, so a team can split up or regroup.
- **Nothing free?** If every site is taken and no mayor lets you in, you wait in the menu, which tells you
  when a site or seat opens. You can't watch the game meanwhile, because that would show rivals' cities. The launcher counts people, not bots, when it says a
  game is full.
- **Disconnecting:** you have **60 seconds** to come back to the same city without asking, unless you were fired meanwhile
  (owner). Your seat is held until then, and your tank stands still where you left it. If it is destroyed you are dead like
  anyone else, and wait in the cell if you come back. After that it is free, and you start from the main menu.
- **Leaving on purpose** frees your seat at once.
- **Away for 10 minutes:** anyone who doesn't press a key, click or move the mouse for 10 minutes is kicked "regardless of what
  else is going on" (owner), whether driving, in the cell or in the main menu. A key held down the whole time doesn't count.
  It works like leaving on purpose: no 60 seconds, carried items are erased, a mayor's job passes on, and if they were the
  last person the game ends. The message line warns them one minute before. They can come back as a new arrival.
- **Fired:** the mayor can fire a teammate at any time, connected or not. They go to the main menu and have to ask again,
  like anyone else. What they carried is erased. The 2-minute wait after a declined request applies here too.
- **Nobody left:** when a city's last person leaves on purpose, or doesn't return within their 60 seconds, a bot in a tank
  becomes mayor, spends the city's coins and builds on (confirmed by the owner, 2026-12-31). With no bot in a tank, the city is lost and nobody scores for it.
- **Server restarts** (after a crash, from step 6) don't count: everyone's 60 seconds start once the server is back.
### Bots

Owner: "bots try to keep the game nearly full. they will start cities, they will join existing cities ... bots don't leave to
make room. the room should emerge naturally through the progression of the game".

- **Bots wait for the first building a person places** (owner: "bots dont start filling cities until the first human placed
  building exists"). Until then there are no bots in the game at all. The starter city's own buildings don't count, and
  neither do turrets, walls and mines. Once it has happened, bots keep coming for the rest of the game.
- **Nearly full** means one free seat for every two city sites: at the default size, 14 of 16 seats taken. Bots arrive one
  at a time, a few seconds apart, and stop there.
- **They start cities and join existing ones,** those with the fewest players first.
- **Bots don't fill the last vacant city** (owner: "bots dont leave to make space. they just dont fill the last vacant city").
  That is the only limit on bots starting cities. If exactly one site is vacant, only a person can start a city there.
- **One person is enough to play** (owner: "this should be playable with just 1 human and 11 bots (presumably 1 city is
  vacant)"). Because the person always has a city first, the default size gives exactly that: three full cities and one
  vacant site. Alone on the larger maps you play with 19 bots (6 sites) or 27 (8 sites), also with one site vacant.
- **The mayor decides about bots:** a "Bots may join" switch, on by default. While it is on, bots join without a request.
  Switching it off stops new bots; those already there stay until the mayor fires them.
- **Bots never leave to make room.** Seats and sites open up when cities are destroyed, people leave or a mayor fires someone.
  Bots from a destroyed city go through the main menu like everyone else.
- **People come before bots.** A bot is mayor only while no person on the team is in a tank, can't be named successor, and
  leaves the team's one orb on its bay for 20 s, so that a person can take it. Then a bot does (owner: "my bots arent orbing other cities").
- **An orb run is a team's work:** whoever carries the orb takes a gun, medkits and full health, waits for its mates, and shoots the
  turrets on the way, one shot at a time. At the rival city the mates go in first. Alone it turns back for them.
- **A mayor stays home** (owner: "the mayor generally doesn't leave the base. there would be no one to rebuild after an attack"): bot
  mayors don't raid, carry the orb or chase anyone far.
- **Nothing makes a bot city wait for ever:** it builds its first turrets before it can be orbed, but not once it has 1200 coins, and it
  passes over what still waits for research.
- **A bot mayor in a city with people** only holds the post, so that the city isn't lost. It doesn't spend coins, fire anyone
  or answer join requests.
- **A bot mayor names a person as successor immediately** whenever there is one on the team (owner: "they should assign human
  successors immediately if possible"): the one who has been on the team longest. A person becomes mayor the moment they are
  in a tank, without waiting for the bot to die: the successor, or whoever is back in a tank first.
- **A bot mayor in an all-bot city** builds by a drawn plan (see below) and accepts every person who asks. The first person to join
  becomes mayor.
- Bots see only what a player would, and act on what they last saw. They never keep a game open.

### How bot mayors design a city

Owner, 2026-12-31: "i think the biggest issue you are going to run into is how the bot mayors design their cities". Bots run
two of the three cities when someone plays alone, so their cities are most of what that player sees. Proposal:

**Drawn plans, not improvising.** A bot mayor follows a city plan drawn in advance: a map of the 120 x 120 area with a numbered
place for every building, turret and wall. Improvised cities tend to end up as a heap around the centre or block themselves in.
- **Every plan is a maze of streets, like a suburb** (owner: "real players have defenses inside the cities and outside. the city
  is built like a maze with corradors to the orb that make it impossible for an enemy to move through the base without
  disabling the defenses"; "these aren't rings, they are built more like the suburbs with mazes and culdasacks"):
  - **Buildings make the streets** (the owner's nine screenshots of the genre, 2026-12-31): rows of big buildings, slightly
    apart and out of line, their bays facing the street. Lava and rocks close more gaps, and walls only the rest.
  - **Streets** are 6 tiles wide, three tanks. No ring, no symmetry, no straight view to the centre.
  - **Cul-de-sacs:** four or more streets lead nowhere, ending at a clump of buildings, lava or rocks, and a raider who takes
    the wrong turn meets a sleeper, a mine or a DFG and has to turn around under fire.
  - **The neighbourhood** around the command centre is about 60 x 60 tiles and holds nearly every building. No two ways in are
    alike, and there may be more than two: gaps between buildings are fine as long as defences cover them.
  - **What goes where** (measured from the owner's overhead pictures of three finished cities. All have 12 factories, 12
    research facilities, 13 houses, a hospital and the command centre, and are 52 to 64 tiles across):
    - **Factories in the middle,** staggered, about 15 tiles from the command centre. In one city they lie in rows in front
      of it, in one all around it, and in one the command centre is at the edge with lava behind it. That is where the team picks up items, so most defenders are there too.
    - **Houses and research facilities around the outside,** mixed in clumps of two to eight with gaps between, mostly 23 to
      32 tiles from the centre, sometimes with one house right beside it. They shield the factories.
    - **The hospital** within about 25 tiles of the command centre, not between the factories.
    - **Lava or rocks** close to one side of the command centre, so nobody can drive in there. Lava can still be shot over.
      Short rows of rocks serve as ready-made walls: buildings stand at their ends to close a street.
    - **Turrets, mines and DFGs** in the streets between the factories, a few turrets up to 12 tiles outside.
  - **Defences inside:** about 8 turrets in the open at bends and street ends, close enough that they can't be dodged.
  - **The command centre sits among the other buildings,** not on an empty square: the hospital and a few factories next to it,
    walls across its whole bay (three blocks), and mines and DFGs in the street in front.
  - **Defences outside:** about 12 turrets in groups where the roads come in, at most 12 tiles from a building, among looser streets with the rest of the walls.
  - Your own city is on your minimap, streets included. Rivals never get a map of it, and rival bots have to find their way
    and remember it like anyone else.
- **Three plans** to start with, all mazes, that differ in what comes first: a **fortress** (defences), a **raider** (items)
  and an **orb rush** (the orb, with the maze closed later). Each is drawn for the city site's lava and rocks (every site
  has its own ground, so each plan is drawn once per site). The fortress has its factories all
  around the command centre, the raider in rows in front of it, and the orb rush has the command centre
  at the edge, its back to the lava, after the three pictures.
- The numbers give the order. The mayor builds the lowest number it can afford and that is allowed. Something destroyed has
  the lowest free number again, so it gets rebuilt first.
- **Reacting:** after a raid, the next turrets go on the side where its team was hit. When it becomes orb-able, defences go
  first until the way to the centre is covered. It only uses what its team saw.

**When a city changes hands** (owner: "the reality is, human players won't always understand the vision of the original
builder"). Nobody has to: a city must keep working when the next mayor builds differently.
- **A person taking over** is free to build anything anywhere. Before placing something, the bottom panel warns if it would
  close the last way to the command centre or to a factory, next to the housing warning that is already there. It only warns.
- **A bot taking over a city that people built in** drops the drawn plan and works from what is standing. It finds every way
  in from the roads, adds up the damage each one does to a carrier, and puts the next defence on the weakest. Buildings go
  within range of a house with room, and never where they would close a last corridor or cut off a bay.
- A bot never demolishes what a person built, even if it doesn't fit. The only exception is research that leaves the city
  without income.
- The same goes for a bot's own city after a person has been its mayor for a while.
- Such a city isn't held to the seven checks below, only to this: each thing the bot adds never makes the weakest way in weaker.

**What every plan has to satisfy,** calculated for each plan and each stage of building it:
1. Every building has housing in range at that moment, in the order it is built.
2. Losing any one house stops at most two buildings, and never both the orb research and the orb factory.
3. Every bay can be reached from every road, with streets at least 6 tiles wide, so teammates never get stuck.
4. **Nobody can just drive through.** From the moment it is orb-able, every way in costs a carrier who doesn't stop to fight more
   than 100 damage. In a complete city it is more than 300, so even two medkits don't help. Mines, sleepers and DFGs come on
   top and aren't counted. (A rough calculation gives about 210 for 4 base turrets along the way in and 430 for 8.)
5. **It can be beaten by taking the defences apart.** There is always an open street to the centre, never a sealed wall, so its own team
   can drive in and out, and every turret can be shot from somewhere or cut off with a bomb.
6. The buildings span 60 to 70 tiles when complete. With the outer turrets the city is about 80 tiles across. The orb
   factory is the best defended building after the command centre: losing it ends an orb run. Neither it nor the orb research is
   ever in the outermost clumps.
7. **No single factory holds up the whole defence.** With any one factory gone, and everything it made switched off, every way in still costs
   a carrier more than 100 damage. So a complete city uses at least two types of turret, and their factories stand
   well apart. When it can first be orbed, at 11 buildings, it has only base turrets: bot mayors place 5 or 6 of them before the 11th building.

These are for drawn plans. A plan that fails is not used. The plans can be looked at on a preview page, each at a few stages of building.

### Scores

Owner: "scores need to be persisted between play sessions".

| You do this | Score |
|---|---|
| Orb a city | By its size, see below: **7 to 185**, for every player on your team who is in the game |
| Wipe out a city | A quarter of what orbing it would have paid, shared out the same way |
| Destroy a building | 5 |
| Kill a rival tank | 2 (a bot: 1), also when you trick their turret into doing it. A teammate: 0 |

- **City size pays** (owner: "big cities get a lot of points, tiny ones get barely anything"): 185 points for a
  complete city, times the square of how complete it is (the most buildings it ever had standing at once / buildings in a complete city). So
  demolishing research, or bombing your way in, doesn't make a city worth less. Doubling a city makes it worth four times as much.

| City | Buildings | Orb | Wipe-out |
|---|---|---|---|
| Orb-able through its **orb factory**, built as early as possible | 9 | 12 | 3 |
| Orb-able through its **size**, with no orb factory | 12 | 21 | 5 |
| Medium | 20 | 57 | 14 |
| Complete | 36 | 185 | 46 |

- The 9 buildings are the command centre, 3 houses, laser, bomb, medkit and orb research and the orb factory. That city is small but
  can already orb others, which is why it can be orbed so early. It just isn't worth much yet.
- The deaths caused by an orb don't count as tank kills.
- Score only goes up. Dying or losing your city costs none, so nobody is punished for playing.
- Killing the same player again within 5 minutes scores nothing, so two friends can't farm each other.
- Saved per account, across every game you play: score, orbs, buildings, kills, deaths, time played. The main menu shows your total and the top 10.
- **Accounts keep their score. A guest's score lasts for that visit**; signing in before leaving moves it to the account.

## Rules and numbers

First values, all from the arithmetic shown. They live in one table in the backend, and the game-designer checks them
before step 2.

### Map

- **Small and chaotic** (owner, 2027-01-02, after playing: "the map feels too big. also it's too symmetrical. it should be
  chaotic. every city should have distinct geometry of lava and rocks"). This replaces the first map: 512 x 512, mirrored,
  60 s between centres.
- Neighbouring centres are **31 to 34 s apart** in a straight line (190 to 200 tiles at 6 tiles/s), a third longer with an orb.
  You build within **60 tiles** of your command centre, and most cities are about 70 across, so 20 s of country lies between.
- The default map is **352 x 352 tiles** with four sites near the corners, out of line with each other. Other sizes are under
  [Creating a game](#creating-a-game).
- Nothing is mirrored or repeated. Roads wind between lava fields and rock ridges, which makes it a choice of routes with
  places to ambush, not a blank drive.
- **The empty map has lava and rocks** (owner, 2026-12-31: "the base map design, before it has anything on it, has lava and
  rocks. you can't drive over either, but you can shoot over lava"). Both simply block tanks, bots included, and nothing can be
  built on them. Lava doesn't hurt you. Rocks also stop shots. Neither can be destroyed.
- They lie inside the city sites too and shape the streets. **Every site has its own character**: top left a lava river to the
  north and boulders, top right lava pools, bottom right rock ridges, bottom left a river, ridges and broken walls. They are
  not equal, as the owner asked, but none comes within 10 tiles of the command centre or blocks the street before its bay.
- A site nobody uses is a neutral ruin to fight around.
- Unreachable scenery surrounds the map, so the camera keeps your tank centred at the edges.

### What you can see

- **Only what is on your screen** (owner): everyone sees the same area, 1,008 tiles (42 x 24), in the shape of their own window, as in Skimmer Skirmish (54 x 18.5 at 1280 x 720). Your buildings don't watch for you, so
  a city needs people at home or a warning from a teammate. A bigger monitor doesn't show more of the map.
- The camera always follows your tank. There is no free camera, because it would show places you aren't.
- **Pointers at the edge of the screen show the way to every orb-able rival city** (owner: "indicators at the edge of your
  screen that point to cities that are orb-able"). They give direction only, and go away once that city is on your screen.
- **A city is orb-able** with 11 buildings or more, not counting the command centre, or as soon as it has an orb factory (owner:
  "orbable cities must have 11 buildings not including city center. unless they have an orb factory, then they are immediately
  orbable"). Every kind of building counts. Until then an orb can't be used there and nobody gets a pointer to it. It goes by what
  stands now: a city that loses buildings below 11, without an orb factory, is safe from orbs again until it has rebuilt.
- **When no rival city is orb-able yet,** the message line at the top says so once, when you pick up an orb: "No rival city is
  big enough to orb yet". Otherwise missing pointers look like a fault. (From one of the owner's screenshots.)
- The city's own team is told the moment it becomes orb-able, and the build menu says so before the building that does it.
- Your own city is on the minimap, so you can always find home.

### Tanks and fighting

| Thing | Value | What it means |
|---|---|---|
| Tank health | 100 | When it runs out you wait 15 s in the holding cell |
| No gun | You start defenseless, and every time you leave the holding cell too | Drive away, or back to your laser factory |
| Laser | 25 damage, one per 0.5 s, 11-tile range from its muzzle, carried | Kills a tank in 4 hits, 1.5 s |
| Bazooka | 40 damage, one per 0.6 s, 11-tile range from its muzzle | Kills a tank in 3 hits, 1.2 s |
| Base turret | 200 health, 10 damage per 0.5 s, fires at tanks within 14 tiles, 1 s after one comes in | Kills a tank that doesn't dodge in 4.5 s, and takes as long to destroy; two turrets beat one tank |
| Plasma turret | 400 health, 20 damage per 0.5 s, the same 14 tiles | Kills a tank that doesn't dodge in 2 s, and takes 16 lasers, 7.5 s, to destroy |
| Sleeper turret | 100 health, 5 damage per 0.5 s, the same 14 tiles, invisible until it fires | Kills a tank that doesn't dodge in 9.5 s, and takes 4 lasers, 1.5 s, to destroy |
| Wall | A block of 2 x 2 tiles, 300 health | 12 lasers, 5.5 s, or one bomb |
| Building | 600 health; a rival's first hit is enough for one without housing | 24 lasers, 12 s, or one bomb |
| Bomb, mine, DFG on the ground | 3 hits for a bomb, 1 for a mine or DFG | Shoot it before it goes off |

**Guns destroy everything that was put there** (owner: "i need to be able to destroy anything placed on the ground with bullets from my
laser: items that anyone has dropped, bombs that have not exploded, mines, turrets, buildings, walls. the only things that don't respond
to damage are terrain and city center"). "Anyone" includes your own team, like friendly fire on tanks: a person's shots damage their own
city's things too, and that earns nothing. Turrets and bots never damage their own city, so nobody's town wears away by itself. What your
own tank stands on isn't hit. A hidden mine in the line of fire goes off too. A damaged building burns: one fire, then three. Nothing
repairs itself. Finished items on a factory's bay can't be shot one by one (only the orb, as before); they go with the factory.

**No free gun** (owner: "if i haven't built a laser factory and picked up an item it produces, then i cannot shoot. eventually i can
build a bazooka factory and get better guns. but you start off defenseless"): a tank fires only what it carries, lasers first and
a bazooka much later. **The laser is a gun, not ammunition:** you pick one up and it fires until your tank is destroyed (owner: "there
are only 4 people per team. there isn't a reason for the factory to create more than 4 lasers - one for each player"). The
bazooka works the same way. Bots live by the same rule: an unarmed bot doesn't fight or raid, and goes for lasers first.

**The mayor's tank** (owner: "the model of the mayor needs to be quite distinctive compared to the other tanks") is a model of its own:
brass skirts over the tracks, an eight-sided turret and two guns. Whoever is mayor drives it, a bot too, and it changes the
moment the post does. It drives, shoots and takes hits exactly like any other tank, so it only tells everybody who to go for.

**Holding cell** (owner: "in the original, dying meant re-applying to join the city. lets say instead there is a holding cell
in your city ... where you are stuck there for like 15 seconds"): a small walled yard **inside the command centre** (owner: "the
holding cell is part of the city center, not a seperate building"), its gate opening onto the centre's bay. **In the cell you are a person on foot, not a tank**
(owner: "when you are in the holding cell, you are a human - not a tank"). You can walk around inside, in any direction and at
walking pace, but you can't shoot, use items or be hit. After 15 s the gate opens and you are back in a tank on the command centre's bay,
where every tank of the city arrives (owner: "the tanks spawn on the city center building. it's the same place where orbs are dropped").
A mayor who dies hands the
city to a teammate still in a tank; see [Roles](#roles). If the whole team ends up in the cell, it has lost and the city is destroyed.

**Driving and shooting** (owner: "there is no strafing. tanks drive straight ahead, and they shoot straight ahead"):

- **Tanks drive through each other** (owner: "tanks dont collide with eith other or push each other simply by moving"). Only rock, lava,
  buildings, walls and turrets stop a tank.
- A tank moves only along the way it is facing, and its lasers and rockets fire only that way. To shoot at something you
  have to point the whole tank at it.
- It turns half a circle per second, on the spot or while driving, reaches 6 tiles/s or stops in half a second, and
  backs up at 4.5 tiles/s. Against the way it rolls it brakes twice as hard, so from full speed it is rolling back after a quarter of a second. Turning at full speed takes a circle about 4 tiles across.

**Every projectile flies in a straight line** (owner: "there is no such thing as guided missiles or anything like that"):
laser bolts, rockets and turret bullets. Nothing homes in, curves or changes course after it is fired, and this holds for
any weapon added later. Players point their tank ahead of a moving target themselves; only turrets
work out the lead.

**Friendly fire is on** (owner: "you can shoot your allies and trick enemy turrets to shoot their own team"):

- Laser bolts, rockets and turret bullets hit the first tank in their path, whoever it belongs to, for full damage.
- Turrets only ever aim at rivals, but they don't care who is in between. Drive so that a defender is between you and their
  turret, and the turret shoots its own teammate. A bullet that misses you can hit a defender behind you too.
- If a turret kills its own teammate, the rival it was aiming at gets the kill, with its score and coins.
- Killing a teammate yourself earns nothing. The message log names who did it, so the mayor knows whom to fire.
- It applies to tanks only. Your own team's shots and bombs don't damage your own buildings, turrets or walls, and your own
  mines don't go off under teammates.
- Bots don't shoot while a teammate is in their line of fire.
- A death is a death: it sends you to the holding cell, erases what you carried (the orb too), hands the city to a
  teammate if you were mayor, and can wipe out the city if yours was the last tank. A city that wipes itself out scores
  for nobody.

**Three types of turret:** base, plasma and sleeper (owner: "plasma have more health and do more damage"; "sleeper turrets ...
are weaker but are invisible to enemies until they are firing at them"). Range, firing rate, straight shots and aim are the
same for all three.

- **A sleeper is invisible to rivals until it fires.** While it fires, every rival with it on screen sees it. It disappears
  again 3 s after its last shot. Its own team always sees it, drawn half see-through.
- Unseen doesn't mean untouchable: a shot that happens to hit a hidden sleeper damages it.
- A rival's browser, and a rival bot, is told nothing about a hidden sleeper. Even its sounds are left out.

**Turret aim** (owner: "turrets shoot in a straight line, but they predict where the enemy will be based on their current
velocity and the travel time of the bullet ... if a player drives by a turret and takes no evasive action, the hit rate
should be precisely 100%"):

- Bullets fly at 20 tiles/s. The turret solves exactly for the point where bullet and tank meet,
  using the tank's speed and direction at the moment it fires. No random spread, no reaction delay.
- **A turret never holds fire to protect its hit rate** (owner). While any rival tank is within 14 tiles it keeps shooting at
  its best target: the nearest one with no wall or building in between. A teammate
  in the way doesn't stop it. It doesn't matter that the tank may dodge or be leaving.
- **A tank that keeps its speed and direction is hit by every shot**, even when driving away. A bullet ends at the edge of the
  turret's range, or where the tank would be when they meet if that is further. So driving on never saves you, and backing out does.
- What gets in the way takes the hit: a wall, a building or any tank, the turret's own team included.
- **Dodging is hard** (owner: "weaving is difficult because there is no strafing"). You can only turn or brake after the shot
  is fired, and a tank is 2 tiles wide. These are the closest distances at which a perfectly timed dodge works:

| At full speed | Turning | Braking | Best with an orb |
|---|---|---|---|
| Driving past | 7.3 tiles | 7.7 (5.4 backing up) | 5.5 |
| Driving straight at it | 8.0 | never (13.2 backing up) | 9.0 |
| Driving away | 5.0 | never | 6.5 |

  Without a player's reaction time. In practice only the outer part of its 14-tile range can be dodged.
- Hits are checked along the bullet's whole path each step, so a fast bullet can't skip past a tank.
- Nothing makes a tank unseen: there is no cloaking (owner). Only sleepers, mines and DFGs hide. A turret sees every rival tank in its range.

**Turrets outrange every gun** (owner: "it should not be possible to stand outside of the range and attack it. the strategy is: look
straight at it, move forward into range, fire 1 shot, back up immediately so the return fire doesn't hit, repeat"):

- A turret reaches 14 tiles. A gun reaches one from 13.9 at most (11 + 1.5 for the muzzle + the turret's own corner).
- **It takes 1 s to aim at somebody new.** With somebody in range already it changes over at once, so a mate can draw the fire.
- One shot and out, worked out step by step: no hit when you back up with the shot or 0.1 s after it, one hit at 0.2 s, one or two at
  0.35 s. Eight rounds destroy a base turret, 16 a plasma. Standing there costs 20 health a second per base turret.
- The guns got shorter for it (laser 13, bazooka 14 before): at 17 tiles of turret range you would be shot from beyond the top and
  bottom of your screen, and couldn't look straight at it.
- Bots do the same, with 0.05 to 0.3 s before they back out: about 14 s and 10 health for a base turret.

### Buildings

Each building is 6 x 6 tiles, three tanks wide. Factories, the hospital and the command centre have a drive-on **bay** along
the bottom two rows. The rest of a building is solid: it blocks tanks and shots.

**You can see what a building is for:** a factory or research facility shows its item on the building itself, and finished
items lie on the factory's bay.

| Building | Cost | Does |
|---|---|---|
| Command centre | free, one | Spawn point, 10 coins/s. An orb on its bay destroys the city |
| House | 100 | Housing for the buildings around it, closest first |
| Research facility (one per item) | 300 (orb 1,800) | Researches its item in 30 s (orb 60 s), which its factory depends on. **Costs 0.5 coins/s** as long as it stands |
| Factory (one per item) | 300 (orb 2,700) | Makes the item, and **earns 4 coins/s**, also when its research is gone |
| Hospital, as many as you like | 500 | Heals tanks on its bay. Needs no research (owner: "i should always be able to build hospitals"), but it does need housing: without it, it doesn't heal (owner) |

- **Research, then factory** (owner: "research allows the factory to be complete, and the factory doesn't produce the item
  without research"): a factory can be built once its research is finished. It makes items only while its research facility
  stands and has housing. If that facility is destroyed, the factory stops until it is rebuilt and has researched again.
- **Housing:** every research facility, factory and hospital needs housing to operate. Without it they stop, and **one hit
  destroys them**. So houses are the soft target worth protecting.
- A building with housing takes one bomb, or 12 s of laser fire.
- **Money** (owner: "research costs money over time and factories generate money. there is a base income rate, so you can just
  destroy your research to start making money faster"): income = 10 for the command centre + 4 per working factory - 0.5 per
  research facility (it was 2; owner: "having just 2 research facilities up reduces my income to the point where i cant really build
  anymore"). Two labs in a new city now leave 9 of the 10. The mayor sees it next to the coins, with an arrow down when it is negative.
  - **Demolishing a research facility** saves its 0.5 coins/s and its housing, but its factory stops making the item. The factory
    still earns. Whatever was unlocked stays unlocked. To make the item again, build the research again: 300 coins and 30 s
    (orb: 1,800 and 60 s). Demolishing gives no money back.
  - A complete city earns 48.5/s, and 54/s with all research gone, but then it makes no new items at all.
  - Even all eleven labs at once without one factory leave 4.5/s, so research never stops a city from building.
  - **Coins never go below 0.** At 0 with a negative income, research in progress pauses. The way out is to demolish some.
  - Dying costs no coins.
  - Bot mayors build a factory right after each research. A bot demolishes research only if income is 0 or less, starting with
    one that has no factory. That is the one exception to never demolishing what a person built.
- A raid pays the raiding city: 50 per rival tank kill, 100 per building.

**House range** (owner: "housing has a radius around it that it is effective for. the radius is generous ... it's not about when
the building was built, it's about whether there is a house close enough to prioritize it"):

- A house serves buildings within **30 tiles** (a 5 s drive), about a quarter of the way across a full-size city. It has a
  limited amount to give, and **the closest buildings get it first**. When a building was built doesn't matter.
- A building out of range of any house with housing left doesn't operate, even if the city has spare houses elsewhere.
- When the multiplier needs several houses per building, all of them must be in range. Housing that can't complete a building
  goes to the next closest one instead, so none is wasted on a building that still wouldn't run.
- It is worked out again whenever a building goes up or down. Lose a house and its neighbours stop, unless another house in
  range has room. A new building close to a full house can take the housing of one further away.
- So where the mayor builds matters: houses belong next to what must never stop, and raiders can black out a district.
- Before placing a building, the bottom panel says whether it will have housing and which building would lose it. Pointing
  at a building shows whether it has housing.

**Houses per building** is one balance number for the whole game (owner: "a configurable multiplier ... the default should be
0.5 houses per building, but we might go up as high as 3 in the future"). It isn't a choice players make when creating a
game. Houses needed = the multiplier times the buildings that need housing, rounded up, if the houses
are well placed. A badly spread city needs more.

| Houses per building | Houses in a complete city | All buildings | Fastest orb | City complete |
|---|---|---|---|---|
| **0.5 (default)** | 12 | 36 | 6.8 min | 9 min |
| 1 | 23 | 47 | 7.2 min | 10 min |
| 2 | 46 | 70 | 7.8 min | 13 min |
| 3 | 69 | 93 | 8.6 min | 15 min |

- At 0.5, losing one house can stop two buildings. At 3 it stops one, but there are far more houses to guard.
- A higher number also fills out the city: 93 buildings instead of 36 in the same space.
- Everything that depends on it follows by itself: one house always serves the first two buildings, and the
  orb-able size and city score scale along (below). All other numbers in this doc are for 0.5.

**Rock and lava are on the same grid** (owner: "terrain needs to snap to the grid"): each fills whole squares of 2 x 2 tiles, lined up
with the buildings of every city. So a building stands wall to wall with a rock or is refused for a whole square of it, never for
a sliver. `arcade/tools/tanks_map_make.py` draws the map square by square.

**Where a building may stand** (owner: "i should be able to put houses just about wherever i want near my city center"): on any open ground
within 60 tiles of the centre, next to other buildings too. Only rock, lava, what already stands there, and a tank
refuse it, and the red outline says which. Without a free house nearby the outline is
still green, with "Runs once it has a house nearby".

**Bots leave a new city alone** for its first 4 minutes: they don't raid it, and don't shoot its tanks within 45 tiles of its
centre. That includes a city that rises where they have just destroyed one; otherwise raiders would wait there for its mayor.

**Bots keep out of the mayor's way** (owner: "these bots just stand where im trying to build"): a bot on guard drives rounds outside
the built-up part instead of parking, and drives off the ground the mayor is pointing at. One that is still there when the
mayor clicks is set beside the new building, so a teammate bot never refuses a place.

**Unlock order** (a research facility needs the one before it):

```
Attack:   Laser ─── Bomb ─── Medkit ─── Orb ─── Rocket ─── DFG
Defence:  Base turret ─── Mine ─── Plasma turret ─── Wall ─── Sleeper turret
```

- **A mayor starts with two choices: laser or base turret research** (owner: "you start being able to research lasers and base
  turrets, and then after those research buildings have run their course (about 30 seconds) the user is notified that reseach is
  complete. at this time, they can build the factory for the searched building or the next research building in the tech tree").
  The notice is a line in the message bar, and the log says what it opened.
- **Two straight lines** (owner: "the main weapons for orbing are laser -> time bomb -> medpack -> orb -> bazooka -> dfg / the
  defensive items should be something like this: turret -> land mine -> plasma turret -> wall -> sleeper turret"). So a mayor never
  has more than two researches to choose from, and every city with rockets or DFGs had orbs first.
- **How close this is to the original** (owner: "make ours similar"): looked up on 2027-01-01. The publisher's page
  (codemallet.com/battlecity.html) calls the laser the first weapon and the missile the secondary one; the players' guide of 2006
  (battlecity.wordpress.com) says a research opens its own factory, a house serves two buildings, and the one fire key fires laser
  or missile. No page found gives the order of the research. Only the GPL remakes' code has it, which we don't open. The two
  lines are the owner's, from memory of the game.
- **The build menu shows only what can be built now** (owner: "i don't want to see items in the shop i cant build"). Locked
  things and things the city already has are not in it. Something that only costs too much stays, greyed, with its price. The
  lines below the list tell how far the running research is.
- **Bazookas are the late upgrade** (owner: "bazookas are upgraded lasers", "there should be 4"): a gun like the laser, one per player, unlocked by orb research.

### Items

Items are free once the factory stands. They wait on its bay until someone from that city picks them up.

- **Every player can pick up and use every item**, mayor or not, turrets, walls and mines included (owner: "every item that a
  factory produces can be used by each player of the team. none of them are special").
- **Dying erases everything you carried** (owner). Nothing falls to the ground for others to take. The same goes for being
  fired, leaving, or not returning within 60 s of a disconnect.
- **Lose the factory, lose the item** (owner: "if a factory gets destroyed for any reason, the item it produced will disappear
  entirely from the team. it is removed from your inventory. so if you have the orb, and the factory gets destroyed.. you no
  longer have an orb"). Every teammate loses that item at once, wherever they are, and so does the factory's bay.
  - "Any reason" includes a rival's bomb, a hit on a factory without housing, and the mayor demolishing it.
  - The message line tells the whole team: "Orb factory destroyed: your orb is gone".
  - A factory that only stops (no housing, or its research is gone) isn't destroyed, so everyone keeps what they carry.
  - **What was already placed is switched off** (owner: "Switch them off"; "recovering from a destroyed turret factory might be
    impossible if you have to wait for them to spawn and get replaced"). Turrets of that type stop shooting, and mines or DFGs
    of that type don't go off, anywhere on the map. The other types keep working.
    - They stay where they are, still block the way if they did before, can still be destroyed, and still count towards the limits.
    - **20 s after the mayor has rebuilt the factory** they all work again. The new factory needs housing, as always.
    - A switched-off turret looks dark, so both sides can see it. Sleepers, mines and DFGs stay hidden from rivals.
    - Walls have nothing to switch off: they stay and keep blocking.
  - Shots already in the air keep flying, and a tank that is already frozen stays frozen for its 3 s.
  - Before the mayor demolishes a factory, the build menu says what will be lost or switched off.
- **Only one orb per team** (owner: "there is only 1 orb per team"), whether it is waiting on the bay or being carried. The
  factory starts the next one, 60 s of work, only after the last one is gone:
  - it was used on a city,
  - it was destroyed: three hits while it waits on the bay,
  - the orb factory was destroyed, wherever the orb was (a new factory costs 2,700 coins),
  - or the player holding it died, was fired, left or didn't come back in time.
- An orb can only be released on the command centre of an orb-able rival city. Anywhere else nothing happens and you keep it.

| Item | Made every | Carry | Use |
|---|---|---|---|
| Laser | 10 s | 1 | The first gun: fires straight bolts, without running out, until its tank is destroyed. At most 4 per city, one for each player (owner) |
| Medkit | 15 s | 2 | Full health at once |
| Bomb | 20 s | 2 | 5 s fuse, destroys the building it touches. Three hits disarm it |
| Orb | 60 s, one per team | 1 | Drop on a rival's command centre bay to destroy the city |
| Bazooka | 10 s, four per city | 1 | An upgraded laser (owner): a gun you keep until your tank is destroyed |
| Base turret | 20 s | 2 | Place within 12 tiles of one of your own buildings, see below. At most 10 of each type per city (owner), counting those on the bay, carried and placed; a lost one is made again |
| Plasma turret | 40 s | 1 | The same, with more health and damage. Counts towards the same 20 |
| Sleeper turret | 20 s | 2 | The same, but weaker and invisible until it fires. Counts towards the same 20 |
| Wall | 8 s | 5 | A block of 2 x 2 tiles, as big as a turret. Place in your own build area, the command centre's bay included, at most 60 pieces per city. Buildings, lava and rocks shape most of the streets, and walls close the gaps that matter. All 60 take one factory 8 minutes |
| Mine | 15 s | 3 | 60 damage, hidden from rivals, at most 20 per city |
| DFG | 15 s | 2 | Drop it anywhere, just behind your tank. Freezes the first rival who drives onto it for 3 s. At most 10 per city |

**Turrets can't be used to attack** (owner: "turrets cannot be placed offensively. they have to be within a certain distance of
a building"):

- Every type of turret has to stand within **12 tiles** of one of your own city's buildings, measured from the middle of the
  building. That is about how far out the farthest turrets stand in the owner's overhead pictures (6 to 12 tiles).
- Any building of yours counts, houses too. A rival's building doesn't, and neither do walls or other turrets, so turrets
  can't creep across the map.
- The rule is checked when you place one. If the building is destroyed later, the turret stays.
- While you have a turret in hand, the bottom panel says whether you can place it where you are.

**DFG (Disabling Field Generator)** (owner: "invisible DFGs ... that temporarily freeze/disable enemy tanks that drive onto
them ... its nice to use if you are getting chased"):

- A frozen tank can't drive, turn, shoot or use items for **3 s**. It takes damage as usual. At full speed that gives
  someone being chased a lead of 18 tiles, more than any weapon's range.
- It is used up by the tank it freezes. After that, the same tank can't be frozen again for 3 s, so a row of them can't hold it.
- It works **anywhere on the map**, not only in your own city. An eleventh one makes your city's oldest disappear.
- Your own team sees them and drives over them safely. Rivals, and rival bots, are told nothing until one goes off.
- An orb carrier can be frozen too.

### Pacing check

- **Starter city:** only the command centre, 700 coins, income 10/s (owner: no free house). That pays for a house, laser research
  and the laser factory: 30 s of research, then income 13.5/s and the first laser after about 45 s, one for all four players 30 s later. The nearest rival is a minute's drive away.
- **First turrets:** a second house, base turret research and its factory cost 700 coins after that. First turret after
  about **two minutes**, or sooner for a mayor who starts with turrets instead of lasers.
- **Fastest possible orb:** about **7.5 minutes** for a mayor who demolishes each research as soon as it has done its job, about
  8 for one who keeps it. That is with no defences at all. Carrying it to the nearest city (80 s) makes the first possible hit
  about **8 minutes** into the game. A normal city should take 10 or more.
- **Everything built:** 12,100 coins, so about 9 minutes for a mayor who never waits, and longer for anyone else.
- **Does it fit?** Easily: 36 buildings cover 1,296 tiles of a 120 x 120 area, 9%, and the 93 of the highest multiplier 23%. A city built like
  the owner's pictures is about 80 tiles across with its turrets, a 14 s drive. One that uses the whole area takes 20 s, but
  its turrets (20 in a bot's city, 30 at most) are spread thinner.
- **Can an orb be stopped?** Only before it is dropped, by killing the carrier or destroying the attackers' orb
  factory. Either way the orb is gone, so the attackers
  need at least another 60 s to make one and 45 s to bring it: 105 s of relief. From the city's edge to the centre is 60
  tiles, 13 s at a carrier's 4.5 tiles/s. Driving straight past one turret takes 6.2 s and costs 100 health, so **two
  base turrets on the route stop a lone carrier** who has no medkit, and so does a single plasma turret. Dodging helps only at the edge of their range. Walls on the bay buy time: each takes 12 lasers or a
  bomb. Raiders are half a minute away and can't get back in time, so **someone has to stay home**.
- **No farming a beaten team:** a new city can't be orbed until it is orb-able. That takes 11 buildings or an
  orb factory, and the mayor decides when. It can still be wiped out. (This replaces a fixed 4 minutes of protection.)
- **Old cities don't run away:** building and defence limits mean a city is complete after 9 minutes or more. A city that has
  stood for hours is no stronger than that.

## Roles

- **Mayor:** the city's administrator, and whoever started it (owner: "you are the only one that can make buildings, and you
  are able to accept or decline requests to join"). Coins belong to the city, and only the mayor spends them.
- **Join requests:** one at a time in the bottom panel's hint row: "Ann wants to join", with Accept (`Y`) and Decline (`N`).
  Others wait their turn. An unanswered request ends after 60 s and is never accepted by itself. Someone declined can't ask
  the same city again for 2 minutes.
- **Everyone, mayor included:** drives, fights, picks up items, places turrets, walls and mines.
- **Successor:** the mayor can name one human teammate as successor (owner: "you can set someone as your successor, who
  becomes the mayor if you die"), and change or clear it at any time.
- **When the mayor dies, a teammate still in a tank becomes mayor instantly** (owner: "an existing player that is alive and
  outside of the holding cell becomes mayor instantly. that goes to the player that has been on the team the longest if no
  successor is explicitly chosen or if the chosen successor is no longer there"):
  1. the named successor, if they are in a tank,
  2. otherwise the human in a tank who has been on the team longest. Time on the team runs from joining, and survives a
     disconnect if they return within 60 s.
  3. otherwise the bot in a tank who has been on the team longest, until a person is back in a tank.
  - It doesn't matter who killed the mayor, so a successor can seize the city by shooting them.
  - The old mayor comes back from the holding cell as a normal member. The new mayor starts with no successor named.
  - **Nobody in the holding cell is ever mayor** (owner: "mayors cannot be in the holding cell. by definition, they are no
    longer mayor if they are in there").
  - **A city never goes without a mayor, not even for a second** (owner). If nobody on the team, person or bot, is in a
    tank, the team has lost at once.
- **When the mayor leaves or disconnects,** the same order applies at once, preferring people who are connected. If the
  disconnected mayor is the only person in a tank, they stay mayor while that tank stands, for their 60 seconds at most.
  A mayor who returns after another person took over is a normal member.
- **Firing:** only the mayor can do it, and not to themselves. Firing the successor clears that choice.
- **Bots** can hold the mayor's post, but people always come first. More under [Bots](#bots).

## Screen and controls

The same parts as every other Nexin arcade game. Nothing new is invented where a shared part exists.

```
┌ goal: Score 1,240        ┬ coins · housing ┬ message line          ┬ fps/ping ┐  40 px
├──────────────────────────┴─────────────────┴───────────────────────┴──────────┤
│                                                                              │
│                         play view: only city pointers at the edge            │
│                                                                              │
├─────────────────────────┬──────────────────────────────┬──────────┬──────────┤
│ message log             │ Laser Rocket Medkit Bomb Mine│ minimap  │ players  │  194 px
│ you: health, carrying   │ DFG Turret Wall Build        │          │ + scores │
└─────────────────────────┴──────────────────────────────┴──────────┴──────────┘
```

| Element | Shared part | Shows here |
|---|---|---|
| Main menu | New full screen in the shared stone and iron look | Start a city, or the list of cities with mayor, free seats and an Ask to join button; your score and the top 10 |
| Join requests | The hint row, with two buttons added to it | Mayor only: who is asking, Accept, Decline |
| Top bar | `hud.goal`, `hud.resources`, message line | Your score; coins with income, buildings with housing/buildings that need it; "Your city can now be orbed" |
| Bottom left | `Hud({ log: true })`, `hud.select` | What happened; your health and load, or the building under the cursor; holding cell countdown |
| Tiles | `CommandBar`, fixed 5 x 2 grid of 70 px (Chonk's) | Laser, Rocket, Medkit, Bomb, Mine, DFG, Turret and Wall with counts, and Build: 9 of 10 cells. **One Turret tile for all three types:** its key again switches between base, plasma and sleeper. Two things have no tile, to save cells: grabbing (`F`), and the orb, which shows in the panel at the left while you carry it and is dropped with `E` on a rival's command centre bay. Item you can't use yet = dimmed |
| Players | `hud.teams` | Your own city only: names and score this visit. Nothing of rivals (owner: "you learn about a city by visiting and observing it"): a page is never sent their players, score, kills or falls, except names it has met |
| Bots may join | A switch at the top of the player list, mayor only | On or off |
| Your team | The player list, made clickable for the mayor | Click a teammate to name them successor or fire them (firing asks once to confirm). "Successor" shows beside the name |
| Build list | A plain dropdown at the mouse, on right click or `B` (owner: "it should just be a dropdown when you right click instead of these huge icons") | A row per building that can be built now, with its price, and Tear down. Four lines below say what the row under the mouse does. It never resizes while open |
| Minimap | Skimmer's bottom-panel minimap, made shareable | Terrain, you, your city and teammates. Never rivals |
| City pointers | The arcade's edge markers (iron plaques) | Direction to each orb-able rival city, with its emblem. The only thing drawn over the play view, because the owner asked for it there |

At 1280 px wide this fits: log 340 + tiles 374 + minimap 174 leaves two 168 px player columns.

**Controls:** `W` drives forward, `S` reverses, `A` and `D` turn. `Space` or left click fires straight ahead: your bazooka if you have one, else the laser (owner: "make spacebar fire the weapon").
Right click opens the build list where the mouse is (owner). `1`-`8` uses an item. The mouse is only for the build menu, placing buildings and the player list.
`F` grabs from a bay, `Y`/`N` answers a join request, `B` opens the build menu, `Esc` closes or cancels. No Stop key, because there
are no move orders. The build menu never opens by itself. Everything else is on a tile, and the hint row shows `F` or `E` when
you are on a bay where it works, so no key has to be memorised.

**Feedback in the world, not on top of it:** damaged buildings smoke, a building without housing goes dark, a carried
orb glows and hums, and an orbed city goes up in one blast. No rings, target circles or floating banners.

## Look and sound

- **Theme: tanks and small industrial cities**, as in the genre (owner, 2026-12-31). This is an exception to Nexin's
  realistic-fantasy house style, like Skimmer's space theme. Don't convert it to fantasy.
- Seen from above, realistic and matte, pre-rendered from CC0 models into sprites. **No placeholder graphics, ever** (owner, 2026-12-31: "you
  cannot use placeholder graphics though"): a build goes on the site only when everything it shows has its real, styled art,
  the first drivable tank included.
- The holding cell needs a tank driver on foot, wearing the city's colour, with standing and walking animations. The driver
  is small next to a tank but must still read as a person from above.
- **Each team has its own colour** (owner, 2026-12-31: "lets make each team have its own color. the original was just red and
  blue"): red, blue, green, yellow, purple, cyan, pink and white, enough for 8 cities. No orange or brown, which would get
  lost against lava and rocks. Everyone sees the same colours: the red team is red on every screen.
  - The colour covers most of the tank, seen from above, and a clear part of every building, turret and wall. Shots, the driver
    on foot, the minimap, the player list and the pointers to cities use it too.
  - A city keeps its colour until it is destroyed. A new city gets a colour nobody is using.
  - Each colour has its own emblem, on tanks as well, for people who can't tell some colours apart.
- HUD: the existing stone and iron look, unchanged. Build-menu icons are renders of the actual buildings.
- Sounds: real CC0 recordings only, low and full. The orb's hum and blast matter most.

## How it would be built

**Small builds along the way** (owner, 2026-12-31: "be sure to push incremental builds so i can start giving feedback along the
way"): 1. drive and shoot on the map; 2. cities, money, factories, turrets; 3. orbs, mayors, bots. Each goes on the site as soon
as it is tested and its art is in.

The technical plan is [docs/tech/nexin-tanks.md](../tech/nexin-tanks.md). In short:

- **One server per game**, removed when the last person leaves. An update never ends a running game: it stays on the version
  it started on, and new games use the new one.
- **A crash or power loss ends that one game** until step 6 adds saving and resuming. Scores are saved from the start, every
  30 s and when someone leaves.
- **The server decides everything,** and a browser is only sent what is on its player's screen.
- Your own tank moves instantly; the server corrects it.
- Everything runs on the Pis. No new AWS cost.
- Sizes 6 and 8 go live only after they are measured with the real game on a Pi.

## Accounts and guests

Owner, 2026-12-31: "this probably means that we need to address the fact that accounts are ephemeral. id solve this by
supporting authenticated accounts and guest users. guests cannot use the name of users in the database".

This is launcher work, useful to every game. It replaces the 2026-11-28 decision that guest and Discord names may collide
(matchmaker-vision Q27).

**Today:** Discord sign-in already makes a lasting account: a row in the database with a permanent id. A guest is only a
name in a browser cookie, kept for up to a year and stored nowhere else. Nothing stops a guest using a Discord player's
name, and two Discord players can show the same name.

| | Account | Guest |
|---|---|---|
| Gets in by | Signing in with Discord (no passwords) | Typing a name |
| Name | Reserved, unique on Nexin | Any name no account has. Two guests may share one |
| Can play | Everything | Everything |
| Scores | Kept | This visit only |

**Name rules**
- An account chooses its Nexin name at first sign-in, prefilled from Discord. Changing the Discord name later doesn't change it.
- Names are compared ignoring case, spaces, accents and look-alike letters, so "Brian", "BRIAN" and "Br1an" count as one name.
- A guest who types an account's name is told: "That name belongs to a player. Sign in, or pick another."
- **A guest already using a name that an account then takes** picks a new one the next time they open the launcher or join
  a game. Nobody is renamed in the middle of a match.
- Existing Discord players keep their current name. If two share one, the older account keeps it and the other is asked to choose.

**What changes:** a unique name column on the matchmaker's user table, the check in guest naming and in joining, a
"choose your name" screen, and passing on to the game whether a player is an account or a guest (the
ticket already says so).

## Later: a gunner in your tank

Owner: "there was a mechanic in the game Infantry where you could join another person's tank as a gunner that can shoot in
other directions. i really liked that mechanic and we should design for that possibility later. at first, there wont be
enough players so everyone will have their own tank".

**Not in the first version: everyone has their own tank.** The idea for later, to be worked out with the owner:

- A player rides in a teammate's tank. The driver keeps driving and shooting straight ahead; the gunner has their own gun
  that turns any way, aimed with the mouse. Its shots fly straight too.
- The price is one tank fewer on the map: two players share one target and one health bar, and both go to the holding cell
  when it is destroyed.

**What the first version does so this fits in later**, at almost no cost:

- **The tank model has a separate turret on top** (owner, 2026-12-31: "ideally the tank you choose would have a seperate turret on
  top that could be controlled by another player if we decide to support that later"). Hull and turret are separate pictures from
  the start. For now the turret is locked facing forward, because tanks shoot straight ahead.
- Players and tanks are separate things in the code (the holding cell needs this already: a player there has no tank), and a tank has a list of seats. For now there is one seat: the driver.
- Every gun has its own direction. For now it always equals the tank's.
- The tank is drawn as body and gun in separate layers, and there is room for a second gun on top.
- Score, death, firing and "is everyone dead" count players, not tanks.

## As built

- **Bots** (build 3) come from the first building a person places. They leave a city alone for its first 4 minutes, wait 14 to 22 s in the
  main menu after losing theirs, and leave its ground to people for 90 s while another site is free. A bot reacts after about half a
  second and its aim is a little off.
- **Bot cities:** three styles (fortress, raider, rush), each drawn twice, by a program that tries hundreds of layouts and keeps one
  that passes all seven checks. In a city that people built in, a bot mayor adds buildings and turrets, but no walls.
- **Scores** last as long as the game does; keeping them between games comes later.
- **No warning yet** when a building would close the last way to a bay.
- **Every item has its own tile** (owner: every item is usable by each player): 7 x 2 tiles. `Space` or the left button fires what you have, rockets first, `9` drops the orb,
  `1`-`8` use medkit, bomb, mine, DFG, wall, base, plasma and sleeper turret at once; `F` takes what lies on the bay, `B` builds, `T` shows the city.
- **People panel** (`T`) instead of `Y`/`N` and a clickable player list: let in, decline, successor, remove. The tile lights up when somebody asks.
- **Grid** (owner 2026-12-31): buildings stand on a grid and are 3 x 3 of its squares; a square is 2 tiles, lined up with the command centre.
  Tanks and everything they put down (turrets, walls, mines, DFGs, bombs) stand exactly where they are put, on no grid. Each of them, a tank and the orb too, fits easily in one square (2 x 2 tiles).
- **Placing:** the building follows the mouse. Red: no room. Amber: no housing there, or it takes another building's housing (that one is
  marked). Shift + click places more. Tear down: click a building; no coins back.
- When your city's last tank goes up you see it for 1.6 s before the main menu comes.
- Numbers of our own, open to change after playing: at most 20 houses, a bay holds 2 loads, a hospital heals 20 a second, lasers fly 28 tiles a
  second, 50 coins for a rival tank and 100 for a building, 2 minutes before you may ask a mayor who said no again, rockets fly 24 tiles a second.
- Walls are square blocks of 2 x 2 tiles, one per use.

## Build steps

Each step ships with its tests. The game stays unlisted until step 3 is live and playable.
Accounts are a separate piece of launcher work that can happen alongside; Discord accounts can already keep scores without it.

1. **Numbers and art brief.** Game-designer checks the tables above by arithmetic; art-director writes the look guide.
2. **Drive and shoot.** Map, tanks, shooting, holding cell, prediction, HUD, main menu, its own server
   per game, 4 city sites, first styled sprites.
   *Tests: collisions, damage, input checks, HUD size never changes, an update leaves a running game alone.*
3. **A city worth raiding.** Coins, houses, research, factories, build popover, laser, turret, wall, bomb, orb,
   join requests, saved scores and simple bots that start and join cities, with one good city plan (the fortress). **First version people can play.** *Tests: every city plan passes its seven checks at every stage, a bot that inherits a city never closes the last way in and never makes the weakest way in weaker, no bot exists before the first building a person places, one person alone at the default size gets 11 bots, two rival cities and a vacant site, a game ends when its last person leaves and never while a person is in it, 10 minutes without input kicks anyone in any state, a bot becomes mayor only when no person is in a tank and hands over to the first person back in one, a bot mayor spends nothing and fires nobody while people are on the team, bots never claim the last open site, never join when the mayor's switch is off and never leave to make room, a team never has two orbs, the next starts only after the last is gone, dying erases all carried items, a city is orb-able exactly at its orb research or 9 research facilities and factories and stays so, all housing rules hold at 0.5, 1, 2 and 3, the closest buildings get housing first whatever order they were built in, nothing beyond 30 tiles is served, a factory stops without its research, pointers never show other cities, nothing off screen is sent, unlock order, build limits, a tank never moves or shoots sideways, no projectile ever changes direction, a turret always fires while it has a target in range, turrets hit a tank driving straight with exactly 100% of shots at every angle, distance and speed and miss one that dodges, an orb destroys everything at once and only on an orb-able city, orb score by size, a bot is never mayor while a person on the team is in a tank and always has a person as successor if there is one, only the mayor can build or answer requests, on the mayor's death, leaving or disconnect the successor takes over if in a tank and otherwise the longest-serving human in a tank, then the longest-serving bot in a tank, never anyone in the holding cell, a city is lost the instant nobody on the team is in a tank, a city has a living mayor on every tick, a disconnected tank stands still and can be destroyed, an orbed or wiped-out team lands on the menu, shots and turret bullets hit teammates in their path, a turret keeps firing with a teammate in the way and its victim counts for the rival it aimed at, killing a teammate scores nothing, own shots leave own buildings unharmed, a player in the holding cell is on foot and has no tank, one person or bot still in a tank saves the city, a dropped player gets their seat back within 60 s but not after or when fired, scores survive a restart and are never counted twice, view size and step time.*
4. **Playtest and fix the first 10 minutes.** Nothing new until they are fun.
5. **The rest of the items.** Medkit, hospital, rocket, plasma and sleeper turrets, mine, DFG. *Tests: hidden things never reach a rival's browser, a DFG freezes one rival once and never a teammate, no turret can be placed more than 12 tiles from your own building, coins never go below 0, a factory without its research earns but makes nothing, destroying a factory clears its item from every teammate and its bay, switches off what it had placed until 20 s after it is rebuilt, and leaves walls and other items alone.*
6. **Full games and big maps.** 4 full cities, ruins, saving and resuming after a crash, a 24-hour run, speed measured on a Pi, then sizes 6 and 8.
7. **Better bots.** The other two city plans, reacting to raids, attacking a maze turret by turret, orb runs, hitting a rival's orb factory while its orb is on the way, home defence, teamwork with a human mayor.
8. **Finish.** Remaining art, sounds, launcher picture.

**Later, only if wanted:** a gunner seat (the owner wants this one, once there are enough players), flares, saved city layouts, ranks, weekly scores.

## Done means

From the launcher, one person creates a game with the default 4 city sites and another joins it from a second browser. They
start different cities, with bots filling most other seats. Before that, one person plays a whole game alone with 11 bots, from
starting a city to landing an orb, and the game ends when they leave.
Each builds a base turret factory and places a turret; one bombs a building and lands an orb. The beaten player lands on the main
menu, asks to join the winner's city, is accepted, and can't place buildings there. The mayor names them successor and
dies: now they can build and the old mayor can't. They leave and start their own again. An update goes out: both play on without
noticing. The server is killed (from step 6): both are back in their cities. One player has an account, leaves, comes back the
next day in another browser and finds the same score. The other is a guest and can't take the first one's name. Along the
way: nothing covers the play view except the city pointers, the HUD never changes size, there are no console errors, and the limits in the technical plan hold.

## Main risks

| Risk | Answer |
|---|---|
| Only the mayor builds, so others feel left out | Everyone places defences and raiding funds the city. Watch for it in step 4 |
| Shut out: every site taken, and every mayor says no | Wait in the menu until a site opens, or create or join another game, perhaps a bigger one |
| **A maze is too hard for one person with three bots** | Cities start open and close up over 9 minutes or more, so early raids are easier. Check in step 4 whether someone alone can still break a complete one; the plans can leave out turrets |
| Turtling behind 30 turrets | One shot and out beats a turret, bombs clear walls, and a turtling city scores nothing |
| **A city without teammates is fragile:** one death ends it, however new it is | Bots join by default and can hold the mayor's post, so this only hits mayors who switch them off or are very quick to die. Try it as written in step 4. If it feels unfair, the smallest fix is that a city can't be wiped out before it is orb-able, or that the rule needs 2 or more players |
| Staying small forever to avoid orbs | A small city can't make orbs, has few items, and can still be wiped out |
| **15 s in the cell makes wipe-outs easier:** two players only have to die within 15 s of each other | Check in step 4 how often small teams lose a city this way. The wait is one number to change |
| **Long drives feel empty:** a minute each way, and a bomber carries only 2 bombs | Interesting country between cities, and step 4 checks how long players go without something to do. Tank speed, carry limits and distance are single numbers |
| **A traitor:** someone joins, then shoots teammates or the orb carrier | The mayor chooses who joins and can fire them at once. But whoever shoots the mayor may become mayor, if they are the successor or have been on the team longest. Check in step 4 whether that is enough |
| **A DFG next to a plasma turret is a sure kill:** 3 s frozen, 2 s to destroy | Intended (owner: "that's how that works"). If it is too strong in step 4, plasma gets a little weaker (owner), not the DFG: at 14 damage instead of 20 it needs 3.5 s, so a tank at full health just survives one freeze |
| **Bot cities look random or play badly** (the owner's biggest worry) | Drawn plans with calculated checks, one good plan before the first playable version instead of three weak ones. Look at them on the preview page first |
| **Losing a turret factory may be impossible to recover from** (owner) | Placed turrets, mines and DFGs are switched off, not lost, and work again 20 s after the factory is rebuilt (300 coins). If they disappeared, 20 base turrets would take 6.7 min to make again. The owner may revisit this after playtesting: it is one setting (switched off / disappear / keep working) |
| Hunting tanks replaces orbs | A wipe-out scores a quarter of an orb. Check in step 4 that orbs still happen |
| **An orb feels sudden:** you see only your screen, so a city can vanish before most of the team knows of a raid | That is the rule as given. If it feels unfair in step 4, the smallest fix is a message to the team when an orb carrier enters the city |
| A strong city sits on top forever | Cities are complete after 9 minutes or more, they are worth the most to everyone else, and rivals can gang up |
| A quiet game feels dead | Bots keep it nearly full |
| Bots hold the seats when friends want to play together | Bots don't fill the last vacant city, and a mayor can switch bots off or fire them |
| Updates interrupt an endless game | Updates leave running games alone; saving and resuming after a crash comes in step 6 |
| Too much to learn at once | Only houses and lasers can be built at first; the unlock order introduces items a few at a time |
| Numbers are untested | They are arithmetic, not playtest results. Step 4 exists for this |

## Questions

All six are answered. Everything else in this doc is a proposal the owner can change.

1. ~~Theme~~ answered 2026-12-31: **tanks and industrial cities**, like the original (owner: "Tanks and industry").
2. ~~Losing your city, and match or world~~ answered 2026-12-31: **an endless game with no time limit and saved scores**. Players
   create it and pick the map size (default 4 city centres).
   A beaten team goes back to an in-game main menu to start a new city or ask to join one.
3. ~~How accounts sign in~~ answered 2026-12-31: **Discord only**, no passwords.
4. ~~Who builds~~ answered 2026-12-31: **only the mayor**, who is the city's administrator and accepts or declines join requests.
   If the mayor dies, the successor takes over, or else the teammate who has been there longest. If nobody is left who can be mayor, the city is destroyed.
   Added since: at most 4 players per city, firing, 60 s to rejoin, and 15 s in a holding cell after dying.
5. ~~What you can see~~ answered 2026-12-31: **only what is on your screen**, plus edge pointers to orb-able cities.
6. ~~Name~~ answered 2026-12-31: **Nexin Tanks** (owner: "lets just call it Nexin Tanks"), slug `nexin-tanks`.
