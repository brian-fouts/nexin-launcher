# Sound swap: the bell ("level") and a deeper anvil (art-director brief, 2026-12-19)

Owner 2026-12-19: "the level sound effect is awful. it doesn't fit the style of anything. replace it" and "the anvil
sound effect is too high pitched". Rules: [README.md](README.md) "Sounds: real recordings only". Inventory:
[sounds.md](sounds.md). What's next bullets are already pushed (Bounty "New heal sound", CtF "New flag-returned
sound" + "Deeper block clang", Hold'em "New blinds level-up sound", Chonk "Deeper anvil clang", TD "Deeper build
clang").

## Direction (new, also in README.md)

An event sound comes from the game's own world: the thing the player sees or would hear at that table or in that
arena (a potion, a flag, a rack of chips). No generic "you did it" cues: no bells, chimes, dings, gongs or musical
stings for game events. The one bell ring (BigSoundBank #2115) failed because it belongs to no game.

## (a) Replace `level` with three sounds, one per use

`level.mp3` is deleted from both hosts once nothing plays it (arcade `FILES`, holdem clip list and its
`logic.test.ts` list, sounds.json rows `arcade.level` and `holdem.level`, CREDITS lines).

| New id | File | Game, event | What it is | Length |
|---|---|---|---|---|
| `arcade.heal` | `arcade-frontend/public/sfx/heal.mp3` | Bounty Hunters, health orb picked up (`bounty.ts` `heal`) | A small glass potion vial: cork pulled (soft pop) then one quick gulp/swallow, or a cork pop and a short liquid slosh in glass. Close-miked, dry, quiet room. The setting is a dark stealth arena of daggers and cloaks: no sparkle, no magic shimmer, no chime. | 0.4-0.8 s |
| `arcade.flag_return` | `arcade-frontend/public/sfx/flag_return.mp3` | Capture the Flag, flag returned to its base (`flintlock.ts` `returned`) | Black-powder era: a heavy canvas flag snapping taut in the wind (one or two cloth cracks), layered with one field/snare drum hit (a real drum, one strike or a two-stroke ruff). No bugle, no bell, no brass note. | 0.6-1.2 s |
| `holdem.blinds_up` | `holdem-frontend/public/sfx/blinds_up.mp3` | Hold'em, blinds go up (`sounds.ts` `level` event) | A casino chip rack/tray set down firmly on the felt with a short clatter of stacked chips, as a dealer brings up a fresh rack. Must be clearly a different sound from `chips1`, `chips2` and `chipsbig` (not another chip splash): weight of the rack, one knock, then a brief settle. If no good rack recording exists, second choice: a dealer squaring a deck with two firm taps on the felt (must not sound like `shuffle`, `check` or `deal1`). | 0.4-1.0 s |

Sources, in order: BigSoundBank / Freesound CC0 recordings, then Epidemic Sound (credited exactly
`Epidemic Sound (subscription)` with the track title/id and our edits). Allowed edits: trim, fade, filter, normalise,
layer (flag + drum). Loudness: the folder's mastering level; keep the in-code volumes (0.4) unless the new file
reads clearly too loud or too quiet next to the other sounds in that game.

## (b) Anvil: a deeper recording, not just a re-pitch

Pitching #3589 down far enough to sound deep (5+ semitones) slows and smears its attack, and an anvil's character is
that sharp hammer strike; it turns into a slow gong. So:

1. **First choice: a deeper real recording** of a heavy hammer on a large anvil or thick steel block (blacksmith
   forging, a sledge on a steel plate). Sharp strike, a lower, shorter ring, no long sing. Light pitching (up to
   about 3 semitones down) on top is fine.
2. **Fallback** only if nothing suitable is found: #3589 pitched down 4-5 semitones offline (speed, rate about
   0.75-0.8), with the ring tail shortened by a fade so it does not drone.
3. Keep the file name `anvil.mp3` on both hosts (one file, identical copies; code stays as is) and replace the
   sounds.json hashes and both CREDITS lines.
4. **Tower Defense:** `recipes.ts` `build` plays the clip at rate 0.7-0.8 today. Set that rate so the heard build
   clang is still deeper than today's (heard pitch at most what today's file gives at 0.7-0.8, about 2 semitones
   lower), without going muddy: start around 0.85-0.95 on a file that is already deeper and judge by ear. Update the
   recipe test if it pins the rate.
5. The artist measures the main ring frequency of today's file and the new one (as heard: arcade at rate 1, TD at
   its recipe rate) and puts both numbers in the report.

## Sounds page and credits

Every new or changed file in the same commit as its sounds.json row (new hash) and CREDITS.txt line; the catalogue
check `scripts/tests/test_sounds_catalog.mjs` passes. `review:` bullets, plain words, for example:
- heal: "potion cork and a gulp", "real recording, CC0" (or "Epidemic Sound")
- flag_return: "flag snapping in the wind with a drum hit", "replaces the bell"
- blinds_up: "dealer sets down a rack of chips", "replaces the bell"
- anvil (both hosts): "deeper, heavier anvil", "owner said the old one was too high"

## Done means

1. No game plays `level.mp3`; the file, its CREDITS lines and its sounds.json rows are gone from both hosts.
2. Bounty Hunters heal is a potion sound (cork and/or gulp in glass), under 0.8 s, no chime, shimmer or bell.
3. Capture the Flag flag-returned is cloth flag snap plus one real drum hit, under 1.2 s, no bell, bugle or brass.
4. Hold'em blinds-up is a chip rack set down (or deck taps), and on the Sounds page it is clearly told apart from
   `chips1`, `chips2`, `chipsbig`, `shuffle` and `check`.
5. The anvil heard in Chonk Sticks and Capture the Flag is clearly deeper than today's (report gives old and new
   ring frequency, new at least 4 semitones lower) and still has a sharp strike at the start, not a soft gong swell.
6. The Tower Defense build clang is deeper than today's as heard in game, and not muddy (strike still audible).
7. Every new file: real recording (source page read), soft start with no click, clean end, the folder's mastering
   level; no synthesized, sound-design or tuned-note source.
8. sounds.json rows with new hashes and plain `review:` bullets, CREDITS.txt lines (CC0 source URL + author, or
   exactly `Epidemic Sound (subscription)` + title/id + edits); catalogue check and the game test suites pass.
9. The owner listens on the live `/sounds` page and OKs; the review flags come off on the OK.
