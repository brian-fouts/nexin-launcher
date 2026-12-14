# Game listing pictures (CTO requirements)

Plan: `docs/matchmaker-spec.md` §11 (owner 2026-12-13). Scope: matchmaker-frontend `src/v2/GamesPage.tsx`, a new
`src/v2/listingArt.ts`, `.v2-card` CSS, the committed pictures, and the offline bake tool `tools/listing-bake/`.

Facts checked (2026-12-13, origin/main 8fc7c53b):
- `matchmaker-frontend/.gitignore` ignores `public/art/` (private art, filled at image build from the art image,
  `Dockerfile` `COPY --from=art /art/ ./public/art/`). The plan's `public/art/listing/` would never reach git, and
  `deploy.sh` builds origin/main: the pictures would be missing in production. They must live elsewhere (L1).
- nginx serves only `/assets/` with `immutable` cache; everything else under `location /` has no Cache-Control and a
  missing file falls back to `index.html` with **200** (a broken `<img>`, cacheable). Vite-imported files land in
  `/assets/<name>-<hash>.webp` and get the safe path for free.
- `GamesPage` is in the main (eager) chunk and re-renders every 3 s (`REFRESH_MS`); the list comes from the API, so
  the map key is the server-reported `name`.

## Assets, caching, bundle

- **L1 Location and cache-busting.** Pictures are committed under `matchmaker-frontend/src/v2/listing/<slug>.webp` and
  `import`ed in `listingArt.ts` (Vite emits `/assets/<slug>-<hash>.webp`, served `immutable`; a regraded picture gets
  a new hash, never served stale). Nothing under `public/art/`. No manual `?v=` strings.
- **L2 Format and size.** WebP, 256x256, sRGB, quality chosen per picture so each is <= 40 KB; whole set <= 400 KB
  (target ~25 KB average). No alpha unless the picture needs it. Metadata stripped (no EXIF/XMP/ICC beyond sRGB:
  no local paths, user names, tool versions). Test (`listingArt.test.ts`): every mapped file exists, RIFF/WEBP header,
  256x256 (read VP8/VP8L/VP8X header, no new dependency), <= 40 KB, sum <= 400 KB, no `EXIF`/`XMP ` chunk.
- **L3 Only flat renders in git.** No GLB/FBX, Mixamo files, source PNG/EXR, or intermediate bakes committed. The bake
  tool reads private models from where they already live (arcade-frontend dev server or `public/art` of the
  developer's checkout) and writes only the final `.webp`; it never copies private models into any tracked path.
  Test: `git ls-files matchmaker-frontend/tools/listing-bake` holds only code and spec JSON.
- **L4 Bundle.** No new runtime npm/pip dependencies (bake tool deps stay dev-only or in the tool's own Python env,
  pinned). `listingArt.ts` imports only the `.webp` files: no three.js, no game modules, nothing from `tools/`.
  Main chunk JS growth <= 1.5 KB gzip (compare `vite build` before/after). The bake tool's `index.html` is not a
  build input (`dist/` contains no `listing-bake`). Each picture is > 4 KB, so none is base64-inlined into JS; if
  one is smaller, set `build.assetsInlineLimit` to keep it a file (no image bytes in the JS bundle).
- **L5 Lazy loading and request count.** `<img loading="lazy" decoding="async" width="128" height="128">` (attributes
  set, not only CSS). The first 4 cards may be eager (above the fold). One request per picture per page load: the
  3 s poll must not remount the `<img>` (key by `game_id`, stable `src`); check DevTools Network over 10 s on `/`.
- **L6 No layout shift.** The slot is a fixed box (`width`/`height` + CSS `aspect-ratio: 1`, 96 px at <= 480 px
  viewport, 128 px above) reserved before the image loads; CLS from the list <= 0.01 (Performance panel or a
  `PerformanceObserver('layout-shift')` check). On load error the slot stays (image hidden, no broken-image icon).
  Unmapped games get no slot (per plan). At 360 px wide the card does not overflow horizontally.
- **L7 Credits and licence.** Every new source (ice skates, chain, card faces, font, any texture or model not already
  credited) is CC0 or CC-BY with credit in `src/pages/creditsData.ts` (author, licence, URL), and the existing
  `creditsData.test.ts` stays green. Mixamo-derived pictures: flat renders only (Adobe allows rendered output; raw
  files never shipped). Fonts for HEADSHOT / ALL IN: OFL or CC0, baked into the picture, no web-font request. A
  `CREDITS.txt` in `src/v2/listing/` maps each picture to its sources.

## Security

- **S1 Static mapping only.** `listingArt.ts` is a compile-time map; the image `src` and `alt` never come from API data
  or URL parameters. Names from the API are used only as lookup keys (exact match, no regex/prefix). Test: an API
  game named `<img src=x onerror=alert(1)>` renders as text with no picture.
- **S2 No new endpoints, headers or CSP loosening.** Images are same-origin; no `blob:`/`data:` image sources needed.

## Performance (runtime and bake)

- **P1 Page cost.** Decoding 12 pictures of 256x256 is < 5 ms total on a mid-range laptop; the poll re-render costs no
  image work (L5). No effect on any game's frame budget (launcher page only).
- **P2 Pods.** No new pods; matchmaker-frontend image grows by < 1 MB; requests/limits unchanged.
- **P3 Bake tool.** Runs natively (not in Docker, no `scripts/queue.sh` needed), headless Chrome with `--mute-audio`,
  one picture <= 30 s; fixed camera/light seed so a rebake is reproducible (same inputs -> same framing).

## Changes for the planner

1. Replace `public/art/listing/` with `src/v2/listing/` + Vite imports everywhere in §11 (defaults, step 2 test,
   steps 3-6). Reason: `public/art/` is gitignored private art; pictures would not deploy (L1).
2. Step 2 tests: add header/size/sum/metadata checks (L2), the hostile-name test (S1), the eager-first-4/lazy-rest
   attribute check and error-keeps-slot (L5, L6); drop "file exists in public/art/listing".
3. Step 3: bake tool must not copy private models into tracked paths; add the `git ls-files` check (L3); bake
   reads arcade models from the arcade dev server/checkout.
4. Verifier "Done means": add CLS <= 0.01, one request per picture over 10 s of polling, no overflow at 360 px,
   main chunk growth <= 1.5 KB gzip, set <= 400 KB.
5. Step 4/5: font credit (L7) and `CREDITS.txt` per picture.

## Ice Shenanigans picture swap (plan `docs/art/ice-shenanigans-icon.md` "Build plan", 2026-12-14)

Same slot, same file path, so L1-L7, S1, S2, P1-P3 apply unchanged. Current set: 12 pictures, 169 KB total
(ice-shenanigans 8.6 KB), so the swap stays well under the 400 KB set limit. Extra checks:

- **I1 Size.** Step 1 (danger-skates): 256x256 WebP <= 30 KB (lossy q ~80, `-metadata none`); step 3 (render)
  <= 40 KB (L2). Set sum stays <= 400 KB (test).
- **I2 Clean source conversion.** The AI-generated JPEG may carry C2PA/JUMBF, XMP or a non-sRGB (Display P3) ICC
  profile: convert to sRGB first, then write WebP with no `ICCP`, `EXIF` or `XMP ` chunk (add `ICCP` to the
  `listingArt.test.ts` forbidden-chunk list if not already there).
- **I3 Private sources stay private.** Add `artstyle/` to the root `.gitignore` (the starfish poster is
  copyrighted; a `git add -A` in the shared tree must not pick it up). `git ls-files artstyle` empty (test or
  verifier check). The goblin model is read in place by `tools/listing-bake`, never copied (L3).
- **I4 Bake.** Step 3 bake runs natively, headless Chrome `--mute-audio`, <= 30 s, fixed seed (P3); 1024 px
  render downscaled (Lanczos) to 256 px; only the final `.webp` and spec JSON are committed.
- **I5 Revert.** If the owner picks danger-skates, restore it with `git revert` of the step 3 picture commit (or
  `git checkout <sha> -- <path>`), never by re-exporting from `artstyle/`.
