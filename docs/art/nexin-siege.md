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
| Infiltrator | narrow, hooded, **no pack**; hood ends in a point | the plasma sniper, **longest gun, 1.5 m**, thin, with a pale coil at the muzzle; the energy core on his belt with it. From step 6f his knife is the one everybody has |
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
- **States:** idle, move, brake, reverse, fire (upper body, over any of these), reload, throw, hit (upper body), heal, build (kneeling), knife (from step 6f every class), shove off when stuck by weight, climb in and out, sit at the gun, die. Die leaves to nothing. Every state runs through `animGraph.ts` with a test; no cut from kneeling to running. Each gun's reload happens only if the gun has the part for it. Energy guns recharge instead, and no magazine changes hands: [Energy weapons](#energy-weapons-step-6b-brief-for-the-artist), 9.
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
| Grenade | tumbling dark can with an ochre band, its shadow on the ground below to show height; bounces, rolls, lies still. From step 6c frag and smoke: [brief](#grenades-smoke-and-the-pulse-step-6c-brief-for-the-artist) |
| Blast | white-yellow core, torn orange edge, full size in 0.08 s, gone in 0.5 s. **Its edge is the true damage radius.** Leaves a scorch mark |
| Shrapnel | hot orange splinters. Every splinter drawn can hurt, and every one that can hurt is drawn |
| Muzzle flash, casings | 1 to 2 frames; casings fade after 2 s, 60 on screen at most |
| Smoke | thin, **under soldiers and shots**, gone within 0.8 s. It never hides anything. **The one exception is the smoke grenade's cloud** (step 6c) |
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
- **Safe area** (until step 7b, then [the dropship](#the-dropship-step-7b-brief-for-the-artist)): a landing pad with a painted white border and low barriers. Its edge is a line on the floor, so you see where protection ends.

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
- At the merge with the car: hide the core on a seated man.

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

## Grenades, smoke and the pulse (step 6c), brief for the artist
Art director, 2027-01-02, after the owner's words of that day ([Owner answers](../arcade/nexin-siege.md#owner-answers)). Where an older line differs, this section wins. Reach, seconds and damage are the designer's: **the art takes them as values**; sizes in brackets are only for the bench. Our own models by script, as all arms; nothing to download but sounds.

**A1. Two grenades, told apart by shape first.** Today's single grenade is a can, and a can is what people expect of smoke.

| | Frag | Smoke |
|---|---|---|
| Shape | **a round ribbed ball**, short neck, lever | **a long straight can**, 2.5 times as long as thick, flat ends, ring of holes at the top |
| Colour | **body worn ochre `#c9973f` all over**, dark ribs, pale neck (first look: a dark ball with pale ribs is a wire cage on a dark floor, and a band is hidden half the time) | pale `#a7ada0`, one dark band |
| Drawn size (after today's enlarging) | 0.42 m: 12 px at 28, 21 at 49 | 0.55 x 0.22 m: 15 x 6 and 27 x 11 px |
| In the air | tumbles fast, one glint a turn | turns end over end, and **trails a thin thread of its own smoke from the hand on** (0.15 m, gone in 0.4 s) |
| On the floor | rolls in a curve, rocks, lies still | rolls straight across its axis, lies still, spits |

- Both keep their shadow. Held in the left hand from the swing until they leave it.
- **Bounce off a wall:** a dull clank, a small pale chip on the wall, a little dust, and it visibly loses speed. Going round corners is the whole game of it, so the eye must never lose it. No throwing line, no landing mark.
- Pictures `grenade-frag` and `grenade-smoke`, 192 px, same light as the others, both standing: ball beside can. Cards "Frag grenade: blast, 3 m" and "Smoke grenade: burns and blinds" (numbers from the table). `grenade` goes once nothing asks for it.

**A2. The frag's blast.** Seen on the real ground (filmed today): the fan is big, quick and ends truly at its radius. **Keep fan, size, 0.08 s and 0.5 s.** But it is a flat flower of straight rays; nothing it hits answers it. Add:
1. **The ground goes up:** 12 to 16 clods (earth) or torn flakes and sparks (steel), 1 to 1.5 m high, down again in 0.6 s, inside the radius. Not orange: orange splinters mean harm.
2. **Dust** rolls from the middle to the true edge in 0.25 s and is gone at 0.9 s: earth-brown or grey, thin, under the soldiers.
3. Rays uneven, three long and the rest short, so it no longer looks like a flower.
4. **What it hits answers:** a turret rocks back up to 6 degrees on its foot and settles in 0.4 s, a barricade shudders, plates drop where the damage step changes. A man killed falls away from the blast.
5. The scorch is 1.5 times as wide with a broken edge. Stays 60 s, 24 at most.
- The rocket's blast gets the same. No shake, flash over the screen or ring.

**A3. The smoke cloud** (bench: radius 3.5 m, 10 s).
- **What it is:** heavy, acrid chemical smoke. It crawls and boils on the floor; it doesn't drift off.
- **Colour: dirty yellow-green grey.** Lit tops `#a9ab7c`, mean `#8b8f66`, folds `#5d6145`. Calculated light contrast of the mean: steel 3.4, earth 3.1, darkest wall shade 4.7; rock only 1.8, where the thick lip does it. Nothing else here has that colour: dust is brown, damage smoke thin and grey, blasts orange, plasma magenta. Never bright or glowing green, no skulls, no bubbles.
- **Shape:** 12 to 24 lumps, 1.6 to 2.2 m wide, 1.6 m high, lit from the upper left, over one ragged sheet on the floor. The lumps turn slowly in place, each its own way, and roll outward and down at the rim.
- **How it reads as harm, not fog:** fog is white, thin, flat and still; this is thick, lumpy and coloured, **with a thick curled lip at its edge** (house rule for what hurts) and churning. And the men in it suffer: a soldier being hurt bows 12 degrees and jerks with a cough about once a second, over his legs, gun still in both hands. No tint on him, no numbers.
- **Its edge is the true radius** within 0.3 m, never outside it by more, and it stops at walls like a blast does (`way`). Walls and doorposts south of it stand in front of it.
- **Life:** the can lies still, spits 0.15 s; grows from the can to full in the designer's time (bench 1.0 s), and the drawn edge is the edge that hurts and hides at every moment; full and boiling; for its last 1.5 s the boil slows and the folds pale. **At the end, holes open all over within 0.3 s**, and the last rags sink and are gone 1 s later: rags hide and hurt nobody. The spent can lies there 5 s. No scorch.
- **From outside:** the middle covers 90 to 95%: no floor pattern to be read, no man either. The last 0.5 m before the edge covers about half, so nobody pops out: who comes out or goes in does so over 0.2 s. The server must not send whom the smoke hides; the picture alone protects nothing.
- **From inside:** round **your own** soldier the smoke is thin (about 25%) at his feet and **thickens evenly outward**: from 1 m on, reaching full 0.7 m beyond the sight the designer sets (bench 2 m). The same lumps go on through it, only thinner, with no bare floor and no inner edge: the first look was a wreath round an empty room. It moves with you. You always see yourself, your gun and the floor at your feet. Everything further off gets the game's usual shade for what you can't see, over what you saw last. No veil over the screen, no blur, no dimmed HUD. Your pointer stays sharp.
- **Shots, rockets and grenades are drawn over the cloud** (dark edge as always), muzzle flashes inside it are not. Names of your own side stay.
- **Two clouds that meet** look like one: same light, no seam, no double darkness.
- **Limits, four clouds full in view at 1920 x 1080:** 2 draw calls and 100 lumps for all together; at most 4 layers over any pixel of one cloud and 7 where clouds overlap, 1.2 screens of painting in all; normal blending, no second render, no shadow of their own; 1.0 ms of script with the processor slowed four times, out of the 3 ms for blasts and smoke. One 1024 sheet, 150 KB, baked from our own smoke made in Blender. The low graphics setting halves the lumps and makes them larger: **never thinner, never another edge**. Further clouds than four: the oldest loses its boil, never its cover.

**A4. The repelling pulse** (bench: reach 3 m, all round, 0.15 s). **A hard shove of air, not a shield and not magic.**
- **Seen:** in one blow a **wall of dust and grit** bursts from his feet out to the true reach in 0.12 s: a broken, torn front 0.3 m thick, in the floor's own colour but paler (earth `#8d7c68`, steel `#9a9d9a`), cut off by walls. Behind it the floor's pattern bends outward by up to 10 px at 28 and springs back: the trick of the infiltrator's shimmer, much stronger and only for that moment.
- **It shows its reach honestly:** the front stops dead at the reach, drops its dust there, and everything is gone 0.35 s after the press. Nothing stays: no ring, dome, glow or mark. If the designer's pulse works longer than 0.15 s, the front hangs at the reach for exactly that long.
- The same for him, his side and his enemies. Not orange (blast), not magenta (plasma), no light: nobody may take it for either. If it turns out to work only forward, the same front as a fan with torn sides.
- **What it flings:** at the place where the front meets it, each thing gets a puff of dust and **turns visibly**: a bullet leaves as a fresh full streak, a bolt as a bolt, a rocket swings round with a kink in its smoke, **a grenade jumps 0.5 m, spins twice as fast and flies off**, its shadow with it. Flung things look as before: whoever they hit, they hurt.
- **What else answers:** loose dust lies down again 0.4 s later; casings skip away. Soldiers aren't pushed: only a flinch of 5 degrees away from it. **A smoke cloud bulges away at its edge and closes again in 0.6 s, but shows nothing new**, unless the designer rules that the pulse clears smoke; then a hole is really a hole, for the server too.
- **The man:** he drops his weight, throws the left arm out flat with an open hand, and the gun dips in his right. Arm out at 0.08 s, gun on aim again at 0.35 s, legs run on under it. The effect starts with the press, before the arm is out.
- **The device:** a thick dark steel cuff on the left forearm, 0.2 m long, 0.16 thick, two bone-coloured slats. **The heavy wears one on each arm** and throws both out. It hardly shows from above, and needn't: how many charges someone has left is not shown to others.
- **Limits:** at most 6 at once, 1 draw call for all fronts; the bending has 4 places of its own in the floor material, so it never takes an infiltrator's shimmer away.

**A5. HUD, in today's fixed tiles.** All six 70 px tiles are taken, and nothing grows. So two tiles split into halves, 34 x 70 each, with a picture of 30 px, its key at the top, its name below ("Frag", "Smoke", "Medkit", "Pulse"):
- **Grenades:** frag (G) | smoke (its own key), each with its number. Two keys, never one key that changes over: the wrong one in a hurry kills you.
- **Medkit (F) | pulse.** Pulse picture: the cuff with its open hand, from our model, palm toward you. **Charges are slots under it: one for everybody, two for the heavy**, each 12 x 5 px: full is bone, empty is a dark hollow, one coming back fills from the left. No number, no glow.
- Each half must be known at 30 px in grey. Keys: never W, A, S, D.

**A6. Sounds,** recordings, CC0 first, `ns_*`, two or three takes, by the bar in [sounds-game-start.md](sounds-game-start.md#how-not-thin-is-measured-every-new-file-in-pass-a-and-b):

| For | Recording to look for | Not |
|---|---|---|
| Pulse, 0.3 s | a big **whump of air**: air cannon, airbag, a heavy tarpaulin or sail snapping full, over a low thud; then a patter of grit | gong, ring, whoosh that rises, any electric or synthetic tone |
| Smoke starts | a dull pop and a **low** rush: fire extinguisher or steam, cut to most weight below 1.5 kHz, 1.5 s, then a faint rumble under the cloud | thin hiss, whistle |
| Coughing | men coughing, short; once in 2 s for each man, at most 3 voices | gasping (banned) |
| Frag | `boom1` to `3` with falling dirt or metal after it, by floor | a longer or higher boom |
| Bounces | ball and can, each on steel and earth: dull, low | clinks, ringing |

**What the game tells `SiegeScene`:** `grenade(id, x, y, height, kind)`; each frame `smoke(id, { x, y, r, age, left })`, where `r` is the radius **now**; `inSmoke(sight | null)` for your own view; once `pulse(id, x, y, r, seconds)` and `flung(kind, x, y, dx, dy)`; `soldier()` takes `choking`. Walls through `way`, as blasts do.

**Done means** (on a real map, at 28 and 49 px a metre, in colour and grey, on steel, on earth and in the darkest wall shade; films for what moves):
1. Frag and smoke are told apart in one still: in the hand, in the air, on the floor, in the HUD half and in the shop.
2. A stranger who sees the cloud for one second says "don't go in there", and doesn't say fog, dust or fire.
3. The drawn edge lies within 0.3 m of the values at the start, in the middle and at the end, and no smoke passes a wall.
4. Nobody is found inside from outside. Inside, your own soldier, gun and pointer are clear on every floor.
5. At the end, the frame in which it stops hurting is the frame in which holes open.
6. A bullet, a bolt, a rocket and both grenades can be followed over a cloud and through a blast.
7. A blast moves the ground and what it hits, and its fire still ends at the true radius.
8. The pulse's reach can be pointed at within 0.3 m from one film seen once; 0.4 s after the press no trace is left. Nobody takes it for a blast or an infiltrator.
9. A grenade flung back is seen to turn, and its new way is clear within 0.1 s.
10. Choking, throwing and pulsing don't slide a planted foot, don't pop, and the gun is on aim again in time.
11. Four clouds, two blasts, two pulses and 40 men: inside the limits above, 60 frames a second with the processor slowed four times, and at most 4 draw calls more than today.
12. Nothing over the play area, HUD size unchanged, credits in.

## Step 6c's art as built (artist, 2027-01-02)

Both grenades, the smoke, the pulse, the blast's answers and the sounds.

- **Files.** `siegeArtSmoke.ts` (the cloud), `siegeArtPulse.ts` (the front), `siegeArtDebris.ts` (clods, flakes, grit, chips): shared, in
  the `test_shared_art.sh` list. Small changes in `siegeKitShimmer.ts` (four places that bend the floor outward, `shove`),
  `siegeArtBlasts.ts` (`SiegeFlyers`: kinds, bounces, the thread of smoke, `flung`), `siegeArtGuns.ts`, `siegeSoldier.ts`, `siegeCrowd.ts`.
  Menagerie: "Nexin Siege: grenades, smoke and pulse" (`siegeArtNades.ts`).
- **For the page** (`SiegeScene`): `grenade(id, x, y, height, "frag" | "smoke")`; `smoke(id, { x, y, r, age, left })` each frame and then no
  more; `inSmoke(2 | null)` each frame; `pulse(id, x, y, r, seconds)`, r from his middle (the reach from his edge plus his own radius);
  `flung(kind, x, y, dx, dy)`; `soldier()` takes `choking`; `threw(id, kind?)`: without a kind his hand holds a frag grenade.
  Pictures: `grenade-frag`, `grenade-smoke`, `pulse`. The old `grenade` picture goes when the shop no longer asks for it.
- **Cloud.** One draw call for all. 19 lumps each for the newest four clouds, a floor sheet for every one of up to eight. Each pixel
  knows how far inside the true edge it is (64 ways, as `blast()` and the server), so the drawn edge is the edge that hides, walls
  included. It writes the depth at which the eye leaves the cloud: men in it are covered, a man or wall on this side stands in
  front. Muzzle flashes inside aren't drawn, shots are. Four clouds at 1920 x 1080: 2.2 layers a pixel on average, 6 at most,
  0.21 screens in all, 0.1 ms of script (1.0 at worst with 4x slowdown).
- **Pulse.** Out in 0.12 s, hangs until `seconds`, gone 0.2 s later. It is laid over whatever his arms do, as recoil is, so a reload goes on.
- **Frag.** Worn ochre all over, six dark ribs, pale neck and lever, 0.42 m. From inside a cloud the same lumps go on: about a quarter of
  cover at your feet, a sheet under them without holes, thicker with every step from 1 m, full at 2.7 m. At its end it tears into soft wisps.
- **Blast.** Same call, `blast(x, y, r)`. Three long rays, the rest few and uneven; clods on earth, torn flakes and sparks on steel; dust in torn puffs, never a
  ring, under the men, gone at 0.9 s. What is built and the cars rock away from it unless a wall is between; plates drop where the damage
  gets a step worse; a man it kills falls away from it. Scorch with a broken edge, a minute, the newest 24.
- **Sounds** (`siege_set.py`, all CC0 recordings, 23 files): `SiegeSounds` has `boom(x, y, steel, mine?)` (near: the blast and what comes
  down after it, by floor; past 16 m only its weight), `smoke(x, y)`, `pulse(x, y, mine?)`, `fuse(x, y, mine?)`, `bounce(x, y, kind, steel)`,
  `clank(x, y)` and `cough(x, y)`, which may be called every frame: once in 2 s for each man, three at most. `steel` is `SiegeScene.steel(x, y)`.
- **Differs from the brief.** The grenade is in his right hand until it leaves, because the throw clip throws with the right; the gun waits
  in his left. A cough jerks him 17 degrees, not 10: less can't be seen from above. A heavy pushes his gun out with both arms, since it needs both. Cuffs are drawn on the ten men nearest the middle only.

## Step 6d's art as built: supplies in buildings (artist, 2027-01-02)

- **Come or run.** Every supply stands in the same flat tray, 0.7 x 0.5 m, pale rim, square to the walls. Nothing that lies there packed has
  ochre on it, so **ochre on the floor always means a live frag.** Live ones are bare, tilted and roll.
- **Told apart in grey:** ammo is a full box with two rows of cartridges, the frag a pale ribbed ball with a dark neck, the smoke grenade a
  long pale can with a dark band, the pulse charge the soldier's own cuff: two pale slats side by side.
- **Coming and going.** It is simply there, since by the rules nobody sees one appear. Taken, it goes up into his hands in 0.2 s. No glow, no message.
- **For the page** (`siegeArtSupplies.ts`, `SiegeScene`): `supply(id, { kind: "ammo" | "frag" | "smoke" | "pulse", x, y })` as often as you
  like, `supplyTaken(id, x, y)` with the place of who takes it, `unsupply(id)` when it is gone. Sound: `SiegeSounds.take(kind, x, y, mine?)`,
  low, a knock and a strap. `supplies.glb`, 111 KB, 184 to 242 triangles each, one draw call for all and one for their shadows.
- **Measured** with 40 men, 4 clouds, 2 blasts, 2 pulses and these on screen, 1920 x 1080: 60 frames a second, also with 4x slowdown
  (19 ms at the slowest twentieth), 91 draw calls.

## Step 6f's art as built

**The blow.** One for every class and every gun: `SiegeScene.stabbed(id)` at the press, `cut(id, on, x, y, who?)` 0.4 s later with what it met (`body`, `steel`, `stone`, `miss`); who dies of it: `died(id, dx, dy, true)`. An unseen man's blow on somebody: `cut(null, "body", x, y, who)`, so nothing of him shows.
- We have no clip of a wide one-handed cut, so it is made in code over the aim pose: hips, shoulders, arm and one step of the front foot. His hand goes round 165 degrees, 185 on a miss, and stops short on steel or stone.
- The gun stays in his left hand, muzzle down and out to the left; machine gun and energy cannon stay at the hip, the launcher on the shoulder (his left hand slides back along the tube). Nothing in his hands disappears. A reload or a recharge goes on and is taken up again where it would be by then.
- Ways in: aim, fire, sprint, reload, recharge, healing or building, a hit. Not from a throw, a scope or a seat. Out through aim. A man hit in the middle of his blow still lands it, unless he dies.
- **Struck:** pale chips and dust for 0.2 s, shoulders and head go round with the cut, one step of 0.34 m. **Killed:** he tips along the cut within 0.1 s, turns as he goes down and lies the way it went; the blood comes under him 0.6 s later.
- The knife: 0.35 m, in a sheath on everybody's chest, its place found from what he wears there. Drawn on near men only.

**The energy cannon** (`plasma-cannon`): at the hip as the brief says. `soldier()` takes `charging` while the button is held; `fired(id)`; `plasma(..., "plasma-cannon")` each frame; `burst(x, y, dx, dy, "plasma-cannon", r)`.
- The splash runs out to the `r` it is given and stops at walls; without one it takes `CANNON_R`, the rules' 2.5 m. Send the game's own number once it has one. It leaves a burn on earth and a smaller one on steel; turrets and cars rock.
- While he charges, the right foot goes back 0.26 m and he sinks in behind the gun. Cable and strap stay on him when he falls. Charging from the core takes 5 s.
- After a pulse, count `run` from there: the ball is pressed flat for 0.1 s and its tail comes round by itself.
- The heavy's core hangs on his right hip now, beside the cannon's cable.
- 908 triangles near, 284 far. Ball, mouth and splash are three draw calls while there is one.

**The other slot.** `soldier()` takes `other`: what he carries there, far model, same draw call. Heavy: upright between the drums; infiltrator: along the spine; rifleman: across the back; medic and engineer: level under the tanks or the tripod; a tool: right hip. When `gun` becomes what was `other`, he changes over in 0.4 s: down, across, up, and is not ready to fire until then. While a tool is in his hands, his gun hangs. He keeps it when he falls.

**Sounds,** recordings only: `charge(id, x, y)` and `uncharge(id)`, `gun("plasma-cannon")`, `ball(id, x, y)` every frame while it flies, `lands("plasma-cannon")`; `swing(x, y)` at the press, `knife(on, x, y)` as it lands (a miss has only the swing). Tell nobody of the swing of somebody he can't see.

**Frame rate,** 40 men at 1920 x 1080 with 8 cannons charging and firing, 8 balls in the air, blows, smoke and blasts: 60 a second with 98 draw calls; 51 on a processor four times slower, measured on a busy machine.

**Still to do:** the Menagerie entry, taking the blade's picture out of the shop.

## Step 6c2's art as built: steps you can hear

**Ground nobody of your team sees** keeps the shade it has. Nothing else is drawn for the view behind you: no line, cone or marker.

**Steps** (`siegeSounds.ts`; 44 clips, all CC0 recordings through the sound bar, `tools/sfx/siege_steps_set.py`; nobody has listened to them yet):
- **Soldiers:** walking and sprinting, on steel and on earth, three or four takes each. Rifleman, engineer and medic share boots; the heavy is slower and deeper; the infiltrator has a soft sole.
- **Seen:** `step(x, y, steel, { mine, team, cls, sprint })`, hooked up in `siege.ts` to `SiegeCrowd.onStep`. Walking carries 3 m, sprinting 10 m, at the end of that a third as loud. Your team's are at 40%, your own at 60%.
- **Unseen:** `unseenStep(side, near, steel, { cls, sprint })`, once for each step told of. `side` is one of eight as angles on the map: 0 east, 2 south, 4 west, 6 north. Near is 0.9, far 0.5, the same from every side. `unseen(sound, side, near)` does the same for a blow, a bounce, a tool or a gun.
- **Two ears tell left from right only;** north and south both sound in the middle.
- **Crowds:** three steps of others at once, one of them your team's at most, the loudest first. They share the five voices others have, and louder things go first.
- **Creatures, 8 m:** `hunt()` once as a Bug Hunt opens fetches them; then `creature(kind, x, y, steel)` for each foot, or `unseenCreature(kind, side, near, steel)`. A whole kind makes one sound every 0.24 to 0.5 s, so a pack is one patter. Slinger: two soft pairs. Moundjaw: hands slap down, the rear drags. Tender: small pads. Delver: a rockfall. The Scuttler's `nb_patter*` and `nb_steel*` and the Plateback's `nb_hoof*` are the Bug Hunt's own files and come with its branch.

## Hand to hand and the energy cannon (step 6f), brief for the artist
Rules and numbers: [the designer's](../arcade/nexin-siege.md), "Rules: primary and secondary weapons". The ballistic cannon is today's launcher, unchanged. New are one blow for everybody and one gun.

### Hand to hand
Owner, 2027-01-02: "every class has the same hand to hand capability. no one has a special blade. everyone has the same one that does the same damage."
1. **A knife for everybody, the same one, not the gun's butt.** It is what the owner says, and one blow looks the same with a rifle, a launcher or a welder in hand. A knife is only 10 x 2 px at 28 px/m, so **the arm and the body carry the picture,** the blade only finishes it: 0.35 m, broad, bare pale steel, dark grip. Sheath on the chest strap of all five classes, small.
2. **A wide cut from right to left at chest height,** not today's straight jab: it hits a 135 degree cone, and a jab looks like a miss at 60 degrees to the side. The hand travels at least 120 degrees around him.
3. **The left hand keeps the gun,** muzzle down and out to the left, hanging on its strap; machine gun and cannon stay at the hip, the launcher on the shoulder. Nothing disappears from the hands or pops back into them.

| Time | What is seen |
|---|---|
| 0 to 0.12 s | the right hand leaves the grip and draws from the chest, the gun swings down and left |
| 0.12 to 0.32 s | **wind-up, held:** arm stretched out to the right and behind, shoulders turned 50 degrees, hips low. From above, an arm with a pale tip stands out beside him: the warning to the other |
| 0.32 to 0.40 s | hips, then shoulders, then arm come round; front foot steps 0.25 m and is planted; **the hit at 0.40 s, straight ahead** |
| 0.40 to 0.55 s | the arm runs on to the left and brakes; pack and belt follow 0.1 s late |
| 0.55 to 0.85 s | knife away, hand to the grip, gun up. The next blow at 1.0 s starts from guard |
4. The step is drawn only; he stays where the game has him. While he runs or backs off the legs keep their own gait, waist and up strike. No sliding feet.
5. **Ways in:** aim, fire, low, sprint (0.06 s). Reload and recharge go on in the rules: the hand leaves the magazine for the blow and comes back to where the reload is by then. Build and heal: he gets up or lowers the tool first, inside the wind-up. Never from a throw, the scope or a seat. **Out** through aim. Death ends it at any time. A test for each way in the graph.
6. **Struck:** shoulders and head turn with the cut, one step to catch himself, 0.35 s, legs free; chips and dust from the armour at the point of contact, 0.2 s. No spray of blood. Killed: the fall that goes with its direction. **Miss:** the arm carries him 20 degrees further. On steel, rock or a turret: sparks or dust, and the arm stops short.
7. **No cone, arc, streak, flash or marker,** also none on the one who can be hit.
8. **The unseen infiltrator, careful blow:** enemies see nothing of it, no knife, no shadow; only the victim's reaction and the dull sound. Any other blow shows him solid within 0.15 s, already in the pose of that moment. He himself and his side see the whole blow on his half-strength figure.
9. **Clips. We have:** idle, run and walk, `hit`, both deaths, and today's stab: code that moves the arms over `idle`, too little for this. **Missing:** one one-handed wide cut with body and a drawn-back arm, used by all classes from the waist up; look on Mixamo (never in git), checked frame by frame. If none fits, code may do it, but hips, shoulders and step must be in it. Left hand on the gun in every frame.
10. **Sounds,** recordings: cloth and a short breath out, a dull blow on a body, a dull knock on steel, a low swish on a miss. No singing blade.
11. The tile and the shop picture `blade` go: the knife needs no slot. Right mouse button stands in the help, not over the play view.

### The energy cannon (`plasma-cannon`, heavy only)
12. **At the hip across his front, not on the shoulder**: the launcher already is the thing on the shoulder, and that place must tell them apart. On a broad strap, both hands on it, feet wide.
13. **Shape:** 1.35 m. The front half is **two thick ceramic coils with a gap**, 0.34 m and 0.28 m across, round an open mouth; behind them a deep square body, a grip on top for the left hand, a thumb-thick cable to the core on his belt. At 28 px/m 38 x 9 px: **a club with two pale rings.** Machine gun: thin barrel and drums. Launcher: smooth tube beside the head. Plasma rifle: 1.0 m, one coil, at the shoulder.
14. **Charging, 0.6 s, for everybody to see:** he leans into it and plants his feet; the coils light up from back to front, first dull violet, then magenta, last a white core in the mouth that grows to 0.25 m; the gun trembles by 1 cm at the end. It lights the floor by paint, no lamp. Let go early: it goes out from front to back in 0.2 s.
15. **Shot:** a long soft push back, gun 0.12 m, hips and half a step after it. Coils fade over 0.5 s. He can't aim a rifle's pose with it; out of charge, lever and dark coils as on the other energy guns.
16. **The ball:** 0.5 m, white core, magenta skin `#e06cf0`, flat in front, ragged tail 0.5 m, its surface boiling slowly; a soft light on the floor below it, drawn. At 7.5 m/s it is watched coming, so it must look good slow. The sniper's is a thin lance, the rifle's a small blot. **Flung back by the pulse** it is squashed for 0.1 s, its tail turns round, size and colour stay.
17. **Blast:** splashes flat over floor and wall **out to the real radius**, magenta to dull violet in 0.4 s, a glowing edge on steel for 1 s, scorch on earth. No smoke column, no orange, no lightning: so nobody takes it for a grenade or a rocket.
18. **Sounds,** recordings: a low growing hum, a dull heavy discharge, a soft deep roar on impact. Nothing high, no zap.
19. **Picture** `plasma-cannon`, 192 x 192, at the angle of the others.
20. **Limits, near / far triangles:** cannon 1,400 / 300, knife 120 / 0. Same arms file and atlas, no new material, no lamp; ball and blast from the plasma pools.

### Two slots
21. **The other weapon hangs on him,** far model only: on the back, or the hip for short ones. It must not hide the class: on the heavy between the drums, on the engineer under the tripod, on the infiltrator flat along the spine. Changing: down, across, up, 0.4 s, seen by others.
22. **HUD:** two tiles, primary (R) and secondary (Q), size and place as now; an empty slot shows its name without a picture. Medic and engineer: injector and welder. Shop: the same two headings, in the popover only.

### Done means
1. The blow as strips of 12 frames at 28 px/m, 8 headings: standing, running, sprinting, out of a reload, with launcher, machine gun, cannon and welder in hand; a hit, a miss, against a wall, a kill. Without sound, the wind-up is told from a throw, a shot and a reload, also from behind.
2. All five classes: same clip, same seconds, hit at 0.40 s, tested. No left hand off the gun, no sliding, no cut.
3. Heavy with machine gun, launcher and energy cannon, and the rifleman with the plasma rifle: black on white at 28 px/m, 8 headings, each told apart.
4. The cannon in the real game: charging, broken off, ball in flight, hit on earth, steel, a man and a turret, flung back; beside rocket, frag grenade and sniper.
5. A careful blow filmed from an enemy's page: nothing of the infiltrator to be seen.
6. Every class with its second weapon put away, at 35 px: class still named rightly; changing as a strip.
7. HUD and shop at 1280 and 1920: two slots, no blade tile, no size changed, nothing over the play view, no cone or marker.
8. Motion passes as "pending owner motion check"; sounds are the owner's to judge.

## The dropship (step 7b), brief for the artist
Everybody starts here and comes back here when he dies. In the middle "a big glowing white pit that represents the teleporter" (owner). Rules: [Rules: the dropship](../arcade/nexin-siege.md); limits: [tech](../tech/nexin-siege.md). Same camera, scale and even light as the map.

1. **The place: a worn troop hold, cut open from above.** 36 x 18 m of deck for up to 48 soldiers, walls 2.2 m with pale tops and the kerb rule of the bases, no roof, nothing overhead. It is made of map cells like a base, so walking and walls need nothing new.
2. **Take what we have:** tread plate floor, wall, kerb, post, crates, console, pipes, tools. Poly Haven, CC0: [old_military_crate](https://polyhaven.com/a/old_military_crate), [ammo_box](https://polyhaven.com/a/ammo_box), [old_military_compressor](https://polyhaven.com/a/old_military_compressor), [metal_tool_chest](https://polyhaven.com/a/metal_tool_chest). **Ours, new:** outer hull, pit, folding benches, weapon racks, armour lockers, lashed nets.
3. **Plan:** the pit in the middle with at least 5 m of free deck all round. West end: weapon racks and ammo cages. East end: lockers with armour hanging open. Long sides: folding benches with harnesses. So it says what it is for, but shop and class open anywhere aboard: nothing lights up or beckons. Free ways 3 m wide everywhere; nothing within 4 m of the pit but cables in the floor.
4. **Nobody's:** no blue and no orange anywhere on the ship. Bone-white `#c9c2b0` worn stripes and ochre edges. Everybody aboard holds his gun low, barrel 45 degrees down, and can't raise it: that says "no fighting here" without a word.
5. **Outside:** hull plates slope away 3 m from the wall tops, then two engine pods on each long side, dark, with slow heat shiver. Beyond, **far below, the planet**: the brown land of the map, tiny, pale and bluish with distance (mean near `#7d8288`), and two thin layers of cloud sliding past at different speeds, 1 to 2 m/s on the screen. It must read as a long way down and never as floor you can walk on; no stars, no black space, no edge of a picture.
   - **Windows in the deck** (after the first look: with the HUD the view is only 437 or 796 px high, so from the middle neither land nor clouds are seen and the ship is a cellar). Four panes of scratched armoured glass, 3 x 3.5 m each, two west and two east of the pit, their middles 9.5 m from its middle, between the cable channel and the dashed line. Through them the same land and clouds slide by. Dark steel frame 0.25 m, two thick ribs across, so nobody takes it for a hole; level with the deck, one walks over it. At most half as bright as the pit. Every still for review shows the real play view with the HUD.
6. **The pit:** 6 m across, the brightest thing in the game and the only thing aboard that shines.
   - A **real shaft**: a worn steel rim 0.5 m wide and 0.15 m high, its edge chipped ochre; the north inside wall shows 1.2 m deep with steel ribs; four thick cables run into it under grating.
   - In it, 0.8 m down, **white light like a slow heavy liquid**: core `#f4f7ff`, cooler folds `#c3cddb`, one turn in 12 s, with a thin white mist that stays below the rim. Never a flat white disc, never blue, no sparkles, no beam upward.
   - Its light lies on the deck to 3 m from the rim and on legs and undersides of who stands there, strongest at the rim. It never whitens helmets or shoulders: team paint stays as it is everywhere.
   - While you have to wait, the light is down to 60% **on your own screen**, and back to full in 0.5 s when you may go. The status box says the seconds. If you come too early you stop at the rim.
7. **Going in** (1 s, the server's): he steps over the rim, sinks with bent knees, and the white takes him from the feet up, all gone after 0.5 s; the light swells a tenth and settles. Then the view is on the map. **No white screen.**
8. **Arriving,** on the map and aboard the same: a man-shaped solid white figure for 0.15 s, which drains from the head down in 0.35 s and leaves the soldier crouched, rising at once. A soft white patch on the ground under him, gone in 0.8 s. He can move from the first moment. Aboard, the dead arrive at the two ends, between racks and benches, never in front of the pit. It is the only white light in the game, so it always means "teleporter".
9. **Going back up alive** (owner: an "ability to teleport back to the dropship", not within 15 s of a hit or a shot). Arriving, run backwards and slowly, over the designer's time (bench 4 s). The same for him, his side and his enemies:
   - He drops on one knee, gun low, left hand flat on the ground, and keeps still. **White wells up under him**: a soft ragged patch, 0.5 m round him, no circle or ring.
   - **White then climbs him from the boots up, and its height is the time passed:** knees at a quarter, belt at half, shoulders at three quarters, helmet last. So his colour shows almost to the end, and anybody sees how long is left. It is opaque and matt, brightest at its upper edge, with a faint light on the ground within 1 m. No beam, sparkle or particles in the air.
   - **At the end** he is the solid white figure of 8 for 0.15 s, sinks straight down into the patch in 0.25 s, and the patch is gone after 0.8 s. He never turns see-through.
   - **Broken off** (a hit, a step, a shot): the white falls off him to the ground in 0.2 s and goes out, the darkest and fastest moment of it all; he is on his feet with the gun up after 0.3 s. Nothing of it stays, and the next try begins at the boots.
   - **Never the cloak:** the infiltrator gets *fainter*, all of him at once, and the floor bends; this gets *brighter*, from below, and is opaque. An infiltrator drops his cloak as he kneels.
   - **Not allowed yet:** nothing at all happens in the world. The status box says "In combat: 9 s"; while it works it says "Going up" with the seconds. Nothing over the play view.
   - **Aboard** he comes out at the two ends like the dead, but standing: the white drains from the head down in 0.35 s and he walks off. Not out of the pit, which is the way down.
   - **Sound,** a recording: the pit's deep hum, swelling a little while it lasts, heard 12 m; the soft swell of air at the end. Broken off: it stops with a dull thud, no falling tone.
10. **When you die** you see your body fall for 1.5 s before you are aboard (default; game-dev's).
11. **Sounds,** recordings: the ship, a low engine drone and now and then a creak of steel, quiet; the pit, a deep slow hum like a big transformer, only within 6 m; going and arriving, one soft low swell of air, 0.6 s, no chime, no rising tone, no zap.
12. **Limits:** its own file, 700 KB with textures, loaded behind the loading screen; 30,000 triangles, 14 draw calls; with 48 soldiers under 150 calls and 300,000 triangles. Sky and clouds one call, no second render. Pit two calls.
13. **Bug Hunt** takes the squad up from the camp in quiet times: there the same pit, 3 m across, sunk in the floor, dark and covered by steel leaves while shut. With that step, not now.

**Done means:** 1. from one still a stranger says "inside a ship, high up, and that is the way out". 2. Nobody walks toward the outside. 3. The pit has depth at both sizes and reads in grey. 4. Own and enemy paint are as clear beside the pit as in a base. 5. 48 soldiers can stand, pass and reach the pit without a jam. 6. Every soldier's gun hangs low from 8 headings, no foot slides. 7. Going in, arriving and going back up: no pop, no flash, and nobody fades; from one still of someone going up, how far he is can be told to a quarter, his side too, and nobody says "cloak". 8. It is as worn as the bases: no clean white science fiction. 9. Limits, sounds and credits as above.

## Minerals, harvesters, ammo packs and the manned gun (step 7c), brief for the artist
The owner: scarce, in a handful of places, and engineers "place a device on top of them that harvests it over time. the player can come by to pick up those resources". Numbers are the designer's; below, a full place, tray or pack is 1.

1. **The mineral:** blades of **deep green copper crystal** `#4fae7c` in a dark rock `#4d4a46`, broken faces paler, matte with one soft glint. No glow. Light contrast on earth 3.8, steel 4.2. Nobody's colour, and its sharp blades are found in grey too. Rock: our own, with the map's boulder texture. Nothing to download.
2. **A place:** a low outcrop 2.5 m across and at most 0.8 m high with **six clusters** of blades up to 0.5 m. What is left is counted in clusters; a cluster taken leaves a pale broken stump, and one grows back out of its stump over 1 s. Empty: dark rock with six stumps, still known as the same place. Dark green crumbs in the earth 3 m round say from afar "here".
3. **The harvester:** a squat steel frame on **four splayed legs** that straddles the outcrop, 1.6 m wide, 1.5 m high, so that it never hides a man above mid-thigh. In the middle a heavy chisel that lifts and falls; **on top an open tray**, 0.9 m square, because the top is what you see. Not to be taken for a turret: no barrel, a hole in the middle, wider than high.
   - **Stages** as for all built things: legs; frame; chisel; tray and team paint.
   - **Working:** a stroke every 0.9 s, the frame sinks 3 cm a beat later, a little dust at the foot, one crumb flies into the tray.
   - **Fill:** the tray in quarters: empty shows its dark floor; then a layer, half, level, **heaped over the rim**. Full: the chisel stays up and still. So a full one is known by standing still. The heap drops as somebody takes from it.
   - **For enemies the two lid leaves of the tray are drawn shut**, with their bars: they see that it works, never how much is in it (tech 12).
   - **Damage** the usual four steps; destroyed: blast, wreck 6 s, and what was in it lies there as a pile.
4. **On the ground:** loose green pieces of 0.15 m in a low heap, three sizes for your own side (1 to 3 can be counted; 4 to 9; more), at most 0.3 m high. For enemies always the middle size. A pile whose time is up crumbles into the ground in 1 s.
5. **Carried:** an open net bag at the **right** hip, below the class kit (the left is the energy core's), sticking out 0.15, 0.25 or 0.4 m, green showing through; it swings half a beat late. Heavy loads show as they already do: he bows and walks slower. Dropping: he tips the bag, pieces fall, 0.4 s.
6. **The ammo pack:** a low steel case, 0.9 x 0.6 m, 0.45 high. Built: shut case, lid up, rows in, paint. **Six magazines stand in it in two rows**, dark with pale brass tips; each one taken leaves a hole, so you count them from above. Team paint on the lid, the enemy's with bars; an enemy sees it open and can't tell the number: lid half down. Empty: the lid falls shut, and the case folds flat and sinks away. Lower than any crate and never olive, so it isn't taken for one.
7. **HUD:** the number of minerals you carry stands on the Build tile for an engineer, in the status box for others; the weight bar already tells the rest. Mineral places on the small map: a green square of 5 px, nothing else. Pictures, 192 px: `mineral`, `harvester`, `ammo-pack`.
8. **The manned gun** (owner: turrets a player controls, "basically vehicles that cannot move", with limited ammo). **An automatic turret is a small closed thing on thin legs with a roof; this is a big open one with a place for a man.**
   - **From above a horseshoe:** a curved shield in front, 1.7 m wide and 1.1 m high, open behind; in the gap a **steel seat with a worn, pale back**, empty or with a soldier in it. About 1.7 x 2.2 m, twice a gun turret's ground. No roof, no legs to be seen: it stands on a flat toothed ring, 1.3 m.
   - **Gun:** the car's, through a slot in the shield, barrel 0.9 m out in front, at chest height. Ring, seat, shield, gun and man turn **as one**, so the horseshoe's closed side always shows where it aims, in grey too.
   - **Manned:** he sits with his feet on rests and both hands on the grips; helmet, shoulders and pack show above and behind the shield from all 8 headings, also when it points south toward you. He leans into the turn, and the gun's kick goes through seat and shoulders. In and out in 0.5 s, as with the car.
   - **Empty:** the pale seat shows, and the barrel rests 15 degrees up. An automatic turret never rests like that and never stands still for long.
   - **Ammo:** an open box on the left, 0.6 m, with a brass belt running to the gun. The brass sinks in quarters and the box's dark floor appears; in the last quarter the belt's end is seen climbing. Empty: no belt, the barrel sinks 10 degrees down and stays there when he pulls the trigger. Everybody may see it: it is the enemy's moment. The gunner reads the number on his gun tile.
   - **Whose:** two plates on top of the shield, with the enemy's bars. Anybody may sit in an empty one, enemies too, so the plates turn to bare steel while it is empty, as on the car's roof.
   - **Stages:** toothed ring; seat post and seat; gun on its post; shield; belt and paint. Until the belt is in, it is plainly not ready.
   - **Damage,** the usual four steps: dents; a hole torn in one side of the shield and smoke; then a blast, and a black ring with a bent barrel for 6 s. The man falls out behind. The shield is hit with sparks and chips, from behind nothing stops a shot: that must be seen, so the back has no plate at all.
   - **Reuse:** the car's gun, kick, flash and seat pose, the turret's foot plate, damage paint and batch. New: shield, ring, seat, ammo box. Picture `manned-gun`, seen from behind and above, with the empty seat in front.
9. **Sounds,** recordings: chisel on rock, low and dull, only within 12 m; picking up, a handful of stones into a bag; spill; the pack's lid and a magazine pushed home, without a thin click. The manned gun uses the car's gun; its ring turning, a low dull grind.
10. **Limits, near / far triangles:** place 900 / 250, harvester 1,400 / 350, manned gun 1,500 / 350, pack 500 / 120, piles 120, bag 80. Five draw calls for all; harvester and pack go in the file and the batch of the built things.

**Done means:** 1. a mineral place is found at a glance at 28 px in grey, full and empty. 2. Own side reads quarters in the tray and magazines in the pack from one still; enemies can't. 3. Harvester, both automatic turrets, the manned gun (empty, manned, out of ammo), sensor, crate and pack side by side are never mixed up, built or half-built. 4. Nothing hides a soldier above mid-thigh. 5. The bag is never taken for the core or a class kit. 6. Team paint and damage steps read as on turrets. 7. Limits, sounds and credits as above.
