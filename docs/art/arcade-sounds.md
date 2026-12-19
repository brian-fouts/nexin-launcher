# Art brief: soft, harmonic sounds for Skimmer Skirmish and Ice Shenanigans (2026-12-17)

> **SUPERSEDED (owner hard rule 2026-12-19):** the tonal rules below (one pentatonic scale per game, "Tonal and
> soft", the synth/sox source preference, the T-clip tonality and scale targets, `exact` playback for tuned clips)
> no longer apply. Only real recorded sounds, no synthesized, MIDI-like or tuned-note sets: see
> [README.md](README.md) "Sounds: real recordings only". The `sk2_*` and `ice_*` files made from this brief are
> marked "To be replaced" in [sounds.md](sounds.md). Still in force: soft edges, peak, brightness, one mastering
> level, loudness per event in code. Kept below as history.

> Plan: [docs/feedback-2026-12-17.md](../feedback-2026-12-17.md#steps) steps 11 (this brief), 12 (artist),
> 13 (art-director review), 18 (game-dev wiring), 19 (live). Tech: [docs/tech/feedback-2026-12-17.md](../tech/feedback-2026-12-17.md)
> A1-A3. Rule (superseded): [README.md](README.md) "Sounds: real recordings only".
> Feedback from tps (the owner):
> - Skimmer, 1846f526: "none of the sounds are pleasurable to listen to. the popping noise of the lasers are actually
>   annoying and the special weapons dont seem to make any sounds at all".
> - Ice, c44186a9: "the sounds need to be less loud, and more.. harmonic? they feel sharp on my ears".

## What is wrong today (measured 2026-12-17, art-director, from `public/sfx`)

- **Four Skimmer files are silent.** `sk_laser1`, `sk_kill`, `sk_pen` and `sk_portal` decode to silence: their mp3
  frames are padding only, peaks -60 to -180 dBFS. Because `shot` picks `sk_laser1|sk_laser2`, half of all laser shots
  make no sound. Kills, portals and the pen release are silent too.
- **The special weapons are effectively inaudible.** `sk_ric` is a 0-ms click at about -36. `sk_blast` and
  `sk_burst` sit at -44 and -41 before their 0.25-0.3 volume, so they are heard at about -55. `sk_capture` is about
  -52. Only the laser pop (`sk_laser2`, 5 ms attack) is heard, so the game sounds like popping and nothing else.
- **Ice uses loud cartoon clips with hard edges.** `turn` (checkpoint and milestone) has a 0-ms attack and is heard
  at about -18. `e_trombone` is heard at about -12, `e_gasp` and `e_cheer` at about -21, `whoosh` at about -23.
  Broadband noise is what feels "sharp".

(Loudness here is the max 400 ms window in dBFS RMS. "Heard" = clip level + the code's volume in dB.)

## Direction

- **Tonal and soft.** Every clip has a soft start (attack >= 15 ms, no click), a smooth decay and a fade to
  silence. Little energy above 4 kHz.
- **One key per game.** Tonal clips are tuned to one pentatonic scale per game, so any overlap of shots, hits and
  chimes sounds like a chord, never a clash.
  - Skimmer Skirmish: **D minor pentatonic** (D F G A C).
  - Ice Shenanigans: **C major pentatonic** (C D E G A).
- **Timbres:**
  - Skimmer is space magic-tech: soft sine/triangle voices with gentle FM, glassy synth plucks and pads, airy
    swells. No noise bursts, no metal impacts, no gun pops.
  - Ice is wood and glass: marimba, kalimba and soft felt-mallet bells, low-passed so the glass never rings
    sharp. Snow is a low muffled "fwump" (noise low-passed at about 1.2 kHz under a soft low note). No cartoon
    voices (gasp, cheer, boing, trombone).
- **Sources:**
  - Preferred: sounds made for Nexin, synthesized with a committed script (`tools/sfx/`, sox or an offline Web
    Audio render). Tuning and edges are then exact, and the set can be re-rendered.
  - Also allowed: CC0 recordings (Freesound "Creative Commons 0", BigSoundBank, Kenney), but only once pitched to
    the scale, low-passed and enveloped to the targets.
  - Credit every file in `public/sfx/CREDITS.txt`.
- **One mastering level, loudness per event in code.** Every new file is mastered to the same level (below). How
  loud each event is heard comes from the `vol` the game-dev sets from the tables:
  - vol = 10^((heard + 20) / 20).
  - Sounds from other players' ships or players are another -6 dB (x 0.5).
  - Every heard level is at least 6 dB below today's loud clips. The game-dev may move an event by up to ±3 dB at
    the owner's listen, never above -22.

## Skimmer Skirmish clips (new names `sk2_*`; T = tonal, N = noise-based)

| File | Event (`SFX` key) | Sound | Length | Heard (own) | vol own / others |
|---|---|---|---|---|---|
| sk2_laser1, 2, 3 | `shot` (laser) | soft "pew": sine + quiet fifth, 15 ms attack, pitch glides down a fourth in 100 ms, 120 ms decay; variants on A4, C5, D5 (T) | <= 0.25 s | -38 | 0.13 / 0.06 |
| sk2_ric | `ric` (bouncing laser fire) | brighter two-note pluck, D5 then A5, glassy (T) | <= 0.35 s | -32 | 0.25 / 0.13 |
| sk2_seeker | `wisp` (missile fire) | low airy swell with a hum on D3 + A3 rising a tone, soft whoosh under it (T) | <= 0.6 s | -30 | 0.32 / 0.16 |
| sk2_seeker_hit | `blast` (missile impact) | muffled low thump with a tonal tail on D2/A2, low-passed at 2 kHz (N) | <= 0.9 s | -30 | 0.32 / 0.16 |
| sk2_toss | `toss` (grenade lob) | soft hollow "thoop", pitched on F4 (T) | <= 0.35 s | -32 | 0.25 / 0.13 |
| sk2_burst | `burst` (grenade burst) | warm low boom (D2) plus a short descending pentatonic shimmer, low-passed at 2.5 kHz (N) | <= 1.3 s | -28 | 0.40 / 0.20 |
| sk2_hit1, 2 | `hit` (laser hits a ship) | muted wooden-glass "tock" on G3 / A3 (T) | <= 0.25 s | -34 | 0.20 / 0.10 |
| sk2_kill | `kill` | ship splits: a soft descending three notes D4-A3-F3 over a low swell (T) | <= 1.3 s | -28 (you killed or died) | 0.40 / 0.20 (others' kills) |
| sk2_capture | flag `captured` | rising arpeggio D4-F4-A4-D5, bell-pad (T) | <= 1.6 s | -24 | 0.63 |
| sk2_taken | flag `taken` | two-note alert A4 to D5, soft (T) | <= 0.7 s | -28 | 0.40 |
| sk2_return | flag `returned` | falling D5 to A4 (T) | <= 0.7 s | -30 | 0.32 |
| sk2_portal | `portal` | airy swell with an upward sweep that ends on A4 (T) | <= 0.7 s | -32 | 0.25 / 0.13 |
| sk2_pen | `spawn` (pen release, own) | single soft chime on D5 (T) | <= 0.7 s | -32 | 0.25 |
| sk2_belt | `belt` (onto a conveyor) | low soft hum blip on D3 (T) | <= 0.5 s | -38 | 0.13 |
| sk2_obelisk | `obelisk` (today shares sk_taken) | deep resonant tone on D2 + A2 with a slow bloom (T) | <= 1.2 s | -28 | 0.40 |

The 3 specials then each have a fire sound (ricochet `ric`, missile `wisp`, grenade `toss`). The missile and the
grenade also have an impact (`blast`, `burst`). The ricochet's hit uses `hit`. No new server events.

## Ice Shenanigans clips (new names `ice_*`; Ice only, Polar/Shroom/Sugar Rush keep theirs)

| File | Event (escape.ts `e.k`) | Sound | Length | Heard (own) | vol own / others |
|---|---|---|---|---|---|
| ice_die | `die` (now: touching a snow bank) | muffled snow "fwump" (noise low-passed at 1.2 kHz) under a soft low marimba G2 (N) | <= 0.6 s | -30 | 0.32 / 0.16 |
| ice_revive | `revive` | two soft bells rising, C5 then G5 (T) | <= 0.7 s | -30 | 0.32 / 0.16 |
| ice_checkpoint | `checkpoint` | kalimba pair, E5 then G5 (T) | <= 0.7 s | -30 | 0.32 |
| ice_milestone | `milestone` | felt-mallet chime C5-E5-G5 (T) | <= 1.0 s | -28 | 0.40 |
| ice_teleport | `teleport` | glassy swell with an upward glide that ends on A4, low-passed at 3.5 kHz (T) | <= 0.6 s | -32 | 0.25 / 0.13 |
| ice_boost | `boost` | soft skate swish (low-passed air) with a gliding tone on G4 (N) | <= 0.5 s | -34 | 0.20 / 0.10 |
| ice_pickup | `skates`, `boots` | wooden marimba blip pair, G4 then C5 (T) | <= 0.5 s | -30 | 0.32 / 0.16 |
| ice_finish | `finish` | marimba run up C-D-E-G-A-C (T) | <= 1.6 s | -26 | 0.50 |
| ice_level | `level` (level clear) | warm bell chord C-E-G-C, slow bloom (T) | <= 2.2 s | -24 | 0.63 |
| ice_out | `team_out`, `eliminated`, `continue` | soft falling pair A4 then E4, felt mallet (T) | <= 0.9 s | -30 | 0.32 |
| ice_gameover | `gameover` | slow descending A4-G4-E4-C4, soft bell (replaces the trombone) (T) | <= 2.8 s | -26 | 0.50 |

## Targets per file (the step-12 check script measures every new file and prints one table row each)

1. **Format:** mono, 44.1 kHz, mp3 (CBR 96 kbps or VBR averaging <= 96), <= 3 s, <= 40 KB. All new files together
   <= 400 KB. The tables add up to about 22 s, about 260 KB at 96 kbps.
2. **Level:** -20 LUFS ±2.
   - Measure K-weighted momentary loudness, 400 ms window, 100 ms hop, and take the max.
   - Pad clips shorter than 400 ms with silence to 400 ms.
3. **Peak:** sample peak <= -3 dBFS.
4. **Edges:**
   - Attack >= 15 ms: the 5 ms RMS envelope takes at least 15 ms from 10% to 90% of its max.
   - The first sample is 0.
   - The last 10 ms are <= -60 dBFS (no click at the end).
   - No mp3 padding-only (silent) files: every file's peak is >= -12 dBFS.
5. **Brightness:** power above 4 kHz is <= 5% of the clip's total power (<= -13 dB).
6. **Tonality:**
   - Spectral flatness (50 Hz-4 kHz, whole clip): <= 0.15 for T clips, <= 0.40 for N clips.
   - Every T clip's strongest partial is within ±25 cents of a note of its game's scale, in any octave.
7. **Credits:** `public/sfx/CREDITS.txt` has a row per file: source URL and licence, or "made for Nexin (CC0)" plus
   the script and recipe. Edits are listed.

## Wiring notes for the game-dev (plan step 18)

- **No random detune on tonal clips.** `play(..., { exact: true })` for every T clip: today's ±6% random rate
  (`0.94-1.06`) moves notes about 1 semitone off the scale. Variety comes from the variants, which are all on the
  scale.
- Set `vol` from the tables (own / others). A2 applies: >= 60 ms between plays of the same clip, at most 8 voices.
- **Old files:**
  - Remove the silent `sk_laser1`, `sk_kill`, `sk_pen` and `sk_portal` and every `sk_*` file no longer mapped, from
    `FILES` and `public/sfx`, with their CREDITS lines.
  - Ice stops using `e_*`, `turn`, `zap*`, `whoosh*`, `wrench` and `thud*`. They stay in the repo for the other
    games that use them.
- Tests (plan step 18): every Skimmer `SFX` key and every Ice event kind in the tables maps to a file in `FILES`
  that exists. Volumes are <= the table value, and T clips play exact.

**Built (step 18, 2026-12-17).**
- Skimmer: `SFX`, `SFX_VOL` and `sfxOpts` (skimmerLogic.ts) carry the table above. Every event plays through
  `sfx(key, own)`: tonal clips play exact, the two noise clips (`blast`, `burst`) keep the small random detune.
  Missile and grenade impacts count as "own" when they come from your team.
- Ice: `ICE_SFX` / `iceSound` (escapeRace.ts). In escape.ts, when tk is "ice", Ice plays its own clips and skips the
  shared ones. Polar Pickup and Shroom World are unchanged.
- audio.ts (CTO A2): the same clip or group never plays twice within `MIN_GAP` (60 ms), even when a caller asks for
  less. At most `MAX_VOICES` (8) sounds play at once; extra ones are dropped and a slot frees when a sound ends.
- All 16 `sk_*` files and their CREDITS lines are removed.
- Tests: src/audio.test.ts and src/games/sounds.test.ts.

## Review (art-director, plan step 13, before deploy)

The check script's table (every row and every target in "Targets per file"), the CREDITS lines, and the file list
diff. I can't listen, so the art-director's verdict is on the numbers. The owner listens live after the step-18
deploy. Step 19 ends `RESULT: PASS (pending owner listen)` with this list for the owner:
- Skimmer: fire a laser, each of the 3 specials, take a hit, die, capture a flag.
- Ice: touch a snow bank, pass a checkpoint, take a portal, boost, finish a level.

## Done means

1. The check table shows all files passing 1-7: format, size, length, level -20 ±2 LUFS, peak <= -3 dBFS, attack
   >= 15 ms, clean ends, HF <= 5%, flatness in band, tonal clips on the scale.
2. Every event in both tables has its file. No Skimmer event maps to a silent or missing file, and each of the 3
   specials has a fire sound; the missile and grenade also have impacts.
3. Ice Shenanigans uses no cartoon voice clip (gasp, cheer, boing, trombone) and no sound with a 0-ms attack.
4. The heard levels (clip level + vol in dB) match the tables within ±3 dB. Nothing in either game is heard above
   -22, and others' sounds are 6 dB under your own.
5. Credits are complete and sources allowed (CC0, or made for Nexin with the script committed). No non-CC0
   samples.
6. The owner, listening live, finds the lasers no longer "popping" and Ice no longer "sharp" (pending owner listen).
