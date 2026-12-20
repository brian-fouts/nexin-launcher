# Sound pass: low and full, judged against the turret (art-director brief, 2026-12-19)

Owner 2026-12-19, verbatim:
- "the clapper sound is awful. there is nothing satisfying about it. its just a simple ticking noise. you need to stop
  selecting noises that are similar to the midi sounds i told you to get rid of" / "the turret sounds good"
- "the heal sound is too high pitched. that pop is not acceptable. the last part of the sound is fine"
- "the anvil sounds better but its still a bit too high pitched. it would be nice to lower it a little"
- "the cork sound doesn't match the style of any game. remove it"
- "the flag sound is fine, the return sound is bad"
- "the magic sound is too high pitched. im going to tell you to replace pretty much anything that is high pitched"
- "teleport is too high pitched"
- "crackle 1 and 2 sound awful. lazers make pew pew", then, of an Epidemic Sound track: "this one should be the arc laser"

Rules: [README.md](README.md) "Sounds: real recordings only" and "Body and payoff: low and full by default".
Inventory: [sounds.md](sounds.md). Previous pass: [sounds-level-anvil.md](sounds-level-anvil.md).

**Pass A** (start now, one artist pass, one deploy): game start, heal, anvil, cork removal + Capture the Flag power-up,
flag return, magic, teleport; plus the Tower Defense arc laser, prepared locally and held out of the commit (A8).
**Pass B** (after pass A is OK'd): every other high-pitched or thin sound in the audit below, most-played first.

## The two references (owner-approved)

| File | What it is | Body (s above -30 dB) | Centroid | Energy < 250 Hz | Energy > 3 kHz |
|---|---|---|---|---|---|
| `arcade.turret` | BigSoundBank #2853, one rifle shot outdoors | 0.26 | 777 Hz | 34.5% | 2.5% |
| `arcade.flag` | BigSoundBank #1789, shaken nylon flag (keep exactly as is) | 0.38 | 537 Hz | 21.3% | 0.1% |
| `arcade.clapper` (fails) | one clapperboard clap | 0.06 | 3887 Hz | 0.8% | 66.8% |
| `arcade.magic` (fails) | small chime cluster | 0.96 | 11807 Hz | 0.0% | 100% |

## How "not thin" is measured (every new file in pass A and B)

Decode with macOS `afconvert -f WAVE -d LEI16 in.mp3 out.wav` (no ffmpeg needed), then numpy
(`art-work/motion-venv/bin/python`), mono, first 4 s: **body** = how long the 10 ms RMS envelope stays within 30 dB
of its peak; **centroid** and **band shares** from one Hann-windowed FFT of the clip. The bar, unless a section below
says otherwise:

1. Body at least 0.25 s (ticks, clicks and pops measure 0.02-0.08 s).
2. Centroid at most 1.0 kHz; energy above 3 kHz at most 10%.
3. Energy below 250 Hz at least 20%.
4. Not tonal: the strongest spectral peak (+-3% around it) holds at most 30% of the energy (a music-box note holds
   nearly all of it). The anvil is the exception (its ring is the point; it has its own target).
5. The numbers are necessary, not enough. Today's flag_return measures low (centroid 456 Hz) and the owner still
   calls it bad, because what you hear first is a thin cloth snap and a lone snare tick. Listen to it next to the
   turret and the flag: it needs an impact, weight and a tail, with nothing thin on top.

The artist's report gives these four numbers for every new file, next to the turret's.

## Pass A

### A1. Game start (all 10 arcade games): replace `clapper.mp3`

`arcade-frontend/src/main.ts` plays it at vol 0.5 when the phase leaves "starting", in Bling My Grunt, Bounty Hunters,
Capture the Flag, Castle Squabble, Chonk Sticks, Ice Shenanigans, Of Fire and Fang, Polar Pickup, Shroom World and
Skimmer Skirmish (fantasy, arctic, castle and space settings). It has to read "the round begins" in all of them. Candidates, in order:

1. **One heavy war drum hit**: a big bass drum or large frame drum struck hard in a room, with a deep boom and a
   0.5-1 s decay. It must be bigger and deeper than Tower Defense's wave-start bass tom (`towerdefense.wardrum`), not a copy of it.
2. **A heavy wooden gate or door slammed shut**: a big wooden impact with a low boom and a short room tail, and no
   latch click or creak on top.
3. **A distant cannon shot** with a rolling tail. Third choice only: it can be confused with in-game explosions in
   Capture the Flag and Castle Squabble.

Length 0.5-1.5 s. No bell, gong, chime, horn note, sting, clap or click. Name the file after the sound
(`start_drum.mp3`, `start_gate.mp3` or `start_cannon.mp3`) and delete `clapper.mp3`.

### A2. Heal (Bounty Hunters, health orb picked up): remove the pop entirely

`heal.mp3` = a cork pop (0-0.12 s, -GeorgeDiamond- #578640) and then a gulp (0.16-0.47 s, haus.the.child #829847).
- **Keep the gulp exactly as it sounds now**: same source, same cut, same filters and loudness.
- **First choice: no opening at all.** Use the gulp alone, starting on its own soft onset (fade-in at most 10 ms, no
  click), with nothing above -30 dB before it.
- Only if the gulp alone does not read as "drinking a potion": add a short, low liquid slosh in a thick glass bottle
  before it (centroid at most 600 Hz, no pop, clink or glass tap). Never another pop.
- The gulp may be shorter than bar 1; it must still pass bars 2 and 3.

### A3. Anvil (Chonk Sticks, Capture the Flag, Tower Defense build): 2-3 semitones lower

Today the file is ldezem #386129 pitched down 1.5 semitones, with its main ring at 2.0 kHz. Tower Defense plays it
at rate 0.7-0.8, so players there hear the ring at 1.40-1.60 kHz.
- Re-cut it from the source with the same chain (strike cut, ring fade, filters, partial cuts), pitched down about
  4-4.5 semitones in total, so the **ring in the file is 1.60-1.78 kHz (aim for 1.68 kHz, 3 semitones below
  today)**. Don't re-pitch the current mp3: that would lose quality a second time.
- **Keep the sharp strike**: the attack peak lands within 10 ms of the onset, with no soft swell.
- Tower Defense: keep `recipes.ts` `build` at rate 0.7-0.8. The heard ring becomes about 1.18-1.34 kHz, about 3
  semitones below what's live. Update the comment there and `RING` in `tower-defense-frontend/src/audio/audio.test.ts`.
- Same file name on both hosts, identical bytes. Report the old and new ring, both in the file and as heard in TD.

### A4. Remove `cork.mp3`; give Capture the Flag a new power-up sound

Delete `arcade-frontend/public/sfx/cork.mp3`, its `audio.ts` entry, both CREDITS lines, its sounds.json row and its
mentions in docs/art/sounds.md. Its only use is `flintlock.ts` `e.k === "power"` (ward, fury or haste picked up, vol
0.4). That event gets a new sound that fits a black-powder battlefield and passes the bar. Candidates:

1. **A black-powder flare**: a pinch of gunpowder or a gas burner catching, with a low "whoomp" and a brief crackle.
   No crack or bang: it must not sound like a shot. Tower Defense's `whoomp` (BigSoundBank #1340, gasoline fire
   catching; body 0.93 s, centroid 476 Hz, 77% below 250 Hz) already passes the bar. Copy it if nothing better turns
   up, and credit it in the arcade CREDITS too.
2. **A heavy wooden supply crate thrown open**: the lid knocked off and dropped, a wood thump with a short rattle of
   the contents.

No pop, click, chime, coin or sparkle. It must be easy to tell apart from the new game-start and flag-return sounds.
Name it after the sound (`powder_flare.mp3`, `crate_open.mp3`).

### A5. Flag returned (Capture the Flag): replace `flag_return.mp3`

Today it is a cloth snap at 0.09 s plus one snare hit (RichieMcMullen #386797, binkusthetrinkus #661681). Keep
`flag.mp3` (flag taken) exactly as it is. The new sound belongs to the same cloth family as `flag.mp3` but must be
clearly different and heavier:

1. **The flag pole planted back**: a heavy wooden pole thumped down into earth (a low wooden thud), then a big canvas
   flag settling with one or two slow flaps.
2. **A large, heavy canvas** (a sail or tarp) snapped open once with a deep whump, then a short flutter. Bigger and
   lower than `flag.mp3`.

No snare and no drum (the game start may be a drum). No thin cloth crack on top, and nothing like the banned death
thud. Length 0.5-1.2 s. Keep the name `flag_return.mp3`.

### A6. Magic shot (Castle Squabble): replace `magic.mp3`

`castle.ts` plays it for every magic attack (the purple bolt from magic units) at vol 0.12 with gap 0.15. It repeats
a lot, so keep it short (0.3-0.6 s). Candidates:

1. **A deep electrical arc**: a big transformer or Jacob's-ladder arc, low-passed so the crackle sits low (no fizz
   above 3 kHz), with a low whoosh.
2. **A torch or fire-poi swung fast past the mic**: a low "fwoom" with a little fire roar.

No chime, sparkle or shimmer. It must not sound like the Tower Defense arc laser (A8). Keep the name `magic.mp3`.

### A7. Teleport (Polar Pickup, Shroom World): replace `teleport.mp3`

`escape.ts` plays it at vol 0.45 when a player teleports. Today it is a stick whoosh plus dream-catcher chimes
(centroid 13.5 kHz). Candidates:

1. **A deep rush of air**: a large tarp, sail or heavy cloak whipped through the air, slowed for weight, ending in a
   soft, low thump (the arrival).
2. **A strong wind gust** that swells and cuts off on a muffled, low whump (it fits both the arctic and the mushroom
   forest).

Length 0.6-1.0 s. No chimes, sparkle or bells. Keep the name `teleport.mp3`.

### A8. Tower Defense tesla tower: the owner's arc laser (prepare locally, hold out of the commit)

`towerdefense.crackle1` / `crackle2` (BigSoundBank #1252, electric fence shock; body 0.02 s, centroid 5.7-6.9 kHz)
play for every tesla `chain` event (`audio/cues.ts`, `recipes.ts` `zap`, rate 0.9-1.15, with a `weld` layer on top).
The owner picked the replacement: **Epidemic Sound "Lasers, Gun, Laser, Small"**, id
`535cbc9b-66b8-4ce7-82d6-a7e12f59bf6c`, 5.1 s
(https://www.epidemicsound.com/sound-effects/tracks/535cbc9b-66b8-4ce7-82d6-a7e12f59bf6c/). Don't look for a CC0 pew
for this one.
- **Crop it: the track holds 4 separate laser shots** (owner: "you have to crop it. its 4 sounds in 1"). Cut it into
  4 single-shot files, `arc1.mp3`-`arc4.mp3`, one shot each, each with a soft start (fade-in of a few ms, no click),
  a clean end (fade-out on the shot's own tail, no cut-off, no next shot bleeding in) and the folder's mastering
  level. Lower one a little only if it is shrill next to the gun tower (keep the punch).
- TD code: `recipes.ts` `zap` plays `["arc1", "arc2", "arc3", "arc4"]` at random as variants (keep a small rate
  spread); add them to the TD clip list; `crackle1.mp3`/`crackle2.mp3` are deleted with their sounds.json rows and
  credits; update the recipe/audio tests (4 variants, no `crackle*`).
- Drop the `weld` layer from `zap` (it is a high fizz, 4.8 kHz). `weld.mp3` then goes, with its row and credits.
- Credit: exactly `Epidemic Sound (subscription)`, the track title and id, and our edits.
- **On hold:** the artist may download it and prepare the files locally only. **Keep them out of the pass A commit and
  deploy** until the coordinator says the owner has decided whether Epidemic files may go into the public repo.
  Pass A ships with today's crackles in place.

### Pass A code, tests, credits and the Sounds page

- `audio.ts` `FILES`: new names in, `clapper` and `cork` out. `main.ts` plays the new start file; `flintlock.ts`
  plays the new power-up file.
- Tests: no game and no `FILES` entry plays or loads `cork` or `clapper`. Add both to the banned list next to `gong`
  and `zap1` in `matchmaker-frontend/src/pages/soundsLogic.test.ts`, and add an arcade test over `FILES` and the game
  sources. The "Of Fire and Fang plays the arcade start clapper" test follows the new id. TD anvil test as in A3.
- CREDITS.txt (arcade and TD): every new or changed file has its detailed line and its per-file line (source URL,
  author, CC0, edits); the `clapper` and `cork` lines are gone. **CC0 only in the commit: no Epidemic files** (A8
  waits).
- sounds.json: new rows and hashes, removed rows gone, `review:` bullets in plain words, for example "war drum for the
  start of a round", "replaces the clapper", "cork pop removed, only the gulp", "anvil a little lower", "flag pole
  planted back", "deep electric crackle", "deep rush of air", "real recording, CC0".
- Update the docs/art/sounds.md rows. The catalogue check `scripts/tests/test_sounds_catalog.mjs` and the arcade, TD
  and matchmaker test suites pass.

## Pass A done means

1. Game start: one heavy, satisfying hit with a boom and a tail (drum, gate or cannon) that passes bars 1-5. No clap,
   tick, bell or note. `clapper.mp3` is gone and no game plays it.
2. Heal: no pop and nothing high before the gulp; the gulp sounds exactly as before.
3. Anvil: the ring in the file is 1.60-1.78 kHz (report the old 2.0 and the new value) and the sharp strike is kept.
   The ring heard in TD is about 3 semitones below today's and not muddy.
4. `cork.mp3` is gone everywhere, and a test fails if any game plays `cork`. The Capture the Flag power-up plays a new,
   full-bodied sound that is not a pop or click and passes the bar.
5. Flag returned: cloth family, heavier than and clearly different from `flag.mp3`; no snap or snare; passes the bar.
6. Magic shot and teleport: low and full, centroid at most 1.0 kHz, at most 10% of the energy above 3 kHz; no chime or sparkle.
7. Every file is a real recording whose source page was read, CC0, with a soft start (no click), a clean end and the
   folder's mastering level. Credits, sounds.json review flags and tests as above.
8. A8: four single-shot arc laser files, each clean (no click at start or end, one shot only), ready locally and
   measured, with the TD code change prepared; none of it in the commit until the owner decides.
9. The owner listens on the live `/sounds` page and OKs; the flags come off on the OK.

## Pass B: the owner's replace list (high-pitched, thin, ticks, clicks, single notes)

Measured on origin/main 36963507 as above. Every replacement meets bars 1-5, keeps its job and stays in its game's
world (a real thing the player sees). Rows run from most-played down. Reference values: turret 777 Hz with 2.5% of
its energy above 3 kHz; flag 537 Hz with 0.1%.

**Status (2026-12-19, branch work/sounds-pass-b):** every row below is replaced and passes the numbers, except
`ff_bell`, `t_crickets` and `t_musicbox` (owner decides); the six unused sounds are deleted. Inventory and notes:
[sounds.md](sounds.md) "Pass B".

**B1. Played on almost every action**

| Sound | Game, job | Centroid | > 3 kHz | Body | Problem |
|---|---|---|---|---|---|
| arcade.ratchet / td.ratchet | Bling, Castle melee swing; Chonk snag; CtF weapon swap; TD build layer | 9599 Hz | 96% | 0.72 s | high rattle of clicks |
| arcade.chips1 | Bling, Castle, Bounty, Chonk, CtF, Shroom: buy, upgrade, coins, bounty, candy | 7066 Hz | 98% | 0.07 s | thin chip click |
| arcade.chips2 | Bling, Castle, Chonk, CtF: buy, upgrade, coins, snack | 5466 Hz | 82% | 0.15 s | thin chip click |
| arcade.wrench / td.wrench | Bling, Castle build/upgrade; CtF splinter; Polar pickup; TD build | 3817 Hz | 57% | 0.42 s | high buzzing rattle |
| arcade.slime1 / td.slime1 | Chonk chomp; CtF tar pot; TD slime launch, oil | 3649 Hz | 60% | 0.42 s | high squelch |
| arcade.sk2_laser1-3, sk2_hit1-2 | Skimmer Skirmish laser shot, laser hit | 466-646 Hz | 0% | 0.16 s | tuned notes (already on the list): make them a pew from the same family as the A8 arc laser, lower and punchy |
| td.torch | TD rocket launch (motor) | 4931 Hz | 58% | 0.72 s | high hiss |
| td.ice1, td.ice2 | TD frost (enemy slowed), shatter layer | 4137 / 5711 Hz | 45% / 65% | 0.98 / 1.11 s | high crackle |
| td.glass | TD shatter (frozen enemy breaks) | 9692 Hz | 99% | 1.21 s | glass tinkle |
| td.splash1, td.splash2 (and arcade copies) | TD oil lob; Shroom World player down | 1612 / 1833 Hz | 13% / 15% | 0.56 / 0.36 s | small, high plop |
| td.slime2 | TD slime launch, plague | 1720 Hz | 4% | 0.53 s | thin squelch, no low end |
| td.bubbles (and arcade) | TD plague launch; Bounty decoy, poof | 916 Hz | 0% | 0.04 s | tiny mouth-bubble pops |
| td.cannon1, td.cannon2 | TD cannon launch (layered over a low boom) | 1021 Hz | 4% | 0.05-0.08 s | short crack on top |
| holdem.chips1, chips2, chipsbig | Hold'em call, bet/raise, all-in/pot | 7066 / 5466 / 6382 Hz | 98 / 82 / 86% | 0.07-0.15 s | thin chip clicks (look for heavy clay chips on thick felt) |
| holdem.check, fold, flip, shuffle | Hold'em check, fold, street dealt, hand starts | 3130 / 4597 / 959 / 4774 Hz | 45 / 53 / 10 / 56% | 0.11-1.03 s | high, light card taps and slides |

**B2. Played often (each turn, round, kill or pickup)**

| Sound | Game, job | Centroid | > 3 kHz | Body | Problem |
|---|---|---|---|---|---|
| holdem.turn | Hold'em, it is your turn | 526 Hz | 0% | 0.73 s | one music-box note (tonal) |
| arcade.turn | Polar Pickup, Shroom World checkpoint, milestone | 526 Hz | 0% | 0.73 s | one music-box note (tonal) |
| td.tick | TD countdown 3, 2, 1 | 2692 Hz | 34% | 0.12 s | clock tick |
| arcade.e_boing (and the Hold'em emote) | Chonk hook hits a wall; Polar, Shroom revive, eat | 767 Hz | 0% | 0.73 s | cartoon harp boing (tonal) |
| arcade.headshot | Chonk Sticks HEADSHOT | 1021 Hz | 4% | 0.05 s | short crack, no boom or tail |
| arcade.harpy_shriek | Castle Squabble harpy | 3266 Hz | 39% | 0.79 s | shrill owl screech |
| holdem.chat | Hold'em chat message | 5623 Hz | 98% | 0.07 s | chip click |
| holdem.blinds_up | Hold'em blinds up | 1677 Hz | 17% | 0.26 s | light plastic clatter |
| arcade.e_moneyrain | Shroom World golden shroom | 11395 Hz | 100% | 0.75 s | coin tinkle |
| arcade.e_cheer (and the Hold'em emote) | Chonk bullseye; CtF flag captured; Polar, Shroom finish | 1887 Hz | 11% | 1.99 s | thin applause, no low end |
| arcade.beam | Bounty Hunters cloak (already on the list) | 115 Hz | low | 2.01 s | a designed laser for a cloak: use a low cloth or air swirl, not a laser |
| td.saucer + td.beam | TD laser tower loop (already on the list) | 4263 Hz | 84% | loop | a continuous beam, not a pew: a low recorded electric hum |

**B3. Emotes, teases and Of Fire and Fang (not played in game yet)**

| Sound | Game, job | Centroid | > 3 kHz | Problem |
|---|---|---|---|---|
| holdem.e_gg | emote "gg" | 4352 Hz | 80% | boxing bell ding |
| holdem.t_musicbox | tease "musicbox" | 524 Hz | 0% | music-box tune (tonal) |
| holdem.t_crickets, t_foghorn | teases | 4498 / 3339 Hz | 100 / 42% | shrill chirps; high horn |
| holdem.e_kiss, e_rimshot, e_clap | emotes | 8607 / 4286 / 1701 Hz | 58 / 69 / 6% | tiny smack; cymbal; thin claps |
| arcade.ff_stone | Fang mining stone | 2634 Hz | 43% | metal tink |
| arcade.ff_wall_break | Fang a wall breaks | 2190 Hz | 10% | splintering with no low crash |
| arcade.ff_bell | Fang alarm bell | 356 Hz | low | one bell toll (tonal; an in-world bell, so the owner decides) |

**Not played by any game** (delete rather than replace, or replace before first use): arcade `glass`, `ice1`,
`e_kiss`, `e_rimshot`; Hold'em `deal1`, `deal2`.

**Already on the replace list** (tuned notes or licence): the rest of the 18 `sk2_*` (Skimmer Skirmish) and all 11
`ice_*` (Ice Shenanigans) tuned-note sets, `thud1`/`thud2`, `e_trombone`, `t_kazoo` and `t_drumroll`. Their
replacements meet the same bar.

Pass B gets its own done-means when it starts: for each sound, the four numbers next to the turret's, the job kept,
and the owner's OK on `/sounds`.
