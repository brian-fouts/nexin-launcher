# Look guide: Nexin Tanks

> Written 2026-12-31 (art-director). Rules: [docs/arcade/nexin-tanks.md](../arcade/nexin-tanks.md). Page and limits:
> [docs/tech/nexin-tanks.md](../tech/nexin-tanks.md). House rules: [README.md](README.md). **Build 1 is complete here: start with it.**

## Fixed by the owner

- Tanks and small industrial cities, **realistic and matte, seen from above**. Not fantasy, not space. An exception to the house
  style, as Skimmer is.
- **No placeholder graphics, ever.** The first drivable tank has its final look.
- Eight team colours: red, blue, green, yellow, purple, cyan, pink, white. No orange or brown for teams. The colour covers most of a
  tank from above and a clear part of every building, turret and wall. Each team also has an emblem.
- Tanks have a **separate turret on top**, so another player could aim it one day. For now it is locked forward and the whole tank
  shoots straight ahead.
- No effect or indicator that wasn't asked for: no rings, dust trails, track marks, health bars, "you" markers or range circles.
  Nothing over the play view except the city pointers.
- Original art. Don't open or copy the old game, its remakes, or the owner's layout screenshots as art.

## Camera, light, scale

| | |
|---|---|
| Camera | orthographic, **straight down** (90 degrees). No tilt: a tilted tank can't turn freely, and walls would hide things |
| Master scale | **64 px per tile.** 1 tile is about 2.5 m |
| On screen | about 24 px per tile at 1280 x 720, 39 to 46 at 1920 x 1080, 54 to 61 at 2560 x 1440 |
| Sharp screens | the page renders at `min(devicePixelRatio x zoom, 64)` px per tile and lets the browser enlarge beyond that. Sprites themselves are never drawn above 64 |
| Sun | from the **upper left** of the screen, 55 degrees high, slightly warm `#fff1de`; sky fill `#aebccb` at about 35%. Late, dry, overcast-bright day. No night |
| Shadows | fall **down-right**: 0.5 x the object's height on each axis. `#14110f` at 45%, edge about 3 px soft. Same for everything |
| Render | Blender 5 in the background, Cycles, view transform **Standard** (never Filmic or AgX: they shift team colours), transparent film, 2x supersampled, then reduced to 64 px per tile |
| Angles | as in the code: heading 0 = facing **right**, increasing **clockwise** on screen. Frame `i` of `n` = `i x 360/n` |

Everything is dry and matte: roughness 0.7 to 0.95, bare worn steel no shinier than 0.5. No gloss, no black outlines, no glow except
lava, fire and the orb. Depth comes from shading in seams, worn edges and the one sun. Buildings are read by their roofs.

| Thing | Size in tiles | Master px |
|---|---|---|
| Tank hull | 2.0 long x 1.6 wide, deck 0.45 high | 128 x 102 |
| Turret head | about 1.05 x 0.95, roof 0.75 high | 67 x 61 |
| Gun | ends 1.30 ahead of the tank's middle (the shot appears at 1.5) | see build 1 |
| Driver on foot | shoulders 0.6 wide (code radius 0.35). About 2.5x life size, so he reads as a person | 38 |
| Building | 6 x 6, bay = the bottom 2 rows, 1.5 to 2.5 high | 384 x 384 |
| Wall piece | 2 x 2 block (owner 2026-12-31: as big as a tank), 0.6 high | 128 x 128 |
| Placed turret (build 2) | 2 x 2, proposed: the design doc gives no size | 128 x 128 |

## Palette

**World.** The ground is dark on purpose, so all eight teams stand out and lava reads as light.

| Thing | Hex |
|---|---|
| Ground: mean / light patches / dark patches | `#433f3a` / `#524e47` / `#322f2b`. Dry ash and packed dirt, almost no colour (saturation 0.15 at most) |
| Rock: top / mean / shaded side | `#99958c` / `#7d7a73` / `#4a4742`. Cool grey, clearly lighter than ground |
| Lava: crust / melt / hottest cracks | `#1d1614` / `#e2571a` / `#ffb03a`. **65 to 75% of a pool is dark crust** |
| Lava shore | burnt lip `#241c19`, glow on the ground `#6b3420`, no wider than 0.4 tile |
| Bare steel / tracks / rubber | `#6d6f70` / `#2b2a29` / `#1f1e1d` |
| Concrete / dark roofing / tarmac bay | `#85827b` / `#3a3b3c` / `#2c2c2d` |

**Teams.** The hex is what flat paint facing up looks like in the finished picture.

| Team | Hex | L* | Contrast on ground | Emblem | Emblem ink |
|---|---|---|---|---|---|
| red | `#cc2b30` | 45 | 2.0 | solid diamond | bone |
| blue | `#2560dc` | 44 | 1.9 | thick ring | bone |
| green | `#72b84c` | 68 | 4.3 | three-lobed leaf | dark |
| yellow | `#f0de2c` | 87 | 7.6 | lightning bolt | dark |
| purple | `#b07ae2` | 60 | 3.3 | hourglass | dark |
| cyan | `#46d8e4` | 80 | 6.1 | solid square | dark |
| pink | `#f28fb4` | 71 | 4.7 | two bars | dark |
| white | `#eceeea` | 94 | 8.9 | five-pointed star | dark |

Ink: bone `#ece6d6`, dark `#17181a`. No arrow or triangle emblems: they would look like a heading.

**What was checked** (calculated from the hex values, CIEDE2000, with Machado's simulation of full colour blindness; not yet on renders):

| Vision | Closest teams | Closest team to the ground's mean |
|---|---|---|
| Normal | purple and pink, 21 | all well over 25 |
| Red-blind | blue and purple, 11 | red, 15 |
| Green-blind | pink and white, 14 | over 18 |
| Blue-blind | green and cyan, 15 | over 17 |

- Above 10 is a clear difference side by side, but not from memory. **So the emblem is required, not decoration.**
- Red and blue are dark: contrast is about 2 on ground and drops to 1.5 on the lightest patches. Keep ground lighter than
  `#524e47` to small stones, and give the tank its light worn edges (below).
- For colour-blind players, yellow and green come close to the hottest lava (5 to 6). Tanks never stand on lava, but buildings and shots
  come near it: hence mostly dark crust, a dark burnt lip, and a dark edge on every shot.

## How team colour works

**One grey render, one paint layer, coloured once in the browser.** Not eight renders.

1. The bake writes two pictures per sheet with identical frames: `<name>.webp` (everything, paint shown as bare grey primer) and
   `<name>-paint.webp` (only the painted surfaces, as if painted white; alpha = where there is paint).
2. In the bake, scale the paint layer so a flat face looking up is **exactly white (255)**. Sun-facing slopes clip there, others go darker.
3. When a team is first seen, the page makes its sheet: draw the paint layer, `multiply` with the team hex, restore the alpha with
   `destination-in`, draw the result over the base. After that it is a normal sprite. No tinting during play.
4. Chips, dirt, oil and grilles are holes in the paint's alpha. They never cover more than 12% of the painted area.
5. Emblems are separate flat sprites in their ink colour, drawn turned with the part they sit on.

**Turning.** Hull and turret each have **32 headings of their own**. Draw the nearest one, then rotate it by the rest (5.6 degrees at
most). Turning is smooth, aim is exact, and the light stays put. Thin parts (tracks, barrel) and shadows are single pictures rotated
at draw time, because their light doesn't visibly change.

### Memory (decoded, 4 bytes a pixel)

| Build 1 | MB |
|---|---|
| Tank source sheets: hull 2 x 3.8, turret 2 x 1.5 | 10.6 |
| Tank sheets per team, 5.3 x 4 teams | 21.3 |
| Driver: source 3.0, per team 1.5 x 4 | 9.0 |
| Wreck 1.1, explosion 4.0, hits 0.8, small parts 0.5 | 6.4 |
| Ground 4.0, rocks 8.0, lava 2.0, shore 0.5 | 14.5 |
| Baked ground pieces around the camera at 2560 x 1440 (17 at 1920 x 1080) | about 48 |
| **Total** | **about 120, limit 140** |

- Builds 2 and 3 add about 40: **limit 180**. The tech doc sets no limit for the page's pictures, so these are proposals for the cto.
- With 6 or 8 cities keep at most **5 teams'** sheets and drop the one unseen longest. Making one again may take 10 ms at most.
- If it is too much: when the screen needs 48 px per tile or less, shrink the sheets to 48 at load. That saves 44%.
- Download: build 1 at most 3 MB, all builds at most 8 MB.

## Pipeline

Follow Nexin Nebula's: our own models, built and rendered by script in Blender, no browser involved.

- Tools: new folder `arcade-frontend/tools/tanks-bake/` (`tank.py`, `terrain.py`, `driver.py`, `fx.py`, `pack.py`, `bake.sh`). Reuse the shapes
  and texture loading in `tools/nebula/kit.py`; copy the wrapper from `tools/flintlock-icon-bake/bake.sh`, so it runs under
  `scripts/harness.sh`. Blender 5.3 is installed. Python with Pillow and numpy: `art-work/motion-venv/bin/python`.
- Downloads go to `art-work/tanks/src/` (not in git), one folder per source. Review images go to `art-work/tanks/review/`.
- Game files go to **`arcade-frontend/public/art-textures/tanks/`**, all WebP (quality 88, lossless alpha), with one `tanks.json`:
  `{name: {file, w, h, frames, cols, ax, ay}}`, `ax, ay` = the pivot inside a frame.
- **Always load them through `artUrl()`** (`src/artVersion.ts`). It puts a hash of that folder in the address, so changed art is never
  served from an old cache. `artVersion.test.ts` covers it. Don't use `public/sprites/` except for the build menu's `shop.json`.
- Credits: `public/art-textures/tanks/CREDITS.txt` (author, address, licence, what was changed) and `matchmaker-frontend/src/pages/creditsData.ts`.

---

# Build 1: drive and shoot

## Files

All in `public/art-textures/tanks/`. "+ paint" means a second file `<name>-paint.webp` with the same frames.

| File | Frame px | Frames | What |
|---|---|---|---|
| `tank-hull.webp` + paint | 176 x 176 | 32 headings | hull without tracks, turret or ground shadow. Pivot = tank's middle, 88,88 |
| `tank-turret.webp` + paint | 112 x 112 | 32 headings | turret head without barrel, with its small shadow on the deck. Pivot = the turret ring, 56,56 |
| `tank-barrel.webp` + paint | 90 x 16 | 1, facing right | barrel. Pivot = the turret ring at x 0, y 8. Muzzle at x 90 |
| `tank-track.webp` | 128 x 26 | 5, facing right | one track: 4 steps of one link, and a motion-blurred one. Used for both sides |
| `tank-shadow.webp` | 144 x 118 | 3, facing right | soft shadows of hull, turret and barrel, each centred on its own pivot |
| `tank-wreck.webp` | 192 x 192 | 8 headings | burnt-out tank, no team colour |
| `emblems.webp` | 32 x 32 | 8 | one per team, in the order of the team table |
| `fx-muzzle.webp` | 96 x 64 | 4, facing right | flash, starts at x 0, y 32 |
| `fx-hit.webp` | 96 x 96 | 3 rows of 8 | row 0 metal, 1 stone, 2 ground |
| `fx-explosion.webp` | 256 x 256 | 16 | tank explosion |
| `driver.webp` + paint | 64 x 64 | 8 headings x 12 | frames 0 to 3 standing, 4 to 11 walking |
| `cell-gate.webp` + paint | 128 x 32 | 6 | the two leaves of the holding cell's gate, closed to open, in the wall between the cell and the bay. Middle at 64,16 |
| `mayor-hull.webp`, `mayor-turret.webp`, `mayor-barrel.webp` + paint, `mayor-shadow.webp` | as the tank's (turret 112 x 112) | as the tank's | the mayor's own tank (`mayor.py`): solid brass skirts over the tracks, brass trim, eight-sided turret, two guns. It must read as another vehicle at game size, in every team colour and heading |
| `ground.webp` | 1024 x 1024 | 1, tiles | 16 x 16 tiles of ground |
| `ground-dressing.webp` | up to 1024 x 512 | 12 to 16 | flat stones, cracks, ash patches |
| `rock.webp` | up to 2048 x 1024 | see Rocks | boulders and rock slabs with shadows |
| `lava-melt.webp`, `lava-crust.webp` | 512 x 512 each | 1, tiles | 8 x 8 tiles; the crust has see-through cracks |
| `lava-shore.webp` | 64 x 64 | 2 x 16 x 4 | shore pieces: hole and lip, 16 cases, 4 variants |

## Tank

**The model: our own, built by script.** I found no CC0 tank that fits as it is. Real tanks are twice as long as wide, which would leave a
thin tank on a 2 x 2 tile body, and the CC0 ones are coarse. Building it guarantees a separate turret and an original design.
- Shape donor: [Abrams tank](https://opengameart.org/content/abrams-tank) by Sketlux and yd, CC0. Its picture shows a turret, but I haven't
  opened the file: **first check that the turret is its own part.** Take details (hatches, stowage, wheels), not the outline.
- Second choice: [T-12](https://opengameart.org/content/t-12-soviet-light-tank-lowpoly) by artie31, CC0, already short and wide.
- Don't use the Heavy Tank by 32kda (made after Command & Conquer) or Kenney's tanks (cartoony).

**Hull. It must show the heading by itself, because the turret may one day point elsewhere:**
- **Front:** a long sloped plate, narrowing to 70% of the width, in clean team colour. Two headlights and two tow hooks at the corners.
- **Back:** square and full width. The last 25% is an unpainted dark engine grille across the hull, with two exhausts.
- So from any distance: coloured wedge in front, dark band behind. Shape and tone both say it, without colour.
- Tracks stick out 0.05 tile beyond the fenders, dark, as two parallel lines along the heading.
- Team paint covers 70% or more of hull and turret seen from above (tracks and barrel not counted).
- Worn light edges, 1 to 2 px at master, on plate borders: `#a9a59c`. They separate red and blue tanks from the ground.
- At least 15 modelled details: hatch, periscopes, stowage boxes, bolts, a tow cable, a shovel. No flat empty plate over 0.5 tile.

**Turret:**
- **Pivot: on the centre line, 0.10 tile (6.4 px at master) behind the tank's middle.** In hull space (-0.10, 0). The turret turns about its own pivot only.
- A low rounded head, wider at the back, with one off-centre hatch. The emblem sits flat on the rear half of the roof, 28 px.
- Barrel: from the pivot to 1.40 tiles ahead of it, 9 px thick, steel with one team-coloured sleeve and a thicker muzzle.
- The turret must look right at any angle to the hull: nothing on the deck taller than the ring within 0.75 tile of the pivot.

**Drawing order:** hull shadow, tracks, hull, barrel shadow, barrel, turret, emblem. Shadows are moved in fixed screen directions (hull 14, 14 px,
barrel 5, 5 px on the deck), never turned with the tank.

**Driving:**
- Tracks run with the ground: each side's step comes from that side's own distance, so on the spot they run in opposite directions.
  A link is 0.25 tile, one step 0.0625. Above 3 tiles/s use the blurred frame, or they seem to run backwards.
- Starting and stopping: hull and turret shift up to 2 px against the acceleration over 0.15 s, while the tracks stay put. That is the
  weight. Standing still: nothing moves.
- **Firing:** the barrel slides back 7 px in 0.03 s and returns in 0.25 s; the hull rocks back 2 px.

**Destroyed:** the explosion plays over the tank; at frame 4 the tank is replaced by the wreck. Wreck: black and rust, turret torn off its ring and lying
askew, one track off, no emblem or team colour, so nobody shoots at it. It blocks nothing and is gone after 4 s, the last second fading.

## Shot and effects

- **Shell:** a dark steel shell 20 px long with a short hot tail; the tail's outer part is the team colour, its core near white. A 1 px dark
  edge keeps it visible over lava. Never a line or a beam. It flies 20 tiles/s, starts at 1.5 tiles, turned to its flight.
- **Muzzle flash:** 4 frames at 40 a second. Short white-yellow cone, then a grey puff. Moves with the barrel's end.
- **Hit:** 8 frames at 24 a second. Metal: sparks and a dark puff. Stone: grey chips and dust. Ground: brown dust, also where a shot
  reaches its full range. Over lava a spent shot simply ends.
- **Explosion:** 16 frames at 20 a second, 0.8 s. Flash, dirty orange fire, black smoke, flying plates. Up to 4 tiles wide. No shock ring.
- Make them from Blender smoke and fire or by script (as `tools/nebula/fx.py`). Photo-like smoke, no round soft blobs. Drawn normally, not added as light, except the
  first two frames of the flash and the explosion.

## Driver and holding cell

- **Driver:** a person at first glance: round helmet, broad shoulders, arms, boots. Helmet and overalls in team colour (70% or more), dark boots,
  gloves and belt. No weapon.
- Body: Quaternius [Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html); standing and walking from the
  [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html). Both CC0. Add our own helmet, overalls and boots,
  and make head and boots 1.2x so the steps show from above.
- Walk: 8 frames, one full stride = 1.6 tiles, driven by distance (2.5 tiles/s in the code). Hands swing past the shoulders, boots show front and back.
  Standing: 4 frames over 2 s, breathing and a small turn of the head. Change between the two only with both feet together.
- 8 headings, the rest by rotation (22 degrees at most).
- **Holding cell:** inside the command centre (owner). A hard concrete yard with cracks, a drain and a faded painted line; walls of concrete slabs with a steel cap in team colour,
  small lamps at the corners (not lit), a bench along one wall inside the 0.5 tile wall zone. Nothing in the yard blocks walking, so nothing may look as if it does.
- Gate: a steel sliding gate, 3 tiles, no hazard stripes, half painted. It is on the side facing the city's centre: right for two
  sites, left for the mirrored two. It opens in 0.4 s when time is up, then the tank appears at the spawn point.
- Countdown in the bottom panel, never over the cell.

## Ground

- Base: [Burned Ground 01](https://polyhaven.com/a/burned_ground_01) (Rob Tuytel, Poly Haven, CC0), straw removed, mixed with
  [Gravel 022](https://ambientcg.com/view?id=Gravel022) (ambientCG, CC0). Regrade to the ground hexes; flatten each photo's own light first.
- True scale: Burned Ground covers 1 m, so 0.4 tile. Used as fine grain only, it must be blended from many shifted copies so no repeat shows.
- Over it, large soft patches 8 to 30 tiles wide, between the light and dark hex, from the tile's place in the world.
- Roads between cities are open ground: make them slightly lighter and smoother with faint old ruts, soft edges, no lines.
- Dressing: flat stones in mixed clusters, cracks, ash. Nothing taller than 0.1 tile or wider than 0.8, nothing that looks solid. None within 0.5 tile of lava.
- Bake into pieces of 8 x 8 tiles off the main thread. Nothing on the map repeats, and **pictures are never mirrored**, because the light would flip.

## Lava

- Three layers, from below: **melt** (drifts 0.15 tile/s one way, and a second copy at half strength 0.1 tile/s another way), **crust** with
  see-through cracks (still), **baked ground** with holes where the lava is. Only over pieces that contain lava.
- **Animated and edge-safe:** both textures repeat every 8 tiles without a seam, and only the melt moves. The shore belongs to the ground, so no edge ever moves or tears.
- Shore: pieces of 1 tile, drawn half a tile off the grid, chosen by which of the 4 tiles around that corner are lava (16 cases). The
  shoreline crosses each piece's side exactly in the middle, so all variants fit. Between, it may wander 0.2 tile at most, so what looks like
  lava is what blocks. Two lava tiles touching only at a corner: draw them joined.
- Lip: broken black crust 0.25 tile wide, slightly raised, then a weak red glow on the ground.
- The surface breathes slowly: cracks brighten and dim by 15% over 6 s, out of step across the pool. No bubbles, flames, sparks or haze.
- Source: [Lava 004](https://ambientcg.com/view?id=Lava004) (ambientCG, CC0) for the melt. For the crust our own crack network over
  [Rock 035](https://ambientcg.com/view?id=Rock035) (CC0), the stone the HUD already uses. ambientCG's darker lavas look like fibres: not for the crust.

## Rocks

- The map's rocks are always made of 2 x 2 tile blocks at least. Sprites: 2x2 (4 kinds), 4x2 (3), 2x4 (3), 3x3 (2), 4x4 (2), and a tileable
  6 x 6 rock slab for the inside of large ridges, with sprites along its border.
- Fill a rock area with the largest that fit, chosen from the tile's place in the world. Overlaps are fine; bare ground inside is not.
- A sprite fills 90% or more of its tiles and sticks out 0.15 tile at most. A tank stopped at a rock visibly touches it.
- Angular, broken, 0.8 to 1.6 tiles high, light tops, dark sides, a crisp shadow. Clearly taller than a tank: they stop shots.
- Models: [Namaqualand Boulder 02](https://polyhaven.com/a/namaqualand_boulder_02) to 06, [Rock 07](https://polyhaven.com/a/rock_07),
  [Boulder 01](https://polyhaven.com/a/boulder_01) (Poly Haven, CC0). They are brown: regrade to the rock hexes.
- Outside the map: the same rock slab and boulders without a gap, 30 tiles deep, so the edge of the world never shows.

## Order of work

1. Palette test: tank on ground beside lava and rock, all 8 teams, one picture. 2. Tank with turret, barrel, tracks. 3. Ground, lava, rocks.
4. Shot, flash, hits, explosion, wreck. 5. Cell, gate, driver. 6. Credits, sizes, review pictures.

## Done means: build 1

Judged at real game size (1280 x 720 and 1920 x 1080), in motion, against the running game. Each is pass or fail.

1. No placeholder: every visible thing is a rendered object with grain, wear and shadow. No plain shape, no cartoon, no gloss.
2. The heading is right at a glance for **all 32 headings with the turret hidden**, at 24 px per tile and in greyscale.
3. The turret set at 45, 90 and 180 degrees to the hull looks right: no gap, no clipping, shadow correct. The game itself keeps it forward.
4. The team is named correctly at once for all 8, on ground, beside lava and beside rock. Paint covers 70% or more.
5. In simulated red-, green- and blue-blindness, colour and emblem together identify all 8 at 39 px per tile.
6. The light stays upper left while a tank turns a full circle; no jumps between headings, no wobble around the pivot.
7. Tracks don't slide over the ground, forwards, backwards or on the spot, and never seem to run the wrong way.
8. The shell is a shell, leaves the end of the barrel, and is visible over ground, lava and rock. No beam.
9. Flash, barrel recoil and the three kinds of hit read as what they are; the explosion hides the change to the wreck.
10. A wreck is never taken for a live tank.
11. Lava looks hot and moves, no seam or repeat shows across a full screen, and its edge stands still.
12. What looks solid blocks and what looks open doesn't: a tank stopped at lava or rock touches it, within 0.2 tile.
13. The ground shows no grid or repeat, and nothing on it looks like an obstacle or a pickup.
14. The driver is a person at first glance at 24 px per tile; boots don't slide; walking and standing join without a jump.
15. The cell reads as a small walled yard, in team colour, its gate visibly closed or open.
16. Nothing over the play view, and no ring, marker or effect that isn't in this guide.
17. Memory and download within the limits above; credits in both places; every file loaded through `artUrl()`.

---

# Build 2: cities

**Building base:** 384 x 384 px on a 448 x 448 frame, one direction only, **bay always at the bottom**, base + paint. The solid top 4 rows
are the building; the bay is a flat tarmac apron with a worn painted border, clearly drivable.
Team colour on 35% or more of the roof as large panels, plus the bay's border and the emblem (64 px) on the roof.

| File | What it must say |
|---|---|
| `b-command` | an open yard on the left, the holding cell (3 x 3 tiles, walls 0.33), and the command deck with antenna mast and the widest emblem on the right. The gate opens onto the bay, which has a heavy steel plate where an orb is dropped |
| `b-house` | small, no bay: a block of flats with 3 roofs, water tank, air conditioners |
| `b-research` | glass roof lights, white lab ducts, dish. No bay: all 6 rows solid |
| `b-factory` | sawtooth roof, chimney, pipes, roller door onto the bay |
| `b-hospital` | clean light roof with a large **white H on a team-colour panel**, never a red cross (a protected sign). Open bay |

- Two extra looks each: `-dark` (no housing or not working: lamps off, roof 35% darker, no chimney smoke) as a baked overlay, and damage as
  smoke from 2 fixed points. Factory running: a thin chimney smoke loop. Lamps are painted lights, not glow.
- Destroyed: `fx-building` 384 x 384, 20 frames, then rubble `b-rubble` that fades in 4 s.
- **Item on the building:** `items-roof.webp`, 11 items, 160 x 160 px, a large model of the item on a roof stand, in the middle of rows 2 and 3.
  Factory and research share it; the roofs tell them apart. Finished items lie on the bay from `items-bay.webp`, 64 x 64.

| File | Frame px | Frames |
|---|---|---|
| `turret-base.webp` + paint | 144 x 144 | 3 types |
| `turret-head.webp` + paint | 112 x 112 | 3 types x 16 headings |
| `turret-barrel.webp` | 80 x 24 | 3 types x 2 (cold, hot) |
| `wall.webp` + paint | 208 x 80 and 80 x 208 | 2 directions x 3 (whole, cracked, breaking) |
| `shot-laser`, `shot-turret`, `fx-laser-hit` | 48 x 12, 24 x 12, 96 x 96 | 1, 1, 8 |
| `medkit.webp` | 64 x 64 | 1: the white case with a green H |
| `sprites/nexin-tanks/shop.json` + atlas | as [arcade-shop.md](arcade-shop.md) | 25 build-menu pictures, renders of the real models |
| tile icons | 70 px tile, drawn at 2x | 9, told apart by outline, with their name |

- **Every item has an outline and a colour of its own** (owner, 2027-01-02: "the art isn't distinctive enough. these all look kinda the same"):
  laser = long grey gun, red tube; bazooka = fat green tube, orange warhead, grips (a gun, never a loose rocket); medkit = white case, green H;
  bomb = bundle of red sticks, yellow clock; DFG = three arms with cyan bulbs; mine = black disc, eight horns, red plate; orb = violet ball;
  base turret = sand, square; plasma = white, round, green core; sleeper = blue arrowhead; wall = stack of pale blocks. On a roof each stands on a
  pale plate. No two share both shape and colour; check new ones in greyscale at 24 px a tile next to all the others.
- **Turret types by outline:** base = square foot, one barrel. Plasma = round heavy foot, glowing green core and coils, larger head. Sleeper = foot with
  three corners, dark arrowhead, short twin barrels. All on a concrete foot, so none is mistaken for a tank: no tracks, no wedge.
- **States:** normal: head follows its target. Firing: recoil, flash, 2 hot frames. **Switched off: barrel hangs to the side, head 40% darker and greyer,
  lamp out.** The foot keeps its team colour. It must be obvious to both sides and different from a building's shadow.
- A sleeper is drawn 50% see-through for its own team, solid for rivals while it fires, then fades over the last 0.3 s of its 3 s.
- Wall: concrete blocks with a team-colour steel cap; pieces join end to end and at corners without a gap.
- Laser: a short solid bolt with a white core and team-colour body, brighter and longer than the shell. Not a beam.
- Sources, all CC0: [PBR Industrial Asset Pack](https://opengameart.org/content/pbr-industrial-asset-pack) (tanks, chimneys, vents, pipes);
  Poly Haven [air conditioner](https://polyhaven.com/a/exterior_aircon_unit), [air ducts](https://polyhaven.com/a/modular_airduct_rectangular_01),
  [industrial pipes](https://polyhaven.com/a/modular_industrial_pipes_01), [roller door](https://polyhaven.com/a/rollershutter_door),
  [road barrier](https://polyhaven.com/a/concrete_road_barrier), [ammo box](https://polyhaven.com/a/ammo_box), [medical box](https://polyhaven.com/a/medical_box);
  ambientCG [Painted Metal 006](https://ambientcg.com/view?id=PaintedMetal006), [Metal Plates 013](https://ambientcg.com/view?id=MetalPlates013),
  [Metal 032](https://ambientcg.com/view?id=Metal032), [Concrete 034](https://ambientcg.com/view?id=Concrete034),
  [Corrugated Steel 005](https://ambientcg.com/view?id=CorrugatedSteel005). Building bodies are our own.

**Done means:** 1. each building named correctly from its roof at 24 px per tile. 2. Its item named correctly at 39. 3. Bay and solid part
can't be confused. 4. Team clear on every building, turret and wall. 5. Dark, damaged and working differ at a glance. 6. The three turrets
and "switched off" are told apart in greyscale. 7. A turret is never taken for a tank. 8. Walls join cleanly. 9. Icons match the real things.
10. A full 36-building city looks like a town, not a grid of stamps: roof dirt and small props vary by place.

# Build 3: orbs and the rest

| File | Frame px | Frames | What |
|---|---|---|---|
| `orb.webp` | 96 x 96 | 12 | a heavy steel ball in a cradle, 0.9 tile, seams glowing cold white-violet `#cdbcff`. The only glowing item |
| `orb-carried.webp` | 64 x 64 | 12 | the same on the carrier's rear deck, seen by all |
| `blast-city.webp` | 512 x 512 | 24, drawn up to 4x | white flash at the command centre, a rolling wave of dust and fire outwards over 1.5 s; each building goes up as it passes (build 2's sheet). One blast, no drawn ring |
| `bomb.webp` | 64 x 64 | 10 | bundle of red sticks with a clock and a lamp blinking faster over 5 s; `fx-building` when it goes off |
| `mine.webp` | 64 x 64 | 1 + off | black disc with 8 horns and a red plate, half buried. For its own team only |
| `dfg.webp`, `fx-dfg.webp` | 64 x 64, 160 x 160 | 1 + off, 12 | three arms with cyan bulbs round a coil; when triggered, blue-white arcs crawl over the frozen tank for 3 s |
| `shot-rocket.webp` | 64 x 20 | 4 | finned rocket with flame and a short grey smoke trail; its own larger hit, 128 x 128 x 10 |
| `pointers.webp` | 48 x 48 | 8 | the shared forged-iron plaques ([arcade-hud.md](arcade-hud.md)), pointed towards the city |

**Pointers** carry the emblem on an enamel in the team's colour. The house rule bans team colours on edge markers; here they say whose city it is, so this is an exception.
Mine and DFG switched off: lamp out, 40% darker, for their own team only. Crates and drums from Poly Haven as in build 2; the orb, mine and DFG are our own models.

**Done means:** 1. the orb is the first thing the eye finds on a bay or a carrier. 2. The city blast is the biggest thing in the game and
clears in 2 s. 3. Bomb, mine and DFG are told apart by outline. 4. A frozen tank is obvious. 5. Rocket, laser and shell are told apart in flight.
6. Pointers name the team by emblem alone and cover nothing else.

---

# Open points

| Point | Proposed answer |
|---|---|
| City plans could be turned or mirrored, but a building's bay is always at the bottom | Never turn a building. Every city site has its own ground, so each plan is drawn once per site. Turning buildings would mean 4 renders of each |
| "42 x 24 tiles" is 1.75 wide, but the play area above the HUD is 2.2 to 2.9 wide, and no bars are allowed at the sides | Skimmer's rule: the same **area** for everyone, 1,008 tiles. That gives 49 x 20 at 1920 x 1080 and 54 x 18.5 at 1280 x 720. The server must send that shape instead of a fixed 42 x 24 |
| Even then a turret (10 tiles) can shoot from just off the top or bottom of a small screen (9.3 tiles) | Game-designer: 9 tiles of range, or accept it as in Skimmer |
| The gun reaches 0.35 tile past the tank's body | It is drawn over walls and rocks. Fine: no rule change |
| Placed turrets have no size | 2 x 2 tiles |
| How long a wreck stays isn't in the rules | 4 s, blocks nothing |
| Build 1 has no command centre, so the middle of a site is empty | Leave plain ground there. No stand-in building |
