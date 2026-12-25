# Shroom World: art brief

Owner direction so far: psychedelic, "it's about doing drugs" (drifting rainbow patchwork void, dark glittering
purple paths with a raised glowing edge, giant spotted mushrooms, carnival jesters; `shroomTheme.ts`). Creatures and
heroes are Menagerie models (`SHROOM_ROSTER`, `modelLayer.ts`). Levels: linear road with checkpoint bands, hazards in
the order mutants -> archers -> troll flails -> necromancers -> fire dragon (plan step 7,
[escape-games.md](../arcade/escape-games.md#shroom-world-brief-linear-maps--race-checkpoints-plan-step-7-game-designer-2026-12-10)).

## Step 10: ground damage instead of rings (plan docs/feedback-2026-12-08.md step 10, tech D4; 2026-12-10)

Owner, 2026-12-08: "the circle showing the hit box for the archers looks terrible. it feels like a debug feature. In
general, the ground should look like it's been hit before. if its by an archer, there might be a few arrows and some
holes in the ground. If it's a grenade then it should look blown up. make it fit the art style".

### What goes (Shroom World only; Ice Shenanigans and Polar Pickup keep their look in this step)

- `escape.ts` boom hazards: the dashed reach ring (`e.r`), the dashed red aim line, the orange `boom` event ring,
  the 2D radial fire fallback once the 3D layer is up, and the red post marker once the model is loaded.
- The red ellipse drawn under every enemy ("nothing invisible kills", from before enemies were models): in Shroom
  World every enemy is a visible Menagerie model, so it goes. Troll flail chains stay (they are real chains).
- **Puffball (confirmed):** Shroom World has no live puffball hazard now (the server's `boom` = archer volley or
  dragon; `shroomTheme.puffball()` is not drawn anywhere). The rule for it, if it returns: the puffball itself is the
  tell (swells, reddens, leaks a spore haze), the blast is a spore cloud, and it leaves a spore-dust stain; no ring.
  Game-dev may delete `puffball()` or keep it ring-free.
- "Grenade" in the owner's words = the dragon's fire blast (the only explosive hazard in Shroom World).
- Out of scope (UI feedback, not hit boxes; backlog): click/target pulse, revive/boost/teleport pulses, team rings at
  hero feet.

### The tell before impact (in-world, still readable: the game-designer's margins assume you can see it)

- **Archer:** the archer model turns to the spot, draws and holds aim for the whole fuse (bow raised along the line
  to the target). In the last ~0.5 s a soft, dark falling shadow grows on the landing spot (no stroke, no dash, no
  red, gradient edge; it may be round because a shadow is). The spot is usually already marked by old arrows and
  holes from earlier volleys: the damage itself shows where it lands.
- **Dragon:** rears and its throat/mouth glows for the fuse; the target ground heats up: a dull orange glow spreading
  from the centre out to the blast radius, with rising heat shimmer or smoke wisps and a few embers. Soft edge,
  never a drawn outline. The blast is the existing Tower Defense flame jet (`breathFx`) plus a short fire/dust burst.
  The jet leaves the dragon's mouth (it flies: the real upper-teeth bone, else altitude + head offset), angled down
  onto the spot and turned to face the camera; it runs from late in the wind-up (fuse 0.85) through the whole blast
  (~0.55 s), reaches the spot as the blast starts (only then the hot core, ground fire and crater flash), and on
  stopping pulls back into the mouth, opaque orange, gone below 0.3 power: never a pale see-through streak
  (art-director FAIL on live L5, 2026-12-14; Castle Squabble's level breath gets the same fade).
- Blast area = the server's `radius` (archer 0.7 tiles, dragon 1.4 tiles): the heat glow and the crater fill that
  size so the hit area stays honest.

### Marks left on the ground (decals)

| Hazard | Mark | Look | Size (T = one tile) |
|---|---|---|---|
| Archer, per shot | arrow stuck in the ground + small hole | the Effects-page arrow (`makeArrow` in matchmaker-frontend `menagerieProps.ts`, same shaft/steel head/red fletching), shared into arcade-frontend; stands at 30-60 deg, tilted back toward the archer, 1/3 to 2/3 of the shaft buried; a small dark puncture with a lip of kicked-up path grit at its foot; hits that miss the arrow leave only a hole | visible shaft ~0.35 T (about 1/3 of a hero's height); hole 0.08-0.12 T |
| Dragon, per blast | crater + scorch | shallow bowl with a raised, broken rim of churned path material; charcoal-black centre with a deep purple undertone (path `#3a1552`), soot streaks reaching out irregularly; for the first ~3 s the centre and cracks glow ember orange-magenta and smoke, then cool to char | scorch fills ~1.2x radius (~1.7 T), crater bowl ~0.6x radius; irregular outline, never a clean circle |

- Archer volleys land on spots scattered inside the 0.7-tile radius, so a busy spot collects "a few arrows and some
  holes" in a loose cluster, not a stack on one point.
- Materials: matte (roughness ~0.85-0.95), dry, no wet sheen; the arrow as on the Effects page (wood shaft
  roughness 0.7, steel head 0.35/metal 0.8). Path glitter may sparkle in crater rims; charred centres don't glitter.
- Palette: tint marks from the path and `shroomTheme.ts` colours (dark purple base, PATCH colours only in the ember
  glow and spore stains, which may follow `tripHue`); no greys or browns that read as a realistic battlefield photo,
  no blood or gore of any kind.
- Lifetime: arrows and holes ~45 s, craters ~60 s, then fade out over ~2 s; cap 150 live marks per client, oldest
  fade first (D4). Marks never sit on a checkpoint band (bands are safe; hazards can't reach them anyway).
- Draw order: holes/craters/scorch on the ground under everything (2D ground pass right after the path, or a ground
  plane in the 3D layer); stuck arrows in the 3D model layer so heroes walk in front of and behind them correctly.
  Pooled sprites from one atlas, or one InstancedMesh per mark type (D4).

### Sources

- Arrow: our own Effects-page arrow (code-built, no external source).
- Holes, craters, scorch: code-drawn (canvas/noise) sprites, or masked from CC0 photo-scanned soil/ash textures
  (Poly Haven, ambientCG) graded into the palette above; any CC0 texture used is credited on /credits and in
  docs/art/README.md. No Kenney decals, no stock "explosion" clip art.

### Done means (checked on game-camera renders and on the live game)

1. Game-camera shot of an archer spot after ~60 s of play (L2 Jester Alley): 2-6 arrows stuck at varied angles plus
   small holes, loosely clustered; no ring, dashed line or red marker anywhere.
2. Arrows read as the Effects-page arrow at game camera (shaft and steel head visible), lean back toward the archer,
   and none float above or sink fully into the path. (Red fletching retired 2026-12-14: see "Step 8: real arrows".)
3. Archer tell: the shot just before release shows the archer drawn and aimed at the spot and a soft falling shadow
   on it; a player can tell where it will land without any UI shape.
4. Dragon spot after ~60 s (L5 Peak Experience): at least one fresh crater (ember glow, smoke) and one cooled one
   (char, broken rim); outline irregular; it looks blown up, not like a drawn disc.
5. Dragon tell: the ground heat glow spreads to the blast radius before the flame jet; soft edge, no outline.
6. Marks fit the trip: dark purple char and PATCH-coloured embers/spores on the glittering path, not grey-brown
   realism; no blood or gore.
7. No flat circles left for Shroom World hazards or enemies (red enemy ellipses gone); flail chains still drawn.
8. Marks fade after their lifetime; a 3-minute run never shows more than 150 (perf numbers belong to the cto/verifier).
9. Credits updated for any CC0 texture used; nothing Kenney or unlicensed added.

### Stays temporary

- Hero team rings, click/revive/boost pulses (UI feedback; a later step may turn them in-world too).

### Review 2026-12-10 (9b6143f): PASS. Carry to the next art step

- Dragon rear: the dragon only hovers during the fuse; it needs a rear/inhale clip (head up, wings spread) so the
  tell reads from the model too, not only from the ground glow and throat sprite.
- Holes read as black pepper dots at game camera. Keep 0.08-0.12 T, but give each a lighter grit lip (path `#5a2a78`
  ring of specks) so it reads as a puncture, not debris.
- Craters: the raised, broken rim is not visible yet; add a thin lighter churned edge on part of the bowl.

### Live review 2026-12-11 (716355e, arcade.loki-console.com): PASS

1-2 PASS: 3 arrows + holes clustered at the L2 archer spot; shaft, head, red fletching read; leaning, none floating.
3 PASS: archer drawn and aimed before release; ground shadow is faint but the pose carries the tell.
4-6 PASS: fresh crater (flame, embers, glow) and cooled purple char with cracks; irregular, no disc; heat glow soft.
7 PASS: no flat hazard/enemy circles in Shroom World (only the hero ring, which stays temporary). 8-9 PASS (verifier perf; credits unchanged, no Kenney added).
Next step (not this brief): Polar Pickup and Ice Shenanigans still draw red hazard rings under seals/snowballs; give them the same in-world treatment.

## Performance note (2026-12-13, feedback 2be34deb)
The patchwork no longer hue-rotates the whole screen with a canvas filter each frame: the blurred base tile is baked
into 36 hue-rotated tiles (10 deg apart, the CSS hue-rotate matrix), and neighbouring tiles crossfade, so the drift and
colour turn look the same. Giant mushrooms are cached sprites (one per size and colour) of the same vector painting.
Any change to the patchwork or mushroom look goes into `patchworkTile` / `paintGiantShroom` (shroomTheme.ts).


## Hero idle breathing (feedback 8307bee6, plan docs/feedback-2026-12-13.md step 3, fix 2; 2026-12-14)

Review of step 3 (da3a1448 + fa8d23be): the four heroes stand frozen in idle at the game camera. Frames at
4.40/4.90/5.17/5.40 s match pixel for pixel, so the player sees no breathing or weight shift. The idle clips exist
(`menagerieModelClips.json`: swordsman = Paladin, knight = Knight, pirate = Gunslinger, ganfaul = Wizard). Their
motion is too small to read at ~46 px tall. The run-to-idle handover (run in place for ~0.3 s after a stop) is a
game-dev fix in parallel and not part of this brief.

**Scope:** the `idle` clip of these four models, in the Menagerie GLB and the game LOD. These heroes are also used in
Ice Shenanigans and Polar Pickup (`iceMonstersLogic.ts`), so the new idle shows up there too. That is intended:
one idle per hero.

### Direction

- **Realistic, not cartoony.** This is a person standing, breathing and settling their weight while waiting. No
  bounce, no squash, no bob in time with music, no fidgeting gestures (head scratch, sword twirl) that would steal
  attention mid-game. It is played big enough to read at 46 px (1 px is about 4 cm), not exaggerated beyond that.
- **Breath:** chest and shoulders rise and fall on a 3-4 s cycle. The shoulder line lifts 3-4 cm (Spine1/Spine2
  about 3-4 deg extension, shoulders/clavicles about 5-6 deg), with the head following a little behind (no stiff neck).
  The arms hang from the shoulders and swing slightly with the rise; any held prop (sword, gun, staff) rides with
  the hand, so it never floats or stays still while the hand moves.
- **Weight shift:** a slow side-to-side hip sway on a 6-8 s cycle (not a multiple of the breath, so the loop doesn't
  look machine-perfect). Hips travel 4-6 cm sideways, with a 2-3 deg counter-tilt of the hips and an opposite small
  spine/shoulder counter-lean. The weight-bearing leg straightens, the other knee softens.
- **Feet planted:** no foot moves on the ground. The sway comes from the hips and knees, with the feet pinned (IK or
  per-frame compensation). The `art-pose.mjs --motion` floor and planted-foot checks must pass, and no foot may drift
  more than 1 cm.
- **Loop:** the loop length is a common multiple of the two cycles (for example 24 s = 6 x 4 s breaths and 3 x 8 s
  sways), or the two layers are separate looping tracks. Either way the seam is invisible: the last frame of the loop
  matches the first within 0.5 deg / 0.5 cm.
- **Per character** (same amplitude, own feel): the Paladin is steady and squared with the sword hand low. The Knight
  is heavy in armour (smaller shoulder lift, more hip). The Gunslinger is loose and relaxed, with the gun hanging at
  his side. The Wizard leans a little on his staff, which moves with his hand.
- **Precedent:** the werewolf idle (README "breathing added on Spine1/Spine2 (1.5 deg) and the shoulders (3 deg)")
  shows the same technique: rotation tracks added on top of the Mixamo idle at build time. Here the amplitudes are
  about twice that, because the heroes are seen smaller.

### Sources

The existing Mixamo idle of each hero (private S3, never in git), with breath and sway added as rotation tracks at
build time. Alternatively, a better Mixamo idle that already has a visible weight shift (for example "Breathing
Idle" or "Idle" with a weight shift), followed by the same check. Nothing new to credit unless a non-Mixamo source
comes in.

### Done means (in this order)

1. **Menagerie:** each of the four heroes is live in the Menagerie with a `review:` flag ("idle: breathing + weight
   shift"). `scripts/art-motion.py <id>` recordings show the chest and shoulders rising and falling and the hips
   swaying in every view, including the game camera. The art-director judges the strips and frames: in the game-camera
   view, at least 1-2 px of shoulder rise and 1-2 px of hip sway are visible between the frames at the top and bottom
   of a cycle.
2. **Feet:** no foot slides or lifts in idle (planted-foot check passes, <= 1 cm drift). No prop floats or stays
   still while the hand holding it moves. No mesh stretching at the shoulders or hips.
3. **Loop seam:** no pop at the loop point (last frame against first). The motion doesn't look metronomic: breath
   and sway aren't locked in step.
4. **Still realistic:** no bounce, squash or cartoon fidget; it reads as a person waiting, not dancing.
5. **Owner motion check:** the owner watches the four heroes' idle in the Menagerie (GIF paths listed) and OKs them.
   Then the `review:` flag comes off.
6. **In game:** a Shroom World recording at the game camera with the name labels hidden. A player can see each
   standing hero breathe and shift weight. Run -> idle -> run handovers (game-dev's fix) show no pop. Ice
   Shenanigans heroes idle look right too.

### Open note (not part of this fix)

- The Gunslinger (Void Pirate) barely reads against the dark purple path at the game camera: thin, dark clothes on
  `#3a1552`. A later step should give him a readable silhouette (a lighter coat or rim, colour from his model, not a UI
  outline). Brief that separately.

## Step 7: checkpoint bands in Shroom style, forward chevrons, one-way lip (feedback a1d7bbb0, b68f28d6; 2026-12-14)

Plan docs/feedback-2026-12-13.md step 7 (art-director A1/A2, CTO SW14); the one-way rule itself is step 10.
Owner/players: checkpoints are brick paving with a green flag. That looks like another game and doesn't show which way is forward.
Owner answer b68f28d6 (A): checkpoints are one-way, so once you cross one the way back is closed.

### What changes

- `C` tiles in Shroom World (`theme === THEMES.sugar`) get a new band look baked in `bakeTiles` (escape.ts). That
  covers the full-tile path and, if Shroom World ever draws through `markersOnly` over the 3D board, that path too:
  there the band draws on a transparent background, with the same chevrons and lip and no paving fill.
- Bake into the current pipeline (steps 1b/1c): the tiles picture is drawn on the game's 2D ground canvas (layer 1
  in escapeLayers.ts) under the trip matrix. The band moves with the sway like the path does. Nothing is drawn
  per frame except the existing tiles `drawImage` and an optional animated chevron pulse (see the budget below).
- The brick paving, mortar, lit brick tops and the flag go, for Shroom World only. Ice Shenanigans and Polar Pickup keep
  their current markers in this step. No grey-white carved "M" stone anywhere in Shroom World.

### The look

- **Surface (safe at a glance):** a mat of glowing mycelium over spore stone, running edge to edge across the road
  and filling every `C` tile. The base is the path purple (`#3a1552`), lifted about 15% lighter so the band reads as
  a different, calmer surface. Over it lies a dense web of fine pale lilac-white threads (`#e9dcff`, 1-2 u wide,
  branching, irregular), dotted with small cool-glowing spore beads. The beads use cool PATCH hues only (`#3ddc84`
  green, `#2f80ff` blue, `#a64dff` violet), never the warm hazard hues (`#ff3b3b`, `#ff9f1c`): warm means
  fire and danger in this game, and cool means safe.
- **Lighting and finish:** matte (roughness about 0.8 if any lit material is used). The glow is soft bioluminescence
  (a soft halo around the threads and beads), not neon tubes or flat UI fills. The path glitter stops at the band
  edge: the band is calm where the path sparkles.
- **Edges:** where the band meets a wall (`#`), it tucks under the path's raised glowing edge (no gap, no overlap
  seam). Where it meets the path, the threads fray 0.1-0.2 T out onto the path, so the boundary is organic and not a
  ruler line. That fray is on the forward (far) side only. The back side is the lip below.
- **Forward chevrons:** one chevron per road tile across the band, pointing in the band's forward direction, about
  0.6 T wide and 0.35 T deep with a 0.08-0.1 T stroke. They are grown from the same mycelium: brighter, denser
  threads (`#f4ecff` core with a teal `#3ddc84` halo), slightly ragged, not vector-clean UI arrows. Several bands in a
  row (a band 2+ tiles deep) get a chevron row per tile depth, so the direction reads from anywhere on the band.
  Every chevron in a band points the same way.
- **One-way lip on the near (backward) edge:** a raised ridge of spore stone and matted mycelium along the whole near
  edge, edge to edge, about 0.15-0.2 T deep. Its top face is lighter (`#5a2a78` plus threads). On its backward face
  (towards where you came from) is a darker drop face with a soft cast shadow, like the path's raised edge. From
  behind it reads as a kerb you step up over; from on the band it reads as the closed edge behind you. It is the same
  for every player (no per-player overlay; the server's clamp in step 10 does the blocking).
- **Forward direction source:** use the same forward normal step 10 computes from the route order (one shared pure
  function, for example `bandForward(lvl)`). Until that lands, take it from the road's distance to `E` (forward is
  where the distance to the exit drops). Chevrons, lip side and respawn facing all use this single source, so they
  never disagree.
- **Respawn faces forward** (game-dev, step 10): a hero respawning on a band starts facing the chevrons.

### Animation and budget

Static is fine. If anything moves, make it one slow pulse of brightness travelling forward along the chevrons (2-3 s
period, alpha about 0.15 at most), drawn from one pre-baked sprite. It must cost at most 0.3 ms a frame and allocate
nothing per frame (SW14). No particles, rings or extra indicators (owner rule: none unrequested).

### Sources

Code-drawn (canvas noise, branching threads), or a CC0 moss, lichen or fungal-ground texture (ambientCG, Poly Haven)
graded into the palette above and baked once. Any texture used gets a line on /credits and in docs/art/README.md. No
Kenney, no stock arrow clip art.

### Done means (game-camera renders of L1 and L5, then live)

1. Each checkpoint is a band edge to edge across the road, in the mycelium and spore-stone look above. No brick, no
   mortar, no green flag, no grey-white stone.
2. Safe at a glance: in a still from the game camera, a player can point to the band without being told. It is
   calmer and cooler-glowing than the glittering path and uses no warm hazard colours.
3. Chevrons point along the route (checked against the exit direction on every band of L1 and L5). They read at the
   game camera and look grown, not like pasted UI arrows.
4. The raised lip is on the near (back) edge of every band and reads as a closed edge behind you once you stand on
   the band; the frayed edge is on the forward side.
5. Band edges meet the walls' glowing edge without gaps or seams. The band sways with the path under the trip, with
   no swimming or offset against the road.
6. Hues are path purple plus cool PATCH hues only; nothing realistic grey-brown.
7. Any animation is a slow forward pulse within 0.3 ms a frame (cto/verifier number). There are no particles or rings.
8. In game: a hero respawning on a band faces the chevrons (step 10 recording).
9. Credits updated for any CC0 texture used. Play area stays clear: no text or labels drawn on the band (the
   "Checkpoint k/n: no way back" message stays in the HUD hint row).

## Step 8: real arrows (feedback f541174a, 5e70a20e; 2026-12-14)

Plan docs/feedback-2026-12-13.md step 8 (art-director A3-A5, CTO SW18/SW19). The players' complaints:
- "Archer shoots real arrows, not lasers". The "laser" is the 140 ms tracer in `shroomHazards.ts`: a pale stroke from
  bow to spot plus a flash at the bow.
- "Spent arrows no longer look like flags". Stuck arrows show a long shaft with bright red vanes, which reads as a
  pennant on a pole.

### Work split

- **Artist (model):** `makeArrow` in `arcade-frontend/src/art/arrowProp.ts` and its shared twin
  `matchmaker-frontend/src/pages/menagerieProps.ts`, which `scripts/tests/test_shared_art.sh` keeps identical. The
  change carries to the Effects page and the Menagerie archer too: one arrow everywhere. The artist also sets the
  stuck-arrow pose numbers (`tilt`, `bury`, scale) in groundMarksLogic.
- **Game-dev (flight):** the flight from bow to spot, pooling (StuckArrows' instanced parts or one pooled
  InstancedMesh, at most 32 in flight, no per-frame allocation), sync with the archer's `shoot` clip, the handover
  from flying to stuck, and deleting the tracer stroke and bow flash.

### One arrow model, natural fletching

- Same arrow for flight and stuck: wooden shaft (`#a07a4e`, roughness 0.7), steel head (roughness 0.35, metal 0.8),
  three vanes.
- **Fletching:** natural feather, drab grey-brown (`#8a7a66`) with 2-3 darker bars (`#4a3f35`), barred like a
  turkey or goose feather, roughness 0.9. Vanes are about half the current size (about 0.05 m long x 0.009 m tall
  instead of 0.1 x 0.018) and slightly swept back (trailing edge lower), not rectangles. No red, no solid bright
  colour.
- At most 300 tris for the whole arrow (currently about 30; keep it low).
- In game the arrow keeps `THICK` (fattened across so the shaft isn't sub-pixel) and the same scale in flight and
  stuck.

### Stuck arrows (no flags)

- About 0.2 T of shaft above the path (was about 0.35 T), so most of the arrow is buried.
- Steep: 60-75 deg from the ground (was 30-60), still leaning back toward the archer, with small random variation.
- With half-size drab vanes at the top of a short, steep shaft, the silhouette is a stick with a tuft, not a pole
  with a pennant.
- The hole with the grit lip at its foot stays (Step 10 rules: lifetime, cap, clusters).

### Flight

- **Draw held until release:** the archer draws and holds aim through the fuse (as now). On the `shoot` clip's
  release frame, the nocked arrow leaves the bow hand. Game-dev times the clip so release = blast time minus flight
  time. If the archer shows a nocked arrow while drawing, it disappears on the same frame the flying arrow appears,
  at the same pose: no double arrow, no pop.
- **0.3-0.5 s flight** from the bow hand to the hit spot, arriving exactly at blast time.
- **Arc:**
  - The peak is 0.3-0.45 x the shot distance above the straight line, so the arrow comes down steeply (at least 55
    deg).
  - The nose follows the tangent of the arc in every frame, with no roll.
  - It lands at the stuck angle within about 10 deg, then settles into the stuck pose over at most 2 frames: no snap
    or jump on impact.
- **One arrow per mark spot:** a volley of n spots looses n arrows (staggered by the clip, not 20 at once).
- **Visible at the game camera:** the shaft must read in flight. Use the `THICK` fattening first. If that's not enough, add a faint smear behind it:
  - no longer than the arrow itself
  - alpha at most 0.25
  - shaft-coloured and not additive
  - never a line from bow to target, a beam or a glow streak.
- **No bow flash.** Bows don't flash: the release flash goes. At the landing, the spark becomes a small puff of path
  grit (`#5a2a78` specks), or nothing.

### Review in motion (art-director; stills are not enough)

An in-game recording of one L2 (Jester Alley) archer volley at the game camera, with frames every 1/15 s (or finer)
from the draw to the stick. Per arrow, a player can see the bow drawn, the arrow leaving the hand, arcing nose-first
and sticking where the hole appears. `grep` finds no tracer stroke or bow flash left in `shroomHazards.ts` (the
plan's test).

### Done means

1. One arrow model in Shroom World, the Effects page and the Menagerie archer: natural barred grey-brown fletching at
   about half size, no red; at most 300 tris; shared copies identical (`test_shared_art.sh`).
2. Stuck arrows: about 0.2 T of shaft showing, 60-75 deg, leaning back toward the archer. At the game camera (L2
   after about 60 s) none reads as a flag or pennant, and none floats or sinks fully.
3. Release on the `shoot` clip's release frame; the draw is held until then; no double arrow or popping arrow at the
   hand.
4. The flight takes 0.3-0.5 s on an arc, nose on the tangent, landing at blast time where the hole and stuck arrow
   appear, with no snap between flying and stuck.
5. The shaft can be seen in flight at the game camera in the frame sequence. No line, beam, glow streak, bow flash or
   spark anywhere (motion review plus grep).
6. One arrow per mark spot; at most 32 in flight (cto/verifier: effects at most 3 ms a frame at 4x throttle on L5).
7. Play area stays clear: no aim lines or UI shapes added; the falling-shadow tell stays as it is.

### Artist part done (2026-12-14)

- `makeArrow` (both shared copies): three 5 x 0.9 cm vanes, swept back (peak behind the middle, trailing edge at 70%),
  7 vertex-coloured strips, three of them the darker bars; shaft and head unchanged; 74 tris in all.
- Stuck pose (`groundMarksLogic`: `SHOWN` 0.17-0.23 T, `TILT` 60-75 deg, `ARROW_LEN` 0.7 T unchanged = flight scale).
- Found on the way: the 3D layer has no ground mesh, so the buried part of a stuck arrow showed through the 2D ground
  and every stuck arrow read about twice as long. `StuckArrows` now drops what is below y = 0 (shader discard).
  Flying arrows that reuse these materials are unaffected above the ground.
- The 2D fallback stroke's tuft is the feather colour (no red). Menagerie archer flagged for the owner's review.

### Game-dev part done (2026-12-14)

- Tracer stroke, bow flash and landing spark deleted (`shroomHazards.ts` draws nothing for archers; the atlas's flash
  cell and `drawFlash` are gone). Landing: no puff, the hole appears as the arrow drives in.
- Timing: the client times each archer's blast from her period (after one blast) or her fuse rate, and drives her
  `shoot` clip (`HordeDraw.clip`): reach and draw played fast (0.6 s), full draw held (0.35 s), release on 3.95 s, the
  last frame of the full-draw hold (after it both hands drop; the Menagerie's hand-gap rule fires at 4.42 s, mid-drop
  at hip height), then the follow-through. The game LOD has no arrow in hand (her own is parked at her feet), so the
  arrow on the string is ours: the same instance from the nock (1.45 s) to the stick, placed from the clip's measured
  hand positions (`arrowFlightLogic.HANDS`). No double arrow, no pop at release.
- Flight 0.3-0.5 s (by distance), arriving at blast time (within a frame in tests and the recording); arc peak
  0.3-0.45 x the bow-to-spot line, aimed to land at the stuck angle (>= 55 deg); nose on the tangent after turning off
  the bow's aim over 2 frames; then it keeps going into the ground and turns onto the stuck pose within 2 frames.
  Shots that don't leave a standing arrow (60%) drive fully in (about 4-6 frames) instead of vanishing.
- One instance pool for stuck, nocked and flying arrows (StuckArrows, 150 + 32); THICK only, no smear (the shaft
  reads in flight in the recording).
- Review frames (L2 Jester Alley, every 1/15 s, -1.5 s to +0.55 s from the blast; `tools/arrow-review`):
  full frames and 3x crops of the focus archer in `art-work/arrows-step8/gd/volley3/`, contact sheet
  `art-work/arrows-step8/gd/volley3-sheet.png`.

### Review 2026-12-14 (580c0c7c, in-game L2 volley every 1/15 s): PASS (pending owner motion check)

- Rulings: release on 3.95 s (last frame of the full-draw hold) is right; loosing while the hands drop would be
  wrong. Arrows that leave no standing arrow drive fully in along their flight line: accepted (reads as an impact
  at 60 fps; never a vanish in mid-air).
- Read in motion: drawn and held with the nocked arrow visible along her body (-0.52 to -0.32 s), one arrow leaves
  the bow hand at -0.25 s, flies nose-first and turns steeper (-0.18 to +0.02 s), lands where the new hole appears
  (+0.08 s). No line, beam, glow, flash or spark; no double arrow; no flag look. grep: only the troll's chains stroke.
- Carry to the Castle step / later: the shaft renders pale cream, lighter than `#a07a4e`; brown it slightly so it
  reads as wood, not a bright rod.

### Open note (not this step)

Castle Squabble's bowmen use the same archer model and drew "lasers" too (owner 2026-12-11). Once this flight works,
reuse it there in a Castle step.
## Hero idle breathing: built (artist, 2026-12-14)

- Method (same as the werewolf/vampire idle): the Mixamo idle is repeated N times and a world-axis rotation layer is
  added per frame at build time: hips tilt + small side shift (weight shift), trunk counter-lean, spine extension and
  clavicle lift on the in-breath, neck/head following with a lag. Two-bone leg IK keeps each foot at its base world
  position and rotation. Breath and sway use different whole-number cycle counts per loop, so they never lock in step.
  Game LOD: fingers held at frame 0 and int16 rotations (keeps Ganfaul under 600 KB). Mesh, rig, textures unchanged.
- Per hero (loop / breath / sway / shoulder rise / hip sway): Paladin 25 s / 3.57 s / 6.25 s / 2.7 cm / 6 cm;
  Knight 16 s / 3.2 s / 8 s / 3.2 cm / 7 cm; Gunslinger 25 s / 3.57 s / 6.25 s / 1.9 cm / 6 cm;
  Wizard 18.7 s / 3.73 s / 6.22 s / 2.6 cm / 5.6 cm. Hips drop 0.4 cm at full shift, no bounce.
- Checks: art-pose.mjs --motion on metre-scaled copies, 0 idle failures (foot drift 0, slide 2-5 mm, loop seam
  0.04 deg); 46 px game-view frame diffs show 450-1400 px change between breath and sway extremes for every hero.
  Gunslinger's arm counter-rotation raised (0.45 to 0.65) after the front view showed her arms flaring on the in-breath.
- Gate: the 8 files keep their old ALLOW rules under a new IDLE_LAYER reason with new shas (Knight's full file now
  passes file-size). Build script and review sheets live outside the repo (art-work/hero-breath).

## Natural path edges (2026-12-25, feedback 116b1cba "the edges of the maze are too box")

- The paths' outline is smooth: corners rounded (radius up to 18 units, varied), straight edges wobble gently, the same
  every time for a level (`shroomOutline.ts`). Paving, checkpoint bands, ground marks and the glowing edge all end on it.
- Only the picture changed: the server tests the player's centre against the square tiles. So the outline stays within
  3 units over the deadly void and 8 units short of the ground (player radius 9), enforced in `shroomOutline.test.ts`.
  Keep the first the smaller: paving drawn over the void kills whoever trusts it.
- The start and exit markers are round.
