# Art direction and backlog

> Owner, 2026-12-06/07. One graphical style for every Nexin game: **realistic rendering of a fantasy universe**:
> not cartoony, and not a replica of real life. Orcs, fairies, necromancers, vampires, werewolves, ents, wizards.
> Real beasts are welcome only where they fit and have real attack animations: rats, spiders, wolves, bears, snakes.
> Ice games must look like cold weather.

## Showcase pages on the matchmaker (matchmaker.loki-console.com)

| Page | Shows | Status |
|---|---|---|
| **Menagerie** `/menagerie` | creatures and characters, a button per animation (walk by default, die, attack...) | live: procedural beasts; Mixamo characters in progress |
| **Stronghold** `/stronghold` | towers and buildings, one at a time (Tower Defense models, copied under matchmaker-frontend/src/stronghold/td) | live: castle (damage stages, burning), 13 towers at levels 1-10 (incl. the arrow tower: a ballista built in tower-defense-frontend models.ts + themes.ts, ready to drop into the game via game.json), "Firing" shoots each tower's real attack at a practice dummy (strongholdFire.ts). The castle is also Castle Squabble's (owner) |
| **Terrain** `/terrain` | a catalogue of single pieces (owner: trees, rocks, ice, snow; not whole levels), each a small patch built by the level code (`terrainLogic.ts` PIECES) | live: snowy pine, fallen log, snow-capped boulder, rock shapes (round, slab, spire, split), snow drift, packed snow, snowman, lake/mirror/fast ice, frozen puddles, frozen waterfall, polar sea with floes, fog. Levels scatter the logs, rocks, snowmen and puddles deep in the drifts (propSpots) |
| **Effects** `/effects` | special effects, each looping on a stone court at dusk (`effectsLogic.ts`, `effectsScene.ts`) | live: arrows, fire, frost, water, oil, poison, plague, magic missile, laser, light beam, smoke, explosion, lightning |
| **Sounds** `/sounds` | every game sound, by game, with a play button, what it is used for, its source and licence (`matchmaker-frontend/src/pages/sounds.json`) | live: Review flag and "To be replaced" tag in the side list |
| **Credits** `/credits` | where every asset came from, with licenses (`matchmaker-frontend/src/pages/creditsData.ts`) | live |

## Game UI (HUD, shops, popovers)

All arcade UI is **dark weathered stone in a forged iron frame** (2026-12-09, brief: [arcade-hud.md](arcade-hud.md)):
Rock035 stone under a dark grade, bevelled iron trim with rivets, aged-brass accent for active/selected, gold for
coins and costs, bone-coloured text. No flat web UI: no navy app chrome, pills, gloss, glow or glass blur. No web
fonts until a source is approved here (system serif for titles/numbers). Emoji icons are temporary; item and tile
icons become baked renders of art-package models (plan 2026-12-08 step 2). Shop item sprites: one atlas per game,
`arcade-frontend/public/sprites/<game>/shop.json` + its image (frames keyed by item, <= 1024 x 1024); the shop
(shop.ts) uses it as soon as it is committed and complete, placeholders until then. Item keys per game: shopLogic.ts `SHOPS`.
**Shop icons are renders of what the item visibly adds in the game** (same light rig for the whole set, transparent,
no text, no emoji): brief [arcade-shop.md](arcade-shop.md).
**The play area stays clear (owner 2026-12-13, hard rule):** nothing is drawn over the play view (messages, toasts,
banners, tips, countdowns, results, notices, panels) while it fits in the HUD. Messages go in the HUD's own slots
(top bar, bottom panel status/info/hint lines), which are fixed size, so a message replaces or scrolls text inside
them, never grows them (owner 2026-12-11: HUD never resizes). Only something that truly cannot fit in the HUD may cover the play
view (e.g. the shop popover, a full end-of-match results screen), and then it is as small as it can be and placed
away from the action. In-world tells (names, damage numbers, hazard wind-ups) are part of the world, not messages.
An overlay message while the HUD has empty space is a FAIL in every review.
**Weapon and item pictures carry their name** (owner 2026-12-28: "weapon icons aren't intuitive. they should probably be
labeled better too"): told apart by outline alone at the size the bar draws them, with the name always visible (one line on a
tile) and the key beside it; a shop cell also says what the item is for, without hovering. Brief:
[flintlock-flags.md](flintlock-flags.md) "Weapon and gadget pictures".
**Melee reach mark** (owner 2026-12-28, asked for in Bounty Hunters only): a faint wedge on the ground, drawn for your own character
only. It is no licence for range rings or target circles anywhere else. Brief: [bounty-hunters.md](bounty-hunters.md).
**In-world "you can use this" tells** (shops, interactables) are lit lanterns, light pools or similar props, never a
pulsing UI glow or a flat ground circle (2026-12-09, [chonk-shop.md](chonk-shop.md)).
**Hazard tells and hit areas are in-world too** (owner 2026-12-08: a target circle "feels like a debug feature"):
the monster visibly aims/winds up, the ground reacts (falling shadow, heat glow, soft edge, no stroke), and the ground
keeps damage marks (stuck arrows, holes, craters, scorch) tinted to the game's palette, never gore. Brief:
[shroom-world.md](shroom-world.md).

**Lasting area effects** (2026-12-29, [skimmer-skirmish.md](skimmer-skirmish.md) "Power-ups"): the effect itself ends at the true radius from its first frame,
with a soft thicker lip and no stroked circle. What hurts you is thick with a lip, your own side's thin without one, so it reads without colour.
It is cut by walls only if its rule is. It lies under ships, flags and shots.
**Smoke that hurts and hides** (2027-01-02, [nexin-siege.md](nexin-siege.md) "Grenades, smoke and the pulse"): lumpy, boiling, dirty yellow-green grey with a thick lip; fog stays thin, pale and flat.
It covers what is in it, so the server must hide those people too, and a low graphics setting never thins it. Round your own character it is thin, never a veil over the screen.
**A shock of air** (the same brief): dust and bent ground racing out to the true reach and gone in a third of a second. No ring, dome or glow.

**Off-screen markers and camera buttons** (2026-12-13, [arcade-hud.md](arcade-hud.md) "Camera jump buttons"): pointers to off-screen things are forged iron plaques with a small enamel-muted emblem whose tint *and* shape carry the state (moss = good, brass = steady, rust = bad), never neon, never a team colour; only the castle alert keeps its red arrow. Camera buttons are icon-only iron switch plates on one recessed plate, fixed px size at every window size.

**Kill feeds** (2026-12-16, [skimmer-skirmish.md](skimmer-skirmish.md) "Bottom panel layout v3"): a fixed recessed box in
the bottom panel (never over the play view) with N fixed text rows, newest at the top. The row is `Killer → Victim
(cause)`, with the arrow as a text glyph and names ellipsized (the cause is never cut). Your kills are brass, your
deaths rust (`--hud-danger-text`), the rest bone. No icons, no fades. Personal vitals (hull/health, energy) and
ability tiles sit centred in the bottom panel when a game has them.

**Landmarks along long lanes** (2026-12-13, [castle-squabble.md](castle-squabble.md) "Step 6 brief"): on the grass beside the road, never on it; foreground (camera-near) side stays low so units are never hidden; tall things on the far side. Stone in the buildings' grey, CC0 Poly Haven/ambientCG baked to sprites with the buildings' rig. The middle of a two-sided map gets a neutral marker (bone linen, no team colour), mirror-identical from both ends; the two halves differ so a player knows which side they are on.

**Launcher game pictures** (owner 2026-12-13, brief [game-listing.md](game-listing.md)): one 256x256 picture per
game, the owner's noun exactly, realistic lit renders of the games' own models under one light rig (key upper-left,
cool rim, dark game-tinted backdrop or a vignetted scene). **Baked caption font: Cinzel** (SIL OFL 1.1,
github.com/NDISCOVER/Cinzel), approved for text baked into pictures only; still no web fonts.
**Playing cards (2026-12-19, Een, brief [een.md](een.md)):** Cinzel is also the font for every glyph baked into a
card atlas (numerals, +2, captions); dynamic text (names, counts) stays system serif. Card games use Nexin's own
gem colours (garnet, amber, jade, amethyst; each with its own emblem shape: flame, sun, oak leaf, crescent), never a
licensed game's look. The Nexin logo (`holdem-frontend/public/nexin-logo.png`) is set on card backs as an enamel inlay
in an aged-brass bezel: drawing and colours kept (it is the brand), at most 15% less saturation, never redrawn.

## Asset sources

- **procedural-animals** (MIT, Majid Manzarpour): beasts built in code, with fur. Animals only: rats, spiders,
  wolves, bears, snakes (+ eagles/crows as a base for flyers).
- **Mixamo** (Adobe; free for use in games; *no redistribution of the raw files*): humanoid characters and
  animations. The repository is public, so Mixamo files never go into git: they live in a private S3 bucket and
  are pulled in at build time.
- **Photo-scanned CC0 textures** (Poly Haven, ambientCG): ground, rock, bark.
- **Sounds (2026-12-14):** CC0 only: Freesound (filter "Creative Commons 0"), BigSoundBank, Kenney audio packs
  (Kenney is fine for UI/sci-fi sounds; creature voices must be real recordings, not cartoon). Creature voices sound
  like real animals pushed darker (a Harpy screeches like a raptor/owl, not a human or a cartoon); cut, mono,
  normalized, credited in that game's `public/sfx/CREDITS.txt` with author, URL and edits. Brief:
  [castle-squabble.md](castle-squabble.md#step-11-brief-2026-12-14-harpy-shriek-sound-game--menagerie-shriek-button).
- **Sounds:** real recordings only, low and full by default, see "Sounds: real recordings only" below (owner hard
  rules 2026-12-19).
- **Body fits its animation (2026-12-11, werewolf redo):** a creature's body must suit the clips that drive it:
  either its own authored clips on its own rig, or an upright human-proportioned body for Mixamo clips. Never
  straighten a crouched or quadruped sculpt onto Mixamo, never lift hips per frame to fix floor contact, and judge
  motion from frame strips, not stills. Brief: [menagerie.md](menagerie.md#werewolf-redo-2026-12-11).
- **Kenney** (CC0): cartoony, being replaced for creatures, props and Tower Defense towers. **Exception, buildings
  (owner 2026-12-08: "id rather you make stuff in the castle style than the fortress style"):** the **castle
  style** = Kenney Castle Kit shapes + stoneShader (matte grey stone, real rock grain), as on the main castle, is the
  style for every arcade building (Castle Squabble, Bling My Grunt, shop stalls). Sketchfab Fortress Kit / realistic
  building models are not used for them. Brief: [castle-buildings.md](castle-buildings.md).
  **Timber exception (2026-12-16):** games set in a timber village (Of Fire and Fang) build their wood-tier walls,
  gates, towers and houses from CC0 photo textures of logs, planks and thatch; their stone tier stays castle-style grey
  stone. See "Low-poly, timber and night (2026-12-16)".

## Sounds: real recordings only (owner hard rule 2026-12-19)

Supersedes "Sounds made for Nexin" (2026-12-17), which allowed sox, offline Web Audio and scripted synthesis.
Owner 2026-12-18: "too pure like a hearing test. dont use a midi. use open source sound effects" (c36e6b25);
Skimmer: "like someone has run my doorbell" (339dd736). Inventory and keep/replace list: [sounds.md](sounds.md).

- **Only real recorded sounds:** every game sound is a microphone recording of a real thing (foley, nature,
  voices, real instruments played as instruments), from a CC0 source (BigSoundBank, Freesound "Creative Commons 0",
  Kenney audio packs, OpenGameArt CC0) or Epidemic Sound (below). Nothing else: no CC BY or other licences for
  sounds (CC BY stays allowed for models only). Nothing whose licence page we have not read.
- **Epidemic files: private-sfx (owner 2026-12-19, "deploy them however you want"):** the repo is public, so an
  Epidemic file is never committed or pushed. It lives in the gitignored `private-sfx/<host>/<file>.mp3` at the root
  of the main checkout (host = `arcade`, `towerdefense` or `holdem`, as in sounds.json), with its sounds.json entry,
  hash and CREDITS.txt line committed as usual. `scripts/deploy.sh` copies `private-sfx/<host>/*.mp3` into the
  deploy tree's `<frontend>/public/sfx/` (arcade-frontend, tower-defense-frontend, holdem-frontend) before the
  catalogue check; `NEXIN_PRIVATE_SFX` overrides the folder. The check stops a deploy if a catalogued Epidemic file
  is missing there or its hash is stale, if git tracks an Epidemic file or anything under private-sfx/, or if
  private-sfx holds a non-Epidemic file (CC0 files stay committed in `public/sfx/`). Work in progress goes in
  `private-sfx/_staging/` (never copied or checked); a file moves to its host folder only once its sounds.json entry
  and CREDITS line are on origin/main, since any file in a host folder is checked by every frontend deploy. Never copy an Epidemic file
  into `public/sfx/` of a checkout (a `git add -A` would commit it). A sound later replaced by a committed CC0
  file of the same name (`een_call`, 2026-12-25) is skipped by `scripts/private-sfx.sh push`, so an old local copy never ships. The files are not backed up by git: keep the
  Epidemic originals in the owner's Epidemic account (track id in CREDITS.txt) and the cut files in `art-work/`.
- **Epidemic Sound (owner 2026-12-19):** sound effects from Epidemic Sound are allowed alongside CC0 (owner's
  Creator plan; non-monetized game use). Credit every Epidemic file in CREDITS.txt as exactly
  `Epidemic Sound (subscription)` (file name, then that text, then the Epidemic track title/id and our edits), so
  they can be found and swapped later. The same "real recordings only" bar applies: no synthesized or tonal
  Epidemic effects.
- **Never:** synthesized, oscillator or code-generated tones (no `createOscillator`, sox `synth`, offline Web Audio
  renders); sound-design or "Computer" entries in a library (BigSoundBank "Conditions: Computer" / "Realism: Sound
  design"); virtual instruments (HALion, General MIDI, any sampler played from notes); MIDI-like or tuned-note sets,
  including recorded instrument notes cut and pitched to a scale (the 2026-12-17 VCSL `sk2_*` / `ice_*` sets).
  A sci-fi sound (laser, beam, saucer) is built from recordings (electric arcs, welders, motors, air), not a synth.
- **One moment, one file (2026-12-20, Chonk catch):** when several things happen on the same frame (hook in, chomp,
  bleed), the artist mixes them into one layered clip and the code plays only that, never a stack of separate
  clips. Brief: [chonk-sounds.md](chonk-sounds.md).
- **Allowed editing:** trim, fade, filter, normalise, layer several recordings, and pitch or speed a recording to
  change its weight (a bass tom slowed for a war drum, a shotgun pitched down for a cannon). Never re-tune clips to a musical
  scale so a set plays as notes.
- **Credits:** every file has a line in its folder's `public/sfx/CREDITS.txt` naming the file, the source page URL,
  author and licence, and the edits. A file with no named line is a finding, even when its source is CC0.
- **Loudness and edges** (from arcade-sounds.md, still in force): soft starts (no click), clean ends, one mastering
  level per folder, loudness set per event in code. Its pentatonic, tonality and timbre rules are void.
- **Localized and on screen** (2026-12-19, Of Fire and Fang step 11): each game gets its own clip set; sounds play
  only for events on screen, attenuated by distance from the player's character. `thud1`/`thud2` (the death sound)
  is deleted and never used again (owner 9826b80d). Brief: [of-fire-and-fang.md](of-fire-and-fang.md#step-11-art-polish-art-director-brief-2026-12-19-live-arcade-frontend-16dfb1f7b646).
  Shroom World, Ice Shenanigans and Polar Pickup (2026-12-25, d6a3f76d; `escapeSound.ts`): full within 4 tiles of your
  character (the view's middle when down or watching), half as loud per doubling, silent 1.5 tiles off screen or past
  24 tiles, panned up to 0.6; your own events always in full; level clear, finish and game over are for everyone.
- **Body and payoff: low and full by default; nothing shrill or high-pitched (owner 2026-12-19).** Owner: "its just a
  simple ticking noise. you need to stop selecting noises that are similar to the midi sounds" (the clapper), "the
  turret sounds good", "im going to tell you to replace pretty much anything that is high pitched". Every sound is
  judged against the owner-approved arcade `turret` (rifle shot) and `flag` (shaken flag): an impact, weight and a
  tail. No ticks, clicks, pops, single notes, music-box, beep-like or shrill sounds, even when they are real
  recordings. The measured bar (body at least 0.25 s, centroid at most 1 kHz, at most 10% of the energy above 3 kHz,
  at least 20% below 250 Hz, no single tonal peak) and the replace list: [sounds-game-start.md](sounds-game-start.md).
- **Event sounds come from the game's world (2026-12-19):** a game event sounds like the thing the player sees or
  would hear there (a potion, a flag, a rack of chips), never a generic cue: no bells, chimes, dings, gongs or musical
  stings for game events (owner on the bell "level" sound: "it doesn't fit the style of anything"). Brief:
  [sounds-level-anvil.md](sounds-level-anvil.md). **One exception (owner 2026-12-20):** Of Fire and Fang keeps its
  alarm bell (`ff_bell`), a real bell its world has. Only there: no other game gets a bell.
- **Sources are checked, not assumed:** "recorded" in [sounds.md](sounds.md) means the source page names a
  microphone or real recording; where it does not, the inventory says "unverified" and the artist confirms before
  the next sound step.
- **Review flow (Sounds page `/sounds`, 2026-12-19, plan §16 step 6):**
  1. Every new or changed sound gets a `review:` flag in `matchmaker-frontend/src/pages/sounds.json`: short plain
     bullets a player would understand ("wolf snarl", "real recording, CC0", "not played in the game yet"). No
     commit hashes, file names, script paths or internal names in anything the page shows; don't repeat the caption.
  2. A sound to be replaced keeps a one-sentence plain reason ("sounds like a musical note, not a laser").
  3. The owner listens on the live `/sounds` page (never local files) and OKs it. An OK removes the flag right away
     and deploys (same as Menagerie art, "unflag on OK"). The owner's OK is what he says in session: an **Approve**
     press on the site is anyone's untrusted note (no authentication), listed by `scripts/feedback.sh approvals`;
     the owner picks which to accept before anything is unflagged (docs/feedback-workflow.md).
  4. The catalogue check `scripts/tests/test_sounds_catalog.mjs` (run by `deploy.sh`, stops the deploy on failure)
     requires every game sfx file listed in sounds.json, its hash current, and a credit line that is CC0 or
     `Epidemic Sound (subscription)` (Epidemic files: in `private-sfx/<host>/`, never in git, see above). Add or change a sound = update sounds.json and CREDITS.txt in the same commit.

## Buildings and ground (2026-12-09)

- **Ownership = the player's colour on roofs and trim, never on stone** (owner 2026-12-09, supersedes the earlier
  pigment-shift rule): every player has a unique colour from the 10-colour palette in
  [castle-buildings.md](castle-buildings.md#ownership-player-colour-on-roofs-and-trim-owner-2026-12-09-supersedes-the-step-8-pigment-shift)
  (red, blue, green, yellow, orange, purple, cyan, magenta, ivory, lime), painted on roofs, flags/banners, doors
  and wooden trim. Stone stays neutral grey. Main castles take the team colour (first seated player's). One shared
  material, colour as a uniform; per-player sprites baked lazily. Still never dots, plinths, outlines/stencils or
  fills *around* a building.
- Arcade buildings are drawn 1.25x (2026-12-09); a grunt reaches about the eaves of a 1-cell building.
- Buildings stand directly on the map ground: no plinth, no 2D shadow disc, no area fill under them; shadows are
  baked in the building's own shape. Sprites have clean alpha (no halo, no see-through faces).
- Stone is **grey** (the stoneShader keeps at most a quarter of the kit's hue), shared by castles, buildings and paving.
- Paving is a grey photo-scanned CC0 texture (Castle Squabble: Poly Haven `cobblestone_floor_08`), scaled so one
  stone is at most a quarter of a tower's width.
- **Ground textures at true world scale** (2026-12-11, Flintlock level art): a tiling texture repeats at its photo
  sample's real size in game units, never at the tile size or a multiple of it (that draws a grid: the "dev texture"
  look). Floors use world-space UVs across tiles; walls and cliffs world-space u/v, so no face stretches.
- **Rescaled maps re-render, never upscale** (2026-12-12, [chonk-sticks.md](chonk-sticks.md)): when a 2D map is
  drawn larger, sprites are re-baked or re-rendered at the drawn size x devicePixelRatio, line widths and detail
  scale from one world-units-per-metre constant set from the main creature's real height, and textures keep
  their true world scale.
- **Ground dressing** (2026-12-11, [bling-my-grunt.md](bling-my-grunt.md)): stones, tufts, scuffs and debris are
  top-down renders of CC0 models (Poly Haven) or ambientCG decals in one atlas, stamped into the baked ground from a
  world-space hash (seam-free, same at every LOD), lit by the building bake sun. Flat detail only (nothing that reads
  as a blocker, unit or pickup), never on paths or gates. Stones come in mixed-size clusters with contact shadows,
  never evenly spread pale specks (they read as snow). Big maps need macro variation (patches at 800-3000 units).
- **Fog of war look** (2026-12-12, [chonk-sticks.md](chonk-sticks.md) inventory step 3): fogged ground is 25-35%
  darker than lit ground with a slight cool desaturation (a shadow, never night; detail stays visible); reveal
  circles are feathered with the half-fog point on the gameplay radius (what looks seen = what is seen), overlaps
  merge without seams; no tint, ring or glow on any reveal (owner 2026-12-13: no unrequested indicators). Maps whose cover is player-placed keep
  the ground dressing strictly flat so nothing reads as cover.
- **No unrequested indicators** (owner 2026-12-13): no circle, ring, disc or shadow disc at or under a unit's feet,
  and no ring, particle, glow or effect the owner didn't ask for (rejected so far: wading foam ring, droplets,
  ripples, team rings, own-player circle, shadow discs). Briefs describe only what makes the owner's words read.
- **Owner review is live only** (2026-12-13): the owner reviews art on the website (preview URL + Menagerie entry),
  never local images or GIFs; local frames are for the art-director's review only.
- **Letterbox/pillarbox bands** around a capped play view are HUD: dark stone with a forged iron edge (bevel, rivets),
  never a thin line ([arcade-hud.md](arcade-hud.md) palette).
- **Team colour vs ground** (2026-12-11, scope set 2026-12-14 in [bling-my-grunt.md](bling-my-grunt.md) "fix round 1"):
  measured on what stands **on** the floor (units' team cloth/marks), not on roofs or banners framed by their own
  grey stone. The mean grey of each team mark differs from every walkable floor by ≥ 0.10 on the rendered frame.
  Fix order: the mark's dye lightness (a darker or lighter shade of the same hue, like the Flintlock dye pair) or a
  neutral trim on the mark, then the floor; never a ring, outline or disc, and never a floor as dark as the grass
  (yard vs meadow must still read).
- Credit: **Cobblestone Floor 08** by Rob Tuytel, Poly Haven, **CC0** (https://polyhaven.com/a/cobblestone_floor_08),
  1k diffuse, graded grey offline (22% of its colour kept, mean value 0.46, mean saturation 0.03) into
  `arcade-frontend/public/art-textures/paving/cobblestone_floor_08_diff_1k.jpg`. Castle Squabble and Bling My Grunt
  paving; one repeat = 56 game units (castleGround.ts `PAVING_UNITS`).

- Buildings may add tiny code-built shapes the kit lacks (e.g. archery target discs, ≤ 40 tris) only inside the
  merged geometry with UVs in the kit colormap (shared material); siege-engine frames stay unpainted grey wood.
- New building art is reviewed by the owner in the Menagerie's **Buildings** group (live recipes, colour swatches).
- Bank (2026-12-11, artist; owner: "the bank building should look like a bank. at least put like a dollar sign on
  it"): code-built gold coin (10-sided, 30 tris) with a dark "$" (22 tris) on the tower front and two gold-coin heaps
  (24 tris) by the door; gold = `aPaint` 2 in the same shared stone material (`#e0a92a`, roughness 0.45), never the
  player colour. No new assets (no new credits). Review: `buildings-review/new.html?new=bank`.
- Archery Range + Siege Workshop (2026-12-10, artist): Kenney Castle Kit (CC0, kenney.nl/assets/castle-kit, Castle Kit
  2.0) pieces `tower-slant-roof` (shed roof, workshop roof) and `siege-trebuchet` (arm posed raised in code, never
  painted, wood vertex shade 1.8 = the wagon's grey) added to `public/models/castle/` in arcade-frontend and
  matchmaker-frontend; three 36-triangle code-built target discs. Geometry + bake rig shared:
  `castleKitGeometry.ts` (arcade `src/games`, matchmaker `src/castle`). Review: `arcade-frontend/tools/buildings-review/new.html`.
- **Upgrade levels show by pieces and materials** (2026-12-12, all games, [castle-levels.md](castle-levels.md)):
  tiers at L4 (fortified stone shape), L7 (iron + owner-colour pennants), L10 (gilt finial/ridge/trim only), one
  added piece per level between; units tint a per-vertex armour mask (iron, steel+brass, gilt trim; beasts darker
  hide + capped horns/claws/tusks), bigger with clip rate x 1/scale so feet stay planted. Never glow, emissive,
  stone tint, gold roofs, numbers, crowns or chevron stickers; owner colour never on stone or armour. A level-up is
  a dust puff and a settle, not a flash.

## Vehicles (2026-12-10)

- **Rule (coordinator decision, 2026-12-10):** a vehicle has no skeleton, so code-animated rigid parts count as its
  four clips (move / attack / hit / die). The "never hand-make animations" rule is about creature rigs; creatures
  still need real move, attack, hit and die clips (never import one missing any).
- **Catapult Wagon** (Castle Squabble unit `catapult`): Kenney Castle Kit `siege-catapult` (CC0, kenney.nl/assets/castle-kit,
  frame + arm + 4 wheel nodes, 928 triangles, the kit's shared colormap) with a kit `rocks-small` boulder and a kit
  `flag` banner, in the buildings' stone material (grey wood; the banner alone in its side's colour).
  `arcade-frontend/src/games/catapultWagon.ts` + `catapultWagonLogic.ts`: move = wheels roll at the ground speed + bob,
  attack = arm snaps up, the boulder lobs onto the siege shot's target, arm winched back; hit = shake; die = wheels off,
  arm and banner fall, frame sags, wreck lies 4 s then fades. 44 game units tall (grunt 80). Review images:
  `arcade-frontend/tools/wagon-review` (save.py, headless Chrome muted).
- Art review 2026-12-10: PASS. Next wagon step (not blocking): boulder darker or larger so its lob reads on grey
  cobbles, plus a dust/rubble impact at the AoE spot (Effects backlog); banner must visibly lie flat on the wreck for
  every facing (blue west-facing wreck still looked upright); wreck wheels drop beside the frame, not spread like an
  exploded diagram.
- 2026-12-11 (owner: in matches the wagons look faded/semi-transparent, the Menagerie one is good): cause was the
  light, not alpha (the batches were always opaque, fade 1 alive). The units' rig (exposure 2, a 2.6 hemisphere and a
  frontal fill, set up for the dark character skins) washed the grey kit out to the paving's tone and flattened its
  shading, so the open frame melted into the cobbles and the banner went pink. Now the wagons draw in their own pass
  (castleUnits.ts `drawPasses`, shared depth) under `WAGON_RIG`, the Menagerie's light (sun 2.8, hemisphere 1.2,
  exposure 1; menagerieScene.ts builds its lights from it), wood in the kit colour (WOOD_TONE 0.42 and the
  Menagerie's `lift()` gone). Same-moment comparison: `tools/wagon-review/look.html` (`save.py <url> <dir> look`).
- Skeleton budget: a Mixamo character may be over the 65-bone limit only by unweighted leaf bones; prune `*_End`/
  unweighted leaves at import (keep finger bones a held prop needs, e.g. the archer's draw hand).

- Theme check (owner, 2026-12-10, on the fae sorceress): a fantasy character with sci-fi parts (mechanical/cyborg
  limbs, armour plating, tech) fails review. A humanoid caster may float (sorcerer, djinn) but stays upright: a
  horizontal "Superman" flying pose fails (owner 2026-12-10: "it should be upright. not superman").

## Skimmer Skirmish: space (owner, 2026-12-13)

The one exception to the fantasy direction: Skimmer Skirmish is **space-themed** (owner: "this is supposed to be space
themed"). Grey steel platform floating over a parallax purple/blue galaxy; round 4-quadrant drones (green eyeball,
red geometric template reused for blue/yellow). Brief: [skimmer-skirmish.md](skimmer-skirmish.md). The fantasy theme
check (no sci-fi parts) applies to every other game. Two rules from this game for all games: the owner's own words
and reference images beat genre defaults and this README (follow their look; make original assets, never trace a
reference); and generated (procedural) art must look hand-crafted: layered shading, rim light, panel detail,
careful glow, animated parts. A flat shape that reads as a placeholder FAILs (owner: "it has to look like someone
really took a lot of care to put good detail in").

## Nexin Nebula: space, no dev graphics (owner, 2026-12-25)

The second space-themed game, sharing Skimmer's exception above. Owner: "just so you know.. dev graphics are not allowed".
Worn, painted 3D warships and one dark round station seen from straight above, over a quiet violet and blue nebula. Six
classes, each with its own hull and outline; team paint is blue, orange, yellow and green, each with its own emblem shape
for color-blind players. What counts as a dev graphic, and the screenshot checklist: [nexin-nebula.md](nexin-nebula.md).

## Nexin Siege: future war (2027-01-02)

Another exception to the fantasy direction: soldiers and metal bases on a frontier planet, after the owner's screenshots.
Brief: [nexin-siege.md](nexin-siege.md). Its guns are modern, so the black-powder rule for long guns doesn't apply there.

## Fliers never land except to die (owner, 2026-12-10)

Owner on the Harpy: "the harpy seems misunderstood. this is supposed to be a class that never lands. the animation lands
in order to attack. the only time it should try to touch the ground is when it dies".

- A flying unit or creature stays at its hover altitude through idle, fly, attack and hit: no clip may bring the root down
  or plant the feet. Only the death comes down: it falls from the air to the ground and lies there.
- Fliers fight flying (owner, same day: "it should mostly not flip. it shouldn't attack with its wings - it should
  attack with its beak or its feet"): attack and hit keep the hover's body pitch (within 20 deg) and its wingbeat; the
  strike is talons or beak, never a wing/arm swipe. `airborne.ts` (arcade-frontend `src/td/render/`, matchmaker-frontend
  `src/pages/`, tested) builds a Mixamo flier's attack and hit over its hover clip: attack = a talon rake (legs swing
  down and forward) with a head lunge, hit = a small knock of the chest and head; other ground clips = the hover.
- **Wings never stop while airborne** (owner, 2026-12-11: "if a flying creature stops flapping their wings they probably
  fall out of the air. gliding is possible if you can guarantee momentum. we cant"). Every airborne clip (idle/hover,
  fly, attack, hit) shows a visible wingbeat the whole clip: no frozen or gliding wings, no held poses. Only the death
  may stop the wings (it is falling). Review check: in every airborne clip's strip the wings are at clearly different
  stroke positions across the frames, with at least one full down+up stroke per clip.
- **The wings move the whole body** (owner, 2026-12-11, on the Harpy's new wingbeat: "the whole harpy body seems
  un-naturally still when the wings flap ... we are missing the mark on natural movement"). Each downstroke lifts the
  body and each upstroke lets it sink (root bob in phase with the beat, a few % of body height); the torso pitches and
  the spine/chest flex with the stroke; the neck counters so the head stays steadier than the body (birds stabilise the
  head); legs, feet and tail trail and swing with a lag (follow-through), never rigid; small side-to-side drift and
  roll so the hover isn't machine-perfect. A body that holds still while only the wings move reads as a puppet on a
  wire: that is a FAIL, not a polish note.
- The death clip must end lying on the ground (no sinking, no drift); the game drops the root from altitude to the
  ground while it plays (`fallHeight`, Menagerie `fallStep`).
- Prefer a source clip that is airborne already; review renders show every clip at hover height.

## Fast travel gaits (2026-12-12, Castle Squabble march at ~15x)

When a game moves a walking creature much faster than its clip was made for, the fix is a separate travel clip whose
planted-foot sweep equals the stride, never a faster walk: cadence = speed / stride, cadence ≤ 5 cycles/s (comfortable
≤ 4.5), stride as long as the creature can believably bound (bipeds up to ~2 h a step, 3 h for small leapers;
quadrupeds up to ~6 body lengths a gallop cycle for fantasy steeds). Time-warping a clip (faster stance, longer
flight) is allowed. Switch travel ↔ normal gait with a ~0.2 s phase-matched crossfade. Wheels turn by distance and
swap to a spin blur once spokes would strobe (> ~20 deg a frame). Fliers beat faster and pitch forward, never glide.

## Animation state graphs (owner 2026-12-19: "every character needs a finite state machine")

Every animated character plays only natural transitions. One shared module, `animGraph.ts` (original
`matchmaker-frontend/src/pages/`, copy `arcade-frontend/src/art/`, checked by `scripts/tests/test_shared_art.sh`),
holds a declared state graph per character kind (states, allowed edges, transition clips, exit windows, terminal
die); an illegal jump routes through valid states (rear -> drop to all fours -> run; lying -> get up -> run). It is
the client's presentation layer: the server still changes state at once, the drawn position never lags it, and units
first seen or seen again `snap` (fair perception). New characters ship with their graph and a graph test (every state
reachable, nothing out of die, every needed clip in the GLB / library list); art briefs list transition clips with the
rest. Plan and graphs: [Of Fire and Fang, Animation state graphs](../arcade/of-fire-and-fang.md#animation-state-graphs-only-natural-transitions-planned-2026-12-19).
Transition rules (art-director AS2, 2026-12-19): a transition clip's first frame is the state it leaves and its last
frame the state it enters (per joint within 5 deg, root within 3 cm); clips that begin or end lying, kneeling or
rearing are checked at that join. Motion reviews film **A then B in one take**, not clips one at a time: the vampire's
`get-up` started on his back while `sleep` lies on his side, and each clip passed alone. Beast transitions are code
curves on the procedural rig, human ones Mixamo; each must still read at 2.5x (the game compresses owed transitions).

## Held states and travelling loops (owner 2026-12-19)

"feeding should be a state that goes on indefinitely like standing still or walking". In the Menagerie and the
games, a state (feed, kneel, rear, sleep, lie, drag) holds until something else is asked. It keeps natural secondary
motion while held (breath, sway, an uneven rhythm whose periods are not multiples of each other), never a frozen frame
and never a loop that drops out and back. Loops are seamless (per joint <= 2 deg, root <= 1 cm, clip length = loop
length). A travelling demo (a drag, a walk) moves the root at the clip's matched speed. Its corner radius follows the
foot-slide limit: a planted foot drifts about `speed x foot offset x stance time / radius` in a turn, so a <= 2 cm
slide needs ~3.5-4 m at 1 m/s, unless the turn pivots on the planted foot. The measured slide decides. First use:
Of Fire and Fang brief, section 12.

## Judge from the game camera at every heading (owner 2026-12-19)

"these aren't characters in a cut scene you only see from in front. the camera perspective is overhead and offset.
the direction the character is facing can be any direction". Every pose and clip review includes the game camera
tilt at 8 headings around the character (`scripts/art-motion.py --headings 8`, one compass sheet per clip), head
included, besides side and front. A fault that shows from any one heading is a FAIL (lying round 7 passed a boar
head that was twisted into the ground because it was judged from the side only).

## Blends filmed, limbs measured (art-director 2026-12-19, owner: "why isnt the art director catching these?")

Besides the 8 headings above, every clip is filmed **into Stand still** (`--lead "<clip>:<s>" --only "Stand still"`)
at its natural end and interrupted mid-stroke: arms through the body hid in that 0.15 s blend. Low clothing (skirts,
cloaks, tails) adds a camera behind the character at ground level. Limb and prop faults get a **measured gate** in the
art pipeline (grip and palm direction, hand/arm vs torso clearance, hands in front, hands on the haft, joint
cross-section >= 85% of rest, vertices above ground, foot slide), run on the exported GLB as three.js skins it,
through the clip, its loop wrap and the blends into and out of Stand still, with a fail fixture made from the faulty
file (a gate that passes the faulty file is wrong). The numbers gate the PASS; the recordings confirm. First use:
Of Fire and Fang brief, section F10.

## Fae source pick (2026-12-10, plan step 15a)

- **Primary:** "Leshy Foggy Faun" by viky.zhohova, Sketchfab, **CC-BY 4.0**, 72,544 faces, no rig,
  https://sketchfab.com/3d-models/leshy-foggy-faun-710f985f55f845b98c350bfd10a858cf. Artist checks for AI signs on
  download (brief lists them); if any, second pick "Treeman" by bumstrum (CC-BY 4.0, 8,616 faces, 2018,
  https://sketchfab.com/3d-models/treeman-e3a094316a8c4820a94d271afffe497c).
- **Rig:** Mixamo auto-rigger + Mixamo clips (owner-approved), none shared with the wendigo; antlers weighted to the head.
  Fallback: procedural-animals bear/wolf body with silhouette-changing bark/moss/antler parts (like polarCoat.ts).
- Credit line (when built): model, author, CC-BY 4.0, URL; changed: decimated, rigged (Mixamo), clips, game LOD.
- New general rule: Sketchfab uploads whose page is tagged AI/Meshy, or whose files show AI signs (single baked-light
  texture, no joint edge loops), are out, same as rips (backlog 17).

## Fae perf (2026-12-10, plan 15e)

- **Built:** "Leshy Foggy Faun" by viky.zhohova (Sketchfab, CC-BY 4.0) passed the AI-sign check and is used.
  Credit on /credits: model, author, CC-BY 4.0, URL; changed: decimated, Mixamo auto-rig, Mixamo clips (crouched
  walk, zombie swipe, flinch, falling back death), spine and floor contact adjusted, game LOD.
- **Rig note:** 21 joints (Mixamo, unweighted leaves pruned), full model 17,407 tris / 10,850 vertices / 2 materials / 1.17 MB; game LOD 2,996 tris, 1 primitive, 256 px, 0.36 MB; both within the 15b gate (F3/F4).
  Antlers weighted 100% to the head (never stretch). Walk prowls 0.17 m below idle hips with feet planted (accepted).
  `art-anim` keeps `mixamorigHips` translation so crouched clips stay on the floor.
- **Perf** (live, Chrome 158, Apple M2, 4x CPU throttle, fps capped at 60):
  - F9 Menagerie, full fae: 60 fps, p95 frame 16.8 ms, 5 draw calls, 34.8k tris in the scene (target >= 30 fps, <= 6 calls).
  - F10 Crowd of 100 fae (game LOD, game camera, shadows off): 60 fps, 101 draw calls, 300k tris, update 1.1-2.6 ms,
    render 2.5-5.5 ms (targets >= 30 fps, <= 110 calls, <= 350k tris, update <= 4, render <= 8).

## Vampire source pick (2026-12-10, plan step 17a)

- **Primary:** "Albine Vampire" by Pebegou, Sketchfab, **CC-BY 4.0**, 115,668 faces, no rig, 2020,
  https://sketchfab.com/3d-models/albine-vampire-96dc3c5227f746ab988e8fcbdb3f611b. Second: "Bat Demon" by Mulberry_Bill
  (CC-BY 4.0, https://sketchfab.com/3d-models/bat-demon-8cb88b6f02c549ee812e092a2e948e1c). Fallback: "Vurdalak" by
  sanyaork + "Demon Wings" by Sleepingcattoo (both CC-BY 4.0, credited separately). Torn clothes built by the artist with
  a CC0 photo-scanned fabric texture (credited).
- **Rig:** route 2: Mixamo auto-rig of the body with the wings split off, <= 6 Blender bones per wing, wing motion as a
  code layer (`vampireWings.ts`). Static open snarl, no jaw bone.
- Credit line (when built): model, author, CC-BY 4.0, URL; changed: regraded skin, torn clothes added, membranes cut out,
  decimated, rigged (Mixamo + wing bones), clips, game LOD.
- **Built (17c, 2026-12-10):** credited in creditsData.ts (Albine Vampire, Pebegou, CC-BY 4.0; changed: tail removed,
  ragged clothes with Poly Haven CC0 fabric (denim_fabric_06 by Greg Zaal / Rico Cilliers, cotton_jersey by colormass /
  Rico Cilliers), regraded ash grey with blood, membranes cut out, decimated, Mixamo rig + 12 wing joints, Mixamo clips
  idle (Zombie Idle), walk (Sneak Walk), run (Zombie Running), attack (Zombie Attack), hit (Hit Reaction), die (Zombie
  Dying), bite (Zombie Biting), hiss (Zombie Scream), pounce (Mutant Jump Attack), rise (Zombie Stand Up), dash (Standing
  Dodge Left), game LOD). Gate: full 17,749 tris, 64 joints, 4 prims, 3 materials, 1.92 MB; game 3,399 tris, 64 joints,
  0.57 MB with all 11 clips (finger channels baked to a curled rest pose and a 2e-3 resample on the LOD only).
- **Built (17d, 2026-12-10):** wing motion from src/pages/vampireWings.ts (rotation tracks on the 12 wing bones, built
  once per clip at load: wrap in idle, fold in walk/run/dash, flare in hiss/attack/pounce, flinch, crumple in die/rise).
  Torn cloth with frayed edges and shadowed skin under it; dark horn claws with pale points. die/pounce/rise/hiss
  resampled at 1e-3 (fingers 1.5e-2) with int16 rotations: 35/29/29/26 KB. Full 1.71 MB; game LOD 0.59 MB.
- **Built (17d round 2, 2026-12-10, AD review 17d):** walk/run fold closed along the forearm (peaks 0.25-0.4 m over
  the shoulders, legs visible); pounce leap height cut to 0.2x (Hips rise 0.41) and the wings flare world-aligned in the
  leap, swept forward and lowered (span 3.2-4.0 m) so the body stays in the Menagerie view; die wings lie on the floor.
  Constant tracks with no time span now keep 1 key (art-anim), new gate rule anim-inputs (strictly increasing times).
  All clips int16 rotations: idle/attack/bite 37/40/33 KB. Full 1.61 MB; game LOD 0.59 MB. Open: the source pounce
  slides the left foot ~7-12 cm at touchdown (2.85-3.0 s); pinning it needs an IK bake (17h).
- **Inspiration rule (new, general):** when the owner names a game character as inspiration (2026-12-10: Dota's Night
  Stalker for the vampire), we take mood and genre only. Our creature is an original design (not its name, silhouette
  details, colour scheme or armour/clothing) and nothing from that game, its rips or fan-ports is used as a source.
- **Wing membranes (new, general):** bat/dragon/demon membranes are alphaTest cutouts (>= 0.5, double-sided) with thin
  areas painted lighter; never alpha blend or translucency.
- **Blood (new, general):** deep red (dried ~#3e0a0c, fresh ~#6e0f12), may look wet via roughness only; never cartoon red,
  never emissive. Horror creatures stay dark but must read under the scene's standard light (no black blob).
- **Feeding (owner 2026-12-20, every game):** a feeding creature visibly bites (mouth clamped on a bared neck or throat,
  the victim's head turned away, the two heads read apart from the game camera) and drinks (pulls and swallows), with a
  thin trickle and small stain in the blood colours above that grows while it feeds. Never a face pressed into a skull,
  never spray, pools or open wounds.

## Vampire redo source pick (2026-12-11, plan step 17Ra)

- Owner 2026-12-11 rejected the Albine build: "its just a bat with human feet animations. i asked for a human with bat
  characteristics"; "if you can't dress the vampire in people clothes, then you have missed the mark".
- **Primary:** "Eric Rigged 001" by Renderpeople, Sketchfab, **CC-BY 4.0**, 20,542 faces, photogrammetry scan, 2020,
  https://sketchfab.com/3d-models/eric-rigged-001-rigged-3d-business-man-a46bc9f67aaa415bb4f3241eef900e7f (shirt,
  waistcoat, trousers, shoes; tie removed). Second: "Western Cowboy (Rigged)" by stevedaman; third: "Sea Naval Officer"
  by rakshaan (both CC-BY 4.0). Fallback: "Male Body" by Dessen + "Merchant's Clothing Free" by Red_Ilya (CC-BY 4.0).
- Bat traits added: Albine wings and 12 wing joints reused (credit "wings only"), claws 7-10 cm, static fanged snarl,
  pointed ears, ash skin. Brief: [menagerie.md](menagerie.md#redo-17r-human-vampire-in-people-clothes-brief-17ra-2026-12-11).
- **Clothes rule (new, general):** when the owner asks for clothes, start from a source that is already dressed with
  modelled garments (or a separate CC0/CC-BY clothing set fitted and rigged with the body). Rags shrink-wrapped or
  painted on a nude/creature body do not count. Garments must read as garments at showcase distance (collar, sleeves,
  seams, buttons or laces, volume) and never stretch or clip in walk/run.
- **Built (17Rb, 2026-12-11):** Menagerie id `vampire-demon` (same id; the Albine build parked). Eric posed once with
  his own rig (jaw open 14 deg in a snarl), tie painted out, sleeves torn at mid-forearm, tears cut into shirt,
  waistcoat and trousers (alpha holes over an opaque inner layer), pale-ash skin with dark sockets and veins, blood,
  pointed ears, claws (7.5 cm) and fangs; Mixamo auto-rig (52 joints) + Breathing Idle with a 12 deg Spine1 hunch
  (Offensive Idle is a soccer stance), Sneaking Forward, Standing Melee Attack Horizontal, Hit Reaction, Falling
  Forward Death; Albine wings (4.1 m bind, ~3.0 m tip to tip / ~3.3 m edge to edge flared) on 12 wing joints through
  back slits, folded on the back in idle too (vampireWings.ts fold retuned to the new rig: wrist peaks 0.33-0.39 m
  over the shoulders, tips above the ankles; the cloak wrap hid the clothes). Full 19.9k tris (body simplified to
  15.7k), 1.7 MB; game LOD 3,399 tris, 417 KB, 1 material. Build scripts: art-work/vr/scripts/build.sh.
- **Round 2 (17Rc, 2026-12-11, art-director round 1 fixes):**
  - Owner OK on 17Rb ("vampire looks solid"): the Sneaking Forward walk, shirt colours and wing framing stay as
    they were (a Male Standard Walk swap at 85% tempo and a shirt lift were tried and dropped; a lower walk fold
    (less unbend) wrapped the wings over his bent head, so the walk fold stays as it was).
  - Idle: breathing added on Spine1/Spine2 (1.5 deg) and the shoulders (3 deg), 3 cycles per loop. Wing life: the
    peak rises ~3 cm and settles (`foldUp`), then a membrane twitch (`twitch`); the clip starts and ends folded.
  - Attack: the spine's twist about its length scaled to 35%, the clip turned so the shoulder line's mean heading is
    straight ahead, and each key's remaining swing taken back 80% at the hips (feet pivot in place): the source swings
    the torso ~185 deg, now -12..+25 deg. Wings: one wide spread on the wind-up (`spread`, the flare rolled 14 deg out
    and down: no sail standing over his head), the forward sweep on the strike (`rake`, at 0.42 of the clip, with the
    arm), then folded; no second pump. Build trap: a Blender export failing silently left an old body.glb in place
    (check asm.log for Traceback after each build).
  - Look: dark horn claws (#2a2220, 8.5 cm, thick base, curved, pale tip only, matte); snarl (upper lip lifted
    4.5 mm over the canines, lower lip pulled down), a row of small sharp teeth between the fangs, dark gums, the
    mouth inside dark red (#6a1418). Forearms and hands regraded to the face's ash (no white sleeve luminance) with
    faint veins. The chest tear is painted opaque (pale-ash skin and blood), because the
    hole showed the tie's dark inner layer. Wing normals smoothed over welded positions.
  - Bind box: the wings' rest fold now matches the game fold, so the box the Menagerie scales to 1.9 m is the man
    (0-1.90 m). Before this, the rest-fold struts hung 0.2 m below the floor and he showed at ~1.72 m.
- **17Rd (2026-12-11): extra clips.** The brief's table, as the Albine build: Zombie Running (`run`, a gait), Zombie
  Biting (`bite`, "Feed"), Zombie Scream (`hiss`), Mutant Jump Attack (`pounce`), Zombie Stand Up (`rise`), Standing
  Dodge Left (`dash`); 11 clips in the full model and the game LOD. Wings per clip from vampireWings.ts; hiss uses the
  attack's wide `spread` (the plain flare stood up as a sail on the human). Source clips converted unchanged to
  art-work/vr/src/*.glb and recorded in matchmaker-frontend/art-sources.json (scale 100, W3). `die` and
  `rise` are no longer lifted by the build's grounding (it lifted the hips 3-13 cm off the source, W3); the rise's
  push-up puts the left ring finger 3-5 cm into the floor (source clip). Mouth inside lifted to #a02a2e (read black
  under the Menagerie light). The wing joints carry no tracks in the file (vampireWings.ts poses them at load), so
  the motion check leaves them out of its floor rule.
- **17Re round 1 fixes (2026-12-11):** Feed is now Zombie Neck Bite (`bite2`: lunge, grab, bite from standing, a
  real get-up) and Dash is Dodging Right in place (`dash2`: feet planted, no hop, no slide back); sources in
  art-work/vr/src/{bite2,dash2}.glb. Pounce departs from its source by design: the build's LEAP step cuts the
  hips' lift to 0.2x (1.69 -> 0.34 m), turns the hips back toward upright while airborne, and turns the thighs and
  shins 60% toward take-off (no horizontal dive, no trailing legs). Wings: spread on take-off, one full beat in the
  air (`beatDown`), fold over 0.6 s after landing through a half step. Feed wings mantle every 0.6 s; Rise holds
  breathe (Spine1, Neck) and the wings stir. Films: /tmp/vr/mo2 (Feed, Dash, Rise), /tmp/vr/mo3 (Pounce).
- **17Rf (2026-12-11): two more attacks** (owner: "2 different attack animations: 1 with fists and one with the
  wings"; the Claw rake stays). `punch` "Fist strike" = Mixamo Right Hook (Right Hook Punch From Idle): the build's
  per-clip counter-turn (NOYAWC punch:0.55:Spine) keeps him facing forward with half the torso drive, feet planted;
  wings flare a little on the wind-up and tuck in on the punch. `wingstrike` "Wing strike" = Mixamo Zombie Overhead
  Two-Hand Attack as the body (arms up, lean and slam, feet braced), cut to its first 3.0 s (CUT; the source holds
  still to 4.6 s); wings open, wind up flared back and rolled down (`windBack`), pull half shut (`whip`) and snap
  forward, tips slashing down in front (`slam`), then refold. Span <= 4 m, tips above the floor (tests). Game LOD
  lodpost tolerance 4e-3 -> 7e-3 (13 clips: 586 KB <= 600 KB). Sources vr/src/{punch,wingstrike}.glb.
- **17Rf round 2 (2026-12-12, final fix pass):** Feed unmantles in steps over its last 0.8 s (no 1-2 frame snap).
  Pounce: the build's ROOTFLAT takes the hips' 1.76 m forward travel out (none before take-off, eased out in the air,
  all of it after landing), so he lands on his start spot and the return to idle no longer slides him back on planted
  feet. Fist strike: FIST curls every finger joint into a fist for the whole clip (the source opened them into claws);
  ARMEXT straightens the right elbow 85% toward the straight bind arm around contact (0.33 s). The game LOD drops
  finger channels (size budget), so its hands keep the bind pose. Wing strike: the 10-frame hold after the slam is
  now a follow-through (`slamFollow`: tips on down and in; `slamRipple`: the digits part) into the half spread; no
  frame of it holds still.
- **Creature-from-human rule (new, general):** "a human with X traits" = a human source with the traits added (wings,
  claws, fangs, ears); never an X-creature source with human clothes added.
- **Look stages by level (new, general, owner 2026-12-18, Of Fire and Fang W):** when a unit's look grows with its
  level, every stage is one model on the **same skeleton** (same joint names, extra joints only added), so every clip
  and every bone anchor plays on every stage. The stages differ by silhouette from the game camera (measured: pixel
  area vs stage 1), never by glow, aura, colour tint or particles, and no stage removes a trait an earlier one had.
  **One character, not a swap (owner 2026-12-19):** every stage keeps the stage-1 body, face, arms and clips the
  owner approved; later stages add parts grafted from other approved models (Of Fire and Fang: `vampire-demon`'s
  wings on `fang-vampire`), never that model's body. Build check: base joints and body tracks identical to stage 1.
- **Wings as arms (new, general):** wings that attack on a walking creature are an upper-body layer: they flare,
  beat, strike and fold, the torso answers each beat, and they **never lift the body** (hips ≤ +2 cm, feet planted).
  At rest they fold on the back and follow the steps with lag. "Fliers always flap" covers airborne clips only.

## Skeleton (owner 2026-12-10: "a new asset: skeleton ... all of the normal animations")

- **Built (2026-12-10):** Menagerie id `bones`, "Skeleton" (bare bones, unarmed; the Mixamo "Skeleton zombie" stays).
  Source "Skeleton animated" by danielmclogan, Sketchfab, **CC-BY 4.0**, 6,821 faces, 2020 (anatomy thesis work, not
  AI, not a rip), https://sketchfab.com/3d-models/skeleton-animated-9210377c7a514cf6b48a31b9d3991ff3. Credited in
  creditsData.ts; changed: its Bip01 rig replaced by a Mixamo auto-rig, bone colour lightened, Mixamo clips, floor
  contact adjusted, game LOD.
- **Rig note (general):** Mixamo's auto-rigger fails on a bare skeleton ("Unknown error while generating motion": thin,
  disconnected bones). Fix: rig an inflated proxy (voxel remesh, +2.5 cm along normals, remesh again) and copy its
  weights to the real mesh in Blender (Data Transfer, nearest face interpolated, 4 weights per vertex); the proxy's
  thicker soles float the real feet ~1.7 cm, so the hips are lowered per clip to the measured floor contact.
- **Rig note (Gunner, 18d):** in the rig request `"skeleton-lod": "Standard"` failed every upload ("Unknown error while
  generating motion"); `""` gives the full 65-joint finger skeleton and works (`NoFingers` too). Blender's glTF exporter
  adds a 66th `neutral_bone` for vertices the weight copy left empty: fill them from the nearest weighted vertex, and
  drop `neutral_bone` from the skin if it still appears. Fingers fanned ~10 deg in the bind pose so the rigger
  separates them. Hood material needs any image texture in Blender, or its UVs are not exported.
- Clips (owner 2026-12-11: "transition from walk to attack is like a whole different persona", the zombie clips):
  one upright, unarmed set. idle (Unarmed Idle 01), walk (Unarmed Walk Forward), run (Standard Run), attack "Right
  hook" (Right Hook Punch From Idle: starts from a standing idle, so walk -> attack keeps the posture; lowest vertex
  glued to the floor per key), hit (Hit Reaction), die (Falling Back Death, ends lying on its back). No Zombie/Mutant
  clips on this character. Gate: full 6,821 tris, 25 joints, 1 prim/material, 0.63 MB; game 2,999 tris, 0.31 MB.
- Arm clearance (owner 2026-12-11: "the arms are now inside the rib cage"): the unarmed walk/run/attack swing the elbows
  to ~2 cm off the centre-line; the rib cage is 14.7 cm half-wide. skel/bl/assemble.py rotates each upper arm (then
  forearm) outward about the chest's forward axis, per key, only as far as needed to keep the elbow >= 0.20 m and the
  hand >= 0.17 m off the centre-line while inside the rib box (height and depth from the bind pose, +3 cm). Idle and
  hit untouched; skel/bl/armclear.py measures it. Lesson: Mixamo clips on a bare skeleton need a rib-clearance pass
  (the clips assume a fleshed torso the arms swing around, not through).

## Pinned art never expires (2026-12-11)

The art-private repo kept only the 20 newest tagged images across all services, which expired TD's pinned image and
broke its build. Now `scripts/art-image.sh` adds a second tag `pin-<service>-<hash>` to every image it writes into an
art.lock, and the repo's own policy (`infra/ecr/art-lifecycle-policy.json`, Terraform `ecr-art.tf`) never expires
`pin-*`; the keep-20 rule only removes unpinned builds. `scripts/art-image.sh --pin-locks` checks every art.lock
digest in ECR, pins any unpinned one and lists missing ones (exit 1).

**Only the latest stays (owner 2026-12-11: "we should only keep the latest").** The pin moves: when art-image.sh (or
`--pin-locks`) pins a digest for a service, it removes the `pin-<service>-*` tag from that service's other images
(only the tag; the image keeps its `<service>-<hash>` tag), except the digest origin/main's art.lock pins, which stays
pinned until the new art.lock is committed and the next pin moves it. Rule 2 of the policy now expires every unpinned
image (tagged or not) 2 days after its push: the grace covers an art.lock written but not yet committed. So the repo
holds one pinned image per service plus the last 2 days of builds. Cleanup the same day: 19 builds older than 24 h
deleted (1.8 GB), 30 kept. TD's art was rebuilt from `art-work/stage-td` (same four
game LODs, new digest).

## Asset gate (scripts/art-check.mjs, plan step 15b)

`scripts/art-image.sh` runs `node scripts/art-check.mjs <folder>` first (DRY_RUN too); a failure stops it before
anything is hashed or built and art.lock stays as it was. It checks `characters/*.glb` (full) and
`characters/game/*.glb` (game LOD): a move, attack, hit and die clip each > 0.2 s (names:
`matchmaker-frontend/src/pages/menagerieClips.json`, the Menagerie's list); full <= 20k triangles, <= 65 joints,
images <= 2048 px (warn > 1024), decoded textures <= 24 MB, <= 4 primitives and materials, <= 3 MB; game LOD
<= 3,500 triangles, 1 primitive/material, images <= 256 px, <= 600 KB, its joints a subset of the full model's (by name: a game LOD may drop fingers and end joints, live verify 2026-12-11) and the same clips; every
full model needs a game LOD; no Draco/meshopt/KTX2. `--report` prints the table without failing. Files that failed
on 2026-12-10 are on the script's ALLOW list, each pinned to its exact file (sha256) with the reason: a replaced
file must pass.

**Clip pose check** (`node scripts/art-check.mjs --clip-pose <id> <folder>`, scripts/art-pose.mjs; plan
feedback-2026-12-11 step 2a, CTO M2/M3, A1). Per model, not in the default gate. Poses the skeleton at >= 12 frames
per clip (30/s when longer) in the full model and the game LOD and checks joint world positions (metres, +Z facing,
floor Y = 0) against that model's rules in `POSE`. Mummy: no joint below -0.02 m in any clip; `attack` 1.0-2.2 s,
both hands below the Head every frame and >= 0.35 m in front of the Hips at the clamp; `rise` 2.0-4.5 s, frame 0 Hips
<= 0.35 m, spine within 25 deg of horizontal, face up (within 45 deg), last frame within 10 deg of vertical; each foot
drifts <= 0.05 m X/Z while on the floor (within 3 cm of its rest height) in `attack` and `rise`; both end within
0.05 m Hips height and 10 deg spine of `idle` frame 0. The old Choke Lift/Stand Up clips fail it (2026-12-11).

**Motion checks** (`node scripts/art-pose.mjs --motion <id> <folder>`, scripts/art-motion.mjs; plan feedback-2026-12-11
"Werewolf redo" step 2, CTO W1-W5). Any model id, no rules to write: full model and game LOD (or `preview/` when
`characters/` has none), every clip at 30 fps, one numbers line per clip for the reviews (W10). Fails on: a planted
toe sliding > 0.05 m (walk/run in place are carried at their ground speed first, as the Menagerie moves them); a
joint turning > 60 deg between frames; a knee/elbow bending the wrong way > 10 deg or folding > 160 deg; angular
acceleration > 20 deg per frame pair or > 2 reversals (> 3 deg) in 0.3 s; a joint below -0.02 m, or the lowest joint
above 0.05 m while a foot is planted; idle/walk/run not looping (10 deg, 3 cm Hips); a file not in metres; and Hips Y
off its source clip by > 0.01 m (no hip lifts): every clip needs a record in `matchmaker-frontend/art-sources.json`
(source .glb under art-work, clip name, scale); a missing record fails. On 2026-12-11 the shipped Mixamo
mummy fails the reversal and slide limits on some clips and the zombie file is in centimetres: numbers for the CTO.

**Frame strips** (`node scripts/art-frames.mjs <id> [clip] [--live] [--detail low]`, W6/W7): headless Chrome (muted)
opens `/menagerie?pick=<id>&frames=1` (local vite at :4173 by default, `--url` for another, `--live` for the site),
seeks each clip by clip time and writes one PNG per clip, side view over game camera, >= 8 frames, to
`art-work/strips/<id>/<clip>-strip.png`. Never into the art folder: art-image.sh refuses any `*strip*.png`.

## Gunner source pick (2026-12-10, plan step 18a)

- **Body:** "Nomad Marksman Rig" by SuperKapoo913, Sketchfab, **CC-BY 4.0**, 50,046 faces, 2022,
  https://sketchfab.com/3d-models/nomad-marksman-rig-aa3d08c56cc84d308e36920d3bcbe122 (his own flintlock removed; hood
  shell added if the wrap reads as a sack). Second: Mixamo Arissa (regraded off Erika's black). Fallback: Mixamo Morak
  + built hood. Brief: [menagerie.md](menagerie.md#gunner-hooded-long-gun-hunter-plan-18).
- **Gun:** "Low-poly blunderbuss" by Luka92, Sketchfab, **CC-BY 4.0**, 3,302 faces, 2021,
  https://sketchfab.com/3d-models/low-poly-blunderbuss-34418471b8f541749a64bb12592226a8. Second: "Blunderbuss" by
  dakotakimble (CC-BY 4.0). Fallback: code-built with CC0 textures.
- Credit line template: `<model>` by `<author>`, Sketchfab, CC-BY 4.0, `<URL>`; changed: `<removed/added parts>`,
  regraded, decimated, rescaled to metres, anchors `grip`/`support`/`muzzle`/`butt` (gun), Mixamo auto-rig + clips
  `<list>` (body), game LOD.
- **Long guns (new, general):** every long gun is black-powder fantasy (wood, iron, brass, leather; no scopes, optics,
  magazines or tech), modelled in metres with the four anchors (`butt` 0.30-0.35 m behind `grip`), a separate prop on
  the character, never baked into a body. Muzzle fx never add a light. Reload clips are per gun and only where Mixamo
  has a matching motion and the gun has the matching part (no empty-hand magazine mime). A dying gunner drops the gun,
  which settles flat on the floor.

## Gunner built (2026-12-11, plan 18f/18g)

- **Verdict:** owner 2026-12-11 "gunner looks good to me"; art-director PASS on looks (18c2 gun, 18e + two
  owner-feedback rounds). Body is the second pick, **Mixamo Arissa** (Nomad Marksman dropped: owner "the hood looks
  out of place and it has no face"): bow/daggers off, face paint and tattoo off, torso and arms closed with stitched
  leather, cloak + hood regraded warm brown with oxblood trim. Gun: Luka92's blunderbuss (CC-BY 4.0), 1.0 m, bell 2.75x.
- **Credits:** /credits lists Arissa (Adobe Mixamo, with the changes) and Low-poly blunderbuss (Luka92, CC-BY 4.0, URL).
- **Gate:** gun full 2,839 tris, game 224 tris (vertex colours), four anchors; body full 7,322 tris / 2.0 MB, game LOD
  3,399 tris, 1 draw, 256 px, 0.35 MB; 60 joints; nine clips (idle, walk, run, aim, attack, kneel, hit, roll, die).
- **Perf** (live 709a98f, headless Chrome, Apple M2, 4x CPU throttle, fps capped at 60, WebGL calls counted per frame
  incl. the shadow pass):
  - B1 Menagerie, full Gunner cycling Fire/Aim/Run 10 s: 60 fps, p95 16.7 ms, 20.4k tris (<= 30k ok), draw calls 9 idle,
    10 median, 12 max while the fx draw (target <= 8: **over**; Erika on the same page draws 13). Heap: a 6 MB
    sawtooth (10-16 MB) that is the Menagerie page itself (Erika idle shows the same 6 MB), not the gun or fx.
  - B2 not measurable as written: /crowd has no Gunner-only roster, so "100 gunners all firing" cannot be run live. The
    mixed 100-roster crowd: 10-11 fps, 521-549 calls, 374k tris, animate 15-18 ms, draw 550-880 ms (the known mixed-crowd
    problem, 6.1 fps before plan 18). Needs a `?only=<id>` roster filter on /crowd (game-dev), then re-measure.
  - B3 /effects "Blunderbuss shot" 10 s: 59.6 fps, p95 16.8 ms, <= 25 calls, live particles max 16 (pool cap 256).
- **B2 recorded 2026-12-14** (docs/tech/gunner.md "B2 recorded"): `/crowd?only=gunner&moves=attack`, 100 firing: 60 fps,
  103-105 calls, 362k tris PASS; animate 5-7 ms over its 4 ms share (finding). The Menagerie has a Gun picker
  (Blunderbuss / Test rod 0.6 m / 1.6 m), swapping from the cache.
- **Hip strings (2026-12-14, open-work step 12):** the seven thin belt strings (the "three hip strings" seen from the
  side) were skinned rigidly to the thighs and stuck out stiffly in the `die` end pose. They now hang on two 2-joint
  chains on the Hips (`StringR1/2` over the right thigh, `StringL1/2` over the left; 60 -> 64 joints, same in the game
  LOD; tris, primitives, materials and draw calls unchanged), with a verlet simulation baked into all 17 clips at 30
  keys/s (art-anim cut, tol 3e-4): 9 points per chain, gravity, drag 7/s, bend 0.15, capsule colliders on thighs
  (r 0.105-0.085), shins (0.07-0.05) and pelvis (0.115) from the measured mesh, floor at 6 mm, body friction 0.6 and
  pushes 75% absorbed (a knee moves a string, it does not fling it); loops simulated 4 times and the last kept,
  one-shots after a 1 s settle. Vertex weights: chain joint 1 above 35% of the length, joint 2 below 65%, smoothstep
  between. In `die` the strings swing through the stagger and fall, then drape off the hip onto the floor; in walk/run
  they ride the thighs. Gate: art-pose `stringsHang` on gunner `die` (each chain swings >= 20 deg against the hips,
  ends no more than 1 cm above its root; files without String joints are not judged). Full 2.31 MiB, game 0.54 MiB.
  **arcade-frontend** still ships the old game LOD until its next art image takes `characters/game/gunner.glb`.
- **Hip strings review 2026-12-14 (art-director, 2c9adf0a): FAIL fix=artist.** Right: in the fall (die f30-f40) the
  strings now hang down the body and swing off the hip as it drops; the stiff horizontal stick-out is gone. Wrong:
  (1) die end pose (f50-f68, t=3.3-4.5 s), game camera: the strings lie as straight, parallel, evenly spaced rods
  fanned out past the hip onto the grass, a fork/rake sticking out of the body, and more visible from the game camera
  than the old ones (which lay along the thigh). Cause: 7 strings on 2 chains of 2 joints, so each group moves as one
  rigid comb and cannot curve. (2) run (and walk passing frames): the strings jut forward horizontally off the front of
  the thigh like bristles, against gravity and the run's drag; before they rode the thigh. Wanted: in the end pose the
  strings settle slack against the thigh/hip/cloak, tips no more than ~5 cm past the hip silhouette, curved and
  slightly uneven (more joints and/or per-string spread/twist, more body friction); in walk/run they hang down and
  trail slightly back, never more than ~35 deg forward of the thigh. Recorded from the artist's GIFs/crops and
  Blender renders (/tmp/gunner-die-review); the next review records with art-motion.py.
- **Hip strings fix round 1 (2026-12-14, artist):** re-baked from the pre-string export. Chains: `StringR1-3` (3 joints,
  4 right strings) and `StringL1-2` (3 left strings): 65 joints (the limit), tris/primitives/draw calls unchanged.
  Simulation: 3 points per bone, drag 6/s, bend 0.2, body friction 0.9, pushes 80% absorbed; every point stays within
  a max distance (9 cm at the tip, growing down the string) of where the thigh would carry it, so the strings settle on
  the thigh instead of raking out; the gaits get the air of the move (wind 1.2) and every point is clamped to at most
  12 deg forward of its thigh seen from the side. Per-string weights: a random bend-point shift (+-12% of the length)
  and 10-40% thigh weight growing to the tip, so strings curve and differ. Gate (art-pose `stringsHang`): die adds
  `nearTol 0.16` (tip = last joint + one bone, within 16 cm of the thigh bone: radius ~0.11 + 5 cm) and upTol 0.05 (a
  string on the raised left thigh may end a little above its root); walk/run `fwdDeg 35`. Round-1 art fails it (die
  tips 0.38-0.39 m, run 76-85 deg, walk 68 deg); this bake passes (die 0.13/0.16 m, run 14/29 deg, walk 16/23 deg).
  Recorded with art-motion.py on a local dev server: /tmp/gunner-die-review/r2/{side,front,game}/{die,walk,run}{.gif,-strip.png}.
- **Hip strings review round 2 (2026-12-14, art-director, c9da8162): PASS (pending owner motion check).** Judged from
  the art-motion.py recordings (side/front/game, die/walk/run, every strip plus frames). Die end pose (f50-f68,
  t=3.3-4.5 s): the strings lie slack along the thigh and cloak; from the game camera they read as dark strands on the
  leg, no rake past the hip (round-1 item 1 fixed). Walk: strings hang down and swing a little behind the thigh each
  step (f4, f33). Run: at the knee-up phase (f6, f45) the short tufts lie along the front of the raised thigh, ~45 deg
  below horizontal, then drop and hang (f10, f30); no horizontal bristles, and the cloak hides them from the game
  camera (round-1 item 2 fixed). Worst flaw left: die f38-f46 (t=2.5-3.1 s), front view only, two left strings on the
  raised left thigh point straight up as stiff parallel rods for ~0.5 s before settling; not visible from the game
  camera, so it is a wish for any later rig pass, not a gate. Round 2 is better than round 1 and than the pre-string
  look; keep the art.lock pin. Owner checks the motion in the Menagerie.
- **Open items:** scripts/art-frames.mjs strips do not run the long-gun pose or
  the death drop (gun one-handed in `attack`, floating after the drop), so judge guns in the live page, not the strips.

## Two-team games and shooters (2026-12-11, Flintlock Flags)

- **Team colour on characters = dyed cloth the camera sees** (hood, cloak), through a mask on the shared model, never
  a ring or disc under them. The two team dyes differ strongly in lightness (Flintlock: Red `#8e2a22` dark, Green
  `#93c07a` light), so they read in greyscale and for colour-blind players. Flags and banners use the same dye pair.
- **Shots in flight may be unlit hot tracers** stretched along their velocity (a real ball is invisible at game zoom);
  no glow sprites. Game effects add no runtime lights (flashes are additive particles).
- **A goal area reads through props** (flag on a stand, banners, lit braziers), never a drawn circle.
- Brief: [flintlock-flags.md](flintlock-flags.md).
- **Characters that face their aim move on directional legs** (2026-12-13, Flintlock walk-and-shoot): when the body faces the cursor and moves any way, the legs play directional clips (back, left, right, blended by the move-vs-aim angle on one phase) from the same source pack, never forward legs on a sideways or backwards move and never a twist rig past +-60 deg. Brief: [flintlock-flags.md](flintlock-flags.md#gunner-directional-legs-plan-player-feedback-88f19bce-d09785f7-89006b01-step-2-ad5-art-director-2026-12-13).
- **Four-team dye set** (Skimmer Skirmish, updated 2026-12-14 for 3-4 teams): red `#e8343a`, green `#39e46a`, blue
  `#3b8cff`, yellow `#ffd23a` (the ships' body tones, docs/art/skimmer-skirmish.md palette), each with deep and hot
  tones; team names on the HUD next to every dyed score for colour-blind players. A team past the live count (Yellow
  with 3 teams) draws grey.
- **Top-down 2D games (canvas sprites drawn rotated)** (2026-12-12): sprites are generated in code or baked renders of
  sourced models, under a soft overhead light, so shading doesn't turn with the sprite; depth comes from a separate unrotated shadow
  layer at one fixed down-right offset, shared with walls and props. Vehicles show heading, aim and velocity as
  separate cues. Brief: [skimmer-skirmish.md](skimmer-skirmish.md).
- **Dynamic (generated) art is allowed for vehicles** (owner 2026-12-12, Skimmer Skirmish skiffs: "we might just have
  to make dynamic art"): when a shape must be exact (symmetry, parameters) the vehicle may be generated in code, with
  CC0 textures for materials, one swappable look preset, and states as parameters. It must still read as a rendered
  object (grain, seams, shading, shadow), never a flat vector icon. Creatures still come from the art package (rule 11).

## Low-poly, timber and night (2026-12-16, Of Fire and Fang)

Brief: [of-fire-and-fang.md](of-fire-and-fang.md). General rules from it:
- **"Low-poly" = low triangle counts with real textures and real light** (PBR, photo-scanned CC0/CC-BY), never
  flat-shaded facets, vertex-colour cartoon, toon/cel shading or outlines. "A bit stylised" is spent only on
  readability (silhouette, value separation, props slightly larger than life).
- **Timber buildings:** the castle style is for stone. A timber game's wood tier (palisade, gate, tower, storehouse,
  houses) is code-built or CC0 low-poly shapes with CC0 bark/plank/thatch textures; its stone upgrade uses the
  castle-style grey stone, so stone reads the same in every game. Wood vs stone must differ in material and top
  shape. No plinths, no player colour on a shared village.
- **Night is moonlit, never pitch black:** open ground at night renders at mean luminance 0.08-0.16 (sRGB), never
  < 0.04 over a whole region; torch/brazier pools are warm (2000-2200 K), soft-edged, centre 0.40-0.65. Darkness is a
  look, never information: what a player may not see is hidden by sight rules, not painted black.
- **Game speed picks the gait:** a unit moving at a jog in the game plays a jog/run clip whose planted foot sweeps at
  that speed (playback 0.85-1.15 of native), never a walk sped up. Every mover has a slow walk and a travel gait.
- **Rip check for animals:** a Sketchfab animal with dozens of clips from an account that also uploads game
  characters or brand items is presumed a rip (2026-12-16: a CC-BY "Wild Boar" with 84 clips was the same mesh as a
  "from COTW game" upload). Prefer an author's own freed older versions (e.g. WildMesh_3D's CC-BY elk) or procedural.
- **Mixamo clips on a bulky-dressed body (2026-12-18, feedback 726ee76b):** Mixamo clips are authored for a slim
  body, so a long coat or thick garment swallows the arms. The arms must clear the garment in every frame; fix it in
  baked clip keys (a per-clip shoulder abduction with elbow/wrist counter-rotation) or skin weights, never at runtime
  and never by thinning the arms. Reviews check every clip from the front view, not only the side.
- **Soldiers and dressed humans (owner 2026-12-18, soldier "with a wedgie ... a child dressed up in an outfit"):**
  - Fighting men read as seasoned: weathered faces (stubble, sun, a scar), worn and fitted kit, upright posture.
  - Main gaits are one coherent clip at its native speed; never splice legs from one clip onto the upper body of
    another.
  - Skirts and long tunics below the belt are split front/back and weighted mostly to the hips (thigh weight ≤ 0.5
    at the hem), so nothing rides between the legs.
  - Helmets have a deep bowl and a sloped brim (≤ 6 cm), so they never read as hats.
  - One weapon per soldier (owner 2026-12-18): a bow, a sword, an axe or a pike, never two. A quiver (with the
    bow) and an empty scabbard (with the sword) are kit, not a second weapon. Each weapon's attack must read
    differently from the game camera (silhouette and timing), and match the server's numbers.

- **Human bodies have real proportions and measured joints (owner 2026-12-19, villager legs "beads on a string").**
  - About 7-7.5 heads tall. Hands ≤ 11% of height. Boots about 16-17% of height long, with a heel and instep (no
    slabs).
  - Caricature bases (Mixamo Peasant Man/Girl style) are replaced, not patched.
  - Every clip passes measured gates before an eye review:
    - leg sections ≥ 85% of rest, no pinched ring;
    - every vertex group stays near its bones (boots ≤ 6 cm from the foot);
    - walking mid-stance knee ≤ 20°.
  - Held tools have real thickness (an axe head is a wedge, never a flat plane).
- **Walls join (owner 2026-12-25):** pieces of one wall read as one unbroken line, at corners and where the line steps sideways, in every tier and state; the look never shows an opening that isn't one.
- **Planned buildings** are marked as flat pale cord on the ground, unlit but dimmed with the night: no glow, no circle (that means selected), nothing standing up. Details: `of-fire-and-fang-plans.md`.

## Flintlock Flags arena textures (2026-12-11, level art step 2)

Poly Haven, all **CC0** (https://polyhaven.com/license), 1k JPG, in the private art image under
`/art/textures/flintlock/{old-fort,quarry}/`; manifest `arcade-frontend/src/games/flintlockArenaTextures.ts`.
- Old Fort: `cobblestone_floor_08` (Rob Tuytel; repo diffuse + new `nor_gl`), `stone_brick_wall_001` (Dimitrios
  Savva, Rico Cilliers; 25% colour, mean 0.42), skirt `forest_ground_04` (Rob Tuytel, Rico Cilliers; 512, 60%, 0.36).
- Quarry: `rocky_gravel` (Dario Barresi, Dimitrios Savva; mean 0.52, hue 35), `quarry_wall` (Dimitrios Savva; 0.50,
  hue 35, grain about -35 deg: face UVs rotate to level it), skirt `rock_ground` (Rob Tuytel; 512, saturation 0.11, 0.45, repeat 900 turned 29 deg + large-scale blend; was `rocky_terrain`, read as a patio).
- Grading: luma by a gamma curve (never clips), chroma scaled with it. Gravel and quarry_wall are set to a mean-colour
  saturation of 0.13 (keep 14% / 38%): at the brief's 35% the gravel stayed red-brown (sat 0.30, outside 0.10-0.18).
- Step 3 review (de773f5): `stone_brick_wall_001` regraded neutral (albedo saturation 0.03, mean 0.42); gravel and
  quarry_wall contrast-stretched to luma p1 0.25 / p99 0.78 (means and hue kept); Quarry `normalScale` 1.8 (ARENA_LOOK).
- Normals re-encoded q88 4:4:4, diffuse q82. Download Old Fort 1.56 MB, Quarry 2.06 MB (L4 ≤ 4); GPU 22.7 MB each (L3 ≤ 40).
- Tools (gitignored, on the network drive): `art-work/ff-arena/tools/{grade,sheet,stats}.py`; raw downloads in `ff-arena/raw/`.
- Step 5 (2026-12-12): Quarry floors now `rocks_ground_01` (Rob Tuytel, CC0, https://polyhaven.com/a/rocks_ground_01;
  stones ~5-15 cm, per the step-3 ruling) instead of `rocky_gravel` (removed from the image and credits). Graded to mean
  0.52, hue 35, saturation 0.13, then large-scale patches flattened (`tools/flatten.py`, periodic blur r40) so the repeat
  doesn't band at the game camera. Rendered floor std 0.08-0.09 at the game camera (Done ≥ 0.045), means 0.41/0.51/0.57
  (floorShade 0.56/0.8/1). Quarry download 2.13 MB (L4 ≤ 4), GPU 22.7 MB. Rock blocks, steps, lips and scatter are procedural
  meshes in `flintlockRock.ts` textured with `quarry_wall` (no new download); lips (lipShade 1.2) render 0.06-0.09
  lighter than the floor under them. Raw downloads in `ff-arena/raw5/`.

## Parked assets (in the private art image, not shown anywhere)

- `parked/fae-sorceress.glb` + `parked/game/fae-sorceress.glb` (moved from `characters/fae.glb` +
  `characters/game/fae.glb` in plan step 15b, 2026-12-10; outside `characters/`, so the asset gate skips it and the
  new fae can use the `fae` id): the Mixamo-clip "fae sorceress" (909b672). Removed from the
  Menagerie 2026-12-10: her hover clip is horizontal (Superman pose) and she has a mechanical arm. Owner: "we might
  be able to use this asset for something, but as is it's not usable". Possible reuse: a sci-fi/steampunk caster
  that floats upright (replace the horizontal Flying clip).
- `parked/werewolf-howling.glb` + `parked/game/werewolf-howling.glb` (moved from `characters/werewolf.glb` +
  `characters/game/werewolf.glb`, plan feedback-2026-12-11 "Werewolf redo" step 1): the straightened "Howling"
  werewolf on Mixamo clips. Removed from the Menagerie 2026-12-11. Owner (verbatim): "the werewolf has no redeeming
  qualities. it looks like it's been animated by a 4 year old on heroin with down syndrom. literally nothing about
  this makes sense". Credits stay marked "(parked, not shown)" while the files ship; `werewolf` stays on the gate's
  NEVER_ALLOW. Not for reuse: the redo starts from a new source (menagerie.md "Werewolf").

- `parked/vampire-albine.glb` + `parked/game/vampire-albine.glb` (moved from `characters/vampire-demon.glb` +
  `characters/game/vampire-demon.glb` in plan step 17Rb, 2026-12-11; the `vampire-demon` id is now the human vampire): the Albine Vampire build (17c-17e), a bat-beast
  in rags. Owner 2026-12-11: "this is terrible. its just a bat with human feet animations. i asked for a human with bat
  characteristics, not a bat with bad animations". Its wing mesh and 12 wing joints are reused on the new human
  vampire. Possible reuse of the rest: a bat-demon or gargoyle creature (not a vampire).

## Battle LODs (2026-12-14, Castle Squabble step 10)

Crowd games may ship a third level per character after full and game LOD: the **battle LOD**, 1 primitive,
1 material, one colour atlas <= 1024², weapon skinned into the mesh, no normal map. What separate materials used to
say goes in a per-vertex `_MASK` (x armour tier mask, y owner-colour paint, z metalness, w roughness), so tier and
team looks survive the merge. Rule: a battle LOD must look unchanged at the game's own zooms (A/B: <= 1 % of lit
pixels > 24/255) and move the same; it is never a chance to restyle. Showcase pages keep the game LOD.

## Backlog (owner's requests, in order received)

1. **Characters (Mixamo)**: archer (Erika, bow), sword-and-shield soldier (Paladin), armored knight (Knight
   Pelegrini), the Mutant, old-school gunman (Pirate), zombies (Zombiegirl, Skeletonzombie), old man in the hat
   (Ganfaul), orc (Warrok), vampire, necromancer (Nightshade). Textures included.
2. **Magic users**: wizards, warlocks, mages.
3. **Fae** (owner 2026-12-08/10): "fae is supposed to be closer to a wendigo than a sorceress. these are forest
   creatures in tune with nature." A bestial forest creature (bark, moss, antlers/branches), not a winged or flying
   human, not a wendigo recolour, no tech parts. It walks; all four clips (move, attack, hit, die) required.
   Brief: [menagerie.md](menagerie.md#fae-forest-beast) (plan step 15).
4. **Credits page** listing every asset source.
5. **Ice levels** (owner order 2026-12-07: ice terrain first, then ice monsters, then rebuild the ice maze from
   them): icy trees, ice as well drawn as the river/lake, snow, snow monsters (yeti, frost wolf);
   the player looks like they're ice skating on ice.
6. **Flying creatures**: ranged breath attacks (fire, frost); aerial hunters that only melee other flyers
   (hawk-like, but fantasy).
7. **Effects** section: arrows, fire, frost, water, oil, poison, plague, magic missile, laser, light beam,
   cloud of smoke, and more (be creative; many are already needed by the games).
8. **Siege props**: e.g. Castle Squabble's catapult needs a cart and a projectile.
11. **No placeholder monsters anywhere (owner, 2026-12-07):** every monster in every game (Tower Defense,
    the arcade games, Castle Squabble units...) must come from this art package (Menagerie beasts or Mixamo
    characters), never hand-built primitive shapes.
12. **Animation fidelity (owner feedback):** props must exist for what an animation does (the archer draws a real
    arrow; the wizard holds a staff and casts in a way a staff fits); walk/run pace comes from the clip's planted
    feet (no foot sliding). **Tools are held the way a worker holds them (owner 2026-12-19, Fang villagers):** the
    fingers close round the haft from the side the tool's weight pulls against (no haft running through the back of
    the fist), the cutting edge or striking face points at the work at contact, and in a one-handed work clip the
    off hand is palm-down on the work (steadying the carcass, the plank, the stone), never hanging palm-up. Two
    hands on a long haft each close on the haft itself, never one hand on the other's wrist.
16. **Every game gets real art, no temp graphics** (owner, 2026-12-07): landscapes for the recent arcade games and a
    finished art style for each; "the ice maze thing looks like a prototype". Audit every game, list each temp
    graphic, replace with art-package assets (terrain, props, characters via their game LOD).
17. **Sketchfab as a source** (owner): CC-BY / CC0 only, downloadable, original work (no rips of commercial games:
    Monster Hunter, Elder Scrolls, Black Myth uploads are out). Credits page lists each model. Dragons: "European
    Dragon" by ReginaCachoa (82f393a2e6c0, CC-BY, 42k faces; idle, sit, walk, run, fly) as both fire and ice dragon
    (own materials + breath effects). Downloads need the owner's Sketchfab API token (used inline, never stored).
15. **Fairies and fae** (owner, 2026-12-07: "dont forget about fairies and fae"; clarified 2026-12-08: fae are
    "forest creatures in tune with nature", "closer to a wendigo than a sorceress"): bestial forest fae (see item 3),
    plus a pirate (owner: "id like a pirate too"; the Gunslinger
    model is the Void Pirate, but a proper cutlass-and-tricorn pirate is still wanted).
13. **A real vampire** (owner 2026-12-10: "a demonic type of vampire with wings and human clothes. it should feel like
    it's part bat, and have wings that animate. doesn't have to fly, but i wouldn't mind if that was an option. this is a
    horror themed character, and so the art style needs to be dark. needs teeth, claws, maybe torn clothing, blood. it
    doesn't hold a weapon - it IS a weapon"; extra clips wanted for a future vampire mode; Bloodreaver stays).
    Brief: [menagerie.md](menagerie.md#vampire-demonic-part-bat) (plan step 17). **Redo 2026-12-11** (owner: "this is
    terrible. its just a bat with human feet animations. i asked for a human with bat characteristics, not a bat with
    bad animations"; "if you can't dress the vampire in people clothes, then you have missed the mark"): rebuilt on a
    dressed human, brief "Redo 17R" in menagerie.md (plan step 17R). And **dragons: fire and ice
    at least** (flying, breath attack, death). Mixamo has no dragons: find a realistic, animated source.
14. **Game budget (owner, 2026-12-07):** in play a monster is top-down, ~75x75 px; 100 on screen must hold >= 30 fps.
    So every character needs a game LOD: simplified mesh (~2-4k triangles), 256 px textures, baked animation texture +
    instancing (one draw call per monster type), plus a Menagerie crowd test (100 at game camera, fps counter).
10. **Pre-loader** on the matchmaker: every play session skips downloading the expensive assets and building
    shaders (warm the shared loki-console.com HTTP cache from the launcher; per-game shader warm-up).
9. **Tower Defense**: realistic monsters (giant spider = Grunt, black wolf = Runner, brown rat = Swarmling,
   grizzly = Brute; instanced crowd renderer prototyped), realistic towers (Stronghold).

18. **Ice monsters** (owner, 2026-12-07; before the ice maze): Arctic wolf (procedural wolf, arctic coat) is in.
    Candidates (CC-BY, original, static: rig with Mixamo's auto-rigger): "Frosty the frost giant" by olf94
    (bd57f8274b85), "Ice Golem" by caboose3d (f7370eebe4cf), "Wendigo" by DannyAg (28dea1b1f0eb).
    **Ice golem source (2026-12-11, plan 2026-12-08 step 14):** "Rune Golem Free" by Red_Ilya (CC-BY, 023b0543,
    T-posed, human proportions) re-surfaced as ice; caboose3d's golem and InaLaAtzu's "Ice Elemental" are hunched or
    knuckle-walking bodies (no Mixamo clips on them). Brief: [menagerie.md](menagerie.md#ice-golem-plan-2026-12-08-step-14-d5-x5).
    **Ice creatures (new, general):** ice reads as ice: glossy plates (roughness 0.08-0.25, a sun highlight), darker
    cold-blue seams, matte frost/snow with fine glints on upward faces, depth faked in the albedo (no transmission).
    Blue-white to blue-grey, never cyan/teal or glowing veins; only eyes may glow, dim. Ice parts are rigid: they bend
    only in the seams, never stretch. Rejected as rips:
    toro_ardido_modelos_3d uploads (Baldur's Gate, Black Desert, Diablo, League), "D&D Heroes (2003)", King's Raid.
    AI-generated (Meshy) uploads are out too. Done without tokens: Arctic wolf, Polar bear (coat added at build time by src/build/polarCoat.ts).
19. **Gunner + long guns** (owner, 2026-12-10: "i'd like a new asset: gunner. it should have fantasy clothing like a
    hood and leather armor and a blunderbus. i intend to use this to fire many different kinds of weapons for a new
    game mode in the future (sniper, machine gun, shotgun, grenade launcher, etc). pretty much anything you can think of
    that uses a long barrel gun"; mode inspired by Warcraft 3's Elimination Tournament, own brand name, not built yet).
    Plan 18 builds the Gunner + blunderbuss + the swap seam. Later, one art step each, black-powder fantasy:
    long musket with a brass spyglass (sniper; dakotakimble's blunderbuss is a candidate base), hand-cranked
    multi-barrel volley gun (machine gun), double-barrel coach gun (shotgun), stubby mortar-mouthed launcher (grenade
    launcher); each with its fire kind (`single`, `burst`, `spread`, `lob`) and, if a matching clip exists, its reload.
20. **Horror five** (owner, 2026-12-10: "please use your judgement to add a few more horror kind of characters. we
    already have a vampire, skeleton (requested), zombie, ghoul, necromancer.. we should have like 5ish more of these
    sort of things."): werewolf, mummy, flesh golem, scarecrow, wraith. Brief:
    [menagerie.md](menagerie.md#horror-five-werewolf-mummy-flesh-golem-scarecrow-wraith) (plan feedback-2026-12-10).
    New general rules: a new creature never reuses its nearest existing neighbour's walk or attack clip; a floating
    spectre floats upright with no legs and its hem never touches the floor except in `die`.
    Rule (2026-12-11, mummy rework): an attack's hands move toward the target; no clip that reads as a victory or
    celebration pose (single fist or arm overhead). A stiff undead (mummy, golem) rises without hand push-offs or
    athletic moves. Mummy Grasp/Rise rework: [menagerie.md](menagerie.md#mummy-mummy-mummy) (plan feedback-2026-12-11).
    Mummy row (live PASS 2026-12-11, build d899690e11d1): full 16,089 tris / 65 joints / 1.21 MB; game LOD 2,998 tris /
    22 joints (no fingers) / 0.30 MB. Crowd 100 game-LOD mummies, 4x throttle: 52-60 fps (47-50 low), animate 6.4/7.6
    ms, draw 8.7/11.1 ms, 102 calls, 301k tris; fae control same session 57-60 (49-56) fps, 5.9/7.0, 9.1/11.4 ms, 152
    calls, 308k. The absolute ms are over H9's 4/8 ms at 4x on this machine for both; the mummy matches the fae.
    **Final (step 13, 2026-12-12):** four shipped, werewolf skipped by the owner (2026-12-11). H9 gate numbers below are
    `node scripts/art-check.mjs --report` on the files whose sha256 match matchmaker-frontend/art.lock (live 90c4e4c368cd).

    | Creature | Full: tris / joints / mats / MB | Game LOD: tris / joints / MB | Crowd 100 game LOD, 4x throttle |
    |---|---|---|---|
    | Mummy | 16,089 / 65 / 1 / 1.21 | 2,998 / 22 / 0.30 | 52-60 fps, 102 calls, 301k tris (above) |
    | Scarecrow | 7,429 / 43 / 1 / 1.17 | 2,999 / 43 / 0.40 | not measured |
    | Flesh golem | 14,920 / 65 / 1 / 1.28 | 2,999 / 65 / 0.38 | not measured |
    | Wraith | 13,026 / 55 / 1 / 1.17 | 2,999 / 55 / 0.52 | not measured |

    All eight files pass F3/F4 with no ALLOW entry. Follow-up (perf, not look): the golem, wraith and scarecrow game
    LODs keep their full skeletons; the mummy at 65 joints ran 31-34 fps in the same crowd test and 57-60 at 22, and
    the ice golem went 34 -> 60 fps the same way. Prune them to ~22 joints (no fingers) before any of the three is
    used as a game unit, and measure with `?only=<id>`.

## Ice golem game LOD perf (2026-12-11, plan 2026-12-08 step 14e, CTO G1-G4)

- Game LOD `characters/game/ice-golem.glb`: 22 joints (the 30 finger joints dropped; no `_End` leaves), 2,699 tris,
  1 primitive, 256 px, 0.32 MB (was 52 joints / 0.41 MB). Finger vertices are baked in the attack raise's closed-fist
  pose, then weighted to the Hand (bind-pose fingers read as open splayed hands at the game camera). Clips: rotation
  tracks only plus Hips translation, no scale, no constant tracks, <= 30 keys/s. Full model unchanged (52 joints).
  Tool: `art-work/ig/tools/lodjoints.mjs` (in the golem's build.sh). art-check and `art-pose --motion` pass.
- Method: /crowd needs a golem-only roster, and routing model URLs to the golem keeps other creatures' procedural props
  (extra draw calls). So: a vite build of origin/main in a temp worktree with a local, uncommitted one-line edit
  (crowdScene roster = `?only=<id>`), served by vite preview; headless Chrome 158 --mute-audio, Apple M2, 4x CPU
  throttle, Crowd of 100 at the game camera (game LOD, shadows off), 3 s settle, 10 samples of CrowdStats.
- Results (min-max, median), load average 4.8 at the start (rose to 8.7 during the series):
  golem 22 joints: 60 fps, animate 3.3-4.5 (3.7) ms, draw 6.6-9.1 (8.0) ms, 101 calls, 270k tris; repeat at the end:
  60 fps, animate 2.2-4.6 (2.8), draw 4.4-8.4 (5.4). Old 52-joint LOD, same session: 26-35 (34) fps, animate
  8.0-11.0 (9.7), draw 16.0-20.0 (18.6). Mummy control: 59-60 fps, animate 4.3-4.8 (4.6), draw 9.4-10.2 (9.8).
  G3: fps, calls and tris pass; updateMs and renderMs pass on the median, single samples peak at 4.6 / 9.1 ms under
  load. The golem now costs less than the mummy.

## Frost giant tint perf (2026-12-11, plan 2026-12-08 step 12, verifier local)

- Build 1848299 (local, private art, headless Chrome 158, Apple M2, 4x CPU throttle, ~10 s): Crowd of 100, mixed roster
  with frost giants, game LOD, shadows off: 14-17 fps, 462-530 draw calls, 373-374k tris, animate 14.7-17.0 ms,
  draw 42.5-52.5 ms. Unthrottled: 59 fps, 469 calls. Console clean. The mixed-roster crowd was already below 30 fps
  at 4x before this step (6.1 fps, plan step 15 notes); the tint adds no textures or draw calls (cloned materials only).
