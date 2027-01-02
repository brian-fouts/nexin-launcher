# Nexin Siege: Bug Hunt (second map)
2027-01-02, game-designer. **H1 is built**, server and page ([as built](../tech/nexin-siege.md#bug-hunt-h1-as-built-the-server-2027-01-02)), and waits for its reviews: players can't pick the map yet. Soldier rules: [nexin-siege.md](nexin-siege.md); soldier numbers:
[nexin-siege-balance.md](nexin-siege-balance.md) ("Balance"); limits: [technical plan](../tech/nexin-siege.md); look: [art guide](../art/nexin-siege.md).

- **Owner:** "i want the other modes available through the map selector"; "start with twin peaks, and then move onto bug hunt"; no approvals or questions while away.
- **Everything below is *default*** and stands until the owner says otherwise. **(assumed)** = a guess the first playtest replaces. By formula only, nothing simulated.
- **About the original** we know only that its Bug Hunt was co-op, people against AI aliens. Creatures, names, map and rules here are our own. "Bug Hunt" is the working name in docs; the selector shows **"The Diggings (co-op, 1 to 12)"**.
- **Changed 2027-01-02:** everybody runs 25% slower (owner: "move speed is too fast") and ammo is bought (owner: "ballistic has ammo that you have to purchase"). So creatures move at 75%, five warnings are longer, pushes get 10 s more for
  the walk, and every nest has an **ammo crate** (section 9). Times to get clear are worked out again with the soldiers' real top speeds.

## 1. In short
| | First map | The Diggings | Why |
|---|---|---|---|
| Against | everyone outside your team | creatures; **every person is on one side** | co-op is the point |
| Goal | hold the flag 60 s | shut 3 nests, then kill the Delver, while your **generator** stands | going out and coming home are both needed, so guns, turrets and car all count |
| Soldiers, classes, guns, weight, shop, turrets, car, respawn | | **exactly the same** | one set of soldiers for all maps |
| Length | up to 20 min | about 16 min, 20 at most | same evening slot |

**What makes it fun**
- **Two jobs, one squad:** push out to shut a nest, then race home before the surge hits what you built.
- **Every creature asks for a different answer**, so someone is glad you picked your class. No creature needs one certain class.
- **What you build gets used.** Each surge tests the turrets and barricades you just put down.

## 2. A match
| Stage | Time | What happens | New here | Load |
|---|---|---|---|---|
| Ready | 0:25 | shop, build; nothing attacks | the camp | - |
| Push 1, west nest | 2:25 | shut 3 mouths, then the core | **Scuttler**; **Slinger** from the second mouth on | 0.56 |
| Surge 1 | 1:00 | creatures dig up near the camp and go for the generator | defending | 0.59 |
| Quiet, after every surge | 0:45 | shop, build, repair | | - |
| Push 2, east nest | 2:25 | the approach is soft earth | **Moundjaw** | 0.75 |
| Surge 2 | 1:00 | from two sides | **Plateback**, breaker of turrets | 0.68 |
| Push 3, north nest | 2:25 | the largest nest | **Tender** | 0.76 |
| Surge 3 | 1:00 | from three sides, all kinds | the mix | 0.76 |
| The Delver | 2:30 | the boss walks to the generator with a last wave | **boss** | 0.76 |

- **Times are targets.** A push ends when the nest is shut; 15 s of visible digging comes before each surge. Sum: 16:10. That leaves 3:50 for slow pushes. **A surge ends** when all it sent are dead. With 12 or more people a surge takes about 1:20 (section 7).
- **Win:** the Delver dies while the generator stands. **Lose:** the generator breaks, or 20:00 passes. There are no lives to run out of: dying costs you time, as on the first map. **Losing is readable:** the HUD says where a surge comes from and what the generator has left; the result names the stage, what did most damage to the generator, and one thing to try.
- **Nest:** 3 mouths (holes creatures climb out of) and a core that opens when all 3 are shut. Shutting a mouth removes its share of the creatures still to come, so a fast crew fights fewer.
- **Generator:** 900 health x strength (section 3). Creature bodies and lumps hurt it, people can't. It regains 25% of full in each quiet; an engineer repairs 20/s, as anything else.
- **During a push** 10% of its creatures raid the camp in small groups, so turrets at home earn their keep and one person can stay without being bored.

## 3. People, bots and difficulty
`strength S = people + 0.6 x bots - 0.2`, set at the start of each stage. People without input for 30 s don't count.

| People | Bots (auto) | S | Creatures alive at most `floor(2 + 3 x S)`, at most `40` | Generator | Delver |
|---|---|---|---|---|---|
| 1, bots off | 0 | 0.8 | 4 | 720 | 1,920 |
| 1 | 3 | 2.6 | 9 | 2,340 | 6,240 |
| 6 | 0 | 5.8 | 19 | 5,220 | 13,920 |
| 12 | 0 | 11.8 | 37 | 10,620 | 28,320 |
| 24 | 0 | 23.8 | 40 | 11,430 | 57,120 |

- **Scales with S:** how many creatures come, how many at once, health of nest, generator and Delver. **Never scales:** a creature's health, speed or damage, so what you learned stays true.
- **Join** at any time: difficulty goes up only at the next stage. **Leave:** what is still to come shrinks at once; damage already done keeps its percentage.
- **Bots are soldiers** under the first map's rules. Auto fills up to **4 soldiers**, one each of medic, heavy, engineer first (whichever jobs people lack), and makes room for people. Host may set 0 to 12. At most 24 soldiers in all: creatures use the server time that bots use on the first map.
- **Alone** works with or without bots: 4 creatures at most, and no creature needs a second person (a rifleman can walk round a Plateback). Bots never decide for a person.
- **Lobby settings:** map, bots, bot skill, and **threat** (easy 0.8, normal 1, hard 1.2; multiplies creatures and health). No flag setting.
- **Teams of up to 10 stay** as squads for friends: tag, team list, paying together. **All teams are allies**: shots pass through, medics heal anyone, everyone sees the whole side, sensors and turrets serve all. All are blue.
- **Building limits for the whole side**, on top of the first map's per engineer and per team: turrets `2 + S / 3`, 10 at most; cars one per 8 people begun, 3 at most. Otherwise 24 people in tiny teams could pile up 48 turrets.

## 4. Creatures
Stone-and-metal eaters: low, many-legged, shells like split slate. They come for the generator and turrets because those are metal.

| | **Scuttler** | **Slinger** | **Moundjaw** | **Plateback** | **Tender** |
|---|---|---|---|---|---|
| Job | swarm, gets you moving | makes you strafe | punishes one fixed path | breaks turrets and barricades | mends the others |
| Outline from above | flat oval, 0.8 m, six legs | tall, narrow, long tail arched over its back | broad wedge head, short body, 1.6 m | wide slab, 2 m, like a walking door | round and pale, feathery arms, 1.2 m |
| Health | 30 | 80 | 90 | 300; front third is plate | 120 |
| Speed, m/s | 5.25 | 3.4; backing off 3.0 | 3.75; 2.6 under earth | 2.4; charge 6.75 | 3.75 |
| Attack | leaps 1.5 m and bites 8, every 1.2 s | lump 18, every 2.5 s; 10 m/s, radius 0.2, reach 13 (8 up, down) | snap 35, then 4 s in the open | charge 45, 8 m straight; 100 to anything built | none; heals one creature 10/s within 5 m, standing still; stops 3 s when hit; flees soldiers within 8 m |
| Warning | 0.4 s crouch | 0.7 s tail draws back | 1.0 s earth bulges, 1 m round, seen by all; the snap comes 0.14 s later | 1.1 s lowers head and scrapes | - |
| Beat it | shotgun, machine gun, gun turret, grenade | strafe; battle rifle outranges it (14) | sensor; stay on metal floor; grenade | go round it; rockets; bounce shots into its back; blade | sniper, blade, a flank |
| Sees hidden | as a player | as a player | no, hears only | as a player | as a player |

**Rules for all of them**
- **Any hit above 10 damage is announced for at least** `0.52 s delay + time to get clear` (Balance section 3). Needed for a rifleman / heavy: Moundjaw 0.91 / 1.02, Plateback 0.86 / 0.95. Lumps: safe from 7.4 m, a heavy from 8.0 m. The aim is fixed when the warning starts (the Slinger's when the lump leaves, so its 0.7 s are no dodging time; a **Scuttler's when it leaps**).
- **A Scuttler's bite:** it stops 1.25 m from your edge (2 m if it was already on you), crouches 0.4 s and keeps turning to you, then leaps up to 1.5 m straight ahead in 0.13 s and bites where it lands, 1 m far and 60 degrees to each side. Walls, safe areas and whoever it meets stop the leap. Walking sideways is not enough any more; killing it, or being gone, is.
- **Plate:** bullets and bolts from the front 120 degrees and blades there do 25%. Blasts and rockets ignore it, and rockets do x 2.5 to a Plateback, as to vehicles: 2 rockets. It turns at 65 degrees/s; a rifleman circling at 3 m does 86, a heavy 69. After every charge it is stuck for 2.5 s, counted from its standstill, also when it hit nothing: then it skids to a stop within its 8 m, and hurts nobody once it skids. It climbs out of a hole on its side, in the usual 1 s, because the plate is wider than the hole; until it stands, the plate protects nothing and every hit does full damage. Rocket turrets aim at Platebacks and the Delver.
- **Hidden Moundjaw = an invisible infiltrator, same rule:** shimmer within 6 m in front, sensors show it to all and let turrets fire; a hit brings it up. Only in soft earth, never under metal floor, never within 4 m of a doorway.
- **A Moundjaw forced up** without a strike (hit while hidden, or at the edge of soft earth) surfaces in 0.7 s, with no warning and no damage. It stays up at least 2 s and can strike again only after digging in (1 s) and a full
  warning. A hit after the earth has begun to lift doesn't stop the strike; only its death does.
- **Movement:** on the ground, round corners, never through walls or safe areas. They don't block soldiers and keep 0.9 to 1.0 m apart from each other (middle to middle, Scuttlers; bigger kinds by their size). The server stops a creature before its warning starts: the warning's time counts from the standstill. They climb out of a mouth in 1 s, can be hit then, and can't attack before they are out.

**What they know (fair senses)**

| Sense | Rule |
|---|---|
| Sight | 12 m, up and down 8; front half, 4 m behind; walls block. Never more than a player's view |
| Hearing | gunfire 20 m and building 12 m along walkable ground; gives a place, not who |
| Memory | goes to where it last saw or heard you, searches 5 s, then back to its job. One that sees you calls others within 10 m to the place |
| The map | knows where the generator and ways are (they don't move); never where people or new turrets are |

- **Invisible infiltrators:** not seen, except by shimmer within 6 m in front for 0.5 s, like a person. Then it snaps at that place. Firing gives a place to hearing.
- **Turrets:** attacked once seen or when they fire. Slingers outrange gun turrets (13 against 10): 250 health lasts 35 s against one, so turrets need people near them.
- **Barricades:** creatures take the open way if it is at most 15 m longer, else bite through. So barricades steer them, never lock them out; the last way in can't be closed (tech B1).
- **Who picks what:** Scuttlers the nearest thing they see; Slingers people first, backing off inside 4 m; Platebacks built things first; in a surge, all go to the generator unless someone is in sight within 8 m.

**The Delver (boss):** 5 m long, 2.6 m wide, a plough-shaped head, eight digging legs. Health **2,400 x S**. Speed 2.25 m/s. Head and shoulders are plate; rockets do x 1, so two heavies don't end it in seconds.

| Attack | Warning | Does | Your answer |
|---|---|---|---|
| Plough charge, 15 m at 7.5 m/s | 1.3 s (needed 0.98 / 1.10) | 60; destroys turrets and barricades | stand before a rock pillar, step aside: it is **stuck 4 s, side open** |
| Head sweep, 4 m half circle | 1.6 s (1.31 / 1.52) | 40 | stay behind or beyond 4 m |
| Digs under, comes up, 3 m round | 1.8 s (1.36 / 1.58) | 50 | leave the bulge; its back is open 3 s after |

- At 66% and 33% it digs under and two mouths open near the camp. It never heals, can't enter halls, and avoids a pillar for 30 s after two stuck charges there. At the generator one bite takes 8% of full and 8 s: 100 s undefended. After each bite it makes one attack on somebody it sees within 12 m, if there is anybody (about 6 s). So defenders on the spot nearly double the time; nobody can lead it away for good. One hit never kills a healthy soldier (60 through a vest: 51).

## 5. Time to kill
`time = (hits - 1) / shots per second + reloads`, hits = `health / damage`, rounded up; every shot hits. Seconds:

| | Scuttler | Slinger | Moundjaw | Tender | Plateback, behind | Plateback, front |
|---|---|---|---|---|---|---|
| Assault rifle | 0.4 | 1.4 | 1.6 | 2.2 | 5.8 | 29 |
| Battle rifle | 0.5 | 1.0 | 1.5 | 2.0 | 5.5 | 25 |
| Submachine gun | 0.6 | 1.9 | 2.0 | 2.7 | 8.7 | 37 |
| Shotgun, 6 m | one | 0.9 | 0.9 | 1.8 | 4.5 | 24 |
| Heavy machine gun | 0.3 | 1.2 | 1.3 | 1.8 | 4.8 | 24 |
| Rocket | one | one | 2.0 | 2.0 | 2.0 | **2.0** |
| Plasma sniper | one | one | 2.5 | 2.5 | 7.5 | 36 |
| Blade, front / from behind | one / one | 1.3 / one | 1.3 / 0.7 | 2.0 / 1.3 | - / 2.0 | 23 / - |
| Gun turret | 0.6 + 0.5 lock | 1.8 | 2.2 | 2.8 | 7.4 | 30 |

## 6. How much comes
`E = 50 damage/s x 0.75 reloads x 0.8 hits x 0.6 of the time firing` = **18 health a second per soldier** **(hits and firing time assumed)**.
`budget = load x E x time x g x S`; `g` is what shopping, turrets and car add **(assumed)**. Creatures are bought from the budget by the mix.
`time` is time to fight: 2:15 of a push's 2:25, the other 10 s are the longer walk since soldiers are slower. Of a nest's health half counts in the budget, since the nest stands still and is hit by every shot.

| Stage | g | Budget per S | of it nest or boss | Mix %: Scuttler / Slinger / Moundjaw / Plateback / Tender | Creatures per S | Damage taken per S |
|---|---|---|---|---|---|---|
| Push 1 | 1.00 | 1,820 | 1,300, counted half | 80 / 20 / - / - / - (H1: Scuttlers only, 39) | 29 | 170 |
| Surge 1 | 1.10 | 700 | - | 80 / 20 / - / - / - | 17.5 | 104 |
| Push 2 | 1.10 | 2,005 | 1,700, counted 850 | 70 / 18 / 12 / - / - | 25 | 100 |
| Surge 2 | 1.25 | 920 | - | 74 / 18 / - / 8 / - | 12.2 | 20 to 100 |
| Push 3 | 1.25 | 2,310 | 2,200, counted 1,100 | 60 / 17 / 10 / 6 / 7 | 15.5 | 130 |
| Surge 3 | 1.40 | 1,150 | - | 64 / 18 / 6 / 8 / 4 | 14 | 20 to 120 |
| Delver | 1.45 | 2,975 | 2,400, counted 2,000 | 70 / 18 / - / 8 / 4 | 12.4 | 60 + boss |

- **Pressure:** damage one creature does before it dies, through a vest **(assumed)**: Scuttler 5, Slinger 9, Moundjaw 15, Plateback 13. So each stage costs about one full health bar: one death or two to three medkits each, or a medic for 13 s. That is why medics matter and nobody is safe.
- **Nest:** each mouth a fifth of the nest's health, the core two fifths. Alone in push 1: mouths of 208, core of 416.
- **Packs:** in a push the whole alive limit at a time, at least 4 s apart (below S 2 half of it, 5 s apart); in a surge half of it, 5 s apart. Never from a mouth or hole with someone within 3 m, unless all are taken: nobody can switch a nest off by standing there. In a push they start when somebody comes within 30 m **on foot** (length of the way, not the straight line) or a shot is heard. After 2:25 the nest goes on at half rate (8 s, below S 2 10 s) **without pay**. Budgets count a Plateback as 480 (half the hits land on plate: `300 / 0.625`) and the Delver as 2,000 x S (30% on plate).
- **Still targets count half** (nests 2 and 3 as nest 1): every shot hits a mouth and people fire 90% of the time, 34 health/s instead of 18. The Delver is huge but makes you dodge: 28 health/s, and 30% lands on plate, so 2,400 count as `2,400 / 0.775 x 18 / 28` = 2,000. About 75 s of shooting plus 37 s for its last wave, of 150.

**From H2 on** (formulas of averages, not matches; **assumed**: on moving people a Scuttler does 3.9 damage a second, a Slinger 1.8, a Moundjaw 1.7, a Plateback 2.4)

| | S below 2 | S 2 to 12.7 | S above 12.7 |
|---|---|---|---|
| Pack in a push, part of the alive limit | half | three quarters, rounded up | all of it |
| One pack to the next: push 1, 2 / push 3 | 5 s / 6 s | 5 s / 6 s | 5 s / 6 s |
| Surges | half, 5 s | half, 5 s | half, 5 s |

Push 1 changes to this when its Slingers come; with Scuttlers alone it stays as H1 has it, except below S 2: there half the limit every 5 s from now on (one bot alone took 151 to 176 s and died once or twice).

**More than 12 people.** The alive limit reaches 40 at S 12.7. From there on more bodies can't come, so heavier ones do:
- `mean cost of a creature x (1 + (S - 12.7) / 20)`, by fewer Scuttlers; the other kinds keep their shares among each other. The budget per S stays. This replaces the doubled Plateback share from S 11.
- **The generator's health stops growing at S 12.7** (11,430): only 14 Scuttlers find room around it, since its back stands against rock. Otherwise 24 people could leave it alone for 167 s.

| Mix % at 24 people (S 23.8) | Scuttler | Slinger | Moundjaw | Plateback | Tender |
|---|---|---|---|---|---|
| Push 1, surge 1 | 36 | 64 | - | - | - |
| Push 2 | 23 | 46 | 31 | - | - |
| Surge 2 | 50 | 34 | - | 16 | - |
| Push 3 | 24 | 32 | 19 | 12 | 13 |
| Surge 3 | 33 | 34 | 11 | 15 | 7 |

| Expected: seconds of 145 / damage taken each | Alone | 4 | 12 | 24 |
|---|---|---|---|---|
| Push 1 with Slingers | 62 / 50 | 82 / 78 | 83 / 64 | 79 / 70 |
| Push 2 | 75 / 66 | 95 / 109 | 97 / 97 | 94 / 66 |
| Push 3 | 83 / 92 | 98 / 130 | 101 / 129 | 100 / 71 |

Walking in is extra. Without the heavier mix 24 people would take 20 to 55. The last column leaves out that one lump or charge can hit several in a crowd.

**Generator** (a Scuttler bites 6.7 a second; defenders draw half of those that arrive, **assumed**). Lost in a surge, of full:

| | Alone | 4 | 12 | 24 |
|---|---|---|---|---|
| Surge 1, Scuttlers only (H1), all at home | 0 | 0 | 0 | 0 |
| the same, half of them at home | 8% | 3% | 2% | 1% |
| **the same, nobody at home: broken after** | **37 s** | **49 s** | **87 s** | **167 s** |
| Surge 1 with Slingers, all / half at home | 5 / 23% | 3 / 8% | 3 / 6% | 8 / 12% |
| Surge 2, all / half | 25 / 71% | 9 / 30% | 6 / 24% | 13 / 26% |
| Surge 3, all / half | 28 / 77% | 9 / 35% | 6 / 25% | 11 / 27% |
| Surges with Slingers, nobody at home: broken after | 36 s | 46 s | 57 s | 47 s |

- "Half" alone means: there half of the time. Once the whole limit bites, each second late costs 3.7% alone, 2.5% with 4, 1.3% with 12. So surge 1 is a mild lesson for who is home and lost for who stays away. Scuttlers alone hardly get through to the generator whatever the packs (larger or faster ones, 12% more of them: at most 3% more lost). Slingers change that, because they throw from 12 m; don't judge the surge before them.
- A quiet gives 25% back: a good defence starts each stage near full. The Delver then takes about half: 20 s of walking and digging, then one bite every 14 s. Alone that leaves about a quarter.

**Expected wins.** Chance to pass a stage `1 / (1 + (load x S / R)^8)`, `R` = the squad's real strength; all seven multiplied **(the power 8 and R are assumed)**. Target for normal: **50 to 65% at every size**. A first match with strangers will be lower. The formula is steep: 10% more strength is worth about 15 to 25 points, so correct the loads in steps of 0.05.

| Squad | S | R in pushes / at home | Easy | **Normal** | Hard |
|---|---|---|---|---|---|
| Alone, rifleman | 0.8 | 0.8 / 0.8 | 91% | **57%** | 12% |
| Alone, engineer with turrets | 0.8 | 0.7 / 1.4 | 86% | **45%** | 8% |
| 1 and 3 bots | 2.6 | 2.6 / 2.7 | 92% | **61%** | 15% |
| 4 or 6 people | 3.8 / 5.8 | 3.9 / 6 | 92% | **63%** | 17% |
| 12 people | 11.8 | 12 / 12 | 92% | **61%** | 15% |
| 24 people | 23.8 | 23 / 23.5 | 89% | **51%** | 8% |

Push loads rose (0.75, 0.75, 0.76), so surges 2 and 3 and the Delver came down (0.68, 0.76, 0.76) to keep the target. The lone engineer is below it: his turrets guard him at a nest but never shoot it. Look at him first when real matches are in.

## 7. Server cost
| | Limit | From |
|---|---|---|
| Creatures alive | **40**, boss included (2 + 3 per S) | with 24 soldiers: 64 bodies |
| Views and sending per step | 24 viewers x (64 bodies + 148 shots) x 1.77 µs + 24 x 0.2 ms = 13.8 ms, half per step = **6.9 ms** | tech T2 allows 7; 1.77 µs is the tech table's own rate, before sending shots once (N3) |
| Simulation | 24 soldiers 2.4 ms + 40 creatures x 0.075 ms = **5.4 ms** | T2 allows 6; 0.075 **(assumed)**, about half a bot |
| Ways | stored distance maps to generator, nests and camp; chasing in sight is a straight line; one shared detour search | tech C3 |
| Shots | 24 x 6.5 + 10 turrets x 4.5 + 4 lumps = 205 | T6: 300 |

**Still a swarm with 40:** dead ones are replaced from the budget within a second, so numbers feel endless. `surge time = creatures x 10 s life / alive limit`: 24 people meet about 270 in surge 1 in 80 s (H1, Scuttlers only: 297, see "Decided while building H1", 22), 204 heavier ones in surge 2 in 51 s. Big groups are split by two or three directions at once, about 13 creatures each. If the load test gives less, lower the limit first and raise the Plateback share; never raise creature health.

## 8. Money and lasting score
| Deed | Money | | Deed | Money |
|---|---|---|---|---|
| Scuttler / Slinger / Moundjaw | 4 / 11 / 12 | | Steady pay, healing, building, repairs | as on the first map |
| Tender / Plateback | 16 / 64 | | Nest shut, surge beaten | 50 each to everyone active in the last 30 s |
| Mouth, core, Delver | 0.1 per damage | | | |

- **Push 1 pays per S:** Scuttlers 156, nest 130.
- Every kind pays `cost x 2 / 15` (section 6: a Plateback costs 480), so a heavier mix never means less money.
- Creature pay is shared by damage done; a turret's share is its builder's. No pay for assists on top.
- **Per minute:** `(1,730 deeds + 6 x 50) / 16.17 min` = 126, plus 75 steady pay = **201** (first map 166 to 192), less about 30 for ammo. Per S: push 2 pays 324, surge 2 122, push 3 381, surge 3 153, the Delver 370; no stage pays less than before. Start 400, as always. Full kit after about 7 min, a shared car from surge 2.
- **Ammo:** prices, standard spares and "Buy ammo when I come back" as on the first map (Balance, last section). Holding the trigger without a pause costs 1.15 to 1.26 a second, the steady pay is 1.25: **nobody runs dry for lack of money**.
  Only rockets cost more, and a heavy without them still has his machine gun. What runs out is what he carries: a push takes 10 to 12 magazines (5 belts), he has 4 or 5 and is empty after 53 to 67 s (116 s with belts) of firing 60% of the time.
  The camp and back is 22 s or more. Hence the **ammo crates** at the nests (section 9).
- **Not farmable:** each stage has a fixed budget and creatures beyond it pay nothing; building pays less than it costs; only damage by creatures pays for healing and repairs; steady pay stops when idle.
- **Lasting score:** deeds / 10 at **25%**, the existing rule for bots: about 51 a match. Winning adds **60 x threat** (easy 30, normal 60, hard 90) if your deeds are at least a quarter of the squad's average. About 111 for a 16-minute win, 7 a minute. The first map gives 9 a minute before its win bonus, so this is never the quickest way to a name.

## 9. Map for the level-designer
| | Value |
|---|---|
| Playable | 100 x 100 m, 24 m or more of rock outside (the first map's sizes and wall kit) |
| Camp, south (0, -36) | safe pad, workshop with a bay, **generator in an open yard 20 x 16 m**. 3 entrances: two 4 m doorways, one 6 m gate north |
| Nests | west (-36, 0), east (36, 12), north (-6, 34); walk from camp 59, 69 and 86 m: 11.4, 13.5 and 17.3 s for a rifleman |
| **No symmetry** (owner) | mirrored or turned by half about the middle, every nest is at least 10 m from any other; the surge holes too, turned by a quarter as well. At most 10% of the boulders have another within 1.5 m of their mirror place |
| Each nest | open yard with 2 mouths the car can reach; a hall with the third mouth and the core, 2 or more doorways, no car |
| Ammo crates | one at each nest, 3 in all, on metal just outside its car gate (north nest: the south one). Within 2 m of it you get what "Fill up ammo" in the shop does: same price, same standard, and by itself if "Buy ammo when I come back" is on. Bots use it too. It sells nothing else, is no safe area, and creatures leave it alone |
| Centre (0, 0) | broken hall with 4 doorways: the short way north, good for holding, dangerous to cross |
| Ways | at least 2 from camp to every nest: a metal causeway (longer, no Moundjaws) and soft earth (shorter). Car road to each yard |
| Surge holes | 3, at 25 to 35 m walk from the generator: west, north, east. None within 20 m of the safe pad, none in view of it |
| Rock pillars | 6 or more, 2 m thick, on the Delver's way and round the yard, at least 8 m apart |
| Landmarks | west: fallen crane. East: split ore silo. North: a drill tower, leaning. Centre: conveyor wheel. Camp: generator stack. No text needed |
| Map test also checks | every creature reaches the generator and nests from every hole; the Delver (2.6 m wide) gets through the gate; safe pad closed to creatures |

### The map: The Diggings
Made by `arcade/tools/siege_map_diggings.py`; `python -m arcade.tools.siege_map_check the-diggings <folder>` prints its numbers and draws it.
Every number is computed and held by `test_siege_diggings.py`; nothing was played. It waits in `siege_map.WAITING`: **not in the launcher**
until the mode exists (H1), then it moves to `MAPS`.

| Place | Plan and landmark | Ways in |
|---|---|---|
| **The Camp**, south | the yard, 20 x 16 m, the generator in front of its **stack**; workshop on the east; safe area for 32 behind the yard | 6 m gate north, doorway west, doorway from the workshop, whose 6 m bay opens north |
| **Fallen Crane**, west | the **crane** lies across the yard; a long hall on the far side holds mouth 3 and the core | car gate east, doorways north and south, one into the hall from the south |
| **Split Silo**, east | past a strip of metal at the gate the yard is bare ground between the **two halves of the silo**; the hall lies behind it, north | car gate west, doorway south, two straight into the hall |
| **Leaning Drill**, north | a hall with the yard round three sides, mouths 1 and 2 in its wings, the **tower** in front | car gates west and south, doorway east |
| **The Wheelhouse**, centre | one hall round the **conveyor wheel** | four doorways |

| From the safe area to | Shortest | By metal only |
|---|---|---|
| west nest | 59 m, 11.4 s | 15 m longer |
| east nest | 69 m, 13.5 s | only to the strip inside its gate, and from there into the hall; the rest of the yard is earth |
| north nest, through the Wheelhouse | 86 m, 17.3 s | 22 m longer |

- **First seconds:** the generator after 2.8 s, the workshop after 3.9 s, the first pack wakes after less than 4 s of walking.
- **Surge holes** west (21, 72), north (63, 57), east (77, 62): 32, 29 and 34 m from the generator, more than 20 m from the safe area and never seen from it.
- **No mirror image:** the east nest lies 12 m further north than the west one and the north nest 6 m west of the middle; every corner has
  its own ground: a hook of boulders in the north-west, loose ones in the north-east, a bent row further in in the south-west, a flat one in the
  south-east; all four can be walked into. 10 of 111 boulders have a twin (54 of 115 before). The camp, the west nest, the west and the north hole are where they were.
- **Creatures:** something 3 m wide gets from every hole and mouth to the generator, every mouth and every core, also with all of them built; the
  Delver without entering a hall. Nobody can stand outside the safe area where creatures can't come. Closing one way into the yard makes their
  way at most 15 m longer, so barricades steer them.
- **Home before the surge:** from the north nest a rifleman is at the generator after 13.8 s, a heavy after 17.7 s. The digging takes 15 s and the first Scuttler needs about 6 s more.
- **Car:** 4 to 11 s from the workshop into every yard, into no hall.
- **Rock pillars:** 10, 2 x 2 m, at least 8 m apart, two or more within 7 m of the way from each hole.

### Open decisions (map)
| # | Question | *Default* until the owner says otherwise |
|---|---|---|
| 1 | Where is soft earth? | All open ground is, from 4 m of any doorway on. Metal is safe. One rule, readable from the floor alone |
| 2 | Safe area beside the yard? | Yes: back in the fight in 3 s, two doorways into the yard and two outside. It closes the yard's south side, since creatures can't cross it |
| 3 | A metal way to the east nest too, whose approach should be soft earth? | Yes, up to a strip of metal inside the gate (6 x 8 m) that leads into the hall. Mouth 2 and the silo stand on earth |
| 4 | Corners of the map | open, each with a row of boulders of its own or none; nothing is there |
| 5 | Camp 5 m north of the plan's (0, -36) | the generator at (0, -31), so that the safe area fits behind it; walks are measured from the safe area |
| 6 | Names | The Diggings, The Camp, Fallen Crane, Split Silo, Leaning Drill, The Wheelhouse |

**What the art set lacks.** It can be drawn today: the page's map drawing passes all its checks on it except the landmarks. Missing:
- **Ground:** soft earth, clearly different from firm ground; an edge for metal laid over it (causeways are the kit's grey floor for now).
- **To hit** (4 damage steps each): generator 4 x 3 m, mouth 2 x 2 m with a collapsed state, core 3 x 3 m; a surge hole with 15 s of digging.
- **Ammo crate,** one model, told from a plain crate at a glance. Its places are in the map file (`names`, "west crate" and so on): (28.5, 47.65) west, (71.5, 40.65) east, (39.9, 27.5) north, as the artist set them, moved with their nests.
- **Landmarks,** plain wall blocks for now: generator stack 4 x 3, crane 6 x 2, two silo halves 4 x 4, drill tower 4 x 4, conveyor wheel 6 x 6.
- **Rock pillar** 2 x 2 m that is unlike a boulder: now a small round one. And posts at the ends of a 6 m gate.

## 10. What the engine must offer
No soldier rule changes. Asked of the first map's steps, so that it isn't rebuilt later: The load test (step 2) should add one run: **24 people and 40 walking creatures without guns**.

| # | Need | Room to leave in step |
|---|---|---|
| E1 | One question "friend or enemy?" answered by the mode; no soldier, shot, heal, sensor or turret code compares teams itself | **2 and 3** |
| E2 | Living things that aren't players: own kind, size, health, row in the view, same sight test; shots hit "bodies", not "soldiers" | **2 and 3** |
| E3 | The mode places things with health (generator, mouth, core) that can be hit, has stages, sends its own HUD lines, decides end and result; no "one team wins" assumption | **3**, repair in 5 |
| E4 | Distance maps to any named place in the map file, not just bases; starting places per mode | **2** |
| E5 | Settings listed by the map (flags here, threat there), bots "auto", a limit of soldiers per map | **3** |
| E6 | What a deed pays, and damage by target kind and by side hit, are data | 4 |
| E7 | Creatures may target and break buildings; limits for the whole side; rocket turret's targets from data | 5 |
| E8 | "Hidden" belongs to any body, not to the infiltrator class | 6 |
| E9 | Score share and win bonus per mode | 9 |
| E10 | Places in the map file that fill up ammo for its price, outside a safe area | 6b; built in H1 |

## 11. Art and sound, for the art-director
| | Look | States beyond idle, walk, turn, hit, die, climb out | Sound |
|---|---|---|---|
| Scuttler | slate-grey, pale leg joints; packs differ in size by 10% | crouch, hop, bite | dry leg patter, low crunch |
| Slinger | rust-brown, tail is its whole outline | draw back, throw, back off | wet heave, heavy splat |
| Moundjaw | earth-coloured, wedge head | moving earth, bulge, burst out, snap, dig in | deep earth rumble, one thud |
| Plateback | dark plate in front, soft pale back, plain from above | scrape, charge, hit wall, stuck | stone drag, heavy hooves |
| Tender | bone-pale, slow waving arms | reach and mend, flee | none of its own |
| Delver | dark iron-blue, ochre ore stuck in its plates | sweep, scrape, plough, stuck, dig under, rise, 2 wounded stages, death | bass steps, rockfall, slow bellow |

- **Original:** no eyeless long heads, second jaws, face-clinging things, mantis arms, queens or egg halls; nothing recognisable from any film or game. Each kind known in black at 35 px from 8 headings. **Generator, mouths, core:** four damage steps each, as buildings. A shut mouth is a collapsed hole.
- **Grounded:** planted feet don't slide, legs follow real speed, the body sways and sinks with each step; every change goes through a state machine. Nothing flies. Warnings are poses, never rings or markers; no glow. Enemy colour: the orange-red only on a small shell patch, so nothing looks like a soldier.
- **Sound:** real recordings only; low and full. No screeches, chirps, hiss, clicks, synthesizer or music stings. Small creatures share at most 6 voices.
- **Budget:** 2,000 triangles near, 600 far, at most 12 near; Delver 8,000. Two shared skeletons for small kinds, one for the Delver, 30 bones each. 3 MB, loaded only with this map.

## 12. Build steps
Start after the first map's step 7 at the earliest, by default after step 10. Each ships its art, sound and tests and can be played from the selector. H1 is the fun test: is running home before the surge exciting? If not, change that before drawing the next creature. Whatever is the last stage so far ends the match with a win.

**Rules for H1 and H2** (game-designer's review of the map, 2027-01-02)
- **Surge 1 from two sides:** from S 2 up it uses the west **and** the north hole; alone only the west one.
- **Waking a pack:** the 30 m are measured on foot, along the distance maps, never through walls.
- **People:** at most **24** soldiers in this mode. The map has 32 starting places; that is spare room, not a higher limit.

| # | Step | You can | Who |
|---|---|---|---|
| H1 | **Camp, west nest, Scuttler** | play ready, push 1 and surge 1, alone or with up to 12; fill up at the ammo crate; win or lose | level-designer, artist, game-dev |
| H2 | **Slinger, scaling, threat** | play with 1 to 24 and bots that fill in; join and leave midway; camp raids | game-dev, artist |
| H3 | **East nest, Moundjaw** | use sensors and metal paths; quiet, push 2 | level-designer, artist, game-dev |
| H4 | **Plateback, surge 2** | defend turrets and barricades against something that breaks them; rockets, flanks, car | artist, game-dev |
| H5 | **North nest, Tender, surge 3** | play three full rounds | level-designer, artist, game-dev |
| H6 | **The Delver** | finish a whole match; lasting score; loads set again from real matches | all |

### Decided while building H1 (*default*, until the owner says otherwise)
| # | Question | *Default* |
|---|---|---|
| 1 | Push 1 and surge 1 have two kinds, H1 has one | Scuttlers only, as many as the same damage budget pays for: 1,820 in push 1, so 39 per S |
| 2 | Camp raids and threat | come with H2. Threat is normal |
| 3 | Guns and rockets that do more to buildings | not to mouths, core: each does its plain damage, so section 6's times hold |
| 4 | Soldiers' own shots and the generator | pass over it and do no harm |
| 5 | What is left at the nest when it breaks | joins the surge |
| 6 | Somebody stands on every way out | they come out all the same, in pushes as in surges; otherwise nobody climbs out within 3 m of a person |
| 7 | How many in a pack | in a push all that may be alive, in a surge half, rounded up |
| 8 | A bite reaches | 1.25 m to start it (2 m if it was already on you; 0.75 m at something built), then a leap of up to 1.5 m, 1 m from where it lands, all measured to your edge; 60 degrees to each side |
| 9 | Safe areas | no creature enters one or goes for somebody in one |
| 10 | Ammo crate | fills up by itself within 2 m while you don't shoot (if you left "by itself" on), or with the key. It sells only ammo. Feet stop at it, shots and sight don't |
| 11 | Strength when somebody leaves or touches nothing for 30 s | falls at once; who comes counts from the next stage on. Never below 0.8 |
| 12 | Kills of creatures | count as kills and pay, shared by damage, but make no line in the kill news |
| 13 | No way to somebody it saw | it leaves him alone for 3 s and goes on with what it was doing |
| 14 | Key at an ammo crate | B, as for the shop: it is all there is to buy there |
| 15 | Creatures out of sight | shown grey where they were last seen, the last 8 of them; gone when you look there and it has left |
| 16 | The top bar | the stage and what it wants ("West nest: 1 of 3 holes shut", "Surge in 12 s: west"); the generator has a box of its own |
| 17 | The ground begins to shake | the shake is heard; the flag mode's count-down sound calls everybody back. The earth opens at the holes that will be used |
| 18 | Money for many kills | one line in five seconds, not one each |
| 19 | How many creature sounds at once | four voices, nearest first, and two for what comes out of the ground |
| 20 | How to play, on the loading card | the map has its own, and it says nothing of what comes after H1 |

| 21 | How H1 ends | after surge 1 a quiet of 45 s and surge 2: load 0.68 (**0.54 below S 2**: 19 Scuttlers for somebody alone, who has two sides to hold), g 1.25, Scuttlers only (31 per S), from all three holes, alone from west and north. Push 2 comes between them with H3 |
| 22 | Large squads in a surge of one kind | no more creatures from S 12.7 on (297 in surge 1, 389 in surge 2), each pays S / 12.7 times as much. With a second kind (H2) the heavier mix of section 6 takes over |
| 23 | The tip after losing | "Try a turret" only if somebody was within 14 m of the generator for half of the surge; else "Be at the generator when the ground shakes" |
| 24 | The result | covers the picture 2 s after the end, so that the generator is seen breaking |
| 25 | How many people | 1 to 12 through the launcher until H2 |
| 26 | Ammo in the camp | stepping into the camp's safe area fills up your ammo by itself, as a crate does, unless you switched "Buy ammo when I come back" off; the flag map's safe areas don't |

**Going to change:** the owner wants a dropship outside the play area for starting, coming back, class and shop, and ammo packs made by engineers from minerals (2027-01-02). The game-designer writes the brief. H1's camp and crates stay until then.

**To watch** (ordinary bots, three matches each, 2027-01-02, after the nest and the bites were made harder; the push counts from when it wakes, of its 145 s):

| Bots | Push 1 | Alive at most | Damage each | Deaths | Surge 1: damage each, generator at its lowest |
|---|---|---|---|---|---|
| 1 | 142 to 151 s | 4 | 148 to 224 | 1 or 2 | 24 to 96, 60 to 64% |
| 4 | 90 to 101 s | 8 | 46 to 74 | none | 8 or 9, 100% |
| 12 | 71 to 101 s | 23 | 17 to 28 | none | 12 to 18, 100% |

About 6 bites in 10 land. A push under 60 s, or one in which nobody is hurt, is still too easy. From 4 soldiers on nothing gets to the generator in surge 1, as worked out in section 6. With nobody at home it breaks after 36 s (alone), 52 s (4 people), 130 s (12) and 139 s (24): only 14 find room around it.

**More distance between Scuttlers** (art-director: a swarm is one heap) is left for H2. Tried with 1.15 m instead of 0.95: surges and the step cost the same, but fewer find room at the generator: with nobody at home it breaks after 81 s instead of 52 (4 people), 200 instead of 130 (12). It needs a distance of its own for those who bite the generator.

**Surge 2 from the east:** 31 m on foot from the hole to the generator, 29 from the west, 26 from the north: the first ones arrive within 1 s of each other.

## 13. Done means
1. A test computes sections 5 and 6 from the data: no load above 0.85, the loads of the pushes never fall from one to the next, nor those of the surges, at most one new creature kind per stage (two in push 1, apart in time).
2. Every attack above 10 damage leaves time to get clear at 200 ms for rifleman and heavy; no single hit kills a healthy vested soldier.
3. Nothing a creature can't see or hear changes what it does (test per sense: wall, behind, distance, invisible infiltrator, buried kind, new turret).
4. One person without bots can win with each class; no class, building or car is needed for any creature (computed for all start kits). No soldier number differs between the maps, and the first map's tests stay green.
5. Never more than 40 creatures or 64 bodies. 24 scripted players and 40 creatures in one yard stay within tech T2 on a Pi, at home. Joining and leaving changes strength as in section 3; an idle player doesn't raise it.
6. Standing at a nest past its budget earns only the steady pay; a won match gives less lasting score per minute than the first map's ordinary play.
7. First 20 matches with people: wins 45 to 70% on normal at each size; median 14 to 18 min; 1 to 2 deaths per stage at most; each class 10 to 35% of play time; no weapon over 35% of creature damage; turrets 15 to 40% of surge damage.
8. Computed from the data: no start gun costs more a second of firing than the steady pay (at most 1% over), and no crate is further than 30 m on foot from any mouth or core of its nest.

## 14. Watch first
| | Worry | If so |
|---|---|---|
| 1 | 24 people and 40 creatures: too few each (1.7) | heavier mix, three directions; not more bodies |
| 2 | Everyone stays home behind turrets | nests only shrink when attacked and 20:00 loses; then raise raids to 20%, later fewer turrets |
| 3 | An engineer alone wins too easily (surges at half load) | side limit to 1 turret below S 2 |
| 4 | `E`, `g` and the power 8 are guesses | measure damage per soldier and pass rate per stage from H1 on |
| 5 | Backing off and shooting beats everything | more Slingers in the mix, packs from two sides |
