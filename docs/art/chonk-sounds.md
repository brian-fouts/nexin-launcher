# Art brief: Chonk Sticks sounds that fit (2026-12-20)

> Plan: [docs/feedback-2026-12-19-b.md](../feedback-2026-12-19-b.md) step 10 (art-director brief -> artist ->
> art-director review; arcade-frontend, matchmaker-frontend). Tech: [docs/tech/feedback-2026-12-19-b.md](../tech/feedback-2026-12-19-b.md)
> G10. Rules: [README.md](README.md) "Sounds: real recordings only" and "Body and payoff"; the measured bar and the
> two references: [sounds-game-start.md](sounds-game-start.md). Runs after steps 9 (gasp gone), 12 (all damage at
> the catch, one `chomp` event) and 13 (Backhook deny), all live.

Owner feedback 2cc61e20, in substance: almost every Chonk sound is wrong for the game; keep the clang when the hook
hits a wall and the death sound; the "what" and the "boing" do not match the style. (The "boing" was the old cartoon
bounce, already replaced by the owner's metal pick; the "what" was the gasp on a save, removed in step 9. Neither
comes back in any form: no voices reacting, no springy or cartoon sounds.)

## Direction

Chonk Sticks is heavy orcs throwing iron meat hooks on chains across a river: **heavy iron, chain, meat and bone**,
low and wet, horror-fantasy, never cartoon. Every new sound has an impact, weight and a tail, like the two
owner-approved references (`arcade.turret`, the rifle shot; `arcade.flag`, the shaken flag). Nothing thin on top:
no ticks, clicks, coin tinkles, chimes, whistles, springs, squeaks, cartoon splats, or anything high-pitched.

**References already in the repo to match (listen to these first, side by side with every new file):**
- `arcade.turret` and `arcade.flag`: the weight and tail bar (numbers in sounds-game-start.md).
- `chonk_throw` (heavy chain laid on the ground), `chonk_hooked` (gore squelch), `chonk_death` (deep monster
  breath), `chonk_bounce1-3` (metal ladder impacts = the wall clang the owner keeps): the owner's own picks, the
  palette every new Chonk sound must sit in.
- `anvil` (the 4.5-semitone-lower strike): stays on hook-on-hook, fountain spark and shield block.

## What plays when (the whole Chonk table)

Keep = unchanged file and wiring. New = a new `chonk_*` file (Chonk's own; shared files like `slime1`, `thud2`,
`ratchet`, `chips1/2` stay in the repo for other games but Chonk stops playing them). Vol = today's or the
suggested `play` volume; the game-dev may move it ±3 dB at the owner's listen.

| Event (`e.k`) | When | Sound | File(s) | Vol |
|---|---|---|---|---|
| `throw` | a hook leaves | heavy chain | keep `chonk_throw` | 0.5 |
| **catch** (`chomp`, with the same frame's `hit`) | a hook catches an enemy: hook + chomp (+ bleed) land at once (step 12) | **one layered catch** (below) | new `chonk_catch1`, `chonk_catch2` (random) | 0.8 |
| `hit` alone | a hook hit with no catch (K1 hit on your dragger, second hook) | gore squelch | keep `chonk_hooked` | 0.7 |
| `kill` (`how` = `deny`) | Backhook deny of a teammate (step 13) | the catch, then the death 0.15 s later | `chonk_catch*` + keep `chonk_death` | 0.8 / 0.6 |
| `kill` (any other) | a chonk dies | deep monster breath | keep `chonk_death` | 0.6 |
| `headshot` | two hooks, instant kill | **one deep male voice saying exactly "HEADSHOT"** (announcer; nothing else, no gun, no radio filter, no other words) | new `chonk_headshot` (replaces `headshot`) | 0.8 |
| `boing` | hook bounces off a Wall, a rock or an edge | the kept wall clang | keep `chonk_bounce1-3` | 0.45 |
| `thunk` | hook hits a wall with no bounces left and comes home | the same wall clang, quieter (it is a wall hit too) | keep `chonk_bounce1-3` (drops `thud2`) | 0.3 |
| `spark` | hook bounces off the fountain | anvil | keep `anvil` | 0.55 |
| `clang` | hook meets an enemy hook | anvil | keep `anvil` | 0.7 |
| `block` | hook bounces off a spawn shield | anvil | keep `anvil` | 0.4 |
| `bite` | grapple bites the fountain rim | an iron grappling claw biting into stone: heavy scrape-thud, grit and a few stone chips falling, low | new `chonk_bite` (drops `thud2`) | 0.35 |
| `snag` | hook catches a snack or a mine | iron hook thudding into a heavy sack or wooden crate, a short chain jerk after | new `chonk_snag` (drops `ratchet`) | 0.45 |
| `snack` | a chonk grabs a power-up | a big creature eating: one heavy wet bite and crunch, a low swallow; no voice, no "mmm" | new `chonk_snack` (drops `chips2`) | 0.6 |
| `buy` (own) | you buy or upgrade at the stall | a heavy leather coin purse dropped on a wooden counter: a low thump with a short muffled coin shift, no bright clinks | new `chonk_buy` (drops `chips1/2`) | 0.5 |
| `save` | a teammate's hook or a Wall cut takes a caught chonk off the enemy's chain | a heavy chain going slack: links dropping onto wet ground, a dull iron thunk at the start | new `chonk_save` (fills the step-9 silence) | 0.55 |
| `spawn` | a chonk respawns | keep `chonk_revive` (owner's pick) | keep | 0.5 |

Stay silent in this step (new wishes go into a later brief, not this one): `arm`, `grapple` (Wall bite), `wall_down`,
`mine`, `totem_down`, `disarm`.

### The layered catch (`chonk_catch1`, `chonk_catch2`)

One file per variant, the four layers mixed into it, all starting on the same frame (no gap a player can hear between
them), so a catch is one big moment, not four sounds:
1. **Hook in**: a heavy iron hook biting into meat, the metal "clank-thud" at the front (not a bright ring).
2. **Squelch**: the `chonk_hooked` gore squelch (the owner's pick) under it, or the same Epidemic track's other take.
3. **Chomp**: a heavy jaw/bone crunch (big animal bite, bone snap), 50-120 ms in.
4. **Bleed tail**: a short wet spatter/drip onto the ground, the tail of the clip.
Then the chain rattle of the drag may start faintly at the end. The two variants differ in take, not in style. A
catch that also bleeds (Bloodletter) uses the same file: one file for every catch, the number on screen says the rest.

**Wiring (game-dev, same step):** `chomp` plays `CHONK_SFX.catch`; a `hit` event for the same victim in the same
event batch as a `chomp` is silent (no double squelch); `hit` alone keeps `chonk_hooked`. Deny: `kill` with
`how === "deny"` plays `catch` then `death` with `delay: 0.15`. `headshot` plays `CHONK_SFX.headshot`.

## Sources

- Epidemic Sound (owner's subscription) first: search terms like "meat hook flesh", "bone crunch", "monster bite",
  "chain drop ground", "heavy chain slack", "grappling hook stone", "sack impact heavy", "coin purse drop wood",
  "male voice deep headshot" / "announcer headshot". CC0 (BigSoundBank, Freesound CC0, OpenGameArt CC0) where it is
  better. No CC BY, no synthesis, no sound-design/"cartoon" entries, no gong, no gasp, no zap1.
- Allowed edits: trim, fade, filter, normalise, layer, and pitch/speed down for weight (README). Cut them with
  `arcade-frontend/tools/sfx/chonk_set.py` (extend its recipe list) so the set is reproducible.
- Epidemic files go in `private-sfx/arcade/` (never in git; `_staging/` while in progress), originals' track ids in
  CREDITS.txt, cut files also in `art-work/`.

## Acceptance checks (artist report gives one row per new file; the art-director re-measures)

1. **Format and size (CTO G10):** mono mp3, <= 128 kbps (the set today is 64), each <= 120 KB and <= 2.5 s (catch
   <= 1.6 s, headshot <= 1.2 s, the rest <= 1.2 s). All Chonk SFX together (kept + new) <= 1.5 MB.
2. **Loudness:** mastered like the owner's picks (chonk_set.py): -20 LUFS momentary max (400 ms window) ±1.5;
   sample peak <= -3 dBFS; **no clipping** (no run of 3+ samples at the same max, no flat tops).
3. **Edges:** fade in >= 6 ms (first sample 0, no click), last 10 ms <= -60 dBFS, trimmed silence (<= 30 ms of lead).
4. **Not thin (sounds-game-start.md bar, measured with its script):** body >= 0.25 s, centroid <= 1.0 kHz, energy
   above 3 kHz <= 10 %, below 250 Hz >= 20 %, no single tonal peak > 30 %. The headshot voice is the one exception:
   centroid <= 1.5 kHz, below 250 Hz >= 10 %, a deep male voice (fundamental under ~140 Hz), clear and dry, no radio.
   Each row is printed next to the turret's and flag's numbers.
5. **Credits:** a per-file line in `arcade-frontend/public/sfx/CREDITS.txt` (file, "Epidemic Sound (subscription)"
   or the CC0 URL + author, track title/id, edits); a `sounds.json` row per new file (`games: ["Chonk Sticks"]`,
   `usedFor`, `source`, hash, `review` notes in plain words); Chonk removed from the `usedFor` of `slime1`, `thud2`,
   `ratchet`, `chips1`, `chips2`; the old `arcade.headshot` row and file removed (Chonk-only).
6. **Code (with the step's tests):** every new file in `CHONK_SFX` and `FILES`; every Chonk event in the table maps
   to a `CHONK_SFX` key or the keep list (`anvil`); no Chonk `play(...)` of a literal outside them; banned guard
   (gong, gasp, zap1) passes; decoded once and cached; at most 8 Chonk voices (oldest dropped); size/length tests.

## Done means (the art-director checks these; the owner listens on /sounds)

1. A catch is one layered moment: iron hook in, squelch, bone chomp, wet tail; no double squelch from the `hit`.
2. The wall clang (`chonk_bounce`), the death breath, the throw chain, the respawn and the anvil are unchanged.
3. HEADSHOT is a deep male voice saying exactly "HEADSHOT", nothing else.
4. No Chonk event plays `slime1`, `thud2`, `ratchet`, `chips1/2`, `headshot` (old) or any gasp, boing, gong or zap1.
5. Every new file passes checks 1-5 above; the numbers sit next to the turret's and flag's in the report.
6. Save, snag, snack, buy and bite each have a heavy, low, real sound that matches its job (read from the file's
   source and measured numbers: chain, sack, bite, purse, stone; none thin or high).
7. Nothing in this step adds a message, banner or text over the play view (sounds only; the existing CLANG/BLOCKED
   floats are unchanged).

Review ends `RESULT: PASS (pending owner listen)` with this /sounds list for the owner: chonk_catch1, chonk_catch2,
chonk_headshot, chonk_save, chonk_snag, chonk_snack, chonk_buy, chonk_bite.
