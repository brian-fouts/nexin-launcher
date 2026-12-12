# Art brief: Skimmer Skirmish (rune skiffs, arena, effects)

> Plan: [docs/arcade/skimmer-skirmish.md, "Plan: v1 build"](../arcade/skimmer-skirmish.md#plan-v1-build-planned-2026-12-12),
> step 2 (this brief). Used by art steps 4 (source pick + look checkpoint), 5 (skiffs + base tiles), 8 (projectiles
> + effects), 10 (map pieces), 13 (sounds), 14 (Loadout icons + UI frame). Written 2026-12-12 (art-director,
> mode=brief). Numbers and names: the plan's "Rules" (step 1). Tech limits: [docs/tech/skimmer-skirmish.md](../tech/skimmer-skirmish.md)
> (A1-A3, C1-C5). The owner may still send style screenshots: they set mood only, and this brief is updated when
> they arrive. The theme (rune skiffs, arcane bolts) is pending the owner's confirmation (first question round).

## Style

Realistic rendering of a fantasy world, seen straight down: **small wooden hover-skiffs** skimming over the
flagstone courtyards of a ruined sky citadel. Weathered oak planks, tarred seams, aged bronze fittings, worn canvas
and a glowing keel crystal that holds them up. The look of a real boat that magic carries: not a spaceship and not a toy.

- **Not this:** cartoony outlines, flat-coloured vector ships, gloss, neon sci-fi panels, mechanical or tech parts
  (README theme check), winged or creature-drawn craft (fliers would have to flap all the time: no birds in v1), or
  anything you could trace to ARC (its ship shapes, tile sets, HUD or green/red/blue/yellow palette).
- **Originality:** ARC set the genre only. Our skiffs are boats, our arena is a stone ruin, our weapons are spells.

## Palette and light

- World: cool, overcast late afternoon. Soft, near-overhead sky light with a weak key from the upper left, so every
  cast shadow falls **down-right** (one fixed direction for skiffs, ramparts, props; never rotated).
- Stone: grey-buff limestone flagstones, roughness 0.85, moss in the joints, worn smooth along the main routes.
  Ramparts: the same stone, darker coping, ivy patches. Wood: grey-brown weathered oak, roughness 0.7. Bronze: dull
  green-brown patina, bright only on worn edges. Canvas: off-white, stained.
- Magic is **pale cyan-white** (`#cfefff` core) for neutral arcane things (keel glow, portal runes, wards, currents).
  Spell shots carry the shooter's team dye in their fringe so a player sees whose shot it is (see Effects).
- Fogged ground (C3): the terrain stays visible but at about 45% brightness and 30% saturation, cooled toward blue,
  with a soft edge about one tile wide. No black void, no hard polygon edge, no units or shots inside it.

## Team dyes (4 teams now: plan step 15 uses all four)

Dyed on the **sail, the hull stripe and the stern pennant** through a mask, plus the banner, the obelisk crystal
and the base pennants. Never a ring or disc under the skiff. The four dyes are about 20 points of lightness apart,
so they read in greyscale. Each team also has its own **rune emblem** painted on the sail (for colour-blind
players):

| Team | Dye | Lightness (approx.) | Sail emblem |
|---|---|---|---|
| 1 Ember | `#a83a2a` | 40 | flame rune (upward chevron) |
| 2 Verdigris | `#93c07a` | 72 | leaf rune (vertical stroke with two barbs) |
| 3 Indigo | `#26306a` | 22 | moon rune (crescent) |
| 4 Ochre | `#e6cc78` | 83 | sun rune (ring with a dot) |

Two-team matches use Ember and Verdigris (the same dark-red / light-green pairing Flintlock uses). The dyes are
pre-tinted once at load (C5): one neutral atlas plus a mask, giving four copies.

## Scale (Rules: 1 tile = 32 px, skiff radius 12 px)

| Thing | Size at zoom 1 | Reads as |
|---|---|---|
| Skiff hull | 30 px long x 16 px beam (inside the 24 px collision circle plus a little bow) | a two-seat boat, about 0.9 tile long |
| Sail / mast | the mast stands up at the hull's midpoint; seen from above the sail shows as a 10 x 14 px dyed rectangle with its emblem | the team read |
| Prow crystal | 6 px, at the bow, with a 5 px aim spur | the aim read |
| Carrier banner | a pole at the stern, cloth 12 x 8 px streaming against the velocity | bigger than the sail: a carrier is seen first |
| Rampart | 1 tile wide; its top face sits about 0.4 tile "up" (shadow offset 6 px down-right) | chest-high wall to a skiff |
| Banner stand | 1 x 1 tile plinth with a 1.5-tile-radius stone ring of different paving (the capture radius) | the tallest thing at a base |
| Obelisk | 1 x 1 tile, shadow 10 px | taller than a rampart |
| Portal stone | 2 x 2 tiles: a ring of 6 standing stones around a rune-cut disc | reads at a glance |

Step 3 records the real on-screen tile px and skiff px at the game zoom in "Built". If a skiff is under 22 px on
screen on a 1920x1080 view, the brief's scale goes back to the planner (zoom, not bigger sprites). Bake every sprite
at **4x** (hull 120 px long) so DPR 2 and a 2x zoom stay sharp.

## Skiff sprite set (one atlas ≤ 2048², all 4 dyes, no rotation frames: A1)

Skiffs are drawn rotated with `setTransform`, so **bake with the soft overhead light only** (no directional
highlights that would turn with the hull). Directional depth comes from a **separate shadow layer**, drawn
unrotated at a fixed offset of (+5, +7) px at zoom 1, soft (blur baked in), 35% opacity.

| Layer / frame | What it is |
|---|---|
| hull (neutral) + dye mask | planks, bronze rails, two thwarts, mast foot; mask covers sail, hull stripe, pennant |
| shadow | the hull silhouette, blurred; separate so it never rotates |
| prow crystal + spur | a separate sprite that rotates to the **mouse aim**, on its own transform |
| keel glow, 4 frames | cyan-white glow from under the hull, flickering; brighter and stretched opposite the **thrust** when WASD is held |
| wake | pooled particles (C4): faint cyan motes and dust left along the **velocity**, fading in 0.5 s. This is what shows the drift |
| shield | a thin ward shell (refraction rim + rune glints) around the hull for the 3.0 s shield; flickers in its last 0.5 s and breaks into motes when it ends early |
| carrier banner | the enemy (or neutral) banner on a stern pole, its cloth streaming behind the velocity; the keel glow dims to show the x0.75 thrust |
| hit | a 0.1 s pale flash on the hull + 3-5 wood splinters |
| wreck, 3 pieces | the hull breaks into bow, stern and a sail, crystal shatters, small fire on the planks for 1.5 s, then a scorch decal on the floor for 10 s |

**Heading:** the hull faces the **thrust direction** (eased over about 0.12 s, keeping its last heading when you
let go); the prow crystal faces the **aim**; the wake shows the **velocity**. Three readings, three cues, so drift is
visible: a skiff skidding round a corner points one way and slides another.

**Secondary motion (required, not polish; README motion rules):**
- Hover bob: hull scale ±2% and shadow offset ±1 px on a 1.4 s cycle, with the phase varied per skiff (never all in sync).
- Bank: on a turn or a sideways drift the hull leans: the beam narrows up to 15% and the shadow shifts toward the
  outer side. A skiff turning hard visibly leans.
- Thrust kick: when thrust starts, the hull pitches (sprite scale 0.97 along its length for 0.1 s) and the keel glow flares.
- Sail and pennant ripple (2-frame flutter, faster with speed); the carrier banner streams.
- Hit: the hull jolts 2 px along the hit direction and recovers in 0.15 s.

**Chasm fall (0.6 s, Rules):** the hull tips 30° toward the side it went over, shrinks to 0.4x and darkens to the
chasm colour while its shadow fades out first. A puff of mist rises at the edge. Never a vanish or a cut.
**Respawn:** the skiff rises out of a mist burst on its base paving inside the shield shell.

## Arena (tiles drawn once into offscreen chunks: C1-C2)

- **Floor:** limestone flagstones, irregular courses, moss joints, tiled from one CC0 texture with 2-3 variants and
  wear decals (scuffs along routes, scorch from old fights). No visible repetition over 4 tiles.
- **Base zone (6 tiles from spawn):** a different paving (fan-laid setts in a darker stone), with dye pennants on the
  ramparts and two lit braziers at the banner stand. The base reads from its props and paving, **never a painted circle**.
- **Rampart:** raised stone wall with a lighter top face, a dark side face on the down-right, and a baked contact
  shadow on the floor (same down-right offset). Corners mitre properly; no cube-tile seams.
- **Warded rampart (bounce):** the same wall with a band of cut runes along its top face glowing pale cyan, plus a
  faint shimmer line on the wall face. It must look different from a plain rampart in a still frame at game zoom.
- **Chasm:** the floor breaks off in a crumbling edge (a lip of broken flagstones, a few small rocks), then falls
  into blue-grey depth with drifting mist and a hint of cloud far below. Reads as a drop, not a black tile.
- **Ley current:** a shallow stone channel the width of its tiles, with luminous water flowing in the push direction
  (scrolling foam streaks + motes moving at the push speed), and **carved chevrons in the channel floor** pointing
  the same way so the direction reads in a still.
- **Portal stones:** a ring of standing stones around a rune-cut disc; each pair has its own rune and rim colour
  (pale cyan, amber, violet, never a team dye) so the two ends match. Swirl in the disc; a bright flash on use.
- **Banner stand:** a carved plinth holding the team banner on a pole; empty sockets and a fallen-cloth look when the
  banner is away. The neutral banner is undyed bone-white canvas with a black emblem.
- **Rune obelisk (Switches):** a standing stone with a crystal at its top: neutral pale grey, team-claimed glows in
  the team dye. A claim in progress fills the crystal from the bottom over the 1.0 s claim time.

## Spells and effects (step 8; pooled particles ≤ 300 live, no runtime lights: C4, README)

Every special has its own shape; colour alone never tells them apart. The fringe uses the shooter's team dye, the
core is the arcane white.

| Thing | Look |
|---|---|
| Arcane bolt | a short hot streak (16 px) stretched along its velocity: white core, dye fringe; a small spark puff on a wall, a splinter flash on a hit |
| Bouncing beam | hitscan: a thin crackling line along the whole path, held 0.15 s then fading; a bright rune spark at each bounce point so the bank reads |
| Homing wisp | a small flickering flame-sprite (8 px) with a curling trail of motes; the trail shows its turn radius |
| Fire flask | a spinning glass flask (6 px) with its own ground shadow that separates from it mid-lob (the arc reads); shatters into a 64 px burst of liquid fire that dies down over 0.6 s, leaving a scorch decal for 10 s |
| Rune trap | a carved rune circle (20 px radius) on the floor: dim and unlit while arming (0.5 s), then a faint pulse in the owner's dye. Enemies see it only within 3 tiles in sight (Rules), and it looks the same to them. It bursts upward in a column of shards when triggered |
| Shield, hit, wreck, fall | see the skiff set |

## Menagerie (owner review: new art goes live there with a review flag)

- **Skiff:** a **Vehicles** group entry (id `rune-skiff`) drawn by the **same draw code as the game** (2D, at game
  zoom and at 3x) on a floor swatch, with a dye picker for all 4 teams. Buttons: `move` (thrust loop: heading,
  bob, bank in a figure-eight so drift shows), `attack` (bolt burst + each special in turn), `hit`, `die` (wreck),
  plus `fall`, `shield`, `carry`. It follows the vehicle rule: code-animated rigid parts count as the clips.
- **Arena pieces:** a Buildings-style group "Skimmer arena" with a small sample arena: floor, base paving, rampart,
  warded rampart, chasm edges (straight, inner and outer corners), a current in all 4 directions, a portal pair,
  banner stands in each dye (banner home and banner away), and an obelisk (neutral, claiming, each dye).
- **Motion review:** `scripts/art-motion.py` films the Menagerie buttons (game-camera view; the side and front views
  don't apply to a 2D sprite). A short in-game recording of a 4-bot fight shows drift, carrier, fall and specials
  at real size. The owner watches the look checkpoint (step 4) and the motion before any PASS.

## Sources (all CC0 or CC-BY original work, credited in CREDITS.txt and /credits)

Hull candidates for the step-4 source pick (the artist renders each top-down under the overhead rig; the owner picks):
- "Venus", a Shetland fourareen, Scottish Maritime Museum, **CC0**, about 50k faces (Sketchfab `ce4d6915e1d041459e08f2d8da521e86`;
  `4c903a14567f47fcb9d1bbf3e38ca502` is the version with base). A real scanned clinker boat: first choice.
- Poly Haven `ship_pinnace` (CC0): a small ship's boat.
- Sketchfab CC-BY rowboats: "Old Rowboat" (toomanydemons, `9922d5678af84adeb1c9b479856446ca`), "Old Boat" /
  "Wooden Boat" (donnichols, `a9ce4ca0cac14f448c72bb94ad193437`, `627ba38e06aa4536b90706a8626c74d4`). Check each
  is original work.
- Out: stylized/low-poly toy boats, fan rips (e.g. "Porco Rosso's Savoia"), NC/ND licences, Kenney kits.
- Mast, sail, keel crystal and bronze fittings: the artist adds them to the chosen hull (simple geometry textured
  with Poly Haven / ambientCG canvas, bronze and crystal materials). The hull itself must be the sourced model.
- Textures: ambientCG / Poly Haven limestone paving, setts, rock wall, moss, water caustics. Rock035 is already used
  by the arcade UI, so keep the arena stone different enough that the HUD frame doesn't blend into the map.
- Effects: hand-made particle sprites (soft dots, streaks, flame flipbook from a CC0 source); keep all of them in one
  FX atlas ≤ 1024² (A1).

## Budgets (A1-A3, C5)

One skiff atlas ≤ 2048² (all frames, 4 dyes after tinting; ship one neutral sheet + mask), one FX atlas ≤ 1024²,
arena textures at 512 px tiles. First visit ≤ 3 MB of art; arcade image growth ≤ +5 MB. Pre-tint at load, no
per-frame filters or composite modes. B2 (4x CPU throttle, 12-skiff fight, ≥ 30 fps median) is rerun after every art step.

## What stays temporary

- Step 3's flat-shape skiffs, until step 5 (which lands before any further feature step).
- Loadout icons until step 14: in between, temporary icons that fit the theme (a single rune glyph per special in
  bone white on stone), never emoji.
- The existing CC0 sound effects, until step 13 (sounds: wood creak/hum for skiffs, glassy zaps for spells, a
  shatter + fire whoosh for the flask, stone grind for portals, a falling wind for the chasm).

## Done means (checked on Menagerie and in-game renders at game zoom; step numbers say when)

1. (4) The owner sees 2-3 hull candidates rendered top-down under the overhead rig and picks one; floor, rampart
   and water swatches are live in the Menagerie.
2. (5) A skiff reads as a **weathered wooden boat with a glowing keel**, not a spaceship, toy or flat shape: no
   outlines, no tech parts.
3. (5) At game zoom, in all 4 dyes, you can tell **which team** (dye + sail emblem, also in a greyscale capture) and
   **which way the nose points** in one glance.
4. (5) Rotate a skiff through 360°: the shadow always falls down-right; the hull's shading doesn't swing with it.
5. (5) Heading, aim and velocity show separately: the prow crystal tracks the mouse while the hull faces the thrust,
   and the wake shows a skid round a corner.
6. (5) Secondary motion visible in the recording: bob (out of phase between skiffs), bank on turns, thrust kick,
   sail flutter. A skiff gliding rigidly is a FAIL.
7. (5) The chasm fall tips, shrinks and darkens over 0.6 s with a mist puff; no vanish. The respawn rises inside the
   ward shell; the shell flickers before it ends.
8. (5) A banner carrier is the first thing you see in a fight (streaming banner, dimmer keel glow).
9. (5) Floor, base paving and ramparts look like real stone with depth (lit top face, side face, contact shadow);
   a base reads from its paving, banner stand and braziers, with no painted circle; no visible tiling over 4 tiles.
10. (5) Fogged terrain is dimmed and cool with a soft edge; nothing living shows in it.
11. (8) Bolt, beam, wisp, flask and trap are told apart **by shape** in a still: the beam shows its bounce sparks,
    the flask's shadow separates from it mid-lob, the trap is dim while arming and pulsing once armed.
12. (8) The fire splash and scorch marks fit the palette (no cartoon flames, no gore); no runtime lights.
13. (10) A chasm reads as a drop; a current's direction reads in a still (chevrons) and in motion (foam moving at
    the push speed); a warded rampart differs from a plain one in a still; portal pairs match by rune and colour.
14. (10) Obelisks show neutral, claiming (filling) and each team's dye; banner stands show banner home vs away.
15. (5, 8, 10) Nothing traceable to ARC (shapes, tiles, palette); credits list every source; atlas and download
    budgets met; B2 ≥ 30 fps median after each art step.
16. (13, 14) Sounds fit wood and magic (no sci-fi lasers); Loadout icons are baked renders of what each special looks
    like in game, on the arcade stone/iron popover.
