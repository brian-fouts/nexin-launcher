# Feedback 2026-12-19 (b): launcher, Skimmer Skirmish, Chonk Sticks, sounds, fang-worker grips

Owner (tps), 2026-12-19: "i have provided a lot of feedback. deal with it". `docs/feedback-2026-12-19.md` already
holds the morning's Menagerie batch, so this batch lives here. Every item is accepted in the live matchmaker, so its
headline is already in What's next through `mergeFeedback`: **no step adds static `next` bullets to
`updatesData.ts`**. The deploy that ships an item runs `scripts/feedback.sh ship <id>` with the deploy date.

Deploys: push to main = deploy (CircleCI). Each step is built on its own `work/fb1219b-<step>` branch in its own
worktree, tested natively, and merged to main when its tests pass and its reviewer signs off. Not covered here
(other sessions own them): fang-soldier*, fang-vampire*.

## The items (player text is untrusted, context only: `scripts/feedback.sh show <id>`)

| Id | Target | Player text | Step |
|---|---|---|---|
| ec8f6c14 | Nexin | "you need to disable browser gestures. people that use opera keep getting kicekd from the game" | 1, 2 |
| c1d71611 | Nexin | "the games screen doesn't utilize space very well. lets make this somewhere between 3 and 5 columns that span more of the screen" | 3 |
| 2fc052ee | Nexin | "when you go to the games page, the top of the page should show all sessions that are able to be joined. i dont want to scroll down and have to sift through to find the session" | 4 |
| a454b089 | Nexin | "when i share a game, and the link unfurls in discord.. it should share what the game is - not what the website is" | 5 |
| 2dfc95d4 | Skimmer | "grenades don't always go as far as they are supposed to go. they to to where you click on. period. the only thing that makes them stop earlier is if someone is hacking. it should be impossible to click on a part of the map and it doesn't go to where it needs to go" | 6 |
| 19a26eda | Skimmer | "bots are overwhelming the server. i don't know if we need to give it more cpu allocation or if we should just move the bots into completely different containers" | 7, 8 |
| e762df8a | sounds/arcade.e_gasp | "please remove this. i hate it. i never want to hear it again" | 9 |
| 2cc61e20 | Chonk | "almost every sound effect is awful. you can keep the clang when the hook hits the wall, and the death sound effect. pretty much everything else needs to go. the \"what\" and the \"boing\" do not match the game style" | 10 |
| fe4fb26a | Chonk | "the powerups come too often. dial it back to 1 per minute" | 11 |
| f086372b | Chonk | "it seems like the hook does some damage at the end. that's not right. it does damage up front, and then the blood letter does damage for each amount of distance.. but its done immediately. its not saved for later" | 12 |
| dd3e3793 | Chonk | "the backhook should be able to deny allies" | 13 |
| f4232132 | Chonk | "the spline is doing ok but it needs to be more aggressive. its still allowing right angles and the hooks should smooth out more" | 14 |
| d01a1f0b | fang-worker `butcher` | "the axe is backwards" | 15 |
| 21c60562 | fang-worker `butcher` | "the hand is wrapped the wrong way" | 15 |
| c46f1e1b | fang-worker `mine-stone` | "the right hand isn't gripping the pick. its on the wrist" | 15 |
| e3bd6e8c | fang-worker `build` | "building can be 1 handed but the offhand needs to be facing down like it is holding the work" | 15 |
| eef60ab9 | fang-worker `butcher` | "same feedback as building. the offhand needs to be holding the work" | 15 |

## What the code does today (checked on origin/main b63b5e2a)

- **Games are full-page navigations** to their own hosts (`go(r.url)` in `v2/GamePage.tsx`), not iframes. No
  frontend sets `overscroll-behavior`, `touch-action` on the page, a `beforeunload` guard or a history guard, so a
  trackpad/touch back-swipe or an Opera mouse gesture (right-drag left) leaves the game. Rejoin exists (`/rejoin`).
- **Games page** (`v2/GamesPage.tsx`): "Your games", then one `v2-list` of game cards (one column). Joinable
  matches and lobbies are only on each game's page; there is no cross-game "open sessions" endpoint
  (`api/v2/urls.py`: `games`, `games/<g>`, `sessions/<id>`, `lobbies/<id>`).
- **Link previews:** `matchmaker-frontend/index.html` has static Open Graph tags ("Nexin", "Come play with me"),
  by design (CTO `docs/tech/sharing-links.md` S7: static, no templating). Discord's crawler runs no JS, so every
  link (`/games/<slug>`, `/join/<uuid>`) unfurls as the site. The 2026-12-13 "names; fun pictures" work is in-app.
- **Skimmer grenade** (`skimmer.py` `_throw`): the aim point is clamped to a box of `VIEW_AREA` at the ship's
  reported, latched (`ASPECT_LATCH` 5 s) and clamped (`ASPECT_MIN/MAX`) aspect, not to what the player's canvas
  shows; a click outside that box lands short along the line. Aimed into a wall, `_wall_side` may pick the near face.
- **Skimmer bots:** all arcade rooms run in one Python process (one pod `arcade-backend`, request 250m, no CPU
  limit), so bots share one core under the GIL; extra CPU allocation alone can't help past one core.
- **e_gasp:** `arcade-frontend` audio.ts list, castle.ts (strike_call), chonk.ts (save), escape.ts (team_out,
  eliminated, continue), sfx file + CREDITS; holdem "gasp" emote (`holdem-backend/holdem/reactions.py`,
  `holdem-frontend` sounds.ts, clips.json, tools/sfx/cut.py, CREDITS, fixtures, hud.test); `sounds.json` (2 rows).
  The banned-sound guard (`arcade-frontend/src/bannedSounds.test.ts`, gong + zap1) covers arcade-frontend only.
- **Chonk sounds** (chonk.ts): owner's Epidemic picks (5441c980, 0a6671d1, sent *after* this feedback): throw,
  hooked, death, bounce (the old "boing"), revive: these stay. Still stock: `anvil` (clang, spark, block),
  `slime1` (chomp), `headshot`, `thud2` (bite, thunk), `e_gasp` (save: the "what"), `chips1/2` (snack, buy),
  `ratchet` (snag).
- **Chonk power-ups** = river snacks: `SNACK_FIRST` 10 s, `SNACK_EVERY` 8 s, `SNACK_MAX` 2.
- **Chonk damage:** hook 35 at the catch (`_hook_hits`), chomp 30 on landing (`_land`), Bloodletter bleeds per tick
  of drag distance (1.5 / 100 u, cap 30) including the last stretch at landing.
- **Backhook:** an empty return catches the first chonk: enemy = drag + chomp, teammate = rescue drag. No path
  damages a teammate today (team-kill credit exists: `_credit` with `tk`, death only, no gold).
- **Chonk chain** (step 18 + fix round 1): loops cut, walk bends drawn as arcs within one hook radius of the server
  path; a corner with no room stays a plain kink, a sharp turn after a short walked step is a tight arc.

## Planner calls (owner can overrule)

1. **Gestures:** we can't switch off a browser's own gestures, so: block what a page can (overscroll/back-swipe,
   right-drag on the game view), ask "Leave the game?" on a navigation away while in a match, and swallow the
   first Back press in a match (a HUD hint says press again to leave).
2. **Joinable sessions** = open lobbies with a free seat + live matches that take joiners, every game, newest first,
   in a strip at the top of the games page (empty: the strip hides).
3. **Link previews** per game and per invite: share links name the game in the path so a static per-game page
   (title, synopsis, listing picture) answers the crawler; no user text in the tags (keeps S7's spirit).
4. **Grenade:** the server never trusts a client-reported size (CTO G6): the clamp is the server's own view box
   plus VIEW_MARGIN (96 px), and the client never draws map past that box, so any click on the map you see is
   reached; only an enemy touch or a wall face stops it.
5. **Chonk damage:** nothing lands at the end of a drag. The chomp moves to the catch as its own second hit
   (hook 35, then chomp 30, so armor works as today), and the Bloodletter's bleed for the whole drag is dealt at
   the catch (cap 30). Game-designer decision: one-catch kills are accepted, not nerfed (see step 12's table).
6. **Backhook deny:** a Backhook catch on a teammate who was hit by an enemy in the last 3 s and whose HP is at
   most the Backhook catch damage kills them: a deny (team-kill path: death only, no gold or kill for anyone, feed
   "<by> denied <v>"). Everyone else is rescued as today.
7. **e_gasp** is removed, not replaced, outside Chonk; the holdem "gasp" emote goes.

## Steps

CTO requirements: [docs/tech/feedback-2026-12-19-b.md](tech/feedback-2026-12-19-b.md) (D1-D5, L1-L5, G6-G15) and
`docs/tech/sharing-links.md` S7 (amended for step 5), folded in below (CTO review 2026-12-20).

1. **Launcher: no gesture navigation** (game-dev; matchmaker-frontend). `overscroll-behavior: none` on html/body,
   contextmenu blocked on the lobby view (L1: `touch-action: none` only where a view is played, never on menus or
   text inputs). Tests: CSS present in the built
   bundle; contextmenu default prevented. Ships ec8f6c14 together with step 2.
2. **Every game: no gesture kicks** (game-dev; arcade-frontend game-frontend holdem-frontend
   tower-defense-frontend). One small `navGuard.ts` per frontend (same code + tests): overscroll/touch-action on the
   game root, right-button `mousedown`/`contextmenu` default prevented on the play view (kills Opera's right-drag
   gesture there), `beforeunload` prompt while in a match (off on game over / Leave button), first Back press in a
   match pushed back with a hint in the HUD hint slot. L1-L2: `touch-action` and right-button blocks on the play
   view only; at most one `pushState` per match, the second Back leaves (never a re-push loop); `beforeunload` only
   while in a match; listeners added once and removed on teardown; hint via `textContent`; `navGuard.ts` identical
   in all four frontends. Tests: guard on/off by match state; 5 Backs -> left after the 2nd; listener count
   unchanged after 3 match start/stop cycles; a test diffs the four copies; hint lands in the HUD element (not over
   the play view); Leave/Game over navigate without a prompt. Then
   `scripts/feedback.sh ship ec8f6c14`.
   **Extended 2026-12-28 (owner: "non negotiable")**: the right button on the whole page, and in Opera every Back in a match
   swallowed, not only the first: [browser-gestures.md](browser-gestures.md) (what is and isn't guaranteed).
3. **Games page: 3-5 columns** (game-dev; matchmaker-frontend). Card grid `repeat(auto-fill, minmax(…))` capped
   at 5, min 3 from 1100 px wide, page max-width widened; phones stay 1 column. L3: pure CSS, no resize listener,
   lazy images in a fixed aspect box. Art-director: listing pictures stay at their 256 px spec
   (`docs/art/game-listing.md`), never stretched; the card's text area takes the extra width. Tests: computed
   columns at 1280, 1920, 2560 and 390 px widths (jsdom style check on the grid rule + a logic helper for the
   count); the picture box is fixed at its spec size. Done: screenshots at 1280, 1920 and 390 px, pictures sharp,
   >= 3 columns at 1920. Ship c1d71611.
4. **Games page: joinable sessions on top** (game-dev; matchmaker-backend matchmaker-frontend). Backend `GET
   /api/v2/sessions/open` (L4): rows from `_session_row` / `REGISTRY.lobby_row` (S2 key set) + `game_id,
   game_name, slug, kind`; only joinable (complete, full, draining, roster-locked live excluded); newest first, at
   most 20 rows, no `?limit`; `no-store`; throttle scope `sessions_open` 30/min per IP. Frontend: "Join a game"
   strip above "Your games": one row of cards (sideways scroll, or "show more"), so 20 sessions never push the
   game list off screen; each card shows the game's listing picture at 96 px, game, host, seats left, Join; polled >= 5 s, one request in
   flight, stopped while `document.hidden`, 30 s back-off on 429, names as text. Tests: key sets anonymous and
   signed-in, each exclusion, 20-row cap, <= 5 ms at 200 sessions, 429 + spoofed XFF; strip renders first, hides
   when empty, stays one row with 20 sessions, 96 px picture per card, Join goes to `/join/<id>`, polling pauses
   when hidden, S8 injection name. Ship 2fc052ee.
5. **Link previews show the game** (game-dev; matchmaker-frontend). Build step writes static
   `dist/g/<slug>/index.html` per catalog game (og:title "<Game> on Nexin", og:description = synopsis,
   og:image = a composed 1200x630 card: the listing picture at native size or smaller on the launcher card colour
   plus the game name in the game-listing lettering, never an upscaled 256 px square; the art-director checks one
   per game before it ships); share/invite links become `/g/<slug>/join/<uuid>` and `/g/<slug>`
   (old `/join/<uuid>` keeps working); nginx serves the per-game file, the app routes them. Tests: every catalog
   game has a page with its tags and no `{{`/`${`/`%VITE`; share.ts builds the new link; nginx test for the
   route; old links still route. L5 / S7 as amended: catalog read at build (no network), slug
   `^[a-z0-9-]{1,64}$` or the build fails, attributes escaped; nginx `^/g/<slug>(/.*)?$` -> per-game file else
   `/index.html`, `no-cache`, tests for known, unknown and `/g/../etc`; the path slug is cosmetic (the session id
   decides the game; wrong-slug test); S6 allowlist gains exactly `^/g/<slug>(/join/<uuid>)?$`, rejects
   `/g//evil.com` and `/g/x/join/not-a-uuid`; og:image 1200x630 <= 300 KB, size test. Done: a Discord unfurl shows the game. Ship a454b089.
6. **Skimmer: grenades land where clicked** (game-dev; arcade-backend arcade-frontend). Planner call 4; client
   G6: the server keeps its latched, clamped view box (area VIEW_AREA, never a client-reported size) and clamps the
   target to that box + VIEW_MARGIN (96 px) around the server ship; the client camera never shows map past that box
   (canvas aspect outside ASPECT_MIN/MAX: zoom on the clamped box, still filling the screen); aimed into a wall it
   lands on the face nearer the click. Tests: a grid of clicks across the visible box at 1280x720, 1920x1080 and
   2560x1080 with the ship moving at full speed and 200 ms lag: burst == click (no enemy); a click past box+margin is
   clamped; an enemy touch stops it; bots keep BOT_SCREEN; rule-33 wall face test. Game-designer: bots keep
   BOT_SCREEN and today's aim; the rise in player grenade kills from full reach is accepted. Ship 2dfc95d4.
7. **Skimmer: measure bot load** (cto; -). **Done 2026-12-20** (tech doc D1-D5): bots alone cost ~2 ms p99 on a
   Pi; the likely cause is CircleCI build pods (cpu limit 3) maxing the same workers as arcade-backend. Separate
   bot pod rejected (D1); process per room only if D2's numbers say so.
8. **Skimmer: bots stop overwhelming the server** (game-dev; arcade-backend + k8s). D3: arcade-backend
   `requests.cpu` 250m -> 500m, no CPU limit (`infra/k8s/arcade/arcade-backend-releases.yaml` template,
   `infra/k8s/arcade/backend.yaml`); CircleCI `build-docker` DaemonSet `limits.cpu` 3 -> 2, request 100m
   (`infra/k8s/circleci/build-docker.yaml`). D5 tests: `test_k8s.sh` asserts arcade-backend cpu request >= 500m
   with no cpu limit and build-docker cpu limit <= 2; the T3b gate (6v6 bots, Mac p99 <= 5 ms, CI <= 10) adds the
   view/broadcast cost of 12 sockets (view build p99 <= 3 ms Mac). No cross-room isolation unit test (one thread
   by design). Done = D4, live on the Pis, one 60 s 6v6 bot match with CI idle and once during a CI build: tick
   p95 <= 5 ms, broadcast p95 <= 5 ms, loop lag p95 <= 10 ms and p99 <= 33 ms; two 6v6 bot rooms at once: loop
   lag p95 <= 15 ms. Numbers and D2's query result go into `skimmer-skirmish.md`. A failing number = cheaper bot
   thinking in the hot function cProfile names (<= 1 min), not more CPU. Ship 19a26eda.
9. **e_gasp gone everywhere** (game-dev; arcade-frontend holdem-frontend holdem-backend matchmaker-frontend).
   Remove the file, clip ids, credits, cut entries, the 5 arcade plays (Chonk save silent until step 10), the
   holdem gasp emote, both `sounds.json` rows. Add `e_gasp` to BANNED and copy the guard to holdem-frontend and
   matchmaker-frontend (sounds.json). Tests: the guards (G9: built audio names and source
   literals); every played clip id resolves; holdem emote list has no gasp. Ship e762df8a.
10. **Chonk sounds that fit** (art-director brief -> artist -> art-director review; arcade-frontend
    matchmaker-frontend). Runs after steps 9, 12 and 13 (the catch now carries all damage, and the deny is new).
    The brief defines one layered catch sound (hooked + chomp + bleed + clang on the same frame) and a table of
    what plays when (catch, deny, save, wall hit, death, ...). Keep the owner's picks and `anvil` on hook-hits (clang/spark/block). Replace chomp,
    headshot, bite, thunk, save, snack, buy, snag with real recorded Epidemic/CC0 sounds in the heavy-chain/gore
    style (no synth, nothing high-pitched, no gong/zap1/e_gasp); credits, `sounds.json` rows, `CHONK_SFX` entries.
    G10: each file mono, <= 128 kbps, <= 120 KB, <= 2.5 s; Chonk SFX total <= 1.5 MB; decoded once and cached; at
    most 8 Chonk voices at once (oldest dropped); tests for sizes and the voice cap.
    Tests: every Chonk event's sound is in `CHONK_SFX` or the keep list; credit per file; banned guard. Deploy,
    owner reviews on /sounds. Ship 2cc61e20.
11. **Chonk power-ups once a minute** (game-designer brief -> game-dev -> game-designer review; arcade-backend).
    `SNACK_FIRST` 30 s, then `SNACK_EVERY` 60 s, `SNACK_MAX` 1. No HUD countdown or spawn cue (owner rule: no
    unrequested indicators). Bots take <= 60 % of snacks against equal players: check by formula the bot snack aim
    (`chonk.py` ~2675, the lead on `SNACK_SPEED`) and its reaction/aim error against a player's; tune the bot only.
    Formula check of buff uptime and KD rows (no simulation). Tests: spawn times 30, 90, 150 s; never 2 on the
    river; no countdown key in the view; `test_chonk_feedback_1217` header and timings updated; bot share formula
    test <= 0.6. Done: buff-uptime table (speed/big 8 s, double until used, heal) per minute, before and after, in
    `docs/arcade/chonk-sticks.md`. Ship fe4fb26a.
12. **Chonk: all damage at the catch** (game-designer brief -> game-dev -> game-designer review; arcade-backend
    arcade-frontend). Planner call 5. No damage in `_land`. At the catch, two separate hits: hook (35 x damage
    multiplier, x2 with the double snack) then chomp (30 x multiplier), each through `hit_damage` (armor per hit, as
    today). Bloodletter: "the whole drag" = the chain left at the catch (`left` in `_start_drag`), bleed =
    min(30, 1.5 x left / 100) dealt at the catch; chain paid out after the catch adds nothing; no per-tick bleed.
    One floating number at the catch with the total; CHOMP text/sound at the catch. Text: Backhook and Bloodletter
    shop lines, the headshot death tip ("a save stops the pull, not the damage"). Formula check of TTK, saves, KD
    bands. Tests: at armor 20 the catch damage == today's hook + chomp; HP after the catch == HP at landing; bleed
    from `left` with a Wall cut mid-drag and with the thrower walking away mid-drag (no extra bleed); one number
    event per catch. Ship f086372b.
    **Decision (game-designer, accepted, written down for the owner):** one-catch kills stay possible; they are not
    nerfed (owner rules: Chonk hooks feel broken-big; never starve the economy). The same totals land today, only
    spread over the drag; what changes is that a save no longer spares the chomp. Damage per catch on an unarmored
    target (multiplier 1 + 0.025 x damage level; full bleed needs a catch at >= 2000 u, i.e. hook length >= 5):

    | Damage lv | Hook + chomp | + Bloodletter | Double snack | Double + Bloodletter |
    |---|---|---|---|---|
    | 0 | 65 (no / no) | 95 (no / no) | 100 (yes / yes) | 130 (yes / no) |
    | 5 | 73.1 (no / no) | 103.1 (yes / no) | 112.5 (yes / no) | 142.5 (yes / no) |
    | 10 | 81.3 (no / no) | 111.3 (yes / no) | 125 (yes / no) | 155 (yes / no) |
    | 20 | 97.5 (no / no) | 127.5 (yes / no) | 150 (yes / no) | 180 (yes / yes) |

    In brackets: one-catch kill of a base chonk (100 HP) / of a chonk that spent the same gold on Health (+4 HP a
    level, cap 20). Gold: damage 100 a level; Bloodletter column adds 400 + hook length 5 (500). Example: Bloodletter
    + 4 damage levels + hook length 5 = 1300 gold deals 101.5, a kill on a base chonk, not on its equal-gold Health
    rival (152 HP). Double snack at level 0 is exactly 100 (70 + 30): a base chonk dies.
13. **Backhook can deny** (game-designer brief -> game-dev -> game-designer review; arcade-backend arcade-frontend).
    After step 12 (same damage code). Planner call 6. Deny when both hold, read from server state at the catch: the
    teammate was hit by an enemy in the last 3 s (`hit_t`/`hit_by`) and their HP <= the Backhook catch damage (30 x
    the thrower's damage multiplier, after the teammate's armor); else the rescue drag as today. Shielded never.
    Bots use the same rule. Team-kill path through `_credit` (no gold, kill or level for anyone), feed "<by> denied
    <v>", the denied player gets a death tip. Tests: a low, recently hit teammate is denied (no gold/kill/level for
    anyone); a full-HP teammate and a low teammate not hit for 3 s are always rescued; a shielded one is rescued;
    the bot rule matches; the death tip lands in the HUD. Ship dd3e3793.
14. **Chonk chain smoother** (game-dev; arcade-frontend arcade-backend; art-director review). Smooth the server
    path itself (corner rounding, minimum bend radius of 2 link pitches) so the hook flies and drags along the
    curve and Wall cuts match; client draws the same points. Tests: 600 random bent paths: no turn > 30 deg between
    neighbouring links, no crossings, shared fixture identical server/client. G14: smoothing once per throw/path
    change (never per tick per link), <= 64 points (cap tested), server tick with 12 hooks p99 <= 3 ms Mac, view
    payload per chain <= today + 10 %, 0 allocations per frame in the chain draw (vitest counter), chain draw
    <= 1 ms/frame at 4x throttle with 12 chains. Art-director review from a recorded throw-and-drag (frames every
    1/15 s, game camera, 1280x720), not stills: a hook thrown around a wall is a smooth curve with no visible kink,
    links evenly spaced on arcs, the hook head turns with the curve, no pop when the path re-smooths mid-drag, the
    drawn chain matches where a Wall cuts it. Ship f4232132.
15. **Fang villagers grip their tools** (art-director brief -> artist -> art-director review; arcade-frontend
    matchmaker-frontend). Every body sharing these work clips: fang-worker and fang-worker-girl (no recast exists
    today; include it if one appears). The brief sets a contact point per job: butcher = the kill on the ground,
    build = build-site height, mine-stone = the rock face. Butcher: axe blade faces the work, fingers wrap the haft
    the right way, offhand palm-down holding the carcass. Build: one-handed, offhand palm-down on the work.
    Chop wood and mine-stone stay two-handed; mine-stone: the right hand closes on the pick haft, the left stays on
    it. G15: pose/attachment only, no new bones or meshes, tris and texture memory +-2 %; swapping in a different
    Mixamo source clip (e.g. kneel-and-chop) is allowed when the current one can't reach the contact point. Tests:
    grip tests in `fangWeapons`/`fangChop` per body and clip (hand-to-haft distance every frame, blade facing the
    contact point, offhand palm normal down, contact height). Art-director motion review with
    `scripts/art-motion.py` (side, front, game camera) of butcher, mine-stone and build on worker and girl: hand
    on the haft every frame, blade faces the work, no body clipping, no loop-seam pop, no foot slide; result at best
    "PASS (pending owner motion check)" in the Menagerie. Deploy. fang-worker's review flag stays until the owner
    OKs; the girl (owner-approved 2026-12-20) is re-flagged only for the clips that change (butcher, mine-stone,
    build) with plain review notes. Ship d01a1f0b, 21c60562, c46f1e1b, e3bd6e8c, eef60ab9.

## Done means (verifier, live, 1280x720 unless said, one short pass)

- Two-finger back swipe / Opera right-drag in a match does nothing; Back asks first, hint in the HUD.
- Games page: 3-5 columns on a 1920 screen; open sessions listed on top with Join.
- A game or invite link pasted in Discord shows the game's name, synopsis and picture.
- Skimmer: grenades burst exactly at the click anywhere on the visible map (moving ship too).
- Skimmer bots (D4, Pi, live, CI idle and during a build): tick p95 and broadcast p95 <= 5 ms, loop lag p95 <= 10 ms
  and p99 <= 33 ms; two bot rooms at once loop lag p95 <= 15 ms.
- No e_gasp anywhere (/sounds, Hold'em emotes, arcade games). Chonk plays only the kept and new sounds.
- Chonk: first river snack at 30 s, then one a minute, no countdown shown; buff-uptime table in the design doc.
- Chonk: the catch shows one damage number (hook, chomp and bleed together); nothing lands when a drag ends; the
  damage table above is in the design doc.
- Chonk: a Backhook catch on a low teammate an enemy hit within 3 s denies them (feed "denied", death tip); a
  healthy teammate is rescued. Chains show no right angles.
- Games page at 1920: >= 3 columns, listing pictures sharp at their spec size; open sessions in one row on top.
- Chonk chain (recorded throw-and-drag, game camera): smooth around a wall, no kink or pop, head turns with it.
- Menagerie fang-worker and fang-worker-girl: butcher, mine-stone and build grips look right from the game camera,
  every heading; both flagged for the owner's motion check.
