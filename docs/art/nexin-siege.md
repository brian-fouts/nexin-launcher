# Art style guide: Nexin Siege

> Written 2027-01-02 (art-director), before any build step. Rules: [docs/arcade/nexin-siege.md](../arcade/nexin-siege.md). House rules: [README.md](README.md), [arcade-hud.md](arcade-hud.md), [sounds.md](sounds.md). Everything here is *default* unless marked (owner). Ranges, speeds and times belong to the numbers doc; where this guide needs one it says so.

## The look
- **Gritty future war** on a rocky frontier planet: armoured soldiers, worn steel bases, brown open ground. Realistic and matte, used and repaired, never clean white sci-fi and never neon. An exception to the fantasy house style, as Nexin Tanks is.
- **You fight inside metal bases.** No roofs. A doorway with a defended room behind it is the picture of this game.
- **Steep camera from above, nothing shrinks with distance, your soldier centred.** The map edge never shows: at least one full view of rock nobody can walk on surrounds the playable ground.
- Dark floors, small bright shots, big short blasts. Soldiers and shots carry the picture.
- **No placeholder graphics, ever.** What counts as one: the list in [nexin-nebula.md](nexin-nebula.md#hard-rule-no-dev-graphics). If a piece isn't finished, the feature that shows it isn't in the build.
- **Original:** the owner's five screenshots set mood, camera and readability only. No wall, console, soldier, icon or colour pattern is traced from them.

## Camera and scale
| | |
|---|---|
| Camera | orthographic, 60 degrees down from the horizon, never turns. Screen up is map north |
| View | about 20 m of ground from top to bottom at every window size, filling the screen: 46 m wide at 1280 x 720, 39 m at 1920 x 1080. The tech doc (V1) fixes the exact area |
| Scale on screen | 28 px per metre at 1280 x 720, 49 at 1920 x 1080 |
| Soldier | 1.8 m tall, shoulders 0.6 m. **About 35 px tall on screen at 720p, 60 at 1080p.** You see helmet, shoulders, pack and gun; legs are foreshortened |
| Sun | upper left, 55 degrees, pale and slightly warm. One real cast shadow per object, short. Inside bases the same light, a little cooler |

Guns are drawn 1.25 x life size and grenades 2 x, or they vanish. Everything else is true to scale.

**Light never hides anyone** (owner). No darkness, no flickering lamps over fights, no light cones. Floors stay within one narrow brightness band, and a soldier's contrast is the same in a corner as in the open. Out-of-sight ground follows the fog look in README.md.

### Walls never hide a soldier unfairly
Only things **south** of a soldier can cover him. Built into the shapes, so nothing fades, turns see-through or gets an outline:
1. **Walls are 2.2 m high** and 0.6 m thick. The strip facing you shows as 1.1 m: panels, vents, pipes, signs.
2. **The north side of every wall has a solid kerb, 0.6 m deep and 0.3 m high** (cable tray, pipe run), part of the wall for walking. A soldier pressed against it is covered only to just above the knee (0.64 m). **This is a collision rule, so the map and server must have it.**
3. **Doorways have side posts, a raised sill that stops vehicles, and no beam overhead.** Only the workshop gate has no sill. Nothing ever crosses above a walkable floor.
4. **Crates are 1.1 m high.** Double stacks stand only where nobody can walk just north of them. Boulders follow the kerb rule.
5. **Vehicles:** hull sides at most 1.4 m high, with the gun ring in the middle, so a soldier behind one shows from the waist up.
6. **Shots, grenades, blasts and dropped flags are drawn over the kerb strip**, so nothing that can hurt or matter is covered there.

**The sniper's scope** (owner) is the only time the view leaves your soldier: it glides toward the aim and back, same angle and size, no zoom, no black
tube or cross-hair overlay. The scoped soldier kneels with the long gun up, plainly seen by everyone. That the scope is on is said in the HUD.

## Palette and materials
| Thing | Colour (mean) | Material |
|---|---|---|
| Base floor | `#33363a`, allowed `#2a2d30` to `#3d4145` | worn tread plate and grating, scuffed paths, oil, old scorch. Roughness 0.7 or more |
| Floor variants | olive `#3a3b2e`, rust `#3d322c` | tells rooms apart; same brightness band |
| Wall face / top | `#6f7475` / `#8b8f90` | chipped paint over steel. **The top is the lightest large surface**: it draws the floor plan |
| Trim | ochre `#9a7430` | doorway posts and floor edges only, worn to 60% cover |
| Ground | `#4a3e34`, patches to `#5a4b3e` | packed dirt and gravel; rock `#6d6257`, clearly lighter and standing up |
| Soldier armour | `#4a4e50`, cloth `#35362f` | matte ceramic and webbing, pale worn edges |
| Bare metal | `#6d6f70` | roughness 0.5 or more, no mirror shine |

Textures repeat at true size, without a visible grid. Only screens, muzzle flashes, shots and fire give off light. Small floor marks may not look like a bullet or a grenade.

## Team colours
**Recommended: two colours, seen from your own seat.** Your team is **blue `#58b4f0`**, everyone else **orange `#ff834e`**. With any number of teams no palette stays readable, and the only question in a fight is "mine or not". It is always the same pair, whoever you join.
- **Where:** helmet top, both shoulder plates and a band across the pack: 30 to 40% of what the camera sees of a soldier, from every heading. Painted armour, never a ring, outline, disc or glow.
- **Also on** turrets, sensors, barricades and the car (roof panel), and in names, map dots and the log's swatches.
- **Not by colour alone:** own team paint is **solid**, enemy paint has **two dark bars** across helmet and shoulders. Own names have health behind them; enemy names have none.
- **Which enemy team:** the short team tag in front of the name, never a third colour.
- **Nobody's:** an empty vehicle, a flag and base parts have no team paint.

**Calculated** (CIEDE2000 on flat colours, with simulated red-, green- and blue-blindness; 20 or more is plain to see). Repeat it on real renders.

| Pair | Normal | Red / green / blue-blind | Light contrast |
|---|---|---|---|
| Own and enemy | 49 | 46 / 51 / 60 | 1.1: **in greyscale only the bars tell them apart**, so they never get thinner or go away at distance |
| Own on the lightest floor / ground | 47 / 48 | 44 or more | 4.5 / 3.7 |
| Enemy on the lightest floor / ground | 50 / 41 | 32 or more | 4.2 / 3.4 |
| Bullet on the lightest floor / ground | 61 / 51 | 49 or more | 8.2 / 6.6 |
| Plasma and own blue | 41 | 12 / **2** / 62 | 1.2: **the bolt's shape and white core must do the work** |

## Soldiers
One body and rig, **five outlines**. A class must read in black on white at 35 px from all 8 headings. Recolouring is not a class.

| Class | Outline from above | Its own gun |
|---|---|---|
| Rifleman | the plain one: round helmet, small flat pack | compact rifle, 0.9 m, straight magazine |
| Heavy | **a third wider**: slab shoulders, high collar, twin ammo drums behind | thick machine gun at the hip; bought launcher = a 1.3 m tube on the shoulder with a wide mouth |
| Medic | two upright **bone-white cylinders** on the back (no red cross: it is a protected sign) | short carbine, 0.6 m, and a hand-held injector when healing |
| Engineer | a folded tripod **lying across the back, wider than the shoulders**; helmet with a brim and lamp | stubby wide shotgun; welding tool when building |
| Infiltrator | narrow, hooded, **no pack**; hood ends in a point | the plasma sniper, **longest gun, 1.5 m**, thin, with a pale coil at the muzzle; the energy core on his belt with it; long knife for attacks from behind |
- **Medic, engineer and infiltrator all start with the same submachine gun** ([numbers](../arcade/nexin-siege-balance.md)); the shotgun and all energy guns are bought. So body, helmet and back must name the class without the gun.
- No art for the jump trooper yet. Ballistic guns differ by length and mass, not by detail; an energy gun also has a thick pale coil at its end ([Energy weapons](#energy-weapons-step-6b-brief-for-the-artist)). Every bought gun has its own model in the hands and is dropped at death. One weapon in hand at a time.
- Seasoned adults, real proportions (7 to 7.5 heads), worn kit, visors or faces; no skulls, no logos, no heroic poses, no glowing suits.
- Armour bought in the shop shows as thicker plates inside the same class outline. Being overloaded shows by its slow gait and on the HUD, not by a marker.

### What we can reuse
| In the project | Use |
|---|---|
| **The Gunner's rifle clips** (Mixamo Pro Rifle Pack, [flintlock-flags.md](flintlock-flags.md#gunner-directional-legs-plan-player-feedback-88f19bce-d09785f7-89006b01-step-2-ad5-art-director-2026-12-13)): idle, aim, fire, run and walk in 4 directions, hit, die, kneel | **Yes: the base of all five.** Re-fit to the new body; same long-gun hold, same legs-and-upper-body split |
| `flintlockAnim.ts`: 4-way leg blend, shared step phase, firing over moving legs | the method, and its contact table |
| `longGuns.ts` anchors `grip`, `support`, `muzzle`, `butt`; `animGraph.ts` | yes, as they are. Mixamo source files stay out of git |
| Gunner, Fang soldier, knight bodies | **No:** leather, cloaks and medieval kit. Nothing of them may show |
| Nebula's and the arcade's particles; Nexin Tanks' rocks and scripted Blender pipeline | as a starting point |

### Movement
- The body faces the cursor; the legs follow the **real velocity**: forward, back, left, right and blends between. Never forward legs on a sideways move. Feet on the ground don't slide: the clip's rate comes from the speed, in every class and load.
- **Strafe reversal is the most seen move in the game:** the outside foot plants, hips drop, the body leans into the new direction. It may never lag behind the real position. Hips and pack react; a stiff torso over busy legs fails.
- **Stopping takes about 1 s** (owner) and is drawn as **shortening, braking steps**, ending in one planted step into idle. Never a frozen pose gliding.
- **Turning on the spot:** the upper body follows the cursor at once; the feet step round past 60 degrees.
- **States:** idle, move, brake, reverse, fire (upper body, over any of these), reload, throw, hit (upper body), heal, build (kneeling), knife, shove off when stuck by weight, climb in and out, sit at the gun, die. Die leaves to nothing. Every state runs through `animGraph.ts` with a test; no cut from kneeling to running. Each gun's reload happens only if the gun has the part for it. Energy guns recharge instead, and no magazine changes hands: [Energy weapons](#energy-weapons-step-6b-brief-for-the-artist), 9.
- **Two deaths** (fall forward, fall back, picked by the hit direction), 1 s, then a still body.

## The infiltrator's invisibility
- **Enemies see nothing:** no shadow, name, dot, dust or footstep sound.
- **Shimmer** (owner: faint, up close, for everyone): an upright, soft body shape in which the floor's texture is **bent by up to 6 px** and flows slowly, a quarter lighter, with ripples up to 70% brighter and darker (8% could not be seen at all on the dark earth, test of 2027-01-02 at 1.5 to 4.5 m) so it also shows on a plain floor. Colourless; no outline, sparkle or glow. The page gets only a rough place and three strengths (tech V5), so the shape has no class, gun or facing, and it drifts between places instead of jumping. It looks the same on every graphics setting: it is a rule, not decoration.
- **Teammates and the player himself** see the soldier at about half strength, with his paint and name. That look is unlike the shimmer.
- **Coming out** (attack or hit): solid within 0.15 s, no flash. **Going in:** 0.4 s fade. **Shown by a sensor:** an ordinary solid enemy.

## Shots and effects
Shots are the same for every team: what counts is where they fly. Each has a bright core and a 1 px dark edge, and is drawn over everything on the ground.

| Thing | Look |
|---|---|
| Bullet | warm white-yellow `#ffe2a0` streak, at least 3 x 12 px at 720p. The streak's front is the real position |
| Bounce | a few sparks and a small bright chip at the wall; the streak gets a third shorter per bounce, so you see how spent it is |
| Plasma sniper's bolt | a **long lance, 1.5 m, white core, magenta `#e06cf0` skin**, with a thin tail gone in 0.3 s. Unlike a bullet in shape as well as colour. A travelling bolt, **never an instant beam or lightning** |
| Plasma rifle's and carbine's bolt | a **short plump drop**, white and magenta, no tail: [Energy weapons](#energy-weapons-step-6b-brief-for-the-artist), 7 |
| Rocket | visible body with fins, flame and a thin grey trail gone in 0.6 s |
| Grenade | tumbling dark can with an ochre band, its shadow on the ground below to show height; bounces, rolls, lies still |
| Blast | white-yellow core, torn orange edge, full size in 0.08 s, gone in 0.5 s. **Its edge is the true damage radius.** Leaves a scorch mark |
| Shrapnel | hot orange splinters. Every splinter drawn can hurt, and every one that can hurt is drawn |
| Muzzle flash, casings | 1 to 2 frames; casings fade after 2 s, 60 on screen at most |
| Smoke | thin, **under soldiers and shots**, gone within 0.8 s. It never hides anything |
| Hit on a soldier | small dark red spray away from the shot; on metal, sparks |
| Blood and bodies | flat dark stain `#4a1512`, fades in 20 s. The body lies 10 s and fades in 1 s; dulled paint so it is never taken for a living soldier. No severed parts |
| Healing | the injector and the medic's hands. No glow, plus signs or beams |

No camera shake, screen flash, damage vignette, damage numbers, aim lines, range circles, blast rings or arrows. The mouse pointer is a small bone-coloured cross with a dark edge.

## The flag
- **Cloth is warm white `#e6dfcc`** with one dark number, 1 to 5, in every state. The carrier's own paint tells whose it is.
- **At its start:** upright in a heavy steel socket; the empty socket stays visible. **Carried:** pole in a back bracket, 2.4 m high, cloth streaming, helmet uncovered. Several on one back fan out up the screen and to both sides, at the height of the walls, whichever way he turns (`fanAngle`). **Dropped:** the pole stuck in the floor at a slant, cloth hanging.
- No beam, ring, glow, bounce or arrow. Finding it is the HUD map's job.

## Bases and things you build
- **Kit:** wall, corner, end, T-piece and doorway on a 2 m grid, joining with no gaps or overlaps. Doorways 4 m wide, workshop gate 6 m.
- **Rooms must be told apart without a sign:** floor colour plus one large thing each, such as a console desk, generator, tanks, racks or overturned tables. Five bases, each with its own plan and one landmark that is part of its wall line.
- **Consoles** (desk 1.1 m, dim green-grey screen) are furniture, **crates** are cover. Anything you can use looks worked at: lit work lamp, tools. No floating key prompt: the HUD says it.
- **Workshop:** open hall, gantry rails at floor level, yellow-edged bay, tool racks, parts that run out as the vehicle grows.
- **Safe area:** a landing pad with a painted white border and low barriers. Its edge is a line on the floor, so you see where protection ends.

| Built by players | Stages (each a new outline, not a fade-in) | Finished |
|---|---|---|
| Machine-gun turret | case unfolds to a foot plate; legs and column; bare gun; shield and paint | tripod, 1.3 m, one long barrel, ammo box |
| Rocket turret | the same foot plate; thick column; empty rack; four tubes and paint | squat, square rack of four, 1.4 m |
| Sensor | foot plate; mast; slowly turning dish and paint | thin mast, 1.6 m. No sweep line or circle |
| Barricade | folded plates; struts up; plates locked | 2 m wide, 1.1 m high, so soldiers shoot over it |
| Armoured car (in the bay) | axles and frame; open hull; wheels and plates; gun ring, gun and paint | 4.6 x 2.2 m, four wheels, sloped nose, gunner visible in the ring |
- Team paint appears only at the last stage, so unfinished never looks ready. Welding sparks only while someone works on it.
- **Damage, the same four steps for all:** clean; below 66% dents and scorch; below 33% a plate missing, thin smoke; destroyed: one blast, then a dark wreck for 6 s.
- Turrets and the car's gun visibly turn to their target before firing; the gunner turns with the gun. Wheels roll and steer.

## HUD
The shared stone-and-iron HUD, same size as in every game: top bar 40 px, bottom panel 194 px, 70 px tiles. **Nothing is drawn over the play area** except names (with health for your own side), and the shop popover and final results when open.

| Place, at 1280 (x) | Contents |
|---|---|
| Top bar | left: time left and flags held. Middle message line (380 px): **the count-down with the team's name**, in brass for you and rust for an enemy, steady, no flashing. Right: money |
| 10 to 232 | 3 x 2 tiles: weapon, grenade, class ability, build, heal item, shop; picture, name, key, count |
| 242 to 412 | **health, energy, weight**: three bars with words and numbers. Weight reads `23.4 / 30 kg`, a notch at the limit; past it the bar turns rust and says "Slow", then "Too heavy to move" |
| 422 to 762 | log of who killed whom with what (5 rows, newest at the bottom); under it status: respawn time, build progress, what you can use here |
| 772 to 1114 | the top teams with flags and kills, always including yours; your score |
| 1124 to 1270 | **map of the base, 146 px square**, always shown: walls light, floors dark, your side blue dots, enemies you can see orange triangles, flags white with their number, you a bone arrow |
- Wider windows widen only the log and the team list. **Shop:** the shared popover, 96 px cards: picture, name, price, kg, one line on use. A weight bar at the bottom shows what you would weigh before you buy, and the warning in words. Pictures are renders of the real models, one light, clear at 70 px. The code's stand-in pictures (`drawPlaceholders` in `shop.ts`) never ship.

## Sounds
Real recordings only, by README.md "Sounds" and [sounds.md](sounds.md): low and full, credited, its own clip set `ns_*`, on-screen events only, louder when near.
- Guns are told apart by weight: rifle crack, heavy's slow thump, shotgun boom. With 50 players, limit voices: yours first, then the nearest.
- **Bounces are a dull hit on thick plate, not a whine:** a ricochet's ring is the high-pitched sound the owner rejects.
- **Plasma:** welding arc and blowtorch recordings, as Nebula does; no synthesizer, no "sci-fi" library effects. Plasma rifle, carbine and recharge: [Energy weapons](#energy-weapons-step-6b-brief-for-the-artist), 11.
- The count-down has **no ticking** and no alarm (house rule). Flag taken or dropped: the approved `flag`. Workshop: wrench, grinder and hammer, loud enough to give it away.
- Invisible infiltrators make no sound. Deaths: short human grunts and a falling body. No radio chatter, no announcer.

## Assets, in build order
Nothing was downloaded. "Checked" = page and licence read on 2027-01-02; "seen" = its picture too. Every Sketchfab model still needs its originality confirmed before use (README.md, rule 17). Build order follows the planner's steps; each row is briefed, made, then reviewed.

**1. First playable (walk, strafe, shoot, die, one base, one flag). All of it, or the build waits.**

| Asset | Source | Status |
|---|---|---|
| Soldier body | [Sci-Fi Soldier](https://sketchfab.com/3d-models/sci-fi-soldier-futuristic-combat-trooper-de876bfdce1c47a4aa67670faee7208e), evgenytvidov, CC-BY, 31k faces, arms out | checked, seen. Right style. **Remove the skull mask.** Rig and originality unverified |
| Second choice | a plain Mixamo body wearing armour we build | body to be picked; unverified |
| Class kits | our own, built in Blender on that body | no source needed. **First playable: rifleman only**, unless the plan shows others |
| Clips | Mixamo Pro Rifle Pack, as the Gunner | in the project. **Whether Mixamo has fitting brake, reverse and turn steps is unverified** |
| Rifle | [AR-H470](https://sketchfab.com/3d-models/ar-h470-4b38c160243743d681d6fdaf3bd77ddb), Frostoise, CC-BY, 5k faces | checked, seen |
| Floors, walls | ambientCG [MetalPlates006](https://ambientcg.com/view?id=MetalPlates006), [DiamondPlate008C](https://ambientcg.com/view?id=DiamondPlate008C), [MetalWalkway012](https://ambientcg.com/view?id=MetalWalkway012), [PaintedMetal006](https://ambientcg.com/view?id=PaintedMetal006); Poly Haven [metal_plate_02](https://polyhaven.com/a/metal_plate_02), [rusty_metal_grid](https://polyhaven.com/a/rusty_metal_grid) | exist; both sites CC0, checked. Look not seen |
| Wall kit shapes | our own; small parts from [Modular Sci-Fi MegaKit](https://quaternius.com/packs/modularscifimegakit.html), Quaternius, CC0 | checked, seen. Too clean and white as it is: shapes only, our materials |
| Ground, rocks | Poly Haven [rocky_terrain_02](https://polyhaven.com/a/rocky_terrain_02), [rocky_trail](https://polyhaven.com/a/rocky_trail), [boulder_01](https://polyhaven.com/a/boulder_01), [namaqualand_boulder_02](https://polyhaven.com/a/namaqualand_boulder_02) | exist, CC0. Look not seen |
| Crates, pipes, clutter | Poly Haven [old_military_crate](https://polyhaven.com/a/old_military_crate), [ammo_box](https://polyhaven.com/a/ammo_box), [modular_industrial_pipes_01](https://polyhaven.com/a/modular_industrial_pipes_01), [portable_generator](https://polyhaven.com/a/portable_generator) | same |
| Console | [Old Nasa Style Computer Console](https://sketchfab.com/3d-models/old-nasa-style-computer-console-2250dde29597458a809ca96757afdc8c), SUrquh613, CC-BY | checked, seen. Repaint from white |
| Flag, shots, sparks, blood, HUD pictures | our own, rendered by script; shared HUD | no source needed |
| Sounds | `turret`, `flag`, `boom1` to `3` and BigSoundBank in the project (CC0). Epidemic: "Guns, Rifle, Assault Rifle, Single Fire, Close", "Bullets, Impact, Hit, Metal 01", "Footsteps, Human, Boots, Walking, Metal, Resonance 01" | titles exist; **not listened to** |

**2. Classes, grenades, shop**

| Asset | Source | Status |
|---|---|---|
| Other four kits, carbine, shotgun, machine gun, knife, injector | our own, from the rifle's parts and CC0 steel | no good CC0 set found |
| Launcher | [Rocket Launcher M236](https://sketchfab.com/3d-models/rocket-launcher-m236-dfd9c2d294d54ccfa5350b42de3e26ad), sobivan, CC-BY, 9k faces | checked, seen |
| Plasma sniper (built by us in step 6; the new energy guns are our own too) | [Sci-fi rifle M13-Gaus](https://sketchfab.com/3d-models/sci-fi-rifle-m13-gaus-648847589fec4ecc9b91d7cdcc9c4d84), irons, CC-BY, 13k faces; remove its lights | checked, seen |
| Grenade | our own; Poly Haven [stick_grenade](https://polyhaven.com/a/stick_grenade) is a 1940s shape: detail only | exists, CC0 |
| Throw, knife, heal, reload clips | Mixamo | unverified per clip |
| Rocket, grenade sounds | Epidemic "Rocket Launcher, Fire, Shoot, Hiss, No Explosion 04", "Explosion, Real, Grenade, Quarry, 50m" | titles exist; not listened to |

**3. Turrets, sensor, barricades:** our own (rigid parts moved by code), with [MetalPlates013](https://ambientcg.com/view?id=MetalPlates013) for wear. Clip: kneel and weld (Mixamo, unverified).

**4. Workshop and armoured car:** our own hull; parts from [Military Landvehicle Kit](https://sketchfab.com/3d-models/military-landvehicle-kit-12-cc0-91f495435f624d8b97a768f692aa6ce9), britdawgmasterfunk, marked CC-BY while its text says CC0: credit it. Checked, seen; 3.5 million faces, so single parts only. [Tool chest](https://polyhaven.com/a/metal_tool_chest), [welding cart](https://polyhaven.com/a/portable_welding_cart), CC0. Engine: no fitting recording picked. Climbing in and sitting at the gun: unverified.

**Don't use:** fan art and game copies (Halo, Star Wars, Team Fortress, Portal, Doom), the "Heavy Trooper" (after Command & Conquer), "Hazard Unit" (its text says personal projects only), AI-made models, Epidemic titles marked "Designed" or "Scifi". Credits go in CREDITS.txt and on /credits with what was changed.

**Budgets:** [tech doc](../tech/nexin-siege.md) F1 to F6: a soldier is at most 3.5k triangles near and 900 far, 40 bones shared by all classes. **The 900-triangle one must pass checks 2 and 3 too.**

## Pass or fail
Judged from the **game camera**, at 1280 x 720 and 1920 x 1080, soldiers at **8 headings**, in motion (`scripts/art-motion.py`) and in a real 20-player fight. One FAIL fails the step. New motion is also shown to the owner on the website.
1. No placeholder anywhere, shop and map included. Nothing recognisable from another game. All credits present.
2. In black outline at 35 px, a viewer names every class at all 8 headings.
3. Own side and enemy are told apart at a glance at every heading, also in greyscale and in the three colour-blind simulations.
4. Strafe left-right-left, backwards, diagonals, a full stop and a cursor spin: planted feet slide 5 cm at most, no pop, no crossed legs; torso, pack and gun react. The stop takes about 1 s and reads as braking steps.
5. The gun is in both hands and points at the cursor within 10 degrees whenever it can fire.
6. Pressed against each wall, crate and rock from the north, a soldier shows everything above mid-thigh; behind a vehicle, from the waist up.
7. The same soldier in the darkest corner and in the open is equally easy to see.
8. Every bullet, grenade and bolt can be followed on every floor and during a blast. Nothing but the energy guns (sniper, plasma rifle, plasma carbine) looks like energy; nothing is an instant line.
9. A blast's edge and its splinters match the damage in the code.
10. Invisible: outside shimmer range a still has no trace. Inside it, the shimmer is found when looking and easily missed when not, on every floor and setting.
11. The flag is recognised planted, carried and dropped, with its number, without any marker.
12. Each build stage and damage step is told apart at a glance; unfinished is never mistaken for finished.
13. Walls join without gaps; no repeating grid; each of the five bases is known from one screenshot; the map edge never shows.
14. Nothing over the play area but names and own-side health. HUD sizes as in the table, no text cut off, weight and count-down readable in one look.
15. No ring, arrow, glow or effect that isn't in this guide. Sounds pass the bar in [sounds-game-start.md](sounds-game-start.md#how-not-thin-is-measured-every-new-file-in-pass-a-and-b).

## Bug Hunt (second map, "The Diggings")
> Written 2027-01-02 (art-director), before any build step. Rules, numbers and map: [nexin-siege-bug-hunt.md](../arcade/nexin-siege-bug-hunt.md). Everything above holds here too: camera, light, walls, shots, HUD, sounds, "no placeholder". All of it is *default*. "Checked" = page and licence read on 2027-01-02. No model page's picture was judged, no sound was listened to, nothing was downloaded.

### The look in short
- **An abandoned ore mine that something is eating.** Same planet, same steel, but older: torn plates, spilled ore, cold machines. The soldiers' kit is unchanged, so their blue is the only clean colour on the map.
- **The creatures are stone that walks.** Shells split like slate, pale worn edges, dust in every joint. They look like animals of weight and habit, not monsters with faces: no eyeless long heads, second jaws, mantis arms, slime, egg sacks or glowing eyes. Nothing recognisable from a film or game.
- **Light shells, dark joints.** All floors are dark, so every creature carries a light upper side. What is dark on it (plates, joints, mouth) is framed by a pale edge.
- **A new kind is known by its outline and its gait,** never by colour alone.

### The six creatures
Sizes are body sizes without feelers. Pixels at 28 / 49 px per metre. Contrast = light contrast of the main colour against steel floor / firm ground / soft earth, calculated on flat colours; **renders measure about a fifth lower**, so a main colour needs 3.0 on paper (the Moundjaw's and the Plateback's rim must still be lightened to that); 2.2 measured on a render is accepted. At least 2.5 everywhere (soldiers: 3.3).

| | Body, height | Pixels, longest side | Main colour | Contrast | In black, from above |
|---|---|---|---|---|---|
| **Scuttler** | 0.8 x 0.5 m, back at 0.5 | 22 / 39 | pale slate `#a6a59c`, joints `#4a4740` | 4.9 / 3.1 / 5.5 | small flat oval, six short legs in a fan, two short feelers |
| **Slinger** | 1.0 x 0.45 m; tail arches to 1.5 | 28 to 42 / 49 to 74 | dusty clay-brown `#cba178` | 5.2 / 3.2 / 5.7 | thin body on four long legs, **tail over the back ending in a cup** |
| **Moundjaw** | 1.6 x 1.0 m, 0.7 | 45 / 78 | dry earth `#a8937a`, dark jaw line | 4.1 / 2.6 / 4.6 | **wedge**: head a third of the body and the widest part, short tapering rear, two digging hands |
| **Plateback** | 2.0 x 1.5 m, 1.1 | 56 / 98 | pale hide `#c0ad90`; front plate `#22262b` with a worn rim `#8f969b` | hide 5.6 / 3.5 / 6.2, rim 4.0 / 2.5 / 4.5 | **a door with legs**: straight front edge wider than the body |
| **Tender** | 1.2 m across with arms, 0.9 | 34 / 59 | bone `#d6ccb6` | 7.6 / 4.7 / 8.5 | round middle, **four feathery arms that never stop waving** |
| **Delver** | 5.0 x 2.6 m, 1.6 | 140 / 245 | iron-blue `#5f6f7d`, ridges `#a3b0b8`, ochre ore `#c08f3c` in the seams | ridges 5.5 / 3.4 / 6.1 | plough head, eight legs, three shell rings |

**Parts**
- **Scuttler:** three overlapping shell slabs, small flat head, pincers that only show when it bites. Pale leg joints make the running legs readable. Packs differ by 10% in size, 8% in brightness and by which slab edge is chipped.
- **Slinger:** narrow ribbed body, legs longer than it is wide, five tail joints, a cup of three fingers holding a wet lump. The lump is visible **before** the throw; an empty cup means it can't throw yet, and a new lump is raked up from the ground.
- **Moundjaw:** wedge head with a split down the middle that opens sideways like a clamp, two broad hands, four small legs. Its soft belly rear is the one place without shell.
- **Plateback:** the front plate is one cracked slab with old bullet scars; behind it soft folds without any plate. **Front is dark with a pale frame, back is plain and pale:** where to shoot is readable without a word. Six pillar legs.
- **Tender:** low dome on four short legs, four arms of feathered combs, no weapon. Gentle, a little sad; never cute.
- **Delver:** the head a worn ploughshare; plate on head and shoulders, hide showing at flanks and rear. Ore lumps jammed in its seams fall off as it is wounded.
- **Enemy orange `#ff834e`:** one chipped patch on the rear slab, at most 5% of what the camera sees. It says "not yours"; shape says the rest. No bars, rings or outlines.

**Told apart from soldiers:** soldiers are upright and taller than wide, with blue helmet and shoulders; creatures are wider than high (Slinger and Tender stand up, but on four visible legs), never hold anything, never stand on two legs. In greyscale the check is: 24 soldiers and 40 creatures in one still, every one sorted right at 28 px per metre.

**Behind cover:** a crate hides what stands close north of it. So every back reaches at least 0.5 m: a Scuttler pressed against a crate still shows its back. No attack may start while less than the creature's back shows.

### How they move
**Gaits are made for these bodies, by our own script in Blender:** feet are placed on the ground first and the body follows, then the result is baked as clips. **Never a Mixamo or other human clip, never a beast clip stretched on.** Clip speed comes from the real speed, as with the soldiers.

| | Gait | Stride at full speed | Body |
|---|---|---|---|
| Scuttler, 5.25 m/s | tripod at a walk; at a run it **bounds**, front and middle pair then rear pair | 1.2 m, 4 a second | dips 5 cm on each landing, pitches nose-down on braking |
| Slinger, 3.4; backs off 3.0 | four-leg trot; backs off with its own backward walk | 1.1 m | hangs between the legs and sways; tail lags 0.1 s behind every turn |
| Moundjaw, 3.75; under earth 2.6 | heavy diagonal trot, hands slap down | 1.1 m | head swings against the step, rear drags |
| Plateback, 2.4; charge 6.75; turns 65 degrees a second | slow wave of six legs; the charge is a gallop | 1.1 m; 2.4 m | each step sinks 6 cm and the plate nods a beat later |
| Tender, 3.75 | smooth four-leg walk, hurries when it flees | 1.0 m | body level, arms drift and settle after it stops |
| Delver, 2.25; plough 7.5 | wave through eight legs, one pair after the other | 2.4 m; 4.0 m | three rings swing one after the other; dust at every footfall |

- **Feet:** a planted foot slides 5 cm at most, straight and in turns. On the spot they turn with their own stepping clip (left and right). Turning while running leans the body in and shortens the inner steps.
- **Always alive:** body sinks and rises with the steps, feelers and tail follow 0.1 to 0.2 s late and settle with one overswing, shell slabs shift against each other, breathing when still. A rigid body over busy legs is a FAIL. Neighbours never step in time: each starts at its own point in the cycle.
- Legs bend at two joints, knees stay above the body line on the Scuttler and Slinger. No leg passes through the body or another leg. Feet follow a door sill by rising 0.15 m with the whole body, not by bending.

**Clips.** Every creature: `idle`, `walk`, `run`, `brake`, `turn_l`, `turn_r`, `climb_out` (1.0 s), `hit_front`, `hit_back` (0.25 s, over the legs), `die` (two, by hit direction), `look` (searches when it lost you). Plus:

| | Own clips | Seconds |
|---|---|---|
| Scuttler | `crouch`, `hop_bite`, `settle`, `gnaw` (at buildings) | 0.4, 0.25, 0.3, loop |
| Slinger | `back_off`, `draw`, `throw`, `reload` | loop, 0.7, 0.2, 1.0 |
| Moundjaw | `bulge` (under earth), `burst_snap`, `lie_open`, `dig_in` | 1.0, 0.25, 4.0, 1.0 |
| Plateback | `scrape`, `charge`, `hit_wall`, `stuck`, `free`, `ram` (at buildings) | 1.1, loop, 0.3, 2.5, 0.5, 1.2 |
| Tender | `reach`, `mend`, `flinch`, `flee` | 0.4, loop, 0.5, loop |
| Delver | `sweep_wind`, `sweep`, `scrape`, `plough`, `stuck`, `free`, `dig_under`, `bulge`, `rise`, `open_back`, `bite_generator`, `wound_1`, `wound_2`, `die` | 1.6, 0.4, 1.3, loop, 4.0, 0.8, 1.5, 1.8, 0.6, 3.0, loop of 8, 1.5, 1.5, 4.0 |

**State changes,** in `animGraph.ts` with a test per creature, as the soldiers have:
- `climb_out` ends in `idle` with all feet down; only then `walk`. `idle` > `walk` > `run` and back only through `brake`.
- **Every attack starts from planted feet:** `run` > `brake` (0.15 s at least) > warning > strike > recovery > `idle`. The warning can't be skipped or cut short by anything but death. The brake is before the warning time, not part of it.
- Hits play over the legs and never stop a strike the server has begun; only the Tender's `mend` breaks off into `flinch`.
- `charge` > `brake` or `hit_wall` > `stuck` > `free` > `idle`. `dig_in` > under earth > `bulge` > `burst_snap` > `lie_open` > `dig_in` or `walk`. `die` goes from anywhere, blends in over 0.1 s and leads nowhere.

### Coming up, warning, dying
**Out of a hole (1 s, can be hit from the first frame):** two forelegs hook over the rim (0 to 0.35 s), the body heaves up with stones rolling back in (to 0.75), one shake that throws dust, feet set (to 1.0). The hole is a real pit 1.2 m deep, so nothing fades in or slides up through a floor. On the next one 0.2 s apart they use another side of the rim.

**Every strong attack is announced by a pose that changes the outline.** No ring, arrow, flash, glow or text. The pose holds still at its end for the last 0.15 s: stillness after motion is the cue.

| Attack | What you see | Why it reads at 28 px |
|---|---|---|
| Scuttler bite | drops flat, legs spread, feelers back | the oval gets a third wider |
| Slinger lump | tail swings from over the back to straight behind | the outline doubles in length, away from you; then it whips forward |
| Moundjaw snap | **earth lifts to a cracked dome, 1 m round, 0.25 m high,** clods roll off | pale dry cracks on dark earth; seen by all |
| Plateback charge | rear up, plate down to the floor, one foreleg scrapes three times, dust behind | the pale back vanishes behind the dark plate: a black bar pointing at you |
| Delver plough | stops, plough digs in, hind legs push stones back | head drops 0.6 m, long dust fan behind: the line of the charge |
| Delver sweep | bends its whole body to one side like a bow | a straight 5 m shape becomes a C; it strikes toward the open side |
| Delver coming up | dome 3 m round, 0.5 m high, cracks running outward, stones jumping | its edge is the true damage edge |

- **Hidden Moundjaw:** the soldiers' shimmer rule, unchanged: the same floor effect, nothing further than 6 m. Only the bulge is seen by everybody.
- **The lump:** pale wet clay `#d2bd98` with a 1 px dark edge, 0.4 m, tumbling, its shadow below it, leaving a flat splat that dries in 5 s. Never confusable with a grenade (dark, ochre band) or a bullet.
- **Plate hits** give sparks and a pale chip, hits on hide a small dark spray `#4d3a24`: you see at once whether you are hurting it. Blasts push the small kinds 0.3 m, in step with their feet.
- **Mending:** the Tender's combs stroke the other one's shell and dust falls from it. No beam, plus sign or glow.
- **Death:** legs fold inward one after another, the body drops and tips away from the shot, slabs slide apart; 0.8 s. Then dulled, still, gone after 4 s in a 1 s sink into dust. The **Moundjaw** rolls on its side. The **Plateback** falls on its plate. **Tender:** the arms close. At most 10 bodies lie at once; the oldest goes first.
- **Delver:** wounded stages at 66% and 33% cost it a shoulder plate each (hide shows, where to shoot changes visibly) and ore drops out. Death in 4 s: front legs give way, the plough ploughs its last metre, the rings settle one by one, a long dust fall. It stays until the result.

### Budget
The page's limit stays 150 calls and 300,000 triangles, 60 frames a second. Estimates; the bench decides.

| On screen at the worst moment | Triangles |
|---|---|
| Ground, buildings, landmarks, nest parts | 140,000 |
| 24 soldiers, 10 near, with guns and shadows | 80,000 |
| 10 turrets, 3 cars, barricades | 20,000 |
| Shots, blasts, dust | 20,000 |
| **40 creatures:** 12 near x 2,000, 28 far x 600, 40 shadows x 300 | **53,000** |
| 10 bodies, far model, no own shadow | 6,000 |
| **Sum** | **319,000** (the land's share was raised from 120,000 on 2027-01-02; the bench decides) |

- **With the Delver** (8,000 near, 2,000 shadow) at most 8 others are near. If the bench shows more than 300,000, first fewer near creatures (12, 8, 5), then fewer near soldiers; **never fewer creatures, and never a changed outline**. The 600-triangle model passes the black-outline test too, and its shadow shape is its own.
- **Bones:** 30 at most, three skeletons. *Low six-legged* (Scuttler, Moundjaw, Plateback): 18 leg bones, root, body, rear, head, two jaws, two feelers, two slabs = 28. *Tall four-legged* (Slinger, Tender): 12 leg bones, root, body, head, and 12 for tail and cup or arms = 27. *Delver:* 24 leg bones, root, three rings, head, plough = 30.
- **Drawing:** poses worked out once into a texture, as the soldiers (`siegeCrowd.ts`). At most 16 calls for all creatures with shadows, 12 for nest parts and generator. Only what is in view is posed: at most 1.5 ms with the processor slowed four times.
- **Download,** only with this map: 3 MB: models and clips 1.6, textures 0.9 (one 1024 sheet for the five small kinds, one for the Delver, one for the nest), sounds 0.5.

### Sculpt or start from a model
**Default: our own, sculpted by script in Blender, as the soldiers' kit was.** One search found no free rigged insect that fits: the realistic packs are paid, the CC0 ones (a spider, an ant) are low-poly toys; and the style needs one hand over all six. Museum scans are the reference for **how shells overlap, legs attach and joints fold**. They are far too heavy to ship (100,000 to 600,000 faces), have no bones, and a recognisable real beetle would break "our own creatures": look, don't copy the animal. All are CC0, checked:

| For | Look at | From it |
|---|---|---|
| Scuttler | [Giant Isopod](https://sketchfab.com/3d-models/cc0-giant-isopod-b-doederleinii-3979c291d1f9454c90851efe291eab60), ffish.asia; [Flexicalymene trilobite](https://sketchfab.com/3d-models/trilobite-flexicalymene-meeki-pri-41460-f9196ab8802245988a3542f1eb1c0f3c), Digital Atlas of Ancient Life | overlapping slabs, legs under a rim |
| Slinger | [Japanese Water Scorpion](https://sketchfab.com/3d-models/cc0-japanese-water-scorpion-aa71ef8982204af19a3a1c4ff3e7da2e), [Taiwan Whip Scorpion](https://sketchfab.com/3d-models/cc0-taiwan-whip-scorpion-f3032885d2cb47e58f8a55496d305faf), ffish.asia | thin body, jointed tail root. Not a scorpion: cup, not sting, and no pincers |
| Moundjaw | [Oriental Mole Cricket](https://sketchfab.com/3d-models/cc0-oriental-mole-cricket-g-orientalis-acaa7ae41665434bb5abf76335c295db), ffish.asia | digging hands |
| Plateback | [Horseshoe crab](https://sketchfab.com/3d-models/horseshoe-crab-limulus-polyphemus-pri-1e425587f84e4b66913dec45850bbdb3), Digital Atlas of Ancient Life | one-piece front shield and its hinge |
| Tender | [Crinoid](https://sketchfab.com/3d-models/crinoid-111cc772c92a473f9fe5be459aaefc89), Virtual Museums of Malopolska | feathered arms |
| Delver | [European stag beetle](https://sketchfab.com/3d-models/european-stag-beetle-05d5d69295644b9eadd4cd8a7ac5adca), same museum | how a heavy head meets the shoulders; no antlers |

If a hand-made shell looks like plastic up close, the isopod scan may be cut down for surface detail only (baked bumps), credited. **Surfaces:** Poly Haven (CC0) [rock_face_03](https://polyhaven.com/a/rock_face_03) and [cliff_side](https://polyhaven.com/a/cliff_side) for shells, [rusty_metal_02](https://polyhaven.com/a/rusty_metal_02) and [corrugated_iron_02](https://polyhaven.com/a/corrugated_iron_02) for the machines. Roughness 0.8 on shells, 0.6 on worn ridges, 0.45 only in the Slinger's wet cup.

### What the map lacks
**Ground: can I be bitten from below here?** Answered by the floor alone, also in greyscale:

| | Look | Source |
|---|---|---|
| **Soft earth** | dark, loose, `#3a2b22`; long churned furrows, clods, no stones. Boots sink 3 cm, leave prints for 4 s and kick up crumbs | Poly Haven [brown_mud_rocks_01](https://polyhaven.com/a/brown_mud_rocks_01), stones taken out |
| **Firm ground** (4 m round every doorway) | pale, flat, stony, `#5f5244`, cracked like a dry pan | [dry_ground_rocks](https://polyhaven.com/a/dry_ground_rocks) |
| The border | 0.5 m wide: firm crust broken off in flat shards over the dark earth. An edge you see, not a blend | our own strip |
| **Causeway edge** | steel plates on cross-beams, 0.15 m above the earth: lit top edge, dark gap below, soil heaped against it. Straight, with a bent plate every 8 to 12 m. Same height for walking and shots as the floor | the floor kit; edge, end and two corner pieces |

Light contrast of firm to soft is 1.8, and no floor mark inside soft earth may look like a bulge.

**Things to hit.** Damage is shown by the thing itself in the four steps above (66%, 33%, destroyed). All at most 1.1 m high on their north edge, so nobody disappears behind them.

| | Whole | Hurt | Broken or shut |
|---|---|---|---|
| **Generator,** 4 x 3 m, in front of its stack | twin diesel block, cable drum, big fan turning at an even speed, steel-grey with worn ochre corners; no team paint | 66%: panels bitten open, fan uneven, thin smoke. 33%: one block dead, fan crawling, housing leans, dark smoke (thin, by the smoke rule) | one blast, fan falls out, black hull. That is the match, so it lasts 2 s. Repair puts patches on, not a clean skin |
| **Mouth,** 2 x 2 m | **black round hole in a pale ring of spoil,** 0.4 m high. On metal the plates are torn and bent up round it. Dust puffs out 1 s before something climbs | 66%: rim slabs cracked. 33%: one side fallen in, stones keep trickling | **a pale heap of slabs with no black left.** Open and shut are told apart in greyscale from across the screen |
| **Core,** 3 x 3 m | shut: a fist of chewed metal and stone ribs, grey and plain. When the last mouth shuts, the ribs **spread in 1.5 s** and show a heart of packed ochre ore, slowly working like a chest | ribs snap off, ore spills | bursts into rubble and ore; the nest's dust settles. No glow, no eggs, no slime |
| **Surge hole,** 3 m | always there as an old shallow dish of cracked earth, so players learn the three places | 15 s of digging: 0 to 5 cracks and jumping pebbles, 5 to 10 the dish heaves, 10 to 15 it sinks into a funnel | open: a black hole as the mouths. After the surge it falls in and is the dish again |

**Landmarks** stand on the blocks the map has. Height rule, so that they cover no more than a wall does: a part `d` metres south of the block's north edge may be at most `2.2 + 1.7 x d` metres high. Nothing hangs over walkable floor.

| Place | Landmark | Its small relatives, in every view of the place |
|---|---|---|
| **Fallen Crane,** west | 6 x 2 m: a dull yellow (`#a07a33`) lattice boom lying on its side, cab crushed at one end, hook and block beside it | broken lattice pieces along walls, slack steel cable on the floor, a wheel bogie by mouth 3 |
| **Split Silo,** east | two 4 x 4 m halves of one round riveted tank, torn apart, torn edges facing each other, ore spilled between | curved tank plates leaning on walls, ore spills (`#7c5c33`), a bent chute in the hall |
| **Leaning Drill,** north | 4 x 4 m: a four-legged tower on a sunken foot, leaning down the screen inside its own block, auger hanging in it | stacked drill pipe, auger bits, grey dried drill mud on the floor |
| **The Wheelhouse,** centre | 6 x 6 m: one great spoked conveyor wheel lying flat on its hub, belt torn off it. It does not turn | belt strips across the floor, rollers, belt frames on the walls |
| **The Camp,** south | 4 x 3 m: generator stack, two soot-black pipes and a cooler behind the generator, the only place where a fan runs and a lamp burns | thick cables from the generator to every room, sandbags, field cots and tins by the safe area |

**A nest is taller than one screen,** so the landmark is often out of sight. Therefore: two or more relatives in every possible view (about 12 m apart), each place has the floor colours the map gives it, and the trail of cable, ore, pipe or belt leads toward the landmark. Relatives are flat or stand against walls: they never change where you can walk or shoot. Check: 5 random stills per place, a viewer names all five places.

**Rock pillar,** 2 x 2 m, tall: a **square-shouldered column of upright slabs**, `#8a7d6c`, flat broken top, a dark ring of old scrapes at plough height. Boulders are round and lie, pillars are angular and stand: the one is scenery, the other stops the Delver. When he hits one, slabs crack and fall off its face; it never breaks. Surface: Poly Haven [namaqualand_cliff_02](https://polyhaven.com/a/namaqualand_cliff_02).

**Gate posts** for the 6 m gates: a heavy square post 0.9 m wide at each end, 2.6 m, ochre worn to the steel, a folded gate leaf chained against the wall. No beam overhead, no sill: this is where the car and the Delver come through.

**HUD,** in the slots it has, nothing over the play area: top bar left = time and stage, middle message line = "Surge from the west, 12 s", right = money. The flags' place shows the generator's health as a bar with a number. Map: generator and open mouths as small pictures, shut ones crossed out, creatures you can see orange. The selector's picture is a render of the real map.

### Sounds
By the sound rules above: real recordings, CC0 first, Epidemic second, **low and full**, nothing thin, high, ringing, no clicks, no gong, no gasp, no screech, hiss or chirp, nothing synthesised, no titles marked "Designed" or "Cartoon". Every file passes the bar in [sounds-game-start.md](sounds-game-start.md#how-not-thin-is-measured-every-new-file-in-pass-a-and-b). Clip set `nb_*`. One moment, one file. At most 6 voices for small creatures, 2 for the Delver, nearest first.

| | What is heard | Start from (Epidemic titles exist, none listened to) |
|---|---|---|
| Scuttler | a pack is **one** dry patter on earth or dull patter on steel, not one per leg; bite a low crunch; death a short crack and drop | "Footsteps, Animal, Insect, Scuttle, Undergrowth, Leaves, Dirt 01" to "03", slowed and darkened; "Gore, Bone, Crush, Break, Crunch" |
| Slinger | wet heave with the tail, heavy splat where the lump lands | "Gore, Splat, Impact, Drop, Loose, Bloody, Flesh, Guts, Fish 01", with a shovel of wet soil under it |
| Moundjaw | earth moving, louder through the 1.0 s, then one thud | "Tools, Garden, Large Shovel, On Dirt, Digging"; BigSoundBank [Fall of stone](https://bigsoundbank.com/fall-of-stone-s1022.html), CC0, checked |
| Plateback | stone dragged three times = the scrape; heavy hooves; wall hit a dull boom | "Rocks, Movement, Heavy Stone, Drag Along Hard Floor"; "Animals, Horse, Foley Stage, Horse Galloping Dirt 01", pitched down |
| Tender | none of its own | |
| Delver | each footfall a rockfall; slow bellow once per stage; plough a long slide | "Rocks, Crash & Debris, Heavy Rock Rolling, Tumbling"; "Animals, Farm, Cow, Exterior, Close, Moo 02", slowed by half |
| Mouth, core, surge hole | stones trickling; shutting a full rock slide. Digging grows for 15 s and is the surge's alarm: no siren | "Rocks, Crash & Debris, Rock Stone, Debris Rolling Down Avalanche" |
| Generator | steady diesel within 15 m, rough below 66%, stumbling below 33%; dies with a collapse. **You hear how home is doing** | "Motors, Combustion, Generator, Diesel Machine, Engine Idle"; "Metal, Crash & Debris, Big Pylon Falls Over, Huge Collapse, Ground Impact" |
| Boots on soft earth, causeway | the map's `ns_dirt*`, softer; `ns_steel*` | in the project |

Warnings are heard as well as seen, but never only heard.

### Order of making
Each step: artist, then an art-director review **in motion from the game camera at all headings**, then on. New creatures stand in the Menagerie (look and every clip) for the owner; nothing waits for him.

| # | Step | The review looks at |
|---|---|---|
| A1 | **Scuttler, look and motion,** in the Menagerie beside a rifleman: near and far model, all clips, state graph. Sets shell, colours and gait method for all others | outline at 8 headings, grey, feet at 2, 4 and 5.25 m/s and in turns, climb, bite, death, 20 at once |
| A2 | **Ground and things to hit:** soft earth, border, causeway edges, mouth, core, generator, surge hole, pillar, gate posts, every state | earth or firm in grey; open or shut; damage steps; cover rule |
| A3 | **Five landmarks and their relatives.** All of them before the first playable: the whole map can be walked from H1 on, and a plain block would be a placeholder | 25 stills, every place named; no soldier hidden |
| A4 | **H1 complete:** Scuttler in the game, dust, hits, bodies, its sounds and the places' | 24 soldiers and 40 Scuttlers filmed; budget; the surge's 15 s |
| A5 | **Slinger** and lump (H2) | draw-back seen at 13 m; lump on every floor and through a blast |
| A6 | **Moundjaw** (H3) | bulge in grey, never mistaken for ground; shimmer rule unchanged |
| A7 | **Plateback** (H4) | front and back told apart at all headings; charge, wall, stuck |
| A8 | **Tender** (H5) | found in a pack of 15 at a glance; who is mended |
| A9 | **Delver, look and motion** in the Menagerie, then in the game (H6) | every warning, feet, digging under, both wounds, death |
| A10 | **Whole match** at both sizes | the list below |

A1 to A3 need no game code and can start now; A2 and A3 can be made side by side.

### Done means
1. No placeholder anywhere: no plain block, circle, stand-in sound or empty picture, in the match, HUD, selector or Menagerie. All credits present.
2. In black at 28 px per metre a viewer names all six creatures at 8 headings, standing, running and in the far model.
3. In one greyscale still of 24 soldiers and 40 creatures on each floor, nobody is taken for the other side.
4. Every main colour (the Delver's ridges, the Plateback's hide and rim) has at least 2.5 light contrast on every floor in a real render, also in wall shade.
5. Planted feet slide 5 cm at most at every speed and in turns; no leg through a body or the floor; no pop between any two states; no clip cuts straight into another.
6. Body, tail, feelers and slabs react to steps, turns, stops and hits in every clip. Twenty Scuttlers never step in time.
7. They climb out of a real hole; nothing fades in, slides up through a floor or appears.
8. Each strong attack is named from its warning alone, without sound, 8 m away, at 28 px per metre; its picture lasts exactly as long as the server's warning.
9. Where a Plateback and the Delver can be hurt is seen from the body; plate hits and flesh hits look different.
10. Soft, firm and metal ground are told apart in greyscale; bulge, mouth open, mouth shut, core shut and core open at a glance.
11. Generator, mouths and core show four steps; the generator's state is also heard.
12. Each of the five places is named from any still inside it. Pillars are never taken for boulders. No soldier is hidden more than by a wall.
13. 24 soldiers, 40 creatures (and again with the Delver), 10 turrets, a fight at 1920 x 1080: at most 150 calls and 300,000 triangles, 60 frames a second with the processor slowed four times.
14. No ring, arrow, glow, beam, screen shake or message over the play area. Sounds pass the bar; none is high, thin, synthesised, a gong or a gasp.

## Step 1 as built (artist, 2027-01-02)
- **Second round, after the first review (2027-01-02).** Measured on the real model in every script: planted feet 0 cm of slide, gun within 2.1 degrees, chest never more than 95 degrees from the hips (past that the hips jump round and the feet step after), enemy contrast 3.4 on the sunlit floor and 3.3 on sunlit olive. `siegeSoldierModel.test.ts` repeats the foot, twist and death checks on the real model; it is skipped where the private model isn't present.
- **Enemy paint is `#ff834e`** (was `#f2643c`) with two narrow bars per part. Corpses lose almost all paint colour within 0.8 s and lie still 1 s after the hit.
- **Light:** sun 2.0 and sky 1.05 instead of 2.4 and 0.7, so open floor and wall shade are closer together.
- **Soldier:** the second choice. There is no Sketchfab token in the project, so the Sci-Fi Soldier, AR-H470 and NASA console could not be fetched. He is a plain Mixamo body (Swat Guy: clothes and boots only) under our own armour; rifle and console are ours. Near 2,887 + 332 triangles with the rifle, far 790 + 88, 38 bones. The model and its paint mask are private art: `art/siege/soldier.glb`, `soldier-mask.png`.
- **Walls come from the map's 1 m cells** (`siegeKitGeometry.ts`: wall, doorstep, low cover, floor kind). The drawn footprint is the whole cell, so you stop where the wall is drawn. To keep the 0.6 m kerb inside one cell, walls running east-west are 0.4 m thick instead of 0.6; north-south ones are 0.6.
- **South of a doorway, a north-south wall starts with one metre of kerb** (0.3 m high); the tall wall and its post start after it. The cell stays a wall cell for walking and shots. Maps follow the same rule.
- **Floor:** 30 loose plates on one sheet, laid and turned by the map itself, so no room repeats. Sunlit floor about `#383a3b`, in wall shade about `#1e2226`.
- **Light:** the sun is behind the south faces, so a soft fill from the camera's side carries them to about `#565b5d`.
- **Left for step 3:** drawing many far soldiers in one batch (F2), the clips for throw, heal, build, knife, climb in and sit at a gun, and the textures and rifle in the arcade build (every public file there is preloaded for all players).

## Step 3's art as built (artist, 2027-01-02)
- **The game talks to `SiegeScene` only** (`arcade-frontend/src/art/siegeScene.ts`, map metres, angles as on the server). When a match opens: `loadSiegeArt()`, `new SiegeScene(map, art)`, `warm(renderer)`, all behind the loading screen. Each frame: `soldier(id, {x, y, vx, vy, a, enemy, sprint, firing})` for everybody the page may show, `bullet(x, y, dx, dy, run, bounces)` per shot in the air, `flag(n, {state, x, y, by})`, `look(x, y, w, h, px)`, `update(dt)`, `render(renderer)`. When it happens: `fired`, `bounced`, `struck`, `died`, `reload`, `gone`. A name that isn't told of `gone` stays where it last was. `under(u, v, out)` turns the cursor into a map place at the height shots fly (1.25 m): aim with that, or shots pass beside the cursor.
- **Soldiers:** every pose is worked out once on the CPU into one texture; two batches (10 nearest the middle full, the rest far) and two of guns draw everyone, 8 calls with shadows. Only men in view are posed. A body keeps its last pose at no cost, 10 s and 1 s of fading.
- **Landmarks:** vault, cistern, dynamo, stacks and masts, each on its own base. Props, kerbs and rocks come from the map data, so a changed map needs no art work.
- **Marks:** stains `#3a1210` at 85% (darker than the brief's `#4a1512`, which read bright on the lit floor), chips on south faces only.
- **Measured** (Chrome on the Mac, 1920x1080, a scripted fight on the real movement code, 40 men, 20 to 27 in view): 85 draw calls at most (98 while following a man), 252k triangles; 60 fps also with the processor slowed 4 times, where posing takes 1.3 ms (95%: 2.0) and drawing 0.9 ms (95%: 1.4). 50 men in one base: 85 calls, 274k triangles, 60 fps. Compiling 0.15 s (0.8 s the very first time); first 3 s without a slow frame. Not measured: a weak graphics chip.
- **Sounds:** `siegeSounds.ts`, 21 `ns_*` clips, 0.17 MB, all CC0 (`tools/sfx/siege_set.py`). `SiegeSounds.ear(...)`, `at(kind, x, y, mine)`, `step`, `reload`, `flag`, `count`, `update(dt)`. Flag taken and dropped use the approved `flag`. They were chosen and cut by measurement; nobody has listened to them yet. In `sounds.json` they have no game until Nexin Siege is in the arcade catalogue: add it to their `games` then.
- **Downloads:** nothing of this is in the preload list of other games (`siegeFiles.ts` and its test). The soldier is in the arcade's private art image.
- **After the review (2027-01-02):** a carried flag flies up the screen or to a side, never down over its carrier, and swings over the top when he turns. Low boulders are broken off level at 1.1 m with a pale, dusty face; tall ones are peaked at 2.3 m. The edge boulders stand shoulder to shoulder (no gap over 0.7 m). Signal House's dishes are half as wide again. A man shot against a wall comes down beside it, and his stain with him. Stains have a smooth, soft outline.

## Step 4's art as built (artist, 2027-01-02)
- **New for the game, all optional, step 3's calls unchanged** (`SiegeScene`): `soldier()` also takes `cls` ("rifleman", "heavy", "medic"), `gun`, `armour` (0 vest, 1 combat, 2 plate), `over` (part over his limit: 0.2 = 20%), `pushX, pushY` (the way his keys push, so a stuck man heaves that way) and `heal` ("injector", "medkit" or null). Once: `threw(id)`, `blast(x, y, r)` with the true radius. Each frame while it flies: `grenade(id, x, y, height)`, `rocket(id, x, y, dx, dy)`. `reload(id)` takes as long as his gun does (`GUN_ART[gun].reload`).
- **Classes.** One skeleton and one set of clips. The heavy: slab shoulders, collar, two drums, a slower and deeper step. The medic: two bone-white tanks that stand apart in a V and show on both sides of his helmet. At 28 px a metre the outlines overlap at most 0.70 (rifleman and heavy), 0.73 (heavy and medic), 0.85 (rifleman and medic, seen from behind; the white tanks tell them there). Armour is thicker plates inside the same outline.
- **Guns and items:** one file, `models/siege/arms.glb`, one atlas, every gun in one draw call. The launcher rides the shoulder, the heavy's gun the hip. A grenade is drawn 3.4 times life size, or it would be four pixels.
- **Blasts** lie on the floor under the soldiers: nobody is ever covered. Full size after 0.08 s, gone at 0.5 s, the longest tongues end at the true radius and stop at walls. A scorch stays.
- **Weight:** over the limit he bows, sinks and steps slower; from 50% over he stands and heaves where he wants to go. Nothing but his body shows it.
- **Shop pictures:** `siegeItemUrl(name)` (`siegeItems.ts`), 19 renders of the real models, 192 px, 90 KB together, clear at 70 px.
- **Sounds** (`SiegeSounds`): `gun(name, x, y, mine)`, `at("boom" | "launch" | "throw" | "bounce" | "heal", x, y, mine)`, `reload(seconds)`, `buy()`. 21 new CC0 recordings, 42 in all.
- **Budget,** 40 men of mixed classes in view at 1920 x 1080 with grenades, rockets and a blast every half second: 93 calls, 272,000 triangles, 60 frames a second with the processor slowed four times. Ten men near the middle have the full model (was twelve). First visit: models 3.6 MB (over the plan's 3, inside its 8 in all). The medic's full model is 3,800 triangles and the far ones 1,000 to 1,090, over F2's 3,500 and 900; the whole view stays under its 300,000.

## Step 5's art as built (artist, 2027-01-02)
- **New for the game, all optional, earlier calls unchanged** (`SiegeScene`): `soldier()` takes `cls: "engineer"` and `build: true` while he builds or repairs (the tool in his hands, sparks at its tip). Each frame: `built(id, { kind: "gun" | "rocket" | "barricade", x, y, a, enemy, done, health })`, `done` and `health` 0 to 1, `a` the way it looks; the turret swings there by itself. Once: `builtFired(id)` with each shot, `wrecked(id, loud)` (`loud` false when it falls apart for want of its engineer), `unbuilt(id)` when it is gone without a wreck.
- **The engineer:** a hard hat and a folded tripod slung across his back, longer than he is wide, so a bar crosses him from above. His outline overlaps the other three by at most 0.79, inside what was accepted for the rifleman and the medic (0.85).
- **Whose it is:** the roof plates carry the team colour, the enemy's with the dark bars the enemy soldiers have. No ring, no light. Two of a turret's floor flaps and each finished plate of a barricade show the side while it is being built; a turret's roof stays bare steel until it works. Scorch on paint is small spots that never join, and never on the bars; a broken plate keeps two whole bars, so the side reads without colour down to the last health.
- **Which way it aims:** the gun by its barrel; the rocket turret by four pale rockets with ochre tips, 29 cm out past the roof, and a roof that narrows to the back. All eight directions read at 28 px a metre in grey.
- **Stages:** folded base, legs or column, head, plates. Under two thirds of its health plates are bent and scorched, under one third some are gone; repairing brings them back. Destroyed: a blast, dark wreckage for 6 s, then it sinks away.
- **In front of men:** turrets stand 1.5 m at most and narrow; a soldier right behind one or behind a barricade shows from mid-thigh up.
- **Shop pictures:** `turret-gun`, `turret-rocket`, `barricade`, `welder` (23 in all, 113 KB).
- **Sounds** (`SiegeSounds`): `weld(id, x, y, mine)` each frame while he works, `at("lock" | "turn" | "turret" | "wreck" | "crash", ...)`: a part locks in place or it is finished; it swings to a target; a gun turret's shot; destroyed; fell apart. The rocket turret uses `launch`, hits on it `plate`. 12 new CC0 recordings, 54 in all.
- **Budget,** 40 men of four classes, 8 turrets firing and 6 barricades in view at 1920 x 1080: 99 calls, under 300,000 triangles, 60 frames a second with the processor slowed four times. To hold that, one man fewer has the full model for about every three built things in view (ten, never under five).
- His model is private art and reaches players with the next private art image; until then he is drawn as a rifleman. Turrets and barricades are our own and public.

## Step 6's art as built (artist, 2027-01-02)
- **New for the game, all optional, earlier calls unchanged** (`SiegeScene`). `soldier()` takes `cls: "infiltrator"`, `gun: "plasma"`, `blade: true` while the blade is in his hand, `scope: true` while he looks through it, `hidden: true` while he is invisible. Each frame: `plasma(x, y, dx, dy, run)` for a bolt, `run` its metres from the muzzle; `shimmer(id, x, y, 1 | 2 | 3)` for a shimmer row (or whenever the row comes: it fades 0.3 s after the last one). Once: `stabbed(id)`, `burst(x, y, dx, dy)` where a bolt lands, `unshimmer(id)`. `fired(id)` knows it. (`plasma` here is the **plasma sniper**, not step 6b's plasma rifle.) `built()` takes `kind: "sensor"`.
- **All an enemy page needs:** a shimmer row holds a place and a strength, nothing else. An infiltrator it is told of with `soldier()` is solid, found by a sensor or showing himself; he comes in over 0.15 s. Stop telling of him with `gone(id)`, or tell `hidden: true` once for the 0.4 s fade.
- **The infiltrator:** a painted cloth hood drawn out to a point behind him and nothing on his back: one pointed shape, where the others are a helmet and packs. His outline overlaps theirs by 0.81 at most in seven headings; facing away to the left it is 0.87 with the medic (white tanks) and 0.86 with the rifleman (pack), so there the paint tells them apart.
- **Invisible:** his own side sees him at half strength with his colour and his name, without a shadow or footsteps. Enemies within 6 m see the floor's own pattern bend by up to four pixels in a soft body shape and flow, up to 8% lighter and darker; on plain floor nearly nothing. It is part of the floor's material: no draw call, the same at every graphics setting. At most four at once.
- **From behind:** he draws back, lunges and is back on guard in 0.55 s; the blade is furthest out at 0.18 s.
- **Plasma (the sniper's):** a white lance 1.5 m long in a magenta skin with a thin tail, a soft blot at the muzzle and where it lands. Bullets are short and yellow, rockets have smoke and a shadow.
- **The scope:** he kneels with the long gun's legs out, which is how everyone else sees it. For the sniper, `ScopeView` (siegeArtScope.ts) gives the offset to add to `look()`: 25 m at most, in half a second, never over 40 m a second. Same angle, same size, nothing laid over the view. The land past the edge now reaches 25 m further, so a scope never finds the end of it.
- **The sensor:** foot plate, thin mast, then the dish hanging down, tipped up and painted last. It turns slowly all the while; broken it hardly moves. 1.7 m with the dish.
- **Shop pictures:** `plasma`, `blade`, `sensor`, `ammo-plasma` (27 in all, 129 KB). Step 6b removes `ammo-plasma`, and the sniper's magazine swap with it: [Energy weapons](#energy-weapons-step-6b-brief-for-the-artist).
- **Sounds** (`SiegeSounds`): plasma shot and burst, blade, `veil(on)` for his own ears only. 8 new CC0 recordings, 62 in all.
- **Budget,** 40 men of five classes, 8 turrets, 2 sensors, barricades, plasma and four shimmers in view at 1920 x 1080: 110 calls, under 300,000 triangles, 60 frames a second with the processor slowed four times.
- His model is private art and reaches players with the next private art image; until then he is drawn as a rifleman.

## Energy weapons (step 6b), brief for the artist
Plasma rifle, plasma carbine and energy core (art director, 2027-01-02). Who carries what, damage, range, charge, weight and price: [Ballistic and energy weapons](../arcade/nexin-siege-balance.md). Where an older line of this guide differs, this section wins.

Filmed from the game camera at 28 px a metre, every ballistic gun is a thin dark line, and the plasma sniper is known only by the pale coil at its tip. So:

1. **The rule: an energy gun ends in a thick, pale, ribbed coil; a ballistic gun is thin and dark to its tip.** In grey too. No ballistic gun ever gets a pale or thick muzzle.
2. **Plasma rifle** (rifleman): 1.0 m, heavy. The front 0.35 m is the coil, 0.16 m thick (10 x 4 px at 28). Deep square body, no magazine hanging below.
3. **Plasma carbine** (medic, engineer, infiltrator): 0.65 m, stubby. Coil 0.2 m long, 0.14 m thick, straight in front of the hand guard. Not a shrunken rifle: one short block with a folding stock.
4. **Colours:** the sniper's coil colour and gun steel; body `#4a4d50`, worn edges. One magenta `#e06cf0` window, 0.12 m, on top of the gun; no other glow, no light on the ground. Team paint stays on the man, not the gun.
5. **Energy core:** a squat drum lying on its side, 0.3 m wide, 0.22 m across: dark steel cage, pale end caps, one magenta slit. On the belt at the back, left of the middle, below the class's own kit, sticking out 0.15 m past the hip. Never upright and white (the medic's tanks), never across the back (the engineer's tripod). The same core for all four classes, the sniper included. Worn exactly while he carries an energy gun, also while the pistol is in his hand; it falls with the body.
6. **Muzzle:** the sniper's soft blot at 0.5 (rifle) and 0.35 (carbine) of its size, 0.1 s. No orange flash, casings or smoke. Kick 0.9 and 0.5.
7. **Bolt: a short plump drop, round at both ends, no tail.** Rifle 0.45 x 0.22 m, carbine 0.32 x 0.17 m; white core over half its width, magenta skin, 1 px dark edge. So: bullet = thin yellow needle, sniper = 1.5 m lance with a tail, rocket = dark body with smoke, these = fat drops. It travels at 11 m/s with its front at the real place; never a beam, never joined into a line.
8. **Hit:** the same blot, 0.4 m (rifle) and 0.3 m (carbine), 0.12 s, thrown back off the wall, with a faint dark scorch for 3 s. No sparks and no bounce. On a soldier, the usual small dark red spray.
9. **Recharge** (2.5 s; sniper 4 s): **no magazine changes hands**; the sniper loses its magazine swap too. He tips the gun down 20 degrees, pulls a lever on its side with the left hand, holds it, lets go and comes back on aim. The coil goes dark at the start and pale again over the last 0.5 s. Legs run on under it; a sprint or a gun change blends it out in 0.2 s. Through `animGraph.ts`, with a test.
10. **Shop pictures,** 192 x 192 like the others: `plasma-rifle`, `plasma-carbine`, `energy-core`. `ammo-plasma` goes: energy has no ammo. The guns lie at the same angle as the rest, so the thick pale coil shows beside them.
11. **Sounds,** CC0 recordings, two or three takes each, most of their weight below 1.5 kHz.
    - Shot: a gas burner or blowtorch catching, over a soft low thump; rifle 0.25 s, carbine 0.15 s and lighter but **not higher**.
    - Hit: a wet weld sizzle, 0.2 s. Recharge: a big transformer's hum swelling, ending in a heavy switch closing. Empty: the same switch, dull.
    - Search "gas burner ignite", "blowtorch", "arc welding", "transformer hum", "breaker switch". Never zap1 or zap2, lasers, synthesizers, beeps or thin clicks.
    - Judge ten seconds of four men firing at once: it must not buzz or tire.
12. **Limits, near / far triangles:** rifle 600 / 110, carbine 450 / 90, core 200 / 40, a bolt 40. All new bolts in one batch; at most 4 more draw calls in all. Pools must grow: `siegeArtShots.ts` has 16 lances and 12 flares; 32 men firing need about 130 drops and 48 flares.
13. **Source:** our own, by script, as the other guns; nothing to download.

**Done means** (stills at 28 and 49 px a metre, in colour and grey; strips for anything that moves):
1. A stranger sorts ten soldiers into energy and ballistic from 8 headings.
2. The core shows in at least 6 of 8 headings, and no class is mistaken for another.
3. Bullet, drop, lance and rocket side by side are told apart in grey and in the three colour-blind views.
4. Recharge has no pop, the left hand stays on the lever, no magazine appears (the sniper too), and the coil goes dark and pale again.
5. Planted feet don't slide while he fires or recharges.
6. The core is there exactly while he carries an energy gun, and falls with the body.
7. The three shop pictures are in, `ammo-plasma` is gone, and the thick pale coil shows at shop size.
8. The sounds pass the ten-second test of 11; credits are in.
9. Triangles and draw calls are within 12.

**Files:** the sniper and its coil are on this branch already: `arcade-frontend/public/models/siege/arms.glb` (the same file as on `work/siege-scene`), `siegeArtGuns.ts`, `siegeArtShots.ts`. Nothing is missing for the coil. Not in git:
- The script that builds `arms.glb`, coil included: `siege-art-tools/infil/tools/build_arms.py` in the session's scratchpad. Use that one; an older copy may lie in `art-work/siege/tools`.
- The private soldiers, `arcade-frontend/public/art/siege/`, the infiltrator among them: put them in this checkout to look at the guns in hand, never commit them.
- `work/siege-scene` also changes `siegeArtShots.ts` (more muzzle flashes), `siegeSoldier.ts` (men seated in the car, whose pack is shrunk away), `siegeItems.ts` and `siegeSounds.ts`. Keep edits there small, they will be merged. Hang the core on the hips, not on the pack, and hide it on a seated man as the pack is.

**As built (step 6b):** `arms.glb` holds both guns, the core and the sniper with the same paler, thicker coil. In code: names, kick, seconds, where each coil begins and its lever in `siegeArtGuns.ts` (`ENERGY_GUNS`, `COILS`); the core and the recharge (arm state `recharge`) in `siegeSoldier.ts`; drops and blots in `siegeArtShots.ts` (one more draw call); burns in `siegeMarks.ts`, with places of their own. For the game:
- `soldier()` with `gun`, and `core: true` whenever he owns an energy gun but holds something else. `reload(id)` charges; it takes `GUN_ART[gun].reload` seconds (2.5, sniper 4). A sprint or another gun ends the movement.
- `plasma(x, y, dx, dy, run, gun)` each frame and `burst(x, y, dx, dy, gun)` at the end; without `gun` they are the sniper's. `struck()` or `died()` as well when it hit a man.
- Sounds: `gun(g, x, y, mine)`, `lands(g, x, y, mine)`, `reload(seconds, g)`, `empty()`. The recharge sound plays to its end by itself.
- Shop pictures `plasma-rifle`, `plasma-carbine`, `energy-core`. `ammo-plasma` has no picture any more: take it out of `siegeGear.json`.

## Step 7's art as built (artist, 2027-01-02)
- **New for the game, all optional, earlier calls unchanged** (`SiegeScene`). Each frame, for every car the page may show: `car(id, {x, y, a, gun, crew: "own" | "enemy" | null, done, paid, health})`; `a` and `gun` are angles on the map, the rest 0 to 1 (`done` the work, `paid` the money). Once: `carFired(id)`, `carHit(id, x, y, dx, dy, hard)`, `carWrecked(id)`, and `uncar(id)` when it is out of sight. Somebody in a car: `soldier()` with `ride: {car, seat: "drive" | "gun"}`, null when he is out; he climbs in or out in 0.5 s by himself. When it is wrecked, tell `died()` for those inside too: they come down beside it. Sounds (`SiegeSounds`): `work(id, x, y)` each frame while it is worked on, `engine(id, x, y, speed, skid, mine)` each frame somebody drives, `stop()` on leaving the page.
- **How it comes to be:** every part that is paid for rises through the floor lift beside the bay; the bay's crane carries it over as the work goes on. Frame on jacks, sides, wheels and armour, hood and roof, gun, and last the roof plates: each stage has its own outline. Paid but not worked on, the parts lie there; worked on but not paid, the crane waits.
- **How it drives:** the body is on springs of its own: it squats, dives, leans out of a bend and swings back, at most 7 degrees. Wheels roll as far as it goes, steer, and ride over the ground one by one on earth. Dust behind the rear wheels on earth only, more when it brakes hard. All of it comes from `x, y, a` alone; the page sends no extra.
- **Whose it is:** two plates on the roof turn over: plain for your people, three stripes for the enemy, bare steel when nobody is in it. A stolen car changes as the thief sits down. The crew shows too: the driver's head in his hatch, the gunner standing in the ring.
- **Damage:** dents under two thirds, the plate over the nose torn off, one side plate missing and thick smoke under a third, tall flames under 20%, then a blast round and over the hull and a dark wreck that sinks away. The crew's blood shows when they land.
- **The workshop** is known by its two bays with a crane, floor lifts, oil, tool mats and a cogwheel and spanner painted on the floor inside each gate.
- **Numbers that don't fit, for the map's owner:** a single crate stands in the west workshop at (3, 54) where a rack reached into the car's way: a car backs straight out of the south gate. The bay's middle is 0.5 m off its gate in the west and 1.5 m in the east (90.5 against 92). The car needs 5.1 m to turn on the spot and roads are 4 m wide: it can't turn round on one. Cars should be built facing north. The crane and the parts are only drawn: nobody bumps into them.
- **Shop picture:** `car` (28 in all). **Sounds:** 11 new CC0 recordings, 73 in all; nothing but a workshop and an engine is heard past the edge of the view (14 m).
- **Budget,** 40 men of five classes, 4 manned cars driving and firing, 8 turrets, 2 sensors, barricades and four shimmers in view at 1920 x 1080: 107 calls, 232,000 triangles, 60 frames a second. Whole cars cast the shadow of a plain hull; with cars about, fewer men get the fine model.
- **No frame stalls at first sight:** `warm()` draws every mesh there is twice behind the loading screen, shadows and the whole map included. Before, five shadow and blast shaders were made in the match's first frames: up to 83 ms, then 50, on a first visit. Anything new in the scene is covered by itself as long as it is in `scene` before `warm()`.
- **Where the triangles go** (40 men in one place, 4 cars, 8 turrets; drawn plus shadow; about 180,000 in all of the 300,000): men 71,000 (98,000 before their shadows got a plain body), the map 58,000 (122,000 before: it now holds only the sides the camera or the sun's shadow can see; not a pixel differs at 12 places), turrets 27,000, cars 12,000, guns and packs 8,000, shots and blasts 3,000.
- **Shadows from a plain body** (`siegeKitShade.ts`): the corners of the far body that lie in one 12 cm square of one bone become one, and armour plates are left out; a man's shadow is about 500 triangles, not 1,000 to 3,800. It is made when the page loads, so the art image stays as it is, and it costs no extra draw call. For a creature: `plainBody(far.geometry)`, `withPlain()` into its own geometry, `castPlain()` on its mesh. Squares of 14 cm and more show at 49 px/m.
- **A driver has nothing on his back** (`SoldierSeat.bare`): the kit hangs on the `pack` bone alone, which shrinks to nothing while he sits under the roof. So everything that belongs to the back kit must hang on `pack`. The gunner stands in the open and keeps his.

## Bug Hunt, as built
### A1 Scuttler (2027-01-02, second round after the art-director's film)
See it: Menagerie, "Nexin Siege: scuttler" (`/menagerie?pick=siege-scuttler`): a rifleman, a crate and an open mouth beside it, the two real sizes along the bottom, detail "Low" = the far model. Code: `matchmaker-frontend/src/pages/`, byte-identical copies in `arcade-frontend/src/art/` (`test_shared_art.sh`).
- **Model** `models/siege/scuttler.glb`, 184 KB: near 1,984 triangles, far 542, shadow 236, 28 bones. Paint and bumps 512 x 512 each, 80 KB together. Ours, made by script; only the stone's grain is from scans (credited). All in git: **nothing of it is private art**.
- **Movement** (the method for every creature): the body's curves are baked (`siegeScuttlerClips.json`, 35 KB: 11 clips, 5 gaits); **the feet are worked out live** (`siegeCreatureMotion.ts`). A foot on the ground stays where it came down until it lifts, then swings to where the body will be. So it can't slide in a straight line, a turn or a stop. Feelers, head, rear and slabs hang on springs. States and the ways between them: `siegeCreatureGraph.ts`.
- **Drawing** `CreaturePack` (`siegeCreaturePack.ts`): `set(id, view)` each frame, `climb`, `bite`, `hit`, `die`, `gone`, `view`, `update(dt)`; `onStep` and `onDust` say when to make sound and dust. `bite()` starts the 0.4 s warning by itself, after its brake. 48 in view: 3 draw calls with shadows, 54,648 triangles, posing 0.7 ms (95%: 1.2 ms) at 4x slowdown.
- **Seen against the floor** (28 px/m, average of 8 headings, linear light): steel 3.4, earth 2.8. Worst heading on earth: near 2.50, far 2.21.
- **The warning** is a pose the outline can't hide: body flat, all six legs thrown out straight, feelers back over the shell, and two pale pincers of 0.25 m, drawn in under the head until then (tips showing at a run), open in front of it. The longest side grows by 26% to 41% at all 8 headings at 28 px/m, near and far model.
- **Rules every creature follows** (tests in `siegeCreatureMotion.test.ts`; the other five copy them):
  - A standing foot lifts as soon as it is 45 degrees off its leg's rest direction toward the body's middle line (60 away from it) or inside the oval of shell and head. A swinging foot goes **round the hip**, never across the body.
  - A swinging foot has a top speed: 8 m/s + 1.35 x the body's own.
  - **A warning starts from a standstill**, never while braking: told too early, the creature brakes to the end first. So its warning then starts late.
  - Every warning has a test of its outline: the longest side at least 25% longer at 8 headings. The render is measured too.
  - A front hit shows twice as big while it stands.
- **For the server (rules):** it stops a creature **before** it starts a warning, and starts the clock of the 0.4 s (and of every other warning) at the standstill. Creatures in a pack keep **0.9 to 1.0 m** between their middles; closer, the legs run into each other and the warning drowns.
- **Loose stones and dust** `SiegeGrit`; **the open mouth** `mouth()` in `siegeKitNest.ts` (its other states come in A2). The ground needs a hole over it: see `holed()` in `siegeNestStage.ts`.
- **Sounds**: 14 CC0 clips `nb_*`, 0.09 MB (`tools/sfx/siege_nest_set.py`), all inside the bar. Chosen and cut by measurement; nobody has listened to them yet. A pack is one patter, at most every 0.3 s.
- **Our choices:** the pale shell is a little lighter than `#a6a59c` on paper, so that it reaches the contrast in the game's light. Each kind has its own 512 sheet for now; they go onto one 1024 sheet when all are made. Packs differ in size (10%), brightness (8%) and which corner is broken off.

### A2 ground, nests, generator (2027-01-02)
See it: Menagerie, "Nexin Siege: ground and nests": seven places, and for each "Damage it, one step", "Whole again" and "Let it work".
- **Ground:** no triangle and no draw call more than before. `SiegeEarth(landOf(map), mats, await loadEarth())` paints the flat ground from a small picture of the map; draw the map with `earth.kit`, everything in a pit with the plain kit. The crust breaks off in whole shards at its edge. Firm to soft measures 1.8. `SoftPrints.step(x, z, yaw)` for each boot where `earth.depth(x, z) > 0.05`; lower that man by `SINK_IN`.
- **Causeways and gate posts** come with the map (`diggings()` in `siegeDiggings.ts`, called by `buildMap`). Feet and shots stay at floor height: the 15 cm are looks.
- **Things to hit:** `NestWorks(mats, earth, grit)`. Each frame, for what may be seen: `mouth(id, x, z, health, onMetal)`, `core(id, x, z, health, open)`, `generator(id, x, z, health)`, `surge(id, x, z, secondsDug, open)`, `pillar(id, x, z)`; health 0 to 1. Once: `stir(id)` a second before something climbs out, `rammed(id, dx, dz)`. `onEvent` says when to play a sound (`WORK_EVENT` in `siegeWorkSounds.ts`), `onBlast` is for the game's own blast. Health that comes back puts patches on the generator.
- **Rock pillars** are also in the file's `rocks`, for collisions; the page doesn't draw those as boulders.
- **Cost,** 1920 x 1080 at 28 px/m, worst place on the real map: all A2 parts in one view 9,800 triangles drawn, 14,900 with their shadows (ceiling 16,000, tested). The whole map with them 97,800 with shadows (137,000 before: faces the camera never sees are now left out, only on maps with soft earth). 120 calls there, 27 of them A2's; `pieces(kit, mats, 26)` brings the whole to 95 calls for 121,000 triangles if calls run short.
- **Textures:** four of 1024, 620 KB. **Sounds:** 15 new `nb_*`, all CC0 recordings through the sound bar.
- **Chosen:** a mouth falls in on its far side, because the camera never sees the near wall of a pit; its 66% step is a ring cracked open in five places. Smoke at 66% and 33% is dark against the pale housing.
- **Shared files touched:** `siegeMapArt.ts` (three lines: pillars skipped, `diggings()`, unseen faces; the ground's picture moved by 64 whole tiles, which shows nowhere), `test_shared_art.sh`, both CREDITS, `creditsData.ts`, `sounds.json`, `menagerieLogic.ts`, `menagerieScene.ts` and their tests.
- **Changes are seen happening** (second round): a side falls in over 0.25 s, a mouth shuts and a core bursts over 0.5 s (`FALL_S`, `SHUT_S`, `u` and `from` in `siegeKitNest.ts`); brown dust is thickest in the first 0.1 s. The pillar's north half is at most 1.6 m high, so whoever stands close behind it shows head and shoulders. Maps with soft earth are cut in squares of 26 m (`pieceOf`).

### A3 Landmarks: all five (2027-01-02)
Code: `siegeLand.ts` (crane, silo, the list of what lies where), `siegeLandWorks.ts` (drill, wheel, camp), `siegeLandParts.ts` (paints, lattices, ropes, plates). Shared, no textures, no downloads: ours, made by script, nothing to credit. `siegeMapArt.ts` draws them from the map file's `mark` and place.
- **Crane:** crushed house with its rope drum, a squashed cab, the boom with its dark wreck inside, then the boom's other half pressed flat on through the yard to the gate; block and hook beside it. **Silo:** two rounded halves torn open toward each other, half a roof each, ore inside and run out between them; legs in the corners the round back leaves, because a shot stops there.
- **Drill:** a pale auger 1.7 m thick leaning to the right over a dark sunken drill floor, its pointed bit in a heap of mud, one long green leg on each side and nothing in front of it. It lies far enough across the view to show its side: steeper, the camera looks along it and its turns read as stacked plates. Round it augers on and against walls only (pale on the floor they read as spike traps), drill pipe in stacks, grey mud without cracks (they read as mines). **Wheelhouse:** pale rim, six thick spokes with dark between, pale hub, the belt off its east side and out through the door. Round it belt strips, roller frames. **Camp:** two soot-black chimneys, the only lamp, a cooler with the only fan that runs (`siegeScene.ts` turns it; `SiegeScene.generator(health)` tells it when to stop: call it beside `NestWorks.generator`). The chimneys' top half is soot; the workshop's painted cogwheel is duller on this map only, so it doesn't outshine them. From it two black cables to every room and gate; sandbags along walls, cots, heaps of emptied tins.
- **Ore:** one big spill between the silo's halves. Everything else is a dull ragged streak, 3 to 1, that points back to the silo: round and bright it reads as loot.
- **Flat on the floor is 20% darker** than the same thing standing (`FLAT`): bright means it stops a shot. Loose wheels are dark steel, broken open and lie against a rope or a boom; no loose rings.
- **Rules held by tests** (`siegeLand.test.ts`): every solid cell shows 1.8 m or more; nobody behind a landmark is covered above mid-thigh; on the floor nothing is higher than an ankle; two relatives or more within 9 m of every spot, one or more outside the gate.
- **Cost,** the whole map with A2's ground, nests, generator and pillars in it and all shadows, no soldiers, 26 m squares, 144 places in four states: at most 95,500 triangles and 88 draw calls (limits 140,000 and 150).

### A5 Slinger and its lump (2027-01-02)
See it: Menagerie, "Nexin Siege: slinger" (`/menagerie?pick=siege-slinger`): walk, trot, back away, stop, turn, "Keep its distance and throw", and throws at a soldier, over 13 m and through a blast, over strips of steel and earth.
- **Model** `models/siege/slinger.glb`: near 1,794 triangles, far 536, shadow 238, 26 bones; with its paint (512 x 512) 260 KB. Ours, made by script, nothing private. Main colour lightened to `#cba178`. Measured in the game's light at 28 px/m, average of 8 headings: steel 3.2, earth 2.7 (far model 3.0 and 2.5; worst heading 2.25).
- **Movement** `siegeSlinger.ts` + `siegeSlingerClips.json` (43 KB: 10 clips, 6 gaits), on the Scuttler's method and rules. Its numbers (legs, body oval, step angles, foot speed, steps a second) are in `SLINGER_KIND`, its page speeds in `SLINGER_SPEED`; no speed is baked into a clip. The tail is five springs that follow where the body looked 0.1 s ago.
- **The warning:** the tail goes up and over until it points straight behind, and is still from 0.55 s on. Longest side of the outline at 28 px/m: 1.35 to 1.88 times as long near, 1.28 to 1.88 far, all 8 headings.
- **Drawing:** the same `CreaturePack`, with `await loadSlinger()`; `strike(id)` starts the 0.7 s warning after its brake. `pack.motion(id).struck` turns true 0.12 s into the throw: the lump leaves at `motion.spot`, about 2 m up.
- **The cup:** `loaded` is false from the throw until 0.56 s into the next rake. An empty Slinger never warns. If it has to run before that, the cup stays empty until it stands and rakes for a whole second.
- **The lump** `SiegeLumps` (`siegeLumps.ts`): each frame `set(id, x, z, height, vx, vz)`, then `land(id, x, z, height)`; or `fly()` to let it go by itself. At most 16 in the air, 24 splats, two draw calls. Pale clay with a dark edge that stays visible over a blast; its shadow falls below it; the splat dries and is gone after 5 s.
- **For the server (rules):** start the 0.7 s at the standstill; fix the aim when the lump leaves, 0.82 s after that; 10 m/s, height from `lumpHeight()` (2 m falling to 0.2 m, so low cover stops it only near its end). Next warning no sooner than 1.1 s after the throw, and only if it stood for 0.6 s of that: send the page whether the cup is full. It turns at most 3 rad/s while it warns, and not while it throws or rakes. When someone is within 4 m it walks backwards, facing him, up to 3 m/s.
- **Sounds:** 5 new `nb_*` (heave 2, splat 3), CC0, all inside the bar; nobody has listened to them yet.
- **Shared files touched:** `siegeCreatureMotion.ts` (a body may turn slowly during a warning; a bone may turn round any axis), `siegeCreatureGraph.ts`, `siegeCreaturePack.ts` (wet parts shine, `rake` dust), `siegeNestStage.ts` (one page for both creatures), `siegeNestScript.ts`, `siegeNestSounds.ts`, `menagerieLogic.ts`, `menagerieScene.ts`, sounds and credits lists.

### A6 Moundjaw (2027-01-02)
See it: Menagerie, "Nexin Siege: moundjaw" (`/menagerie?pick=siege-moundjaw`): walk, run, stop, turn, "Hunt: dig in, come near, snap, flee", climb out, snap, dig in and out, search, hit, two deaths.
- **Model** `models/siege/moundjaw.glb`: near 1,992 triangles, far 526, shadow 272, 28 bones. Ours, made by script. Measured in the game's light at 28 px/m: steel 3.3 to 3.9, earth 2.6 to 3.2 (far 3.1 to 3.7 and 2.5 to 3.1). The wedge is clear in plain black at all 8 headings.
- **Movement** `siegeMoundjaw.ts` + `siegeMoundjawClips.json` (13 clips, 5 gaits), on the same method. Numbers in `MOUNDJAW_KIND`, page speeds in `MOUNDJAW_SPEED` and `UNDER`; no speed is baked into a clip. 1.1 m a round at 3.75 m/s.
- **Under the earth:** `set(id, { under: true })` makes it brake, dig for 1 s and vanish (`motion.below`; it is not drawn). `strike(id)` works from below only: 1.0 s of lifted earth, snap 0.14 s after that (`motion.struck`), then 4 s in the open that nothing shortens but death.
- **Forced up** (hit while hidden, or at the edge of soft earth): it surfaces in 0.7 s, with no warning and no damage (`surface`), and then stays up at least 2 s (`UP_S`), whatever it is told.
- **The earth** `SiegeMounds` (`siegeMounds.ts`), one draw call, at most 10: a dome 1 m round and 0.25 m high, pale cracks between dark plates, still for the last 0.15 s. It begins as whole ground: no pale in the first frame, then the cracks open from the middle out, all there after 0.15 s. Broken open it lies for 1.2 s and sinks in 2.2 s. Set `pack.mounds` and the pack runs it. Without it there is no warning to see.
- **Hidden:** nothing is drawn but the bent ground of `SiegeShimmers`, strength from `shimmerAt(metres)`: nothing beyond 6 m. The game must also check that the soldier faces it.
- **The shimmer on soft earth and crust** (`SHIM` in `siegeEarth.ts`) bends the picture of the ground but never the edge of the crust, and changes no place by more than about 40 of 255, so the dark cracks don't jump about.
- **For the server (rules):** start the 1.0 s when it has stopped under its prey, and fix the aim then; only on soft earth, never within 4 m of a doorway. Count the second of digging in before it can strike.
- **Sounds:** 6 new `nb_*` (bulge 2, breach 2, scoop 2), CC0, all inside the bar; nobody has listened to them yet. The breach was first called "thud", a name kept for a sound the owner banned; its recordings are others.
- **Slinger, two fixes:** it picks up its lump about 0.7 m ahead of its middle, and the dry splat shrinks into the ground instead of fading in dots.
- **Shared files touched:** `siegeCreatureGraph.ts`, `siegeCreatureMotion.ts` (size per leg, a late foot comes down without a jump), `siegeCreaturePack.ts`, `siegeLumps.ts`, `siegeNestStage.ts`, `siegeNestScript.ts`, `siegeNestSounds.ts`, `menagerieLogic.ts`, `menagerieScene.ts`, sounds and credits lists.

### A7 Plateback (2027-01-02)
See it: Menagerie, "Nexin Siege: plateback" (`/menagerie?pick=siege-plateback`): "Hunt: come near, scrape, charge, hit the wall", walk, stop, turn, climb out, charge at a wall and at nothing, ram, search, hit, two deaths.
- **Model** `models/siege/plateback.glb`: near 1,939 triangles, far 528, shadow 220, 28 bones; ours, made by script. Front: one dark cracked plate in a pale worn rim, wider than the body. Back: pale soft folds and the orange patch, no plate. Contrast in the game's light at 28 px/m: steel 3.7 to 4.4, earth 2.9 to 4.0, near and far.
- **Movement** `siegePlateback.ts` + `siegePlatebackClips.json` (12 clips, 7 gaits), on the same method. Body in numbers `PLATEBACK_KIND`; page speeds `PLATEBACK_SPEED` (walk 2.4, charge 6.75) and `PLATEBACK_TURN` (65 degrees a second) in `siegePlatebackScript.ts`. 1.1 m a round walking, 2.4 m charging. The plate nods a beat after each step.
- **Its charge:** `strike(id)` starts `scrape` (1.1 s: rears up, slams the plate flat on the floor, drags one foreleg three times, still for the last 0.15 s), then `charge`, then `hit_wall` or `skid`, `stuck` (2.5 s), `free` (0.5 s). Only death breaks it off. In the warning its outline is at least 25% longer at all 8 headings, near and far.
- **For the game:** call `pack.wall(id)` in the step its plate meets something that holds; the plate's edge is `PLATE_AHEAD` = 1.05 m from its middle. `SCRAPE_S` and `STUCK_S` must equal the server's times; another time means baking that one clip again. It must stand still before the warning starts. `onDust` tells `warn`, `drop`, `rake` and `wall`.
- **My defaults, for the game-designer:** a charge that hits nothing ends in a skid, and it is stuck 2.5 s all the same. Out of its hole it comes on its side, because the plate is wider than the hole.
- **Sounds:** 7 new `nb_*` (scrape 2, hoof 3, boom 2), CC0, all inside the bar; nobody has listened to them yet.
- **Shared files touched, in single lines:** `siegeCreatureMotion.ts` (`turn`, `dust`, `wall()`), `siegeCreaturePack.ts`, `siegeNestStage.ts`, `siegeNestSounds.ts`, `menagerieLogic.ts`, `menagerieScene.ts`, sounds and credits lists.

### A9 Delver, its look and its walk (2027-01-02)
Menagerie: "Nexin Siege: delver". It stands, walks, stops and turns beside a soldier and a Scuttler; its attacks, wounds and death come next.
- **Head and share are one thing:** the boards are worn bright only at the cutting edge, bone is grown from their top back to the brow.
- **Plate:** a middle piece and two round shoulder shields that lie loose on it (each can be shot away), then two narrower rings. **Hide** stands out pale under the rings on both flanks, and the rump lies bare.
- **30 bones:** root, three rings, head, share, 24 in the legs. `siegeDelver.ts`, `siegeDelverClips.json`, `siegeDelverScript.ts`.
- **Walk:** the wave runs from the front pair to the rear, so no leg ever crosses the one ahead of it; 2.4 m a round at 2.25 m/s. Each ring sinks as its own pair takes the weight.
- **Default of ours:** it turns at 0.9 radians (52 degrees) a second, until the game-designer says another number.

### Hits on the big creatures (`siegePlateHits.ts`, 2027-01-02)
On plate: four short dull sparks (0.1 s) and six pale chips flying back at the shooter. On hide: seven dark drops that go on with the shot. `CreaturePack.plated(id, dx, dy)` says which. The Plateback's plate protects nothing until it stands after climbing out. One draw call, 96 bits at most.

### A8 Tender (2027-01-02)
See it: Menagerie, "Nexin Siege: tender" (`/menagerie?pick=siege-tender`): walk, run, flee, stop, turn, "Mend one after the other", "Find it in a pack of 15", climb out, mend, hit while it mends, search, hit, two deaths.
- **Model** `models/siege/tender.glb`: near 1,712 triangles, far 462, shadow 192, 28 bones. Ours, made by script. About 1.2 m across with its arms. The arms are its palest part and the dome a tone darker, so a pale feathered cross stands out of a grey pack. Measured in the game's light at 28 px/m: steel 3.3 to 3.6, earth 2.7 to 3.0 (far 3.1 to 3.4 and 2.6 to 2.9). 48 of them: 3 draw calls, 1.4 ms to pose on a processor slowed four times.
- **Movement** `siegeTender.ts` + `siegeTenderClips.json` (10 clips, 6 gaits), on the same method. 1.0 m a round at 3.75 m/s; numbers in `TENDER_KIND`, page speeds in `TENDER_SPEED`.
- **The wave** is worked out every frame beside the clips (`WAVE_HZ`), so no change of state can stop it; only death does. Speed, turns and steps push the arms, and they swing on and settle after it stands.
- **Mending:** `set(id, { mend: { x, y } })` with the place of the one it mends. Standing, it turns to that one, leans in, and all four arms swing round to it; the front ones stroke in turn. Flakes and a little dust come off the other one's shell at each stroke (`onDust("mend")`). Nothing else marks who is mended.
- **Rule for the game's code:** it mends from a fixed distance between the two middles (`MEND_AT`): Scuttler 0.95 m, Slinger 1.1, Moundjaw 1.3, Plateback 1.4. It starts only within that plus 0.2 m (`MEND_MORE`), and otherwise keeps walking. While it mends, the game keeps turning it to its patient. Send `mend: { x, y, near }` with that distance: dust falls only while it faces and touches the patient (`touches()`).
- **The five kinds together** (Scuttler, Slinger, Moundjaw, Plateback, Tender): 48 in view are 80,900 triangles with shadows and 11 draw calls, 15 at most; 15 in view are 32,400 and 10. Posing 48 takes 1.9 ms on a processor slowed four times.
- **Hit:** only its mending breaks off (`flinch`, 0.5 s: the arms shut like a bud in a little over 0.1 s, then open). `set(id, { flee: true })` makes it run with its arms laid back. `strike()` does nothing: it has no weapon.
- **Standing feet** that come nearer than `close` to their hip step again: in tight turns its knee whirled round. Off for the other kinds.
- **Death:** it keeps its colour until its arms are shut (0.6 s), then dulls over 0.4 s (`dull` in its kind).
- **No sound of its own.**
- **Shared files touched:** `siegeCreatureGraph.ts`, `siegeCreatureMotion.ts`, `siegeCreaturePack.ts`, `siegeNestStage.ts`, `siegeNestScript.ts`, `menagerieLogic.ts`, `menagerieScene.ts`, credits list. New beside them: `siegeTendShow.ts` (the page's other creatures).

### Creature speeds and warnings (set by the game-designer, 2027-01-02, for soldiers 25% slower)
| Creature | Speed, m/s | Warning, s | Where |
|---|---|---|---|
| Scuttler | 5.25 | bite 0.4 | `SPEED`, `SCUTTLER_KIND` |
| Slinger | 3.4, backing off 3.0 | 0.7 | `SLINGER_SPEED`, `SLINGER_KIND` |
| Moundjaw | 3.75, under earth 2.6 | 1.0, bites 0.14 after it | `MOUNDJAW_SPEED`, `UNDER`, `WARN_S`, clip `bulge` |
| Plateback | 2.4, charge 6.75, turns 65 degrees a second | scrape 1.1; stuck 2.5 | `PLATEBACK_SPEED`, `PLATEBACK_TURN`, `PLATEBACK_KIND`, `SCRAPE_S`, `STUCK_S` |
| Tender | 3.75 | none | `TENDER_SPEED`, `TENDER_KIND` |
| Delver | 2.25, plough 7.5 | sweep 1.6, scrape 1.3, comes up 1.8 | `DELVER_SPEED`, `DELVER_TURN`; its warnings to be made |

Every speed is a value and the steps follow it. A new warning time means baking that one clip again.

### Ammunition box (2027-01-02)
One at each nest, just outside its car gate, at the edge of the way: a long low box in our crate green, lid ends in the soldiers' blue gone dull, three rounds stencilled on the lid. 0.58 x 1.04 m and 0.40 m high: no cover. It does not shine or move.
- **Places** come from the map (`ammoOf()` in `siegeDiggings.ts`): (28.5, 47.65) west, (71.5, 52.65) east, (45.9, 27.5) north. The ground outside the north nest's south gate is bare firm earth, so that box lies on a plate of its own, a piece of the walkways' dark floor. Nothing can dig through there either.
- `ammoBox()` in `siegeKitPlant.ts`, about 100 triangles, part of the land: no draw call. See it in the Menagerie, "Nexin Siege: ground and nests", "Big gate".
