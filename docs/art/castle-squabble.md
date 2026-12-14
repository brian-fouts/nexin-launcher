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

---

# Step 3 brief (2026-12-12): march gait at ~15x (run, gallop, wheels, wingbeat)

> Plan: [docs/arcade/castle-squabble.md](../arcade/castle-squabble.md#feedback-2026-12-12-a-map-five-screens-long-crossed-in-10-s-owner)
> step 3 (A4, A5, M8); numbers from its "Step 1 brief: march numbers" (table 2, flags). Step 2 is live (41923ef4f135):
> stride rule `cadence = speed / stride` in castleUnitsLogic.ts, `MARCH_STRIDE`, `MAX_CADENCE 5`. Tech limits:
> P5/P6 (VAT ≤ 2 MB per kind, ≤ 20 MB total, ≤ 1 draw per kind), M8. README "Fliers never land", "Fast travel gaits".
> Written 2026-12-12 (art-director, mode=brief).

Owner's words: "it should take about 10 seconds for most monsters to walk all the way across". The march speed is
fixed; art makes it look like running, galloping and rolling, never like skating.

## What is wrong today (live 41923ef4f135)

Every walking kind plays its **fight gait clip** (walk, or run for Raider/Minotaur) sped up by the stride rule. A clip's
planted foot sweeps back only as far as that clip was made for (a walk covers ~1.4 heights a cycle), so at 1250 u/s
with a 320-unit cycle the body travels ~2-3x further than the foot sweeps: feet skate. Lengthening `strideAt` alone
does not fix it: **the stride is a property of the clip's pose, not a number.** So each walking kind gets a second
clip, `march`, whose planted-foot sweep is the march stride.

## The rule for every walking kind (artist + builder)

1. Two gait clips: **fight gait** = today's clip, unchanged, at unit speed (feel and feet already reviewed);
   **march** = a new run / bounding run / gallop clip made for its stride below.
2. **Feet planted = the clip's own stance speed matches the ground.** Measured in the clip (in place, root fixed):
   the contact foot's backward travel per cycle while planted, divided by the stance share, x cycle = the clip's
   stride S_clip. The march clip must have S_clip = the table's stride (±5%) at the unit's drawn height. Fixes the
   artist may use: pick Mixamo "Sprint"/"Fast Run"/"Running" variants with the longest stride; **time-warp the clip**
   (stance faster, flight slower, same pose order) to lengthen the flight phase; widen the leg swing. Never scale the
   root forward in the clip (the game moves the root).
3. Playback: march clip cadence = speed / its stride, at any speed it shows (no lerp of stride between two clips).
   Fight gait the same with its own measured stride. The builder can drop `strideAt`'s lerp: each clip has one stride.
4. **Switch** on the blended speed (M8), with hysteresis: march clip above 0.45 x march speed, fight gait below
   0.30 x march speed. Crossfade **0.20 s** (FADE_S is 0.15 for other switches), **phase-matched**: every gait clip
   starts at the left foot's contact (phase 0), and the incoming clip starts at the outgoing clip's phase, so the
   same foot is forward (no scissor, no pop). March → fight attack keeps the existing crossfade.
5. **Body reacts to the steps** (memory "natural secondary motion"): forward lean 12-25 deg at march (vs upright
   walk), root bob down on each contact and up in the flight (≥ 0.04 h), arms pump opposite the legs, head stays
   steadier than the hips. Held props move with the hand and never pass through the legs or body.
6. Read from the game camera (a Grunt ~52 px, near top-down): the march must look different from the walk in a still:
   lean + legs spread fore and aft ≥ 0.8 h at mid-stride.
7. VAT bake: a march clip is one cycle, baked so the stance has **≥ 2 baked frames** (bake that clip at 30 fps if 15 fps
   gives less), within ≤ 2 MB per kind; its loop seam (last frame vs first) shows no jump.

| Kind (key) | Model | March clip (source) | Stride per cycle (u) | Cadence at march | Look |
|---|---|---|---|---|---|
| Orc Grunt (footman) | warrok | Mixamo run, time-warped (private S3) | 320 (4 h) | 3.9 | heavy forward run, axe in the right hand pumping low, blade clear of the legs |
| Goblin Raider (raider) | goblin | Mixamo run/sprint, bounding: 3 h a step | 372 | 4.4 | crouched leaping scurry, long flight, dagger hand forward |
| Minotaur (knight) | minotaur | Mixamo run | 368 | 3.8 | charging run, head down, horns forward |
| Centaur (archer) | centaur (AndresHM99, CC-BY) | code-made `gallop` in centaurClips.ts (new GAITS entry; `run` stays its fight gait) | **300** (see below) | 4.5 | transverse gallop with a long all-four-off suspension; human torso steady, leaning slightly forward like a rider; tail streams back; bow stays clear |
| Troll (troll) | troll | Mixamo run (heavy) | 400 (4 h) | 3.1 | lumbering: deep knee on each landing, body drops on contact, arms swing wide |
| Archer (bowman) | archer | Mixamo run | 288 (4 h) | 4.2 | sprint, bow in the left hand held low and clear |
| Dark Shaman (wizard) | nightshade | Mixamo run | 336 (4 h) | 3.4 | run with robe/cloth following the legs (no robe through the thighs) |

**Centaur body length, measured** (centaur.glb, horse body CuerpoCaballo chest to rump 45.1 of 75.1 model height):
BL = 0.60 x 88 = **53 u**. 275 is 5.2 BL at 4.9 c/s, on the cap. Use **300** (5.7 BL, 4.5 c/s, the comfortable
limit): a fantasy horse body at full stretch, read as long leaps. The builder updates `MARCH_STRIDE.archer` to 300
and the step-1 vitest value (game-designer's flag fix allowed a longer stride, not a slower march).

## Fliers (Harpy wyrm, Fire Dragon drake)

- Wingbeat follows speed: today's fly clip rate at unit speed, rising linearly to **4.5-5 beats/s at march**
  (measure beats per clip: beats/s = rate x beats per clip / clip length). Never a glide frame (README "Fliers never
  land", memory "fliers always flap").
- **Forward pitch** at march: Harpy 20 deg nose-down, Dragon 15 deg, eased in/out over 0.3 s with the speed (instance
  rotation, no new mesh). Legs/talons and tail trail back at march (a `fly-fast` VAT clip is allowed if the existing
  fly clip can't trail them; within P5).
- Body bobs with each downstroke (rises on the downstroke, ≥ 0.03 h); altitude never drops below hover height.

## Catapult Wagon (code: catapultWagonLogic.ts / catapultWagon.ts)

- Wheel angle from **distance travelled** (θ += Δs / r, r = 6.65 u), never from time; wheels stop when it stops.
- Above **150 u/s** (at 800 u/s it is ~115 deg a frame at 60 fps: any spoke pattern strobes or spins backwards) the
  spokes crossfade (150 → 250 u/s) into a **spin-blur wheel**: same rim and hub, the spokes replaced by a smeared
  disc of the wheel's own wood colour (alpha ~0.7, darker toward the hub). Below 150 the real spokes, turning.
- At march the frame jolts (vertical 0.5-1 u, irregular, ~6-10 Hz), the arm and boulder rock a little, the banner
  streams back. The Kenney kit stays the temporary look (README: Kenney is being replaced; not this step).

## For the builder (M8, CTO)

`strideAt` reads `GAIT.march[kind]` / `GAIT.speed[kind]` directly (no `gaitSpeeds()` object per frame); no per-frame
allocation; no effects (dust, breath, arrows) spawned outside view + pad. vitest: clip choice and hysteresis from
blended speed; cadence x clip stride == speed within 5% for each walking kind and both clips; wheel angle per
distance (and 0 when stopped); blur weight 0 at ≤ 150, 1 at ≥ 250; flier beat rate and pitch at unit and march speed.

## Sources and credits

Mixamo run clips on the existing Mixamo characters (never in git; private S3 art image); the Centaur gallop, flier
pitch and wheel blur are code-made (credit as code-made next to the existing Centaur clips). No new models. Nothing
from Kenney added.

## How it is reviewed (A5)

Artist's report gives: art-motion.py recordings of each walking kind's new `march` button in the Menagerie (side,
front, game camera); and **in-game** recordings at **60 fps** (1/15 s is ~3 frames a stride, too coarse) of each kind
marching ≥ 1 s, braking into a fight, plus a Harpy, a Dragon and a wagon at march — at game zoom and at 2x zoom
(feet are ~5 px at game zoom). Frame folders + GIFs per kind. Art-director verdict at best "PASS (pending owner
motion check)".

## Done means (step 3)

1. Every walking kind has a `march` clip in the Menagerie; at march speed in game no planted foot drifts more than
   0.05 h across its contact frames (2x zoom, 60 fps), Raider and Centaur included.
2. March reads as running from the game camera in a still: forward lean, legs spread fore and aft; Grunt vs Raider
   vs Troll distinguishable by gait (heavy / leaping / lumbering).
3. Body reacts: root bob per step, arms pump, cloth/tail follow; no rigid torso sliding over cycling legs.
4. Props held: axe, dagger and bow stay in the hand and clear of the legs and body for the whole cycle.
5. March → fight: 0.2 s phase-matched crossfade, no pop, no leg scissor, no slow-motion run while braking; walking
   at unit speed looks exactly as before.
6. Loop seams: last frame of each march clip against the first shows no jump.
7. Centaur gallops with a visible all-four-off phase, torso steady, bow clear; stride 300 committed.
8. Harpy and Dragon at march beat 4.5-5 beats/s, pitched forward, legs trailing, never a glide frame, never below
   hover height.
9. Wagon wheels roll with no skid; at march they show the spin blur (no backward-spinning spokes); spokes reappear
   below 150 u/s; frame jolts and banner streams at march.
10. Within VAT limits (≤ 2 MB per kind, ≤ 1 draw per kind), bench units ms ≤ 4; credits updated; GIFs listed for the
    owner.

## Built (step 3, 2026-12-12, artist)

- `marchClips.ts` (arcade original, copy in matchmaker-frontend/src/castle): the Mixamo run reshaped at load per kind
  (MARCH_LOOKS by model): legs, knees, arms, head amplified about the cycle mean, lean on the spine, hips floor-fitted
  to the planted foot, stance time-warped so the planted foot sweeps back at one speed, 3 passes to the target stride.
  Measured on the game LODs (tools/march-review/analyze.ts): strides footman 320, raider 373, knight 368, troll 399,
  bowman 288, wizard 336 u (target ±1%), drift ≤ 0.009 h, lean 16-26°. Leg spread 0.83-0.88 h except Orc Grunt 0.74 h
  and Troll 0.72 h (wider swings made the planted foot slide; below the 0.8 h target, open).
- Centaur: code gallop in centaurClips.ts (GALLOP: transverse, duty 0.19, suspension, rider torso held, tail raised),
  300 u a cycle; MARCH_STRIDE.archer 300. Menagerie: its run is now "Canter", the gallop "Gallop".
- castleVat: MARCH row (3) baked at 30 fps for walkers; march above 0.45 x march speed, walk below 0.30 x; 0.2 s
  phase-matched crossfade (switchGait); fliers beat 4.75/s at march, pitch 20°/15° eased over 0.3 s, bob 0.03 h.
- Wagon: wheels by distance; spin-blur disc (one instanced draw, wood colour, alpha 0.7, darker hub) 150→250 u/s;
  frame jolt 0.5-0.75 u at 6.8/9.2 Hz bumps toward march; arm and boulder rock; banner streams back 0.55 rad.
- Menagerie: `March` button for warrok, goblin, minotaur, troll, archer, nightshade; `Gallop` for the Centaur.
- VAT (tools/march-review/vat-check.ts, game LODs): the march row adds 0.6-1.1 MB a kind (footman 5.53 -> 6.61,
  centaur 2.36 -> 3.34, troll 6.23 -> 7.31 MB); every kind was already over the 2 MB P5 line before step 3 (wyrm 13.2 MB):
  CTO to rule (lower march bake fps, or a battle LOD).
- Review recordings: arcade-frontend/tools/march-review/record.sh (in-game, 60 fps, game zoom and 2x).

## Step 6 brief (2026-12-13): landmarks beside the long lane (M7, A6)

> Plan: [castle-squabble.md](../arcade/castle-squabble.md) "Feedback 2026-12-12", step 6. Owner's goal: panning end
> to end, **each of the ~5 screens is recognisable and the middle is obvious at a glance**. Today 10 000 u of the same
> paving and grass read as nothing. Limits: CTO M7 (docs/tech/castle-squabble.md) and the PERF-2 note (map zoom is
> already over its triangle limit; landmarks must not make it worse).

### Geometry (castle.py, castleGround.ts)

- Map W 12010 x H 1050; castles at x 1005 / 11005, y 525. Paving y **355-695** (CASTLE_Y ± PAVE_PAD 170), from pad to pad.
  Lane band (units walk here) **y 405-645** (CASTLE_Y ± (LANE 90 + unit radius 30)).
- Grass for landmarks: **north strip y 0-335, south strip y 715-1050** (20 u clear of the paving edge), x **1300-10710**
  (clear of the castle pads and both build areas; screens 1 and 5 are already recognised by the castles).
- Camera: orthographic, tilted 0.6 rad (north is "up"/far on screen). Something standing at ground y with height h
  covers the ground up to ~0.6 h nearer the top of the screen. So:
  - **North strip:** anything rises away from the lane: free up to the scale caps below.
  - **South strip (foreground):** must keep `y - 0.6 h >= 665` (20 u clear of the lane band). So: stones h <= 45 may sit at
    y >= 715. The middle banner (h 120) goes at y >= 740. Nothing else tall goes on the south side.

### Screens and what marks each (fixed table, x = world centre)

One screen = SCREEN_W 2457 u. Between the castles the lane spans screens 2-4. West and east must **differ**, so a
player knows which half they are in. Only the middle is symmetric.

| Screen | x range | Landmark set (all on grass, never on the paving) |
|---|---|---|
| 1 West castle | 0-2457 | roadside stones only, from x 1300 |
| 2 West field | 2457-4914 | **ruined watchtower** stump + a fallen wall section (north, x ~3600, y ~210); a mossy boulder cluster (south, x ~4200, low) |
| 3 Middle | 4914-7371 | **two banner poles flanking the lane at x 6005** (north y ~300, south y ~760); a **ring of 5 standing stones** north of the lane (x 6005, y ~170, ring Ø ~110 u); no other landmark within 600 u of x 6005, so the middle reads clean |
| 4 East field | 7371-9828 | **dead tree** with a stone cairn at its foot (north, x ~8400, y ~200); a long low rock outcrop (north, x ~9100); flat stones (south, x ~7900) |
| 5 East castle | 9555-12010 | roadside stones only, to x 10710 |

- **Roadside stones**: every ~650 u along both strips, alternating north/south, jittered ±80 u in x from a fixed seed
  baked into the table (not rng at runtime). They are knee to waist of an Orc Grunt (Grunt 80 u: **h 25-45 u**). Three
  variants, rotated; some lean or are half-sunk; a few have moss on the north face.
- **Ruins**: a footprint no bigger than one building cell (**<= 75 x 75 u**) and no taller than a 1-cell building
  (**<= 100 u**). Broken tops, fallen blocks at the foot. Must not read as a building anyone can own or click: no
  door, no roof, no flag, no player colour.
- **Middle banners**: **~120 u (1.5x a Grunt) and visibly lower than an Arrow Tower** beside them in the review
  render. Dark iron or weathered wood pole with a crossbar. Cloth hangs still (a sprite; no flutter needed) in
  **undyed linen / bone (#cfc4a8 ±10%)** with a darker stitched border. **Neutral**: not either team's colour, no
  emblem of either side. The two poles are mirror images, so the middle looks the same from both ends.
- **Standing stones (middle)**: 5 rough upright slabs, 50-75 u tall, castle grey, one fallen. This is the "obvious
  middle" seen even when the banners are cut off by the screen edge.
- **Dead tree (east)**: bare, grey-brown, about 140 u, north strip only (it rises away from the lane). This is the only
  tall thing on the map besides buildings, and it makes screen 4 unmistakable.

### Materials, palette, light

- Stone: **the castle buildings' grey** (stoneShader's `mix(gray, diffuse, 0.25)` tone, about the main castle's wall
  stone). Matte, roughness ~0.9, no wet sheen. Moss is a muted olive (#5b6b35), never a bright green against the
  grass. Wood: grey-brown weathered (the Catapult Wagon's grey wood). Linen: bone, a little dirt at the hem.
- Each landmark sits *on* the grass: a soft contact shadow baked in (as the buildings have) plus a few grass tufts or
  scattered pebbles round the base. No plinth, no slab, no outline, no "sticker" edge.
- Lit by the buildings' bake rig (same sun, same angle, same exposure), so a landmark next to a building looks like
  the same world.

### Sources (all CC0, credited)

- Poly Haven models: `modular_fort_01` (Smuggler's Cove stone fort pieces) for the ruined watchtower and wall
  section; `rock_07`, `rock_09` and `stone_01` for the roadside stones and the standing stones; `rock_moss_set_01` or `_02` for
  the boulder cluster and outcrop; `dead_tree_trunk_02` or `dead_quiver_trunk` for the dead tree. Decimate to suit
  the bake (they are baked to sprites, see below). Regrade their albedo to the castle grey offline.
- Banner: the pole is code-built or `modular_fort_01` timber. The cloth texture is an ambientCG fabric (CC0, artist
  picks, credited).
- Credits: `arcade-frontend/public/art-textures/castle-landmarks/CREDITS.txt` (author, asset id, licence, URL) and
  the game's credits list. No Kenney, no Sketchfab, no Mixamo.

### How (perf: M7 + PERF-2)

- **Bake each landmark kind to sprites with the buildings' sprite pipeline** (castleBuildings.ts bake rig + zoom plan,
  same angle and light), drawn on the 2D ground layer **after the ground and before the units**. Then landmarks cost no
  triangles at either zoom (PERF-2 is not worsened), at most 6 kinds = 6 atlases or one shared atlas, and **<= 8 MB**
  inside SPRITE_MB 48 at the largest zoom step.
- Placed from a fixed table (`castleLandmarks.ts`: kind, variant, x, y, flip). Culled to the view + CULL_PAD. Nothing
  is allocated per frame, and placement uses no runtime rng.
- If the artist prefers real 3D instead (e.g. for a banner flutter), it must stay within <= 6 instanced draws and
  <= 40k triangles on screen, with a far-zoom imposter so map zoom adds no triangles. Ask the CTO first.
- Bench: the P1 row is reported with the view at the middle screen, at **both game zoom and map zoom**, with
  landmarks on and off. P2 gates (calls <= 150, p95 <= 50 ms at 4x) still pass, and the map-zoom triangle count is
  unchanged.

### Tests (vitest, game-dev or artist)

- Every table entry's footprint (x ± w/2, y ± d/2), grown toward the lane by 0.6 h for south-side entries, lies
  outside the paving (y 355-695) and the lane band, outside both build areas and castle pads, and inside the map.
- The middle banners are mirrored about x 6005 and have the same sprite and tint. No landmark other than the middle
  set is within 600 u of x 6005.
- Scale caps per kind (stones h 25-45, ruins <= 75 x 75 x 100, banners 110-130 and below the Arrow Tower recipe's
  height, standing stones 50-75).
- Culling: a view at the middle draws only the middle set and nearby roadside stones; no table walk allocates.

### What stays temporary

- The banners do not flutter (static sprites). Wind is a later wish.
- Landmark positions are not mirrored per team: the world has one west and one east.

### Review images (artist provides; local build, then live after deploy)

1. Five screenshots at **1512x860**, one per screen (H, pan to screen 2, M, screen 4, E), at game zoom, mid-match
   with units marching. A sixth at **1920x1080** at M.
2. A strip of the five side by side at reduced size: each must be tellable from the others without the HUD.
3. 2x crops: a roadside stone next to an Orc Grunt; the ruin next to a 1-cell building; a middle banner next to a
   Grunt and an Arrow Tower; the standing stones; the dead tree.
4. The south-side banner and stones with units passing in front: no unit hidden.
5. Map zoom of the whole lane (landmarks visible, nothing flickering) and the bench rows (game zoom and map zoom).

### Done means

1. Each of the five screens is recognisable on its own from the strip (castle west / ruin / banners + stones / dead
   tree / castle east). West and east halves differ, and the middle is obvious at a glance even when one banner is
   off screen.
2. Every landmark is on the grass, and none touches the paving or hides a lane unit at the game camera (south side
   low, tall things north).
3. Scale: stones are knee to waist of a Grunt; the ruin is no bigger than a 1-cell building; banners are ~1.5x a
   Grunt and lower than an Arrow Tower; the dead tree is the tallest landmark but shorter than the castle.
4. Stone matches the castle buildings' grey (side by side in the crops). Matte, with no plastic sheen, brown cast or
   bright moss.
5. Banners are bone linen on dark poles, neutral (no team colour), and mirror-identical on both sides of the lane.
6. Landmarks sit in the ground (contact shadow, tufts or pebbles), with no plinth, outline or sticker edge. Nothing is
   cartoony and nothing looks clickable like a building.
7. No seams, moire or shimmer on the landmarks while panning or at map zoom.
8. Perf: <= 6 draws, <= 8 MB, no added triangles at map zoom; the bench rows at both zooms pass P2. Vitest for the
   table (lane band, build areas, scale caps, middle symmetry) and for culling.
9. Credits list every Poly Haven / ambientCG asset used. No other sources.

### Step 6 review 1 (2026-12-13, art-director): changes to the brief

Commit 565cd2bf failed review: at game zoom the landmarks are specks, so the screens are not recognisable and the
middle is not obvious. The caps above were written for props next to the lane. They stay for those props. The deep
grass gets bigger set pieces:

- **Banner height:** the Arrow Tower is 91 u, so "below the tower" wins: 82 u is accepted (it was 120 u in the brief).
- **Near-lane props** (roadside stones, banners): caps unchanged.
- **Set pieces in the deep grass:**
  - North, y 30-250: any height (they rise away from the lane).
  - South, y >= 880: still keep y - 0.6 h >= 665.
  - Size: a group may span **600-900 u in x**, with pieces up to **200 u tall** and footprints up to 300 x 150 u (a
    castle-sized ruin is fine; it stays smaller than a castle).
  - No door, roof, flag or player colour, so a set piece never reads as a building.
- **West field:** a **ruined fort**:
  - a broken wall run 400-600 u long (modular_fort_01 wall pieces) with one broken tower ~150 u;
  - the tower must read as masonry from the camera: square or round with stone courses, a jagged top, one arch or
    window opening (today's ruin reads as a bucket and the wall as a trough);
  - a rubble field round it.
- **East field:** a **stand of 3-5 dead trees**:
  - 150-250 u, upright, with a clear trunk-and-bare-branches silhouette from above (today's tree reads as a lump);
  - a rock outcrop beside them.
- **Middle:**
  - **3 banners per side** lining both lane edges at x 6005 and 6005 ± 160 (6 total, same sprite);
  - the standing-stone ring enlarged to Ø ~250 with stones 60-90 u, in the north deep grass at x 6005.
  - The middle must still read with one banner row cut off.
- **Check:** at 1512x860 game zoom, the reduced five-screen strip must let a stranger name each screen (castle /
  ruined fort / banners + stones / dead trees / castle).

---

# Step 10 brief (2026-12-14): battle LODs, one draw per kind, looks unchanged

> Plan: [docs/arcade/open-work-2026-12-14.md](../arcade/open-work-2026-12-14.md) step 10. Limits: CTO
> [docs/tech/open-work-2026-12-14.md](../tech/open-work-2026-12-14.md) OW13-OW14 and
> [docs/tech/castle-squabble.md](../tech/castle-squabble.md) step-5 review + PERF-1 (units-group calls 28.1 today;
> target <= 12, floor 26 may never regress). Written 2026-12-14 (art-director, mode=brief).

This is a **performance step that must be invisible**. A player who watched yesterday's match must not notice any
change at game zoom or map zoom. Nothing is restyled, recoloured, re-proportioned or re-animated. Every owner rule
already shipped stays: realistic, not cartoony; upgraded units look stronger (tier armour tint + size, step 5/7);
units always face forward (toward the enemy castle when marching); fliers always flap; weapons held; archers loose
real arrows (step 8).

## What gets built (artist)

One `<model>-battle.glb` per VAT kind, made from the **current game LOD** of that kind (same rig, same clips, same
code-made clips: Centaur gallop / draw-and-loose, Harpy hover / rake / shriek, march clips). Kinds: warrok (Orc
Grunt), centaur, minotaur, nightshade (Dark Shaman), archer (Erika), troll, goblin (Goblin Raider), fire-dragon,
harpy. Plus the Catapult Wagon (see its own section).

- **1 primitive, 1 material, 1 colour atlas <= 1024 x 1024** (sRGB; WebP/KTX2, or PNG <= 512 KB). Each source
  material's texture (or flat colour, for untextured members like the axe and the hooves) is packed into the atlas;
  flat-colour members get a small solid swatch, not a UV squash onto a texel edge. Islands keep >= 4 px padding
  (dilated colour, no black seams at the 1/4 mip used at map zoom).
- **Texel share by what the player sees:** faces, shoulders, torso and the weapon get the most; soles, inner
  thighs, the underside of wings and the inside of the mouth the least. A 2048 skin squeezed to 1024 must still
  show the Orc's leather pads vs skin, the Minotaur's horns and fur, the Shaman's skull staff, the Harpy's feathers.
- **No normal map** (invisible at ~50 px on screen). Fine relief that today comes from the normal map is baked into
  the atlas as soft cavity/AO shade, never as painted highlights or outlines (that is the cartoony look we reject).
- **Per-vertex mask attribute `_MASK` (vec4)** carries everything the merged materials used to say:
  - x = **armour** 0 / 0.5 plate-or-hide / 1 trim-or-tips: exactly today's `armourMask()` output from
    castleUnitTier.ts ARMOUR, baked at rest pose. The tier tint (iron, steel + brass, steel + gilt; darker hide and
    capped tusks/talons for beasts) must look the same at L1, L4, L7, L10.
  - y = **paint** 0 / 1: today's `^paint` members (Harpy `paint_feathers`: the wing feathers take the owner's
    colour; body, crest, talons, eyes stay untinted). Every other kind is 0 everywhere: their side reads from the
    team ring on the ground, which this step does not touch. No kind gains or loses paint.
  - z = **metalness**, w = **roughness**: the source member's values (axe head, bow tips, staff fittings, armour
    trim metal; skin, leather, fur, hide rough). Leather/skin roughness >= 0.6, no wet or plastic sheen on skin.
  - Masks are per vertex: split vertices where two members meet so a mask never blends across a seam (no half-gold
    leather, no team colour bleeding onto the Harpy's body).
- **Weapon merged into the skin**, weighted 100 % to the bone that holds it today (hand / prop joint), so the VAT
  bake carries it: Orc axe (2 m), Goblin dagger (1.3 m), Shaman skull staff, Minotaur's weapon (if its model carries one), Troll club, Archer
  bow + quiver, Centaur bow. Same grip, size and angle as today. No weapon drifts out of the fist on any frame of
  any clip, and it falls with the body in `die` (it is not left hanging in the air).
- **Archers:** the nocked arrow is visible from nock to loose and gone at the loose frame (scale-0 on its own bone,
  baked), so the flying fx arrow (step 8: head, shaft, fletch, arc) is the only arrow after release. No arrow
  stuck to the string, no double arrow, no line. Spare arrow stays stowed (`stowSpareArrow` result baked in).
- **Triangles:** no more than the current game LOD of that kind (merging, not decimating). Only kinds over the VAT
  cap may be simplified, see below.
- **VAT <= 2 MB per kind** (OW13; today Harpy 5.69, Orc Grunt 2.54, Centaur 1.62 MB). In this order, stop when it fits:
  1. fewer vertices from merging (fewer uv/material seams);
  2. simplify hidden or tiny geometry (inner mouth, eyelids, under-wing detail, finger segments; fingers may become
     mitts if the weapon grip still reads);
  3. bake rate: gaits and the march may drop to 12 fps with the shader's frame blend; **attacks, hits and deaths stay
     at 15 fps** and the strike contact frame and the loop seam must land on a baked row.
  Never drop a clip, shorten a clip, or simplify the wing silhouette or the weapon. Harpy: wing outline and the
  feather tips that take the colour are untouchable; cut the body and head interior first.
- **Facing and origin unchanged:** same forward axis, same root at the feet (fliers: same hover origin), same scale;
  a unit standing in a battle LOD sits where the old one did, pixel for pixel at game zoom.
- **Lighting:** the units' existing rig and UNITS_EXPOSURE; the atlas is authored so the same light gives the same
  colours (check the A/B, don't brighten to compensate).

## Step 10 result (artist, 2026-12-14, second pass after CTO OW13a-d)

Builder: `arcade-frontend/tools/battle-lod/` (build / ab / motion / wagon modes, `save.mjs` drives headless Chrome,
muted). Each GLB is a finished character (`userData.battle` on its root): code clips stored, weapons skinned, one
primitive, one material, colour atlas + normal atlas (roughness in its blue), `_MASK` per vertex. Full meshes (no
triangle cut for the VAT, OW13a). Fixes in this pass: the skins keep their original bind (re-binding at the rest pose
bent blended vertices: Dragon wings 6 % short); atlas gutters as wide as the atlas allows (map-zoom mip bleed); the
Minotaur keeps occlusion, roughness and metalness per texel in an ORM atlas (glTF metallicRoughness + occlusion, same
material, one draw; metal alone in the normal alpha left it at 1.2 % / mean 4.4: the occlusion was the larger part).
A/B over % / mean at game zoom 0.67, map zoom 0.126, close-up 2 px/unit:

| kind | model | tris | VAT MB | 0.67 | 0.126 | 2 (close-up) |
|---|---|---|---|---|---|---|
| Orc Grunt | warrok | 3350 | 2.38 | 0 / 1.02 | 0 / 0.63 | 0.09 / 2.71 |
| Archer | centaur | 3518 | 1.60 | 0 / 0.47 | 0 / 0.48 | 0.07 / 0.73 |
| Knight | minotaur | 3000 | 2.20 | 0.02 / 1.59 | 0 / 1.35 | 4.47 / 5.73 |
| Wizard | nightshade | 2996 | 1.77 | 0 / 0.82 | 0 / 0.81 | 0.06 / 2.52 |
| Bowman | archer | 3095 | 2.59 | 0 / 0.49 | 0 / 0.57 | 0.07 / 1.23 |
| Troll | troll | 2997 | 3.24 | 0 / 0.73 | 0 / 0.26 | 0.12 / 1.66 |
| Raider | goblin | 3189 | 2.16 | 0 / 0.85 | 0 / 0.55 | 0.07 / 2.52 |
| Drake | fire-dragon | 6152 | 3.59 | 0 / 0.74 | 0.12 / 0.57 | 0.06 / 1.55 |
| Wyrm | harpy | 6416 | 5.69 | 0 / 0.17 | 0 / 0.13 | 0 / 0.21 |

All kinds 25.2 MB of VAT (OW13a budget 24 MB: 1.2 MB over; the 12 fps gait/march bake, game-dev, brings it under).
Catapult Wagon: merged at load in catapultWagon.ts (`mergeWagon`): one geometry, `aPart` per vertex (8 parts + the
frame), the part matrices per instance in a float texture, moved in the vertex shader: 7 draws -> 1 (+ the spin-blur
effect). A/B old vs merged, worst frame per clip, game zoom: march 1.03 / 1.69, attack 0.75 / 1.62, die 0.78 / 2.03;
map zoom 0 / 0.88 (residue on the tier fittings' bands).
For game-dev (castleVat hook): battleMaterial reads roughness from the normal atlas' blue (`battleRough`), or from
the ORM maps when the material has them (Minotaur); a negative `_MASK.w` marks a one-sided part in a two-sided merge.

### Step 10 review 1 (art-director, 2026-12-14): static PASS for 5 kinds, motion FAIL (harness), fixes for Knight / Drake

Images: `/tmp/castle-battle-lod-review/` (ab-*, strip-*, motion-*.gif), builder 0978fc05.

**Static A/B (Done means 1-5, 11): PASS for Orc Grunt, Centaur, Dark Shaman, Archer, Goblin Raider.**
- Game zoom 0.67 and map zoom 0.126: the old row and the battle row cannot be told apart by eye at any level or side;
  same silhouette, size, facing, foot spot. No seams, specks or dark islands at the 1/4 mip.
- 2 px/unit close-up (3x): Orc skin, leather pads and axe; Archer hood, bow and quiver; Shaman robe and gilt L10
  trim; Goblin scale vest and dagger all keep their material. Tiers L1/L4/L7/L10 match (iron, steel, gilt).
  Orc 3x at 4.1-5.9 % > 24 is normal-map shading on the fur, not a colour or shape change: accepted at 3x, the
  game never shows it that big.
- Team colour: none of the 5 gains a tint; red vs blue rows identical except the ground (as today).

**Motion (Done means 6-9): FAIL, not reviewable.** The motion frames are corrupted by the review harness, not the
models: `review.ts motion()` calls `r.clear()` while the scissor test from the previous viewport is still on, so
only the last quadrant (battle, game camera) is cleared each frame. The other three (old side, old game, battle
side) pile every earlier frame on top of each other (strip-bowman-row1: a fan of bows and arms). The side view is
the one that shows foot sliding, weapon grip and loop seams, so no motion verdict is possible.
- What the one clean quadrant (battle, game camera) shows: Orc axe and Goblin dagger stay in the fist through the
  strike frames; the Archer draws with the nocked arrow on the string. Nothing wrong seen there.
- Fix (artist, tooling only): `r.setScissorTest(false); r.clear();` at the start of each frame (or clear each
  viewport inside the loop). Then re-render all 4 rows for the 5 kinds, side + game, old | battle, plus the loop
  seam frames (last vs first) of rows 0 and 3 and the frames around each strike and the death fall.

**Knight (Minotaur), held, fix route:** the per-vertex metalness in `_MASK.z` can't hold the source's per-texel
metal (studs and buckles on leather share vertices with it), so metal reads as flat grey leather (3.0 % at game
zoom, the gilt horns at L10 differ most). Put metalness per texel in the **alpha of the normal atlas** (RG normal,
B roughness, A metalness: no new texture, same draw), dilated like the colour islands, and have castleVat read it
in place of `_MASK.z` for every kind. `_MASK.z` stays as the fallback. Target the same ≤ 1 % at game zoom.
(Amends the brief: the normal atlas with packed roughness/metal is allowed; it is still one material and one draw.)

**Drake (Fire Dragon), held, fix route:** the 6152 -> 3382 cut takes the wing membrane edges, so the wing outline
shrinks and the scalloped trailing edge goes straight (10.6 % at map zoom L1, where the wings are most of the
unit). Do the cut elsewhere:
1. Lock every wing border vertex and the finger bones' edge loops in the simplifier (meshoptimizer lock flags);
   the wing silhouette is untouchable (brief).
2. Take triangles from the body interior, the neck/tail cross-sections (fewer sides on the tube), the head
   interior, the claws and the under-belly instead.
3. If the membrane is alpha-tested today, keep its alpha in the colour atlas A with the same cutoff and keep the one
   material double-sided, so the outline is the texture's, not the mesh's.
4. Then use the bake-rate lever (march/gait at 12 fps, wingbeat still continuous) for the rest of the 2 MB.
Target ≤ 1 % at game zoom and the wing outline matching at map zoom.

**Troll and Harpy (CTO ruling on the cap):** art direction's view for that ruling: a Troll at 43 % triangles
(25 % of pixels off at game zoom) is a visible downgrade of a model the owner praised, and the Harpy's wings and
coloured feathers can't lose vertices. Prefer a per-kind VAT cap exception (Troll ≤ 3.3 MB, Harpy ≤ 5.7 MB, or the
12 fps gait/march bake) over any further cut. Neither ships cut below what passes Done means 1.

**Wagon:** not started; reviewed when it is.

### Step 10 review 2 (art-director, 2026-12-14): PASS (pending owner motion check), all 9 kinds + Catapult Wagon

Images: `/tmp/castle-battle-lod-review-2/` (ace55fa9). Every clip of every kind read as old | battle pairs, side and
game camera: gait, attack and die at 24 frames, march/shriek, loop seams (last 2 vs first 2).

**Catapult Wagon (game code, ships next deploy): PASS.** Attack, hit, move, march (2 / 0.67 / 0.126) and die frame
by frame: the battle draw matches the old parts. Arm cocks back, throws over the top, settles; wheels turn the same;
flag in the owner's red, frame grey wood; die collapses the same way (wheels off, flag down). Worst frame 1.62 % /
mean 1.97 (hit), the level fittings' bands; not visible at 0.67. Worst flaw: none visible, all 9 clips.

**Stills (Done means 1-5, 11): PASS, all 9.** Game and map zoom ≤ 0.12 %; same silhouette, tier armour, facing.
Drake wing outline restored (rebind fix); Harpy feathers keep the owner's colour, body untinted.
**Knight second texture: accepted.** One material, one draw, so it meets the rule. At 1.4 px/unit the heat map
shows only fine edge and fur shimmer (4.6-8.7 % > 24, means 6-8.5). The 3x "lighter, flatter" can't be seen at game
zoom (≤ 0.12 %). If a closer camera ever ships, revisit the occlusion strength.

**Motion (Done means 6-9): PASS, pending owner.** Per kind, old vs battle across every frame of every clip: no
pair differs in pose, timing or weapon. Worst flaw per kind (frames checked: all 12/24 per clip + seams):
- Orc Grunt: none visible. Axe in the fist through the overhead swing and the death fall.
- Centaur: none visible. Gallop and kick seams continuous, hooves together on the seam frames.
- Minotaur: none visible. The punch and the backward death match the old LOD frame for frame.
- Dark Shaman: none visible. Staff stays in hand in the cast (arms spread) and the fall.
- Archer: none visible. Bow draws, nocked arrow on the string to the loose, bow falls with her.
- Troll: none visible. Club over the shoulder through the smash; walk seam continuous.
- Goblin Raider: none visible. Dagger in the fist on every stab frame.
- Fire Dragon: none visible. Wings beat on every frame of hover and attack; no glide frame.
- Harpy: none visible. Wingbeat continuous through rake and shriek, body bobs with it.
Pre-existing (old LOD the same, not this step): none new found.
- Tooling note: the side camera frames the units too high, so feet and the body on the ground are cut off at the
  quadrant edge. Foot contact was checked on the game camera, where both LODs plant the same. Fix the framing in
  review.ts (`top = alt + height * 0.45`, box 1.8 h) before the next motion review.

Owner check: in a live Castle Squabble match after the deploy (battle LODs are not in the Menagerie). Watch an Orc
or Troll swing, an Archer loose, a Harpy rake, a wagon throw, and a death.


### Step 10 castleVat hook (game-dev, 2026-12-14): the game draws the battle LODs

- castle.ts builds CastleUnits with the battle LODs (`/art/characters/battle/<model>-battle.glb`); a kind whose file is
  missing falls back to its game LOD. `?lod=game` on the page draws the game LODs (A/B review only).
- One material per kind (battleMaterial): `_MASK` x armour, y team paint, z metal, w roughness (negative w: one-sided part
  culled in a two-sided merge); roughness from the normal atlas blue (`battleRough`) or the Knight's ORM texture. No
  per-member uniform arrays, no per-tier copies (tier = per-instance float).
- OW13c: gait (row MOVE) and march baked at 12 fps (GAIT_FPS; the march was 30), attack / die / shriek at 15. VAT measured
  in the bench: total 22.71 MB (cap 24), biggest Wyrm 5.32 MB (cap 6), side 1024 (cap 4096). castleVatBudget.test.ts
  recomputes it from the live shapes (fixture), castle-bench.mjs asserts it from `__castleUnits.vatMB`.
- OW13d: the bake is a generator (a step = a pose, ~1200 vertices of a row, or one setup part) run by one shared
  BakeSlicer: ≤ 6 ms a frame, less when the rest of the frame left no room. `castle-bench.mjs --bake` (4x from the first
  frame): longest slice 10.4 ms, 0 frames pushed over 33 ms by a slice, all 9 kinds baked in 12.8 s.
- OW14 (bench, 4x throttle, battle LODs): units calls 9.6 game zoom / 10 map zoom (9 kinds + the one-draw wagon; game
  LODs: 15), units 0.77 / 1.34 ms. The wagons' spin blur and dragon breath are tagged fx (perfFx): fx 6.3 calls.
- Wagon: the part-matrix texture uploads only the drawn rows (CTO 6d24f582 note).
- Review material for the art-director: `/tmp/castle-lod-review/motion/<kind>/{0,3}-24` (game LOD at the old rates,
  gait 15 / march 30, left; battle LOD at 12 fps, right; side camera framed lower per review 2) and `-seam` (loop seam);
  `/tmp/castle-lod-review/ingame/{game,map}-zoom{,-middle}/{game,battle}-lod/` (still + 24 frames m00-m23, bench
  scene: L1/L4/L7/L10 units of both sides, fighting and marching).

### Step 10 review 3 (art-director, 2026-12-14): in game, 12 fps gait/march, PASS (pending owner motion check)

Images: `/tmp/castle-lod-review/` (e535677c). Side camera now frames the whole body (review 2 fix holds).

- **In-game stills, game and map zoom, both teams, L1/4/7/10: PASS.** The battle LODs and the game LODs read the
  same: silhouettes, tier armour, Harpy colour, wagon. No message or overlay was added over the play view.
- **Baked rows per march cycle at 12 fps** (clip length x 12): Orc 8.6, Archer 8.7, Troll 8.8, Shaman 9.1,
  Minotaur 10.3, Centaur gallop 10.8, Goblin 11.5. At a ~35 % stance that is ~3 baked rows per stance, so the step-3
  rule "stance has ≥ 2 baked frames" **still holds** for every walker. Planted feet sweep back linearly in both
  LODs, so the stance doesn't slide.
- **March, side camera, old 30 fps vs battle 12 fps, 24 frames + seam:**
  - Orc Grunt: worst flaw is that the stride's extremes are rounded. At f004-f005 the back leg reaches a few px
    shorter and the pose runs about half a frame late. It reads as the same run, with no pop.
  - Goblin Raider: none visible beyond the same slight rounding (f012-f013 crouch); seam continuous.
  - Centaur gallop: seam frame 2 has the hind legs a little more tucked than the old LOD (the suspension extreme
    is rounded); no jump at the loop.
  - Minotaur, Troll, Archer, Dark Shaman: none visible (f000-f023 + seam).
  - Fire Dragon / Harpy (hover at 12 fps): wings beat on every frame and the body bobs. No glide frame and no
    seam jump.
- **Not visible in the recordings:** strobing at play speed. The in-game m00-m23 frames are too far apart
  (units move a whole body length between frames) to judge cadence. That is the owner's check.
- **Fallback if the owner sees stepping in the march** (game-dev): bake the march row at 15 fps for the three
  kinds with the fewest rows: Orc Grunt, Archer, Troll (8.6-8.8 rows a cycle -> 10.8-11). That costs about 25 %
  more on their march rows only. Check the VAT total stays ≤ 24 MB (22.71 now).

Owner check (live Castle Squabble, after the deploy): watch a marching column of Orcs, Archers and Trolls at game
zoom for stepping in the legs, and a Centaur gallop.

## Catapult Wagon

It is a roster kind but not a VAT horde: catapultWagon.ts moves rigid parts (frame, wheels, arm, rock, flag), 6 draws
for all wagons. Battle LOD: the parts merged into 1 primitive in the kit colormap (already one atlas), each vertex
carrying its part index so code still turns wheels and swings the arm; flag in the owner's colour via `_MASK.y`;
frame stays unpainted grey wood. Motion must be identical (wheels roll with ground speed, no skid; arm throw; rock
leaves at the top of the swing). If this cannot share one draw with the posed parts, say so in the report: the CTO
decides whether the wagon is counted outside the <= 12.

## What stays as is

Team ring on the ground (canvas2d), shot/arrow/breath/boulder/sweep fx, dust, chevrons, level banners on buildings,
tier size curve (`kindScale`), every clip's timing, the Menagerie (it keeps the full/game LODs; battle LODs are for
Castle Squabble only). No HUD or message change in this step: nothing new is drawn over the play view.

## Sources and credits

No new sources. Same models: Centauro (AndresHM99, CC-BY), Harpy (caffeinepainter, CC-BY, Mixamo rig), Erika the
archer (Mixamo, private), Warrok / Minotaur / Nightshade / Troll / Goblin / Fire Dragon as credited today, Kenney
Castle Kit (CC0, wagon). Each credit's "changed:" line adds "battle LOD (atlased, merged)". Mixamo-derived battle
GLBs go to the private art stage like the game LODs, never into git.

## How it is reviewed

1. **Static A/B per kind** (artist, `scripts/art-image.sh` or the PERF-1 A/B harness): old vs battle LOD, same pose,
   same camera, at game zoom and map zoom, levels 1 / 4 / 7 / 10, two side colours (red, blue; Harpy shows both).
   Numbers next to each pair: lit pixels differing > 24/255 <= 1 %, mean diff <= 3/255. Plus a 3x close-up crop per
   kind (face + weapon) to judge the 1024 atlas.
2. **Motion, before the code hook** (art-director): `art-motion.py` cannot film the battle LOD (Menagerie keeps the
   old LODs), so the artist supplies the same 12-frame strips and GIFs per clip (gait, march, attack, hit, die,
   shriek/draw where present), side + game camera, rendered from the battle GLB's own VAT bake.
3. **In game, after castleVat is hooked** (second review, plan step 10): bench with full art; local build A/B
   screenshots per kind at game zoom and map zoom in a real battle; a recorded fight (archers and Centaurs
   shooting, Orcs and Troll swinging, Harpies raking, units dying) from the game camera.

## Done means

1. Every kind at game zoom: old vs battle LOD indistinguishable at a glance; A/B numbers within item 1 above. Same
   silhouette, colours, size, facing and foot position.
2. Map zoom: same, nothing goes dark, speckled or fringed at the 1/4 mip (no atlas seams, no black islands).
3. 3x close-up: faces, horns, fur, leather, feathers still read as their material; not blurry mush, not flat toy
   colours, no painted outlines or highlights. Skin and leather matte, metal reads as metal.
4. Tier look unchanged: L1 / L4 / L7 / L10 armour (iron, steel + brass, steel + gilt; beasts darker hide, capped
   tusks/talons) matches the old LOD per kind; an L10 unit still looks stronger than an L1 at game zoom.
5. Team colour unchanged: Harpy wing feathers in the owner's colour, body/crest/talons/eyes untinted, no bleed at
   the seam; no other kind gains a tint; the ground ring is untouched.
6. Weapon in hand on every frame of every clip, side and game camera (strips + frames around each strike and the
   death fall): no gap between fist and haft, no weapon through the body, the weapon falls with the body.
7. Archer: nocked arrow visible nock to loose, gone at the loose; in game the bow looses a real arrow that flies an
   arc and lands (shaft, head, fletch); no line, beam or double arrow. Centaur draw-and-loose same.
8. Motion identical to today: same stride, contact and no foot sliding at walk and march; fliers beat their wings
   on every airborne frame with the body bobbing; no new pops at loop seams; deaths fall the same. Any clip baked
   at 12 fps shows no stepping/strobing from the game camera.
9. Every unit faces its direction of travel; nobody walks backwards or sideways after the swap.
10. Catapult Wagon (if merged): wheels roll without skid, arm throws, rock leaves the cup, flag in the owner's
    colour, frame grey.
11. Numbers in the artist's report, per kind: primitives 1, materials 1, atlas px, atlas KB, tris (old -> new),
    VAT MB (<= 2), bake fps per clip. Credits updated.
12. Nothing new over the play view.

Verdict on motion: art-director may FAIL alone; a PASS is `PASS (pending owner motion check)` with the GIF paths, and
the owner checks it live in a Castle Squabble match (the battle LODs are not in the Menagerie).

---

# Step 11 brief (2026-12-14): Harpy shriek sound (game + Menagerie Shriek button)

> Plan: [docs/arcade/open-work-2026-12-14.md](../arcade/open-work-2026-12-14.md) step 11. Tech: [OW15](../tech/open-work-2026-12-14.md)
> (one CC0 file ≤ 60 KB, decoded once and reused, ≤ 1 play per 0.5 s globally, ≤ 2 at once, volume ≤ 0.5, only for a
> shrieking Harpy inside the camera view). The clip itself is step 9 above; this adds its voice. Written 2026-12-14
> (art-director, mode=brief).

## What it sounds like

- **A raptor/banshee screech:** a harsh, rasping, high scream with breath and grit in it, the kind a barn owl or a
  hawk makes, slightly darker than the bird so it reads as a woman-sized creature and not a sparrow. Rising onset,
  a sustained ragged middle, a falling tail. Think "something in the sky that wants you dead", not "a bird".
- **Not** a human scream (no vowel, no words, no woman's voice, no horror-film shriek), **not** cartoony (no
  chipmunk pitch-up, no slide whistle, no comic squawk, no "caw"), **not** a synth/sci-fi sweep or a ring-mod "magic"
  sound, not a dinosaur roar (low and boomy is the Dragon's register, `roar.mp3`).
- **Clearly different from every other Castle sound** (castle.ts today: whoosh1-3 arrows, thud1/2 boulders, zap1/2
  magic, ratchet, groan1/2 deaths, wrench builds, e_gasp strike call, boom1-3, lowboom1/2, chips1/2): it is the only
  high, tonal, sustained voice in the game. Energy mostly 1.5-6 kHz with a raspy noise band; nothing dominant under
  300 Hz. It must not be mistaken for e_gasp (human) or groan (death).
- **Timing:** 0.5-0.9 s total, matching the clip's Shriek phase (0.35-0.80 s). Play starts on the clip's shriek
  frame (`SHRIEK_AT` 0.40 s, the ripple start); the file's onset is within the first 30 ms (trim leading silence),
  peak by ~0.1 s, fade-out tail ≤ 0.3 s with no hard cut or click at the end.
- **Mix:** mono, loudness-normalized like the rest of `public/sfx` (cut and normalized; peak ≤ -1 dBFS), clean: no
  background birds, wind, traffic, room hiss or a second call. At the game's volume (≤ 0.5) it sits clearly above the
  arrow whooshes but below a boom/strike; a few Harpies at once (2 plays max) must not turn into a wall of noise.

## Source (pick one recording; a little shaping is allowed)

- **Freesound, CC0 only** (filter `license:"Creative Commons 0"`): e.g.
  https://freesound.org/search/?q=barn+owl+screech&f=license%3A%22Creative+Commons+0%22 ,
  https://freesound.org/search/?q=hawk+screech&f=license%3A%22Creative+Commons+0%22 ,
  https://freesound.org/search/?q=eagle+scream&f=license%3A%22Creative+Commons+0%22 .
  BigSoundBank (CC0, already credited in sfx/CREDITS.txt) is also allowed. Not CC-BY-NC, not "Sampling+", not
  ripped game/film sounds, nothing AI-generated of unknown origin.
- Shaping allowed: trim, fade, pitch down 2-5 semitones to give it body, a light layer of the same recording an
  octave down for weight. No reverb tails (the battlefield is open air), no added effects that make it synthetic.
- File: `arcade-frontend/public/sfx/harpy_shriek.mp3`, mono, 44.1 or 48 kHz, ~64-96 kbps: a 0.8 s file is ~10 KB,
  far under the 60 KB cap. The Menagerie (matchmaker-frontend) plays the same file; the game-dev decides whether it is
  copied into matchmaker-frontend/public/sfx or loaded from the arcade build, but it is one recording, byte-identical.
- **Credits:** a line in `arcade-frontend/public/sfx/CREDITS.txt` (and next to the Menagerie copy if there is one):
  title, author, Freesound URL with sound id, CC0 1.0, and what was done (trimmed, pitched -N st, normalized). The
  Credits page entry for the Harpy names the sound too.

## Where it plays

- **Game:** on each `shriek` event of a Harpy that is inside the camera view, at the shriek frame, volume ≤ 0.5,
  ≤ 1 per 0.5 s globally, ≤ 2 at once (OW15). Off-screen Harpies are silent. No text, toast or banner comes with it:
  the ripple (step 6) and the sound are the whole cue. Nothing new over the play view.
- **Menagerie:** the Harpy's Shriek button plays it in sync with the clip's shriek frame, once per press (a held or
  spammed button obeys the same 0.5 s / 2-at-once limits). No other Menagerie button gains a sound in this step.
- Headless/harness runs stay `--mute-audio`.

## What stays temporary

Nothing: this is the Harpy's permanent shriek. Other creatures (Wendigo's "Shriek" roar, Dragon) are not changed here.

## How it is reviewed

The art-director cannot listen, so the artist gives: the Freesound page URL (licence visible), the final file's
duration, size, sample rate, channels, peak and integrated loudness (`ffprobe` + `ffmpeg -af ebur128`), and a
spectrogram PNG of the final file next to one of `e_gasp.mp3` and `whoosh1.mp3`
(`ffmpeg -i f.mp3 -lavfi showspectrumpic=s=800x300:legend=1 f.png`). The owner listens live: Menagerie Shriek button
and a Castle match with Harpies shrieking.

## Done means (step 11)

1. One file `harpy_shriek.mp3`, ≤ 60 KB, mono, 0.5-0.9 s, onset ≤ 30 ms, fade-out with no click, peak ≤ -1 dBFS.
2. Source is CC0 (Freesound page shows "Creative Commons 0", or BigSoundBank); credit line in sfx/CREDITS.txt with
   author, URL with sound id, licence and edits; Credits page entry for the Harpy names it.
3. It is an animal/creature screech: spectrogram shows a harsh tonal band with noise (1.5-6 kHz), no speech-like
   vowel formant stack, no low boom; the source page describes a bird of prey/owl (or similar), not a person.
4. Not cartoony: no pitch-up, no slide, no comic squawk; any pitch shift is downward only.
5. Clean: no second call, background birds, wind or hiss visible in the spectrogram outside the call.
6. Distinct from the other Castle sounds: its spectrogram clearly differs from e_gasp and whoosh1.
7. Game: plays on a visible Harpy's shriek frame only, ≤ 0.5 volume, ≤ 1 per 0.5 s, ≤ 2 concurrent, decoded once
   (vitest with a fake clock, per OW15); no text or overlay added with it.
8. Menagerie: Harpy Shriek button plays it in sync with the shriek frame, once per press, same limits.
9. Owner listens live and accepts (`RESULT: PASS` from the art-director is pending that).

## Step 11 review 1 (2026-12-14, art-director, babecf3e): PASS (pending owner listen)

Checked: spectrogram /tmp/harpy-review/harpy_shriek_vs_egasp_whoosh1.png, the file (cmp: both copies byte-identical),
both CREDITS.txt, creditsData.ts, castleShriekVoice.ts, castle.ts hook, menagerieShriek.ts, the Freesound page (CC0 shown).
1. PASS: 0.83 s, 8,926 B, mono 44.1 kHz; onset ~20 ms; 0.25 s fade, no tail cut; true peak -7.4 dBFS (≤ -1; loudness-matched to the set at -16.4 LUFS).
2. PASS: Freesound 397690 "Owl Screeches" (Yacob_l) page shows Creative Commons 0; credit lines with URL and edits in both CREDITS.txt; Credits page has the sound and a note on the Harpy.
3. PASS: harmonic screech, fundamental ~1.6 kHz with a rasp band to ~9 kHz; nothing under 300 Hz; barn owl source, not a person.
4. PASS: pitched down 4 st only; steady sustain, no slide or squawk shape.
5. PASS: one call, no second screech, background or hiss visible outside it (faint residue above 9 kHz is at -80 dBFS).
6. PASS: clearly unlike e_gasp (broadband burst then low breath) and whoosh1 (low-band noise swell); it is the only tonal high voice.
7. PASS: plays on the shriek event only for an on-screen Harpy (head position), delayed to the scream frame, vol 0.45, gate 0.5 s / 2 at once; decoded once in audio.ts; vitest with a fake clock; no text or overlay added.
8. PASS: Menagerie Shriek button preloads/decodes once, starts at SHRIEK_AT after the press, same gate; Wendigo's Shriek untouched.
9. Pending: owner listens live (Menagerie Harpy Shriek button and a Castle match with Harpies).
Note for later (not a fail): the sustain is flat (peak at 0.575 s); if the owner finds it "beepy", the next pass picks a raspier screech or adds a small pitch fall in the tail.
