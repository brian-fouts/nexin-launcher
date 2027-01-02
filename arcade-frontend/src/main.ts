import { tabStored } from "./storage";
import "./style.css";
import { trackLoads, pendingLoads, LoadGate } from "./loadWatch";
trackLoads(); // first: every download from here on counts toward "loaded" (loadWatch.ts)
import { DefaultLoadingManager } from "three";
import { PING_EVERY, PingMeter, mountFps, setPing } from "./fpsMeter";
import { artUrl } from "./artVersion";
import { embedded, postFps } from "./previewEmbed";

// owner: every game shows its framerate at all times, its ping next to it (no lag messages); a preview framed in the
// Terrain page sends it to the page, which shows it under its view (nothing over the view)
if (embedded()) postFps(); else mountFps();
// every three.js load (textures, models and the textures inside them) of /art/ or /art-textures/ goes to its
// art-versioned URL, so changed art is never served stale (artVersion.ts)
DefaultLoadingManager.setURLModifier((u) => artUrl(u));
import { isMuted, setMuted, unlock } from "./audio";
import { GAMES, guideFor, infoFor, type GameInfo, type Guide } from "./info";
import { parseLaunch, wsUrl, color } from "./util";
import { canvasSize, watchCanvasSize, type GameClient, type GameFactory } from "./games/types";
import { EndCard, LOADING_TEXT, STARTING_NOTE, STARTING_TEXT, keptRoom, launcherUrl, loadingNote, overlayFor, overlayNow } from "./roomState";
import { cellClass, rowClass, teamHeading, type SummaryTeam } from "./summaryLogic";
import { upgradesBlock } from "./summaryUpgrades";
import { storyBlock } from "./summaryStory";
import { fitCard, itemsCell } from "./summaryItems";
import { loadGroupAtlas } from "./games/shop";
import { SHOPS } from "./games/shopLogic";
import bounty from "./games/bounty";
import chonk from "./games/chonk";
import castle from "./games/castle";
import bling from "./games/bling";
import escape from "./games/escape";
import flintlock from "./games/flintlock";
import skimmer from "./games/skimmer";
import fang from "./games/fang";
import een from "./games/een";
import nebula from "./games/nebula";
import tanks from "./games/tanks";
import { lazyGame } from "./games/lazyGame";
import { botWord, dressNebula, soundWord } from "./art/nebulaScreens";
import { icePreload } from "./games/iceLoading";
import { NoticeBuffer } from "./noticeBuffer";
import { idleText, watchHere } from "./here";
import { LOST_TEXT, REPLACED_TEXT, REJOINS, ROSTER_LOCKED, afterNoTicket, backUrl, dropTicket, freeSeatOnLeave, statusNotice } from "./rejoin";
import { EarlyKeys } from "./earlyKeys";
import { installNavGuard } from "./navGuard";

const FACTORIES: Record<string, GameFactory> = {
  "bounty-hunters": bounty, "chonk-sticks": chonk, "castle-squabble": castle, "bling-my-grunt": bling,
  "ice-shenanigans": escape, "polar-pickup": escape, "sugar-rush": escape, "capture-the-flag": flintlock,
  "skimmer-skirmish": skimmer, "of-fire-and-fang": fang, een, "nexin-nebula": nebula, "nexin-tanks": tanks,
  "nexin-siege": lazyGame(() => import("./games/siege")), // its own download: only its players fetch it (art/siegeFiles.ts)
};

const app = document.getElementById("app")!;
const launch = parseLaunch(location.pathname, location.search);
const info = infoFor(launch.slug);
const LAUNCHER = launcherUrl(location.host);
const worded = launch.slug === "nexin-nebula"; // words in the HUD's type instead of system glyphs, all over this game's page

/** A game's end-of-game stats (owner, Castle Squabble: "the players on the winning team, the players on the losing
 *  team. how much damage they did, basic stats"): one table per team, winners first. */
function summaryTable(result: string, sum: { teams: (SummaryTeam & { players: Record<string, any>[] })[]; cols: [string, string][]; track_cols?: unknown; story?: unknown; dense?: unknown }) {
  const key = JSON.stringify([result, sum]);
  if (summaryCache?.key === key) return summaryCache.node; // built once per summary, not per state message (BL2)
  const even = sum.dense && !sum.cols.some(([k]) => k === "items");
  const wrap = el("div", { class: sum.track_cols || sum.dense ? `summary dense${even ? " even" : ""}` : "summary" }); // dense: both blocks fit (BL3)
  const group = SHOPS[launch.slug]?.groups?.[0], atlas = sum.dense && group ? loadGroupAtlas(launch.slug, group) : null;
  for (const t of sum.teams) {
    const head = el("tr", {}, el("th", {}, "Player"), ...sum.cols.map(([, label]) => el("th", {}, label)));
    const best = Object.fromEntries(sum.cols.map(([k]) => [k, Math.max(...sum.teams.flatMap((x) => x.players.map((p) => Number(p[k]) || 0)))]));
    const rows = t.players.map((p) => el("tr", { class: rowClass(p) }, el("td", {}, ...nameCell(p)),
      ...sum.cols.map(([k]) => k === "items" && atlas ? itemsCell(document, p.it, String(p.items ?? "-"), atlas) as HTMLElement : el("td", { class: (worded || even) && k === "d" ? "" : cellClass(k, p, best) }, String(p[k] ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, ",")))));
    const h = teamHeading(t, result);
    wrap.append(h ? el("h2", { class: h.cls }, h.text) : "",
      el("table", {}, even && t !== sum.teams[0] ? "" : el("thead", {}, head), el("tbody", {}, ...rows)));
  }
  if (sum.track_cols) wrap.append(upgradesBlock(document, sum)); // Bling: each player's upgrade levels (0323910d)
  const story = storyBlock(document, sum); // Of Fire and Fang step 9: how the match went (server match log)
  if (story) wrap.append(story);
  summaryCache = { key, node: wrap };
  return wrap;
}
let summaryCache: { key: string; node: HTMLElement } | null = null;

/** The name cell: a small colour swatch where the game sends one (`sw`, Bling My Grunt), the name, a bot mark. */
function nameCell(p: Record<string, any>): (Node | string)[] {
  if (worded) return p.bot ? [String(p.n), botWord()] : [String(p.n)];
  const name = p.n + (p.bot ? " 🤖" : "");
  return typeof p.sw === "number" ? [el("i", { class: "sw", style: `background:${color(p.sw)}` }), name] : [name];
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) (e as any)[k] = v;
    else e.setAttribute(k, String(v));
  }
  for (const k of kids) e.append(k);
  return e;
}

function topBar(title: string, accent: string) {
  document.documentElement.style.setProperty("--accent", accent);
  const sound = () => (worded ? soundWord(isMuted()) : isMuted() ? "🔇" : "🔊");
  const mute = el("button", { title: "Sound on/off" }, sound());
  mute.onclick = () => { setMuted(!isMuted()); mute.textContent = sound(); unlock(); };
  const status = el("span", { class: "status" });
  const bar = el("div", { class: "top" },
    el("div", { class: "brand" }, "Nexin ", el("span", {}, "Arcade")),
    el("div", {}, title), status, el("div", { class: "spacer" }), mute,
    el("a", { href: LAUNCHER }, worded ? "Launcher" : "← Launcher"));
  return { bar, status };
}

// ------------------------------------------------------------------------------- no ticket: a landing page
function landing(notice = "", back?: string) {
  document.title = "Nexin Arcade";
  const { bar, status } = topBar("", "#e8b04a");
  if (notice) statusNotice(status, notice, LAUNCHER, back);
  const grid = el("div", { class: "grid" });
  for (const g of GAMES) grid.append(gameCard(g));
  app.append(bar, el("div", { class: "landing" },
    el("p", { style: "text-align:center;color:#9aa0b8" }, "Start or join a game from the ",
      el("a", { href: LAUNCHER, style: "color:#e8b04a" }, "launcher"), ": it sends you here with your seat."),
    grid));
}

function gameCard(g: GameInfo) {
  return el("div", { class: "gcard", style: `border-top-color:${g.accent}` },
    el("h3", {}, g.name), el("p", {}, g.tagline), el("p", { style: "color:#9aa0b8" }, "Why it's fun: " + g.fun));
}

// ------------------------------------------------------------------------------- the game page
function playPage(gi: GameInfo) {
  document.title = `${gi.name} · Nexin Arcade`;
  // the ice games load their 3D board and textures during "Starting..." (owner: no loading bit by bit in play)
  if (gi.slug === "ice-shenanigans" || gi.slug === "polar-pickup") icePreload.start();
  const { bar, status } = topBar(gi.name, gi.accent);
  const canvas = el("canvas");
  const hud = el("div", { class: "hud" });
  const overlay = el("div", { class: "overlay" }), dress = gi.slug === "nexin-nebula" ? dressNebula : null; // a game's own look for these cards
  // no toast stack or lag banner over the play view (owner 2026-12-13): every notice goes to the game's HUD message line
  const stage = el("div", { class: "stage" }, canvas, hud, overlay);
  app.append(bar, stage);
  watchCanvasSize(canvas); // one ResizeObserver: games read the cached size, never clientWidth per frame (CTO D7)
  const g2 = canvas.getContext("2d")!;

  // me.id is this room's ordinal for you ("p1", "p2"...; "" when watching), the id the game view uses: never your
  // identity id (room.py Room.ords). Don't store or send it anywhere outside this room.
  let me = { id: "", name: "", role: "player" };
  const early = gi.slug === "nexin-nebula" ? new EarlyKeys(window, /^Key[WASD]$/) : null; // no press on the way in is lost
  let client: GameClient | null = null;
  let lastRoom: any = null;
  let phase = "connecting";
  const endCard = new EndCard();
  let fatal = false;
  const gate = new LoadGate(); // when this page has loaded the game: tells the room `loaded` (room.py loading phase)
  let loadedSent = false;
  let loadingCard: { note: HTMLElement; last: string } | null = null, guide: Guide = gi;

  // every notice (the game's toasts, server errors) goes to the game's HUD message line (Hud.notice), which holds
  // still while the game loads; one sent before the game is up waits (at most a few) and goes there once it is
  const notices = new NoticeBuffer();
  const toast = (text: string, c?: string) => notices.post(client, text, c ? { color: c } : undefined);

  // no gesture kicks (feedback ec8f6c14, navGuard.ts): the canvas is the play view; the Back hint goes to the HUD
  // message line like every notice; the top bar's launcher link is a deliberate leave (no prompt)
  const guard = installNavGuard({ hint: (t) => toast(t), exit: "Launcher button" });
  guard.setPlayView(canvas);
  bar.querySelector("a")?.addEventListener("click", () => guard.leave());

  const ws = new WebSocket(wsUrl(location, launch));
  // Every game you can go back into closes its line as you leave, so the launcher offers Rejoin at once (not after a timeout).
  // Nexin Nebula: people come and go all match, so a leaver's seat frees soon. A closed line may be a reload, which gets
  // its ship back; the Launcher link says that you go (and if you then stay after all, that is forgotten)
  let leaving = false;
  bar.querySelector("a")?.addEventListener("click", () => { leaving = true; setTimeout(() => { leaving = false; }, 5000); });
  if (REJOINS.has(gi.slug)) freeSeatOnLeave(window, () => { if (leaving && !ROSTER_LOCKED.has(gi.slug)) sendRaw({ type: "input", act: "leave" }); ws.close(); }, () => { guard.leave(); location.reload(); });
  const sendRaw = (m: any) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
  // ping every second (also keeps the seat alive); the server answers with a pong at once. The round trip shows next
  // to the framerate (fpsMeter.ts; owner 2026-12-13: "just put ping next to framerate on the hud", no lag messages)
  const meter = new PingMeter();
  setPing(null);
  setInterval(() => sendRaw({ type: "ping", t: meter.nextPing(performance.now()) }), PING_EVERY);
  let idle: number | null = null; // minutes until the server ends a match in which nobody does anything
  watchHere(() => sendRaw({ type: "here" }), () => idle !== null);
  const showIdle = (room: any) => {
    const next = room?.idle ?? null;
    if (next === idle) return;
    idle = next;
    const alone = !room?.players?.length; // bots play: a click of somebody watching keeps it going too
    const text = idleText(idle, me.role === "player" || alone);
    status.textContent = text ?? (me.role === "watcher" ? `watching as ${me.name}` : `playing as ${me.name}`);
    if (text) toast(text, "warn");
  };
  document.addEventListener("pointerdown", unlock);
  document.addEventListener("keydown", unlock);

  ws.onopen = () => { status.textContent = "connected"; };
  // notices go in the top bar's status slot, never over the play area (owner 2026-12-13); no Rejoin inside a game:
  // that's the launcher's (spec §15)
  ws.onclose = () => {
    guard.setInMatch(false); // the seat is gone: leaving can't cost the match any more
    if (fatal) return;
    if (phase !== "ended") statusNotice(status, LOST_TEXT, LAUNCHER, backUrl(LAUNCHER, gi.slug, launch.sessionId ?? ""));
    else status.textContent = "disconnected";
  };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "hello") {
      dropTicket(); // first thing: the used ticket leaves the URL before any other request (R3); session_id stays
      me = m.you;
      status.textContent = me.role === "watcher" ? `watching as ${me.name}` : `playing as ${me.name}`;
    } else if (m.type === "error") {
      if (m.fatal) { fatal = true; refused(String(m.message || "")); }
      else toast(m.message, "warn"); // the HUD message line, never a popup over the play view
    } else if (m.type === "replaced") { // the same player opened the game again: that page plays on, this one never asks its way back in
      fatal = true;
      guard.setInMatch(false);
      statusNotice(status, REPLACED_TEXT, LAUNCHER);
    } else if (m.type === "redirect") {
      guard.leave();
      location.href = m.url;
    } else if (m.type === "pong") {
      meter.pong(m.t, performance.now());
      setPing(meter.ping);
    } else if (m.type === "state") {
      onState(m);
    }
  };

  function onState(m: any) {
    const now = performance.now();
    const prevPhase = phase;
    phase = m.phase;
    m.room = lastRoom = keptRoom(m, lastRoom); // left out while playing when unchanged (room.py room_sent)
    showIdle(phase === "ended" ? null : m.room);
    const shows = overlayFor(m.phase);
    guard.setInMatch(me.role === "player" && shows !== "ended"); // starting counts: leaving it costs the seat
    if (m.static) guide = guideFor(gi, m.static.rules);
    if (shows === "starting") {
      if (prevPhase !== "starting") renderStarting(); // static: drawn once, nothing to click (CTO P2)
      return;
    }
    if (!client && m.g) {
      client = FACTORIES[gi.slug]({ canvas, g2, hud, send: (x) => sendRaw({ type: "input", ...x }), meId: me.id,
        role: me.role, toast });
      notices.flush(client);
    }
    // no game-start sound: the owner rejected the start drum (2026-12-20)
    if (client && m.g) client.state(m.g, m.fx || [], m.static, now);
    if (client && m.g) early?.play();
    if (shows !== "ended") endCard.reset();
    if (shows === "ended") {
      const wait = endCard.wait(prevPhase, now, () => client?.ended?.() ?? 0);
      if (!wait) renderEnd(m.room);
      else if (prevPhase !== "ended") setTimeout(() => { if (phase === "ended") renderEnd(lastRoom); }, wait);
    }
    else if (overlayNow(phase, client?.loadNote?.()) === "loading") renderLoading(m.room);
    else { overlay.classList.add("hidden"); loadingCard = null; }
  }

  /** The server refused the ticket (used, expired, ended...): one hop to the launcher's rejoin page, else a notice in
   *  the status slot (R5). */
  function refused(message: string) {
    const next = afterNoTicket(gi.slug, launch.sessionId, message, LAUNCHER, tabStored, Date.now());
    if (next.kind === "hop") location.replace(next.url);
    else if (next.kind === "notice") statusNotice(status, next.text, LAUNCHER, next.back);
    else statusNotice(status, message, LAUNCHER);
  }

  /** The launcher lobby already filled every seat: the game only waits (<= 10 s) for the lineup to connect. */
  function renderStarting() {
    overlay.classList.remove("hidden");
    overlay.replaceChildren(el("div", { class: "card" },
      el("h1", {}, gi.name), el("p", { style: "font-size:20px" }, STARTING_TEXT),
      el("p", { style: "color:#9aa0b8" }, STARTING_NOTE),
      el("h2", {}, "How to play"), el("ul", {}, ...guide.controls.map((c) => el("li", {}, c))),
      el("h2", {}, "Why it's fun"), el("p", { class: "fun" }, guide.fun)));
    dress?.(overlay, true);
  }

  /** The game is built and drawing under this card, its clock frozen, until every player's page has loaded it. */
  function renderLoading(room: any) {
    const text = client?.loadNote?.() || loadingNote(room, loadedSent, worded ? me.id : "");
    if (loadingCard) {
      if (loadingCard.last !== text) loadingCard.note.textContent = loadingCard.last = text;
      return;
    }
    const note = el("p", { style: "color:#9aa0b8" }, text);
    loadingCard = { note, last: text };
    overlay.classList.remove("hidden");
    overlay.replaceChildren(el("div", { class: "card" },
      el("h1", {}, gi.name), el("p", { style: "font-size:20px" }, LOADING_TEXT), note,
      el("h2", {}, "How to play"), el("ul", {}, ...guide.controls.map((c) => el("li", {}, c))),
      el("h2", {}, "Why it's fun"), el("p", { class: "fun" }, guide.fun)));
    dress?.(overlay, true);
  }

  function renderEnd(room: any) {
    overlay.classList.remove("hidden");
    const r = room.rematch;
    const row = el("div", { class: "row" });
    if (me.role === "player") {
      const accepted = r && r.names.includes(me.name);
      const b = el("button", { class: "btn" }, r ? (accepted ? "Waiting for others…" : `Join rematch (${r.from})`) : "Rematch");
      (b as HTMLButtonElement).disabled = !!accepted;
      b.onclick = () => sendRaw({ type: "rematch" });
      row.append(b);
    }
    row.append(el("a", { class: "btn ghost", href: LAUNCHER, style: "text-decoration:none" }, "Back to the launcher"));
    const watch = el("button", { class: "btn ghost" }, worded || gi.slug === "nexin-siege" ? "Look at the map" : "Look at the board");
    watch.onclick = () => overlay.classList.add("hidden");
    row.append(watch);
    overlay.replaceChildren(el("div", { class: room.summary ? (room.summary.dense ? "card wide full dense" : room.summary.track_cols ? "card wide dense" : "card wide") : "card" },
      el("h1", {}, "Game over"), el("p", { style: "font-size:20px" }, room.result || ""),
      room.summary?.fell?.[me.id] ? el("p", { style: "color:#ff8787" }, room.summary.fell[me.id]) : "", // Bling: who took your Garage
      typeof room.summary?.coach === "string" ? el("p", { class: "coach", style: "color:#f0c987" }, room.summary.coach) : "", // Of Fire and Fang: your coach line (the loser's own)
      room.summary ? summaryTable(room.result || "", room.summary) : "",
      r ? el("p", { style: "color:#9aa0b8" }, "Rematch: " + r.names.join(", ")) : "", row));
    dress?.(overlay);
    fitEnd();
  }
  /** Feedback 69ff784b: the dense game-over card never scrolls (summaryItems.ts). */
  function fitEnd() {
    const card = overlay.querySelector<HTMLElement>(".card.dense");
    if (card) fitCard(card);
  }
  window.addEventListener("resize", fitEnd);

  function frame(now: number) {
    if (client) client.frame(now);
    if (client && phase === "loading" && !loadedSent && gate.frame(now, pendingLoads(), !!client.busy?.())) {
      loadedSent = true;
      sendRaw({ type: "loaded" });
      if (lastRoom) renderLoading(lastRoom);
    }
    if (!client) {
      const [w, h] = canvasSize(canvas);
      canvas.width = w; canvas.height = h;
      g2.fillStyle = "#12141c"; g2.fillRect(0, 0, w, h);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  void lastRoom;
}

if (launch.slug === "een" && new URLSearchParams(location.search).has("cards")) {
  // Een's card gallery (no server: eenCardsPage.ts), the art review page for the card atlas (docs/art/een.md)
  import("./games/eenCardsPage").then(({ cardsPage }) => cardsPage(app));
} else if (launch.slug === "een" && new URLSearchParams(location.search).has("bench")) {
  // Een's bench / motion-review table (no server: eenBenchPage.ts), for scripts/een-bench.mjs (tech F6)
  import("./games/eenBenchPage").then(({ benchPage }) => benchPage(app));
} else if (launch.slug === "nexin-nebula" && /[?&](art|preview)\b/.test(location.search)) {
  // Nexin Nebula's art page (no server: nebulaArtPage.ts): every finished piece through the game camera, and the Menagerie's previews (docs/art/nexin-nebula.md)
  import("./games/nebulaArtPage").then(({ nebulaArtPage }) => nebulaArtPage(app));
} else if (launch.slug === "of-fire-and-fang" && new URLSearchParams(location.search).has("shademask")) {
  // Of Fire and Fang's SH7 shadow-mask check (no server: fangShadeMaskPage.ts), for scripts/fang-shade-mask.mjs
  import("./games/fangShadeMaskPage").then(({ shadeMaskPage }) => shadeMaskPage(app));
} else if (launch.slug === "of-fire-and-fang" && new URLSearchParams(location.search).has("firsts")) {
  // Of Fire and Fang's first-sight check (no server: fangFirstsPage.ts), for scripts/fang-firsts.mjs (cto R4)
  import("./games/fangFirstsPage").then(({ firstsPage }) => firstsPage(app));
} else if (launch.slug === "of-fire-and-fang" && new URLSearchParams(location.search).has("bench")) {
  // Of Fire and Fang's bench scene (no server: fangBenchPage.ts), for scripts/fang-bench.mjs (cto B1)
  import("./games/fangBenchPage").then(({ benchPage }) => benchPage(app));
} else if (launch.slug === "skimmer-skirmish" && new URLSearchParams(location.search).has("bench")) {
  // Skimmer Skirmish's bench scene (no server: skimmerBenchPage.ts), for scripts/skimmer-bench.mjs (B2)
  import("./games/skimmerBenchPage").then(({ benchPage }) => benchPage(app));
} else if (launch.slug === "castle-squabble" && new URLSearchParams(location.search).has("bench")) {
  // Castle Squabble's bench scene (no server: castleBenchPage.ts), for scripts/castle-bench.mjs
  import("./games/castleBenchPage").then(({ benchPage }) => benchPage(app));
} else if (launch.slug === "chonk-sticks" && new URLSearchParams(location.search).get("preview") === "bank") {
  // the rockless bank + whole-bank fog preview (no server), shown in the Menagerie's Terrain page (docs/art/chonk-sticks.md)
  import("./games/chonkBankPreview").then(({ bankPreviewPage }) => bankPreviewPage(app));
} else if (launch.slug === "chonk-sticks" && new URLSearchParams(location.search).get("preview") === "fountain") {
  // the river fountain preview (no server), the Menagerie's "Chonk fountain" (docs/art/chonk-sticks.md step 3b)
  import("./games/chonkFountainPreview").then(({ fountainPreviewPage }) => fountainPreviewPage(app));
} else if (launch.slug === "chonk-sticks" && new URLSearchParams(location.search).get("preview") === "bench") {
  // the C44 frame bench (no server): 5v5, 4 Flares, fog, fountain, waders (scripts/chonk-bench.mjs)
  import("./games/chonkBenchPreview").then(({ benchPreviewPage }) => benchPreviewPage(app));
} else if (launch.slug === "chonk-sticks" && new URLSearchParams(location.search).get("preview") === "wade") {
  // the wadeable ford preview (no server), the Menagerie's "Chonk wading" (docs/art/chonk-sticks.md step 3c)
  import("./games/chonkWadePreview").then(({ wadePreviewPage }) => wadePreviewPage(app));
} else if (launch.slug === "chonk-sticks" && new URLSearchParams(location.search).get("preview") === "itemicons") {
  // the item icon atlas at bar and full size, the Menagerie's "Chonk item icons" (docs/art/chonk-sticks.md step 7 G)
  import("./games/chonkItemsPreview").then(({ itemIconsPage }) => itemIconsPage(app));
} else if (launch.slug === "chonk-sticks" && new URLSearchParams(location.search).get("preview") === "items") {
  // the items preview (no server), the Menagerie's "Chonk totem" / "Chonk mines" (docs/art/chonk-sticks.md step 7)
  import("./games/chonkItemsPreview").then(({ itemsPreviewPage }) => itemsPreviewPage(app));
} else if (launch.slug === "chonk-sticks" && new URLSearchParams(location.search).get("preview") === "wall") {
  // the Wall preview (no server), the Menagerie's "Chonk wall" (docs/art/chonk-sticks.md step 6)
  import("./games/chonkWallPreview").then(({ wallPreviewPage }) => wallPreviewPage(app));
} else if (launch.slug === "chonk-sticks" && new URLSearchParams(location.search).get("preview") === "flare") {
  // the Flare preview (no server), the Menagerie's "Chonk flare" (docs/art/chonk-sticks.md step 5)
  import("./games/chonkFlarePreview").then(({ flarePreviewPage }) => flarePreviewPage(app));
} else if (launch.slug === "capture-the-flag" && new URLSearchParams(location.search).get("preview") === "arena") {
  // the arena art preview (no server), the Menagerie's "Capture the Flag: Quarry / Old Fort" (docs/art/flintlock-flags.md)
  import("./games/flintlockArenaPreview").then(({ arenaPreviewPage }) => arenaPreviewPage(app));
} else if (launch.slug === "capture-the-flag" && new URLSearchParams(location.search).get("preview") === "motion") {
  // the Gunner motion preview (no server), the Menagerie's "Capture the Flag: Gunner motion" (docs/art/flintlock-flags.md AD6)
  import("./games/flintlockMotionPreview").then(({ motionPreviewPage }) => motionPreviewPage(app));
} else if (info && launch.ticket) playPage(info);
else if (info && launch.sessionId) {
  // a reload after hello (the ticket is gone from the URL): one hop to the launcher's /rejoin/<id> (R5)
  const next = afterNoTicket(info.slug, launch.sessionId, "", LAUNCHER, tabStored, Date.now());
  if (next.kind === "hop") location.replace(next.url);
  else if (next.kind === "notice") landing(next.text, next.back);
  else landing();
} else landing();
