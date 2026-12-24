# Een: art brief (art-director, 2026-12-19)

Plan: [docs/een-design.md](../een-design.md#plan-v1-planned-2026-12-19) step 1 (origin/main 265e0776). Limits:
[docs/tech/een.md](../tech/een.md) F2-F5. Direction: [README.md](README.md) (realistic fantasy; HUD = dark stone in
forged iron, aged brass, bone text; sounds = real recordings only).

Owner: "the cards should be branded with the nexin logo and fit the art style". Een is Nexin's own card game: a deck
you could find on an inn table in our fantasy world, printed, lacquered and gilt-edged, handled for years. **Nothing
UNO-like** (no tilted white oval, no italic red wordmark, no bright red/yellow/green/blue primaries, no UNO layouts).

## Look

- **Setting:** a dark oiled-oak tavern table under one warm lantern overhead, seen straight down. Cards are real
  printed card stock: matte lacquer (roughness ~0.5 look), a faint linen grain, gilt edges, soft wear at the corners.
  Not plastic, no gloss highlights, no glow, no flat vector fills.
- **Card size:** 2:3, frame 136 x 204 px, card drawn at **132 x 200** centred (2 px transparent gutter all round so
  mipmaps never bleed a neighbour), corner radius 10 px, anti-aliased alpha edge.
- **Font:** **Cinzel** (SIL OFL 1.1, github.com/NDISCOVER/Cinzel), Bold 700 or Black 900, for **every baked glyph**:
  numerals 0-9, "+2", captions SKIP / REVERSE / DRAW TWO / WILD / EEN. Upright, never italic or tilted. Bone fill
  `#efe4cc` (2-stop vertical gradient to `#d9c9a6` allowed), 2 px dark stroke `#120d0a` outside, soft 2 px shadow
  down-right. **6 and 9 carry a short bar under the numeral.** Dynamic text in the game (names, counts, HUD) stays
  system serif; Cinzel is never a web font (README).

### The four colours (Nexin gem set; HUD names in brackets; frame-key letter)

| Colour | Card field (sRGB) | Dark (emblem/shade) | L* target | Emblem shape |
|---|---|---|---|---|
| Garnet `g` | `#7e2430` | `#4e141c` | 28 ±3 | **flame** (upright, 3 tongues) |
| Amber `a` | `#c88a2c` | `#7e5414` | 63 ±3 | **sun** (disc + 8 straight rays) |
| Jade `j` | `#2e8a78` | `#17544a` | 51 ±3 | **oak leaf** (lobed, midrib, tilted 30°) |
| Amethyst `m` | `#6c50a6` | `#3e2b66` | 41 ±3 | **crescent moon** (opening right) |

Four hue families (deep red, gold, blue-green, violet) and a lightness ladder at least 9 L* apart, so the set reads in
greyscale and for colour-blind players by **lightness + emblem shape**, never hue alone. Saturation stays gem-like
(chroma well below the primaries). Fixed order everywhere (HUD tiles 1-4, Wild quadrants): garnet, amber, jade,
amethyst. Emblems: own drawings in the bake tool, or game-icons.net (CC BY 3.0, credit each icon's author) redrawn to
these silhouettes; each emblem recognisable as a 16 px silhouette.

### Coloured faces (52: 0-9, Skip, Reverse, Draw Two per colour)

- Field: the colour as lacquered card, slight lighter centre (+6 L*) to darker rim, linen grain <= 4% contrast,
  a thin gilt line (aged brass `#b08a4a`, 2 px) 5 px inside the edge, 1 px darker edge outside it.
- Centre: the colour's emblem large (about 75% of card width) as a **low-contrast embossed watermark** in the dark
  shade (edge highlight 1 px brass, max 25% contrast to the field), and on top of it the value, centred, cap height
  about 70 px (numerals) in Cinzel bone.
- **Corner index** top-left, inside the left 32 px x top 66 px: value (cap height 22 px) and below it the emblem in
  full contrast (bone fill with dark stroke, 16 px). Same index rotated 180° bottom-right. This is what a fanned hand
  shows, so it must read alone.
- Action symbols (bone, dark stroke, about 64 px tall, on the watermark): **Skip** = an iron gauntlet, palm out
  (halt); **Reverse** = two forged hooked arrows chasing each other in a circle (no tilted UNO pair, no diagonal);
  **Draw Two** = "+2" in Cinzel. Caption under the symbol: SKIP / REVERSE / DRAW TWO, cap height >= 10 px.
  Corner index for actions: the symbol at index size ("+2" as text).

### Wild (1 + 4 "Wild as <colour>")

- `w`: field near-black iron `#1b1714` with a fine brushed grain, gilt line as above; the **Nexin logo** centred in a
  round aged-brass bezel (~84 px across), the four emblems small in their colours at the four corners of the centre
  area (order above, clockwise from top-left), caption WILD. Corner index: the four mini emblems as a 2 x 2 block.
- `w_g`, `w_a`, `w_j`, `w_m`: the same card with the field in that colour (as its number cards), the chosen emblem
  full colour and 1.5x size, the other three desaturated and darkened to 30%. Logo unchanged. This is what a played
  Wild shows on the discard.

### Back (1)

- Deep charcoal-iron `#191513` with a low-contrast engraved diamond-knurl pattern (<= 8% L*), 6 px aged-brass frame
  with a rivet at each corner, gilt line inside it.
- **Nexin logo** centred at about 70% of card width, set as an enamel inlay in an aged-brass bezel: the logo's
  drawing and colours kept (it is the brand), saturation at most -15%, its black outlines as dark iron `#141110`,
  a faint enamel sheen; sample `holdem-frontend/public/nexin-logo.png` (640 x 422) at >= 2x, never redraw it.
- "EEN" in Cinzel Bold below the logo, brass-gold `#d8b46a`, cap height >= 14 px. Back reads identical at 180°
  rotation apart from the wordmark (fine).

## Atlas (tech F3, decided)

- One image `arcade-frontend/public/sprites/een/cards.webp` (2048 x 1024, WebP lossless or q >= 90, target
  <= 1.2 MB) + `cards.json`. Grid 15 x 5 of 136 x 204 (2040 x 1020 used). Rows 0-3 = garnet, amber, jade, amethyst:
  columns 0-9 numbers, 10 Skip, 11 Reverse, 12 Draw Two, 13 that colour's "Wild as". Row 4: col 0 `w`, col 1 `back`.
- Keys = the engine's face codes: `<c><n>` (`g0`..`m9`), `<c>S`, `<c>R`, `<c>D2`, `w`, `w_<c>`, `back` (58).
- `cards.json` also carries `emblems: {g, a, j, m}`: a numeral-free square sub-rect (>= 24 px) of each emblem inside
  an existing frame, for the HUD colour tiles and current-colour readout (no extra frames).
- GPU: atlas 8 MB + table 4 MB, x1.33 mipmaps, about 16 MB (F3 <= 32 MB). Download: all Een art <= 2 MB.

## Table

- CC0 photo-scanned **dark oiled oak planks** (Poly Haven or ambientCG; e.g. Poly Haven `dark_wooden_planks` or
  `wood_table_001`; artist reads the licence page and credits it), repeat texture <= 1024 x 1024, seamless, graded so
  the table averages L* 18-24 and grain contrast stays low (cards must win). One plank about 1.5 card widths wide at
  in-game zoom. Tiles, never stretches, at every aspect (16:9, ultrawide, phone).
- **Vignette** is not baked into the tile (it would break the repeat): one screen-space warm darkening, centre 100%,
  corners 55-65%, slightly warm centre (the lantern). No light cone, no glow ring.
- Cards cast one soft contact shadow (2-3 px down-right, 25-35% opacity, no outline), drawn in the instanced pass.
- Draw pile = 3-4 stacked backs offset 1 px (looks like a deck); discard = last 3-5 played cards, each rotated by a
  fixed random -8..+8°. Raised (playable) cards lift 15% of card height; others dimmed to 60% brightness. No glow,
  outline or ring (plan).
- Opponent placards: a small dark slate tile with a 2 px brass rim lying on the table beside the fan, name + count in
  bone system serif; never a floating DOM box.

## Sizes on screen (readability)

Hand card >= 96 CSS px tall at 1920 x 1080 (about 1:1 with the 204 px frame on a retina screen), discard about 120 px, opponent backs
>= 56 px. A fanned hand never shows less than the 32 px index strip of a card. Logo readable on opponent backs.

## Sounds (real recordings only; `arcade-frontend/public/sfx/`, prefix `een_`)

| File | Event | Source (copy, already cut) |
|---|---|---|
| `een_shuffle` | round starts / discards reshuffled | Hold'em `shuffle` (Kenney Casino Audio `card-shuffle`, CC0) |
| `een_deal1`, `een_deal2` | deal, draw, stack and catch penalty draws (alternate) | Hold'em `deal1`/`deal2` (Kenney `card-slide-1/3`, CC0) |
| `een_play` | a card hits the discard | Hold'em `flip` (Kenney `card-place-1`, CC0) |
| `een_turn` | it is your turn | Hold'em `chat` (Kenney `chip-lay-1`, CC0): a chip tap, distinct from card sounds. **Not** the music-box `turn`. |
| `een_call` | someone calls Een! | A Dutch man says "één" (the number): the opening word of [Nl-een-tweecombinatie.ogg](https://commons.wikimedia.org/wiki/File:Nl-een-tweecombinatie.ogg) by Marcel coenders, Wikimedia Commons, CC0, 0.31 s. Replaced the English "one" 2026-12-25 (owner 7a98f1dd: "the sound must be "een" in dutch") |
| `een_catch` | a Catch lands (+2) | Epidemic Sound "Voices, Female, Asian Game Character, A, Aha, Surprised" (id 32b077e0-b3c3-4f51-8017-28a7c6ed49d5); if it sounds cartoonish, "Voices, Reaction, Male, Says Ohhh 01" (id 54b6b7ae-0cd4-4aa0-8681-25361cbf2012) |
| win | results | reuse existing `arcade.e_cheer` (no new file) |

Voices: natural adult voices, not pitched up or cartoon; trim, fade, mono, normalise to the folder level. Epidemic
lines in CREDITS.txt exactly as the README says (`Epidemic Sound (subscription)` + title/id + edits). Every file gets a
`sounds.json` entry with a plain `review:` flag. No bells, chimes, notes or synth.

## Launcher picture (256 x 256; render/budget rules of [game-listing.md](game-listing.md))

Scene: a hand of three Een cards fanned about 15° on the oak table, camera 55° above: amber 1 in front, a Wild
(Nexin logo visible) and a jade Reverse behind, one card back at the edge, lantern-warm vignette. Caption **EEN!** in
Cinzel Black below the cards, brass `#e0b553` to `#a87a26`, as ALL IN on Hold'em. `matchmaker-frontend/src/v2/listing/een.webp`, <= 40 KB.

## Card gallery `arcade.loki-console.com/een?cards`

On the real table texture with vignette at in-game zoom: (1) a 7-card hand and a 25-card hand as the game fans them,
some raised/dimmed; (2) the discard with a `w_j` on top; (3) the draw pile; (4) three opponent fans with placards;
(5) a full sheet of all 58 frames at 1:1; (6) the four colours' 7s and Skips side by side, plus the same row in
greyscale. Nothing in the gallery animates (tweens are reviewed at step 6).

## Done means (checked on the live gallery and launcher)

1. All 58 frames present and keyed as above; every card has the 2 px gutter; no edge bleed visible at hand size.
2. Every back and the Wild carry the Nexin logo, its drawing and colours recognisable, readable on a 56 px back.
3. The four colours tell apart by hue, by lightness in the greyscale row, and by emblem shape (flame, sun, oak leaf,
   crescent) at index size.
4. Every glyph is Cinzel, upright; 6 and 9 barred; values readable from the corner index alone in a 25-card fan.
5. Cards look like real printed, lacquered, gilt-edged stock with wear: no plastic gloss, flat fills, glow or outline.
6. Not UNO: no tilted white oval, no italic red wordmark, no primary red/yellow/green/blue, Reverse arrows not the
   diagonal pair.
7. Skip, Reverse, Draw Two and Wild read without the caption; captions legible at hand size.
8. A `w_<c>` shows the picked colour at a glance on the discard.
9. Table: dark oak tiles with no visible seam or repeat at 16:9, ultrawide and phone; cards clearly brighter than the
   table; vignette present, no stretch, no blank margins.
10. Sounds: the seven events play recorded sounds as listed, no music-box note, voices natural; each new file has its
    own CREDITS.txt line, a sounds.json entry and a `review:` flag.
11. Launcher picture: three Een cards + EEN!, readable at 96 px, <= 40 KB; credits list Cinzel, the oak texture, any
    icons and the sounds.
12. Budgets: Een art download <= 2 MB, atlas 2048 x 1024, table <= 1024 x 1024.

Temporary: none. Motion (deal/draw/play tweens) is judged in step 6 from recordings, not here.

## Step 2 built (artist, 2026-12-19)

- Bake: `arcade-frontend/tools/een-cards/run.sh` (bake.mjs, @napi-rs/canvas at 4x then filtered down; fixed seeds).
  Atlas `public/sprites/een/cards-<hash>.webp` (WebP q92, ~300 KB; the name carries a content hash like every other
  sprite atlas, `cards.json` names it), table `table-<hash>.webp` (Poly Haven Dark Wooden Planks 1k, graded to L* 21,
  warmer, grain contrast x0.72), launcher picture `matchmaker-frontend/src/v2/listing/een.webp`.
- `cards.json`: `frames` (58), `card` {w, h, pad, radius}, `emblems` (26 px squares round the four colour emblems on
  `w`), `table`, `colors`. Shared client module `arcade-frontend/src/games/eenAtlas.ts` (keys, UVs, fan layout).
- A played Wild (`w_<c>`) shows the chosen emblem in bone at 1.5x (its own colour would vanish on its own field); the
  other three are greyed.
- Sounds: Hold'em clips copied byte for byte; `een_call` (CC0, committed) and `een_catch` (Epidemic: kept in the gitignored `private-sfx/arcade/`, never in git) cut by `tools/sfx/een_set.py` (the brief's first
  pick "Aha" measures a 322 Hz median pitch, inside a natural adult range; the "Ohhh" fallback is ready if the owner
  hears it as cartoonish). Sounds page: flagged for review, listed under no game until the catalogue has Een.
- Gallery: `/een?cards` (`&view=table | hand25 | sheet | colours`), `src/games/eenCardsPage.ts`.
