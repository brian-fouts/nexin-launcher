# Sounds page (matchmaker spec §16): technical requirements

CTO, mode=plan, 2026-12-19, against origin/main e6f8b50b. Each item is checked PASS/FAIL in review.

Measured on origin/main: 144 mp3s (arcade 68 / 894 KB, tower-defense 41 / 579 KB, holdem 34 / 573 KB,
matchmaker 1 / 9 KB), largest file 48 KB, ~2.0 MB in all. Game hosts serve `/sfx/` with
`Cache-Control: public, max-age=3600`; only arcade sends `Access-Control-Allow-Origin` for the launcher.

## Audio loading (S1-S6)
- S1. Nothing is fetched on page load: no `<audio>` per row, no `preload`, no `new Audio()` for the list, no
  fetch/decode loop. Opening /sounds makes 0 requests to `/sfx/` (network panel / `Sounds.test.tsx` asserts no src set
  before the first play).
- S2. One shared `<audio preload="none">` element; play sets its `src` and calls `play()`; a second play pauses the
  first (`pause()`, then new src). Ending, stopping or leaving the page (unmount) pauses and clears `src`
  (`removeAttribute('src'); load()`), so no download keeps running.
- S3. No Web Audio and no `fetch()` of sound files: a plain media element needs no CORS, Web Audio decode of
  towerdefense/holdem files would fail (they send no ACAO). No `crossorigin` attribute on the element.
- S4. A failed load (`error` event or rejected `play()` promise) shows "Could not load" in that row only; no
  unhandled promise rejection in the console (autoplay `NotAllowedError` included).
- S5. `soundUrl` maps each host correctly in dev too: `gameOrigin` falls back to port 5300 (arcade) for every game,
  which is wrong for towerdefense and holdem. Add a per-host dev port map (read the real ports from each
  frontend's vite config / docker-compose) with one test per host, live and local.
- S6. Cache: game hosts cache `/sfx/` for 1 h. `soundUrl` appends `?v=<first 8 hex of sha256 of the file>` taken
  from the catalogue (`hash` field), and `test_sounds_catalog.mjs` fails when a hash does not match its file, so a
  replaced sound is heard on the next play in the browser. CloudFront edge may still serve the old bytes up to 1 h
  if its cache key ignores the query string: the verifier checks this once on the first replaced sound; not a gate.

## Bundle and frame budget (B1-B4)
- B1. `Sounds` is a `lazy()` route chunk like Menagerie/Crowd; the main launcher bundle grows by < 1 KB gzip.
- B2. `soundsLogic.ts` (~144 entries) adds <= 12 KB gzip to the Sounds chunk; no mp3 is imported into the bundle
  and no sfx file is copied into matchmaker-frontend (the existing `harpy_shriek` copy stays the only one).
- B3. DOM page, no render loop: first render of /sounds <= 50 ms scripting on the dev laptop (<= 200 ms at 4x CPU
  throttle); play/stop click handler <= 2 ms. Rows are plain elements, no per-row timers or intervals.
- B4. Pod resources unchanged: no new container, image size of matchmaker-frontend grows by < 50 KB.

## Catalogue check (C1-C4)
- C1. `scripts/tests/test_sounds_catalog.mjs` runs on node with no Docker, no network, no npm deps, < 2 s; exits non-zero
  with a list of every mismatch (not just the first).
- C2. Checks: every mp3 on disk is in `SOUNDS` and every entry's file exists; arcade `FILES` all listed; each file
  named in its folder's `CREDITS.txt`; `harpy_shriek` byte-identical; ids unique; S6 hash matches; every `replace` has a
  non-empty reason; every `games` entry is a known game name.
- C3. `deploy.sh` runs it before taking the lock for the four frontends (deploy lock stays ~5 min max); `test_deploy.sh`
  has a case where a failing check stops the deploy.
- C4. Reading `soundsLogic.ts` from node must not need a TS build step: either keep the data in a `.json` the TS
  module imports, or parse it with a fixed regex that the test itself covers. Pick one in step 3 and say which.

## Backend and migration (M1-M5)
- M1. New migration (next number after the latest on main) removes and re-adds `api_feedback_art_page_valid` with
  `sounds` added; widening only, no data change, reversible (reverse fails cleanly only if `sounds` rows exist; document it).
- M2. `manage.py makemigrations --check --dry-run` clean; the constraint tuple comes from `FEEDBACK_ART_PAGES` so model
  and migration cannot drift (test: constraint text in migration == model tuple).
- M3. Deploy order: matchmaker-backend (step 2) is live before matchmaker-frontend (step 4); a `sounds` feedback before
  that would 400. Migration runs in the existing init/entry migrate, no manual step; pg_dump backup exists from the
  last 24 h before deploy (deployer confirms).
- M4. Art feedback for `sounds` keeps the existing auth, rate limit and length caps; the sound id goes in `art_item`
  (validated by `ART_ITEM` regex `[a-z0-9][a-z0-9._:-]{0,63}`, no `..`, so it is URL-safe in `/sounds?sound=<id>`);
  `art_view` stays free for the view, capped at 160; the 400 for an unknown page does not echo internal detail.
- M5. Tests: `sounds` accepted, unknown page 400, unauthenticated 401/403, `feedback` command link `/sounds?sound=<id>`.

## Security (X1-X3)
- X1. `?sound=<id>` deep link: only ids found in `SOUNDS` are used; never put into a URL or HTML unescaped.
- X2. Sound URLs only ever point at the three fixed game hosts (no host taken from the query or data at runtime).
- X3. No new endpoints, no new CORS headers, no new dependencies.
