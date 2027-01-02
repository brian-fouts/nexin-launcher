# Nexin Siege: Balance v1 (game-designer)

2027-01-02. Rules: [nexin-siege.md](nexin-siege.md). Limits: [technical plan](../tech/nexin-siege.md), [art guide](../art/nexin-siege.md). By formula only:
nothing here is simulated or playtested. Every number is a *default*; the owner's answers are untouched. **(assumed)** = a guess the first playtest must replace.
Sized for version 1 (24 people, up to 40 soldiers with bots) and checked at 50.

**In short**
- Bullets fly 11 m/s, not quite twice running speed. You can see and sidestep one from **8 m** in every direction, also up and down the screen, at 200 ms delay.
- 12 rifle hits kill a starting rifleman: **2.2 s** of steady hits. No shot or stab kills a healthy soldier in one hit.
- Safe area to the central base in **7 s**; back in the fight about 17 s after dying.
- Everyone earns about **150 to 180 money a minute**. The first purchase is possible at second 0.
- Running with the flag fails: with 4 enemies hunting you it lasts about 5 s. A held room with turrets can last 60 s.
- **Open problem:** with 60 s for everybody, someone alone almost never wins a match that has teams of 10. Suggested fix in section 9.

## 1. Units, view and map
| | Value | Why |
|---|---|---|
| Unit | metre (1 m wall cells) | same as the technical plan |
| Soldier, hit circle | radius 0.4 (heavy 0.5) | shoulders 0.6 m plus gun and pack |
| View | 20 m top to bottom, 39 to 46 m wide | art guide. So 10 m up or down, 19.5 to 23 m sideways |
| **Reach of every weapon** | its range sideways, and at most **8 m up or down** (plasma sniper 19 and 9.5; 35 any way through its scope) | whoever shoots you is on your screen, in any window shape; only a scoped sniper isn't |
| Playable map | 100 x 100, at least 24 m of landscape outside | the edge never shows (art guide asks for more) |
| Bases | central (0, 0); outer (±36, 0) and (0, ±36) | 1 flag starts in the centre; workshops left and right |
| 4 safe areas | (±31, ±31), 3 exits each | 44 from the centre, 31 from two bases, all the same view on the way in |
| Doorway | 4 m, at least 3 entrances a base | |

- The view must show at least 19.5 x 10 m each way in every window; an odd shape shows more of the other direction, never less. Bots get exactly 19.5 x 10.
- Up and down are equal for both sides of a fight: if he is 8 m above you, you are 8 m below him.

`travel = 1.2 x straight line (walls) / speed`, sprinting while the energy lasts:

| | Safe area to centre (53 m) | To an outer base (38) | Outer base to centre (43) | Base to next base (61) |
|---|---|---|---|---|
| Rifleman | 7.0 s | 4.7 s | 5.5 s | 8.4 s |
| Heavy | 9.2 s | 6.1 s | 7.3 s | 11.0 s |
| Infiltrator | 6.2 s | 4.2 s | 4.8 s | 7.5 s |
| Armoured car, 8.25 m/s, with the start | 7.2 s | 5.4 s | 6.0 s | 8.1 s |

- While dead you pick one of the four safe areas, so nobody can lock you in.
- Soldiers in an average view (`soldiers x 840 / 10,000`): 2 with 24, 3.4 with 40, 4.2 with 50. The flag on everyone's map pulls small matches together.

## 2. Movement and energy
**25% slower since 2027-01-02** (owner, after playing: "move speed is too fast"). Times and distances further down that were worked out with a
rifleman at 6 m/s are a third longer on foot: safe area to centre 9.6 s, a heavy 12.5 s. A sidestep takes 0.19 s instead of 0.17, so the safe
distance from a rifle grows by 0.3 m. Who carries a flag runs 4.1 m/s.

| Class | Top speed, m/s | Sprint (forward only) | Health |
|---|---|---|---|
| Rifleman | 4.5 | 6.1 | 100 |
| Heavy | 3.6 (2.55 while firing the machine gun) | 4.9 | 130 |
| Medic | 4.65 | 6.3 | 100 |
| Engineer | 4.2 | 5.7 | 100 |
| Infiltrator | 4.95 | 6.7 | 90 |

- Strafing and diagonals: full speed. Backwards: 75%.
- **Keys down:** `A = 6 x top speed` (rifleman 27 m/s²), full speed after 0.17 s.
- **Keys up:** `v(t) = v0 x e^(-3t)`, 0 below 5% of top speed: `ln(20) / 3` = **1.0 s** to stop for every class, coasting 1.4 m.
- **Opposite key:** stopped after 0.17 s, full speed the other way after 0.33 s: six times sooner than letting go.
- **Energy: 100.** Sprint costs 20/s (5 s, 30 m). Refill 12.5/s, from 1 s after the last use (empty to full 9 s). No shooting while sprinting; the gun is
  up again after 0.2 s. Strafing costs nothing.

## 3. Dodging
- `delay = 0.25 s reaction + 0.20 s round trip + 0.07 s update gap` = 0.52 s
- `sidestep time = √(2 x (soldier radius + shot radius) / A)` = √(2 x 0.5 / 36) = **0.167 s**
- `safe distance = shot speed x (delay + sidestep time)`

The sidestep time also holds for someone already strafing: what counts is how far you end up from where the shooter expected you. Reversing does that just as fast.

**Against the technical plan's 0.72 s:** it allows 0.2 s for the sidestep, this formula 0.167 s (0.69 s). The plan's 17 m/s holds only for a shot from 12 m, sideways.
Up and down a shot comes from 8 m at most, so `8 / 0.72` = **11 m/s is the limit, and every bullet flies 11**. That passes both formulas.

| Shot | Speed | Radius | Safe distance at 200 ms | At 50 ms | At 300 ms | Nobody can dodge inside | Reach: sideways / up, down |
|---|---|---|---|---|---|---|---|
| Every bullet | 11 | 0.1 | **7.6 m** | 5.9 | 8.7 | 1.8 | 6 to 14 / 8 |
| Rocket, direct hit | 10 | 0.2 | 7.0 | 5.5 | 8.0 | 1.8 | 14 / 8 |
| Plasma sniper | 13 | 0.25 | 9.3 | 7.3 | 10.6 | 2.5 | 19 / 9.5 |

- **Normal fighting range: 8 to 12 m sideways, about 8 m up and down.** There, strafing beats aim. A heavy needs 8.0 m, other classes 7.5 to 7.6.
- At 300 ms it works from 8.7 m sideways; up and down it is 0.7 m short. Those players still dodge by being unpredictable, like everyone closer in:

`hit chance = (soldier radius + shot radius) / how far the target can get during the flight`

| Distance, m | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 |
|---|---|---|---|---|---|---|---|---|
| Strafing rifleman | 85% | 44% | 30% | 22% | 18% | 13% | 10% | 8% |
| Heavy, firing | 100% | 94% | 64% | 48% | 39% | 28% | 22% | 18% |
| Someone just over the weight limit | 100% | 100% | 85% | 58% | 44% | 30% | 22% | 18% |

- **Dodging stops working** inside 2 m, standing still, and where there is no room: a doorway leaves 1.6 m to each side (31% hits at best), one narrowed by a barricade 0.6 m (83%).
- **Overloaded:** speed times `m`, acceleration times `m²` (section 5), so a sidestep takes `0.167 / m`. Safe distance: 9.4 m just over the limit, 11 at 15% over,
  13.1 at 25% over. That is beyond the rifle's 12 m: no dodging at all.
- **Plasma sniper:** it always starts on your screen, 1.5 s away at full reach. Strafing beats it from 9.3 m, up and down too (9.5). So it hunts people who stand still: building, healing, aiming.

## 4. Weapons, armour and time to kill
`time to kill = (health / (damage x (1 - armour)), rounded up, - 1) / shots per second`, every shot hitting. Range = sideways; the up and down limit is 8 for all but the sniper.

| Weapon | Who | Price | kg | Damage | Shots/s | Per s | Range | Bounces | Magazine, reload | Spare: kg, price |
|---|---|---|---|---|---|---|---|---|---|---|
| Pistol | all, free | - | 1 | 8 | 3 | 24 | 8 | 1 | 12, 1.2 s | endless |
| Assault rifle | rifleman, start | - | 5 | 10 | 5 | 50 | 12 | 1 | 30, 2 s | 0.5, 10 |
| Battle rifle | rifleman | 500 | 6 | 27 | 2 | 54 | 14 | 0 | 15, 2 s | 0.5, 12 |
| Submachine gun | all; start for medic, engineer, infiltrator | 100 | 3 | 6.5 | 7 | 45.5 | 9 | 1 | 35, 1.8 s | 0.5, 8 |
| Shotgun | all but heavy | 300 | 4 | 7 x 7 | 1.1 | 54 | 6 | 1 | 6, 2.5 s | 0.5, 10 |
| Heavy machine gun | heavy, start | - | 12 | 10 | 6 | 60 | 12 | 1 | 80, 4 s | 2, 20 |
| Rocket launcher | heavy | 400 | 10 | 80; blast 60 to 20 within 2.5 m | 0.5 | 40 | 14 | 0 | 1, 2 s | 2 a rocket, 15 |
| Plasma sniper | infiltrator | 400, and 100 for the core | 8, and 5 for the core | 85 | 0.4 | 34 | **19, up/down 9.5; scope 35** | 0 | charge 5, 4 s | no ammo |
| Blade | infiltrator, start | - | 1 | 34, **from behind 85** | 1.5 | 51 | 1.2 | - | - | - |
| Grenade (from 6c: last section but one) | all | 30 | 1 | 60 to 20 within 3 m | - | - | 8 | off walls | 1.5 s fuse | - |

- A bounced shot does 70%; range counts the whole path. Rockets do x 2.5 against vehicles, turrets and barricades; bullets do 25% against vehicles.
- **Team-mates' shots pass through you and never hurt** (*default*): anyone can be let into a team, and ten people fight in one room, so accidents and spoilsports would decide more than enemies.
  Your own rocket and grenade do half damage to you. From 6c grenades hurt you and your team in full (owner).
- **The sniper's scope** (owner): reach **35 m in every direction**. The view moves up to 25 m toward the aim, and 10 m is visible past that. It takes 0.5 s to switch on and 0.5 s to
  switch off. Scoped, he can't move, strafe or be invisible, and sees nothing near himself. Walls block his sight as always.
  Dodging holds: a target sees at least 10 m up or down and 19.5 m sideways, and the bolt's safe distance is 9.3 m. At 35 m it flies 2.7 s, so it hits people who stand still.
- Without the scope the sniper needs 0.6 s of aiming at 40% speed before each shot; with it, 0.6 s after the scope is on. Submachine gun and heavy machine gun spread ±3°.
- Shots in the air: a heavy machine gun has `6 x 12 / 11` = 6.5, the most. 40 of them make 262 of the allowed 300, which leaves room for **8 turrets firing at once** (4.5 each).

**Armour** (hits do / kg / price): light vest 85% / 6 / 100, the start of rifleman, medic and engineer. Combat 75% / 12 / 300, the heavy's start. Plate 60% / 24 / 700. The infiltrator starts without.

Seconds to kill with every shot hitting:

| | Infiltrator, none | **Rifleman, medic, engineer: vest** | same, combat | same, plate | Heavy, combat | Heavy, plate |
|---|---|---|---|---|---|---|
| Assault rifle | 1.6 | **2.2** | 2.6 | 3.2 | 3.4 | 4.2 |
| Battle rifle | 1.5 | 2.0 | 2.0 | 3.0 | 3.0 | 4.0 |
| Submachine gun | 2.0 | 2.7 | 3.1 | 3.9 | 4.0 | 5.1 |
| Shotgun | 0.9 | 1.8 | 1.8 | 1.8 | 2.7 | 2.7 |
| Heavy machine gun | 1.3 | 1.8 | 2.2 | 2.7 | 2.8 | 3.5 |
| Rocket, direct | 2.0 | 2.0 | 2.0 | 4.0 | 4.0 | 4.0 |
| Plasma sniper | 2.5 | 2.5 | 2.5 | 2.5 | 5.0 | 5.0 |
| Blade, front | 1.3 | 2.0 | 2.0 | 2.7 | 3.3 | 4.0 |

- **From behind** = within 60° of straight behind. The first hit leaves a vested rifleman at 28; a second from any side (29) kills 0.67 s later. He can still
  turn or strafe away. A starting heavy is left at 66 and has time to turn round.

**Healing**, health per second:
- Medic on a teammate **8**, within 3 m, at 60% speed, not shooting; 8 energy/s, so 100 health a bar. On themselves **4** at the same cost: 50 a bar. Several medics on one person: 12 at most.
- Medkit (any class, 40 money, 1 kg): 40 health over 4 s, ended by a hit. Safe area: 25, free.
- A medic stretches 2.4 s under a rifle to `100 / (42.5 - 8)` = 2.9 s. A strafing patient at 8 m takes about `42.5 x 0.13` = 5.5 a second from one rifle: a medic
  cancels one shooter for a full bar (12.5 s), not two.

## 5. Carried weight
`over = (weight - limit) / limit`; up to the limit `m = 1`; above it **`m = 0.5 - over`**; 0 from 50% over. No sprinting when over.

Speed just over the limit 50%, at 10% over 40%, at 25% over 25%, at 40% over 10%. Safe area to centre for a rifleman: 7 s, then 18, 22, 35 and 88 s.

| Class | Limit | Start kit | Full kits that just fit | Too much |
|---|---|---|---|---|
| Rifleman | 35 | rifle, pistol, vest, 4 magazines, 2 grenades: **16** | battle rifle, pistol, plate, 3 magazines, 2 grenades: 34.5. Or battle rifle, shotgun, pistol, combat, 6 spares, 6 grenades, 3 medkits: 35 | plate kit plus shotgun: 38.5, speed 40% |
| Heavy | 50 | machine gun, pistol, combat, 3 belts: **31** | add launcher and 4 rockets: 49. Or plate instead, 7 grenades: 50 | plate with both guns: 61, speed 28% |
| Medic | 30 | submachine gun, pistol, heal tool (3), vest, 4 magazines, 2 medkits: **17** | shotgun, pistol, tool, combat, 4 spares, 5 medkits: 27 | the same with plate: 39, speed 20% |
| Engineer | 35 | submachine gun, pistol, build tool (3), vest, 4 magazines, 1 gun turret (10): **25** | add a sensor (6) and a barricade (4): 35 | two gun turrets and a rocket turret: 49, speed 10% |
| Infiltrator | 22 | submachine gun, pistol, blade, cloak (3), 4 magazines: **10** | sniper, core, blade, cloak, pistol, 2 grenades, 1 medkit: 21 | the same with a vest: 27, speed 27% |

## 6. Money
Everyone starts with **400** (300 until step 4) and the class kit. 400 buys the shop's ready-made first set at once: rifleman combat armour, 2 grenades, 1 medkit (400); heavy the launcher (400);
medic combat armour and a medkit (340). Every gun brings its standard spares once in a match: assault rifle and submachine gun 4, battle rifle, shotgun and machine gun 3, launcher 2. After that ammo is bought (last section).

| Deed | Money | | Deed | Money |
|---|---|---|---|---|
| Steady pay, always | 1.25/s | | Destroy a turret | 60 |
| Kill | 100 | | Destroy a sensor / barricade | 40 / 10 |
| Assist (25% of the damage) | 50 each | | Destroy a car | 200, shared by damage |
| Kill a flag carrier | +50 | | Finish a turret / sensor / barricade | 30 / 25 / 5 |
| Pick up a flag another team had | 50, once a minute | | Finish a car | 150, shared by work |
| While your team holds: carrier / teammates within 20 m | 2/s / 1/s | | Repair enemy damage | 0.5 per health |
| Heal a teammate's enemy damage | 0.8 per health | | Your turret's kill | as your own |

- Steady pay stops after 30 s without input. Building pays less than it costs (the free turret pays nothing) and only enemy damage counts, so none of it can be farmed.
- Bots pay full money, since a quiet match must not be a poor one. They count less for the lasting score only.

Typical income per minute, with one kill and one death about every 100 s **(assumed)**:

| | Pay | Kills | Assists | Job | Flag | **Total** | First purchase |
|---|---|---|---|---|---|---|---|
| Rifleman alone | 75 | 60 | 15 | - | 16 | **166** | combat armour at once, or battle rifle at 1.3 min |
| Medic | 75 | 20 | 25 | 90 health = 72 | - | **192** | shotgun at once |
| Engineer | 75 | 50 | 15 | build 14, repair 30 | - | **184** | sensor at once; a whole car alone at 3.0 min |
| Raider (infiltrator) | 75 | 60 | 10 | turrets 9 | 25 | **179** | sniper at 1.2 min |
| Heavy | 75 | 50 | 15 | turrets 18, car 10 | - | **168** | launcher at 0.7 min |

- An engineer spends about 30 a minute on replacements and keeps about 140: the kit includes one free gun turret per life.
- A car costs 800: five teammates pay 160 each at the start, so the earliest one drives at about **1 min** (5 s walk, 45 s work).
- A full kit (1,200 to 1,500) is done after 6 to 8 minutes; after that money goes into cars, turrets and grenades.
- Dying takes no money and no bought gear. Someone with no kill at all still gets 75 a minute. Ammo takes about 15 a minute of it, a heavy's rockets up to 34.

## 7. Engineer, workshop and armoured car
| | Price | kg | Build | Health | Reach | Does | Limit |
|---|---|---|---|---|---|---|---|
| Gun turret | 120 | 10 | 8 s | 250 | 10, up/down 7 | 8 damage, 5/s = 40/s; 0.5 s to lock on | 2 an engineer, 4 a team |
| Rocket turret | 200 | 14 | 12 s | 250 | 13, up/down 8 | 200 to a vehicle every 2.5 s; ignores soldiers | counts as a turret |
| Sensor | 100 | 6 | 5 s | 80 | 7.5 | shows infiltrators to the whole team | 1 an engineer, 2 a team |
| Barricade | 30 | 4 | 3 s | 250 | 2 m wide, 1.1 high | stops people and shots; someone right behind it shoots over, grenades fly over | 3 an engineer, 6 a team |

- Repair: 20 health a second for each engineer, at most 30 for all of them together, turrets and cars alike. What you built stands for 60 s after you leave the match or the class, then falls apart.
- **Start kits break every defence:** rifle and heavy machine gun (12 and 8) outreach the gun turret (10 and 7): 5 s, or 8 s while it is repaired. Two rockets do it
  too. Every rifle outreaches the sensor (1.6 s).
- **As built (step 5):** the rocket turret also shoots at enemy turrets and barricades until there are cars, 100 damage a rocket; hand-held rockets do 2.5 times their damage to both. Repairs pay 0.5 for each health an enemy took.
- Two barricades close a 4 m doorway; a rifle opens one in 5 s. The last way into a base can never be closed (technical plan, B1).
- Enemies walk through each other, so a body never blocks a door and a bump never gives an infiltrator away. Barricades stop everyone.

**Armoured car:** 800 money, 45 s for one engineer, 28 s for two (a third doesn't help). The frame starts at 150 health and grows to 600.
- **Size and speed:** 4.6 x 2.2 m. Top speed 8.25 m/s, in reverse 3; it picks up 5.5 m/s² and brakes 11. It turns `speed / 4` rad/s, at most 1.6, and not at all standing still
  (game-designer, after people became 25% slower; it was 11 m/s). Only the 6 m workshop gate lets it in: other doorways have a **raised sill** that stops vehicles. 1 a team, 4 on the map.
- **Health** 600, repair 20 a second, 30 for two or more. **Top gun** 12 damage, 6/s = 72/s, range 12, up/down 8: a vested rifleman in 1.5 s of steady hits. Running someone over: 50, once a second, only above 4 m/s.
- **Counters:** one heavy, 3 hand-held rockets of 200 (45 money, launcher 400). One rocket turret, 3 hits, 5 s (200 money); driving past one costs 2 hits, 400 of the 600. Rifles **and plasma guns** do 25%: one rifle needs 8 magazines and 62 s.
- A rocket can be dodged by braking when the car crosses its way, from about 12 m; head on never. It can't go into the halls where a flag is best held. So it opens the ground around a base but doesn't win alone.

## 8. Infiltrator
- **Turning invisible** needs 20 energy and takes 0.5 s. It drains 10/s moving (10 s, 49 m) and 5/s standing still (20 s). Using the scope ends it.
- **Shown** for 2 s after attacking, 1 s after being hit. **Shimmer:** within 6 m, in the front half, in sight. **Sensor:** 7.5 m.
- **Head on:** from 6 m to blade reach takes `4.8 / 4.95` = 0.97 s, less the 0.24 s before a watcher is shown it: 0.73 s walking, and 0.53 s if he sprints to about 2.5 m. A watcher needs 0.52 s, so he can just answer. From behind there is no warning.
- **Against a sensor:** `(7.5 - 1.2) / 4.95` = 1.27 s in full view before reaching someone beside it: enough to turn and shoot.
- **As built (step 6):** all numbers as here. The blade reaches 1.2 m from his middle to the other's edge, within 60° of where he points; "behind" is within 60° of straight behind. First ready-made set: 2 grenades and a medkit (100), then the
  plasma sniper with its core (500), for which the submachine gun stays behind: 21 kg.
- Crossing a rifle's whole reach unseen takes 2.1 s and 21% of the bar. The way out costs the rest.

## 9. The flag, match length and who can win
60 s of holding; a dropped flag can be taken at once; the count goes on for the same team and starts over for another. Changing teams drops it and has a 60 s wait.
- **New:** the carrier can't sprint and runs at most **5.5 m/s**. He shoots normally and the flag weighs nothing.
- **New:** the flag unlocks at **0:20**, shown on the clock from the start. It was 1:30, for shopping. Changed with the shop (step 4): one click buys the first set at second 0 and the walk takes 7 s (heavy 9), so 1:30
  would be 80 s of waiting. Earliest win: alone 0:53, a team of 10 1:20, and everybody who wants to stop them has been equipped since 0:05. Look again when turrets make an early hold stronger (step 5).
- **Changed:** at 20:00 the flag decides only for a team that has held it for at least 10 s; otherwise the longest total time wins. A grab in the last second can't undo 20 minutes, one last raid can.

**Running with it.** Everyone sees him. 60 s is 330 m, over three map widths. Alive at any moment: `80 / (80 + 17)` = 82% of the others **(80 s life assumed)**.
Chance meetings: `18 m wide x 5.5 x enemies / 10,000` a second, each about 14 health (2.5 s of rifle at 13%). Hunted: `42.5 x 0.13` = 5.5 health a second from each.

| Enemies | Alive | Health lost in 60 s by chance meetings alone | Seconds he lives once all living ones hunt him |
|---|---|---|---|
| 1 | 0.8 | 7 | 22 |
| 4 | 3.3 | 27 | 5.5 |
| 9 | 7 | 61 | 2.4 |
| 39 | 32 | 263: dead twice | 0.6 |

They find him fast: two people running at each other close the 38 m an enemy is from the centre on average in 3.5 s, and every sprint gains on him (8.1 against 5.5). These hit rates are for someone dodging; running straight, he is hit far more.

**Holding a room.** `kills per second = (50 x soldiers + 40 x turrets) x 0.35 hits x 0.85 / 100`; each attacker is back after 17 s and 8 s of fighting **(35% and 8 s assumed)**.

10 soldiers with 4 turrets: 1.96 a second, enough for **49** attackers at best. 3 with 4 turrets (two engineers): 0.92, **23**. 3 with 2 turrets: 0.68, **17**. 1 engineer with 2 turrets: 0.39, **10**.
It counts no losses among the defenders, so it is a ceiling. It shows the order: **holding beats running from 4 enemies up.** Against a single enemy either works.

**Match length.** If a team keeps the flag `h` seconds on average, a grab wins with `e^(-60 / h)`, and all holding adds up to about `h x (e^(60/h) - 1)`:

| Average hold `h` | 12 s | 15 s | 18 s | 20 s | 26 s | 30 s |
|---|---|---|---|---|---|---|
| A grab wins | 0.7% | 1.8% | 3.6% | 5% | 10% | 14% |
| Holding until someone wins | 30 min | 13 min | 8 min | 6 min | 4 min | 3 min |

Very steep: 3 s more or less nearly halves or doubles the match. Aim for 15 to 20 s.

**Who wins**, with grabs in step with people and holds of 26, 18 and 12 s for teams of 10, 3 and 1 **(assumed)**. Wins per team:

| | 40 soldiers: 2 of 10, 4 of 3, 8 alone | 24 soldiers: 1 of 10, 3 of 3, 5 alone | 40, with `30 + 3 x members` s | 24, same |
|---|---|---|---|---|
| Team of 10 | 40% | 74% | 26% (60 s) | 42% |
| Team of 3 | 4.3% | 7.9% | 8.9% (39 s) | 15% |
| Alone | **0.3%** | **0.5%** | **1.7%** (33 s) | **2.7%** |
| Average match | 8 min | 8.5 min | 5.6 min | 5.4 min |

- **With 60 s for all, going alone almost never wins against a full team.** A fair share would be 7% and 11%.
- **Suggested, for the owner to decide:** the time to hold grows with the team, `30 + 3 x members` s, counting its largest size in the last 5 minutes. Until then v1 stays at 60 s for all.
- What small teams have today: steal while big teams fight each other; the last raid (take it by 19:50 and keep it); and matches without full teams, where one engineer with 2 turrets can hold off up to 10.

## 10. Lasting score
`score = money from deeds / 10`, without the steady pay: kill 10, assist 5, 100 health healed 8, turret destroyed 6, car built 15, 60 s carrying 12.
- **Win:** `50 + 150 / team size`: alone 200, each of 3 gets 100, each of 10 gets 65, times the share of people among your opponents. Beating only bots gives 0.
- **Bots count 25%** for kills, assists, heals and destroyed things.
- A normal 10 minutes: `(151 - 60) x 10 / 10` = 91 alone, 117 as a medic, 109 as an engineer. Winning alone is worth two good matches.

## 11. Does every class work, and does none dominate?
Duel value: `(hit chance x damage per second x share let through / health)` of the one over the same of the other. 1 = even. "No room" = nobody can dodge (corridor, packed doorway).

| Against a rifleman of the same stage | Open, 4 to 8 m | No room | Lives alone from |
|---|---|---|---|
| Heavy, start / plate | 0.83 / 0.67 | **1.77 / 1.44** | corridors, turrets, cars |
| Medic, start / shotgun + combat | 0.87 / 0.94 up to 6 m | 0.84 / 0.91 | healing 50 between fights: about two fights a trip |
| Engineer, start / shotgun + combat | 0.78 / 0.85 up to 6 m | 0.84 / 0.91 | his turret: together 82 damage a second against 50 |
| Infiltrator, from the front | 0.71 | 0.64 | choosing the fight: 0.67 s from behind |
| Infiltrator with sniper | 0.36 | 0.52 | 12 to 19 m, or up to 35 scoped, where nobody can answer until they come to him |

- Full rifleman here: battle rifle and plate, 1,200 money, 1.25 times a rifleman in combat armour. He is the best duelist in the open, as "the best choice when playing alone"
  should be, but can't heal, build, break a car or hide.
- **No weapon is best everywhere.** For a rifleman the shotgun beats the battle rifle inside 6 m (1.14), past that it doesn't reach. The battle rifle beats the free assault rifle by only 1.08 plus 2 m, but doesn't bounce.
- **Nothing is required:** start guns break turrets, sensors and barricades. Only the car asks for rockets, a rocket turret or five rifles.
- **Possible traps:** rockets against soldiers outdoors, plate on a medic or infiltrator (the shop warns), the sniper indoors.

## 12. Watch first
| | Number | Worry | If so |
|---|---|---|---|
| 1 | Bullet speed 11 | fights in the open drag (18% hits at 6 m: about 12 s), or shots feel slow | more damage per hit, never faster bullets: above 11 breaks dodging up and down |
| 2 | Average hold `h` with the 60 s count | 3 s change halves or doubles the match | change the count in steps of 10 s; measure `h` per team size |
| 3 | Blade from behind 85, shimmer 6 | dying to someone you never saw: over 25% of deaths | shimmer 7, then 75 damage |
| 4 | 4 turrets a team, with medics in one room | nobody gets in: holds over 40 s on average | 3 turrets, then turret health 200 |
| 5 | Scope reach 35 | builders and medics die to someone they can't find, or it never hits anyone moving | too strong: reach 30; too weak: a wider bolt, never a faster one |

## 13. Defaults of the design doc changed here
- **Strafing when overloaded** slows more than speed does (`m²` on acceleration): with speed alone you could still dodge at 25% over.
- **Reach up and down** ends at 8 m for every weapon but the sniper, so that whoever shoots you is on your screen.
- **Used ammo:** ammo is bought (owner, 2027-01-02). Each gun brings its standard spares once in a match; the pistol never runs out, so nobody is ever unarmed.
- **Carrier:** top speed 4.1, no sprint. **Flag:** unlocks at 0:20 (1:30 before the shop was built). **Time limit:** holding the flag at 20:00 counts only after 10 s. Reasons in section 9.
- **Safe area:** four places instead of one, against camping and long walks. **Money:** steady pay added to the list of deeds.
- **Vehicles** can't enter halls (sill), or a car beside the flag would decide the match. **Team-mates' shots** don't hurt (section 4).

## 14. Done means (tests, then the first playtests)
1. Every class stops in 1.0 s ± 0.05 without input, and in at most 0.2 s with the opposite key.
2. A shot from 8 m at someone who starts strafing 0.52 s later misses, sideways and up or down (heavy included); from 1.5 m it hits.
3. No shot hits anyone more than 19 m sideways or 9.5 m up or down from where it was fired, except a scoped one (35 m any way).
   A bolt is on its target's screen for at least 0.7 s before it hits.
4. Times to kill are computed from the weapon data: start rifle on start rifleman 2 to 3 s; no shot or stab kills at full health.
5. Speed 100% at the limit, 50% just over, 0 from 50% over; start kits weigh at most 75% of the limit. Safe area to centre: rifleman at most 9 s, heavy 11.
6. Building, repairing and healing between friends earn nothing without enemy damage, beyond the finish pay, which is less than the price.
7. First 20 matches with people: median life 60 to 100 s; each class 10 to 35% of play time; average hold 15 to 20 s; median match 8 to 15 min; no
   class or gun makes over 35% of kills; income per class within 25% of the average.

## 15. Map review: Cinder Basin (game-designer, 2027-01-02)
Path lengths, reaches and sight lines only; nothing was played. Cells are map cells (x, y). "Ways in" are doorways a start rifle can use.

**Verdict: the layout passes. The first playable fails on one setting: the flag's 90 s lock (change 1).** Change 2 is needed before the sniper (step 6)
and is cheap now. Both were tried on a scratch copy: no map problems, all 44 tests in `test_siege_basin.py` pass.

**Changes for the level-designer** (`siege_map_basin.py`, then make the map again)

| # | Change | Why |
|---|---|---|
| 1 | `"unlock_s": 90` to `20`, in Cinder Basin's own mode settings. ~~Back to 90 when the shop ships (step 4)~~ it stays 20, see section 9 | The 90 s are for shopping, and the first playable has no shop. The centre is 6.6 s away, so everyone would stand there for 83 s with nothing to win. At 20 s the earliest win is 1:20 |
| 2 | Keystone's north room: `("crates", 16, 3)` becomes `("crates", 15, 3), ("crates", 17, 3)`, so cells (48 to 51, 39) are low cover. South room: `("crates", 16, 24)` becomes `("crates", 15, 24), ("crates", 17, 24)`, cells (48 to 51, 60) | Ends the free lane below. You still see the flag's place through both doors |

**The designer's doubts**

| Doubt | Verdict |
|---|---|
| Signal House too open? | **No, keep it.** An average spot in its hall can be hit from 1.3 ways in, against 1.8 in Keystone and 2.0 in the Cistern. It is the hardest to close: three rifles can't watch all six ways in, as they can everywhere else. In return enemies come back a second later (5.0 s from the nearest safe area, the other outer bases 4.0 to 4.2) |
| Straight line to the flag | **A free lane, and the north is worse than the south.** Columns 48 and 51 are open all the way. From the south a shot reaches the vault from 27 m; from the north from the full 35 m, out of Signal House's own hall at (48, 13). 145 cells outside Keystone can hit the vault. With change 2: none, longest shot 17.5 m. Not a problem for the heavy or any rifle: they reach 8 m up and down, so they must be inside |
| Only low cover between Keystone and north, south | **Fine.** The gap is 12 m, 1.5 s of sprinting; a rifle needs 2.2 s with every shot hitting. Any cover is at most 5.6 m away, something tall 6.7 m (3.3 on average) |
| Signal House's 6 m openings have no kerb | **Nothing to do.** The cells south of them, (45, 17) and (54, 17), are wall corners, and the kit already draws the 0.6 m kerb on their north side. Making them kerb cells fails the map check (walls touching only at a corner) |

**The other questions**
- **Holding Keystone: a real advantage, beatable.** Someone in a doorway is hit 31% of the time, a defender strafing in the hall 13%. Two rifles can watch all
  five ways in, one at most three. Enemies need 16.6 s to come back, 2 to 3 s longer than to any outer base. Against it: five ways in, and only four
  cells in the vault, (49 to 50, 51 to 52), that no doorway can hit, open at both ends. By section 9, without turrets, 1, 2, 3 and 10 defenders hold off at best 4, 7, 11 and 37.
- **2 to 12 people: the map works, the 60 s don't for the smallest matches.** Nobody heals in the first playable. Alone against one equal enemy who returns
  every 17 s, you must win three duels on one health bar: under 0.1%, and 10% if you hit twice as often. So a match of two nearly always runs to 20:00 and is decided on
  time held. `30 + 3 x members` s (33 s alone) would leave one or two duels: 50% or 2%. That open decision matters from step 3, not step 8.
- **Something to do after spawning: yes, once change 1 is in.** 4.0 to 5.0 s to an outer base, 6.6 s to the flag, and the flag is on everyone's map.
- **Locking others out: no spot found.** One rifle covers at most one of a safe area's three exits, two of Keystone's four outer doors (from 6 cells only)
  and three of the hall's five ways in. There are four safe areas.
- **The workshop bases without vehicles: hardly matter with one flag.** Carrying it there takes about 7 s and enemies arrive 2.5 s sooner than in Keystone, so staying is better.
  They cost nothing, since no way to the centre leads through them. They matter with 2 to 5 flags, and from step 7. No change.

**Wait for real matches:** the hold time for small teams; whether the vault's four cells are too good once turrets come (step 5); whether the south-west corner of
the Stacks (52 cells in all there that no doorway hits) becomes a hiding place; whether anyone goes to the outer bases with one flag; cover north and south of Keystone once the sniper exists.

## 2027-01-02: the shotgun (game-designer's review of step 4)

With step 4's first numbers the shotgun made 52 to 56% of bot kills. Partly the gun: three shots killed through every armour. Mostly the
bots: nearly all bought one, drew it under 5 m, and their pauses between bursts cost a slow gun nothing. Changed: shotgun 8 -> 7 a pellet
(plate takes 4 shots now), submachine gun 6 -> 6.5; bots draw the shotgun under 3.5 m and keep it to 4.5 m, pause as much with slow guns
as with fast ones, half of them never buy one, and a squad gets one heavy and one medic before a second rifleman. The times to kill in the
tables above are from before this change.

16 bot matches afterwards (12 soldiers, 10 with 3 flags, 6 with 1; 1712 kills): battle rifle 27%, shotgun 19%, assault rifle 15%,
grenades 14%, submachine gun 10%, machine gun 8%, launcher 7%. After minute 4: battle rifle 40% (goal: 35% at most), shotgun 29%.
**To watch:** the battle rifle late in a match. The 1-flag matches lasted 1 to 4 minutes, often too short for the shop to matter.

## 2027-01-02: the engineer (game-designer's review of step 5)

- Repairs: 20 health a second from one engineer, **30 at most on one thing** however many repair it. Before, one gun never broke what two repaired.
- Rocket turret: 200 damage to turrets and barricades (was 100), as to a vehicle, so that it is worth its price before there are cars.
- A bot engineer starts on what it has just put down and walks straight to it. Alone it now always finishes (it used to run off in 9 of 24 tries).
  In 12 bot matches still only 21 of 58 turrets were finished (goal: half): 46% of an unfinished turret's time its engineer has an enemy in
  sight, 21% he is dead. That is fighting, not a fault. **To watch:** 6 s instead of 8 s of building would help a little.

## Ballistic and energy weapons (2027-01-02, built as step 6b)

Owner: "ballistic has ammo that you have to purchase. energy does not have ammo, but you do have to have an energy core which takes up some extra
weight capacity". The numbers are the game-designer's *defaults*, by formula; the sections above are in line with
them. Assumed: a life is 80 s + 17 s to get back, 150 damage dealt, 20% of shots hit.

**Ballistic:** assault, battle, submachine gun, shotgun, machine gun, launcher. **Energy:** plasma sniper and two new guns. **Neither:** pistol
(endless), blade, turrets.

| Energy gun | Who | Damage x rate | Range (up/down) | Charge, recharge | kg | Price |
|---|---|---|---|---|---|---|
| Plasma rifle (new) | rifleman | 18 x 3 = 54/s | 12 (8) | 18, 2.5 s | 5 | 400 |
| Plasma carbine (new) | medic, engineer, infiltrator | 9 x 5 = 45/s | 10 (8) | 25, 2.5 s | 3 | 200 |
| Plasma sniper | infiltrator | 85 x 0.4 | 19 (9.5), scope 35 | 5, 4 s | 8 | 400 |

- New guns: 11 m/s, no bounce, no spread, x1.5 against turrets and barricades (not the sniper). Their use: long holds and raids on turrets.
- **Energy core:** one size, 5 kg, 100 money, kept through death, serves every energy gun. On you exactly while you carry an energy gun; the
  first one is sold together with it. Otherwise only the charge limits an energy gun: recharging is free. No heat, and not the energy bar.

| Ammo | Rifle | Battle | SMG | Shotgun | Machine gun | Rocket |
|---|---|---|---|---|---|---|
| Price (before) | 10 (5) | 12 (10) | 8 (5) | 10 (10) | 20 (10) | 15 (20) |
| kg | 0.5 | 0.5 | 0.5 | 0.5 | 2 | 2 |
| Money a life | 25 | 22 | 26 | 15 | 23 | 56, rockets only |
| Standard spares | 4 | 3 | 4 | 3 | 3 | 2 |

- Firing without a pause costs 1.15 to 1.26 a second, about the steady pay, which goes **from 1 to 1.25 a second**: nobody's shopping gets slower.
- The standard spares come once for each gun in a match. No free magazines after that. Grenades, medkits and the free turret still refill.
- Coming back: your own spares load the gun first; then "Buy ammo when I come back" (on; can be switched off) fills up to standard, the start
  gun first, as far as the money goes. In a safe area one button does the same. Empty and broke: the pistol, and 10 s of waiting pays a magazine.
- Sets buy ammo first. After "Ready to go": "More punch" (battle rifle) **or** "Never runs dry" (plasma rifle and core).
- Bots pay the same; half the riflemen take the plasma rifle, a third of medics and engineers the carbine. A bot with only the pistol left
  must go on fighting: today it hides until a gun has ammo.
- **Neither is simply better:** battle rifle 42.6 damage/s with reloads and 14 m, 22 money a life; plasma rifle 38.1 and 12 m, nothing a life, but
  2.5 kg more. Over 10 minutes energy saves about one kill's money.
- **To watch:** the sniper with a core (18 of 22 kg) loses his vest; the heavy pays most (about 54 a life with rockets); turrets' life with two plasma riflemen.

## Grenades and the pulse (2027-01-02, for step 6c)

Rules: [nexin-siege.md](nexin-siege.md), "Rules: grenades and the pulse". Worked out with the game's own flight rule on Cinder Basin; no matches played.

**In `siege_data.py`:** `LOB_REACH` 8 -> **10**, `LOB_FLY` 24 -> **30** steps, `LOB_BOUNCE` 0.5 -> **1.0**, `LOB_FUSE` stays 45, blast stays 3 m, 60 to 20, price 30 -> **20**. To built things: bullets and sniper x 1 -> **0.25**, plasma rifle and
carbine 1.5 -> **0.75**, frag 1 -> **2**, launcher 2.5 and blade 1 stay. Barricade health 250 -> **150**. To a car: frag 1, all else as in step 7.

**Bank shots.** 50 hidden places within 5 m behind doorways of all bases, thrower 1.5 to 7 m outside. Reached off a wall for 30 damage or more, with at least 8 degrees to spare, and not within his own blast:

| Reach, speed kept at a wall | 8 m, half (now) | 8 m, 0.8 | 10 m, half | 10 m, 0.8 | **10 m, all** |
|---|---|---|---|---|---|
| Hidden places hit | 6% | 10% | 16% | 24% | **30%** |

Three examples (map metres; he can't see the target; damage without armour, in the middle of the window):

| | Thrower | Target | Points at | Lands | Damage | To spare: now -> new |
|---|---|---|---|---|---|---|
| Through Keystone's north door, off the slab wall, at who hides in the hall's corner | 45.5, 40.5 | 43.5, 45.5 | 52.2, 46.5 | 45.8, 46.5 | 32 | 8 -> 20 degrees |
| From the west room round the doorpost, off the slab | 39.5, 51.5 | 42.5, 48.5 | 48.5, 50.9 | 43.5, 50.9 | 31 | 6 -> 26 |
| Off the south wall to who stands between the vault's slabs | 43.5, 55.5 | 48.5, 52.0 | 48.5, 61.1 | 48.5, 52.9 | 53 | - -> 30 |

- Over low cover it flies as before, so a barricade protects nobody from it.
- It can be dodged: in the open you see it for 1.5 s and need 1.1 to get 3 m away. Round a corner you see it for about 0.8 s and take the edge of it. That is its point.
- Turrets reach 10 m as well: who throws from 10 to 12 m away hits with the blast's edge only.

**To break something** (built things without repair; seconds of firing, reloads included):

| | Health | Frags (landing within 0.5 m) | Assault rifle: now -> new | Plasma carbine | Rockets |
|---|---|---|---|---|---|
| Barricade | 150 | 2 | 5 -> 14 s, 2 magazines | 5 s | 1 |
| Gun or rocket turret | 250 | 3 | 5 -> 26 s, 3.3 magazines | 10 s | 2 |
| Sensor, harvester, ammo pack | 80 | 1 | 1.6 -> 8 s | 2.2 s | 1 |
| Anything unfinished (7c) | 40 | 1 | 0.6 s: bullets in full | 0.6 s | 1 |
| Car / its frame | 600 / 150 | 10 / 2 | 62 s / 3 s | 78 s / 3 s | 3 / 1 |

- **A fair trade:** a turret is 120 money today, three frags are 60 and two seconds of throwing inside its reach. A barricade is 30, two frags 40. With minerals: 4 and 1.
- **The engineer's work gains:** one rifle does 12.5 a second, one engineer repairs 20. So a turret with its engineer holds against any number of magazines from one man (a machine gun does 15),
  and falls to three frags at once.
- **Nothing is required:** everybody lands with a frag, every gun still works, only slowly.

**Smoke against frag**

| Test | Smoke | Frag |
|---|---|---|
| Flag between the slabs (4 x 6 m) | one cloud fills it: he leaves, or loses 80 in 10 s and sees 2 m. Keeping him out of it for a hold of 36 s takes 4 clouds, 120 money | two in the middle kill a vest if he stays; he steps out and comes back |
| A 4 m doorway with a turret behind it | blind for 10 s: you get through it for 13 health | breaks it with three, under fire |
| 12 m of open ground | hides 7 of them: a rifle has 1.1 s of sight instead of 2.7, and needs 2.2 to kill | no help |
| Somebody behind a corner | drives him out | hurts him there |

So smoke moves people and blinds guns, frags kill and break. One cloud never kills: 8 x 10 = 80, the weakest class has 90. A medic (8 a second) just holds one person in it, but not himself at the same time.

**The pulse.** What one charge takes away: all that is within 3.4 m of your middle or comes into it during 0.2 s, half a second of fire.

| Assault rifle | Battle rifle | Machine gun | Gun turret | Car's gun | Shotgun | Frag in the middle | Rocket | Sniper |
|---|---|---|---|---|---|---|---|---|
| 25 | 27 | 31 | 20 | 37 | 49 | 60 | 80 | 85 |

- So it is for the one big thing, not a shield against fire.
- **At 180 ms delay** a bullet is 2 m nearer than you see it. Pressed while it looks 2 to 5 m away, it is caught. A grenade on the floor doesn't move: any time before it goes off.

A frag thrown to 1 m before you, flung when it has been under way for so long. Damage without armour, both standing still, thrower / you:

| From | 0.5 s | 1.0 s | 1.2 s | 1.4 s |
|---|---|---|---|---|
| 5 m | 0 / 0 (flies past him) | 39 / 0 | **60** / 0 | 28 / 36 |
| 6.5 m | not in reach yet | **59** / 0 | 40 / 0 | 0 / 36 |
| 8 m | not in reach yet | **52** / 0 | 20 / 0 | 0 / 36 |

- **That is the skill:** too soon saves only you, right on landing sends it home, too late hurts you still. It kills him if he is hurt already, or if two come back.
- **Against somebody with a charge:** throw two, 0.7 s apart (the pulse lasts 0.2 s); throw off a wall, so that it lands late and "straight away from you" isn't toward you; fire a rocket to make him use it; smoke, since a cloud that stands can't be flung; the blade; or throw and step aside.
- One charge a life (a heavy two) against the 2 or 3 grenades each enemy lands with: it wins a moment, not the fight, and is worth keeping for the right one.

**Sets** (`SETS`): rifleman: combat armour, frags up to 5, medkit (380). Heavy: launcher. Medic: combat armour, medkits up to 3, smoke up to 2 (370). Engineer: as now, with the barricade at 2 kg instead of 4, so that all of it weighs 35; from 7c combat armour and the gun turret plan (400). Infiltrator: smoke 1, medkit (70).

**Shares to aim for:** grenades 20 to 30% of the kills (14% now), no gun over 35%. Of the damage to built things: frags 50 to 85% (the owner: how you damage most of it; 60 to 82% measured among bots), bullets under 15%, rockets the rest.

| Watch first | If so |
|---|---|
| Nobody gets into a room with turrets: holds over 40 s on average | turret health 200, before anything else |
| A turret takes under 120 health from enemies, or holds with one are under 1.2 times as long | turret health 250 -> 375: four frags instead of three |
| Grenades over 30% of the kills | 3 at most of each instead of 6, then price 30; never less damage |
| Most people die with their charge unused | bots and tips first; then a second charge for everyone is the owner's call |
| More than 5% of kills are on the own side | the log line in red first, then half damage to the team; the owner decides |

## No eyes in the back (2027-01-02, for step 6c2)

**What an attack from behind is worth** (both in a vest, every shot hitting). The one attacked learns of it at the first hit: 0.5 s to react, 0.15 to turn his eyes.

| Attacker uses | Dead after the first hit | The other starts to answer after | Attacker's health at the end |
|---|---|---|---|
| Assault rifle | 2.2 s | 0.65 s | 32 |
| Knife, then the rifle | 1.6 s | 0.65 s | 58 |

Face to face both would be near death. So coming from behind wins most fights, but never before the other can act: he can step behind something, pulse, or throw. With real misses he gets more time.

- **How often:** 140 of 360 degrees is 39% of all directions; people look where enemies come from, so about a quarter of the fights of somebody alone **(assumed)**. Two who look different ways see everything round them that walls don't hide.
- **Steps:** a sprinter (6.1 m/s) is heard over 8.5 m before his knife reaches: 1.4 s. A walker over 1.5 m: 0.3 s, too late to turn. So a sneak costs time and is only broken by looking round.
- **Ten against one:** his surprise on them is gone unless nobody looks his way: he takes those who are apart, from behind a corner, in smoke or invisible. More people already win more by guns; shared sight adds most from one to two and little after (ten look at the same things).
  What he keeps: one man makes one set of steps, ten can be heard and seen from everywhere, and a team shares the flag's money. I give him nothing for it before bot matches by team size show that he needs it.
- **Infiltrator:** everybody now gets to backs; he still gets there from the front, across rooms and past a team that watches together.
- **Flag:** one man alone can't watch two doors; he needs a wall at his back or a turret, whose eyes he shares. Holds get shorter for loners. Teams get better at holding: smoke, grenades off walls and the sniper are the answers.

| Watch first | If so |
|---|---|
| Over 30% of the kills start from behind, or people say they die out of nowhere | walking heard within 5 m, then 240 degrees |
| Hardly anybody gets killed from behind | 200 degrees |
| Loners win less than three quarters of what they win now | their share of eyes: only team-mates within 15 m count; ask the owner first, it narrows his rule |
| Median hold falls by more than a quarter / grows by more than a quarter | 45 s to win instead of 60 / turrets stop being eyes |
| Bug Hunt's squads lose the first surge more often | a tenth fewer creatures alive, not weaker ones |

## Primary and secondary (2027-01-02, for step 6f)

All eleven weapons of today and the new one. Damage, reach and ammo stay as in sections 4 and "Ballistic and energy weapons".

| Weapon | Slot | Class | Price | kg | Ammo |
|---|---|---|---|---|---|
| Pistol | reserve | all | start | 1 | endless |
| Assault rifle | primary | rifleman / medic, engineer | start / 250 | 5 | ballistic |
| Battle rifle | primary | rifleman | 500 | 6 | ballistic |
| Plasma rifle | primary | rifleman | 400 | 5 | core |
| Submachine gun | primary | medic, engineer, infiltrator | start | 3 | ballistic |
| Plasma carbine | primary | medic, engineer, infiltrator | 200 | 3 | core |
| Machine gun | primary | heavy | start | 12 | ballistic |
| Shotgun | secondary | rifleman | 300 | 4 | ballistic |
| Rocket launcher (ballistic cannon) | secondary | heavy | 400 | 10 | rockets |
| **Energy cannon** | secondary | heavy | 300 | 10 | core |
| Plasma sniper | secondary | infiltrator | 400 -> **300** | 8 | core |
| Knife | hand to hand, right mouse button | all, the same | start | 0 | - |

Tools (3 kg) are the secondary of medic and engineer. The core stays 100 money and 5 kg, one for all energy guns.

**Energy cannon:** 70 for a hit, blast 50 to 15 within 2.5 m, 7.5 m/s (rocket 10), reach 13 m, no bounce, 0.6 s of charging, one shot in 2 s, 4 charges, then 5 s. To built things x 1.5, to a car x 1. Like rockets it spares your own side and does half to yourself.

| | Man in a vest | In the open | Gun turret, 250 | Car, 600 | Costs |
|---|---|---|---|---|---|
| Rocket launcher | 2 hits | dodged from about 5 m | 2 shots | 3 | 15 a rocket |
| Energy cannon | 2 hits | dodged from about 4 m | 3 | 9 | 5 kg, always |
| Machine gun | 2 s | steady | 21 s | 41 s | 20 a belt |

Sidestep: it takes 0.25 s to react and 0.27 to move 0.65 m (his half-width and the ball's), while the ball flies 3.9 m.

**Scope.** To step aside takes 0.25 s to react, 0.09 until it counts and 0.3 to move 0.65 m: 0.64 s, or 16 m of a bolt at 26 m/s (at 13 it was 8 to 9). At 13 m/s the bolt would need 9 s for 117 m and hit nobody. A walker is 6 m further after 35 m of flight, 20 m after 117: leading him is skill at the first and luck at the second.
It hunts builders, healers, flag holders who stand, and the gunner of a manned turret from the side. It can't hold a place: he is blind within 10 m, and everybody can walk up behind him.

**Hand to hand** against a man in a vest (100 health), every blow or shot hitting, in seconds:

| Hand to hand | Pistol | Submachine gun | Assault rifle | the rifle's reload |
|---|---|---|---|---|
| 2.4 (3 blows of 42) | 4.7 | 2.6 | 2.2 | 2.0: two blows, 85 health |

| Blows needed | Infiltrator, bare | Vest | Combat | Plate | Heavy, combat / plate |
|---|---|---|---|---|---|
| of 50 | 2 | 3 | 3 | 4 | 4 / 5 |

- To see and dodge it at 180 ms delay: shown 0.09 s late, 0.25 to react, 0.09 back: 0.43 s, just over the 0.4. So standing still you take the first blow, moving you needn't.
- **Infiltrator's bar:** 20 to turn invisible, 8 a second walking (10 until now): 10 s and 49 m of way on a full bar.
- **His fight now:** a strike from behind (shown from then on), then 57 health with the submachine gun in 1.4 s: the enemy is dead 1.9 s after the first blow. Turning round and shooting him (90 health, no armour) takes 0.5 + 0.15 + 1.6 = 2.3 s. He wins, but only against somebody who didn't look and has nobody beside him.
- **His share:** the blade made 5 to 6% of all kills among bots, and infiltrators 1.2 to 1.5 a minute alive against 2.4 for riflemen. He loses damage at the first hit (72 -> 42) and his way to cut a turret down alone. He gets: a quarter more time unseen, the sniper for 400 with its core at once instead of 500, 4 kg, and
  enemies with blind backs. Shared sight hits him least: a team sees together everybody but him. I expect about as many kills as before **(assumed)**; count it in the bot matches.

**Weight with the special weapon, standard ammo and the free grenades:** rifleman with vest and shotgun 22.5 of 35; heavy with combat armour and launcher 47, with the energy cannon 48 of 50; infiltrator with sniper and core 25 of 26.

**First sets for 400:** rifleman shotgun, a medkit (340) or combat armour, 2 frags, a medkit (380). Heavy either cannon (400). Medic combat armour, medkit, smoke (370), later the assault rifle. Engineer as now, from 7c with the plan. Infiltrator sniper and core (400) or smoke and medkit (70).

| Watch first | If so |
|---|---|
| Shotgun over 25% of the kills (it made 52% among bots while four classes had it) | 7 x 6 damage |
| Medics and engineers all buy the assault rifle and heal less | 350 |
| The energy cannon makes over 15% of the kills, or empties every room | blast 2 m; never less at a direct hit |
| Snipers over 15% of the kills | 20 m/s through the scope, then price 400; never less distance (owner) |
| Dying to someone you never saw: over 25% of deaths | back to 10 energy a second |
| Infiltrators under 1.2 kills a minute alive | 6 energy a second, then shown for 1.5 s instead of 2; never more damage for him alone |
| Hand to hand over 12% of the kills | 40 damage, for everybody |

## Supplies, bounties, plans, manned turret (2027-01-02, for steps 6d, 6e, 7c)

**Out of ammo.** A rifle brings 5 magazines, a fight uses 1.9 a minute, a life lasts 80 s on average, ending at random **(assumed)**. So 13% of the time somebody alive is dry, for 80 s: those who live long. With an item every `240 / soldiers` s,
85% of them found, people with one magazine left going to look (small model, 90 minutes each; no game played):

| Soldiers | Without | Ammo item of one magazine | **Of two** |
|---|---|---|---|
| 8 | 9% | 9% | **5%** |
| 12 | 11% | 8% | **6%** |
| 24 | 13% | 9% | **7%** |
| 32 | 14% | 10% | **7%** |

Dry for 45 to 49 s then, instead of 62 to 80. Two magazines are 15 s of firing without a pause. Per building on today's map (four besides Keystone): one item every 80 s with 12 soldiers, 40 with 24; on the larger map with about 12 buildings 4 and 2 minutes.
A pack holds six magazines and is where its engineer wants it: three ammo items at once. Going up (7b) helps those who are dry and out of a fight, for 15 s and their place.

**Bounties.** If each next event is as likely a kill as a death, one life in 8 reaches 3 kills, one in 32 five, one in 128 seven. Each step from 3 to 7 then adds about the same: together 37 money for each death, **22 a minute for each soldier, 13% more income**, and nobody gets less.
For somebody who wins 7 of 10 fights it is 200 for each of his deaths. The shares of real streaks aren't measured yet: the verifier counts them in the first 24 bot matches.
Feeding: with each victim counting once, two people can't raise one at all; seven helpers who each die once bring 1,600 for several minutes of eight people, less than honest pay.

**Plans.** An engineer's 184 a minute loses nothing: the parts he bought (about 30 a minute) go. Gun turret plan at 0:00, sensor at about 1, rocket turret at 2, car at 4 to 6 minutes, when its 16 minerals are there too (3.5 to 5.5). The engineer's first set weighs 23 kg: with a car's load 39 kg, 38% speed.

**Manned turret.** The car's gun (12 damage, 6 a second) with 14 m of reach, 120 shots. Against a man in a vest it needs 1.6 s, a rifle 2.4, a gun turret 2.9. 1,440 damage in a full drum, a dozen men at the very best, about four with usual misses **(assumed)**. 30 shots for a magazine (360 damage instead of 300): refilling is worth it, not a trick.
Turning: a runner at 4.5 m/s at 2.8 m goes round at 92 degrees a second. From the front one rifle needs 31 s for its 300 health; from the side 2.4 s for the gunner.

| Watch first | If so |
|---|---|
| Dry over 8% | every `200 / soldiers` s, then ammo 70%; never more in one item |
| People camp beside buildings for supplies | fine, the owner wants it; only if flags stay untaken, ammo 50% |
| One player gets over a third of all bounty money | top at 800 |
| No car plan is bought in most matches | 400 |
| Nobody mans a turret | shield over the front half; too strong: 60 degrees a second |

## Dropship and minerals (2027-01-02, for steps 7b and 7c)

Rules: [nexin-siege.md](nexin-siege.md), "Rules: the dropship" and "Rules: minerals". Formulas only, nothing played. Everything here is a *default* beyond the owner's words.

**How long until you meet an enemy** if nobody looks for one. `meetings a second = enemy groups alive x 5.7 m/s (two walkers) x 20.9 m / (0.83 x map side²)`. 20.9 m is the gun range (12 x 8 m each way) as it is swept,
times what Cinder Basin's walls leave in sight (67% of it). 80% of the others are alive **(assumed)**. Time = `ln 2 / meetings`, plus the walk from the landing distance. Median, seconds:

| Soldiers, bots included | 100 m (today): teams of 3 / all alone | 160 m | **200 m** | 240 m | A full minute needs |
|---|---|---|---|---|---|
| 8 | 31 / 10 | 77 / 24 | **119 / 36** | 170 / 52 | 145 / 260 m |
| 12 | 18 / 6 | 43 / 16 | **67 / 24** | 95 / 34 | 190 / 325 m |
| 16 | 13 / 5 | 31 / 12 | **47 / 18** | 67 / 25 | 230 / 380 m |
| 24 | 8 / 3 | 20 / 8 | **30 / 12** | 42 / 17 | 290 / 470 m |
| 32 | 6 / 3 | 15 / 6 | **22 / 9** | 31 / 13 | 340 / 545 m |

- **Recommended: 200 m.** Bots fill a match up to 12, so 12 is the usual number, and there the minute holds. With 24 and more it is half a minute or less; only a map too empty for everybody else would mend that.
- People don't walk at random: the flag and the minerals draw them. So the real calm is longer away from those and shorter at them.
- **Chance that a landing point has no enemy group within 40 m,** teams of 3: today 16% with 12 soldiers, 1% with 24, none with 32. At 200 m 63, 34 and 23%. That is why today's map often falls back to 25 m.
- **Way to the centre** from 30 / 50 / 75 m: 6 / 12 / 18 s for a rifleman. Back at the flag after a death: 10 + 2 + 12 = 24 s, today 20.

**The flag with a larger map.** Attackers come back later and live longer, so a hold lasts about 1.25 times as long **(assumed)**. Chance that a grab wins `e^(-T / h)`, all holding `h x (e^(T/h) - 1)`:

| | Now, `30 + 3 x members` | Larger map, same time | **Larger map, `50 + 3 x members`** |
|---|---|---|---|
| Alone | 33 s: 6.4%, 2.9 min | 11.1%, 2.0 min | **53 s: 2.9%, 8.3 min** |
| Team of 3 | 39 s: 11.5%, 2.3 min | 17.7%, 1.7 min | **59 s: 7.3%, 4.8 min** |
| Team of 10 | 60 s: 9.9%, 3.9 min | 15.8%, 2.9 min | **80 s: 8.5%, 5.8 min** |

The flag opens at 1:00. Earliest win 1:53 alone. In 7b, on today's map, both stay as they are.

**Selling.** Whole pieces, half of what you paid, rounded down: combat armour 150, plate 350, battle rifle 250, plasma rifle 200, sniper 200, energy core 50 (once no energy gun is left), shotgun 150, launcher 200, medkit 20, grenade 15, a rifle magazine 5, rocket 7.
- **No free money:** each pack counts how many of a thing were paid for, never more than it still has. Free ones are used up first. A sale takes one paid piece off, so every sale has its own purchase at twice the price.
  The standard spares come once a match for each gun, also if it is sold and bought again. Free grenades and medkits come with each landing, not after each sale.
- Nobody earns less than today; selling old armour and no longer paying for turrets (about 30 a minute) leaves everybody more.

**What a full standard load lasts** (magazines with it, seconds of firing without a pause, and at 60% of the time):

| Assault rifle | Battle rifle | Submachine gun | Shotgun | Machine gun | Launcher |
|---|---|---|---|---|---|
| 5: 38 / 63 s | 4: 36 / 60 s | 5: 32 / 53 s | 4: 29 / 48 s | 4 belts: 65 / 108 s | 3 rockets: 4 / 7 s |

- An ordinary life uses half of it (2.5 magazines in 80 s). So ammo packs matter to those who live long: who holds the flag, a base or a mineral place runs dry after about a minute of fighting. That is where they belong.
- Energy guns are the other answer: no ammo, for 500 and 5 kg. If they make over 35% of the kills once packs are in, raise the core to 6 kg first.

**Minerals** (1 mineral = 1 kg)

Speed is the carried-weight rule as it is: `0.5 - over`, limit 35 kg for an engineer. His harvester stands while he carries.

| Engineer's kit | kg | Rocket turret, 5 | Car, 16 |
|---|---|---|---|
| Start kit with 2 frags | 17 | full | 33 kg: full |
| First set: combat armour, medkit | 24 | full | 40 kg: **36%**, 1.5 m/s, 30 m in 20 s |
| and a shotgun with 3 magazines | 29.5 | full | 45.5 kg: **20%**, 0.8 m/s |
| First set with plate instead | 36, over already | 41 kg: 33% | 52 kg: 1%. The only kit that can't: plate stays aboard |

- **A harvester** gives 4 a minute with 12 soldiers, 8 with 24, 10 from 30 on, and is full after 3, 1.5 and 1.2 minutes. Five places give each team of three about 5 a minute at any size if all work; about 3 when half of them are broken or full **(assumed)**.
- **4 a minute is** a gun turret every 60 s, or an ammo pack every 45 s, which feeds four fighters (1.9 magazines a minute each), or a car in 4 minutes.
- **First car:** two harvesters make 16 after 2 minutes, one after 4; then the walk and 60 s. It drives after 3.5 to 5.5 minutes; before it was 1. It matters more and is worth stopping.
- **No runaway:** two harvesters a team, 12 minerals in each, 4 turrets a team. One frag (20 money) breaks a harvester and spills what it holds.
- **Loners:** with 12 soldiers in four teams there are five places and about four engineers, so one is usually free; with 24 they are fought for, as the owner wants. That anybody can empty a harvester helps loners more than it hurts: a full one is 48 money
  and three turrets for who sneaks up to it, and his own loses at most what it held.
- **No loophole in what engineers bring** (4, then 2 a life of about 2 minutes): 1 a minute, a quarter of one harvester. It can't be dropped and doesn't fall, so dying on purpose feeds nobody.
- **Pay:** 4 for each mineral taken out of a harvester, by friend or enemy, once: from the ground it pays nothing. At most 80 to 200 money a minute for the whole match together, about 7 for each soldier. Finishing things pays as now; breaking a harvester 10. None of the
  mineral pay counts for the lasting score.

**Bots**
- Aboard: buy and sell as the sets say, wait at most 3 s for their team, walk into the pit. Hurt and out of medkits they look for their medic or cover; there is no safe area to run to any more.
- They know where the places are, as every player does, and what is there only by seeing it. A bot engineer puts his harvester on the nearest place he hasn't seen taken, then his turret beside it, comes by every 60 to 90 s, and takes
  what the next thing on his list costs. For a car he drops piles at the workshop. With an enemy in sight he never walks below 30% speed: he drops some first. One team-mate goes along and watches.
- Other bots empty a harvester they pass within 10 m, an enemy's too, up to their weight limit, and drop it beside their engineer. An enemy's harvester gets a frag.
- They take from a pack of their team within 15 m when under half of their standard load, and build one where the flag is held.

**Watch first**

| Worry | If so |
|---|---|
| Landing far from everything feels empty: over 20 s to the first thing to do | more weight on near points, then a sixth mineral place |
| Engineers stand idle for want of minerals | faster harvesters (150 instead of 180), then bring 3 instead of 2; never money |
| Harvesters are emptied by others more than half of the time | only the team may empty them, strangers must break them |
| Nobody builds a car | 13 minerals, then 45 s |
| The place nearest the flag belongs to whoever holds the flag | move it to 50 m or more from Keystone |
| Everybody runs dry | 8 magazines in a pack |
