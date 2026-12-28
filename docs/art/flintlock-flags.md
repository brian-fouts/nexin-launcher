# Art brief: Flintlock Flags (art redo, no temp graphics)

> Plan: [docs/arcade/flintlock-flags.md, "Art redo"](../arcade/flintlock-flags.md#art-redo-the-real-gunner-no-temp-graphics-planned-2026-12-11),
> step 1 (this brief), used by steps 2-6. Steps 7, 9 and 10 (musket, volley gun, mortar) each get their own section
> here when they start. Written 2026-12-11 (art-director, mode=brief). Tech limits:
> [docs/tech/flintlock-flags.md](../tech/flintlock-flags.md) (R1-R5, A1-A5, C1-C6, S1-S4).
> Code read: `arcade-frontend/src/games/flintlockScene.ts`, `flintlockLogic.ts`, `arcade-backend/arcade/games/flintlock.py`.
> Live look: `~/Documents/elimination-tournament-research/screenshots/oldfort-fight.png`. At the game camera
> (`CAM` up 820, back 430, fov 45), a Gunner is about **25 px tall** on a small canvas and 40-64 px on the real
> 1400x620 canvas (step 2 measure). Every readability call below is made at 25 px, the worst case.

## Owner's words

1. "i told you i set up the gunner model for you and you didnt use it"
2. "also you used dev graphics. that's not allowed"

Both are FAILs of README rules 11 and 16. Every row of the table below is a Done-means item.

## Scale (world units; Gunner `BODY` 74 = 1.8 m, so 41 units = 1 m)

| Thing | Size | Reads as |
|---|---|---|
| Gunner | 74 tall | the reference |
| Wall (drawn, `WALL_DRAW`) | 110 | a Gunner is about 2/3 of a wall |
| Tile / level step | 64 / 64 | 1.56 m, a man-high ledge |
| Parapet (Old Fort) / rock lip (Quarry) | ≤ 20 / ≤ 12, inside its own tile (C2) | knee high |
| Powder barrel | 40 tall, about 30 across | waist high |
| Powder keg | 26 tall, about 22 across | knee high, clearly smaller than the barrel |
| Mantlet (pavise) | 80 tall (`MANTLET_H`), 96 x 24 footprint | a shoulder-high wooden wall, as wide as the server rectangle |
| Flag on stand (base flag) | 120-130 to the pole top | taller than a Gunner, the tallest thing in the room |
| Carried flag | the same model at 0.55 | the cloth tip about 1.3x the Gunner's height, above the head |
| Power-up flask | 30 tall | half a Gunner. Exaggerated on purpose, so it reads at about 10 px |
| Ball / pellet / shell / powder bomb | radius 4 / 3 / 9 / 7 | see "Shots in flight" |

## Replacement table: every temp graphic in flintlockScene.ts

Budgets: triangles per instance and draw calls for the whole kind, inside R1/R2.
"PH" = Poly Haven (CC0), "AC" = ambientCG (CC0), "Kenney" = Castle Kit 2.0 (CC0, kenney.nl/assets/castle-kit, already in
`public/models/castle/`). Poly Haven authors are listed as on the asset page; the artist copies them into /credits.

| # | Temp graphic today | Replacement | Source | Tris | Calls | Step |
|---|---|---|---|---|---|---|
| 1 | `placeholderGunner` (capsule, cone hood, box cape, box gun) | the plan-18 Gunner game LOD + Luka92 blunderbuss game LOD, held by shared `longGuns.ts` | Mixamo Arissa (credited), Luka92 CC-BY 4.0 (credited) | 3.4k + 224 | ≤ 26 (12 Gunners + guns) | 2-3 |
| 2 | team `RingGeometry` under every player, pulsing for the shield | **deleted.** Team = dyed cloak (mask); shield = rim sheen on the Gunner material | `gunner-team-mask.png` (artist, from the game LOD UVs) | 0 | 0 | 2-3 |
| 3 | `bob()` and the tilt-over death | the real clips (`run`, `die`), with the gun drop from `longGuns.ts` | Gunner clips | - | - | 3 |
| 4 | floors: instanced `BoxGeometry` + canvas `gridTex` per level | **Old Fort:** cobbles `cobblestone_floor_08` (PH, Rob Tuytel, already in the repo). **Quarry:** `rocks_ground_01` (PH, Rob Tuytel; replaced `rocky_gravel` in step 5) | as listed | merged per level | ≤ 3 | 4 |
| 5 | cliff faces: the sides of the floor boxes (flat colour) | **Old Fort:** dressed stone, Poly Haven `stone_brick_wall_001` (Dimitrios Savva, Rico Cilliers) graded grey (level art pass). **Quarry:** `quarry_wall` (PH, Dimitrios Savva), with uneven, chiselled-looking ledges (vertex jitter ≤ 4 units, baked into the geometry and never over a walkable top, C1/C2) | as listed | merged | ≤ 2 | 4 |
| 6 | ramps: boxes + canvas `rampTex` white chevrons | **Old Fort:** Kenney `stairs-stone` (stoneShader). **Quarry:** the same stair piece in the quarry rock material, so it reads as rough steps cut in the rock. Chevrons deleted | Kenney + PH | as shipped | ≤ 2 | 4 |
| 7 | walls: grey boxes (`#3f3b36`) | **Old Fort:** Kenney `wall` / `wall-pillar` / `wall-doorway` (crenellated tops, stoneShader grey), stretched to 64 x 110 per tile. **Quarry:** rock pillars and blocks: an artist-built rock block (bevelled, broken top, ≤ 200 tris) in `quarry_wall` | Kenney / PH | ≤ 400 per tile piece | ≤ 4 | 4 |
| 8 | cliff-edge railings: thin metal boxes | **Old Fort:** a low coping-stone parapet (the Kenney `wall-half` profile cut down to ≤ 20 tall, without merlons). **Quarry:** a broken rock lip ≤ 12 tall | Kenney / PH | ≤ 60 per tile edge | ≤ 2 | 4 |
| 9 | `#14171a` clear colour and fog (a void beyond the edge) | the surroundings skirt and the sky colour (see "Light and surroundings") | Old Fort: `forest_ground_04` (PH, Rob Tuytel, Rico Cilliers). Quarry: `rock_ground` (PH, Rob Tuytel) + kit `rocks-large`/`rocks-small` | ≤ 6k | ≤ 3 | 4 |
| 10 | flag rooms: a team `RingGeometry` + a glowing `CircleGeometry` | **deleted.** The flag on its stand, two team banners and two lit braziers (see "Flag rooms") | Kenney `flag`, `flag-banner-long`; PH `stone_fire_pit` (Sebastian Platen) geometry, decimated and retextured with the arena's stone set (level art pass); Effects-page fire | flag+stand ≤ 800, banner ≤ 200, brazier ≤ 400 | ≤ 4 | 5 |
| 11 | `flagModel`: `CylinderGeometry` pole + `PlaneGeometry` cloth (base flag and carried flag) | Kenney `flag` with team cloth through one shared material (colour as a uniform, castle-buildings rule) | Kenney | ≤ 800 | in #10 | 5 |
| 12 | powder barrel: red `CylinderGeometry` | PH `barrel_03` (Serhii Khromov), decimated to ≤ 400, staves painted dull red (`#7a2a1e`, roughness 0.8, worn to bare wood on the edges), black iron hoops, white powder stencil "XXX" baked into the texture | PH | ≤ 400 | 1 (instanced) | 5 |
| 13 | powder keg: `CylinderGeometry` + emissive flicker | the same barrel scaled to keg size, unpainted dark oak with rope bands, plus a modelled fuse (≤ 20 tris) whose tip is emissive orange. The fuse sparks from the shared particles while lit (no light, R5) | PH + artist | ≤ 400 | 1 | 5 |
| 14 | mantlet: brown `BoxGeometry` | a pavise: a standing wall of planks with two iron bands and a rear prop leg, with a rounded top edge. `weathered_planks` (PH, Dario Barresi, Dimitrios Savva). Built by the artist, scaled to the server rectangle (96 x 24 x 80) | PH texture, artist-built | ≤ 300 | 1 | 5 |
| 15 | power-ups: emissive `IcosahedronGeometry` | a corked glass flask in a leather sling (artist-built lathe, ≤ 400 tris). The liquid is emissive in its `POWER_LOOK` colour (Ward blue, Fury red, Haste yellow), and a faint mote rises from the cork every 0.4 s (shared particles). The flask stands upright and rocks gently (±6°). It never spins and never floats | artist-built, `brown_leather` (PH) | ≤ 400 | ≤ 3 | 5 |
| 16 | muzzle flash: `radialTex` sprite, a new Sprite per shot | the gun's own `muzzleFx` from `longGuns.ts` (`spread` blunderbuss, `single` musket, `burst` volley, `lob` mortar) at the `muzzle` anchor, converted from metres to units in the wrapper (C6) | shared code | particles | ≤ 2 (with #17) | 6 |
| 17 | blast: a `SphereGeometry` fireball, new per blast | the Effects-page "Explosion" recipe (flame, smoke column, sparks, debris; used in Tower Defense) on the pooled `td/render/particles.ts`, sized to the blast radius, **without its PointLight** (R5): the first-frame flash is an additive flame burst | shared code | particles | ≤ 2 | 6 |
| 18 | scorch: a `radialTex` gradient on a new plane per blast | a scorch decal atlas: 4 irregular soft-edged burns cut from `burned_ground_01` (PH, Rob Tuytel), soot at the centre fading to the floor, in one 60-slot InstancedMesh | PH | 2 per instance | 1 | 6 |
| 19 | tar splat: `radialTex` with a new CanvasTexture per splat | 2 splat shapes in the same atlas, cut from `asphalt_02` (PH, Rob Tuytel) graded to near-black brown (`#1a120c`). Lit, roughness 0.15 so it reads wet and sticky. Fades over 2.6 s by a per-instance alpha. 32 slots | PH | 2 per instance | 1 | 6 |
| 20 | balls: unlit `#fff2c0` spheres, 400 instanced | kept, as hot tracers (see "Shots in flight") | - | 48 | 1 | 6 |
| 21 | shells and bombs: one dark sphere `lobMesh` | shell and powder bomb: a black iron ball with a short fuse stub (one geometry, ≤ 120 tris). Tar bomb: a clay pot sealed with tarred cloth (PH `ceramic_pot`, Aron Łyczek, decimated to ≤ 150), on a second InstancedMesh | PH + artist | ≤ 150 | 2 | 6 |

Nothing in scene code may create Capsule, Cone, Icosahedron, Ring, Circle, Box, Cylinder or Plane geometry, a
canvas texture, or `createRadialGradient` to stand in for a thing (the scan tests). Spheres are allowed only for balls
and for the ball-shaped shell or bomb geometry if the artist's model is not used for them.

## Team colour on the Gunner (mask)

- **Coverage:** the hood (outside and the inside of its rim) and the cloak, both its outer face and its lining
  where the lining shows from the front. Leather armour, skin, the gun and the oxblood edge trim keep the approved
  colours. The team must read **from every facing**: seen from the back the cloak carries it; facing the camera,
  the hood, the lining and the cloak edges at the shoulders must still be at least a quarter of the Gunner's
  pixels at 25 px (step 2 review: with the outer face alone, a Gunner facing the camera showed only a hood tip).
  The cloth waist sash is dyed too (accepted in the step 2 re-review: without it a Gunner turned 20-45° to camera-left
  was only 14-20% dyed). Built (905f458): 24-41% dyed facing, 51-69% from the side and back, at 25 px.
- **The dye:** a dyed wool, not paint. It is muted and keeps the fabric's light and shade: tint = base / mean(base over
  the masked cloth) x dye, so the cloth's mean equals the dye (the cloak texture is very dark, linear luma about 0.03,
  so a fixed luma factor turns both teams black). Blended by the mask; no flat fill, no emissive. Lit highlights
  must stay wool: HSV saturation at most about 0.55 for Green and 0.75 for Red on the brightest folds, never a
  lime or scarlet plastic sheen.
  - **Red team: deep madder `#8e2a22`** (dark).
  - **Green team: pale lichen green `#93c07a`** (light).
  - The lightness gap is about L* 33 against L* 73, so the teams separate in greyscale and for red-green colour
    blindness: Red reads as the dark cloaks, Green as the light cloaks.
- The mask is `characters/game/gunner-team-mask.png`, ≤ 256 px, on the game LOD's UVs. R = dye weight, with soft
  edges at the seams (no hard stair-steps on the hood rim). `gunner.glb` stays byte-identical to the matchmaker's file.
- The same dye pair goes on every team cloth: base flags, banners and the carried flag. The HUD keeps `TEAM` for the
  name plates and score. The hues must match (red against red, green against green).
- **Shield (4 s after respawn):** the material swaps to that team's sheen twin. It adds a steady pale-gold Fresnel rim
  (`#fff1d0`, power 2.5, about 0.6), emissive only. It doesn't pulse. In the last 0.6 s it flickers off and on at 5 Hz
  by swapping materials (R4), so players see it ending. There is no ring, bubble or sprite.

**Step 2 as built (artist, 2026-12-11, review round 2):**
- `characters/game/gunner-team-mask.png`: 256 x 256 8-bit greyscale (read `.r`), in glTF image order, so load it
  with `flipY = false` like the model's own textures. It covers five UV-island groups:
  - the hood (double-sided, so this includes the inside of its rim)
  - the cloak's outer face
  - the cloak lining
  - the collar where the cloak meets the shoulders
  - the cloth waist sash
- Skin, the leather (jerkin, sleeves, pauldrons, boots) and the gun stay 0. The oxblood trim inside the dyed islands
  is cut out. The mask grows 2 px into the empty gutter and has a 3-tap blur, so the seams sample full weight.
- **The sash goes beyond the coverage list above.** The hood, lining and collar alone gave 14-20% of the Gunner's
  pixels when a Gunner faces 20-45° to the camera's left. With the sash, that facing is 24-26%. Straight on it is
  26-41%, three-quarter on the cloak side 51-55%, and from behind 62-69% (25 px game camera, aim pose; the right
  share needs about one more pixel at the worst facing).
- **The dye:** `r = min(luma_lin(base) x 39.8, 1.6)`, where 39.8 = 1 / 0.0251, the mean linear luma under the mask.
  Then `c = mix(dye_lin, vec3(luma(dye_lin)), k x smoothstep(1, 2, r))` with k = 0.5 for Red and 0.6 for Green, and
  `tint = r x c`, blended by the mask.
  - The cloth's mean is the dye.
  - The cap at 1.6 stops the folds blowing out.
  - The highlight desaturation keeps the bright folds wool.
  - Measured on the review renders (brightest 10% of the dyed pixels, HSV saturation at p90): Red 0.72-0.74, Green
    0.39-0.41.

## Arena look

Both arenas: the three levels are told apart **by value**, darkest at the bottom, so height reads at a glance. One
texture set per arena, with the per-level shade from a material colour (R3). The steep camera sees the south-facing
cliff faces, which show the drop. Ramps read as passable because they are visibly steps.

### Old Fort: a grey keep in late afternoon

- **Floors:** cobbles, one stone at most a quarter of a tile. Level values: see "Level art pass" (0.42/0.51/0.60, rendered), all grey (stoneShader rule: at most a quarter of the hue).
- **Walls and the keep:** Kenney castle-kit walls with crenellated tops, doorways where the grid has gaps, and pillars
  at corners and ends. Matte grey stone with real grain (stoneShader), no tint. Ramparts are level-2 walkways with a
  parapet on the open side.
- **Cliffs:** dressed stone faces with a darker mortar line at the foot.
- **Parapets:** low coping stones on every cliff edge, ≤ 20 tall. They are a lighter grey than the floor they sit on,
  so the edge reads as a line.
- **Ramps:** stone stairs.

### Quarry: a sunken pit of pale rock at midday haze

- **Floors:** gravel and broken rock (`rocks_ground_01`). Level 0, the quarry floor, is the darkest and is damp
  (roughness 0.75). Levels 1 and 2 are drier, paler and warmer (roughness 0.95). Rendered values: see "Level art pass" (0.40/0.50/0.60).
- **Cliffs and the mesa:** `quarry_wall` faces with the horizontal tool marks running level, so the cliffs read as cut
  stone, not a natural mountain.
- **Walls:** rock blocks and pillars of the same rock, with broken tops.
- **Rock lip:** a ≤ 12-tall broken rock edge on cliff edges. It has no railing and no parapet.
- **Ramps:** steps cut in the rock.
- **Scatter:** kit `rocks-small` / `rocks-large` in the rock material, on unwalkable edges only.
- **Accents:** a few timber props (a winch frame, plank stacks) may stand on unwalkable tiles. This is optional, from
  the Kenney siege-frame wood (unpainted grey wood), ≤ 600 tris in all.

### Light and surroundings (both arenas; R5: no runtime lights, shadows off)

- **Light:** one sun plus one hemisphere light, as today, but tuned. Old Fort is late afternoon: sun `#ffe2bc`, low
  (about 35° up) from the west-south-west, so cliff and wall faces split into lit and shade. Quarry is a midday haze:
  sun `#fff1dc`, about 55° up, with a slightly warmer sky fill. Hemisphere sky is `#c9d6e2` and ground `#4a4238`.
  Exposure is tuned so level-2 floors never clip to white.
- **Sky and fog:** the clear colour equals the fog colour, a hazy horizon (Old Fort `#8f9aa3`, Quarry `#a59c8c`). The
  fog starts beyond the arena, so nothing inside the play area is fogged. Gameplay fog of war is unchanged (hidden
  players are not drawn).
- **Beyond the edge:** a skirt of terrain at least 600 units wide on every side, so the watcher camera (`far`, x1.9)
  never sees void.
  - **Old Fort:** trampled earth (`forest_ground_04`) outside the outer wall, with a few kit `rocks-small` and a road leading out
    of each gate if a gate faces outward.
  - **Quarry:** the quarry rim, a rock shelf one level above the outer edge (`rock_ground`; was `rocky_terrain`), so the arena reads as a
    pit cut into the hill.
  - The skirt is decoration only. It is not walkable, has no collision change and is not in `rayGround`.

## Flag rooms (no circles)

- **The base flag:** the Kenney `flag` on its stand in the room's centre, cloth in the team dye. The cloth moves
  slowly (a shader sway of the cloth vertices or a slow yaw of ±8°). The whole flag never spins (today it rotates
  forever: delete that).
- **Banners:** two Kenney `flag-banner-long` banners in the team dye. Old Fort hangs them on the room's walls. Quarry
  plants them on poles at the room's back edge.
- **Braziers:** two stone fire pits (PH `stone_fire_pit`) at the room's front corners, each burning with the
  Effects-page fire (pooled particles, emissive, no light). They are the in-world "this is a goal" tell, readable from
  across the map.
- When the flag is away, the stand stays empty and the banners and braziers stay. The capture radius is not drawn.
- **Carried flag:** the same model at 0.55, the pole along the spine, the cloth above the head in the enemy's dye.
  It lags and sways a little with the run. A carrier reads as "Gunner with a flag" at 25 px.
- **HUD hint:** "Your base (the glowing circle)" becomes "Your base (the flag between your banners and braziers)".

## Shots in flight

- **Balls stay hot tracers:** a lead ball at 1.3 px is invisible, and the game is about seeing shots. Each
  instance is stretched along its velocity (x3 for musket balls, x2 for pellets, so it reads as a fast hot ball). It
  is unlit `#ffd9a0`, with pellets dimmer (`#d9a070`). No glow sprite, no trail particles (400 balls).
  Built (feedback 2026-12-17 step 6): the AD8 dark lead ball capped at the bore (1.3 units) was invisible in
  play; back to tracers, ball radius 3.5 (the bell mouth, so never wider than the blunderbuss), pellet 3. A ball is
  drawn from the muzzle on its first frame and eases onto the server path in 150 ms.
- **Mortar shell:** a black iron ball with a fuse spark. One spark particle per shell, plus a smoke puff every 80 ms
  from the shared smoke pool (cap 64 puffs).
- **Powder bomb:** the same iron-ball geometry, smaller, with the same spark, tumbling.
- **Tar bomb:** the clay pot, tumbling, with no spark.

## Effects and marks

- Muzzle effects per gun come from `muzzleFx` (gunner.md P3/P4: ≤ 256 particles, no light). The size and the smoke
  drift are judged at 25 px: the flash must be visible as a pop at the muzzle, and the smoke must thin out within 1.5 s.
- Blasts: flame and smoke scale with the blast radius. Powder bomb 120 and mortar 90 (with fragment sparks out to 190)
  are medium; keg 200 and barrel are big (a tall smoke column). At most 8 live blasts, the oldest recycled (A3).
- Scorch marks stay for the match (newest 60). Each is randomly rotated and scaled 0.9-1.1 so repeats don't show. They
  must read as burnt ground, not a black circle: irregular edge, soot texture, lit by the scene.
- Tar: a glossy black splat that fades. Players stuck in tar need no extra effect (the HUD shows the slow).
- No gore anywhere. A hit shows only the `hit` clip.

## Gunner in motion (step 3)

- Clip choice (from the jump plan, A5): die > hit > jump_up / jump_air / jump_land > attack > run > aim. Fades are
  0.15 s. Firing in the air keeps `jump_air` on the legs; the shot plays on the upper body only (or recoil only).
- **Run speed:** the run clip's timeScale comes from its planted-foot stride against 250 u/s. Volley-gun cranking
  (half speed) uses the walk clip at matching pace, not a slowed run. Haste (x1.4) speeds the run clip's timeScale up
  to x1.4 at most.
- **No roll** (owner 2026-12-11: "the players do not \"roll\" - they jump"). The Gunner jumps: see "Gunner jump"
  below. The `roll` clip, its Menagerie button and its credit line are removed.
- **Death:** `die` plays, the gun drops and settles flat (longGuns DROP), and the body lies until respawn. It does not
  sink, tilt over or pop away mid-fall.
- The gun is in both hands in aim, attack and run (two-hand hold), and fires from the muzzle anchor.

## Gunner jump (plan "jump, not roll", step 4; art-director 2026-12-11)

> Plan: [docs/arcade/flintlock-flags.md, "Owner feedback: jump, not roll"](../arcade/flintlock-flags.md#owner-feedback-jump-not-roll-planned-2026-12-11),
> step 4 (this brief -> artist -> art-director motion review); runs alongside step 1. Tech limit: J10 in
> [docs/tech/flintlock-flags.md](../tech/flintlock-flags.md). Owner: "in ctf, the players do not "roll" - they jump.
> usually off a ledge to another platform".

**What the player must see.** A hooded gunner who sees the edge coming, leaves the ledge and drops across the gap
with knees tucked, cloak streaming, blunderbuss held across the body in both hands, then lands with bent knees and
runs on. Weight and gravity, not a cartoon hop and not a superhero pose. The arc itself (230-335 u, apex 48 u,
0.55 s flat, longer off a drop) comes from the server; the clips only give the body.

**Clips** (Mixamo, on the Arissa rig the Gunner already uses; raw files only in the private art folder):

| Name | Length | Source (first choice, fallback in brackets) | Body |
|---|---|---|---|
| `jump_up` | about 0.1 s (trim) | Pro Rifle Pack "Jump Up" (rifle, in place) ["Rifle Jump", trimmed after the feet leave] | starts **already airborne**: the last instant of the push, knees coming up |
| `jump_air` | seamless loop, any length; plays over 0.55-0.80 s of airtime | Pro Rifle Pack "Jump Loop" ["Falling Idle" with the arms taken from the rifle loop] | tuck/hang: knees up, slight forward lean, cloak trailing, small arm and hip drift so it is not a frozen pose |
| `jump_land` | about 0.15 s | Pro Rifle Pack "Jump Down" (trim to the impact and the knee bend) ["Falling To Landing"] | feet meet the ground, knees and hips absorb, torso dips and comes back up |

Checks the clips are built and reviewed against (plan ids in brackets):

1. **In place [A2].** All three clips are in place: hips X/Z travel stripped, as every Menagerie clip. The game moves
   the root on the arc; the clip never adds travel.
2. **Height comes only from `jz` [A2].** The hips in `jump_air` move vertically no more than a crouch (≤ 0.15 m around
   the loop's mean). `jump_up` must not climb and `jump_land` must not drop more than the knee bend: the game supplies
   all the height. The artist's script prints the hips' Y range per clip into the commit message.
3. **No push off thin air, no glide [A3].** Nobody kicks off nothing: `jump_up` starts after the feet have left
   (no crouch-and-spring, since the root is already rising when it plays). `jump_air` has no arms-out glide or
   skydive spread: the body is falling and looks it (cloak and hood edge lifting, knees tucked).
4. **Seamless air loop [A3].** `jump_air` loops with no pop: the last frame matches the first (hips, knees, cloak,
   hands). Judged on the seam frames in the motion recording, at 0.55 s and at 0.80 s of play, so a short and a
   long airtime both look continuous.
5. **Land hands on to run [A4].** `jump_land` ends in a pose `run` can blend into within 0.08 s (step 5 wires it):
   upright torso, feet under the hips, gun back at the run hold. No stand-up-to-idle tail.
6. **Silhouette at the game camera [A6]** (820 up, 430 back, fov 45; the Gunner is 25-64 px; no shadows, no discs,
   no ring). In the 12-frame strip a jumping Gunner reads apart from a running one: knees tucked high, cloak trailing
   out behind, the gun held across the chest. If the tuck can't be seen at 25 px, the pose is too small: pick the
   source with the bigger tuck.
7. **Blunderbuss in both hands in all three clips [A7].** Left hand on `support`, right on `grip`, butt never through
   the body or the cloak, barrel never through a leg in the tuck. (This is stricter than the hit/roll rule in the
   Menagerie Gunner brief: a jump with the left hand flailing off the gun FAILs.)
8. **Hit taken in the air [A5, round 2].** `hit` while airborne plays on the upper body only (spine up); the legs keep
   `jump_air`. The artist checks the rifle hit clip has no root or leg motion that would show if layered; step 5
   wires the mask. Review shows `hit` layered over `jump_air` once.
9. **Menagerie and credits [A7].** The Gunner loses "Dodge roll" and gains three buttons: "Jump up", "In the air" (loops),
   "Land". `menagerieModelClips.json` lists `jump_up`, `jump_air`, `jump_land` and no `roll`. The /credits Arissa line
   replaces "dodge roll" with "jump up, jump loop, jump down" (Mixamo, and what we changed: trimmed, in place, resampled).
10. **Size and rig [J10].** The three clips add ≤ 150 KB to the Gunner GLB (keyframes resampled ≤ 30 fps, unused
    tracks stripped), the bone count is unchanged, L1 (≤ 3.5k tris) holds, and the `roll` clip is removed from the
    shipped file, not just unused. Both art images' growth goes in the commit message.

**Sources.** Mixamo only (Arissa rig; nothing in git). No hand-keyed clips, no Kenney, no procedural squash. If the
rifle pack has no usable jump, the fallback is the plain Mixamo jump set with the gun held by the existing
`support`/`grip` hand fit; if that can't keep both hands on the gun, stop and report BLOCKED, don't ship a
one-handed jump.

**Review (motion, never stills).** `scripts/art-motion.py gunner <out>` against the local build: side, front and
game camera, a strip per clip, every frame, and a GIF. The art-director opens every strip, the seam frames of
`jump_air`, and the first 3 frames of `jump_up` and `jump_land`. Then `scripts/art-image.sh arcade-frontend` and
deploy matchmaker-frontend + arcade-frontend. At most `PASS (pending owner motion check)`; the owner watches the
three buttons in the Menagerie. Until step 5 the game itself holds the last `run` frame while `jz > 0` (temporary).

**Done means (jump clips):**

1. The Menagerie Gunner has "Jump up", "In the air" and "Land" and no "Dodge roll"; each plays.
2. `jump_up` starts with both feet already off the ground; no crouch, no spring, no push off nothing.
3. `jump_air` is a tuck/hang with knees up and the cloak trailing; it loops with no visible seam (last vs first
   frame), and the body still moves a little through the loop (not a frozen pose, not a glide spread).
4. `jump_land`: feet meet the floor and stay planted, knees and hips absorb, no slide, no stand-up-to-idle.
5. In all three clips the blunderbuss is in both hands; nothing passes through the body, cloak or legs.
6. At the game camera, the `jump_air` strip reads as a jump next to the `run` strip (tuck, cloak out, gun across the
   chest) at 25 px.
7. Hips stay within a crouch in all three (printed Y range ≤ 0.15 m around the mean); no root travel.
8. `hit` layered over `jump_air` moves only the upper body; the legs keep the tuck.
9. /credits names the Mixamo jump clips on the Arissa line; "dodge roll" is gone.
10. GLB growth ≤ 150 KB, bone count unchanged, no `roll` clip in the file.

**Step 4 result (art-director 2026-12-12):** PASS (pending owner motion check) after 3 rounds, live in 90c4e4c368cd.
`jump_air` holds the gun raised across the body (≥ 0.12 m clear of thigh and shin), hips bob ±3 cm, cloak streams.

**Follow-up (next Gunner art step, not blocking):** the thin thigh straps/tassels are skinned rigidly to the thighs,
so in the `jump_air` tuck they stick straight out sideways at hand height (Menagerie front view). Give them their own
short bone chain (and let gravity/secondary motion hang them) or trim them so nothing points stiffly out of the
silhouette. Done means: in every clip the straps hang or follow the leg; none sticks out level from the thigh.

## Gunner directional legs (plan "Player feedback 88f19bce, d09785f7, 89006b01", step 2 [AD5]; art-director 2026-12-13)

> Plan: [docs/arcade/flintlock-flags.md](../arcade/flintlock-flags.md#player-feedback-88f19bce-d09785f7-89006b01-dead-view-bodies-walk-and-shoot-2-s-cooldowns-planned-2026-12-13),
> step 2 (this brief -> artist -> art-director motion review); step 3 (game-dev) wires the clips and merges only after
> this step PASSes; step 4 is the in-game motion review. Player: "their feet just stay planted while the player
> shoots. they need to be able to walk and shoot."

**Why this step.** The Gunner always faces the aim (`g.a` = the cursor every tick, flintlock.py ~695; the root turns to
`s.a`), and today every move plays the forward `run`/`walk`. Once firing no longer freezes the legs, the common case
is shooting one way while moving another: kiting back from a chaser, strafing across a lane. Forward legs under a
body moving sideways or backwards slide or moonwalk, and the owner's direction forbids foot sliding.

**Pick: directional leg clips (Mixamo Pro Rifle Pack), not a twist rig.** Reasons:
1. A twist rig can't backpedal. Legs that face the move and a torso that faces the aim cover about +-60 deg; at 90-180
   deg the spine would turn past what a body can do (FAIL: joints the wrong way), or the hips flip at the boundary.
   Backwards while shooting is the main case here.
2. The rifle pack is the source of every Gunner clip already (Arissa rig, the same gun hold, credited, Mixamo-only
   rule), so no new source, rig or retarget.
3. It fixes the plain run too: a Gunner moving away from its aim without firing slides today; the same clips cure it.
4. Cheap at run time: the mixer already blends weighted actions (J9/FW1); no per-frame IK or bone math in JS.

**Clips** (Mixamo Pro Rifle Pack on the Arissa rig; raw files only in the private art folder; all in place):

| Name | Source (first choice, fallback in brackets) | Used for |
|---|---|---|
| `run_back` | "Run Backward" (rifle) ["Rifle Run Backward"] | move 135-180 deg from aim, normal speed |
| `run_left` / `run_right` | "Strafe Left" / "Strafe Right" (rifle run strafe) ["Rifle Strafe" mirrored] | move about 90 deg from aim |
| `walk_back` | "Walk Backward" (rifle) | volley-gun cranking (half speed) backwards |
| `walk_left` / `walk_right` | "Walk Left" / "Walk Right" (rifle) ["Strafe Walk"] | cranking sideways |

`run` and `walk` stay the forward clips. Step 3 blends the two neighbouring clips by the move-vs-aim angle (forward,
right, back, left; weights sum to 1), all on one shared normalised phase so the feet agree. The full-body clips are
used for plain movement; with a shot the same clips play as `<name>@legs` under `attack@upper` (the jump's mask).

Checks the clips are built and reviewed against:

1. **In place, one phase.** Hips X/Z travel stripped (the server moves the root). Every directional clip is trimmed to
   one full stride cycle that **starts on the left foot's contact** and loops with no pop (10 deg, 3 cm Hips, the
   art-motion loop check), so a blend between two neighbours never puts both feet in the air or cross-steps.
2. **No foot slide.** Each clip's planted-foot stride is measured against the ground speed it is drawn at (250 u/s
   run, 125 u/s walk, x1.4 haste) and its timeScale set from that, per direction. A clip that needs a timeScale outside
   0.8-1.3 at its speed is the wrong source: pick another. `scripts/art-motion.mjs` toe slide <= 0.05 m on every
   new clip (carried at its ground speed in its own direction, the Menagerie way), and the artist prints each clip's
   stride and timeScale into the commit message. Diagonals (45 / 135 deg blends) are filmed too: crossed or
   skating feet there are a FAIL.
3. **Spine/hips seam.** Under `attack@upper` the legs' Hips own the pelvis; the upper body comes from a forward-facing
   clip. Mixamo strafes turn the pelvis (often 20-40 deg): the gun must still point at the aim. In every direction,
   firing, the barrel is within 10 deg of the aim heading and the chest faces it; if a source's pelvis yaw breaks this,
   the artist counter-rotates it out of the clip (Hips yaw flattened to <= 10 deg, legs keep their step) rather than
   leaving step 3 to patch it. No mesh tearing, pinching or candy-wrapper twist at Spine/Spine1/belt/cloak top in any
   frame; the cloak follows the pelvis, never cuts through the legs.
4. **Natural secondary motion.** The torso rides the stride: the hips' bob and sway carry the upper body (shoulders
   rise and fall with each step even under `attack@upper`); the cloak and hood edge swing and lag with direction
   changes; strafes show the weight shift to the leading leg. A rigid torso gliding over busy legs, or a cloak hanging
   still while the Gunner strafes, is a FAIL, not polish. The thigh straps follow the leg (jump follow-up rule).
5. **Gun in both hands.** Left hand on `support`, right on `grip` in all six clips, full body and with
   `attack@upper` layered: no hand off the stock, no barrel through a leg or the cloak on the back-step.
6. **Readable at the game camera** (820 up, 430 back, fov 45, 25-64 px): in the strip the side-step (legs crossing
   or stepping out) and the back-step (heels leading, lean back slightly) read differently from the forward run.
7. **Direction changes don't pop.** A reversal (forward to back) or a quarter turn of the move goes through the
   angle blend with the phase kept: no foot jumping to a new place between frames, no hip pop.
8. **Menagerie and credits.** The Gunner gains buttons "Run back", "Strafe left", "Strafe right", "Walk back",
   "Walk left", "Walk right" (`menagerieModelClips.json`), each moving the model in its direction at its ground speed.
   The /credits Arissa line adds "run backward, strafe left/right, walk backward/left/right" (Mixamo; trimmed,
   in place, resampled). The combined buttons (run+fire, strafe+fire, backpedal+fire, crank while walking) are step 3.
9. **Size and rig.** Keyframes resampled <= 30 fps, unused tracks stripped; bone count unchanged; L1 (<= 3.5k tris)
   holds. GLB growth goes in the commit message; over 250 KB for the six clips goes to the CTO before shipping.

**Sources.** Mixamo only (nothing in git). No hand-keyed clips, no procedural leg IK, no mirrored clip if the gun ends up
in the wrong hand. If the pack has no usable back/strafe set with the rifle hold, report BLOCKED; don't ship
forward legs on a backwards move.

**Review (motion, never stills).** `scripts/art-motion.py gunner <out> --base http://localhost:5173` after the clips
land in the local Menagerie: side, front and game camera, a strip per clip, every frame and a GIF; plus `node
scripts/art-pose.mjs --motion gunner <folder>` numbers per clip. The art-director opens every strip, the seam frames of
every loop and the contact frames of each strafe. At most `PASS (pending owner motion check)`; GIFs go to the owner.

**Done means (directional legs):**

1. The Menagerie Gunner has "Run back", "Strafe left", "Strafe right", "Walk back", "Walk left", "Walk right"; each plays
   and moves the model in its direction.
2. In every new clip the planted foot stays put (art-motion toe slide <= 0.05 m at its ground speed); no skate,
   no moonwalk; timeScale per clip within 0.8-1.3, printed in the commit.
3. Each clip loops with no visible seam (last vs first frame) and starts on the left-foot contact.
4. The back-step reads as walking backwards (heels lead, slight lean back), the side-step as a side-step, at the game
   camera at 25 px, next to the forward `run` strip.
5. The torso bobs and sways with the stride; cloak and hood edge swing and lag. Nothing moves rigid.
6. The gun stays in both hands, pointing within 10 deg of the facing, in every clip; no barrel or butt through the
   body, legs or cloak.
7. Pelvis yaw <= 10 deg off the facing in every clip (or the seam shows no twist with `attack@upper` on top: checked in
   step 4); no tearing or pinching at Spine/belt/cloak top.
8. Hips Y within the source clip (no hip lifts), no joint below the floor, knees never bend backwards.
9. /credits lists the six clips on the Arissa line; GLB growth in the commit message, bone count unchanged.

**Temporary until step 3:** the game keeps forward `run`/`walk` for all moves.

**Built (artist, 2026-12-14; awaiting the art-director's motion review).** Sources: Pro Rifle Pack "Run Backward",
"Run Left", "Run Right", "Walk Backward", "Walk Left", "Walk Right" on Arissa (raw files and the build scripts in
`art-work/gunner-legs/`). Each is one stride cycle starting on the left foot's contact, root travel removed
(Hips height untouched: art-sources.json records, 0.000 m off), Hips yaw turned to the aim clip's pelvis (-40 deg
bladed stance; within -9..+7 deg in every frame; Spine and thighs turned back, so chest and legs keep the source pose),
cloak chain baked (Mixamo leaves it rigid on Spine2): sway once per stride, bob twice, trails away from a strafe, the
back-step's air presses the hem forward and the heels push it out again (kept >= 3.5 cm behind the legs).
- Ground speed from the planted feet (art-motion carry): run_back 4.66, run_left 4.60, run_right 4.68, walk_back 1.81,
  walk_left 1.80, walk_right 1.80 m/s. **timeScale needed:** runs at 250 u/s (6.10 m/s) 1.30-1.33, at haste 1.82-1.86;
  walks at 125 u/s (3.05 m/s) 1.68-1.69 (0.84 when also tarred, 2.36 with haste). Only the runs at normal speed sit at
  the 0.8-1.3 edge; the shipped forward `run` (4.59 m/s) needs the same 1.33 and the shipped `walk` (1.25 m/s) 2.44.
  No Mixamo rifle source fits both: the pack's sprints (6.9-7.0 m/s) fit the run at 0.88 and haste at 1.23, but they
  would not blend with the forward `run` (2.3 vs 3.5 m stride) unless `run` changes too. Decision for the
  art-director / game-designer.
- Step 3 notes: the forward `run` reaches its left contact at phase 0.38 and `walk` at 0.27 (the new clips at 0), and
  `walk` is a different Mixamo family (1.1 s cycle, 1.25 m/s): offset their phase by that much in the shared phase.
  The strafes cross over (her left toe passes the right one), as Mixamo's rifle strafes do. If the 4-way blend skates
  at 45/135 deg, the pack also has Run/Walk Forward Left/Right and Backward Left/Right for an 8-way set.

**Step 2 review rulings (art-director 2026-12-14, e2fdd179): PASS (pending owner motion check).** I watched every strip in
side, front and game view for the six new clips plus the shipped `run` and `walk`. The worst flaw I saw in each clip:
- `run_back`: when the Gunner faces away from the game camera, the cloak hides the legs and the back-step reads only
  as cloak sway (game 0.27-3.0 s). This is a camera-angle limit; side and three-quarter headings show the legs.
- `run_left`: none visible (0-3.0 s). The strafes cross over cleanly, with no leg passing through a leg.
- `run_right`: the barrel bobs up to about 15 deg with the stride (side 0.27-1.07 s).
- `walk_back`, `walk_left`: none visible (0-3.0 s).
- `walk_right`: the barrel rides about 15-20 deg high the whole cycle (side 0.27-3.0 s). This is moot: `walk` only plays
  while cranking, under `attack@upper`.
- In every strip the t=0 frame is the recorder's start-in pose, not part of the clip.

Decisions for step 3 (game-dev):
1. **timeScale.** The 0.8-1.3 range was there to catch a wrong source. The real rule is planted feet. Keep these
   clips and play each at its slide-free rate: runs 1.30-1.33, haste 1.82-1.86, walks 1.68-1.69 (2.36-2.37 with haste).
   Don't switch to the sprints, because one run family keeps the blend clean. The fast haste cadence is accepted:
   haste is a short buff and quick feet sell it. Never cap timeScale in a way that lets the feet slide.
2. **Forward `walk` swap (artist, before step 3 wires the blend).** The shipped `walk` comes from another family
   (1.1 s cycle, low-ready gun, 2.44x), so blending it with the rifle walks at 45 deg mixes two strides. Replace it with
   Pro Rifle Pack "Walk Forward" (rifle), built like the six: one cycle starting on the left-foot contact, in place,
   pelvis to the aim stance, cloak baked, timeScale printed. Add the credit. Keep `run`.
   *Built (artist, 2026-12-14):* `walk` is now Walk Forward (c9ce9616): 1.00 s, 31 frames, starts on the left-foot
   contact (offset 0), pelvis -5..+5 deg around the aim stance, gun +14 deg, cloak swayed and clear of the legs (+0.23 m),
   carried 1.81 m/s, so crank timeScale 1.68 (2.36 with haste). Size: full +12.5 KB, game LOD +6.3 KB (526 KB).
   *Fix round 1:* the source cloak stood out ~40 deg and edge-on (rolled) because the chest squares up in this clip; it now
   hangs 17-28 deg from vertical (peak where the rear leg pushes it), twisted down the chain to the strafes' heading so the
   sheet opens, swaying once and bobbing twice per stride with lag, 7 cm clear of the legs.
3. **Blend.** Use 4-way for now (forward, right, back, left), with weights from the move-vs-aim angle summing to 1, in
   one sync group. The group's cycle period is the weight-mixed slide-free period of the active clips. Each clip's time
   is `phase x its duration`. The run set and the walk set never blend with each other: cranking picks the walk set,
   everything else picks the run set.
4. **Phase offsets.** Use a per-clip contact table: `run` 0.38, the six new clips 0, the new forward walk 0
   (the swapped one starts on contact; until then `walk` 0.27). Clip time = (phase + offset) mod 1 x duration.
   Keep the table in one const next to `pickClips`, with a test that every directional clip has an entry.
5. **Diagonals.** Film them at 45 and 135 deg in step 4. If any shows a toe slide above 0.05 m, crossed or tangled feet, or
   a hip pop, the artist adds the 8-way clips (Run/Walk Forward Left/Right, Backward Left/Right) and the blend goes
   to the nearest two of eight. Don't pre-build them.
6. **Barrel bob and cross-over.** Both are accepted. The bob is a natural carry while moving, and at the game camera
   it doesn't change the heading. While firing, `attack@upper` replaces the upper body, so the bob never reaches a
   shot. The muzzle FX still leave from the animated hand's anchor (AD8). The cross-over is how rifle strafes step.
7. **Size.** The game LOD grew 401 -> 519 KB (+118 KB) for the six clips, under the 250 KB line. The forward walk swap must
   not add more than 30 KB.

## Review images (per step, before deploy; then the verifier's live screenshots)

- **Step 2:** a Red and a Green Gunner side by side, at the game camera (about 25 px), plus a close-up, plus the same
  pair desaturated to greyscale.
- **Step 3:** frame strips (12 frames) or GIFs at the game camera from the local build, for run, aim, fire, hit
  and die (the jump has its own review below), plus the shield on and its flicker-out. Then the same from live.
- **Steps 4-6:** game-camera screenshots of both arenas (each flag room, mid-map, one cliff and ramp area, the watcher
  view showing the edge), plus one close-up per new piece. Step 6 adds a burst of blasts, scorch and tar after 60 s of
  bot play.
- Every step records `renderer.info` (calls, triangles, geometries, textures) on Old Fort with 12 Gunners (B1).

## What fails review (any one of these)

- A ring, disc, circle, glow, fill, stencil or plinth on or under the ground: under players, flags, power-ups or
  anything else.
- Any primitive standing in for a thing: capsule, cone, box, cylinder, plane, icosahedron, or a radial-gradient sprite.
- A halo or see-through edge around a model; a light added at runtime; pulsing UI-like glows.
- Void beyond the arena; levels that can't be told apart; ramps that don't read as stairs.
- Red and Green that can't be told apart in greyscale; team colour as a flat fill or emissive.
- Foot sliding, a floating or one-handed gun, a gun left in the hands after death, a body sinking or popping away.
- Kenney pieces left in their cartoony colours (stone must be stoneShader grey; flags are cloth in the team dye).
- Anything over the R1-R3 budgets.

## Done means (art-director checks on the review images; verifier checks live)

1. Every player is the Gunner (hood, leather, cloak) with the blunderbuss in both hands; no placeholder ever shows,
   including while loading (the HUD shows a loading line, then the match) and on failure (the HUD error, no
   characters).
2. At 25 px, Red (dark madder cloak) and Green (pale lichen cloak) are told apart at a glance, and also in greyscale.
3. The shield shows as a steady pale-gold rim that flickers out at the end; no ring.
4. Run, aim, fire, hit and die play as described in "Gunner in motion": stride matches 250 u/s, cranking walks,
   no foot sliding, the gun drops and lies flat.
5. Old Fort reads as a grey castle keep at late afternoon: cobbled floors, crenellated kit walls, stone stairs, coping
   parapets; nothing cartoony.
6. Quarry reads as a sunken quarry at midday haze: gravel floors, cut rock cliffs with tool marks, rock steps, a rock
   rim around the pit; no cobbles.
7. The three levels are told apart by value at a glance, darkest at the bottom; cliff faces and edges are visible.
8. The watcher camera sees terrain and haze beyond the arena edge, never a dark void.
9. Each flag room reads as a goal from across the map: the flag on its stand, two team banners and two burning
   braziers; no ring, no disc, the flag doesn't spin.
10. A flag carrier is recognisable at 25 px (the enemy-dyed cloth above the head).
11. Barrel (red-painted, waist high), keg (dark oak, smaller, a sparking fuse when lit), mantlet (a plank pavise as
    wide as its rectangle, shoulder high) and the three flasks (glowing blue, red and yellow liquid, upright) read
    as what they are at the game camera.
12. Shots read as hot streaks; shells and powder bombs as dark iron balls with a fuse spark; tar bombs as clay pots.
13. Muzzle flashes and smoke come from the muzzle; blasts are fireball, smoke and debris sized to the radius; scorch
    marks look like burnt ground, not black discs, and stay; tar is a glossy splat that fades.
14. Scale matches the Scale table: a Gunner is about 2/3 of a wall, a barrel is waist high, the flag stand is taller
    than a Gunner.
15. /credits lists every new source (Poly Haven assets with their authors, Kenney pieces) and adds "Flintlock Flags" to
    the Arissa and Luka92 entries.
16. `renderer.info` per step is within R1-R3 (calls ≤ 80, triangles ≤ 300k, textures ≤ 64 MB).

## What stays temporary

- Until steps 7-10 ship, every Gunner holds the blunderbuss, whatever gun the server says (real art, not a shape).
- HUD gadget icons: replaced by baked renders, see "Weapon and gadget pictures" at the end of this file.

## Level art pass (plan "Level art: real arenas, no dev textures", step 1; art-director 2026-12-11)

Owner: "the level art needs to get better. its just dev textures". This section is the authority for plan steps 2-8;
where it differs from rows 4-10 or "Arena look" above, this section wins. Tech limits: L1-L8, H1, B3 in
[docs/tech/flintlock-flags.md](../tech/flintlock-flags.md).

### Texture sets (L3: ≤ 3 sets per arena at 1024, diffuse + normal; skirt diffuse-only 512)

All from Poly Haven (CC0), 1k JPG: `Diffuse` + `nor_gl` (OpenGL normal, what three.js expects; never `nor_dx`).
Roughness is a material constant (no Rough/ARM map). Ids and authors checked on api.polyhaven.com 2026-12-11.

| Arena | Set | Poly Haven id (authors) | Used on | Maps | Albedo grade |
|---|---|---|---|---|---|
| Old Fort | 1 floor | `cobblestone_floor_08` (Rob Tuytel) | all floors, roads in the skirt | repo diffuse (already graded grey) + **download `nor_gl` 1k** | mean value 0.46, saturation ≤ 0.04 (as shipped) |
| Old Fort | 2 dressed stone | `stone_brick_wall_001` (Dimitrios Savva, Rico Cilliers) | cliff faces, braziers | diffuse + nor_gl | grey: keep ≤ 25% of its colour (stoneShader rule), mean value 0.42 |
| Old Fort | skirt | `forest_ground_04` (Rob Tuytel, Rico Cilliers) | earth outside the walls | diffuse 512 only | keep 60% colour, mean value 0.36 |
| Quarry | 1 floor | `rocks_ground_01` (Rob Tuytel; step 5, replaced `rocky_gravel`) | all floors | diffuse + nor_gl | pale warm stone: saturation 0.13, hue 35, mean value 0.52, large patches flattened |
| Quarry | 2 rock | `quarry_wall` (Dimitrios Savva) | cliff faces, rock blocks, lips, rock steps, scatter, braziers, the shelf face | diffuse + nor_gl | the same pale warm grade as the gravel, mean value 0.50 |
| Quarry | skirt | `rock_ground` (Rob Tuytel) | the rim shelf top | diffuse 512 only | grey-beige broken rock, hue 35, saturation 0.11 (no grass), mean value 0.45 |

Set 3 stays empty in both arenas (headroom). Kenney kit pieces keep the shared castle colormap under stoneShader
(not counted as a set). Expected GPU: about 23 MB per arena (4 x 1024 maps with mips + one 512), inside 40.

### Repeat scale (41 units = 1 m; true world scale, never a multiple of the 64-unit tile)

A repeat equal to the tile (64) or a multiple of it draws a grid: that is the dev look the owner rejected.

| Set | World units per repeat | Why |
|---|---|---|
| `cobblestone_floor_08` | 82 (2.0 m sample) | stones about 6-8 units, well under a quarter tile |
| `stone_brick_wall_001` | 103 (2.5 m) | blocks about 20 units: three courses on a 64-unit cliff |
| `rocks_ground_01` | 82 (2.0 m) | stones 5-15 cm read as gravel and broken rock at the game camera |
| `quarry_wall` | 74 (1.8 m) | |
| `forest_ground_04` (skirt) | 129 (3.15 m) | |
| `rock_ground` (skirt) | 900 | the scan covers 1.5 m; 900 (3x the old skirt) makes its stones broken rock, turned 29 deg off the grid, plus a large-scale blend of its own blurred diffuse (no repeat grid at 32:9) |

- Floors: planar UV from world x/z, so the pattern runs on across tiles and levels with no seam.
- Cliff faces and walls: world-space UV (u along the face, v = world height), so a 64-unit face never stretches.
  Quarry: the rock's grain runs horizontal (cut stone). Old Fort: brick courses horizontal, a course line at the
  foot of every cliff (the "mortar line").
- Each level's floor is offset by a fixed amount (e.g. 0.37 of a repeat per level), so stacked levels don't line up.
- Rock pieces (blocks, lips, steps, scatter) and braziers: the artist re-UVs them by box projection at their set's
  scale above. The original `stone_fire_pit` textures are never shipped.

### Floor values and team readability (replaces the values in "Arena look")

Measured on the rendered game-camera frame (greyscale = Rec.709 luma of the sRGB image, mean over the floor pixels
of a level, players and effects masked out):

| Level | Old Fort | Quarry | Roughness |
|---|---|---|---|
| 0 (bottom) | 0.42 | 0.40 | Old Fort 0.9, Quarry 0.75 (damp) |
| 1 | 0.51 | 0.50 | 0.9 / 0.95 |
| 2 (top) | 0.60 | 0.60 | 0.9 / 0.95 |

- Why not the old 0.34/0.44/0.54: the Red cloak renders at about 0.31 grey and the Green at about 0.70. On a 0.34
  floor a Red Gunner vanishes in greyscale. **Rule: the mean grey of each team's dyed pixels differs from the floor
  under it by ≥ 0.10 on every level** (measured, not assumed). If a level fails, move the floor value, never the dye.
- Hue: Old Fort floors grey (saturation ≤ 0.06), Quarry warm pale stone (hue 30-40°, saturation 0.10-0.18).
- Per-level shade is the material colour (≤ 1.0) on a texture graded to the albedo above; the artist tunes it with
  the light rig to hit the rendered values. Level 2 never clips: no floor pixel brighter than 0.92 at p99.
- Cliff faces read darker than the top they drop from (Old Fort south faces in shade at late afternoon).
- Parapets (Old Fort) are lighter than the floor they sit on by ≥ 0.06; rock lips (Quarry) by ≥ 0.04.

### Braziers

`stone_fire_pit` geometry, decimated to ≤ 400 tris, re-UV'd by box projection, in the arena's stone set
(`stone_brick_wall_001` in Old Fort, `quarry_wall` in Quarry). The coals in the bowl are a second material slot only
if it stays inside L1; otherwise the coal glow is the pooled fire's emissive base. No light (L5).

### Review shots (every step from 3 on; local before deploy, then live)

Game camera, 1400x620 canvas, 6+ bots, both arenas:
1. Each flag room (2 per arena).
2. Mid-map, showing all three levels in one frame.
3. One cliff + ramp area.
4. The watcher camera at the arena edge (void until step 7, then the skirt join).
5. **Per level: a Red and a Green Gunner standing side by side on that level** (3 shots per arena), each in colour
   and a greyscale copy, with the measured floor mean and each team's dyed-pixel mean written on the report.
6. One close-up per new piece (wall, pillar, doorway, stairs, parapet, rock block, lip, rock step, brazier, banner,
   flag, skirt join).
7. Step 6 only, in motion: `scripts/art-motion.py`-style strips or GIFs at the game camera of the flag sway and the
   brazier fire (one full loop each, seam frames opened).
Plus `renderer.info` and the L1/L2 vitest numbers (B3).

### Done means (level art pass; checked on the review shots, then live)

L-1. Old Fort reads as a grey keep in late afternoon: cobble floors, dressed-stone cliffs with horizontal courses,
     crenellated kit walls, stone stairs, coping parapets. Nothing cartoony; no Kenney colour.
L-2. Quarry reads as a pale sunken quarry at midday haze: gravel floors, cut-rock cliffs with horizontal grain,
     rock blocks with broken tops, rock steps, a rock lip; no cobbles, no red-brown dirt look.
L-3. Rendered level means within ±0.05 of the table above, darkest at the bottom.
L-4. Red and Green each differ from every floor by ≥ 0.10 grey and read at a glance in greyscale on every level.
L-5. No tiling grid: no pattern repeat lines up with the tile grid or between stacked levels; no stretched or
     smeared texture on any cliff, wall or step face.
L-6. Merlons within ±25% of the kit's proportions; stairs visibly climb toward the upper level.
L-7. Braziers read as stone fire bowls in the arena's own stone, burning; flag sways slowly, never spins; the fire
     loop has no visible seam.
L-8. Beyond the edge: Old Fort earth with cobble roads out of the gates, Quarry a moss-patched rock shelf with a
     rock face down to the pit; no gap or void from the watcher camera.
L-9. Every temporary stand-in gone by step 7: grid lines, chevrons, box walls or ramps, railings, ring, disc.
L-10. /credits lists `stone_brick_wall_001`, `rocks_ground_01`, `quarry_wall`, `rocky_terrain`, `forest_ground_04`,
     `stone_fire_pit` with their authors and "Flintlock Flags" (and `cobblestone_floor_08` gets "Flintlock Flags").

### Step 2 review rulings (2026-12-11, 7baa1f9)

- Quarry gravel and rock: graded to mean-colour saturation 0.13 (the 0.10-0.18 band wins over "keep 35%").
- `quarry_wall` grain runs about -35° in the image: step 3 rotates the face UVs by the manifest's `grainDeg` so the
  grain runs level on every cliff and rock face (rotation keeps the tiling seamless).
- Watch in step 3: the graded `quarry_wall` diffuse is low in contrast (p99 0.60 at mean 0.50). If Quarry cliffs read
  as flat beige at the game camera, raise the diffuse contrast (not the mean) before step 5.
- For step 7 (skirt): `rocky_terrain` is saturated (0.42) next to the pale pit (0.13), and its slabs repeat visibly
  at 512. On the rendered frame, the rim reads as the same hill as the pit: saturation ≤ 0.25. The 4 side pieces each
  get a different UV rotation and offset, so no repeat is visible from the watcher camera.
- *Quarry rim rebuilt (artist, 2026-12-14, art-director FAIL on 3b8a0357: patio flagstones, grass, ~150 px repeat):*
  `rock_ground` (Rob Tuytel) graded to hue 35, saturation 0.11, mean 0.45; repeat 900 turned 29 deg off the arena grid
  (one turn for the 4 pieces, so they join without a seam) and a large-scale blend of its own mip-blurred diffuse
  (flintlockArenaView.ts `skirtMacro`, also on the Old Fort earth). Rendered at the game camera: shelf 0.38 / floor
  0.41 luma, both saturation 0.22. The shelf face is still not built (the shelf sits level with the wall tops, no face
  shows); when it is, it takes `rock_ground` too. Old Fort's dark strip at the wall foot is not done.

### Step 3 review rulings (2026-12-11, adc94a5)

- Team readability (L-4) is judged on the cloak dye, not the temporary team rings; it is measured again when the
  Art-redo cloak dye lands. The floor values stay as they are (measured 0.42/0.52 and 0.40/0.51/0.61).
- `stone_brick_wall_001` rendered warm tan under the late-afternoon sun. It must be regraded to neutral grey
  (albedo saturation ≤ 0.05, mean 0.42), so that rendered stone is at most 0.08 saturated, the same as the cobbles.
- The Quarry read as flat beige clay. Both `rocky_gravel` and `quarry_wall` keep their means and hue but get a
  contrast stretch (p1 about 0.25, p99 about 0.78). The Quarry floor and rock materials use `normalScale` 1.8.

### Step 3 fix round rulings (2026-12-11, d9f0756)

- Old Fort stone is accepted. The albedo is neutral (saturation 0.03). The 0.12-0.18 warmth on the rendered frame
  comes from the late-afternoon sun (`#ffe2bc`) and is intended. The "rendered ≤ 0.08" line above is withdrawn; the
  rule is albedo saturation ≤ 0.05 for stone and cobbles.
- Quarry rock is accepted: its grain now shows on blocks and cliffs.
- **Follow-up, step 5 (artist):** the Quarry floor still reads as smooth packed sand at the game camera, because the
  `rocky_gravel` grain averages out at that distance. Step 5 must make it read as gravel and broken rock. Swap
  set 1 for a coarser CC0 rock-strewn ground (Poly Haven, stones about 5-15 cm, same grade, mean and hue), or use a
  ≥ 2x repeat, either way with the step 5 scatter on top. Done means for this: the floor's rendered texture std is
  ≥ 0.045 (today 0.026), and pebbles are visible in the level close-ups.

### Step 4 review rulings (2026-12-11, e6ff576)

- `wall-doorway` is dropped, which is accepted: gaps end in pillars and read as openings.
- Gunners on stairs: the drawn character follows the stair surface. On a ramp tile its draw y comes from the
  position along the ramp's up direction, from the bottom tread to the top. This is draw-only: server height,
  `rayGround` and aim are untouched. A Gunner floating or sunk by up to half a level is a FAIL (no floating, README).
- The Kenney wall's arrow slits are holes. On faces in shade they show bright sky or lit stone through them, as
  white dashes. The slits must be closed (backed by the wall body), so nothing shows through any face.
- Wall faces in shade read as flat blue-black at the game camera. Shaded faces must have a mean ≥ 0.20 with the
  stone grain visible, raised by the hemisphere fill (still 2 lights), not by emissive. Lit and shade still split.

### Step 4 fix round rulings (2026-12-11, 2af181e)

- Accepted: Gunners now stand on the stairs, the slits are removed with every face solid, and shaded faces are at
  0.24 to 0.25.
- **Follow-up, step 7 (light pass with the skirt):** shaded faces still read cool slate with faint grain. Warm the
  hemisphere ground colour or lower the sky's blue, so that shaded stone is neutral grey (rendered saturation ≤ 0.06,
  never bluer than the lit stone is warm) and the block joints can be seen at the game camera.
- **Motion check:** a Gunner running up and down one stair flight is filmed live at the game camera. It must climb
  smoothly with no pop at the flight's ends and no sinking into the treads. This goes to the owner for the motion
  check.

### Step 5 review rulings (2026-12-12, a482016)

- Accepted:
  - The `rocks_ground_01` floor reads as gravel and broken rock (std 0.08-0.09).
  - The rock lips are jagged and lighter than the floor.
  - The 4-tread rock steps have Gunners on the treads.
  - The cliffs show quarry_wall grain.
  - No box walls, ramps or railings are left. Red and Green both read on all three levels in greyscale.
- **Block tops and the outer rim:** at the game camera they show a patchwork of square light and dark patches.
  Each facet picks its own box-projection axis and is flat-shaded, so it reads as voxels, not broken rock.
  - Up-facing facets (normal.y > 0.5) take one top-down projection, so the texture runs across the whole top.
  - The broken top gets smoothed normals (shared vertices, or an angle-weighted normal) inside the top.
  - Hard edges stay only where the top meets the sides.
  - The scatter rocks on the rim get the same treatment.
- Review reports from now on measure each team's dyed-pixel grey per level (the L-4 rule). Step 5's report has none.

### Step 5 fix round rulings (2026-12-12, 736e13b)

- Accepted: block tops, rim, lips and scatter use one top-down projection with smooth tops, and the patchwork is gone.
- **Follow-up, step 7 (Quarry floor values, L-4):** the measured dyed-pixel grey is Red 0.16-0.18 and Green
  0.57-0.58 in the Quarry. Green sits within 0.06 of level 1 (0.51) and 0 of level 2 (0.57), so it fails the
  ≥ 0.10 rule. The rule moves the floors, not the dye.
  - New Quarry targets: **0.34 / 0.45 / 0.70** (level 0 damp, level 2 sunlit pale rock, p99 ≤ 0.92).
  - Every floor must sit outside 0.47-0.68 and be ≥ 0.28.
  - Old Fort passes (Red 0.18-0.22, Green 0.63-0.65 against 0.42/0.53) and keeps its values.

### Step 7 review rulings (2026-12-14, 0bc3b1cf)

- Accepted:
  - The skirt and the Quarry shelf: no sky in the spawn frames, no gap at the edge, and land that doesn't compete
    with the arena.
  - The single 29° skirt turn with a large-scale blend, instead of a different turn per piece.
  - Quarry floors 0.35 / 0.42 / 0.70 (level 1 kept at 0.42 so Green stays 0.16 clear).
  - Quarry skirt saturation 0.23.
- Quarry shaded rock at saturation 0.22 is accepted. The Quarry is warm pale rock by design, and the "neutral shade"
  rule (step 4 follow-up) is for Old Fort's grey stone only. Shaded faces must still never be bluer than the lit
  ones.
- **Old Fort floors regressed to 0.38 / 0.44.** Level 1 is outside the 0.51 ± 0.05 target, and the two levels are
  only 0.06 apart. Restore them to level 0 0.40-0.44 and level 1 0.50-0.52 (Green renders 0.62-0.64, so level 1
  stays ≤ 0.52). Raise the floor material shade, not the light, so the warmed ground light and the neutral shaded
  stone stay as they are.

### What stays temporary in this pass

Steps 3-4: Quarry box walls, ramps and railings (until step 5); steps 3-5: base ring and disc (until step 6);
steps 3-6: the void beyond the edge (until step 7). Reviews do not fail these before their step.

#### Step 7 fix round 1 ruling (230b48d1, 2026-12-14): PASS
- Old Fort floors 0.42 / 0.51 (edge spawns 0.41-0.42 / 0.51), via the material shade. The light stays #74561e and the shaded stone stays neutral.
- Red to level 0 is at least 0.18. Green to level 1 is at least 0.11. The two levels read apart in the grey midmap.
- No regressions: no sky or edge gap in the spawn frames, the skirt stays quiet, braziers, banners and flags read. B3: 31 calls, 87.8k tris, 47.3 ms.

#### Steps 6+7 live ruling (tag eedd01983cac, 2026-12-14): PASS (pending owner motion check)
- Live matches the local passes. Flag rooms show wool banners, braziers and the flag on a wooden pole, with no ring or disc. Carried cloth hangs off the back in team dye. Skirt and edge are quiet with no void. Old Fort levels read a step apart in grey. Team dye reads on both floors.
- The ring around a respawned Gunner is the approved spawn-grace marker, not a base ring. It comes from the owner feedback "need grace period after respawning" (plan section "Owner feedback: shop, keys, armory, spawn grace", step 5, cb2a9484): a bright ring with a countdown arc that ends with the grace, plus "Protected n" in the HUD left panel. It stays. Only the always-on base and per-player team rings were banned.

## Weapon and gadget pictures (feedback 3e65ed4f, plan 2026-12-28 step 5; art-director, mode=brief)

> Plan: [docs/arcade/flintlock-flags.md](../arcade/flintlock-flags.md), index of 2026-12-28, step 5 (labels: step 3).
> Shared rules: [arcade-shop.md](arcade-shop.md) (icons are renders, one light rig). Owner: "weapon icons aren't
> intuitive. they should probably be labeled better too".

**Goal.** A new player glances at a tile and knows which gun or gadget it is and which key uses it. No emoji is left in
this game's action bar, inventory or popovers.

### What a test render at real size showed (2026-12-28, the approved models in the real 70 px tile)
- **A tile has 49 px under its hotkey row.** A one-line name leaves about 36 px for the picture; a two-line name ("Blunder-
  buss", "Healing tonic") leaves about 25 px and the text runs over the picture. So every tile name is one line.
- A gun drawn in a 36 x 36 box is a thin dark stick. In a wide 52 x 36 box it is about 1.4 times larger and reads as a gun.
- The blunderbuss's black iron disappears into the dark stone, and from straight side-on its bell looks like a plain
  barrel. Turned towards the viewer, the dark round mouth is what says "blunderbuss".
- `barrel.glb` (`barrel_03`) is a **blue ribbed steel drum**. It cannot be the keg picture, whatever the tint.
- `tar-pot.glb` as it is reads as a cream cooking pot, not tar. The bare pavise reads as a pale board.

### The pictures
Twelve frames in one atlas, `public/sprites/capture-the-flag/shop.json` + `shop-<hash>.png`. The nine item keys, plus `jump`,
`supplies` and `armory`, because those three tiles sit beside the gun and still show a kangaroo, a trolley and a toy gun.

| Key | Subject | Told apart by |
|---|---|---|
| `musket` | very long thin barrel, slim full-length walnut stock, small brass spyglass on top | the longest and thinnest; the spyglass bump |
| `blunderbuss` | the approved gun, bell mouth facing the viewer | short, one wide flared bell with a dark mouth |
| `volley` | seven barrels in a round bundle, two iron bands, a brass hand crank on the side | a thick bundle with many holes; the crank |
| `mortar` | hand mortar: the same stock with a very short, very fat iron cup | a stubby tube as wide as the stock is tall, one huge hole |
| `bomb` | black iron ball, rope fuse with a small orange spark | round and black, spark on top |
| `tar` | squat clay pot, tarred cloth tied over the mouth, glossy black tar running down the sides | a pot with black drips |
| `keg` | small **wooden** barrel with staves, two rope bands, a lit fuse from the top | wood, upright, fuse |
| `mantlet` | the pavise three-quarter: brown weathered planks, two iron bands, rear prop leg visible | a wide standing wall |
| `tonic` | corked round flask, moss-green liquid (`#4f7d3c`), leather sling | the only glass, the only green |
| `jump` | one worn leather boot in the air, side view, a little dust below | a boot |
| `supplies` | open leather satchel with a fuse and a cork showing | a bag |
| `armory` | musket and blunderbuss crossed | an X of two guns |

- Tonic is green because red, blue and yellow flasks already mean Fury, Ward and Haste on the map.
- No text, badge, arrow, target or glow in any picture. Light comes only from the two fuse sparks.

### Camera, light, size
- **Guns:** muzzle upper right, butt lower left, tilted 25-30 degrees, the muzzle turned about 30 degrees towards the
  viewer so its opening shows. Same camera for all four. Frame **160 x 112** (drawn 52 x 36 in the bar, about 60 x 42 in the
  popovers); the gun spans 95 % of the width. Real length order kept: musket, volley, blunderbuss, mortar. The mortar and blunderbuss
  may be drawn up to 1.3 times larger so they are not specks.
- **Thicken for size:** barrels no thinner than 9 px in the 160 px frame (3 px in the bar); bell mouth at least 34 px across;
  volley bundle at least 30 px; mortar cup at least 44 px. Exaggerate the picture model only, never the gun in a Gunner's hands.
- **Everything else:** 160 x 160, three-quarter view 20-25 degrees above, subject 85 % of the frame (the bar shows it at 36 px;
  the usual 70 % is too small here).
- **Light:** the `tools/shop-bake` rig: warm key upper left, cool fill, strong rim. Iron is **worn steel-grey**
  (mean brightness of barrel pixels at least 105 of 255), not black. Walnut mid-brown, brass only on spyglass and crank.
- **Materials:** matte and used. Wood 0.6-0.8 roughness, iron 0.4-0.55 with scratches, clay 0.9, tar 0.15, glass 0.1. No chrome,
  no outlines, no cel shading.
- Transparent, no backdrop, no halo. Atlas at most 1024 x 1024 and 256 KB. Baked offline by a committed script
  (`arcade-frontend/tools/flintlock-icon-bake`, run through `scripts/harness.sh`); no WebGL in the game for icons.

### Sources and credits
- **Guns: one family built on the approved blunderbuss** (Luka92, CC-BY 4.0; changes allowed with credit): keep its stock
  and lock, build the musket, volley and mortar barrels for it. Same wood, same iron, no new licence. A Sketchfab search on
  2026-12-28 found no usable volley gun or hand mortar. If the stretched musket looks wrong: "Flintlock Musket (no hands)" by
  Andywoodhead (CC-BY 4.0, 2020, https://sketchfab.com/3d-models/534ede346b2d46c18804260e0799631a), regraded to match.
- Save the three new guns as models with the four `longGuns.ts` anchors (`grip`, `support`, `muzzle`, `butt`). They are the
  start of the "every Gunner holds the blunderbuss" fix; putting them in hands is not part of this step.
- **Keg:** Poly Haven `wine_barrel_01` (James Ray Cock, CC0), stood upright; rope and fuse made by the artist.
- **Tar:** `ceramic_pot` (Aron Lyczek, CC0) + tar and cloth by the artist. **Mantlet:** `weathered_planks` (Dario Barresi, Dimitrios
  Savva, CC0) on the game's `paviseGeometry()`. **Tonic:** the game's `flaskGeometry()` + `brown_leather` (Poly Haven, CC0).
  **Bomb, boot, satchel:** artist-built with Poly Haven / ambientCG CC0 textures. No Kenney, no Mixamo, no icon packs, no AI images.
- `public/sprites/capture-the-flag/CREDITS.txt` names every source, author, licence and what was changed. `creditsData.ts`: add
  the pictures to the Luka92, `ceramic_pot` and `weathered_planks` entries, add `wine_barrel_01` and any new texture.

### Names and keys (step 3 builds this; step 5 is reviewed with it)
- **Bar tiles (70 px):** hotkey top left, picture, one-line name. Names: Musket, Blunderbuss (10 px, -0.3 px spacing: 57 of the 58 px),
  Volley, Mortar, Bomb, Tonic, Tar, Mantlet, Keg, Jump, Supplies, Armory. Count (`x2`) stays top right.
- **Gun tile:** top right shows the gun's range in one word while it is ready (far, close, mid, lob); the reload countdown
  takes that corner while reloading. The role text ("Rapid fire: mid", 76 px wide) does not fit a 70 px tile.
- **Popover cells, both Supplies and Armory: 96 x 96 px**, for this game only. Top row: key left, price right. Then the
  picture, the full name (11 px), and one short line (10 px): the server's `role` for guns; for gadgets "Thrown blast",
  "Heals you", "Slows them", "Blocks shots", "Timed blast". Names show **without hovering**. Owned count: a small `x2` at the
  picture's lower right. Four cells take 430 px and five 532 px, so both fit at 1280 x 720.
- An empty gadget cell stays blank, as today.

### Review images
1. The live bar at 1280 x 720 and 1920 x 1080, all five gadgets owned, once per gun in hand (four shots).
2. Both popovers open at 1280 x 720: one item hovered, one too expensive, one gun held.
3. All twelve pictures at bar size on the tile stone, in colour, greyscale and as solid black outlines.
4. The atlas at 2x on black and on mid-grey.

### Done means
1. Twelve pictures from the table; no emoji left in the bar or either popover.
2. The four guns are told apart as solid black outlines at 52 x 36: long and thin, flared bell, bundle with crank, stubby cup.
3. The five gadgets are told apart in greyscale at 36 px; the keg is wood, not a steel drum; the tar pot shows black tar.
4. Gun iron stands out from the tile stone at bar size; no gun melts into the background.
5. One set: same light, same camera per group, same wood and iron. Realistic and worn, not toy-like, no text or outlines.
6. In the bar no picture touches its hotkey, count or name, and every name is one line.
7. Both popovers show key, price, picture, name and purpose for every item without hovering.
8. Pictures appear in the gun tile, the gadget cells and both popovers from the one atlas; bar height and canvas size unchanged.
9. Clean edges on the stone. Atlas within 1024 x 1024 and 256 KB; bake script committed.
10. Credits file and /credits complete; no Mixamo file in git.

### What stays temporary
- Gunners still hold the blunderbuss whatever the picture shows; the barrels and kegs on the map still use `barrel_03`, a steel
  drum tinted brown. Next art step: `wine_barrel_01` on the map too, then the three new guns in hands.
- Top-bar emoji (coins, flag, clock, swords, flame) are the shared HUD's and not part of this step.
