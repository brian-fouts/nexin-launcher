# Art brief: Of Fire and Fang, damage, sabotage and repairs (build plan step 12)

Art-director, 2026-12-25. For the artist (step 12); step 13 (game-dev) wires it. Style, palette, scale and budgets:
[of-fire-and-fang.md](of-fire-and-fang.md) sections 1, 2, 5.3, 5.7 and 15 (tool grips). Rules and numbers:
[the plan](../arcade/of-fire-and-fang.md) "Numbers (RP)", steps 10 to 13; [tech](../tech/of-fire-and-fang.md) RP-R1 to RP-R22.

**Owner:** "when the vampire visits, it will damage buildings and some villagers will need to perform repairs";
"Claws plus sabotage"; "any villager can perform the repair action".
**What the player must read, from the game camera, without a label:** which buildings are hurt, how badly, which gate
no longer shuts, which brazier is down, and who is mending.

## 1. One rule: the look comes from the row

- Every resting look is a pure function of the building's row: kind, tier, stage, HP (`row[8]`, 5% steps) and the sabotage
  flag (`row[12]`). No timer, no memory of who did it, no live state: each side draws the building as it last saw it.
  Variation (which log broke, which way a bowl lies) is seeded by the building's kind and facing, never random per client.
- **HP and sabotage are separate.** A gate can be wrecked, whole, barred or unbarred in any mix. The same goes for a brazier.
- The falling moments (section 3) play only for a client that gets the `sab` effect. Without it, the building is simply
  drawn in its resting look.
- The server's shade box doesn't change with HP or sabotage (RP-R3): `SHADOW_MODE`, `FANG_BOXES` and the proxies stay.
- Damage shows on the building only: no HP bar, icon, ring, particle, dust, smoke or splinter shower, no blinking.

## 2. How the look steps with HP

| Row HP | Look | Name | Why there |
|---|---|---|---|
| 100, 95 | whole, exactly today's `built` | `built` | not on the repair list; one claw lunge makes no chore and no mark |
| 90 to 50 | **battered** (new) | `battered` | the repair list starts at 90: whatever the game counts must be visible |
| 45 to 5 | **wrecked**: today's `damaged`, made stronger where noted | `damaged` | keeps the built `< 50` line |
| 0 | rubble, as built | `rubble` | |

- Three standing looks, no more: 5% steps are too fine to see. A mended building steps back wrecked -> battered -> whole
  while the villager hammers; a plain swap is fine, no cross-fade.
- **Smallest readable difference.** The camera is 18 m away, 49° down, so one metre is about view height / 13.8 pixels:
  about 45 px in a 620 px high view, about 30 px near the far edge. A step counts only if it changes one of these:
  - the outline: a missing or snapped piece at least **0.30 m wide and 0.5 m high**, or
  - a pale fresh-wood or fresh-stone patch at least **0.25 x 0.40 m**, 0.10 or more in luminance from its surroundings by day,
    0.06 by moonlight and in night vision.
  - Hairline cracks, a darker texture or a tilt under 8° don't count. They may be added, never relied on.
- Every step must read from **both faces and in all four facings**: the camera doesn't turn, so a ring shows some pieces from
  inside and some from outside. Put the damage at the top edge or on both sides.
- Fresh breaks in wood: `#a38a64`; in stone: a lighter, clean grey of the same stone. No char, no blood, no player colour.

| Kind | Battered (90 to 50) | Wrecked (45 to 5) |
|---|---|---|
| Wall, wood | 2 neighbouring logs snapped 0.6 to 0.8 m below their tips, pale ends; one rail split | as built (2 logs gone, 3 snapped), pale ends added |
| Wall, stone | one merlon knocked off and lying at the foot, pale scar | as built (coping gone on one half), step in the top at least 0.4 m |
| Gate, both tiers | 2 boards of one leaf snapped 0.5 m short at the top; wood: a pale split in the lintel; stone: one capstone shifted and chipped | boards missing low **and** high on one leaf, one brace hanging; wood: the lintel cracked and sagging 0.15 m; stone: one capstone on the ground |
| Watchtower | parapet: one panel broken out, seen against the sky | as built, plus one roof slab torn open. The archer's floor stays whole |
| Storehouse | a 0.8 x 0.6 m hole in the front bark roof with bare boards | as built (front slope torn open, top logs gone) |
| Torch | the cresset bent 20° over, one splint of the post split off | **new:** the post snapped at 1.5 m and lashed upright, leaning 10°, the iron cresset crooked |
| Brazier | bowl rim dented and the bowl tilted 10° | the bowl tilted 20°, two stones out of the stand (today's tilt alone is too slight) |
| Bell | one strut broken off | as built, plus half the little roof gone; the bell still swings free |

- A lit torch or brazier keeps its flame at `FLAME_AT` (within 0.1 m) in every HP look: damage never puts a light out.
- Every damaged look stays inside its box + 0.3 m, as the built test asks.

## 3. Sabotage

**Broken bar (gate, both tiers).**
- Resting look: the bar is **gone from the leaf** and lies as two halves with long pale splintered ends in the opening, no more
  than 0.2 m high (everybody walks over it). Both leaves hang open **unevenly**: one at about 75°, the other at about 105°, dropped
  0.10 to 0.15 m off its top hinge with its corner on the ground. **Changed in step 19: section 14.**
- Why it can't be mistaken: a gate opened for a walker has both leaves level at 90° and the bar upright on the left leaf,
  and shuts again. A broken one is lopsided, stays, and has the pale halves on the ground.
- It never swings for a walker while broken. The leaves are the sign at a distance, the pale halves up close.
- The moment (0.7 s): the bar cracks and drops (0.3 s, one small bounce); the leaves are thrown open in 0.5 s, overshoot
  about 8° and settle. Real weight: they start slowly and never snap.
- Mended: the bar is back and the leaves swing shut with the built 1.0 s ease. No reverse of the breaking.

**Torn-down brazier.**
- Resting look: the stone stand still upright with two stones pulled loose, the iron bowl **on its side on the ground** beside it, 0.5 to
  0.8 m from the stand's middle, dead coals spilled from its mouth: matt charcoal `#26221f`, no red, no flame, no light pool, no smoke.
  Everything stays inside the building's footprint. The bowl lies where the stand doesn't hide it from the game camera, in all facings.
- Why it can't be mistaken: a brazier that is only unlit has its bowl on top; a destroyed one has no stand.
- The moment (0.8 s): the bowl tips over the rim, falls, rolls a quarter turn and settles; the coals slide out and go dark in 0.3 s.
- Mended: a plain swap back; the fire is lit only if the row says so.

## 4. The repairing villager (`repair`, man and girl)

- **Job of the clip:** "she is nailing a board back on". It must differ from `build`, which is low and bent over: repair is
  **upright, at chest height**, one foot forward.
- One loop, 1.8 to 2.4 s, **two blows**. The mallet of `build` in the right hand (hammer grip, face square to the work); the left hand
  flat on the work, holding the board. No saw this round; no new prop, mesh, bone, material or texture.
- Contact point (man; girl x 1.64/1.72): 0.55 to 0.75 m ahead, **1.15 to 1.40 m up**, within 0.15 m of the centre line. Off hand 0.15 to 0.30 m
  to the left at the same height, palm to the work, moving no more than 3 cm.
- **The body works:** the hips turn into each blow and the weight goes to the front foot, the chest and head follow, the off shoulder
  gives, and there is a short settle after the second blow. Feet planted, slide under 2 cm. A still body with a moving arm is a FAIL.
- Send the time of each contact frame for the sound. The loop seam falls in the settle, not in a swing.
- Step 15's gates apply as they are: GR1, GR2, GR4 (mallet face), GR5 with this contact box, F10/F11 legs and limbs. GR6 with the palm facing the
  work (forward) instead of down.
- States: idle / walk / run -> repair and back by a 0.2 to 0.3 s blend from any frame, both feet on the ground. Hit and die cut in at once.

## 5. The tearing vampire (`tear`, `fang-vampire`)

- **Job of the clip:** "he has both hands on it and is ripping it loose". Never the claw rake over and over.
- Three parts, because the channel is 3 s x the game speed:
  - **in**, 0.25 to 0.35 s from idle, walk or run: a step forward, both hands reach and close;
  - **loop**, 0.9 to 1.2 s: two uneven heaves. The legs drive, the hips drop back, the back and shoulders pull, the head
    shakes with the effort, the coat follows a few frames late. No two heaves alike;
  - **end**, 0.5 to 0.7 s, only on success: it gives, both hands come away, he staggers half a step back and settles to idle.
- Broken off: from any frame straight to hit, die, walk or run by a 0.15 to 0.2 s blend. It must never hold him in place.
- Hands: 0.7 to 0.9 m ahead, 1.15 to 1.35 m up, 0.35 to 0.55 m apart, fingers closed. That fits the leaves' edge from outside, the bar from
  inside, and a brazier's rim. Hands don't pass through each other, the thighs or the face.
- `fang-vampire` only. The winged stage is shelved and gets nothing.

## 6. Icons

Same atlas (`of-fire-and-fang-build`) and look as the `act-*` frames: 160 px frame, bone silhouette `#e4dac4`, dark edge, transparent. Each must
read at **34 px** in grey and must not look like a neighbour. No letters, no red cross, no arrows.

| Frame | Picture | Not to be confused with |
|---|---|---|
| `ord-repair` | a split log with a board nailed across it, a mallet above | Build (hammer alone), Tear down (wall flying apart) |
| `act-bar` | two gate leaves ajar, the bar between them snapped in two | Strike (three claw slashes) |
| `act-brazier` | a bowl tipping off its stand, coals falling | the Brazier tile (upright, burning) |

The Repair button's count is text, added in step 13: leave the top right quarter calm.

## 7. Sounds

Real recordings only. CC0 first (committed); Epidemic only through `private-sfx/`, as the README says. Read each licence page. No
gong, gasp, zap1, voice, breath, ring, ping or click; nothing thin.

| File | Moment | What it is | Length | Heard (dB) |
|---|---|---|---|---|
| `ff_feed` (same name, **replaced**) | a vampire feeds | cloth dragged and gripped, under it a soft, low, wet drinking sound (a large animal lapping, slowed). **No human voice or breath.** Quiet, not gory | 1.0 to 1.4 s | -36 |
| `ff_repair` | each blow on timber | one mallet blow on a thick fixed beam, dull and full; clearly not `ff_build`'s knock | 0.3 to 0.5 s | -36 |
| `ff_repair_stone` | each blow on a stone wall or gate, or a brazier | one heavy hammer tap on dressed stone, dull | 0.3 to 0.5 s | -36 |
| `ff_bar_break` | the bar breaks | a thick beam cracking, then its two halves landing: one mixed file timed to the 0.7 s moment | 0.9 to 1.3 s | -30 |
| `ff_brazier_fall` | the brazier falls | a heavy iron pot landing on earth, stones and coals tumbling: one mixed file timed to the 0.8 s moment. A thud, not a clang | 0.9 to 1.3 s | -30 |

- All pass `check_ff.py` as the other files do (mono, -20 LUFS ±2, peak <= -3 dBFS, soft start, at most 5% of the power above 4 kHz).
- The tearing itself has no sound: nobody asked for a warning. It must not trigger the claw or hiss either.
- `ff_feed` is live today, so its replacement ships with this step. Take "Male Gasp 2" out everywhere: the clip, `tools/sfx/ff_set.py`,
  both lists in `CREDITS.txt`, `sounds.json` and `creditsData.ts`. This overrides "a stifled gasp" in the guide's step 11 sound list.

## 8. Limits (tech R1 to R3, RP-R22; art gates)

- **Triangles:** wall <= 300, torch <= 200, every other building <= 2,500, **in every look**, sabotage included. Characters keep
  their triangles exactly.
- **Draw calls: +0.** Only the kit's existing materials (one batch per material). Frame target stays <= 85 calls and <= 300k triangles, checked
  with 40 damaged buildings, 10 of them sabotaged. No allocation per frame while something falls.
- **Textures: +0.** The buildings use what is loaded; the icon atlas stays one image, at most 1024 x 1024.
- **Files:** game bodies stay under today's caps: man 680,000 B (13.4; 624,948 used), girl 680,000 B (669,896 used; she had about 20 KB left at step 15: key only joints
  that move, <= 30 keys/s), vampire 913,248 B. If one doesn't fit, send the number to the cto; don't raise the cap.
- **Download:** buildings 0 KB (code), new sounds together <= 100 KB and the `ff_*` set <= 700 KB, atlas +60 KB at most. First visit stays <= 15 MB.
- Every other clip stays bit-identical. One exception, for the girl's file only: section 13.4.

## 9. Working and shipping

1. **Merge origin/main first, right before the pins are redone**, and again if main moved. Another session is landing a soldier axe in the same
   pins (matchmaker and arcade). Repin on top of what is there: only the man, girl and vampire files may change.
2. `work/fang-rp` holds unshipped server work, so it can't go to main for this step. Ship the art from its own branch off origin/main
   and merge that back into `work/fang-rp`.
3. **New looks stay out of matches until step 14.** Leave `buildState()` as it is; add the new look beside it (for example `buildLook(stage, hp,
   sabotaged)`), used by the Stronghold now and by the game in step 13. The stronger `damaged` models may show at once.
4. `fangBuildings.ts` and its copy must stay identical (`test_shared_art.sh`).
5. Credits for every new recording. Nothing private in git.

**For the game-dev (step 13):**
- The server sends a repairer as "building" and a tearing vampire as "attacking", so a client can't pick the new clips. Both need their own
  unit state, only in rows of those who see the unit; cto to check.
- They may stand up to 2 m from the work. Close the gap as `chopStand` does for trees: draw the body nearer, turned to the
  nearest point of the building, eased; the server position stays.
- Hammer sounds play on the contact frames sent with the clip, also at the slower night rate.

**What the artist made (2026-12-25), for step 13:**
- Clips: `repair` (man and girl) loops in 2.1 s, mallet meets the work at 0.50 and 1.233 s; the contact point (fix round 1) is 0.65 m ahead,
  1.18 m up and 0.13 m to his right for the man, 0.66 m, 1.12 m and 0.12 m for the girl. The mallet stays 8.8 cm (man) and 8.9 cm (girl) clear
  of head and neck. The ways in and out, both (section 13): `repair-in` 0.4 s from idle, walk and run, the mallet there from 0.2 s;
  `repair-end` 0.47 s to idle, the mallet gone at 0.333 s; to walk, run, hit or die they leave at once.
  `tear-in` 0.3 s -> `tear` loop 1.1 s -> `tear-end` 0.6 s (vampire), hands 0.70 to 0.76 m ahead,
  1.24 m up, 0.44 m apart. The routes are in `animGraph.ts`.
- Buildings: `buildLook(kind, stage, hpPct, sabotaged)` in `fangBuildings.ts`; the falls take `SABOTAGE_SECONDS`. The bar's halves land at 0.30 and
  0.48 s, the bowl at 0.45 s: start the sound with the fall.
- A wrecked brazier torn down keeps its two big stones; its bowl falls to the other side (`sabotagePose(..., wreck)`, from `FangModel.wreck`)
  and stays 14 cm or more clear of them. A torn-down brazier is only a 0.86 m stand, so it is mended with the `build` clip (`mendClip`,
  `LOW_REACH`, `LOW_BLOWS` in `fangRepair.ts`: blows at 0.467 and 1.367 s, 0.70 m up for the man, 0.46 m for the girl).
- Sounds (made, not loaded by `fangSound.ts` yet): `ff_repair` (wood), `ff_repair_stone`, `ff_bar_break`, `ff_brazier_fall`. `ff_feed` is live.
- Icons in the Build atlas: `ord-repair`, `act-bar`, `act-brazier` (`REPAIR_FRAME`; SVG fallbacks `FANG_ICON.repair`, `.breakbar`, `.spill`).

## 10. Where the owner sees it

- **Stronghold**, group "Of Fire and Fang": a Battered button for every kind; on the gate "Break the bar", on the brazier "Tear down" (each
  plays the moment, a second press mends it), together with any HP look, tier, time of day and the game camera.
- **Menagerie:** "Repair" on the villager man and girl, "Tear" on the vampire (in, loop, end).
- **Sounds page:** the five sounds.
- All `review:` flagged; nobody waits for the owner. Notes, exactly this short:
  - "Damage now shows in two steps." - "The bar is broken: the gate hangs open." - "The brazier is torn down."
  - "Mends at chest height with a mallet." - "Rips at a gate or brazier with both hands." - "Feeding sound without the gasp."

## 11. What stays temporary

Nothing in the assets. In the Menagerie the villager and vampire work on air, as in step 15.

## Done means

The artist sends: the measured gates; every kind x look x tier at noon and at night from the game camera; the two moments as frame strips;
both villagers' `repair` and the vampire's `tear` from side, front and the game camera at 8 headings. I record my own.

1. Whole, battered and wrecked are told apart at the game camera for all seven kinds and both tiers, in all four facings, by day, by night and in night vision.
2. HP 95 looks whole, 90 battered, 50 battered, 45 wrecked. The same row always gives the same look.
3. A broken bar and a gate opened for a walker are told apart in one glance, also when the gate is wrecked.
4. A torn-down, an unlit and a destroyed brazier are three different pictures. The torn-down one has no glow of any kind.
5. The bar and the bowl fall with weight: nothing snaps, floats, sinks into the ground or passes through a post.
6. `repair`: a player says "mending"; body and weight move with each blow; the mallet meets the contact point; the off hand holds the work; both bodies.
7. `tear`: a player says "ripping it loose"; legs and back pull; the ways in, out and broken off have no pop from any frame.
8. No foot slides, no tool leaves the hand, no limb goes through the body, no loop seam, at any of the 8 headings.
9. The three icons read at 34 px and none is taken for Build, Tear down or Strike.
10. The five sounds are recordings with credits, pass the check and fit their moment. No gasp is left in the clip, the recipe or the credits.
11. The limits of section 8 hold; other clips are bit-identical (the girl's: section 13.4); only the three bodies' pins changed.
12. No ring, particle, smoke, bar or marker anywhere. Verdict at best `RESULT: PASS (pending owner motion check)`.

## 12. Fix list before step 13 (live review, 2026-12-25)

Fixes to what exists, no new looks. The sheets are the ones step 12 used: game camera, four facings, noon, moon, night vision.
The limits of section 8 stand (wall <= 300 triangles, torch <= 200, +0 draw calls and textures, body caps); if a fix doesn't fit, send the number.

**Fix now**

1. **Brazier: three steps, by day and by night.** Whole and battered look the same at noon; at night the flame draws the eye off the rest.
   - Battered: bowl tilt 10° -> 15°; one bite out of the rim, 0.30 m wide and at least 0.12 m deep, on two opposite sides (the
     dent alone doesn't show); the pale stone patch, at least 0.25 x 0.40 m, on all four sides of the stand (now two).
   - Wrecked: tilt 20° -> 28°; the two stones on the ground about 1.6 times as big (0.5 m long), both pale, on opposite sides, each
     seen beside the stand in every facing. Battered has no loose stone on the ground.
   - The flame stays within 0.1 m of `FLAME_AT`; the torn-down brazier keeps its picture.
   - Done when: in all 12 views the three are named right with the labels covered, also with the flame lit.
2. **Torch: no facing where the damage is edge-on.** Turn the damage of both looks 45° about the post, so every facing shows it at an angle.
   Battered: the pale splint reaches 0.45 m out from the post. Wrecked: the lean of the broken upper part 10° -> 15°, the pale break
   0.25 m high on both pieces. The flame stays within 0.1 m of `FLAME_AT`.
   - Done when: facings 1 and 3 by moon and in night vision give three different outlines, named right with the labels covered.
3. **Wood wall, seen end-on at night.** Wrecked only: the two logs knocked out of the row lie at its foot, one on each side, along the wall,
   about 1.5 m long, one pale snapped end each, clear of the struts and within the box + 0.3 m. Battered stays as it is.
   - Done when: facings 1 and 3 by moon and in night vision show wrecked with a log beside the wall and battered without.
4. **Girl's `repair`: the mallet clears her face.** At both blows the mallet head sits right under her chin (side view, from about
   t = 0.4 s and again at the second blow). Contact point 0.57 -> 0.66 m ahead and 1.17 -> 1.12 m up, the off hand along with it, and
   about 10° less neck and head bow at the blow; the hips and chest keep their work. The mallet comes back past the shoulder, not the cheek.
   - Done when: mallet head to head and neck mesh is at least 8 cm in every frame of the loop, and the side view shows sky between mallet
     and chin. Measure the man too; under 5 cm, fix him the same way. Contact times stay 0.50 and 1.233 s; send the new contact point.
5. **Man's `repair` -> idle: he steps, he doesn't slide.** Both flat feet glide about 20 cm in 0.25 s. Add a `repair-end` of 0.3 to 0.4 s as
   the way to idle (as `tear-end` is for the vampire): the front foot lifts at least 4 cm and steps back beside the other, the mallet
   comes down with it. Repair -> walk is clean and stays direct. The girl's skirt hides her feet: she needs none.
   - Done when: a foot on the ground moves under 2 cm from the last repair frame to idle, from any point in the loop, and nothing pops.

**Accepted, no work**

- **The bar halves' fast start:** a vampire wrenches the bar off; the path is unbroken and ends in a hop, and slower halves would risk being
  caught by the leaves swinging open. On the live page it reads as a bar breaking.
- **Tear broken off into run, hit and die:** filmed for this review from two points in the loop, from the side, and from one of them at the game
  camera, front and behind. No pop, and the hands let go at once.
- **The gates, bell, storehouse, watchtower, stone wall and the three icons:** as delivered.

Step 13 measures the full match (section 8); it isn't part of this list. Send: the new sheets for 1 to 3; side, front and game-camera takes for 4 and 5.

## 13. Last touches (after step 13's client code, 2026-12-25)

Fix round 1 is live. Four small things are left, no new looks. The `repair` loop itself doesn't change: same poses, contact points and times.

1. **A step into `repair` (`repair-in`), man and girl.** From standing, the front foot glides forward flat: about 20 cm in 0.15 s on the man.
   The girl has the same slide; her skirt hides all but the front shoe, so it shows less, but she gets the same clip (item 3 needs it too).
   - 0.3 to 0.4 s: the front foot lifts at least 4 cm and lands where the loop has it, the off hand goes to the work, the weight follows.
     It ends exactly on the loop's first pose. Used from idle, walk and run, as `tear-in` is; hit and die still cut in at once.
   - The blows count from the start of the loop, not of `repair-in`: 0.50 and 1.233 s. Tell the game-dev, so the hammer sounds stay on the blow.
   - Done when: from idle, a foot on the ground moves under 2 cm until the loop starts, the front foot lifts at least 4 cm and nothing pops;
     from walk and run nothing pops. Both bodies, high and game models, by the test that measures `repair-end`.
2. **Tearing down a wrecked brazier, if still open.** (The game-dev does this in code if possible; check first and skip it if done.) The
   wrecked look's two big pale stones are swapped for the smaller ones of the torn-down look, so they jump. A wrecked brazier that is torn
   down keeps its own two stones: same place, size and turn, during the fall and after. Whole and battered ones keep today's two small stones.
   - The bowl and the coals must not land in a big stone. If they touch, move the bowl's resting place, not the stone (0.5 to 0.8 m from the
     stand's middle, never behind it from the game camera).
   - Done when: in all four facings the wrecked and the wrecked + torn-down pictures laid over each other show both stones in the same
     place, and the fall strip shows them still. The three torn-down pictures still can't be taken for a standing brazier.
3. **The mallet doesn't shrink or grow in the hand.** Not acceptable as it is: he stands still, the mallet hangs in full view and gets smaller over about
   0.2 s, from the game camera too. A wooden tool can't do that. Instead he puts it away:
   - `repair-end`: as he steps back, the hand carries the mallet, at full size, down to the back of the right hip, as if hooking it on the
     belt. There it goes at once: full size in one frame, gone in the next. The hand then falls to idle, empty. The clip may grow to 0.5 s.
   - `repair-in` is the reverse: the hand reaches behind the hip, the mallet is there at full size at once, and comes up into the first swing.
   - Both clips end (`repair-end`) and start (`repair-in`) without the mallet, so the fade to or from idle has nothing to scale. No mallet on
     the belt in idle: that would change every other clip.
   - Accepted as they are: `repair` straight to walk, run, hit or die, and the other work clips. There the body is moving, or it is
     the same as before; they can be a later wish.
   - Done when: on every filmed frame of `repair-in` and `repair-end`, with their fades to and from idle, the mallet is either full size or not
     there (at most one frame in between); it goes through no leg, tunic or skirt by more than 1 cm; seen from the game camera at 8 headings a player says
     "he puts it away".
4. **File room, and one exception to "bit-identical".** The numbers are the cto's.
   - Man: 7,176 B left. His cap goes up once, to 680,000 B, in `scripts/art-budget.mjs` and wherever `art-check` and its tests repeat it.
     Every other clip of his stays bit-identical.
   - Girl: 164 B left, and her cap stays 680,000 B. Before any new clip, drop the tracks that never move and equal the rest pose (596 of
     1,670, about 45 KB). Only for this her file is **not** bit-identical: a dropped track must be constant and at rest, and all kept tracks stay as they are.
   - Done when: every old clip, sampled over its whole length, gives the same pose before and after within 0.001 on every bone, also halfway through
     a cross-fade between two clips, in the Menagerie's player and in the game's; both files are under their caps; and only these two bodies' pins changed.

Send: `repair-in` and `repair-end` of both from the side, the front and the game camera at 8 headings, from idle and from walk; the brazier sheets and fall
strip if item 2 was done; the measured numbers. In the Menagerie the review notes stay short: "Steps up to the work.", "Puts the mallet away."
Verdict at best `RESULT: PASS (pending owner motion check)`.

**Measured (2026-12-25), full and game bodies, by `fangRepair.test.ts` with ART_DIR:** from idle a foot on the ground moves 1.35 cm at most
(man; girl 0.75) until the loop starts, the front foot lifts 7.3 cm; the mallet is full size or not there on every frame, at most 0.8 cm into the
clothes (man; girl 0). The girl's file: 288 tracks dropped, only those constant and exactly at rest (33 KB, enough); 1,656 poses, a
quarter, half and three quarters through every cross-fade included, differ by less than 0.000001.

## 14. A clearer broken bar (live review, 2026-12-26; build plan step 19)

On the live page a gate with a broken bar is too easily taken for one that is only damaged. This replaces the leaf angles of section 3; the bar halves, the
moment's timing and the mending stay.

**The numbers that count are in section 14 of [the skills brief](of-fire-and-fang-skills.md): the angles below did not fit the post.**

- **Right leaf (torn):** tilted about 9 degrees (now 4.2), its free corner on the ground, open to at most 110 degrees.
- **Left leaf:** stays at 75 degrees and loses its free-edge board at bar height: a jagged gap you can see through.
- Same materials, no new draw calls, torchlight unchanged, <= 2,500 triangles a look. No leaf goes through a post, the ground or a bar half, at rest or while it swings.
- **Check:** wood and stone, four facings, whole and wrecked, beside a lit brazier, with a villager in the opening, from the game camera.
- **Done when** it is told apart from a merely damaged gate in one glance.
