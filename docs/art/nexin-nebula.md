# Art style guide: Nexin Nebula

> Written 2026-12-25 (art-director), before any build step. Rules and numbers: [docs/arcade/nexin-nebula.md](../arcade/nexin-nebula.md).
> House rules: [README.md](README.md). Lines marked *default* are ours and stand until the owner says otherwise.
> Sizes are world px unless they say "on screen".

## Hard rule: no dev graphics

> Owner, 2026-12-25: **"just so you know.. dev graphics are not allowed"**

Nothing unfinished is ever shown, not in a first playable, not behind a loading delay, not "until the art is ready".
**A dev graphic is any of these:**

1. A plain shape standing for an object: a circle, triangle, box, cone, sphere or cylinder.
2. A flat-colored box or bar with no material: a ship, a panel, a button or a minimap mark.
3. A debug circle or line: blast radius, capture area, dock ring, gun range, wrap line, hit shape.
4. A model with no textures, or with the engine's default grey or white material.
5. A stock icon, emoji or text glyph standing in for a picture.
6. One ship model recolored or scaled to pass for another class.
7. A kit model used as downloaded, with its flat palette colors.
8. A missing picture, a "?" tile, or a shop placeholder glyph (`placeholder` / `artPending` in `shopLogic.ts`).

If a piece isn't finished, the feature that shows it isn't in the build. If a file fails to load, the game keeps its loading
screen; it never draws a stand-in. The checklist at the end decides pass or fail.

## The look in brief

Agreed by the owner (Q9, "Yes, that look"): realistic 3D ships and stations seen from straight above, over a deep space
background like Skimmer's. Each class has its own outline, upgrades show on the ship, each team has a color. The station loses
its arms, cracks, and changes color when captured.

- **Mood:** worn working warships, cold light, a dark violet and blue nebula far below. The ships and the station carry the
  picture; the background stays quiet.
- **Materials:** painted armor plate over bare steel. Paint is semi-matte (roughness 0.5 to 0.65), chipped to steel (0.35 to
  0.45) on edges. Soot round gun muzzles and engines. Dry: no wet shine, no mirror chrome, no plastic.
- **Light:** one cold white key light, fixed on screen at the **upper left**, plus a dim violet-blue fill and a thin cool rim at
  the lower right. It never turns with a ship, so shading shifts as a ship turns.
- **Not this:** toy-like or cartoony, black outlines, neon grids, everything glowing, clean white "app" sci-fi.
- **Space theme:** Nebula shares Skimmer's exception to the fantasy direction. Skimmer's round drones, steel platform and
  shot art aren't reused: the two games must not be mistaken for each other in a screenshot.

**Rendering (*default*, the CTO confirms):** real 3D models drawn live with three.js (already in arcade-frontend) under a
straight-down orthographic camera. Lighting is then right at every heading and upgrades are parts we attach. If that is too slow,
the fallback is the same models baked to sprites at 64 headings, with the light fixed on screen. Never a lower-detail look.

### Size on screen

The view is 800,000 px² of world. With the site header and the fixed HUD, that gives:

| Class | Collision diameter | At 1280 x 720 (0.83x) | At 1920 x 1080 (1.38x) |
|---|---|---|---|
| Scout | 30 | 25 px | 41 px |
| Interceptor | 34 | 28 px | 47 px |
| Fighter | 38 | 32 px | 52 px |
| Gunship | 46 | 38 px | 63 px |
| Missile frigate | 52 | 43 px | 72 px |
| Dreadnought | 64 | 53 px | 88 px |

**So the outline and the paint must do the work at 25 px.** Detail is for the big ships, the shop and the Menagerie.

## The six ships

**The model follows the hit circle.** The body fills about two thirds of the collision circle or more. Only thin tips (nose, prongs, fins)
may reach past it, by at most 35% of the radius. Broad corners, like the front corners of the
Missile frigate and the Dreadnought, stay within 20%. Otherwise shots appear to miss a ship they touched. No class is scaled up
to look better.

**The nose points at the mouse** (*default*): guns are fixed to the hull and shots leave the visible muzzle. Thrust comes from
nozzles on the side opposite the push, so aim, thrust and drift read as three separate things. No aim line, no aim marker.

| Class | Outline from above | Length x width | Engines at the back | Its weapon, visible on the hull |
|---|---|---|---|---|
| Scout | **dart**: slim, pointed, two small swept tail fins | 40 x 25 | 1 | two thin barrels beside the nose |
| Interceptor | **fork**: two forward prongs with a deep gap between | 45 x 33 | 2, close together | glass emitter at the root of the gap |
| Fighter | **cross**: narrow body, straight wings at mid-length | 50 x 40 | 2, at the wing roots | one long barrel along the spine |
| Gunship | **beetle**: round and wide, two big shoulders | 51 x 48 | 3 in a row | a glowing plasma chamber in each shoulder |
| Missile frigate | **ladder**: long, square-ended, open slots down the middle | 70 x 43 | 2, wide apart | two rows of three open tubes with real missiles in them |
| Dreadnought | **hammer**: broad armored head, thick neck, stepped shoulders | 86 x 60 | 4 in a block | one huge gun bore through the middle of the head |

**Telling them apart at any heading:**
- Each outline differs in two ways that survive rotation: its length-to-width ratio and where its gaps are (none, front gap, four
  corner gaps, none but round, slots inside, waist).
- Each also has its own engine count, so its exhaust reads even when the hull is dark.
- **Black shape test:** the six filled outlines at 25, 28, 32, 38, 43 and 53 px, each at 8 headings, in black on grey. All 48
  must be named correctly without color. Then repeat with all six scaled to 32 px, so size gives nothing away.
- The shapes are ours. No X-shaped wings, no saucer on a neck, no flat wedge with a bridge tower: famous ships own those.

**Construction, every class:** a beveled hull in at least three height steps, panel seams, vents, hatches, rivets, cockpit or
bridge glass, a barrel you can see into, chipped edges. At least 20 separate details on a Scout and 60 on a Dreadnought, in the
model or its normal map. Shared trim textures keep the six in one family; **each class has its own hull mesh**.

### Upgrades on the ship

Parts move between hulls, so each class has mounting points for all of them. Each step replaces the last, and each is a model.

| Part | Step 1 | Step 2 | Step 3 | When it works |
|---|---|---|---|---|
| Engine | wider nozzle rings, plume 1.3x | side intakes added, plume 1.6x | long finned nozzles, plume 2x with a brighter core | plume only while thrusting |
| Shield | one pair of rounded emitter studs | two pairs, joined by a raised rib | three pairs and a ribbed collar | a patch of skin-tight shimmer where a shot lands, 0.25 s |
| Repair bot | a small crab-like bot clamped to the hull | a bigger bot with two tool arms | bot, cradle and four tool arms | it crawls to a damaged spot and welds, with warm sparks |

| Weapon | Base look | Upgraded look (the whole gun changes) |
|---|---|---|
| Scout | two thin barrels | four long needle barrels, longer nose |
| Interceptor | small lens | large faceted lens, a cooling fin on each prong |
| Fighter | one round barrel | two long square rails with an open slot |
| Gunship | two chambers | chambers 1.4x as wide, joined to one big front nozzle |
| Missile frigate | plain missiles, closed tube rims | fatter missiles with a banded warhead, antenna mast |
| Dreadnought | round bore | wider bore with a heavy ring and three recoil braces |

- A fully upgraded ship must look plainly stronger beside a bare one of the same class, also at 1280 x 720.
- On a 25 px Scout a single step can't be read alone. There, engine shows by plume length and weapon by its shots; the shop
  picture shows the part itself.
- No level numbers, stars, bars, names or rings on or round ships.

### Ship states

| State | Look |
|---|---|
| Thrust | short straight ice-white exhaust `#dff1ff`; off when the key is released. **No ring-shaped or lingering trails** |
| Hull below 66% / 33% | scorched plates and a dark seam / missing plate, exposed ribs, small fire, thin soot |
| Hit | sparks at the hit point and a one-frame light flash. No screen shake |
| Launch protection (2 s) | the same skin-tight shimmer over the whole hull; gone the moment you shoot |
| Destroyed | white flash, then the hull breaks into its own 4 to 7 pieces, which keep its momentum, burn and are gone in 1.2 s |

A ship's health reads from its hull, never from a bar over it.

## Team colors

| Team | Paint | Emblem (HUD, dock, minimap) | Lightness (L*) | Contrast on space |
|---|---|---|---|---|
| 1 Blue | `#3d86ff` | disc | 57 | 5.9 |
| 2 Orange | `#ff7a1a` | triangle | 66 | 7.8 |
| 3 Yellow | `#fff39a` | square | 95 | 18.0 |
| 4 Green | `#2fbf71` | diamond | 69 | 8.6 |

- **Why not Skimmer's red, green, blue, yellow?** Its closest color-blind pairs are 22 (red and green) and 23 (green and
  yellow) apart. Here the default two teams are at least 102 apart in every type of color blindness.
- With 3 teams the closest pair is orange and yellow, 37 apart; with 4 it is 24 (blue and green for tritan, yellow and green for
  protan). Shape carries the rest. Measured as CIE76 distance on the Machado 2009 simulation, full severity, on flat color. Check
  again on real renders.
- **Paint area:** 35 to 45% of the hull seen from above, in one or two large connected patches, never thin stripes. The rest is
  steel `#6d747d` to `#959ca5`. Paint is semi-matte and doesn't glow.
- **Second cue on the hull:** Blue is painted on the front half, Orange on the wings and sides, Yellow on the whole center, Green on
  the back half. This works in greyscale, and at 25 px where an emblem would not.
- **Your own ship** needs no marker: it is always in the middle of the view.
- Team names always stand next to team colors in the HUD. Paint, lamps, shots and minimap all use one set of values.
- No fifth meaning for these colors: neutral is dim steel-white `#8f979c`; fire is deep red-orange and only appears with smoke.

## The station

One landmark, and the best-looking thing in the game. **Its own design:** a broad, dark, round armored deck with a sunken orb and
four heavy gun arms. Not a sphere with docking arms, which is what the old game had.

- **Deck:** radius 160, exactly the shelter and capture area, so its edge *is* the boundary and nothing needs drawing. Layered dark
  plates, trenches, pipes, hatches, small lit windows.
- **Deck is dark, so ships stand out.** Brightest allowed, measured on the game view as an average over each part: deck plates
  L* 28, the collar round the orb and the petals L* 34, the inner lamp ring L* 38 and at most 40% as wide as at the
  first gate (about 3 px, was 8). The strong team color belongs on the rim and the arms. A ship's steel is L* 52 or more.
- Each ship over the deck has a soft dark shadow all round it, and drops a longer one down and to the right. Every team's Scout
  must read over ring, collar and plate on its own deck, in color and in greyscale, at 1280 x 720.
- **Orb:** radius 44, in a well at the center, under four armor petals. A slow, deep glow in the holder's color, never above 60%
  brightness, so a ship over it still reads.
- **Arms:** four, on the diagonals, 46 wide, from the deck edge to a rounded tip 240 from the center. The twin-gun pod sits in the
  tip, at 217, and turns toward its target. The model fills this hit shape and doesn't reach past it; so does the orb.
- **Holder's color:** broad lamp bands round the deck, stripes on the arms, and the orb. About 15% of the surface.
- The station doesn't rotate. Life comes from the orb's inner ring, turning guns and window lights.

| State | What you see |
|---|---|
| Match start: neutral | clean, unpowered: no arms, folded arm sockets, empty orb well, lamps dim steel-white |
| Held, whole | four arms, petals closed, everything lit in the team's color |
| Arm below 66% / 33% | scorched plates, one lamp dead / bent, ribs showing, fire, gun slow to turn |
| Arm destroyed | it breaks off at the root, tumbles away burning and is gone in 2 s. A torn, smoking stump stays |
| Last arm destroyed | **the petals open and bare the orb**: this shows it can now be hurt. Before that, shots spark off the petals |
| Orb below 66% / 33% | a few bright cracks / a web of cracks, flickering light, cracks running out into the deck |
| Orb destroyed | one big flash, shards, then a black hollow with embers. **Every team light goes out** |
| Being captured | the dead station, unlamped. Progress and "contested" show in the HUD only |
| Captured | team light spreads from the well to the deck's edge in 0.8 s, a new cracked orb lights, one arm unfolds; another every 5 s |
| Regenerating | cracks close and scorch fades slowly; a returning arm unfolds from its socket at half health, still scarred |

- The orb's blast looks big but hurts nobody, so it stays inside the deck and has no shock ring (rings mean damage).
- Damage steps have pieces that change shape, not only a darker texture, so they read in greyscale.
- Out of sight, the station shows as you last saw it, on the minimap and in the HUD.

## Home docks

- A **C-shaped repair cradle**, open on the side facing the station, radius 90: gantries, clamps, floodlights, a fuel tank,
  crates and one big painted deck plate with the team's emblem. Clearly smaller and lighter than the station, never damaged.
- **The protected ring (radius 250)** shows as eight shield pylons standing on it: small steel towers with a team lamp. A shot
  reaching the ring stops in a spark and a short local ripple, about 40 wide. **No drawn circle, no dome.**
- Docking: your ship settles into the cradle and clamps close; the station has clamps in its deck for the same. Launch: clamps
  open and the engine flares.
- One dock model for all teams, with paint, lamps and emblem swapped. This is allowed: it is one kind of object, unlike six classes.

## Weapons

**Shape and motion tell you the weapon; color tells you the team.** Every shot has a near-white core and a body in the team's
color. Smoke and fire keep natural colors. The visible core is as wide as the shot's hit circle
(shot radius in the balance data); only needles look finer than theirs.

| Weapon | In flight | Hit |
|---|---|---|
| Light projectiles | a slim slug, 10 long, with a hot head and a thin fading tail, alternating from the two barrels | team-colored sparks and a brief glow |
| Needle gun | hair-thin needles, 22 long, four in quick turn | needle sticks, glows, fades in 0.4 s; more stuck needles as the streak grows |
| Laser beam | one steady beam, 8 wide with a 3 wide hot core, from the lens to what it touches; stops dead at 260 | glowing spot, metal sparks |
| Focusing beam | a twisted double beam, 8 wide, its hot core growing from 3 to 7 and whitening as it heats; stops at 300 | the spot turns molten, plates drip |
| Cannon | one heavy dark shell with a glowing tail, 14 long | hard flash, plate chips |
| Railgun | rails glow through the 1 s charge, then a dead-straight streak with a fading line of ionized gas, 0.25 s | a clean hole on both sides; the streak visibly goes on through each ship |
| Plasma cannon | a slow churning blob, 16 across, with small arcs crawling over it | splash, blast 50 |
| Charged plasma | grows at the nozzle while held, 16 to 32 across; heavy, wobbling, dragging arcs | big splash, blast 95 |
| Ballistic missiles | a steel missile, 20 long, team band, fire and a thin straight smoke line that lengthens as it speeds up | fireball, blast 75 |
| Remote warhead | a fatter missile, 26 long, banded nose with a steady lamp | round, even air burst, blast 115 |
| Siege gun | a huge dark shell, 24 across, slowly rolling, glowing base | heavy fireball and thrown debris, blast 110 |
| Shockwave shell | the same size with a bright ring round its waist | fireball, then a hard double pressure ring, blast 125; shoved ships' exhaust and debris stream outward |

- **The station's arm guns** fire a heavier shell: dark body, glowing base in the team's color, short tail.
- **No shot is a plain egg or petal**, and none has an even colored rim. Hits on the station show team-colored sparks and a glow that
  read at 1280 x 720.
- **No homing look:** nothing curves, wobbles off its line, swivels its nose or locks on. Missile smoke is dead straight.
- **No mines:** nothing sits still and waits, and nothing blinks like a bomb.
- Shots stop exactly where the server says: beams never draw past their range, and railgun streaks end at the station.
- A friendly shot crosses your own station above the deck, with its shadow, and leaves no spark on it.

**Blast size equals the real radius:**
- The bright leading edge reaches the blast radius in 0.12 s and **stops there**. Tolerance: 3%, at both screen sizes.
- The fill fades from the center outward and is at most 35% opaque after 0.1 s, all gone in 0.45 s. Smoke stays within the
  inner 60%. No light, smoke or debris crosses the edge brightly enough to look like damage.
- A blast is the biggest thing on screen: the Shockwave's is 250 across, 48% of the view's height at 1280 x 720. That is why it
  must be brief and thin. Ships are drawn above the fill, so you can always see who is in it.

## The wrapping background

A quiet purple and blue nebula with stars, in Skimmer's family but darker. Built from the repo's generator
(`arcade-frontend/src/games/skimmerArt/galaxy.ts`), which already makes tiles that join without a seam, with new seeds and colors.

**Why it never jumps:** when a ship crosses the wrap line the camera moves 6,000 px. A layer moving at factor `f` with tile size
`T` lines up again only if `6,000 x f` is a whole number of tiles.

| Layer | Factor f | Tile T | 6,000 x f / T | Content |
|---|---|---|---|---|
| Far stars | 0.25 | 1,500 | 1 | dense tiny stars, no standout ones |
| Nebula | 1/3 | 2,000 | 1 | soft clouds and dust lanes |
| Near stars | 0.5 | 3,000 | 1 | about 200 sparse stars, a few with a small flare |

- The widest view is 1,550 px, so nebula and near stars never show the same patch twice on one screen. Far stars repeat only over
  the outer 50 px, and have nothing recognizable in them.
- Stars are drawn as points, crisp at any screen size. The nebula is one 1024² texture.
- Brightness: nebula at most 22% anywhere (Skimmer allows 35%, but these ships are smaller), average under 8%. No reds or
  oranges, and no bright blue patch that could hide a team.
- World objects (ships, shots, blasts, wrecks, station, docks) are drawn at their shortest way round, so one half across the line
  looks whole.
- **Nothing marks the wrap line:** no line, fog, dimming, warning or change in star density.
- No planets, asteroids or wrecks in the first version: a player would expect to hit them or hide behind them.

## HUD, minimap and shop

The shared arcade HUD: dark stone in an iron frame ([arcade-hud.md](arcade-hud.md)). Fixed size: top bar 40 px, bottom panel
194 px. The play view fills everything between. **Nothing is drawn over the play view**: no text, arrows, bars, rings, names, damage
numbers or station pointer. The only exceptions are the shop while docked and the final results.

**Top bar:** gold, one score plate per team (emblem, name, kills; the kill limit once), the clock, the message line.

**Bottom panel**, Skimmer's three-column grid (`1fr | 264 px | 1fr`):

| Place | Contents |
|---|---|
| Left: log, 6 rows, newest on top | `Killer → Victim (weapon)`. Yours in brass, your deaths in rust, the rest bone. Station events use the same rows: "Orange broke the orb", "Blue took the station" |
| Left, line under the log | respawn countdown and who killed you |
| Center, top (two bars, 264 x 16) | hull, then shield, with numbers. With no shield bought, the second track is empty steel |
| Center, bottom left (84 x 84) | your weapon's picture. Reload or charge fills its iron rim; with a Remote warhead in flight the picture is the burst |
| Center, bottom right (174 x 84) | **station plaque** |
| Right | minimap, then scoreboard |

- **Station plaque:** a small rendered picture of the station with four arms and the orb, each shown whole, damaged or gone, lit
  in the holder's color. Under it one line and one bar: "Blue holds it", "Open", "Orange capturing 9 / 15 s", "Contested 9 / 15 s"
  (bar stops, hatched). Same size in every state. When you can't see the station it goes dim and shows the last state you saw.
- "Press B to shop" (*default* key, not on WASD) goes in the message box beside the parts when docked.
- **Cursor:** the same kind of crosshair as Skimmer, which the owner asked for there: it changes color over an enemy. It
  carries nothing else.
- Hull and shield fills are enamel in a recessed track, not flat rectangles. Hull `#d8282a`, shield ice `#a9dcf5`; no team colors.

**Minimap** (square, the row's full height, your ship always in the center):
- Background: a dark engraved plate with a faint print of the real nebula. No hex grid, no radar sweep, no wrap line.
- Ships: team color **and** team emblem shape, 7 px, 1 px dark rim. You: a larger bone arrowhead showing your nose.
- Station: a 16 px drawing of the deck with four arm ticks and the orb, in the holder's color, always present as last seen.
- Docks: a 12 px "C" cradle in the team's color, opening toward the station.
- Only what you may know is shown: enemies out of sight are absent.
- Each symbol is a small beveled enamel picture from one sheet, drawn for its real pixel size. Not canvas circles.

**Shop popover** ([arcade-shop.md](arcade-shop.md)), opened when docked, placed in the middle and as small as its content:
- Three rows: **Hulls** (6), **Weapon** (the upgrade for the hull you fly), **Parts** (engine, shield, repair bot at your next step).
- Pictures are renders of the real models with your team's paint, one light set, transparent, 160 px each:
  6 hulls + 6 upgraded guns + 9 part steps = 21. One sheet of 960 x 640, at most 400 KB. The 6 base guns, for the HUD tile, and the
  burst picture sit in a second sheet with the plaque and symbols, 1024² at most.
- One render set per team color, or one with a paint mask; load only your own.
- Hull pictures share one scale, so a Dreadnought looks about twice the size of a Scout.
- The tooltip compares what you have with what you'd get: health, speed, damage, and price of a full build. Not enough gold, owned
  and top step look like the house shop.
- It closes when you undock, or when the station you're docked on gets hit.
- **Built (step 8):** one sheet a team, `public/sprites/nexin-nebula-<team>/shop.json`, frames `needle`, `engine1` to `engine3`, `shield1` to
  `shield3`, `repair1` to `repair3`. Until your team's sheet is loaded the shop stays shut and its hint hidden; nothing stands in for it.
- **Message box** beside the parts: "Press B to shop" (a click does the same) while you may shop; in flight what your gold is for next.

## Sounds

House rule: real recordings only, low and full. Nothing synthesized, high-pitched, tick-like or tonal. **Banned:** gong, gasp, `zap1`, and
`zap2` used as a zap. No bells, chimes or alarms. Every new file gets a CREDITS line and an entry with a `review:` flag on /sounds.
Sounds fade with distance and play only for things on screen; your own always play in full.

Epidemic files below were found by title in its catalog, **not listened to and not checked for how they were made**. The artist does
that first. Anything titled "Design" or "Designed" is out. Existing files marked (u) come from a pack whose page we couldn't read.

| Moment | Use |
|---|---|
| Light projectiles, needle gun | new: Epidemic "Guns, Automatic, Gunshots, Machine Gun, Burst 02/03", single shots cut out, lowered; needle lighter with a metal tail |
| Laser, focusing beam (loop) | new: "G32-12-Arc Welding" by craigsmith, Freesound, **CC0 verified**, low-passed over a transformer hum (BigSoundBank); thicker as it heats |
| Cannon | existing `turret` (owner liked it), lowered |
| Railgun | new: transformer hum swelling for 1 s, then Epidemic "Guns, Artillery, Cannon, Fire, Close" cut short, plus a steel hit |
| Plasma, charged plasma | existing Tower Defense `whoomp` and `roar` (recorded fire), slowed; charge = the fire swelling |
| Missiles, warhead launch | existing Tower Defense `torch` ("Swooshes, Whoosh, Rocket, Launch"), lowered |
| Siege, shockwave | new: Epidemic "Guns, Artillery, Cannon, Fire, Low 01 to 04"; shockwave adds a deep air push |
| Blasts | existing `boom3` (recorded), `lowboom1/2` (u), `sk2_seeker_hit`; bigger blast = lower and longer |
| Hits on hull / station | new: short dull steel hits, cut from Epidemic "Destruction, Crash & Debris, Trash, Metal, Impact 03" |
| Ship destroyed | `boom3` with Epidemic "Destruction, Crash & Debris, Junkyard, Heavy Junk, Wreckage, Crush" |
| Arm breaks off | new: Epidemic "Metal, Movement, Shipping Container, Drag, Creak, Squeak, Heavy, Deep, Big Reverb 02", low part only, then a crash |
| Orb destroyed | the biggest one: `lowboom2` (u), a metal groan, falling scrap |
| Station captured | new: Epidemic "Machines, Fan, Large, Industrial, Farm, Power Up ..." winding up with heavy clamps |
| Engine | a very quiet low rumble from existing `roar`, lower for heavy hulls |
| Dock, launch, buy | new: heavy clamp and latch; launch adds `torch`; buy = the heavy clamp and latch, not `chips1` (the owner rejected a sound cut from the same recordings) |
| Repair | quiet welding from the arc recording |
| Own hull below 25% | existing `skimmer_armor_critical` (owner's own voice recording), if the words fit; otherwise nothing |
| Match start | the launch sound, existing `torch`, lowered: every ship launches at that moment. Not `start_drum` (the owner rejected it) |

One moment, one mixed file: a kill never stacks separate clips. The Scout's 8 shots a second must sound like a weapon, not ticking.

## Sources

No model or texture was downloaded for this guide.

| Source | For | License | Checked |
|---|---|---|---|
| Skimmer's `galaxy.ts` (repo) | background | ours | yes, in the repo |
| `arcade-frontend/src/td/render/particles.ts`, `flame.ts` (repo) | base for fire, smoke, sparks | ours | exist; fit not tested |
| Shared HUD, `shop.ts`, Rock035 stone (repo) | HUD, shop | ours; CC0 | yes |
| [Metal Plates 006](https://ambientcg.com/view?id=MetalPlates006), [013](https://ambientcg.com/view?id=MetalPlates013) (rusted) | deck and hull plates | CC0 | page and license read; look not seen |
| [Painted Metal 006](https://ambientcg.com/view?id=PaintedMetal006) | chipped paint | CC0 | same |
| [Metal 032](https://ambientcg.com/view?id=Metal032) | bare steel | CC0 | same |
| [Metal Plate](https://polyhaven.com/a/metal_plate), Poly Haven | dock floors, worn walkways | CC0 | page read |
| [Quaternius Ultimate Spaceships](https://quaternius.com/packs/ultimatespaceships.html), 10 ships | small parts only | CC0 | page read; look not seen |
| [Quaternius Modular Sci-Fi MegaKit](https://quaternius.com/packs/modularscifimegakit.html), 270+ models | station and dock parts | CC0 | same |
| [Kenney Space Kit](https://kenney-assets.itch.io/space-kit), [Space Station Kit](https://kenney-assets.itch.io/space-station-kit) | small parts, trusses, pipes | CC0 | author's itch.io pages read; kenney.nl refused the request |
| [Arc welding](https://freesound.org/people/craigsmith/sounds/438496/), Freesound | beams, repair | CC0 | page read |
| [BigSoundBank, electricity](https://bigsoundbank.com/search?CatID=ELEC) | transformer hum | CC0 per the site | choose a file, then check its own page |
| Epidemic Sound titles above | guns, metal, machines | owner's subscription | titles only; never in git |

**License basis:** [ambientCG](https://docs.ambientcg.com/license/) and [Poly Haven](https://polyhaven.com/license) state CC0 for all assets.

**Not to be used:** "Shipyard v0.4" on OpenGameArt (search results say CC0 spaceship parts, but its page refused the request) until
someone reads its license; the "Civilian spaceship" there (CC BY-SA); anything on Sketchfab with a NoAI notice; NASA images (not
CC0, and they carry conditions); game rips; anything from Silent Death Online.

### No good CC0 source, and the finished way to make each

We found no realistic CC0 ship set. The kits are low-poly and stylized. As with the castles (Kenney shapes, our stone), **a kit gives
parts, never the look.**

| Gap | How it is made, finished |
|---|---|
| Six ship hulls | our own hull meshes from a Blender or three.js script: beveled, stepped plates, baked shading in the seams. Kit parts, re-beveled, for vents, nozzles, pipes and hatches. ambientCG steel and paint, our own wear and decal sheet |
| Upgrade parts, 12 guns, repair bot | built the same way from the same parts and textures, on named mounting points |
| Station, its damage and broken pieces | our own deck, petals and arms, with MegaKit and Space Station Kit trusses, pipes and panels, all re-textured. Damage pieces cut from the same models |
| Docks and pylons | kit trusses and gantries, re-textured, with the hull decal sheet |
| Plasma, arcs, beams, shock rings | layered animated textures made by script, as Skimmer's effects are, with noise, core and edge detail |
| Fire and smoke | the repo's particles with rendered smoke sheets made by script |
| Shop pictures, weapon and plaque pictures | offline renders of our finished models |
| Emblems, minimap symbols, crosshair | beveled enamel drawn as vectors by us and rendered at exact pixel sizes |

## Originality

Nothing is copied from Silent Death Online: not the name, ships, station, interface, trails, sounds or trailer pictures, and none of them
is used as a reference image. Specifically avoided: ring-shaped trails, a hex-grid minimap, a tabbed "Ship Info" screen, a sphere
station with docking arms, kill messages across the top of the view, "credits" as the money's name. The artist lists the source of every
part in CREDITS.txt and on /credits. "Silent Death" never appears in the game or its listing.

## Must have, by release

Everything listed for a release is finished and reviewed before anyone, the owner included, sees that build. A feature whose
art isn't ready is left out, not stubbed. If one piece of release 1 is missing, release 1 waits.

### Release 1: Scouts and the station

1. **Scout** in 4 team paints, base gun visible: exhaust, one damaged look, hit, launch shimmer, break-up. Mounting points for
   engine, shield, repair bot and needle gun are already on the model.
2. **Shots:** light projectiles and arm-gun shots, each with muzzle flash and impact.
3. **Station:** clean and unpowered (match start); held in 4 colors with turning guns; each arm whole, damaged or gone, with the
   piece that breaks off and the stump; petals closed and open; orb whole, cracked, exploding and burnt out; an arm unfolding;
   ship shadows on the deck.
4. **Home dock** in 4 colors with its emblem plate, 8 pylons, and the ripple where shots stop.
5. **The three-layer wrapping background.**
6. **HUD:** score plates with 4 emblems, clock, log, respawn line, hull bar, Scout gun picture, station plaque in every state,
   crosshair. Minimap plate and all its symbols.
7. **Screens:** loading, results, and the launcher picture (256 x 256) from renders of our own models. The listing text promises
   only what is in this release.
8. **Sounds:** shot, hit, ship destroyed, arm breaks, orb destroyed, capture, launch, match start.
9. **Credits** for every file.

**Not shown at all in release 1:** gold, shield bar, "+gold", the shop and its hint, other hulls and guns. Nothing can be bought yet.

**Simply absent until release 2:** the second damage step on ship, arms and orb; the capture light sweeping outward (the lamps
switch on together); slowly fading scars; docking clamps; the orb's turning inner ring; flickering windows; Menagerie entries;
engine, repair and low-hull sounds.

### Release 2: the Scout garage

1. Everything marked absent above, except the low-hull voice, which stays optional.
2. **On the Scout:** engine, shield and repair bot at all 3 steps, the shield shimmer, the bot crawling and welding.
3. **Needle gun:** on the hull, muzzle flash, needles in flight, hit and stuck needles.
4. **HUD:** gold, shield bar, needle gun picture, the shop hint while docked.
5. **Shop popover** with 10 pictures: the needle gun and 9 part steps. No hull row and no locked or "coming soon" tiles.
6. Gold, buying, docking and repair sounds, the needle gun's sound, and credits.
7. Menagerie entries (Vehicles for the Scout, buildings for station and dock) with a button per state.

### Release 3: the other five hulls (the full game)

1. Interceptor, Fighter, Gunship, Missile frigate and Dreadnought in 4 team paints, with exhaust, both damage steps, hit, launch
   shimmer and break-up. Engine, shield and repair bot at all 3 steps on each.
2. Their 10 guns, base and upgraded, on the hulls: muzzle flash, shot or beam, charge, hit. All 6 blasts at their true radius.
3. HUD: the other 10 gun pictures and the remote warhead's burst picture.
4. Shop: the hull row (6 pictures, the Scout included) and 5 more gun pictures, 21 in all.
5. Their sounds, credits and Menagerie entries.

**Can follow later:** idle life on the docks (small service craft), extra break-up variants, the low-hull voice, distant planets,
paint choices, art for new objectives.

### Order of work

1. **First gate:** one real game view with the Scout, the held station and the finished background, reviewed before the rest is
   made. It proves scale, color and readability. With it, all six outlines on one internal sheet, so the Scout fits the family.
2. The station is built with its sizes as parameters. Final sizes from the balance data go in before it is reviewed as finished.
3. The checklist below applies to each release for what that release contains.

## Performance limits

*Default* targets for the worst scene: 12 fully upgraded Dreadnoughts over the station, all firing. The CTO sets the final numbers.

| | Limit |
|---|---|
| Frame rate | 60 fps on a normal laptop; at 4x CPU slowdown at least 30 fps median |
| Draw calls / triangles in view | 150 / 250,000 |
| One ship with all parts | Scout 4,000 triangles to Dreadnought 10,000; at most 3 draw calls |
| Station / dock | 30,000 / 10,000 triangles |
| Textures | ships share one 2048² set; station and docks share one 2048² set; compressed, 96 MB of GPU memory in all |
| Shots / particles alive | 80 / 600, in instanced batches; no memory allocated per frame |
| Lights | one directional light and one small environment map. No light per shot, no live shadow maps: shadows are soft sprites |
| Glow | in the textures. No full-screen bloom |
| Pixel density | capped at 2 |
| First download | 8 MB of art, 1.5 MB of sound |

If it's too slow, cut particles, then smoke, then distant part detail. Never outlines, team paint, true blast size or station states.

## Notes for the planner

1. **Sizes are settled** in Balance v1: ships, shots, blasts, arms and orb. The models follow that data; if it changes, they change.
2. **Aim is visible to others.** In Skimmer the owner wanted no aim cues on ships. Here six directional hulls need a front, and shots
   must leave a gun, so the nose follows the mouse (*default*). The other choice, noses that follow flight, makes shots leave sideways.
3. **The station fits the view:** the deck is 61% of its height at 1280 x 720. The arms are on the diagonals, so they reach only 176 up
   and down, which leaves about 85 spare above and below when you're at the center.
4. **Stacked ships:** six ships can shelter in 160 px. Draw order must be stable (big below, small above, your own on top).
5. **Station news you couldn't see:** "as you last saw it" also covers the log and plaque. *Default:* station lines appear only if
   you saw the event, or if your team held the station.

## Review images the artist provides

Real game, game camera, at 1280 x 720 and 1920 x 1080, no zoom unless stated. Anything that moves is also filmed.

1. The black shape test, and a sheet of the six hulls in four paints at 8 headings, at game size and 4x.
2. Each class bare and fully upgraded, side by side, at game size.
3. A 12-ship fight over the held station; the same in greyscale and in protan, deutan and tritan simulation.
4. The station in every state, and a film from first hit to capture and rebuilt.
5. Each weapon: muzzle, flight, hit; each blast with its true radius overlaid **in the review image only**.
6. A film crossing the wrap line both ways and at a corner, mid-fight.
7. A dock with a shot stopping at the ring. Full screens of the HUD in each plaque state, the minimap at 2x, the shop open.

## Pass/fail checklist for screenshots

Any single FAIL fails the build.

**No dev graphics**
- [ ] No plain shape, flat-colored box, debug circle or line anywhere, minimap included.
- [ ] No untextured or default-material surface, and no kit model with its original flat colors.
- [ ] No stock icon, emoji, "?" tile, empty picture or placeholder glyph.
- [ ] Six different hull meshes: none is another one recolored or scaled.
- [ ] Nothing pops in as a stand-in while loading.

**Ships**
- [ ] All six are named correctly by outline alone, at 8 headings, at 1280 x 720.
- [ ] Every ship's team is clear at a glance over space, over the deck and inside a blast, also in the three color-blind views.
- [ ] A full build looks plainly stronger than a bare hull; engine, shield, bot and upgraded gun can each be pointed at in the 4x view.
- [ ] The hull matches its hit circle: thin tips at most 35% beyond it.
- [ ] Shots leave the visible muzzle. Light stays upper left at every heading.

**Station and docks**
- [ ] Arms left, orb closed, open, cracked or dead, and the holder can all be read from one still.
- [ ] Unpowered, dead and captured can't be confused, also in greyscale.
- [ ] Capture progress shows only in the HUD. The dock's ring shows only as pylons and local ripples.

**Weapons**
- [ ] All 12 are recognizable from one still of the shot in flight.
- [ ] Every blast's edge is within 3% of its real radius and stops there.
- [ ] Nothing looks like it homes, locks on or lies in wait.

**Background**
- [ ] No seam, jump, repeat or edge mark when crossing the wrap line. Ships and shots always stand out from it.

**HUD, minimap, shop**
- [ ] Nothing over the play view except the docked shop and final results.
- [ ] The view fills the screen, and the HUD is the same size in every state.
- [ ] No indicator the owner didn't ask for: no bars, names, arrows, rings or numbers in the world.
- [ ] Capture progress, station state, kills and respawn are each in their named slot and readable at 1280 x 720.
- [ ] Shop pictures are renders of the models in the game.

**Quality**
- [ ] Realistic worn metal, not toy, plastic or neon. It can't be mistaken for Skimmer Skirmish or Silent Death Online.
- [ ] Every asset has a credit line and an allowed license.

Motion (exhaust, turning, breaking arms, unfolding, bot, shots, blasts) is judged from film, never stills. The verdict is at best
`RESULT: PASS (pending owner motion check)`. The owner looks on the live site; the build doesn't wait for him.
