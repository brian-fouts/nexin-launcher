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

