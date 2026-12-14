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
2. Arrows read as the Effects-page arrow at game camera (shaft, steel head, red fletching visible), lean back toward
   the archer, and none float above or sink fully into the path.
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
