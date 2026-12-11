# Art brief: Castle Squabble, feedback 2026-12-11 (grid, zoom-out, upgrades, arrows, Centaur bow, Harpy shriek)

> Plan: [docs/arcade/castle-squabble.md](../arcade/castle-squabble.md#feedback-2026-12-11-upgrades-grid-bigger-build-area-forward-only-harpies-arrows-centaurs-owner),
> steps 1 (look of grid/ground, game-dev), 5 (Centaur clip, artist), 6 (shriek fx + slowed cue, game-dev),
> 7 (arrow mesh + upgrade look, artist), 8 (arrows in flight, game-dev), 9 (Harpy shriek clip, artist).
> Tech limits: [docs/tech/castle-squabble.md](../tech/castle-squabble.md) U7-U12. Earlier briefs still hold:
> [castle-buildings.md](castle-buildings.md) (stone grey, player colour on roofs/trim only, no plinth/dot/outline/area
> fill), README "Fliers never land" (wings always beat, body reacts), README "Game UI" (stone + iron, no glow).
> Written 2026-12-11 (art-director, mode=brief).

Owner's words this brief answers: "snap all towers to a grid", "zoom out by 20%", "units must be upgradable",
"harpies need more stuff to do", "archers are firing lasers instead of arrows", "centaurs have bows but are melee".

## Scale at the new camera (all steps)

The view shows 1050 world units of height (was 840), so on a MacBook 1512x860 a game unit is ~0.65 css px. On screen:
Orc Grunt (80) ~52 px, Archer (72) ~47 px, Centaur (88) ~57 px, a build cell (75) ~49 px, a 1-cell building drawn
1.25x ~60 px. Everything below is sized for that: anything smaller than ~2 css px wide is invisible in play.
Unchanged: a grunt reaches the eaves of a 1-cell building; Arrow Tower about the castle's corner towers; nothing taller
than the keep.

## Step 1: grid overlay, ghost, ground (game-dev builds it from this section)

- **Grid** (only while a building is picked; your own area only): thin lines on the slot boundaries, **bone grey**
  `rgba(232,226,210,0.22)`, 1 css px, no glow, no dashes, no fill in slots. Not player colour (it would fight the
  roofs). Occupied slots: no fill, no cross; the building itself shows it's taken. The area edge keeps its existing
  2 px `rgba(255,255,255,.25)` line.
- **Slot under the cursor:** its outline at alpha 0.45 (same bone grey), no fill.
- **Ghost:** the real building sprite in your colour, snapped to the slot centre, alpha 0.55. Invalid slot
  (occupied / outside the zone / no gold): the same ghost desaturated, alpha 0.35, slot outline muted brick red
  `rgba(150,52,40,0.6)`. No neon green/red, no pulsing.
- **Ground:** the owner's reference stays: grass build fields, the grey cobblestone battlefield strip between the
  castles (the plan's "paving covers the whole area" means *ground* covers it: no blank or flat-colour ground
  anywhere). Grass fills the whole W 5050 x H 1050 map edge to edge, including the 12 x 13 area and the new space
  behind the castle; the paving strip still runs gate to gate (gap unchanged) at `PAVING_UNITS` 56. Both stay
  patterns (U11): no stretch, no seam where tiles meet, no moiré at game zoom or full map.
- Buildings, castle and units all shrink with the zoom; nothing is re-scaled to compensate.

## Step 5: Centaur draw-and-loose clip (artist; code-made in centaurClips.ts like its gallop)

Model: "Centauro" by AndresHM99 (CC-BY, already credited), carrying its bow. The clip is the shot cycle at the
Centaur's attack cooldown from step 3 (one loose per cycle, the loose frame = the server's hit, marked for step 8).

| Phase | Share of cycle | Human torso + arms | Horse body |
|---|---|---|---|
| Nock | 0.00-0.25 | right hand back to the quiver/hip and up to the string; bow arm comes up | four hooves planted; small weight shift |
| Draw | 0.25-0.55 | bow arm straight at the target, shoulders square, right elbow high, hand drawn to the jaw; **string pulled into a V at the hand** | sits back a little on the haunches (pelvis pitch a few deg), tail lifts |
| Anchor | 0.55-0.65 | still, aimed | still |
| Loose | 0.65 (one frame) | string snaps straight, arrow gone, right hand flicks back past the jaw, bow hand dips | small forward rock |
| Recover | 0.65-1.00 | arms ease back toward the nock pose, last frame = first frame | settles, tail swishes |

- A **nocked arrow** shows from nock to loose (pale fletch, same look as step 7's arrow), lying on the bow hand and
  the string; it is baked into the VAT and collapsed at the loose frame (no extra draw, U12).
- No hoof slides while planted; a front hoof may lift and re-plant once. No bow through the torso or the horse back.
- In walk/run the bow stays in the left hand, clear of the legs and body.
- Visible from the game camera: the bow arm out + elbow-back draw makes the upper body wider by ≥ 25% at anchor.

## Step 6: shriek fx + slowed cue (game-dev builds it from this section)

- **Shriek ripple:** a sound wave in the air, not a target circle on the ground. 2 thin rings, 0.12 s apart, centred
  on the Harpy's head (screen position at altitude), slightly flattened (ellipse 1 : 0.6, the camera's tilt),
  expanding from ~10 units to the shriek radius in 0.4 s and fading alpha 0.30 -> 0. Colour pale bone/ash
  `rgb(225,220,205)`, 1.5 css px, no fill, no glow, no colour flash, not a shield bubble. Starts on the clip's shriek frame.
- **Slowed cue** on rattled enemy units for the slow's duration: their own clips play slower by the slow factor (the
  real tell), plus a small mark over the head: two short bone-grey arcs bracketing it (a wavering "ringing" stroke,
  12 css px wide, alpha 0.4, wobbling ±1 px at 6 Hz). No stars, birds, spirals, emoji or colour tint on the unit.

## Step 7: arrow mesh, building levels, rank chevrons (artist)

**Arrow** (one mesh for Archer, Centaur and Arrow Tower; ≤ 24 tris, U9). Source: our own code-made arrow
(matchmaker-frontend `arrowProp.ts`, the Effects page's arrow) simplified, credited as code-made.
- Length **~47 game units** (1.5x a real 75 cm arrow next to a 72-unit Archer) = ~30 css px on screen.
- Shaft exaggerated to ~2 units thick (a real one is sub-pixel): light ash wood `#b89a6e`, roughness 0.7.
- Head: dark iron `#4f5357`, ~3.5 units wide, ~5 long, so the nose reads.
- Fletching **pale** grey-goose/bone `#e4ddcc`, 2 crossed vanes at the tail, ~8 units long: the bright end shows
  which way it flies on grass and on paving. (The Effects page arrow has red fletch; it should match this one later.)
- Arrow Tower bolts: the same mesh at 1.6x length, 1.3x thickness (instance scale), no second mesh.

**Building levels** (spawners, 1-3; U8: 3 overlay images or 2D strokes, never a composite per kind x colour x level).
Each level adds stone, player-colour cloth and iron/brass at the **front corners of the building's slot**, so one set
of overlays fits every kind:
- **Level 1:** as today, nothing added.
- **Level 2:** one tall dark-iron banner pole at the front-left corner (~1.1x the eaves height) with a hanging
  banner in the owner's colour (palette, matte cloth, shaded with a fold or two) and iron straps at its foot.
- **Level 3:** both front corners get a short square stone pillar (same grey stone as the buildings, ~0.6x the eaves
  height, brass cap) each flying a longer swallowtail banner in the owner's colour. Two banners + stone = level 3.
- Cloth colour comes from the palette at layer draw time (a grey shaded cloth mask tinted per owner), the rest is one
  image per level. Squint rule: **number of banners = level - 1**, readable at the game camera.
- No glow, stars, crowns, numbers, outlines, plinths or tint on the building's own stone.

**Rank chevrons on units** (level 2-3 spawns; level 1 shows nothing). Drawn above the head in the existing overlay pass
or as a VAT instance attribute (U8), at a **fixed screen size** so they stay readable when zoomed out:
- Level 2: one chevron (point up), ~10 css px wide, 3 px stroke, worn iron `#9aa0a6` with a 1 px dark edge `#2b2b2b`.
- Level 3: two stacked chevrons in aged brass `#b8893b`, same edge.
- Sits just above the HP bar position, centred, never covering the face; follows fliers at their altitude.
- No glow, stars, numbers or player colour on the chevron (the unit already carries the team mark).

Review page first: arcade-frontend `tools/buildings-review/new.html` with a level toggle (1/2/3) and a colour swatch.

## Step 8: arrows in flight (game-dev builds it; art-director motion review)

- Leaves the bow at the loose frame (Archer: from her bow hand; Centaur: from its bow) or the top of the ballista.
- Short arc: apex ~15% of the shot distance above the straight line (not a mortar lob, not a laser), nose-first,
  pitching down along the arc; vanishes on hit. No trail, streak, line or glow behind it.
- The Archer shows a drawn arrow on her string until the loose.

## Step 9: Harpy shriek clip (artist; same rig and code layer as airborne.ts)

The Harpy's job with no enemy fliers: hovering over the front, she rears and screams down at the enemy. One clip
~1.2 s, at hover height the whole time (README: fliers never land), legs stay tucked/trailing (no talon rake).

| Phase | Time | Wings | Body / head |
|---|---|---|---|
| Rear | 0.00-0.35 | up into a big flared upstroke, wider than the hover's | chest lifts and pitches back ≤ 20 deg, head drawn back and up, shoulders open |
| Shriek | 0.35-0.80 | hard downstroke then continuous beat, amplitude 1.3x hover | head and neck thrust forward and down at the front, chest forward, hold the scream with a small head shake; body rises on each downstroke |
| Recover | 0.80-1.20 | back into the hover beat, phase-matched | eases to the hover pose; last frame = first hover frame |

- Shriek frame (ripple start) at ~0.40 s. Legs and feet trail and swing with lag; tail curls, never hangs plumb.
- No jaw on the rig: the scream is sold by the head/neck thrust, the flared wings and the ripple.
- Distinct from the attack at the game camera: wings at full flare and head forward, feet stay back.

Build (artist, 2026-12-11): clip `shriek` in airborne.ts (all three copies), added to every Mixamo flier, keyed over the
hover like the rake (SHRIEK_WING / PITCH / SURGE / LIFT / BONES, 30 fps, the BODY wing reaction on top, legs following).
Rear to 0.35 (-12 deg pitch, chest/neck/head back, wings to +58.5 = 1.3x), hard downstroke 0.35-0.47 with the neck thrust
(scream frame SHRIEK_AT 0.40), a second 1.3x beat, then the hover's own beat from ~1.0 s; ends on the hover's first frame.
Head shake: Head about y, +-0.08 rad, 0.5-0.85 s. Legs: thighs -0.1 to -0.2 back, no knee fold (try 1's fold kicked the
feet up over the back). Castle VAT: row SHRIEK = 3 (castleVat.ts), baked only if the model has the clip: +19 rows,
~1.9 MB on the Harpy (8446 game-LOD vertices; ~10.6 MB before). Menagerie: Shriek button, harpy flagged for review.
Recording: ~/nexin-art-work/harpy-shriek/review-2026-12-11 (side, front, game; Shriek and Talon rake for comparison).

## Sources and credits

All existing: Centauro (AndresHM99, CC-BY), Harpy (caffeinepainter Weekly 37, CC-BY, Mixamo rig), Erika the archer
(Mixamo, private), Kenney Castle Kit (CC0) + stone for the level pillars. New clips (Centaur draw-and-loose, Harpy
shriek) and the arrow are code-made: the Credits page says so on each entry. Nothing new to source.
Temporary: the plain level placeholder from step 4 until step 7 ships.

## Done means (checked on review images / art-motion.py recordings)

Step 1 (game zoom 1512x860 + full map):
1. Grid is thin bone-grey lines over your area only while placing; no neon, no fill; ghost is the real sprite,
   translucent, snapped to a slot centre; invalid slot reads muted red.
2. Ground covers the whole map: grass under all 12 x 13 slots and behind the castle, paving strip gate to gate; no
   seams, stretched tiles, blank edges or moiré at either zoom.
3. Squint test at the new zoom: every one of the 13 spawner kinds is distinguishable by silhouette, and Grunt vs
   Archer vs Goblin vs Troll are told apart by size and shape.

Step 5 (Centaur, side / front / game):
4. It reads as a mounted archer: nock, draw to the jaw with the string in a V, a clear loose, recover; no kicks.
5. Hooves stay planted (no sliding), bow never passes through the body; nocked arrow visible from nock to loose.
6. The draw is visible from the game camera; last frame matches the first (no snap at the loop).

Step 6:
7. Shriek ripple is a pale, thin, fast-fading wave from the Harpy's head, not a ground target circle or bubble.
8. Rattled units visibly move/attack slower and carry the small ringing mark; no stars or tint.

Step 7 (stills, review page + in game):
9. Arrow reads nose and fletch at ~30 px: dark head, ash shaft, pale fletch; ≤ 24 tris; tower bolt bigger.
10. Levels 1/2/3 distinct at the game camera on every spawner kind: 0, 1, 2 banners, level 3 with stone pillars;
    banners in the owner's colour; stone stays grey; no glow/stars/numbers.
11. Chevrons: 1 iron / 2 brass, readable on a unit ~50 px tall at game zoom on grass and on paving.

Step 8 (in motion):
12. Arrows leave the bow / ballista at the loose, fly nose-first on a short arc pitching down, vanish on hit; no lines.

Step 9 (Harpy, side / front / game):
13. Rear, scream, recover read as a shriek, not an attack: head thrusts forward, feet stay back, wings flared.
14. Wings beat the whole clip (≥ 1 full down+up stroke); body bobs with the beat, legs/tail follow through;
    never below hover height; last frame = first hover frame.
15. Credits list the code-made Centaur and Harpy clips and the code-made arrow; GIFs of 4-6 and 13-14 are listed
    for the owner's motion check.
