# Sharing: game links and invites (CTO requirements)

Plan: `docs/matchmaker-spec.md` §10 (owner 2026-12-13). Scope: matchmaker-backend `GET /api/v2/sessions/<id>`,
launcher Share/Invite + `/join/:sessionId`, Invite buttons in arcade-, game- (Checkers) and holdem-frontend.

Facts checked (2026-12-13): session ids come from the SDK (`sdk/python/nexin_game/server.py`, `uuid.uuid4()`, 122
random bits) but the registry accepts any string a game server reports. The existing public `GET /api/v2/games/<id>`
already shows every match's roster names, settings and counts to anonymous viewers. matchmaker-backend has **no rate
limiting** anywhere (no DRF throttles, nothing in Traefik/nginx). Identity cookie is HttpOnly, Secure, SameSite=Lax.

## Security

- **S1 Unguessable ids.** Invite links carry only the session id. Ids stay uuid4 from the SDK. The new endpoint
  accepts only a canonical UUID (`^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$`, case-insensitive); anything else ->
  the same 404 as an unknown id. Lookup is a dict get, never a prefix/substring match. Test: non-UUID, uppercase,
  32-hex-without-dashes, overlong.
- **S2 No more than the public game page.** The session object comes from the same row builder as `game_detail`
  and has exactly its keys: `session_id, state, settings, players, roster[{name, host}], watchers, watchers_allowed,
  actions`. Top level adds only `game_id, game_name, mode`. Never: identity ids, `created_by`, server_id,
  frontend/control URLs, hosts, IPs, ports, tickets, stack traces. Test asserts the exact key sets (anonymous and
  rostered viewer).
- **S3 404s say nothing extra.** Complete and unknown both return `404 {"error": "This game has ended."}` (+
  `game_id` only when that game is live). The id from the path is never echoed in errors.
- **S4 Rate limits (public endpoints).** Add DRF scoped throttles keyed by client IP: `GET sessions/<id>` 120/min,
  `POST identity/alias` 10/min, `POST games/<id>/sessions` 10/min, `POST sessions/<id>/tickets` 30/min; 429 with
  `Retry-After`. Client IP = the address added by our own proxy chain (set `NUM_PROXIES` to the real hop count
  CloudFront -> proxy -> Traefik), never the first X-Forwarded-For entry. LocMem cache is fine (single replica).
  Tests: 429 after the limit; a spoofed leading XFF entry does not reset the bucket.
- **S5 No caching of per-viewer data.** Session response sets `Cache-Control: no-store` (it holds `actions` for the
  viewer); CloudFront `/api/*` stays CachingDisabled. Test the header.
- **S6 Return-to is an allowlist, not a prefix check.** sessionStorage value accepted only if it matches
  `^/(games/[A-Za-z0-9_-]{1,64}|join/<uuid>)$`; otherwise go to `/`. Read once, then removed. It never goes into
  the OAuth `state` or `redirect_uri` (redirect_uri stays the fixed `DISCORD_FRONTEND_REDIRECT`). Tests reject:
  `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `/join/../../x`, `%2F%2Fevil.com`, `/games/x?next=//e`.
- **S7 Open Graph tags are static.** Literal tags in `matchmaker-frontend/index.html`: `og:title`, `og:description`,
  `og:url`/`og:image` as absolute `https://matchmaker.loki-console.com/...`, `og:type=website`, `twitter:card`.
  No templating, no server rendering, no user text. `og:image` a committed static file (1200x630, <= 300 KB).
  Test: built `index.html` contains the tags and no `{{`, `${` or `%VITE`.
  **Amended 2026-12-20 (cto, feedback a454b089, plan docs/feedback-2026-12-19-b.md step 5):** per-game pages are
  allowed as more static files, generated at build time: `dist/g/<slug>/index.html` = the built `index.html` with
  only the OG/twitter tags and `<title>` replaced. Text comes only from the committed catalog (game name, synopsis),
  HTML-attribute-escaped at build time; never user text (host names, lobby names, settings), never the session id;
  no server rendering, no runtime templating, no per-invite page. `og:url` = `https://matchmaker.loki-console.com/g/<slug>`
  (also on invite links); `og:image` a committed 1200x630 file per game, <= 300 KB, absolute URL. Slugs match
  `^[a-z0-9-]{1,64}$` (build fails otherwise). Tests: one page per catalog game with its tags; every page has no
  `{{`, `${`, `%VITE`, `<script` other than the bundle's own; a name with `"<>&'` is escaped; details in
  `docs/tech/feedback-2026-12-19-b.md` L5.
- **S8 User text is text.** Host names, game names and settings render as text only: JSX children / `textContent`
  / `el()` text nodes; no `dangerouslySetInnerHTML`, no `innerHTML`, `document.title` set from text. Share titles
  passed to `navigator.share` are plain strings. Test with a name like `<img src=x onerror=alert(1)>`.
- **S9 Lobby links built safely.** arcade/game/holdem frontends read `session_id` from their page URL, require S1's
  UUID format (else hide the Invite button), and build the link with `new URL('join/' + id, LAUNCHER)`; the
  launcher origin is the compile-time/host-derived constant, never a query parameter.
- **S10 Join keeps existing guards.** Join/Watch from the invite page go through the existing `session_ticket`
  endpoint (identity required for player, single-use short-lived tickets). The invite page never auto-joins and
  never issues a ticket on GET. Cookie flags unchanged (SameSite=Lax stays; no CORS widening).

## Performance

- **P1 Endpoint cost.** `GET sessions/<id>` is O(1) in sessions (dict get + one server lookup + the row), no DB
  query, <= 5 ms p95 on a Pi worker. Do not call `REGISTRY.prune` on every hit if prune scans all sessions; prune
  only the one session/server touched, or rely on the existing prune path.
- **P2 Polling.** Invite page refresh >= every 5 s, paused while `document.hidden`, stopped after Join/Watch or on 404.
- **P3 Bundles.** No new npm/pip dependencies (Web Share and Clipboard APIs are native). Growth <= 2 KB gzip per
  frontend; no effect on any game's frame budget (buttons are DOM outside the render loop).
- **P4 Pods.** No new pods; existing requests/limits unchanged. After deploy, matchmaker-backend memory in
  `kubectl top` within its current limit with ~1.5x headroom.
