# Art brief: Castle Squabble levels 1-10 that show (buildings, units, level-up moment)

> Plan: [docs/arcade/castle-squabble.md](../arcade/castle-squabble.md#feedback-2026-12-12-level-10-everywhere-upgrades-that-show-forward-only-owner),
> step 2 (this brief), used by steps 4 (building tiers), 4b (review), 5 (unit tiers + level-up), 6 (motion review).
> Hard limits: [docs/tech/castle-squabble.md](../tech/castle-squabble.md) L3 (buildings) and L4 (units), copied below.
> Earlier briefs still hold: [castle-buildings.md](castle-buildings.md) (grey stone, owner colour on roofs/trim/doors/
> flags only, no plinth/dot/outline/area fill, inside the cell), [castle-squabble.md](castle-squabble.md) (scale at the
> 1050-unit camera: a game unit ~0.65 css px), README "Fliers never land" and "Natural secondary motion".
> Written 2026-12-12 (art-director, mode=brief). Supersedes the step 7 level 1-3 banners and rank chevrons of
> castle-squabble.md (never shipped).

Owner: "the monsters they spawn should show they have been upgraded (minimum make them bigger, ideally do more).
buildings also need to show they have been upgraded. use your judgement make it look good".

## What is live (e5b79210) and why it fails

There is no level toggle in the Menagerie or the review pages, so no live L4/L7/L10 render exists to look at; this
judgement is from the live code (castleBuildingsLogic.ts `LEVEL_RISE`/`LEVEL_TINTS`, castleLevel.ts `unitScale`).
- Buildings: +3% height per level (L10 +27%, ~+16 px at the game camera) and a stone tint from L4: pale limestone
  (1.10/1.07/0.98, invisible), honey (L7), and at L10 **gold stone** (1.30/1.04/0.50). L1 vs L4 can't be told apart;
  L10 reads as a gold-painted toy and breaks "stone stays grey". FAIL; the tints go (all three), the rise stays.
- Units: only bigger (L4 1.21x, L7 1.42x, L10 1.63x). In a mixed lane L1 vs L4 is a 10 px difference with nothing
  else; nothing says "veteran". Walk/run clips play at the L1 rate, so a 1.63x Grunt's feet skate. FAIL.

## The rule (squint test at the game camera)

Levels read by **added pieces and materials**, in three tiers plus L10: **L1-3 plain, L4 fortified (stone shape
changes), L7 dressed (iron + the owner's pennants), L10 gilded (gold catches the light at the very top)**. Units use
the same tiers: 0 = L1-3, 1 = L4-6, 2 = L7-9, 3 = L10 (L4 test: 1->0, 4->1, 7->2, 10->3). Between tiers each level
adds one small visible piece (buildings) or only size (units). Never: glow, emissive, light, sparkles, stars, numbers,
crowns, outlines, stickers, stone tint, a gold roof, owner colour on stone or armour.

## Materials (one shared building material, one shared VAT material; no new textures)

| Material | Value | Where |
|---|---|---|
| Stone | the existing grey stone shader with ambientCG Rock035 grain (as walls), never a flat kit colour | pillars, crenels, buttresses, quoins |
| Dressed stone | same stone, value +12%, crisper edge shading | L9 corner quoins, pillar caps |
| Dark iron | `#4f5357`, roughness 0.6, slight cool spec | bands, straps, caps, poles (matches the arrow head) |
| Steel | `#8d949c`, roughness 0.45 | unit armour tier 2-3 plates |
| Aged brass | `#b8893b`, roughness 0.5 | tier 2 trim, wagon caps |
| Gilt | `#d4a73a`, roughness 0.35, a warmer highlight from the bake sun only | L10 finial, ridge cap, trim; tier 3 unit trim |
| Timber | the existing unpainted grey wood (siege-frame shade) | scaffold boards, poles' feet |
| Owner colour | palette via the shader, matte cloth | pennants (L7+) and the L8 shield field only |

Wetness none (dry daylight), wear: iron slightly darker in the creases, brass/gilt worn lighter on edges. Lighting is
the existing bake sun; nothing is lit at runtime.

## Buildings: one cumulative piece per level (step 4)

Positions are in the cell, so one scheme fits every kind; the artist places them per kind so they never cover the
door, the flag, or the kind's identifying feature (Bank coin + gold heaps, Archery targets, Workshop trebuchet,
Quarry rocks/stairs, Shrine stones, Arrow Tower ballista). Everything inside the footprint (`bounds().half` unchanged).

| Level | Adds (cumulative) | Reads as |
|---|---|---|
| 2 | A stack of three dressed stone blocks + two timber boards at the front-left corner | "work in progress" |
| 3 | A short square stone pillar (~0.45x eaves) at the front-right corner, plain stone cap | small |
| **4** | **Fortified.** Roofed or flat-topped kinds without battlements (barracks, range, archery, kennel, stable, mage, workshop, shrine, bank, quarry): a crenellated parapet ring (kit `tower-*-top` crenels or `wall` battlements, scaled) under the roof line or on the wall tops. Kinds that already have battlements (tower, roost, aerie): two sloped stone buttresses on the front corners instead. The L3 pillar gets a twin at front-left (replacing the L2 stack) and both grow to ~0.6x eaves with crenel caps. | notched skyline, heavier stone base |
| 5 | Dark iron caps on both pillars + an iron ring band round the base course of the main body | dark line at the foot |
| 6 | Arrow slits (2-3 dark recessed slots) on the main body's camera face, or on the parapet for short kinds | |
| **7** | **Dressed.** Two dark-iron straps with rivets round the main body (tower/keep), and a pennant pole on each pillar flying a swallowtail pennant in the **owner's colour** (kit `flag-banner-long`/`flag` cloth, painted via the shader like flags today) | owner colour at both front corners, dark bands |
| 8 | An iron-rimmed kite shield over the door, its field in the owner's colour (code-built, <= 40 tris) | |
| 9 | Dressed-stone corner quoins on the main body (paler alternating blocks) | crisp light corners |
| **10** | **Gilded.** A gilt finial (spike + orb) on the highest roof point or tower top, a gilt ridge cap on roofs, gilt caps on the pennant poles and the shield rim. Roofs keep the owner's colour (never a gold roof); stone stays grey. | a small gold glint on top only |

Silhouette at the game camera (~60 px building): L1 bare, L4 notched top + two pillars, L7 + two owner-colour
pennants, L10 + gold point at the top. The +3%/level rise stays.

Limits (tech L3, hard): <= 1500 tris per baked L10 building (budget for the added pieces: parapet <= 250, each other
piece <= 80, total added <= 700); one bake <= 8 ms at 4x CPU throttle, <= 8 ms of baking per frame in total,
BAKES_PER_FRAME <= 3, stand-in one level down while baking; spriteMB <= 48, canvas2d <= 5 ms at the bench with levels
mixed; <= 300 KB extra download (expected ~0: kit pieces already in public/models/castle/, the rest code-built),
CC0 credited. No new texture.

## Units: tier on a per-vertex mask in the VAT shader (step 5)

Tier (0-3) and scale go into the existing instance data (aPaint -> vec4 or one float attribute), written only on slot
(re)assign. The tint is in the shader from a per-vertex **armour mask** (a vertex attribute or the atlas alpha), two
values: 0.5 = plate/hide region, 1.0 = trim/tip region. It is separate from the owner-pigment mask (`^paint`): armour
never takes the owner's colour, pigment never changes with tier. Not emissive, no cloned materials, no extra texture
> 256 KB per kind, VAT <= 2 MB per kind, units draw calls <= 12, units ms <= 4 (tech L4, hard).

The masked region must cover **>= 15% of the unit's visible surface from the game camera** (top three-quarter view),
or the tier won't read at ~50 px; pick the largest non-skin regions. Tier 3 trim vs tier 0 differs by >= 0.15 in
greyscale value on the masked region.

| Kind | Mask (plate / trim) | Tier 1 (L4) | Tier 2 (L7) | Tier 3 (L10) |
|---|---|---|---|---|
| Orc Grunt (footman) | shoulder pads, belt, bracers / axe head, buckles | dark iron | steel + brass trim | steel + gilt trim |
| Archer (bowman) | leather chest strap, bracers, quiver / bow tips, buckles | dark iron studs + darkened leather | steel + brass | steel + gilt |
| Goblin Raider (raider) | rags/belt, bracers / dagger blade | dark iron | steel + brass | steel + gilt |
| Dark Shaman (wizard) | robe hem + cuffs / staff head | iron-grey hem | steel hem + brass staff head | gilt hem + gilt staff head |
| Centaur (archer) | human torso chest band + bracers, horse-barding region of the barrel / bow | dark iron | steel + brass | steel + gilt |
| Minotaur (knight) | armour bits + loincloth belt / horns | iron, horn tips darker | steel, iron-capped horns | steel, gilt-capped horns |
| Troll (troll) | hide / tusks, claws, horns if present | hide value -10%, tusks yellowed bone | hide -20%, iron-capped tusks/claws | hide -28%, gilt-capped tusks |
| Fire Dragon (drake) | hide / horns, claws | hide -10%, horns darker bone | hide -20%, iron-tipped horns/claws | hide -28%, gilt-tipped horns |
| Harpy (wyrm) | feathers (not the `^paint` cloth) / talons, beak | feathers -10% | feathers -20%, iron talons | feathers -28%, gilt talons |
| Catapult Wagon | wheel rims, axle caps, arm bands / arm tip, corner plates | dark iron fittings | brass caps + rivet rows | brass + gilt arm finial; wood stays unpainted grey |

Darker hide keeps its hue (multiply value, saturation +5% at most): beasts look older and harder, not black.

**Size** (restated 2026-12-12, owner's minimum "make them bigger" overrides the old gate cap). The old rule
min(1.63, 0.9 x wall top / height) came out below 1 for every kind (wall top 47.6 units; a Grunt is 80 at L1), so
nothing grew: dropped. New rule, per kind, relative to its own L1 size, linear in level:
`scale(lvl) = 1 + (S10 - 1) x (lvl - 1) / 9`, with `S10 = clamp(140 / L1 height, 1.35, 1.63)`.
Every kind grows at least 1.35x by L10 and at most 1.63x, and no L10 unit is drawn taller than ~140 game units (~91
css px at the game camera), so the big kinds grow less: Grunt 80 -> 130 (1.63), Goblin 62 -> 101 (1.63), Archer 72 ->
117 (1.63), Shaman 84 -> 137 (1.63), Centaur 88 -> 140 (1.59), Minotaur 92 -> 140 (1.52), Troll 100 -> 140 (1.40),
fliers 1.63 (Dragon 60, Harpy 76), Catapult Wagon by its height with the same formula. Server unit radius unchanged.
Units are already taller than the castle walls at L1 (the game's readable-unit scale), so the check is the lane and
the keep instead: an L10 Troll or Minotaur stays shorter than the castle keep's roof peak and doesn't hide the
paving lane or units behind it.

**Clip rate.** Walk/run playback x 1/scale per unit (same instance data, written at slot assign): feet stay planted
at every level. Fliers' wingbeat x 1/sqrt(scale), never below 0.8 (bigger wings beat slower, still always beating).
Attack/hit/death clips keep their rate (server timing).

## Level-up moment (step 5)

On the `upgrade` event: a pooled dust puff (<= 40 particles, inside P7's 1200 cap, <= 0.2 ms, fx calls <= 10): pale
grey-ochre `#b9ad97` at alpha 0.55, puffs out low from the building's base and rises ~0.4 cell, expands, fades in
0.8 s; a few darker grit specks `#7a7062` fall. The building **settles** as the new bake swaps in: drawn 1.04x tall
-> 1.0 over 0.25 s ease-out (a thump, not a bounce). No glow, flash, light, ring, sparkle or text.

## Where it is reviewed

- Menagerie Buildings group: a level control 1-10 per building kind (step 4); flagged for the owner, unflag on OK.
- Menagerie creatures: each Castle Squabble unit at L1/L4/L7/L10 side by side, gaits playing (step 5).
- Review images the artist sends (step 4): every kind at L1/L4/L7/L10 at the game camera (1.4 px/unit sheet and the
  1512x860 game zoom), one owner colour on grass and one on paving, and L10 of each kind next to the castle with
  an L10 Troll. Step 5: `scripts/art-motion.py` per kind at L1 and L10 (side + game camera), a clump of 8 L10 Grunts
  at the game camera, and the live puff.

## Sources and credits

Kenney Castle Kit (CC0, already in `public/models/castle/`: `tower-*-top`, `wall`, `wall-pillar`, `flag`,
`flag-banner-long`), ambientCG Rock035 (CC0, already credited in `art-textures/ice/CREDITS.txt`), code-made pieces
(stone blocks, buttress, arrow slit, shield, finial, ridge cap, iron bands): listed as code-made in CREDITS. Masks and
tiers are code; no new download expected. Nothing temporary except the one-level-down stand-in during a bake.

## Done means (checked on review images and art-motion.py recordings)

Buildings (step 4b):
1. Every kind at the game camera: L1, L4, L7, L10 told apart at a glance (bare / notched top + pillars / + owner
   pennants + iron bands / + gold point on top); every level 2-10 adds a piece you can point at in the 3x sheet.
2. Stone is the same grey at every level (no limestone/honey/gold tint left); roofs, doors, flags keep the owner's
   colour; no gold roof; gilt only on finial, ridge, caps, shield rim.
3. New pieces carry the Rock035 stone grain and iron/gilt materials; nothing reads as flat Kenney plastic colour.
4. Nothing bleeds outside the cell; no piece covers the door, flag or the kind's identifying feature (coin, targets,
   trebuchet, rocks, shrine stones, ballista).
5. L10 tri count <= 1500 per kind; bake and sprite limits of L3 reported by the artist.

Units (step 6, in motion):
6. Same kind at L1 vs L4 vs L7 vs L10 told apart at the game camera on grass and paving: armour iron / steel+brass /
   gilt trim on armoured kinds, darker hide + capped horns/claws/tusks on Troll, Fire Dragon, Harpy, iron/brass
   fittings on the Wagon; the owner pigment unchanged at every tier; no glow.
7. L10 units walk/run with planted feet (side view, no skating); fliers keep a continuous wingbeat, slower but not
   below 0.8x; attacks unchanged.
8. Every kind is visibly bigger at L4, L7 and L10 than at L1 (L10 at least 1.35x, at most 1.63x, at most ~140 game
   units tall, per the Size rule); an L10 Troll and Minotaur by the castle stay below the keep's roof peak and don't
   hide the lane.
9. A clump of 8 L10 Grunts at the game camera is countable (heads counted within +-1).
10. Level-up reads as a dust puff and a short settle on the building; no flash, ring, light or text.
11. CREDITS lists the code-made pieces; Menagerie shows building levels 1-10 and units at L1/L4/L7/L10, flagged.
