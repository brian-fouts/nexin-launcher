# Sound inventory: every game sound, its use, source and fate (2026-12-19)

> Plan: [docs/matchmaker-spec.md](../matchmaker-spec.md) §16 step 1 (art-director). Rule: [README.md](README.md)
> "Sounds: real recordings only" (owner hard rule 2026-12-19). This list feeds step 3's
> `matchmaker-frontend/src/pages/sounds.json`; ids and paths are exact.

## How to read it

- **id** = `<host>.<file>` (`arcade`, `towerdefense`, `holdem`): unique, because several file names exist on more
  than one host (`boom1`, `chips1`, ...). `?sound=<id>` uses it as is.
- **host** = the prefix; the live URL is `https://<host>.loki-console.com/sfx/<file>.mp3`.
- **games** = every game whose code plays the file (checked in the code on origin/main c374d360). "-" = no game
  plays it (listed anyway: it ships and is loaded).
- **recorded?**: `recorded` = the source page names a microphone or real recording; `recorded (page names no mic)` =
  a real-world sound on a recording library page that lists no equipment; `unverified` = the pack page could not be
  read (OpenGameArt refused the fetch), the artist confirms before the next sound step; `synthesized` / `tonal
  (tuned-note set)` = breaks the rule.
- **keep / replace**: `keep`, or `To be replaced: <reason>` (the `replace` text for sounds.json; step 3 may shorten
  the reason, but keep its meaning).
- **Credit types** step 3's check accepts in CREDITS.txt: a CC0 source line or exactly
  `Epidemic Sound (subscription)` for Epidemic Sound files (owner 2026-12-19; none ship yet).
- Tower Defense files are judged by what the player hears after `src/audio/recipes.ts` (layers, rate, filters):
  no recipe tunes a clip to a note; the wave start is a recorded bass tom, slowed a little (the gong was banned by the owner 2026-12-19).

## Totals

143 files: arcade 68, Tower Defense 41, Hold'em 34, plus `matchmaker-frontend/public/sfx/harpy_shriek.mp3`, a
byte copy of `arcade.harpy_shriek` (no own entry; step 3's check asserts the bytes match).
**To be replaced: 40** = 18 `sk2_*` + 11 `ice_*` (tuned-note sets), `thud1`/`thud2` on arcade and Tower Defense
(owner's death sound), `beam` on arcade and Tower Defense (designed laser), `towerdefense.saucer` (synthesized),
`holdem.t_drumroll` (virtual instrument), `e_trombone` on arcade and Hold'em and `holdem.t_kazoo`
(CC BY 3.0: sounds may only be CC0 or Epidemic Sound).

> **Since this inventory (step 3, 2026-12-19):** Of Fire and Fang's own 30 `ff_*` files (arcade-frontend, credited per
> file in its CREDITS.txt, not played in game yet) are in `sounds.json` with a `review:` flag for the owner to hear on
> /sounds. Every sfx folder's CREDITS.txt now has a "Per-file credits" block, which closes finding 2.

## Findings

1. **More than the planned replace set.** Besides `sk2_*`, `ice_*`, `thud1`, `thud2`: `saucer` (BigSoundBank
   2121, "Conditions: Computer", "Realism: Sound design"), `beam` ("Laser Beam 4", a designed sci-fi laser) and
   `t_drumroll` (BigSoundBank 2401, made with HALion Sonic SE). Tower Defense's laser tower loop is built from
   `saucer` + `beam` only, so it needs a new recorded base (electric hum, arc, motor). Bounty Hunters' cloak plays
   `beam`.
2. **Files not named in CREDITS.txt** (all are CC0, so this is a credits gap, not a licence gap; step 3's check
   "each file named in its folder's CREDITS.txt" fails on them until fixed):
   - Tower Defense: all 41. CREDITS lists the three libraries only; the per-file source is in
     `tower-defense-frontend/tools/sfx/cut.py` `CLIPS` (copied into the table below).
   - Arcade: 34 of 68 (`whoosh1-3`, `thud1-2`, `groan1-2`, `splash1-2`, `anvil`, `bubbles`, `beam`, `boom1-3`,
     `lowboom1-2`, `wrench`, `roar`, `glass`, `ice1`, `slime1`, `ratchet`, `e_boing`, `e_cheer`,
     `e_gasp`, `e_moneyrain`, `e_kiss`, `turn`, `e_rimshot`) are covered only by "copied from the Tower
     Defense and Hold'em sound sets". Named: `chips1`, `chips2`, `e_trombone`, `headshot`, `harpy_shriek`, all
     `sk2_*`, all `ice_*`.
   - Hold'em and matchmaker: every file named.
   CC BY files (`e_trombone` x2, `t_kazoo`) are not an allowed sound licence and are in the replace set.
   Step 3 (game-dev) adds one line per file from the source columns below.
3. **Unverified sources (keep for now):** 13 Tower Defense files (and their arcade copies) cut from OpenGameArt packs ("150 Combat Sound Effects":
   `lowboom1-2`, `boom1-2`, `slime1-2`, `thud2`, `beam`; "Free Firearm Sound Library": `gun1-3`, `cannon1-2`, and
   `arcade.headshot` = `cannon1`): the pack pages refused the fetch, so recorded vs designed is not confirmed. The
   artist confirms before the sound overhaul; any designed/synth file joins the replace set.
4. **Played by no game:** arcade `roar`, `glass`, `ice1`, `e_kiss`, `e_rimshot` are in `FILES` (fetched and decoded
   at every arcade game start) but no event plays them; `towerdefense.thud1` is in clips.json, no recipe uses it;
   `holdem.deal1`/`deal2` are cut but no event plays them. Listed on the page as they are; dropping them is the
   game-dev's call in the overhaul.
5. **Game list for the page:** Polar Pickup and Shroom World (catalog slugs `polar-pickup`, `sugar-rush`) play the
   shared escape sounds and need their own groups; the §16 Done-means list omits them. Of Fire and Fang is **not**
   silent: `arcade.start_drum` plays at the start of every arcade game (main.ts), Fang included.
6. **Single recorded tonal notes kept:** `turn` (Hold'em your-turn, Polar/Shroom checkpoint) and `t_musicbox` are
   one recorded music-box note (BigSoundBank 1867); the `level` bell ring was replaced on 2026-12-19. Not sets, so they pass the rule; the
   owner hears them on /sounds and can mark them.

## Arcade (`arcade-frontend/public/sfx`, played via `FILES` in `src/audio.ts`)

| id | file | games | used for | source, licence | recorded? | keep / replace |
|---|---|---|---|---|---|---|
| `arcade.anvil` | `arcade-frontend/public/sfx/anvil.mp3` | Chonk Sticks, Capture the Flag | hook spark, clang, blocked by a shield (Chonk); block, blocked shot (CtF) | "Anvil - Lokomo 125 kg - Hammer on 6mm steel 1 time" by ldezem (Freesound), CC0, 4.5 semitones lower (ring 1.68 kHz, was 2.0) | recorded | keep (2026-12-19 deeper replacement, awaiting owner OK on /sounds) |
| `arcade.beam` | `arcade-frontend/public/sfx/beam.mp3` | Bounty Hunters | cloak | OpenGameArt "150 Combat Sound Effects" `02_combat_ranged/Laser Beam 4`, CC0 (copy of the TD file) | synthesized (designed laser) | To be replaced: a designed sci-fi laser, not a recording of a real thing |
| `arcade.boom1` | `arcade-frontend/public/sfx/boom1.mp3` | Castle Squabble, Capture the Flag, Polar Pickup, Shroom World | Rescue Strike (Castle); explosion (CtF); boom (Polar, Shroom) | OpenGameArt "150 Combat Sound Effects" `explosion_crunch_002`, CC0 (copy of the TD file) | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `arcade.boom2` | `arcade-frontend/public/sfx/boom2.mp3` | Castle Squabble, Capture the Flag, Polar Pickup, Shroom World | Rescue Strike (Castle); musket (CtF); boom (Polar, Shroom) | OpenGameArt "150 Combat Sound Effects" `explosion_crunch_000`, CC0 (copy of the TD file) | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `arcade.boom3` | `arcade-frontend/public/sfx/boom3.mp3` | Bling My Grunt, Castle Squabble, Capture the Flag, Polar Pickup, Shroom World | Garage falls (Bling); rubble, castle falls (Castle); blunderbuss (CtF); boom (Polar, Shroom) | BigSoundBank #1023, CC0 (distant explosion) (copy of the TD file) | recorded | keep |
| `arcade.bubbles` | `arcade-frontend/public/sfx/bubbles.mp3` | Bounty Hunters | decoy, poof | BigSoundBank #1074, CC0 (bubbles, mouth) (copy of the TD file) | recorded | keep |
| `arcade.chips1` | `arcade-frontend/public/sfx/chips1.mp3` | Bling My Grunt, Castle Squabble, Bounty Hunters, Chonk Sticks, Capture the Flag, Shroom World | own buy/upgrade; coins (Castle); bounty claimed (Bounty); candy (Shroom) | Kenney "Casino Audio" `chips-stack-1`, CC0 (copy of the Hold'em file) | recorded (Kenney tags it foley) | keep |
| `arcade.chips2` | `arcade-frontend/public/sfx/chips2.mp3` | Bling My Grunt, Castle Squabble, Chonk Sticks, Capture the Flag | own buy/upgrade; coins (Castle); snack (Chonk) | Kenney "Casino Audio" `chips-stack-3`, CC0 (copy of the Hold'em file) | recorded (Kenney tags it foley) | keep |
| `arcade.e_boing` | `arcade-frontend/public/sfx/e_boing.mp3` | Chonk Sticks, Polar Pickup, Shroom World | hook hits a wall (Chonk); revive, eat (Polar, Shroom) | BigSoundBank #2277, CC0 (harp cartoon boing) (copy of the Hold'em file) | recorded | keep |
| `arcade.e_cheer` | `arcade-frontend/public/sfx/e_cheer.mp3` | Chonk Sticks, Capture the Flag, Polar Pickup, Shroom World | bullseye (Chonk); flag captured (CtF); finish, level clear (Polar, Shroom) | BigSoundBank #0020, CC0 (applause, 300 people) (copy of the Hold'em file) | recorded (page names no mic) | keep |
| `arcade.e_gasp` | `arcade-frontend/public/sfx/e_gasp.mp3` | Castle Squabble, Chonk Sticks, Polar Pickup, Shroom World | Rescue Strike called (Castle); save (Chonk); team out, eliminated, continue used (Polar, Shroom) | BigSoundBank #3534, CC0 (surprise exclamation) (copy of the Hold'em file) | recorded | keep |
| `arcade.e_kiss` | `arcade-frontend/public/sfx/e_kiss.mp3` | - | not played (in FILES, loaded at start, no event uses it) | BigSoundBank #2196, CC0 (kiss) (copy of the Hold'em file) | recorded | keep |
| `arcade.e_moneyrain` | `arcade-frontend/public/sfx/e_moneyrain.mp3` | Shroom World | golden shroom found | BigSoundBank #0193, CC0 (coins falling) (copy of the Hold'em file) | recorded | keep |
| `arcade.e_rimshot` | `arcade-frontend/public/sfx/e_rimshot.mp3` | - | not played (in FILES, loaded at start, no event uses it) | BigSoundBank #0433, CC0 (drum fill for a joke) (copy of the Hold'em file) | recorded (page names no mic) | keep (artist confirms a recorded kit: same author as the virtual drum roll) |
| `arcade.e_trombone` | `arcade-frontend/public/sfx/e_trombone.mp3` | Polar Pickup, Shroom World | game over | "Sad Trombone" by Joe Lamb, Wikimedia Commons, CC BY 3.0 (copy of the Hold'em file) | recorded (Commons file) | To be replaced: CC BY 3.0, not an allowed sound licence (only CC0 or Epidemic Sound) |
| `arcade.glass` | `arcade-frontend/public/sfx/glass.mp3` | - | not played (in FILES, loaded at start, no event uses it) | BigSoundBank #0148, CC0 (glass burst) (copy of the TD file) | recorded (page names no mic) | keep |
| `arcade.start_drum` | `arcade-frontend/public/sfx/start_drum.mp3` | every arcade game (incl. Of Fire and Fang) | game starts (main.ts) | "DavulCinematicFX8" by Panotsi (Freesound) + VCSL Bass Drum 1, CC0 (war drum hit) | recorded | new 2026-12-19 (pass A, docs/art/sounds-game-start.md), replaces the clapper |
| `arcade.powder_flare` | `arcade-frontend/public/sfx/powder_flare.mp3` | Capture the Flag | power-up | BigSoundBank #1340, CC0 (gasoline fire catching; a copy of TD whoomp) | recorded | new 2026-12-19 (pass A, docs/art/sounds-game-start.md), replaces the cork |
| `arcade.flag` | `arcade-frontend/public/sfx/flag.mp3` | Capture the Flag | flag taken | BigSoundBank #1789, CC0 (shaken nylon flag) | recorded | new 2026-12-19, replaces the banned gong |
| `arcade.groan1` | `arcade-frontend/public/sfx/groan1.mp3` | Bling My Grunt, Castle Squabble, Chonk Sticks, Bounty Hunters, Capture the Flag | a unit or player dies | BigSoundBank #2111, CC0 (zombie growl) (copy of the TD file) | recorded | keep |
| `arcade.groan2` | `arcade-frontend/public/sfx/groan2.mp3` | Bling My Grunt, Castle Squabble, Chonk Sticks, Bounty Hunters, Capture the Flag | as groan1 | BigSoundBank #2112, CC0 (zombie growl) (copy of the TD file) | recorded | keep |
| `arcade.harpy_shriek` | `arcade-frontend/public/sfx/harpy_shriek.mp3` | Castle Squabble, Menagerie | Harpy shriek (Castle); Harpy page (Menagerie) | Freesound 397690 "Owl Screeches" by Yacob_l, CC0 (barn owl, cut, pitched down) | recorded | keep |
| `arcade.headshot` | `arcade-frontend/public/sfx/headshot.mp3` | Chonk Sticks | HEADSHOT (instant kill) | "The Free Firearm Sound Library" (OpenGameArt) `CD/H_21P`, CC0 (copy of TD `cannon1`) | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `arcade.ice1` | `arcade-frontend/public/sfx/ice1.mp3` | - | not played (in FILES, loaded at start, no event uses it) | BigSoundBank #2206, CC0 (cracking ice) (copy of the TD file) | recorded | keep |
| `arcade.ice_boost` | `arcade-frontend/public/sfx/ice_boost.mp3` | Ice Shenanigans | boost | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_checkpoint` | `arcade-frontend/public/sfx/ice_checkpoint.mp3` | Ice Shenanigans | checkpoint | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_die` | `arcade-frontend/public/sfx/ice_die.mp3` | Ice Shenanigans | touching a snow bank | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_finish` | `arcade-frontend/public/sfx/ice_finish.mp3` | Ice Shenanigans | finish | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_gameover` | `arcade-frontend/public/sfx/ice_gameover.mp3` | Ice Shenanigans | game over | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_level` | `arcade-frontend/public/sfx/ice_level.mp3` | Ice Shenanigans | level clear | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_milestone` | `arcade-frontend/public/sfx/ice_milestone.mp3` | Ice Shenanigans | milestone | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_out` | `arcade-frontend/public/sfx/ice_out.mp3` | Ice Shenanigans | team out, eliminated, continue used | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_pickup` | `arcade-frontend/public/sfx/ice_pickup.mp3` | Ice Shenanigans | skates/boots pickup | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_revive` | `arcade-frontend/public/sfx/ice_revive.mp3` | Ice Shenanigans | revive | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.ice_teleport` | `arcade-frontend/public/sfx/ice_teleport.mp3` | Ice Shenanigans | teleport | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "too pure like a hearing test" (c36e6b25) |
| `arcade.flag_return` | `arcade-frontend/public/sfx/flag_return.mp3` | Capture the Flag | flag returned to its base | "big log on dirt throwing" by KrystianPawlowski + "13FMokroluskyT_plachta" by 13FPanska_Mokrolusky_Tomas (Freesound), CC0 (pole thud + sail flap) | recorded | new 2026-12-19 (pass A, docs/art/sounds-game-start.md), replaced the snare version |
| `arcade.heal` | `arcade-frontend/public/sfx/heal.mp3` | Bounty Hunters | health orb picked up | "Swallow Gulp Sound" by haus.the.child (Freesound), CC0 (the gulp only, pop cut) | recorded | new 2026-12-19 (pass A, docs/art/sounds-game-start.md) |
| `arcade.lowboom1` | `arcade-frontend/public/sfx/lowboom1.mp3` | Castle Squabble, Capture the Flag | castle hit (Castle); mortar (CtF) | OpenGameArt "150 Combat Sound Effects" `low_frequency_explosion_001`, CC0 (copy of the TD file) | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `arcade.lowboom2` | `arcade-frontend/public/sfx/lowboom2.mp3` | Castle Squabble, Capture the Flag | castle hit (Castle); explosion (CtF) | OpenGameArt "150 Combat Sound Effects" `low_frequency_explosion_000`, CC0 (copy of the TD file) | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `arcade.ratchet` | `arcade-frontend/public/sfx/ratchet.mp3` | Bling My Grunt, Castle Squabble, Chonk Sticks, Capture the Flag | melee swing (Bling, Castle); snag (Chonk); weapon swap (CtF) | BigSoundBank #0795, CC0 (large ratchet) (copy of the TD file) | recorded (page names no mic) | keep |
| `arcade.roar` | `arcade-frontend/public/sfx/roar.mp3` | - | not played (in FILES, loaded at start, no event uses it) | BigSoundBank #0930, CC0 (blowtorch, loop) (copy of the TD file) | recorded | keep |
| `arcade.sk2_belt` | `arcade-frontend/public/sfx/sk2_belt.mp3` | Skimmer Skirmish | own ship onto a conveyor | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.sk2_burst` | `private-sfx/arcade (Epidemic, never in git)/sk2_burst.mp3` | Skimmer Skirmish | grenade burst | Epidemic Sound (subscription): "Explosions, Designed, Rocket Launcher, Blast, Big, Heavy" | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md) |
| `arcade.sk2_capture` | `private-sfx/arcade (Epidemic, never in git)/sk2_capture.mp3` | Skimmer Skirmish | flag captured | Epidemic Sound (subscription): "Magic, Shimmer, Spell, Cast, Debuff, Power Down, Twinkle, Glimmer, Negative 03" | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md) |
| `arcade.sk2_hit` | `private-sfx/arcade (Epidemic, never in git)/sk2_hit.mp3` | Skimmer Skirmish | laser hits a ship | Epidemic Sound (subscription): "Magic, Spell, Attack Miss" | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md), replaces sk2_hit1/2 |
| `arcade.sk2_kill` | `arcade-frontend/public/sfx/sk2_kill.mp3` | Skimmer Skirmish | ship destroyed | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.sk2_laser1` | `arcade-frontend/public/sfx/sk2_laser1.mp3` | Skimmer Skirmish | laser shot | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.sk2_laser2` | `arcade-frontend/public/sfx/sk2_laser2.mp3` | Skimmer Skirmish | laser shot | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.sk2_laser3` | `arcade-frontend/public/sfx/sk2_laser3.mp3` | Skimmer Skirmish | laser shot | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.sk2_obelisk` | `arcade-frontend/public/sfx/sk2_obelisk.mp3` | Skimmer Skirmish | obelisk | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.sk2_pen` | `private-sfx/arcade (Epidemic, never in git)/sk2_pen.mp3` | Skimmer Skirmish | own respawn (pen release) | Epidemic Sound (subscription): "Magic, Spell, Cast, Lingering Spell Appear, Eerie" | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md) |
| `arcade.sk2_portal` | `arcade-frontend/public/sfx/sk2_portal.mp3` | Skimmer Skirmish | portal | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.sk2_return` | `arcade-frontend/public/sfx/sk2_return.mp3` | Skimmer Skirmish | flag returned | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.sk2_ric1` | `private-sfx/arcade (Epidemic, never in git)/sk2_ric1.mp3` | Skimmer Skirmish | ricochet fire (one of 2) | Epidemic Sound (subscription): "Lasers, Gun, Laser Gun", shot 1 | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md) |
| `arcade.sk2_ric2` | `private-sfx/arcade (Epidemic, never in git)/sk2_ric2.mp3` | Skimmer Skirmish | ricochet fire (one of 2) | Epidemic Sound (subscription): "Lasers, Gun, Laser Gun", shot 2 | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md) |
| `arcade.sk2_seeker` | `private-sfx/arcade (Epidemic, never in git)/sk2_seeker.mp3` | Skimmer Skirmish | missile fire | Epidemic Sound (subscription): "Cartoon, Swish, Missile Launch" | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md) |
| `arcade.sk2_seeker_hit` | `private-sfx/arcade (Epidemic, never in git)/sk2_seeker_hit.mp3` | Skimmer Skirmish | missile impact | Epidemic Sound (subscription): "Explosions, Real, Small, Short 02" | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md) |
| `arcade.sk2_taken` | `arcade-frontend/public/sfx/sk2_taken.mp3` | Skimmer Skirmish | flag taken | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.sk2_toss` | `arcade-frontend/public/sfx/sk2_toss.mp3` | Skimmer Skirmish | grenade lob | VCSL (Versilian Studios) instrument notes, CC0; cut and tuned by tools/sfx/soft_set.py | tonal (tuned-note set) | To be replaced: instrument notes tuned to a pentatonic scale; owner: "like someone has run my doorbell" (339dd736) |
| `arcade.slime1` | `arcade-frontend/public/sfx/slime1.mp3` | Chonk Sticks, Capture the Flag | chomp (Chonk); tar pot (CtF) | OpenGameArt "150 Combat Sound Effects" `slime_000`, CC0 (copy of the TD file) | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `arcade.splash1` | `arcade-frontend/public/sfx/splash1.mp3` | Shroom World | player down | BigSoundBank #1529, CC0 (stone into pond) (copy of the TD file) | recorded | keep |
| `arcade.splash2` | `arcade-frontend/public/sfx/splash2.mp3` | Shroom World | player down | BigSoundBank #1531, CC0 (stone into pond) (copy of the TD file) | recorded | keep |
| `arcade.thud1` | `arcade-frontend/public/sfx/thud1.mp3` | Bling My Grunt, Castle Squabble, Chonk Sticks, Bounty Hunters, Capture the Flag, Polar Pickup | rubble (Bling); boulder, castle-gun shell, siege shot (Castle); hook hit (Chonk); hit (Bounty); hit, fallback gun (CtF); player down (Polar) | BigSoundBank #2452, CC0 (body fall) (copy of the TD file) | recorded | To be replaced: the death sound the owner wants gone from every game (9826b80d) |
| `arcade.thud2` | `arcade-frontend/public/sfx/thud2.mp3` | Bling My Grunt, Castle Squabble, Chonk Sticks, Bounty Hunters, Capture the Flag, Polar Pickup | as thud1, plus hook bites the fountain, thunk (Chonk); volley gun, landing (CtF) | OpenGameArt "150 Combat Sound Effects" `impact_punch_heavy_000`, CC0 (copy of the TD file) | unverified (pack page not readable) | To be replaced: the death sound the owner wants gone from every game (9826b80d) |
| `arcade.turn` | `arcade-frontend/public/sfx/turn.mp3` | Polar Pickup, Shroom World | checkpoint, milestone | BigSoundBank #1867, CC0 (one music-box note, C) (copy of the Hold'em file) | recorded, one tonal note | keep (one recorded music-box note, not a set; owner hears it on /sounds) |
| `arcade.whoosh1` | `arcade-frontend/public/sfx/whoosh1.mp3` | Castle Squabble, Chonk Sticks, Bounty Hunters, Capture the Flag, Polar Pickup, Shroom World | dragon breath (Castle); hook throw (Chonk); stab (Bounty); jump (CtF); boost (Polar, Shroom) | BigSoundBank #1796, CC0 (rope whoosh) (copy of the TD file) | recorded | keep |
| `arcade.whoosh2` | `arcade-frontend/public/sfx/whoosh2.mp3` | Castle Squabble, Chonk Sticks, Bounty Hunters, Capture the Flag, Polar Pickup, Shroom World | as whoosh1 | BigSoundBank #1801, CC0 (metal tube whoosh) (copy of the TD file) | recorded | keep |
| `arcade.whoosh3` | `arcade-frontend/public/sfx/whoosh3.mp3` | Castle Squabble, Bounty Hunters, Polar Pickup, Shroom World | dragon breath (Castle); stab, dash (Bounty); boost (Polar, Shroom) | BigSoundBank #0573, CC0 (sword/arrow whoosh) (copy of the TD file) | recorded | keep |
| `arcade.wrench` | `arcade-frontend/public/sfx/wrench.mp3` | Bling My Grunt, Castle Squabble, Capture the Flag, Polar Pickup | build, upgrade (Bling, Castle); splinter (CtF); skates/boots pickup (Polar) | BigSoundBank #0964, CC0 (impact wrench) (copy of the TD file) | recorded | keep |
| `arcade.magic` | `arcade-frontend/public/sfx/magic.mp3` | Castle Squabble | magic shot | "S31-09 Flare whoosh" by craigsmith (Freesound), CC0 (low fire whoosh) | recorded | new 2026-12-19 (pass A, docs/art/sounds-game-start.md), replaces the chimes |
| `arcade.teleport` | `private-sfx/arcade (Epidemic, never in git)/teleport.mp3` | Polar Pickup, Shroom World | teleport | Epidemic Sound (subscription): "Magic, Shimmer, Spell, Cast, Debuff, Power Down, Negative 10" | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md) |
| `arcade.turret` | `arcade-frontend/public/sfx/turret.mp3` | Bling My Grunt | tower shot | BigSoundBank #2853, CC0 (shotgun shot outdoors, echo trimmed) | recorded | new 2026-12-19, replaces the banned zap1 |

## Tower Defense (`tower-defense-frontend/public/sfx`, sounds = `src/audio/recipes.ts`)

| id | file | games | used for | source, licence | recorded? | keep / replace |
|---|---|---|---|---|---|---|
| `towerdefense.anvil` | `tower-defense-frontend/public/sfx/anvil.mp3` | Tower Defense | `build` layer (rate 0.7-0.8, heard ring ~1.18-1.35 kHz) | "Anvil - Lokomo 125 kg - Hammer on 6mm steel 1 time" by ldezem (Freesound), CC0, 4.5 semitones lower (ring 1.68 kHz, was 2.0) | recorded | keep (2026-12-19 deeper replacement, awaiting owner OK on /sounds) |
| `towerdefense.beam` | `tower-defense-frontend/public/sfx/beam.mp3` | Tower Defense | laser loop, top layer (rate 1.25, high-passed 2.5 kHz) | OpenGameArt "150 Combat Sound Effects" `02_combat_ranged/Laser Beam 4`, CC0 | synthesized (designed laser) | To be replaced: a designed sci-fi laser, not a recording of a real thing |
| `towerdefense.boom1` | `tower-defense-frontend/public/sfx/boom1.mp3` | Tower Defense | `boom` (shell explodes) | OpenGameArt "150 Combat Sound Effects" `explosion_crunch_002`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.boom2` | `tower-defense-frontend/public/sfx/boom2.mp3` | Tower Defense | `boom` | OpenGameArt "150 Combat Sound Effects" `explosion_crunch_000`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.boom3` | `tower-defense-frontend/public/sfx/boom3.mp3` | Tower Defense | `boom` | BigSoundBank #1023, CC0 (distant explosion) | recorded | keep |
| `towerdefense.bubbles` | `tower-defense-frontend/public/sfx/bubbles.mp3` | Tower Defense | `plague` launch (rate 0.7-0.9) | BigSoundBank #1074, CC0 (bubbles, mouth) | recorded | keep |
| `towerdefense.cannon1` | `tower-defense-frontend/public/sfx/cannon1.mp3` | Tower Defense | `cannon` launch (rate 0.55-0.65, low-passed 2.6 kHz, over lowboom1) | "The Free Firearm Sound Library" (OpenGameArt) `CD/H_21P`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.cannon2` | `tower-defense-frontend/public/sfx/cannon2.mp3` | Tower Defense | `cannon` launch (as cannon1) | "The Free Firearm Sound Library" (OpenGameArt) `CD/H_21P`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.fire` | `tower-defense-frontend/public/sfx/fire.mp3` | Tower Defense | flame loop | BigSoundBank #1340, CC0 (gasoline fire, loop) | recorded | keep |
| `towerdefense.glass` | `tower-defense-frontend/public/sfx/glass.mp3` | Tower Defense | `shatter` (frozen enemy breaks) | BigSoundBank #0148, CC0 (glass burst) | recorded (page names no mic) | keep |
| `towerdefense.wardrum` | `tower-defense-frontend/public/sfx/wardrum.mp3` | Tower Defense | `trumpet` (wave starts): one hit at rate 0.8 | BigSoundBank #2338, CC0 (bass tom) | recorded | new 2026-12-19, replaces the banned gong |
| `towerdefense.groan1` | `tower-defense-frontend/public/sfx/groan1.mp3` | Tower Defense | `die` (enemy killed) | BigSoundBank #2111, CC0 (zombie growl) | recorded | keep |
| `towerdefense.groan2` | `tower-defense-frontend/public/sfx/groan2.mp3` | Tower Defense | `die` | BigSoundBank #2112, CC0 (zombie growl) | recorded | keep |
| `towerdefense.gun1` | `tower-defense-frontend/public/sfx/gun1.mp3` | Tower Defense | `gun` (gun tower shot) | "The Free Firearm Sound Library" (OpenGameArt) `AK-47/C_28P`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.gun2` | `tower-defense-frontend/public/sfx/gun2.mp3` | Tower Defense | `gun` | "The Free Firearm Sound Library" (OpenGameArt) `AK-47/C_28P`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.gun3` | `tower-defense-frontend/public/sfx/gun3.mp3` | Tower Defense | `gun` | "The Free Firearm Sound Library" (OpenGameArt) `AK-47/C_28P`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.ice1` | `tower-defense-frontend/public/sfx/ice1.mp3` | Tower Defense | `frost` (enemy slowed) | BigSoundBank #2206, CC0 (cracking ice) | recorded | keep |
| `towerdefense.ice2` | `tower-defense-frontend/public/sfx/ice2.mp3` | Tower Defense | `frost`; `shatter` layer | BigSoundBank #2205, CC0 (cracking ice) | recorded | keep |
| `towerdefense.lowboom1` | `tower-defense-frontend/public/sfx/lowboom1.mp3` | Tower Defense | `cannon` launch layer; `shatter` layer | OpenGameArt "150 Combat Sound Effects" `low_frequency_explosion_001`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.lowboom2` | `tower-defense-frontend/public/sfx/lowboom2.mp3` | Tower Defense | `boom` layer (shell explodes) | OpenGameArt "150 Combat Sound Effects" `low_frequency_explosion_000`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.ratchet` | `tower-defense-frontend/public/sfx/ratchet.mp3` | Tower Defense | `build` layer | BigSoundBank #0795, CC0 (large ratchet) | recorded (page names no mic) | keep |
| `towerdefense.roar` | `tower-defense-frontend/public/sfx/roar.mp3` | Tower Defense | flame loop (rate 0.8) | BigSoundBank #0930, CC0 (blowtorch, loop) | recorded | keep |
| `towerdefense.saucer` | `tower-defense-frontend/public/sfx/saucer.mp3` | Tower Defense | laser loop, main layer (the warble) | BigSoundBank #2121, CC0 (flying saucer) | synthesized | To be replaced: synthesized (source page: "Conditions: Computer", "Realism: Sound design"); the laser loop needs a recorded base (electric hum, arc, motor) |
| `towerdefense.scream` | `tower-defense-frontend/public/sfx/scream.mp3` | Tower Defense | `scream` (enemy leaks through) | BigSoundBank #0477, CC0 (Wilhelm scream) | recorded | keep |
| `towerdefense.sigh` | `tower-defense-frontend/public/sfx/sigh.mp3` | Tower Defense | `die` | BigSoundBank #1405, CC0 (sigh) | recorded | keep |
| `towerdefense.slime1` | `tower-defense-frontend/public/sfx/slime1.mp3` | Tower Defense | `slime` launch; `oil` layer (rate 0.5-0.6) | OpenGameArt "150 Combat Sound Effects" `slime_000`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.slime2` | `tower-defense-frontend/public/sfx/slime2.mp3` | Tower Defense | `slime` launch; `plague` layer | OpenGameArt "150 Combat Sound Effects" `slime_001`, CC0 | unverified (pack page not readable) | keep (artist confirms the pack file is a recording before the next sound step) |
| `towerdefense.splash1` | `tower-defense-frontend/public/sfx/splash1.mp3` | Tower Defense | `oil` lob (rate 0.55-0.7, low-passed 3 kHz) | BigSoundBank #1529, CC0 (stone into pond) | recorded | keep |
| `towerdefense.splash2` | `tower-defense-frontend/public/sfx/splash2.mp3` | Tower Defense | `oil` lob | BigSoundBank #1531, CC0 (stone into pond) | recorded | keep |
| `towerdefense.thud1` | `tower-defense-frontend/public/sfx/thud1.mp3` | Tower Defense | not played (in clips.json, no recipe uses it) | BigSoundBank #2452, CC0 (body fall) | recorded | To be replaced: the death sound the owner wants gone from every game (9826b80d) |
| `towerdefense.thud2` | `tower-defense-frontend/public/sfx/thud2.mp3` | Tower Defense | `die` layer (low-passed 1.5 kHz) | OpenGameArt "150 Combat Sound Effects" `impact_punch_heavy_000`, CC0 | unverified (pack page not readable) | To be replaced: the death sound the owner wants gone from every game (9826b80d) |
| `towerdefense.tick` | `tower-defense-frontend/public/sfx/tick.mp3` | Tower Defense | countdown tick (3, 2, 1) | BigSoundBank #0007, CC0 (clock tick) | recorded (page names no mic) | keep |
| `towerdefense.torch` | `tower-defense-frontend/public/sfx/torch.mp3` | Tower Defense | `rocket` launch layer (the motor, high-passed 300 Hz) | BigSoundBank #0930, CC0 (blowtorch) | recorded | keep |
| `towerdefense.whoomp` | `tower-defense-frontend/public/sfx/whoomp.mp3` | Tower Defense | `blaze` (oil puddle catches fire) | BigSoundBank #1340, CC0 (gasoline fire catching) | recorded | keep |
| `towerdefense.whoosh1` | `tower-defense-frontend/public/sfx/whoosh1.mp3` | Tower Defense | `ice` launch | BigSoundBank #1796, CC0 (rope whoosh) | recorded | keep |
| `towerdefense.whoosh2` | `tower-defense-frontend/public/sfx/whoosh2.mp3` | Tower Defense | `rocket` launch (rate 0.6-0.75) | BigSoundBank #1801, CC0 (metal tube whoosh) | recorded | keep |
| `towerdefense.whoosh3` | `tower-defense-frontend/public/sfx/whoosh3.mp3` | Tower Defense | `ice` launch | BigSoundBank #0573, CC0 (sword/arrow whoosh) | recorded | keep |
| `towerdefense.wrench` | `tower-defense-frontend/public/sfx/wrench.mp3` | Tower Defense | `build` | BigSoundBank #0964, CC0 (impact wrench) | recorded | keep |
| `towerdefense.arc1` | `private-sfx/towerdefense (Epidemic, never in git)/arc1.mp3` | Tower Defense | `zap` (tesla arc laser, one of 4 at random) | Epidemic Sound (subscription): "Lasers, Gun, Laser, Small", shot 1 of 4 | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md), replaces crackle1/2 + weld |
| `towerdefense.arc2` | `private-sfx/towerdefense (Epidemic, never in git)/arc2.mp3` | Tower Defense | `zap` (tesla arc laser, one of 4 at random) | Epidemic Sound (subscription): "Lasers, Gun, Laser, Small", shot 2 of 4 | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md), replaces crackle1/2 + weld |
| `towerdefense.arc3` | `private-sfx/towerdefense (Epidemic, never in git)/arc3.mp3` | Tower Defense | `zap` (tesla arc laser, one of 4 at random) | Epidemic Sound (subscription): "Lasers, Gun, Laser, Small", shot 3 of 4 | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md), replaces crackle1/2 + weld |
| `towerdefense.arc4` | `private-sfx/towerdefense (Epidemic, never in git)/arc4.mp3` | Tower Defense | `zap` (tesla arc laser, one of 4 at random) | Epidemic Sound (subscription): "Lasers, Gun, Laser, Small", shot 4 of 4 | recorded | owner's Epidemic pick 2026-12-19 (docs/art/sounds-game-start.md), replaces crackle1/2 + weld |

## Hold'em (`holdem-frontend/public/sfx`, `src/audio/sounds.ts`, emotes/teases by id)

| id | file | games | used for | source, licence | recorded? | keep / replace |
|---|---|---|---|---|---|---|
| `holdem.chat` | `holdem-frontend/public/sfx/chat.mp3` | Hold'em | a chat message arrives | Kenney "Casino Audio" `chip-lay-1`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.check` | `holdem-frontend/public/sfx/check.mp3` | Hold'em | a player checks | Kenney "Casino Audio" `card-place-3`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.chips1` | `holdem-frontend/public/sfx/chips1.mp3` | Hold'em | a player calls | Kenney "Casino Audio" `chips-stack-1`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.chips2` | `holdem-frontend/public/sfx/chips2.mp3` | Hold'em | a player bets or raises | Kenney "Casino Audio" `chips-stack-3`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.chipsbig` | `holdem-frontend/public/sfx/chipsbig.mp3` | Hold'em | all-in; a pot is won | Kenney "Casino Audio" `chips-handle-3`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.deal1` | `holdem-frontend/public/sfx/deal1.mp3` | Hold'em | not played (cut, no event uses it) | Kenney "Casino Audio" `card-slide-1`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.deal2` | `holdem-frontend/public/sfx/deal2.mp3` | Hold'em | not played (cut, no event uses it) | Kenney "Casino Audio" `card-slide-3`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.e_boing` | `holdem-frontend/public/sfx/e_boing.mp3` | Hold'em | emote "boing" | BigSoundBank #2277, CC0 (harp cartoon boing) | recorded | keep |
| `holdem.e_burp` | `holdem-frontend/public/sfx/e_burp.mp3` | Hold'em | emote "burp" | BigSoundBank #1707, CC0 (burp) | recorded | keep |
| `holdem.e_cheer` | `holdem-frontend/public/sfx/e_cheer.mp3` | Hold'em | emote "cheer" | BigSoundBank #0020, CC0 (applause, 300 people) | recorded (page names no mic) | keep |
| `holdem.e_clap` | `holdem-frontend/public/sfx/e_clap.mp3` | Hold'em | emote "clap" | BigSoundBank #0812, CC0 (applause, 25-50 people) | recorded | keep |
| `holdem.e_fart` | `holdem-frontend/public/sfx/e_fart.mp3` | Hold'em | emote "fart" | BigSoundBank #0111, CC0 (flatulence) | recorded (page names no mic) | keep |
| `holdem.e_gasp` | `holdem-frontend/public/sfx/e_gasp.mp3` | Hold'em | emote "gasp" | BigSoundBank #3534, CC0 (surprise exclamation) | recorded | keep |
| `holdem.e_gg` | `holdem-frontend/public/sfx/e_gg.mp3` | Hold'em | emote "gg" | BigSoundBank #1926, CC0 (boxing bell) | recorded | keep |
| `holdem.e_kiss` | `holdem-frontend/public/sfx/e_kiss.mp3` | Hold'em | emote "kiss" | BigSoundBank #2196, CC0 (kiss) | recorded | keep |
| `holdem.e_laugh` | `holdem-frontend/public/sfx/e_laugh.mp3` | Hold'em | emote "laugh" | BigSoundBank #2100, CC0 (delirious laughter) | recorded | keep |
| `holdem.e_moneyrain` | `holdem-frontend/public/sfx/e_moneyrain.mp3` | Hold'em | emote "moneyrain" | BigSoundBank #0193, CC0 (coins falling) | recorded | keep |
| `holdem.e_rimshot` | `holdem-frontend/public/sfx/e_rimshot.mp3` | Hold'em | emote "rimshot" | BigSoundBank #0433, CC0 (drum fill for a joke) | recorded (page names no mic) | keep (artist confirms a recorded kit: same author as the virtual drum roll) |
| `holdem.e_trombone` | `holdem-frontend/public/sfx/e_trombone.mp3` | Hold'em | emote "trombone" | "Sad Trombone" by Joe Lamb, Wikimedia Commons, CC BY 3.0 | recorded (Commons file) | To be replaced: CC BY 3.0, not an allowed sound licence (only CC0 or Epidemic Sound) |
| `holdem.flip` | `holdem-frontend/public/sfx/flip.mp3` | Hold'em | a street is dealt (flop/turn/river) | Kenney "Casino Audio" `card-place-1`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.fold` | `holdem-frontend/public/sfx/fold.mp3` | Hold'em | a player folds | Kenney "Casino Audio" `card-shove-2`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.blinds_up` | `holdem-frontend/public/sfx/blinds_up.mp3` | Hold'em | blinds level up | "hollow plastic box, dropped (2)" by Lemato + "clatter10" (clay chips) by SilverDubloons (Freesound), CC0 | recorded | keep (2026-12-19, replaced the bell; awaiting owner OK) |
| `holdem.shuffle` | `holdem-frontend/public/sfx/shuffle.mp3` | Hold'em | a hand starts | Kenney "Casino Audio" `card-shuffle`, CC0 | recorded (Kenney tags it foley) | keep |
| `holdem.t_clock` | `holdem-frontend/public/sfx/t_clock.mp3` | Hold'em | tease "clock" (hurry-up sound a player sends) | BigSoundBank #1567, CC0 (grandfather clock) | recorded | keep |
| `holdem.t_crickets` | `holdem-frontend/public/sfx/t_crickets.mp3` | Hold'em | tease "crickets" (hurry-up sound a player sends) | BigSoundBank #1020, CC0 (field cricket) | recorded | keep |
| `holdem.t_drumroll` | `holdem-frontend/public/sfx/t_drumroll.mp3` | Hold'em | tease "drumroll" (hurry-up sound a player sends) | BigSoundBank #2401, CC0 (snare drum roll) | synthesized (virtual instrument) | To be replaced: a virtual instrument (source page: made with HALion Sonic SE in Cubase) |
| `holdem.t_foghorn` | `holdem-frontend/public/sfx/t_foghorn.mp3` | Hold'em | tease "foghorn" (hurry-up sound a player sends) | BigSoundBank #1048, CC0 (gas fog horn) | recorded | keep |
| `holdem.t_kazoo` | `holdem-frontend/public/sfx/t_kazoo.mp3` | Hold'em | tease "kazoo" (hurry-up sound a player sends) | "KazooA" by NoiseCollector, Wikimedia Commons, CC BY 3.0 | recorded (Commons file) | To be replaced: CC BY 3.0, not an allowed sound licence (only CC0 or Epidemic Sound) |
| `holdem.t_musicbox` | `holdem-frontend/public/sfx/t_musicbox.mp3` | Hold'em | tease "musicbox" (hurry-up sound a player sends) | BigSoundBank #1867, CC0 (music box) | recorded, one tonal note | keep |
| `holdem.t_oogah` | `holdem-frontend/public/sfx/t_oogah.mp3` | Hold'em | tease "oogah" (hurry-up sound a player sends) | BigSoundBank #2541, CC0 (oogah horn) | recorded | keep |
| `holdem.t_rooster` | `holdem-frontend/public/sfx/t_rooster.mp3` | Hold'em | tease "rooster" (hurry-up sound a player sends) | BigSoundBank #0104, CC0 (rooster) | recorded (page names no mic) | keep |
| `holdem.t_snore` | `holdem-frontend/public/sfx/t_snore.mp3` | Hold'em | tease "snore" (hurry-up sound a player sends) | BigSoundBank #0170, CC0 (snoring) | recorded (page names no mic) | keep |
| `holdem.t_yawn` | `holdem-frontend/public/sfx/t_yawn.mp3` | Hold'em | tease "yawn" (hurry-up sound a player sends) | BigSoundBank #1406, CC0 (yawn) | recorded | keep |
| `holdem.turn` | `holdem-frontend/public/sfx/turn.mp3` | Hold'em | it is your turn | BigSoundBank #1867, CC0 (one music-box note, C) | recorded, one tonal note | keep (one recorded music-box note, not a set; owner hears it on /sounds) |

## Launcher (`matchmaker-frontend/public/sfx`)

| file | used for | source, licence | recorded? | keep / replace |
|---|---|---|---|---|
| `matchmaker-frontend/public/sfx/harpy_shriek.mp3` | Menagerie Harpy page | byte copy of `arcade.harpy_shriek` (Freesound 397690, CC0) | recorded | keep (listed once, as `arcade.harpy_shriek`) |

## Checkers, Of Fire and Fang

Checkers: no sounds. Of Fire and Fang: none of its own yet (only the shared start `arcade.start_drum`); its `ff_*` set is
planned in [of-fire-and-fang.md](of-fire-and-fang.md) and follows "Sounds: real recordings only".


Banned for good (owner 2026-12-19): the gong (BigSoundBank #1482) and zap1 (BigSoundBank #0134, with its twin zap2,
which was not a zap). Tests in both frontends (`bannedSounds.test.ts`) fail if a file or clip id by those names returns.
