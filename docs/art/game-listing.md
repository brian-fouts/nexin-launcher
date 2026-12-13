# Art brief: game listing pictures (one fun picture per game in the launcher)

> Plan: [docs/matchmaker-spec.md §11](../matchmaker-spec.md#11-game-listing-pictures-owner-2026-12-13-planned), step 1
> (art-director, mode=brief, 2026-12-13). Tech limits: [docs/tech/game-listing-pictures.md](../tech/game-listing-pictures.md)
> L1-L7, P3. Authority, in order: the owner's words below, this brief, the game briefs it points to.

## Owner's words (verbatim; the nouns win over any reference)

"please add a fun photo next to each game to bring the game listing to life. use the art director to guide you. bling
my grunt should be the grunt wearing a pimp chain. bounty hunters should be a headshot of a cloaked assasin with a
shadow hiding their face. capture the flag should be the gunner with a winky smile. castle squabble should be the
castle on fire. checkers should be a 3x3 grid with 1 or 2 checkers pieces in VALID configurations. chonk sticks should
be a chocker being hit by a hook while it says headshot. ice shenanigans should be ice skates. polar pickup should be a
snowman. shroom world should be a mushroom. hold em should be 2 playing cards which is 7-2 offsuit and it says "all
in" below it. tower defense should be a couple towers attacking a creep wave" + "you figure it out for arc. it should
have the space ship in it".

## The set: one look

- **Realistic rendering of a fantasy universe** (README): real materials, real light, believable weight. Not
  cartoony (no outlines, flat fills, emoji, clip-art, bobble heads), not a stock photo. "Fun" comes from the moment
  (a smug orc in bling, a wink, a hook to the head, all in on 7-2), never from a cartoon style.
- **One subject, one idea per picture**, readable at **96 px** (phone) as well as 128 px. The subject fills 55-80% of
  the frame; nothing important within 12 px (of 256) of the edge.
- Two kinds of picture, same rig and grade:
  - **Portraits** (grunt, assassin, Gunner, chonk, skates, mushroom, cards, checkers, snowman): subject in front of a
    **dark backdrop tinted with the game's colour** (smooth radial gradient, centre at 18-28% luminance, corners at
    5-10%), with a soft floor/contact shadow where the subject stands or lies. No props that compete.
  - **Scenes** (castle on fire, tower defense, ARC ship): a small real slice of the game's world, darkened to 6-12%
    at the corners by a vignette so all 12 sit together on the dark launcher card.
- **Light rig (shared, fixed seed, P3):** key light upper-left of camera (azimuth -40°, elevation 50°), warm white
  `#fff1dc`, the only hard shadow; fill from camera-right at 20-25% of key, neutral; rim from behind-right, cool
  `#a9c8ff` at 40-60% of key, so every silhouette separates from the dark backdrop. Environment reflections for
  metal/lacquer/ice from one Poly Haven CC0 studio HDRI at 1k (credited), never visible as a background.
  ACES filmic tone mapping, sRGB output, exposure fixed for the set. Per-picture changes allowed only where the
  owner's noun needs them: fire light (castle), cold light (skates, snowman), shadowed face (assassin); listed below.
- **Camera:** perspective, 30-35° vertical FOV (no fisheye). Portraits at eye level to 20° above; scenes 35-50°
  above, 3/4 view. Subjects face or angle toward the right (toward the game name).
- **Grade:** mid-contrast, true blacks only in shadow cores; saturation natural (Shroom World is the only loud palette,
  and still lit like a real object). No bloom halos, lens flares or glow outlines; emissive only on real light
  sources (fire, the ship's engines/shots, the mushroom gills' faint glow).
- **No film grain or noise textures in backdrops** (they blow the byte budget at WebP); smooth gradients, detail on
  the subject.
- **Slot** (game-dev, step 2): the picture sits in the card with `border-radius: 4px` and the card's own 1px
  `rgba(255,255,255,0.12)` border; no shadow, glow or frame art around it.

## Captions (HEADSHOT, ALL IN only; no other picture has text)

- Font: **Cinzel** (Natanael Gama, SIL OFL 1.1, https://github.com/NDISCOVER/Cinzel), weight Black (900) or Bold
  (700), all caps. Baked into the picture; never loaded as a web font. Credit it in `creditsData.ts` and
  `listing/CREDITS.txt` (L7).
- Cap height >= 28 px at 256 (>= 10.5 px at 96). Letters carry a 3 px dark stroke `#120d0a` (outside) and a soft
  2 px drop shadow down-right, so they read on any backdrop. Slight carved/metal fill allowed (a 2-stop vertical
  gradient), no glow, no outline colour other than the dark stroke.
- **HEADSHOT** (Chonk Sticks): dried-blood red `#b8443a` to `#8a2a22`, across the top third, tilted -6°, centred over
  the impact. Spelled exactly HEADSHOT (not BULLSEYE).
- **ALL IN** (Hold'em): gold `#e0b553` to `#a87a26`, horizontal, centred **below** the cards, bottom quarter.

## Per picture

Models are the ones the games draw today (read where they live, never copied into git: L3). `M` = metre.

1. **Bling My Grunt: the grunt wearing a pimp chain.** Warrok (the game's grunt), chest-up portrait, 3/4 turned
   right, chin raised, smug (a still from his idle/taunt with arms down or one fist on the chest; no T-pose, no
   mid-blend frame). Around his neck a **heavy gold curb chain** hanging to the belly with a **big gold medallion**:
   the Bank's coin with a dark "$" (README: Bank) at about a fist's size. Chain code-built: >= 40 interlocked torus
   links, each about 1/14 of the chest width, following the neck and chest with gravity (no links through skin),
   gold `#e0a92a`, metalness 1, roughness 0.3-0.4, reflecting the HDRI. Backdrop warm dusty ochre. Player colour red
   on his shoulder wrap/trim if the game's dress has it.
2. **Bounty Hunters: a headshot of a cloaked assassin, shadow hiding the face.** The game's Ninja assassin, head and
   shoulders, 3/4 facing right, a deep **hooded cloak** (code-built cowl or the model's own hood, dark charcoal
   wool, roughness 0.9, folds) pulled forward. Light override: key moved high and behind (top-rim), fill 10%, so the
   hood, shoulders and the dagger's edge are lit and **the face under the brow is in shadow: no eyes, nose or mouth
   readable** (face area <= 10% luminance). No glowing eyes. The dagger held up near the chin, blade catching the rim.
   Backdrop night blue-grey.
3. **Capture the Flag: the Gunner with a winky smile.** The Gunner (Mixamo Arissa, team-red cloak), head and
   shoulders, 3/4 facing right, hood back or up with the full face lit, blunderbuss resting on the shoulder.
   **Wink:** the eye nearer the camera fully closed (upper lid down to the lower lid, lash line, skin matched); the
   other eye open and catching a highlight. **Smile:** mouth corners up, a little more on the winking side, cheek
   lifted. Method: blendshapes if the model has them; otherwise a bake-time vertex edit (weighted falloff around the
   lids and mouth corners) plus a local, uncommitted face-texture edit. Never a painted line, sticker or emoji face.
   Backdrop quarry tan.
4. **Castle Squabble: the castle on fire.** The Stronghold castle in its burning stage, 3/4 from above (40°), red
   banners. Real fire from the Effects fire on 2-3 roofs/towers (not on every surface), a dark smoke column rising
   out of the top-right edge, a few embers, orange fire light on the grey stone (fire override: warm point lights
   at the flames, key dimmed to dusk 40%). Stone stays grey; scorch where it burns. Sky dusk blue-grey. The castle
   is whole and recognisable, not a ruin.
5. **Checkers: a 3x3 grid, 1-2 pieces, VALID.** A 3x3 wooden board, the corner nearest the viewer on the left and all
   four corners and the centre dark (as on a real board's bottom-left). **Red man on the bottom-left dark square,
   black man in the centre, top-right dark square empty**: red's jump is on (from spec JSON, tested). Squares from two
   CC0 Poly Haven/ambientCG woods (light maple, dark walnut), satin varnish (roughness 0.35), a thin wood frame.
   Pieces code-built (lathe): ridged rim, 1/7 of a square's height to width, red lacquer `#9e1f1a` and black
   `#151313`, small wear on the rims, contact shadows. Camera 55° above from red's side, board fills 75%. Warm lamp.
6. **Chonk Sticks: a chonk being hit by a hook, HEADSHOT.** Warrok at a big chonk size (wide belly, as the game's
   chonk 4-6), head and upper body, at the instant a **rusted iron meat hook** (code-built 3D, the game's hook shape,
   about his hand's size) strikes the side of his head: head snapped away from the hook (a hit-react frame), eyes
   squeezed, mouth open. Chain trailing off the left edge toward the thrower, slight motion blur on hook and chain
   only. Impact: a small spray of dust and sweat drops, **no blood** (README: never gore). Hook and head touch: no
   gap, no hook through the skull. HEADSHOT caption above. Backdrop river-meadow green, so it never reads as the
   Bling picture.
7. **Ice Shenanigans: ice skates.** A pair of leather lace-up ice skates (one standing, one tipped on its side showing
   the steel blade), laces loose, on blue-white lake ice with skate scratches and frost crystals at the edges.
   Cold override: key `#e6f0ff`, fill and rim icy blue; blade reflects the HDRI. Source: Poly Haven/ambientCG CC0 or a
   Sketchfab CC0/CC-BY original model (not a game rip), credited; leather roughness 0.6, steel 0.2.
8. **Polar Pickup: a snowman.** The Terrain snowman (`iceProps.ts`) standing in a snow drift, a snowy pine soft
   behind, a few falling flakes in focus range. Cold overcast override: key `#e6f0ff` at 70%, soft shadows, rim
   icy. Snow reads white-blue with sparkle, never grey plastic. 3/4 view, snowman 70% of frame height.
9. **Shroom World: a mushroom.** One giant spotted mushroom in Shroom World's colours: cap red-to-magenta from the
   `PATCH` hues with raised white warts (geometry, not decals), cream stem `#f4ead8` with a skirt ring, gills
   underneath faintly glowing. Standing on a strip of the dark glittering purple path, the drifting rainbow
   patchwork blurred behind it. Code-built (lathe cap/stem, scattered wart meshes) or a CC0 scan, slightly
   translucent cap edge (subsurface/sheen). Realistic material, psychedelic setting.
10. **Texas Hold'em: 7-2 offsuit, ALL IN below.** Two playing cards, **7 of spades and 2 of hearts** (different suits,
    one black one red, so "offsuit" reads at a glance), fanned ~12°, lying on dark green felt with a pushed stack of
    clay chips behind them. Card faces code-drawn (own work: standard pip layouts, 7 pips and 2 pips, corner indices
    in Cinzel), ivory card stock, roughness 0.5, a faint bend and edge wear. Camera 55° above. ALL IN caption below.
11. **Tower Defense: a couple of towers attacking a creep wave.** Two Stronghold towers (the arrow tower/ballista and
    one magic tower, e.g. frost or fire) by a dirt road, mid-firing; a wave of 4-6 of TD's creeps (the Menagerie
    models TD draws) marching along the road from the lower right toward them. **Attacks match the weapon:** the
    ballista's bolt visible in flight (shaft + head, on its arc), the magic tower's bolt/beam may glow; one creep
    taking a hit. Towers dominate the frame (taller than any creep), creeps feet on the road, no floating. 3/4, 45°
    above, late-afternoon light.
12. **ARC game (Skimmer Skirmish): the space ship.** The finished red ship from
    [skimmer-skirmish.md](skimmer-skirmish.md) (its own generator, rendered at 4x), top-down as in game, 55-65% of
    the frame, banked toward the upper right with engines lit and one shot leaving the hull toward the right, over
    the edge of the floating platform with the parallax galaxy behind. Its key light (upper left) already matches
    the rig. Waits until that ship art is PASSed; no placeholder ship.

## Render and budget

- Bake at 1024x1024, downsample to 256x256 with Lanczos, light unsharp (radius 0.6, 40%), WebP quality chosen per
  picture (start 80, method 6) so each is **<= 40 KB** (target 20-30 KB) and the set **<= 400 KB**; > 4 KB each.
  No alpha. sRGB, metadata stripped (L2). Fixed seeds: a rebake gives the same framing (P3).
- Committed: `matchmaker-frontend/src/v2/listing/<slug>.webp` only, plus `CREDITS.txt` (picture -> sources).
  Mixamo-derived pictures are flat renders; nothing else of a model leaves its private place (L3).
- Alt text = the owner's noun ("Grunt wearing a pimp chain", "Cloaked assassin, face in shadow", ...).

## Review images the artist hands over (per batch)

1. A contact sheet of the batch's pictures at **128 px and 96 px** on the launcher card colour (`#121212` + the card
   border), plus each at 256 px.
2. The same sheet in **greyscale** (value check: subject vs backdrop).
3. Byte size of each `.webp` and the set total; `CREDITS.txt` rows.
4. Then deployed and checked on the live `/` list, desktop and 360 px phone width.

## Done means (art-director checks each picture; one FAIL = the picture goes back)

1. It shows the owner's noun and nothing that contradicts it (table above); a stranger names it from the 96 px
   picture in one guess ("an orc with a gold chain", "a hooded face in shadow", "a winking girl with a gun"...).
2. Realistic fantasy look: lit materials (gold reflects, steel shines, wool is matte, snow sparkles, ice reads
   blue-white and cold), no outlines, flat fills, emoji or plastic shading.
3. Same rig across the set: key from the upper left, cool rim separating every silhouette, dark corners; side by
   side the 12 look like one series.
4. Subject 55-80% of the frame, 12 px safe margin, faces/subject toward the right; readable at 96 px (greyscale
   value contrast subject vs backdrop >= 0.25).
5. Grunt: chain sits on the body (no links through skin or floating), medallion with "$" visible at 96 px.
6. Assassin: no facial feature readable under the hood at any size; the hood and dagger are.
7. Gunner: one eye clearly closed, the other open, smile visible at 96 px; no sticker/drawn-on look, no uncanny
   stretch.
8. Castle: whole castle, real flames on 2-3 parts, smoke, fire light on grey stone (stone not tinted orange overall).
9. Checkers: exactly the spec position (3x3, dark corners + centre, red bottom-left, black centre), from the tested
   spec JSON.
10. Chonk: hook touching the head at the moment of impact, head reacting, no blood; HEADSHOT legible at 96 px and
    distinct from the Bling picture at a glance.
11. Skates: two skates, leather + steel blades, on cold ice; credited.
12. Snowman: Terrain snowman in cold light, snow not grey.
13. Mushroom: one spotted mushroom with raised warts, Shroom World colours, real material.
14. Hold'em: 7 of spades + 2 of hearts, correct pip counts, ALL IN below the cards, legible at 96 px.
15. Tower Defense: two towers firing, 4-6 creeps on the road; the ballista shot is a visible bolt, not a line or beam.
16. ARC: the game's finished red ship, engines and a shot, galaxy behind.
17. Size <= 40 KB each, set <= 400 KB; `creditsData.ts` and `listing/CREDITS.txt` list every new source (Cinzel,
    HDRI, wood textures, skates and any other model/texture not already credited).

Nothing here animates: reviews are of stills (`RESULT: PASS` allowed without the owner motion check).
