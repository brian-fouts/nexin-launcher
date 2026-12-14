# Ice Shenanigans: launcher icon (art director, 2026-12-13)

Owner, 2026-12-13: "Ice Shenanigans needs a better matchmaker icon." Two ideas in `artstyle/ice-shenanigans/`:
`danger-skates.jpeg` (owner: usable as is, probably AI-generated) and a "starfish" pose reference (a figure
spread-eagled in a snowbank after skating off the ice). The art director decides.

## Where icons show today

> **Superseded (planner, 2026-12-14):** the launcher already shows listing pictures (matchmaker-spec §11, live
> 2026-12-13): 128 px slot in `GamesPage.tsx`, map in `src/v2/listingArt.ts`, files `src/v2/listing/<slug>.webp`
> (256 x 256, <= 40 KB, so already sharp at 2x). Ice Shenanigans currently shows baked ice skates. This icon
> **replaces that picture**; no new slot, no `public/art/icons/`, no @2x file. See "Build plan" below.

None. The launcher's Games page (`matchmaker-frontend/src/v2/GamesPage.tsx`) lists each game as a text card
(`v2-card`: name link + "n active sessions · n playing"); the catalog (`arcade-backend/arcade/catalog.py` `GameSpec`)
has no icon field. So this is the **first game icon** and it sets the template for every game, and showing it needs
a small game-dev step (icon slot on the card) whichever image ships.

## Decision: (c) ship danger-skates now as TEMPORARY, commission the original "starfish" icon as the permanent one

1. **danger-skates ships now** because the owner approved it, it reads at once at launcher size (checked at 128 px
   and 64 px: shocked face, red beanie/scarf, skates and the hazard post all still read; the joke "can't stop, about
   to hit something" is the game's core), and any icon beats the current text-only card. It lets game-dev build the
   icon slot against a real image.
2. **It is not the house style**, so it is temporary (listed under "what stays temporary" in README.md): a flat
   stick-figure mobile-game cartoon with a modern yellow/black traffic bollard, where the direction is "realistic
   rendering of a fantasy universe, not cartoony". It also does not show anything that is in the game (no stick
   figures, no bollards; the game has goblins, yetis, mirror/fast ice, snowbanks that kill you). Its source is
   AI-generated with unknown provenance, which is not on the allowed-sources list; owner accepted that for this
   one image. It is not a precedent: no other AI-generated art ships.
3. **Permanent icon = original "starfish in the snowbank"**, rendered in the house style. It shows the game's most
   common and funniest outcome (snow kills at once: you skate off the ice into the bank) and fits the cold, realistic
   look of the levels. The poster the owner attached is **pose inspiration only** (the spread-eagle X shape). It is
   copyrighted and shows a real actor: never trace, copy, ship or commit it, and the icon must not resemble the
   actor, the Santa suit, the string lights or the poster layout.

## Step A (now): danger-skates, technical prep (artist) + icon slot (game-dev)

- Source: `artstyle/ice-shenanigans/danger-skates.jpeg` (1254 x 1254, rounded-square frame baked in, black corners).
- Crop off the baked frame: crop 64 px from every side (1126 x 1126) so no black corner or frame edge remains; the
  card rounds corners in CSS (`border-radius: 18%`), so the file itself is a full-bleed square.
- Export `matchmaker-frontend/public/art/icons/ice-shenanigans.webp` at 256 x 256 (quality ~82, target <= 30 KB) and
  `ice-shenanigans@2x.webp` at 512 x 512 (<= 80 KB). No JPEG in the page, no 1254 px original in `public/`.
- Credits row (`creditsData.ts`): "Ice Shenanigans launcher icon (temporary)", by: "supplied by the owner
  (AI-generated)", used in: launcher.
- Game-dev: icon slot on the Games card, 96 x 96 CSS px left of the name (`srcset` 1x/2x), rounded 18%, 1 px dark
  iron border to match the HUD frame; games without an icon get no slot (no emoji fallback, no grey box). Icon path
  keyed by `game_id` (a frontend map is enough; no backend change).

### Done means (step A)

1. On the live Games page the Ice Shenanigans card shows the icon at 96 px, sharp on a 2x screen, no black corners
   or double rounded frame.
2. The face, beanie, skates and hazard post are recognisable at 96 px (screenshot at 1x).
3. Files are WebP, <= 30 KB / <= 80 KB; the poster file is nowhere in git (`git ls-files artstyle` shows no
   `starfish`).
4. Other game cards look unchanged (no empty slot).
5. Credits row present.

## Step B (next): original "starfish in the snowbank" icon (artist, house style)

**The picture.** Seen from above at about 60 degrees, a little off-centre: the edge of a frozen rink, blue-white ice
with skate scratches and a skid line running straight off the edge into a deep snowbank. In the bank, a person lies
face down spread-eagled (arms and legs flung out in an X, the "starfish"), half sunk into the snow, a spray of snow
still settling around them. One skate blade sticks up out of the snow, a woollen hat lies a body-length away on the
ice. The joke reads in one glance: "came off the ice at full speed and didn't stop." Alternative if a body reads
poorly: the **imprint** only (a deep X-shaped body hole in the bank, the skater's legs sticking out of it).

**Who.** A Nexin fantasy character, not a modern person: a goblin (green-grey skin, pointed ears, patched wool and
fur), matching the goblins already in the game. Not a stick figure, not a human actor, no Santa suit, no string
lights, no text.

**Style and materials.** Realistic rendering, same as the Terrain page ice and snow: snow is soft, matte
(roughness ~0.9), blue-grey in the shadows with fine sparkle; ice is glossy (roughness ~0.1-0.2), cold blue-white
with frost at the edge and scratches, not plastic. Clothes: wool and leather, worn. Cold overcast morning light,
low sun from the upper left, cool blue shadows; one warm accent (a red-brown scarf or hat) so the figure pops.
Background: a few snowy pines from the Terrain page, soft and dark, kept low so the X silhouette is clear.

**Make it from.** A 3D render in Blender or three.js: snow, ice and pines from the existing Terrain pieces
(Poly Haven / ambientCG CC0 textures already credited), the goblin from the game's own goblin model or a Mixamo
character posed in a hand-made spread-eagle pose (Mixamo body is fine in a still render; the raw file stays out of
git, only the rendered icon ships). No AI image generation, no traced photos or posters.

**Composition and size.** Square, full bleed, no baked rounded corners or frame. Render 1024 x 1024, ship the same
256/512 WebP pair at the same paths as step A (replacing it). The figure's X fills about 55-65% of the width and
sits on the diagonal from the rink edge (lower left) to the bank (upper right).

### Done means (step B)

1. At 64 px a player sees "someone face-down spread-eagled in snow next to ice" in one glance; the X silhouette is
   the strongest shape in the image.
2. Snow reads soft and cold (matte, blue shadows), ice reads hard and glossy with scratches, not plastic; no
   cartoon outlines, no flat fills, no hazard stripes.
3. The figure is clearly a goblin (ears, skin, clothes), not a human; nothing resembles the reference poster,
   its actor, a Santa suit or Christmas lights.
4. One warm accent; the rest cool. Readable on the dark launcher card.
5. Skid line from the ice into the bank tells the story; skate and hat visible but small.
6. Sources listed in credits; only the rendered WebP files are in git.
7. Owner looks at it on the live Games page next to danger-skates (side-by-side screenshot) and picks; if the owner
   prefers danger-skates, it stays and this step closes.

## Template for other games' icons

Every later game icon follows step B: an original in-house render of the game's funniest or most typical moment,
square full-bleed, 256/512 WebP, house style, no text.

## Build plan (planner, 2026-12-14)

**Goal.** Replace the live Ice Shenanigans listing picture (ice skates) with danger-skates now, then with the
original goblin "starfish in the snowbank" render. Owner (2026-12-13/14): danger-skates usable as is; "i told you
to fix it": ship it. Direction is decided above; this section only sequences it. The `artstyle/ice-shenanigans/`
folder is never `git add`ed (the starfish poster is copyrighted: pose inspiration only). Commit explicit paths only.

Tech requirements: `docs/tech/game-listing-pictures.md` I1-I5 (CTO, 2026-12-14), folded in below.
What's next (done at planning): Nexin `next` += "Better Ice Shenanigans picture".

1. **artist · matchmaker-frontend: danger-skates as the temporary picture.** Crop the baked frame off
   `artstyle/ice-shenanigans/danger-skates.jpeg` (64 px each side, check no black corner remains), convert to sRGB
   first (the JPEG may carry a P3 ICC profile, XMP or C2PA; tech I2), Lanczos to
   256 x 256, WebP (q ~80, method 6, no alpha, <= 30 KB) over
   `matchmaker-frontend/src/v2/listing/ice-shenanigans.webp`, written with `-metadata none` (no `ICCP`, `EXIF` or
   `XMP ` chunk). Add `artstyle/` to the root `.gitignore` (tech I3). `listingArt.ts`: alt "Skater about to hit a hazard
   post" (+ header comment). `tools/listing-bake/specs/pictures.json`: drop the `ice-shenanigans` skates entry (it
   would fail the alt-parity test; it stays in git history). `listing/CREDITS.txt`: replace the skates row with
   "danger-skates (TEMPORARY), supplied by the owner, AI-generated, owner-accepted one-off". `creditsData.ts`: drop
   the Ice Skates row (no longer shown), add the temporary-picture row. `docs/art/README.md`: one line under
   "Launcher game pictures": the Ice Shenanigans picture is temporary and AI-generated, not a precedent (shared tree
   has other staged README edits: work in a worktree or commit only this hunk). Tests: existing `listingArt.test.ts`
   (256 x 256, 4-40 KB, no EXIF) and `listingBake.test.ts` pass; add a `listingArt.test.ts` case for the Ice
   Shenanigans alt; add `ICCP` to the forbidden-chunk list in `listingArt.test.ts` (with the EXIF/XMP check);
   `creditsData.test.ts` passes. Commit by explicit paths only. Updates: move "Better Ice Shenanigans picture" to Nexin `new`
   under the deploy date; add "Goblin snowbank Ice Shenanigans picture" to Nexin `next`. Deploy matchmaker-frontend.
   *Done means:* live Games page shows danger-skates on the Ice Shenanigans card, no black corners or double frame,
   face/beanie/skates/post readable at 128 and 96 px; other cards unchanged; Credits page row present;
   verifier runs `git ls-files artstyle` and gets nothing; What's new shows the entry.
1b. **art-director · -: review step 1 on the live Games page** against "Done means (step A)" 1-5, adapted to the
   128 px slot: screenshots at 128 and 96 px; no black corners or double frame; face, beanie, skates and post
   readable; other cards unchanged; Credits row present; `git ls-files artstyle` empty. FAIL goes back to step 1.
2. **art-director · -: brief addendum for step B.** The addendum overrides Step B's stale lines: a single 256 px
   WebP at `src/v2/listing/ice-shenanigans.webp` (no 512/@2x pair, no `public/art/icons/`); the pose comes from bone
   rotations in the spec entry (no new clip or Mixamo file); `ice-shenanigans` changes kind portrait -> scene, which
   needs new scene code in `tools/listing-bake` (step 3). Fold "Step B" into the §11 system: render through
   `tools/listing-bake` as a *scene* spec entry `ice-shenanigans` (fixed seed, shared rig plus the cold-light
   exception the skates had), name the goblin model to use (the game's own, read in place, never copied to a
   tracked path, L3) and how the spread-eagle pose is made; alt text "Goblin face-down in a snowbank".
3. **artist · matchmaker-frontend: the starfish render.** Per brief + addendum: spec entry in `pictures.json`
   (alt parity with `listingArt.ts`), bake code only in `tools/listing-bake`. Bake natively in headless Chrome with
   `--mute-audio`, <= 30 s, fixed seed; render 1024 px, Lanczos down to 256 px (tech I4). The goblin model is read
   in place, never copied; commit only the `.webp` and the spec JSON (+ code, credits). 256 x 256 WebP <= 40 KB replaces
   `listing/ice-shenanigans.webp`. Credits: goblin/texture/HDRI sources in `listing/CREDITS.txt` + `creditsData.ts`;
   remove the temporary rows and the README temporary line. Tests: `listingBake.test.ts` (tool holds only code/JSON,
   alt parity, fixed seed), `listingArt.test.ts` size/format, `creditsData.test.ts`. Updates: move "Goblin snowbank
   Ice Shenanigans picture" to Nexin `new` under the deploy date. Deploy matchmaker-frontend.
4. **art-director · -: review** against "Done means (step B)" 1-6 above on the live page at 128 and 96 px, plus a
   a 64 px downscale (Done means step B item 1), plus a side-by-side screenshot of danger-skates (from git history) and the render for the owner (point 7). FAIL goes
   back to step 3. If the owner picks danger-skates, restore it with `git revert` of step 3's picture commit (or
   `git checkout <sha> -- src/v2/listing/ice-shenanigans.webp`), never by re-exporting from `artstyle/` (tech I5),
   and redeploy.

**Done means (whole plan):** the live Games page's Ice Shenanigans card shows the goblin snowbank render (or
danger-skates if the owner picks it), every check above passes, no poster or `artstyle/` file is in git, and the
launcher What's new lists the change.

## Step B addendum: the starfish as a listing-bake scene (art director, 2026-12-14; plan step 2)

**This overrides Step B where they differ.** Stale lines it replaces: "ship the same 256/512 WebP pair at the same
paths as step A" (now one file, below); "or a Mixamo character posed in a hand-made spread-eagle pose" (now only the
game's own goblin, posed by bone rotations in code); "a woollen hat lies a body-length away on the ice" (now the cap
stays on, below); "Blender" (now `tools/listing-bake` only). Everything else in Step B (the picture, who, style and
materials, composition) still holds, and so do `docs/art/game-listing.md` "The set: one look" and its Done means.

**Output.** One 256 x 256 WebP over `matchmaker-frontend/src/v2/listing/ice-shenanigans.webp` (<= 40 KB, no `ICCP`/
`EXIF`/`XMP ` chunk). No 512 px or @2x file, nothing in `public/art/icons/` or `public/art/`. Alt text in both
`pictures.json` and `listingArt.ts`: **"Goblin face-down in a snowbank"**.

**Bake (tech I4, P3).** `tools/listing-bake/run.sh ice-shenanigans`: natively, headless Chrome `--mute-audio` (save.py),
<= 30 s, 1024 px render, Lanczos to 256 px. Spec entry `ice-shenanigans` in `specs/pictures.json` changes
`"kind": "portrait"` to `"kind": "scene"`, new fixed `"seed": 37`, camera/target in metres in the scene's own frame.
New code goes in a new file `tools/listing-bake/starfish.ts` (each tool file < 64 KB, `listingBake.test.ts`),
registered as the `ice-shenanigans` builder in `bake.ts` `BUILDERS` in place of batchc's `skatesScene` (delete
`skatesScene` and its registration; it stays in git history for an I5 revert). Reuse, don't copy: `snowScene`'s snow
material (`/art-textures/ice/snow_color.jpg` + `snow_normal.jpg`, roughness ~0.85-0.9), its glints and `softDot`
flakes, `PineForest`, batchc's `iceTexture(seed)` ice (MeshPhysical, roughness 0.12, clearcoat 1), `figure()`,
`rig()`, `environment()`. Export them where needed; no duplicated helpers.

**Model (L3).** The game's own goblin, the TD Horde `goblin` that Ice Shenanigans draws (`ICE_ROSTER.pack`,
`arcade-frontend/src/games/iceMonstersLogic.ts:9`): `/art/characters/game/goblin.glb`, read in place through the
tool's `/art/` (LISTING_ART), never copied to any tracked path. Height 1.25 m as in the roster. Its materials as in
the game (skin, cloth), unchanged. **No dagger** (the roster's weapon is not attached). No new clip, no Mixamo
download, no new GLB of any kind: the pose is made in code from the spec.

**Pose: bone targets.** Start from the goblin's **bind pose** (Mixamo T-pose: give `figure()` a no-clip option, or
`skeleton.pose()` after loading; not a clip frame). Set each bone by **aiming** it: rotate the bone (world-space delta,
converted to its local frame, applied in parent-to-child order) so the direction from it to its child joint points
along the vector below. Vectors are in the goblin's standing frame (x = his left, y = up, z = his forward), the same
frame as the grunt chain in `bake.ts`. Put them in the spec entry as `"pose": { "LeftArm": [x, y, z], ... }` (bone
names without the `mixamorig` prefix), so the pose is data, tunable without code changes.

| Bone (aims at child) | Direction (standing frame) | What it does |
|---|---|---|
| LeftArm -> LeftForeArm | [0.64, 0.74, 0.20] | upper arm flung out ~50 deg above horizontal, a little forward (into the snow once prone) |
| RightArm -> RightForeArm | [-0.64, 0.74, 0.20] | mirror |
| LeftForeArm -> LeftHand | [0.50, 0.84, 0.20] | elbow bent ~12 deg, forearm continues up-out |
| RightForeArm -> RightHand | [-0.50, 0.84, 0.20] | mirror |
| Left/RightHand | palm normal +z (palm to the snow), fingers 1-3 splayed ~10 deg | hands flat in the snow |
| LeftUpLeg -> LeftLeg | [0.44, -0.90, 0.00] | leg out ~26 deg |
| RightUpLeg -> RightLeg | [-0.44, -0.90, 0.00] | mirror |
| LeftLeg -> LeftFoot | [0.44, -0.90, 0.00] | left knee straight (leg buried flat) |
| RightLeg -> RightFoot | [-0.30, -0.35, -0.89] | right knee bent ~75 deg: the shin sticks up behind once prone |
| Left/RightFoot -> ToeBase | left [0, -0.3, -0.95] (toes back, foot flat), right [0, -0.95, -0.3] (sole to sky) | |
| Neck -> Head | [0, 0.94, 0.34] | chin tucked ~20 deg: face buried |
| Spine, Spine1, Spine2, Head, Shoulders | bind | |

Then lay the whole figure down: the wrap rotated so his forward (+z) points straight down (face-down), his head
toward the bank, pitched **8 deg head-down** into the bank. Sink it so the snow surface cuts the torso at about half
its thickness: the back of the head, shoulders, back, buttocks and the backs of the upper arms and thighs show; face,
chest, hands to the wrist and the left foot are under the snow. The right shin and foot stand up out of the snow at
about 60-75 deg with one **skate** on that foot, blade to the sky (one skate from `/art/skates/skates.glb`, already
credited, steel as in `skatesScene`; attached to the RightFoot bone at goblin foot scale). The left foot's skate is
buried (not built).

**Warm accent (replaces the hat on the ice).** A knitted wool cap on the back of his head, made in code (lathe with a
turned-up brim and a small bobble, roughness 0.9, colour about `#8a3a26` red-brown, a fine knit normal or stripe if it
stays <= 40 KB), parented to the Head bone so it stays on. It is the only warm colour in the picture. Nothing on the
ice.

**Ground.** Ice in the lower-left ~40% of the frame, snowbank the rest. Ice: batchc's ice, colour blue-white
(~`#a8c0d4`), with frost at the rink edge and fine scratches. **Skid line**: two parallel skate grooves ~0.12 m apart,
straight from the lower-left corner to the rink edge (drawn into the ice texture or as thin darker, rougher strips),
then a **ploughed furrow** in the bank (a displaced trough ~0.4 m wide, its sides heaped up) from the rink edge to his
feet. The bank: `snowScene`-style displaced plane, rising 0.3-0.5 m above the ice at the edge, a soft rounded lip
(no vertical wall), a raised rim of pushed-up snow round the body (thickest at the head end), soft and matte. Snow
spray: ~30-50 seeded `softDot` flakes in a low cloud just above the body and a few small snow clumps (lumpy spheres,
snow material) on his back and on the ice by the edge. Sparkle: `snowScene` glints, kept sparse. Two or three
`PineForest` pines along the top edge, partly cropped, darker than the snow and kept low (they must not cross the X).

**Camera and light.** Starting values (tune, keep the X filling 55-65% of the width, body on the diagonal from the
rink edge lower left to the bank upper right): target the figure's hips at about y = 0.15 m; camera ~4.8 m away at
**58 deg elevation**, from the rink side, fov 32 (e.g. `"camera": [-1.8, 4.1, 1.8]`, `"target": [0, 0.15, 0]` with his
head toward +x/-z). Shared rig (`SPEC.rig`, studio HDRI for reflections, ACES, exposure 1.0) with the cold-light
exception the skates and Polar Pickup used: `"keyColor": "#e6f0ff"`, key from the upper left (`keyAz` -40) and **low**
(`"keyEl": 32`) so the body casts a long blue shadow across the bank, `keyScale` ~0.8, fill colour `#cfe2ff`,
`HemisphereLight('#bcd4f0', '#3a4a5a', 0.5)`, key `shadow.radius` 6, fog `#16222e` so the pines fall off. Snow
highlights stay below clipping (no pure-white areas larger than the glints); shadowed snow reads blue-grey. Vignette
~0.95.

**Review images the artist hands over** (paths in the report, never in the repo): the 1024 px raw
(`/tmp/listing-bake-raw/ice-shenanigans.png`), the final 256 px WebP, a 64 px Lanczos downscale of it, and a **pose
check** at 1024 px from the same camera with snow and spray hidden (a query flag, not in the spec) showing the whole
body, so limbs through the body and broken joints are visible.

### Done means (step B addendum; step 4 checks these plus Step B 1-6)

8. One 256 x 256 WebP at `src/v2/listing/ice-shenanigans.webp`, <= 40 KB, no ICCP/EXIF/XMP chunk; no @2x/512 file,
   nothing new under `public/`. `git ls-files matchmaker-frontend/tools/listing-bake` holds only code and spec JSON;
   `git ls-files artstyle` is empty; no `.glb` added anywhere.
9. Spec entry is `kind: scene`, fixed seed, carries the `pose` table; two bakes give the same picture (artist runs it
   twice; pixel diff ~0).
10. Pose check render: a clean X (both arms up-out above the shoulders, both legs out), elbows and knees bend the way
    real joints bend, no limb through the torso or another limb, no stretched or torn skin at shoulders, hips or
    knees, fingers not crumpled into the palm.
11. Final render: he is face-down and sunk into the snow (face not visible, a snow rim round him), not lying on top
    of it and not floating; the right shin and skate blade stand up out of the snow; the cap is on his head.
12. At 64 px the dark X on pale snow is the strongest shape; the skid line reads as leading into the bank; the
    red-brown cap is the only warm spot.
13. He reads as the game's goblin (green-grey skin, pointed ears visible on the back of the head) at 128 px; no
    dagger, no human, nothing from the poster (no Santa suit, no lights, not its layout).
14. Credits: `listing/CREDITS.txt` row for `ice-shenanigans.webp` (goblin: Mixamo; one skate: IsaacTheMaverick,
    CC BY 4.0; snow/ice textures and pines as already credited for Polar Pickup; cap, ice, bank: made in code); the
    temporary danger-skates rows and the README temporary line are gone.

## Round 3: last fix round (art director, 2026-12-14; plan open-work-2026-12-14 step 5)

Last round. Two fix rounds failed; only two flaws remain. **Change nothing else**: pose table, camera, cap, skate,
bank, furrow, ice, pines and spray stay exactly as in the round-2 bake (code on branch `ice-starfish`, last pushed
commit 3c2fcd38 plus the round-2 changes). Round-2 review notes and the round-2 render were not committed to
docs/art/; this section replaces them. If round 3 fails, danger-skates stays (plan step 5) and no round 4 is run.

**Flaw 1: hip-cloth sliver between the knees.** A small, thin, dark flat shape shows in the gap between his thighs
and knees: it is the goblin's own hip cloth (loincloth flap) hanging away from the body in the prone pose, and it
reads at 128 px as a stray black splinter or a hole in the X. Fix, in this order of preference (all in
`starfish.ts` or the spec; never edit or copy `goblin.glb`):
1. If the flap is driven by its own bone(s), aim them in the spec `pose` table so the flap lies flat along the backs
   of the thighs (follows the body, no gap between cloth and thigh).
2. Otherwise cover it with snow: a low heap of pushed-up snow between the thighs (part of the furrow rim, snow
   material, soft rounded, same height as the rim beside the legs) that hides the flap to the crotch.
3. Not allowed: scaling the cloth to zero, deleting it, tinting it, or adding any new prop to hide it.

**Flaw 2: faint shadow.** The brief asks for a low cold key that throws a long, soft blue shadow of the body across
the bank; the current one is too faint to read and is not clearly the body's. Fix:
- The body's (and raised shin + skate's) shadow on the snow is clearly darker than the lit snow: in the 256 px
  WebP, shadowed snow next to the body is at least ~25% darker in luminance than lit snow a body-length away, blue-
  grey (not black, not neutral grey), soft-edged (`shadow.radius` stays ~6), attached to the body (no gap: check
  `shadow.bias`/`normalBias` so it does not detach or peter-pan).
- It falls away from the key (upper left), toward lower right / onto the bank, not onto the ice and not across the
  X: the X silhouette stays the strongest shape at 64 px.
- No other faint, ghost or detached shadow anywhere (from the hidden/pose-check meshes, the cap, pines, flakes,
  the sliver fix, or shadow-map acne/banding on the bank). Levers: key intensity vs hemisphere/fill/env (lower
  the fill or env a little rather than overexposing the key), shadow map size/camera frustum fitted to the body.

**Review images to hand over** (paths in the report, not in the repo): round-2 and round-3 1024 px raws side by
side; the 256 px WebP; a 64 px Lanczos downscale; a 4x nearest-neighbour crop of the 256 px WebP around the hips
and knees; the `?posecheck=1` render (unchanged pose).

### Done means (round 3; checked together with 8-14 above)

15. Between the knees and thighs only snow or the thighs themselves show at 256 and 128 px: no dark sliver, splinter
    or hole; the cloth (if visible) lies on the body. Nothing new hides it except snow.
16. The body has one readable soft blue-grey shadow across the bank, attached at the body, falling away from the
    upper-left key; no other faint or detached shadow and no shadow acne or banding in the frame.
17. Nothing else changed: pose check identical to round 2, X still the strongest shape at 64 px, cap still the only
    warm spot, file still <= 40 KB with no ICCP/EXIF/XMP chunk, two bakes pixel-identical.
