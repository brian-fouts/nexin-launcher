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
