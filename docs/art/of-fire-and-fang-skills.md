# Art: Of Fire and Fang, villager skills and the forge (slice VS)

Art-director. **Sections 1 to 7: the forge size note** (step 15, 2026-12-25), still valid. **Sections 8 to 19: the brief for the
artist, step 19** (2026-12-26). Rules and numbers: [the plan](../arcade/of-fire-and-fang.md) "Numbers (VS)" items 5 and 7. Budgets:
[tech](../tech/of-fire-and-fang.md) R5, R6, VS-R8, R14, R16, R23 to R27. Style and materials: [of-fire-and-fang.md](of-fire-and-fang.md) 5.3.

Model frame, as every building: origin at the foot centre, x along the front, +z out of the front, y up; at f 0 the front
faces south, to the camera. All lengths in metres.

## 1. Size: 2 x 2 cells, shade box 3.5 x 3.5 x **2.5** (was 3.0)

- `FOOT["forge"] = (2, 2)`, `BOX["forge"] = (3.5, 3.5, 2.5)`, `FANG_BOXES` the same. Four facings.
- **Why lower:** only the back half has a roof; the front half is an open yard. The rules shade the whole box, so a lower
  box keeps the shade closer to what stands there. It also keeps the roof from hiding the anvil when the front faces
  north, and it reads lower than the storehouse (3.5).
- The model stays within box + 0.3: nothing past 2.05 from the centre, chimney top at most 2.8. It casts by the hidden
  box (`SHADOW_MODE 'proxy'`, as the gate and the watchtower), so the drawn shade is the ruled shade.

## 2. Layout

| Part | Where (x, z) | Height |
|---|---|---|
| Stone hearth with chimney, back wall | hearth x -0.9 to 0.9, z -1.7 to -0.6; chimney at (-0.6, -1.3) | hearth 0.8, chimney 2.8 |
| Lean-to roof on posts, over the back half only | z -1.75 to -0.1 | 2.0 at the back, 2.45 at its front edge |
| Low stone side walls | x = -1.6, z -1.7 to 1.6; x = 1.6, z -1.7 to **1.2**, its low plinth on to 1.6 | 1.3; plinth 0.28 |
| **Anvil** on a stump, open sky above | face centre **(0.95, 1.7)** | face **0.70** |
| Weapon rack, facing the front | (-0.95, 1.3), 1.1 wide | 1.9 |
| Quench trough, bellows | trough (0, 0.5); bellows beside the hearth, under the roof | 0.5; 1.0 |

The side walls also give repairers something to hit at the `repair` clip's height (1.12 to 1.18).

## 3. The smith's spot

- Stands at **(0.5, 2.2)**, in front of the anvil on its rack side, 0.2 outside the footprint, facing the anvil: turned 42
  degrees right from straight in. His hammer arm is on the side away from him, so the blow shows at facings 0, 2 and 3;
  at facing 1 his back may hide it. (Was (1.4, 2.2) until the review of 2026-12-26: that hid it at 0 and 3.)
- On the map (x east, y north), from the footprint's centre:

| f | front faces | stand | smith faces (degrees, counter-clockwise from east) |
|---|---|---|---|
| 0 | south | (0.5, -2.2) | 48 |
| 1 | east | (2.2, 0.5) | 138 |
| 2 | north | (-0.5, 2.2) | 228 |
| 3 | west | (-2.2, -0.5) | 318 |

- One fixed spot, not "any free cell": the anvil is only on that side. **For the cto (step 18):** that one cell must be
  walkable when the forge is placed, and nothing may be built on it later. If it is blocked anyway, nobody works: no
  hammering from another side or through a wall. The refusal texts are the planner's.

## 4. The rack does not show the stock

It always holds the same four weapons, one of each kind: bow, sword, axe, pike. The anvil always holds the same dull iron
bar with tongs. Neither follows the stock, the choice or a begun weapon: a vampire who sees the forge would read them
("Done means (VS)" 5). Numbers are in the HUD only. **The server sends nothing about them in the building's row.**

## 5. How it reads as a forge

- **By shape:** a squat stone hearth and chimney under half a roof, a dark anvil alone in an open yard, a rack of weapons.
  No other building has an open yard or a chimney.
- **By day:** the smith at the anvil. Soot-black hearth mouth, dull red coals in it, worn pale edges on the anvil's face.
- **By night:** the smith is home and the fire is banked. The coals are a dull red **colour, not a light**: no glow, flame,
  pool, sparks or smoke. A glow would look like a safe place, and the kit has no material for one: `flame` is a bright
  moving flame, `pitch` does not shine. The forge shows by moonlight and by the torches near it, like the storehouse.
- **All headings:** with the front to the north, the roof edge (2.45 high at z -0.1) hides the yard floor out to z 2.1 at
  screen centre, and at anvil height out to z 1.45. Anvil and smith stay clear there. Near the top edge of the screen the
  view is flatter and may hide the anvil; accepted.

## 6. Looks

| Look | What changes |
|---|---|
| Site 1 | footing stones of the back and side walls, four post stubs, a stone and timber pile in the yard |
| Site 2 | hearth and walls to half height, posts up, no roof; the bare stump. No anvil, no rack |
| Built | as above |
| Battered (90 to 50% HP) | two roof boards gone, claw marks on a post, the chimney's top course chipped, a gap in one side wall |
| Wrecked (under 50%) | the roof fallen in on one side, chimney broken off at about 1.8, rack leaning, coals black. **Anvil and stump untouched, in place** |
| Rubble | at most 0.6 high: hearth stones, a post, the tipped anvil |

The box is the same in every standing look. Where the smith stands never changes with damage; whether a damaged forge
works is a rule, not a look (Numbers (VS) sets no limit, so it works in both).

## 7. Cost

At most **2.5k triangles** per look. Materials: `stone`, `bark`, `plank`, `roof`, `iron`, `pitch`; no new one, no new texture.
0 extra draw calls.

## 8. Order of work (step 19)

1. Girl: drop her still tracks (section 11). Nothing is added to her before that.
2. The clearer broken gate (section 14): the only part players see at once.
3. The forge (section 9). 4. The smith's clip and hammer (10, 11). 5. The anvil sound (12). 6. Title labels (13). 7. Icons (15).

Each part may ship on its own as soon as it passes; section 17 says what may go live.

## 9. The forge: finish and limits

Shape, places and looks: sections 1 to 6. Here only what they leave open.

- **One look, no tiers.** It has no stone upgrade: asked for either tier, the kit returns the same forge. So: site 1, site 2, built,
  battered, wrecked, rubble.
- **Triangles:** built, battered, wrecked at most 2,500 each; aim for 2,200. Sites and rubble at most 1,500.
- **Materials:** hearth, chimney, side walls: `stone`, the hearth mouth and the chimney's top course darkened by vertex colour (soot). Posts and stump
  `bark`; roof `roof` on `plank`; anvil, hoops, tongs `iron`. The anvil's face and horn edge are worn paler; no mirror shine.
- **Coals:** a dull red, darker than the stone round them in moonlight. Not the `flame` material.
- **The anvil is a real one:** horn, waist, foot; face 0.12 x 0.40, long side across the smith's view. The bar lies along it, the tongs' grips stick out
  toward the smith's left hand (section 10).
- **Never:** light or pool, glow, sparks, smoke, heat haze, moving bellows, a marker, a sign or text. **Nothing may differ between idle, working and full**, not even a
  detail the client could switch: the model takes only tier, state and facing (VS-R8). There is no smith-shaped gap or tool that appears.
- Both frontends' copies of `fangBuildings.ts` stay identical.

## 10. The smith's work: `smith`

Which bodies: every villager body the game has, man and girl (`fang-worker`, `fang-worker-girl`), full and game models. Soldiers and heroes never do it.
No existing clip serves (contact heights of the tool, measured):

| Clip | Man | Girl | Why not |
|---|---|---|---|
| `build` | 0.70 | 0.46, kneeling | the girl hits 0.24 under the anvil's face; the free palm lies flat on hot iron |
| `repair` | 1.18 | 1.12 | a blow forward into a wall, not down |
| `mine` | 0.58, 1.1 ahead | 0.46, 1.1 ahead | a two-handed overhead swing |

**The loop**, about 1.8 s, standing, both bodies at the same stand and the same anvil:
- **Contact point:** 0.67 ahead, within 0.15 to the right of the centre line, **0.70 up**, the hammer's face flat on the work. The same for man and girl.
- Two blows of unequal weight, then half a second of looking at the work. Hammer lifted to about the ear, not overhead. After a blow it bounces a few centimetres.
- **The body works:** hips and chest turn into the blow, the knees give, the weight goes to the front foot, the head follows the hammer and stays 0.30 or more from the
  anvil. An arm that swings on a still body is a FAIL.
- Left hand: a closed fist on the tongs' grips, moving at most 3 cm. It never touches the bar.
- Feet planted **exactly as in the `repair` loop** (ankles within 1 cm), so that `repair`'s way in and out fits.
- The seam lies in the pause. Gates as for `repair` (repairs brief 4): legs, limbs, tool in hand, feet.

**The hammer:** a new `prop_hammer`, right hand, same grip and place as `prop_mallet`: iron head about 0.12 long, short ash handle, at most 80 triangles, no
new texture. Rest scale 0 on both bodies, so other clips need no track for it. The mallet itself stays as it is.

**State machine:** idle, walk or run -> `smith-in` -> `smith` -> `smith-end` -> idle; straight to walk or run by a 0.2 to 0.3 s blend; hit and die cut in at once.
- `smith-in` and `smith-end` **are not in the files**. They are `repair-in` and `repair-end` with the mallet's tracks moved to the hammer, made once at load. Hammer
  at full size or not there, from behind the right hip. In them, and in `smith`, the mallet must be hidden; on the girl every prop shows at rest, so it needs a track.
- The artist adds the graph entries and that function, used by the Menagerie; step 20 wires the server's state to it. `smith-in` runs into `smith` over 0.2 s; only the
  arms may move in that blend, the feet stay.

**Sends:** the two contact times in clip time, and the measured contact point of both bodies.

## 11. File room

- Caps stay 680,000 B. Man 55,052 B free, girl 10,104 B.
- **Girl first:** drop her other still tracks (about 308; constant and within 0.001 of rest; about 35 KB). Proof as in the repairs brief 13.4: every old clip, and
  halfway through every cross-fade, gives the same pose within 0.001 on every bone, full and game models. Send the free bytes before going on.
- `smith` costs 15 to 20 KB a body, the hammer about 3 KB. Leave at least 10 KB free on each body. Man: every old clip bit-identical.
- Doesn't fit: say so. Don't cut keys until the motion gets stiff, don't trim other clips.

## 12. The anvil sound: `ff_anvil`

- **What:** one heavy hammer blow on an iron block that lies on wood, with hot metal between: a low, short, dead "dunk". One file, used at both blows.
- **Real recording, CC0 (committed) or Epidemic (`private-sfx/`, never in git)**. Search for: sledgehammer on steel block, heavy hammer on thick metal, dull; blacksmith
  hammer on hot metal, close. Good neighbours to layer under it: a thick stump or beam struck.
- **Never:** a ring, clang, ping, clink, chime or bell, anything gong-like, a thin or high tick, a synthesized sound, zap1, a gasp, a voice, breath. Pick a recording that is dull by
  itself: a ringing anvil with the top filtered off still rings.
- **Measured:** 0.25 to 0.45 s; down 20 dB within 0.15 s of the hit; strongest frequency under 400 Hz; at most 5% of the power above 2 kHz; no single tone that outlives the
  thud: **from 0.06 s on, no tone above 400 Hz more than 15 dB over its neighbours (within 250 Hz), nor over 30% of the A-weighted energy**. And `check_ff.py` as the others (mono, -20 LUFS +-2, peak at most -3 dBFS).
- Plays at -36, as `ff_repair`, on the contact frame of `smith`, never on a timer; the hit is in the first 10 ms of the file. It must be told apart from `ff_repair` (wood) and
  `ff_repair_stone` with eyes closed.
- Credits in `CREDITS.txt`, `sounds.json`, `creditsData.ts`. **The game doesn't load it until step 20.**

## 13. Title labels

**Look:** the HUD's serif, bold, bone `#e4dac4`, 2 px dark edge `#0c0c0c`. No plate, icon, colour per trade, glow or animation. "Master" is only the word in front.
- **Size is in screen pixels, not metres:** 12 CSS px on a desktop, 11 on a phone. Opacity 0.9 by day, 0.75 at night, so it doesn't shine.
- **Place:** centred, 8 px above the drawn head; selected: 3 px above the brass marker's highest point, which grows with the view, so they never cross at any window size. Drawn over buildings (your own villager behind
  a wall is still yours). Never outside the play view, never over the HUD.
- **Who:** titled villagers and soldiers this player's view shows right now. None on untitled, last-seen, dead or dragged bodies, heroes, or a vampire's screen.

**Atlas:** 512 x 256, 2 columns x 9 rows (256 x 28 each), text drawn at 24 px, with mipmaps, made once at load after the font is ready. 18 texts: Lumberjack, Mason, Hunter, Carpenter,
Blacksmith, Archer, Swordfighter, Axe fighter, Pike fighter, and each with "Master " in front. One instanced mesh, 1 draw call (VS-R23).

**The huddle rule** (a pure function, at most 5 times a second). Go through the titled villagers in this order and show a label only if its box, grown by 4 px, touches no label
already shown:
1. selected; 2. already shown at the last look; 3. nearest to your hero.
- **At most 12 labels at once, 6 on a phone** (play view under 600 px wide or 320 px high). Selected ones count too and come first.
- **An unselected label gives way when it would cover the head of a selected villager.** No other head is protected.
- Appear and vanish by a 0.2 s fade. No sliding aside, stacking, shrinking or lines to a head.
- Why this is enough: in the huddle nobody needs 60 words. Select one and its label comes first; the panel names the rest.

**The artist delivers** the atlas drawing function (shared by game and Menagerie) and the sheets of section 18. The mesh and the rule are step 20's.

## 14. The clearer broken gate

Section 14 of the [repairs brief](of-fire-and-fang-repairs.md) with numbers that fit the post. Only the bar-broken look changes; the bar halves stay where they are.

| | Now | New |
|---|---|---|
| Right leaf, tilt | 4.2 degrees | **9** |
| Right leaf, rest angle | 105 | **105** (not 110) |
| `BROKEN_GATE.over`, both leaves | 8 | **5**, so the right one peaks at 110 and never passes it |
| Right leaf, lift | 0.037 | about **0.17** wood, **0.11** stone: the free corner stands on the ground, not in it |
| Right leaf, `inZ` | 0.15 | 0.15 wood, about **0.22** stone: its pier is thicker, and at 110 the leaf would go into it |
| Left leaf | 75, whole | 75, **a gap at bar height** |

- **The gap:** the free-edge board is gone from 0.95 to 1.90 up, the next one from 1.20 to 1.70. Torn pale ends as `torn()` makes them, the bar bracket gone with it. The
  brace may cross it. HP damage only touches the right leaf's top and foot, so the two are not confused.
- The numbers in "New" are worked out from the model's sizes, not rendered. The test decides: over the whole 0.7 s and at rest no leaf cuts a post, the
  lintel, the ground or a bar half by more than 1 cm, wood and stone, whole, battered and wrecked. Doesn't fit: lower `over` first, then the tilt, not under 8.
- It mends as built: the leaf comes level as it swings shut, the board is back with the bar.

## 15. Icons

Bone `#e4dac4` over a 1 px dark copy, 18 x 18 in `fangIcons.ts`, as the glyphs beside them. Filled shapes, no hairlines under 1 px. No letters, arrows, red cross or colour.

| Icon | Picture | Not to be confused with |
|---|---|---|
| Forge tile (Build popover) | atlas frame `forge`, 160 px: a render of the built model from the icon rig, front showing, anvil and chimney clear | Storehouse |
| Work the forge | an anvil, a hammer raised above it; top right quarter calm | Build (hammer alone), Repair |
| Free | a bird taking off, wings up | Follow, Unfollow (hand) |
| Lumberjack | a lying log with end rings and a wedge cut out | the Repair log with its board |
| Mason | a pick across a squared block | Axe fighter |
| Hunter | a haunch of meat on the bone | the Hunt order (bow and arrow), Archer |
| Carpenter | a handsaw | Build |
| Blacksmith | the anvil alone | Work the forge (has the hammer) |
| Archer | a bow with its string, no arrow | the Hunt order |
| Swordfighter / Axe fighter / Pike fighter | the arm row's sword, axe, pike as silhouettes on the same diagonal | each other |

- Only `forge` goes into the atlas (free cell; the file name's hash changes with it). The other eleven are glyphs; nothing unused is added to the atlas.
- The nine skill icons share one weight and height, since they stand in a column beside the bars. Read at 18 px in grey.

## 16. `CAST_MAX` 16 -> 12 (game-dev, with or before this step)

I judge two pairs, 16 beside 12, the bench from the game camera, human side, hero in the village centre: **night huddle**, 48 villagers, torches lit, moon; and the same crowd **at noon**, where a
missing shadow shows most. Pass: with 12 or fewer people in view nothing changes; in the huddle the hero, and whoever stands alone on open lit ground beside him, keep their shadow;
no shadow blinks while he walks 10 s through the crowd (strip). A fail here goes to the game-dev and holds the forge, not the gate or the sound.

## 17. What may go live alone

| Part | In the live game | Where it shows | `review:` flag |
|---|---|---|---|
| Broken gate | **yes, at once**: a finished improvement | Stronghold, gate, "Break the bar" | yes: "A broken bar now looks clearly broken." |
| Forge | no: no such building until step 21 | Stronghold, group "Of Fire and Fang", all six looks, four facings, day and night | yes: "New building: the forge." |
| `smith`, hammer | no state plays it | Menagerie, villager man and girl, "Work the forge" (steps up, loop, puts it away) | yes, both: "Hammers at an anvil." |
| `ff_anvil` | not loaded | Sounds page | yes: "One low, heavy blow on the anvil." |
| Title labels | no | Menagerie, both villagers: a "Title" choice, off by default, label over the head at game size | yes, on the man: "Titles over a villager's head." |
| Icons | no tile or bar uses them | nowhere until step 20 | no |

- **Nothing half-visible:** no forge tile in the Build popover, no "Work the forge" or Free tile, no label in a match, no message that names a forge. Check a live match's Build popover on both sides before and after.
- The client's list of kinds, costs and boxes changes with the server's, in one go (VS-R14). If step 18 isn't live yet, the forge's model goes in without touching
  those lists; if a parity test then objects, stop and ask the cto, don't loosen the test.
- The girl's trimmed file goes live with the clip; it must look the same in play.
- No "What's new" line for parts nobody can use; one for the gate. Nobody waits for the owner's answer.

## 18. Checklist: what the shots must answer

Real game camera (18 m, 49 degrees down, 1280 x 720), real scale, unless a line says otherwise. Local build, muted. I film the motion myself too.

**Forge** (a sheet of 4 facings x noon, moonlight, beside a lit torch, night vision)
1. Is it told from a storehouse and a watchtower beside it, without a label, in all 16 pictures?
2. Built, battered, wrecked: named right with the labels covered, in all four facings, noon and moonlight?
3. Do site 1, site 2 and rubble read as a forge begun, half up, gone? Rubble at most 0.6 high?
4. Anvil: seen at every facing, same place in built, battered and wrecked?
5. At night away from torches: is no pixel of the coals brighter than the stone beside them? No pool, spark, smoke?
6. Numbers: triangles per look, materials used, model inside box + 0.3, drawn shade = 3.5 x 3.5 x 2.5.

**Smith** (man and girl; side, front, game camera at 8 headings; and at the forge's stand at all 4 facings)
7. Would a player say "hammering at an anvil"? Does the whole body move with the blow?
8. Hammer face to anvil face at both blows: within 3 cm, both bodies, never into it?
9. Left hand on the tongs, within 3 cm? Head clear? No foot sliding over 2 cm, in the loop and in every way in and out?
10. Hammer at full size or not there; never hammer and mallet together; no seam at the loop?
11. At the forge: are hammer, hands and anvil visible at the blow in all four facings?
12. Girl's old clips: the largest pose difference after trimming; free bytes of both bodies.

**Sound**
13. The numbers of section 12, the source page and licence, and a take of the clip with its sound: is the hit on the contact frame (within 1 frame of 1/30 s)?

**Titles** (sheets made with the atlas; desktop 1280 x 720 and phone 375 x 812, at the phone's own pixel density)
14. "Master Swordfighter" and "Mason" on torchlit sand, moonlit grass, noon grass: read at once, without zooming?
15. A huddle of 60, all titled, 12 and 6 labels chosen by section 13's rule, one villager selected: no two labels touch, the selected one's label shows, its head is clear?

**Icons**
16. All twelve at the size they are used, in grey, beside the existing order tiles and the Build popover: each named right by its picture? No pair of section 15 confused?

**Broken gate** (wood and stone x 4 facings x whole and wrecked, night, beside a lit brazier, a villager in the opening; next to each the same gate only damaged and held open)
17. Broken or only damaged: right in one glance, in all 16 pairs?
18. Is ground seen through the gap in the left leaf, and is the right leaf's lean visible, in at least one of the two leaves at every facing?
19. The 0.7 s as a strip, wood and stone: nothing through post, ground or bar halves; the largest overlap as a number; triangles at most 2,500 a look?

**Live game**
20. After the deploy, a match on both sides: only the gate has changed?

## 19. Done means

1. All 20 lines answered yes, with the numbers asked for.
2. The forge shows the same picture whether idle, working or full, and whatever weapon is chosen.
3. The hammer meets the anvil, both bodies, on the sound.
4. A broken bar is told from damage in one glance.
5. No synthesized or ringing sound; credits complete; no Mixamo or Epidemic file in git.
6. 0 extra draw calls from the forge and the gate; `CAST_MAX` 12 is in before the forge deploys, one `&hurt=1` run a side at <= 82 calls.
7. The verdict on motion is at best `RESULT: PASS (pending owner motion check)`.

## 20. As built (2026-12-26, measured)

- **Forge:** `forge()` in `fangBuildings.ts` (both copies); not in `SERVER_KINDS` or the game's own lists. Triangles: site 1 280, site 2 273, built 1,587, battered 1,803, wrecked 1,768,
  rubble 435. Farthest 2.046 m from the centre, 2.80 m high, rubble 0.58. Coals are darker than the hearth's stone in every light. `FORGE_STAND` holds the smith's stand, his turn and the anvil's face.
- **`smith`:** 1.8 s, blows at **0.50 and 1.00 s** of the clip. Contact point, both bodies: 0.670 ahead, 0.061 right, 0.712 up (the bar on the face). The left fist holds the tongs at 0.20 left, 0.47 ahead,
  0.80 up. Into the clip the head also leans, up to 20 cm (man) and 13 (girl): the anvil can't be reached upright; the feet stay. Files: man 646,128 bytes, girl 652,252 (limit 680,000).
  At the blow hammer, hands and anvil show at facings 0, 2 and 3; at 1 his back hides the hammer. Body and hammer stay 0.6 m clear of wall, rack and trough (`smithClear` in the review tool).
- **`ff_anvil`:** 0.36 s, half its peak at 7 ms, 20 dB down in 0.11 s, strongest at 86 Hz, 0.6% above 2 kHz, -21.2 LUFS, peak -3.9 dBFS. From 0.06 s on the highest tone above 400 Hz is 13 dB over its
  neighbours and holds 13% of the A-weighted energy (`ring()` in `check_ff.py`). Three CC0 recordings: a metal mallet's dead blow, the first 50 ms of "Metal Thud", the stump. Play it on the contact frame, no lead.
- **Titles:** `fangTitles.ts` (both copies): `drawTitleAtlas` (gives each text's width), `titleBox`, `pickTitles` (the huddle rule).
- **Icons:** atlas frame `forge`; glyphs `forge`, `free`, `lumberjack`, `mason`, `hunter`, `carpenter`, `blacksmith`, `archer`, `swordfighter`, `axefighter`, `pikefighter` in `fangIcons.ts`.
