import "./style.css";
import { DefaultLoadingManager } from "three";
import { mountFps } from "./fpsMeter";
import { artUrl } from "./artVersion";

mountFps(); // owner: every game shows its framerate at all times
// every three.js load (textures, models and the textures inside them) of /art/ or /art-textures/ goes to its
// art-versioned URL, so changed art is never served stale (artVersion.ts)
DefaultLoadingManager.setURLModifier((u) => artUrl(u));
import { isMuted, play, setMuted, unlock } from "./audio";
import { GAMES, infoFor, type GameInfo } from "./info";
import { parseLaunch, wsUrl, color } from "./util";
import type { GameClient, GameFactory } from "./games/types";
import { joinNote, keptLobby, lobbyModel, launcherUrl, startButton, startClick } from "./lobby";
import { inviteControl, inviteTitle, lobbyInviteUrl } from "./share";
import { cellClass, rowClass, teamHeading, type SummaryTeam } from "./summaryLogic";
import bounty from "./games/bounty";
import chonk from "./games/chonk";
import castle from "./games/castle";
import bling from "./games/bling";
import escape from "./games/escape";
import flintlock from "./games/flintlock";
import skimmer from "./games/skimmer";
import { icePreload } from "./games/iceLoading";
import { TOAST_MS, ToastClock, paintToast, toastLook } from "./toastClock";
import { NetMeter, PING_EVERY, lagBanner as showLag, recoveryNotice } from "./netMeter";

const FACTORIES: Record<string, GameFactory> = {
  "bounty-hunters": bounty, "chonk-sticks": chonk, "castle-squabble": castle, "bling-my-grunt": bling,
  "ice-shenanigans": escape, "polar-pickup": escape, "sugar-rush": escape, "capture-the-flag": flintlock,
  "skimmer-skirmish": skimmer,
};

const app = document.getElementById("app")!;
const launch = parseLaunch(location.pathname, location.search);
const info = infoFor(launch.slug);
const LAUNCHER = launcherUrl(location.host);

/** A game's end-of-game stats (owner, Castle Squabble: "the players on the winning team, the players on the losing
 *  team. how much damage they did, basic stats"): one table per team, winners first. */
function summaryTable(sum: { teams: (SummaryTeam & { players: Record<string, any>[] })[]; cols: [string, string][] }) {
  const wrap = el("div", { class: "summary" });
  for (const t of sum.teams) {
    const head = el("tr", {}, el("th", {}, "Player"), ...sum.cols.map(([, label]) => el("th", {}, label)));
    const best = Object.fromEntries(sum.cols.map(([k]) => [k, Math.max(...sum.teams.flatMap((x) => x.players.map((p) => Number(p[k]) || 0)))]));
    const rows = t.players.map((p) => el("tr", { class: rowClass(p) }, el("td", {}, ...nameCell(p)),
      ...sum.cols.map(([k]) => el("td", { class: cellClass(k, p, best) }, String(p[k] ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, ",")))));
    const h = teamHeading(t);
    wrap.append(el("h2", { class: h.cls }, h.text),
      el("table", {}, el("thead", {}, head), el("tbody", {}, ...rows)));
  }
  return wrap;
}

/** The name cell: a small colour swatch where the game sends one (`sw`, Bling My Grunt), the name, a bot mark. */
function nameCell(p: Record<string, any>): (Node | string)[] {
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
  const mute = el("button", { title: "Sound on/off" }, isMuted() ? "🔇" : "🔊");
  mute.onclick = () => { setMuted(!isMuted()); mute.textContent = isMuted() ? "🔇" : "🔊"; unlock(); };
  const status = el("span", { class: "status" });
  const net = el("span", { class: "net unknown", title: "Round trip to the game server (ping)" }, "ping …");
  const bar = el("div", { class: "top" },
    el("div", { class: "brand" }, "Nexin ", el("span", {}, "Arcade")),
    el("div", {}, title), status, net, el("div", { class: "spacer" }), mute,
    el("a", { href: LAUNCHER }, "← Launcher"));
  return { bar, status, net };
}

// ------------------------------------------------------------------------------- no ticket: a landing page
function landing() {
  document.title = "Nexin Arcade";
  const { bar } = topBar("", "#e8b04a");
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
  // the ice games load their 3D board and textures while you wait in the lobby (owner: no loading bit by bit in play)
  if (gi.slug === "ice-shenanigans" || gi.slug === "polar-pickup") icePreload.start();
  const { bar, status, net: netBadge } = topBar(gi.name, gi.accent);
  const canvas = el("canvas");
  const hud = el("div", { class: "hud" });
  const overlay = el("div", { class: "overlay" });
  const toasts = el("div", { class: "toasts" });
  const lagBanner = el("div", { class: "lag hidden" });
  const stage = el("div", { class: "stage" }, canvas, hud, toasts, lagBanner, overlay);
  app.append(bar, stage);
  const g2 = canvas.getContext("2d")!;

  let me = { id: "", name: "", role: "player" };
  let client: GameClient | null = null;
  let lastLobby: any = null;
  let startAt = 0; // performance.now() when the host may start (the server's start grace, lobby.start_in)
  let confirming = false; // host clicked Start with empty seats: "Yes, start with N bots"
  let startTimer = 0;
  let phase = "connecting";
  let fatal = false;
  // Invite friends (matchmaker spec §10): only for a UUID session id, link from the launcher constant (share.ts)
  const inviteUrl = lobbyInviteUrl(launch.sessionId, LAUNCHER);
  const invite = inviteUrl ? inviteControl(document, inviteUrl, () =>
    inviteTitle(gi.name, String((lastLobby?.players || []).find((p: any) => p.host)?.name ?? ""))) : null;

  // a toast stays up for TOAST_MS of frames the player sees (toastClock.ts): not while the game is loading (a new
  // level's board) or one long frame blocks the page
  const toastClock = new ToastClock<HTMLElement>();
  const toast = (text: string, c?: string) => {
    const t = el("div", { class: "toast" }, text);
    if (c) t.style.color = c;
    paintToast(t, toastLook(TOAST_MS)); // invisible until its first frame
    toasts.append(t);
    toastClock.add(t);
    while (toasts.children.length > 4) { const old = toasts.firstChild as HTMLElement; toastClock.remove(old); old.remove(); }
  };

  const ws = new WebSocket(wsUrl(location, launch));
  const sendRaw = (m: any) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
  // ping every second (also keeps the seat alive); the server answers with a pong at once (netMeter.ts)
  const meter = new NetMeter();
  setInterval(() => sendRaw({ type: "ping", t: meter.nextPing(performance.now()) }), PING_EVERY);
  let shownNet = "";
  document.addEventListener("pointerdown", unlock);
  document.addEventListener("keydown", unlock);

  ws.onopen = () => { status.textContent = "connected"; };
  ws.onclose = () => {
    status.textContent = "disconnected";
    if (!fatal && phase !== "ended") showMessage("Connection lost", "Rejoin from the launcher (your seat is kept: use Resume).");
  };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "hello") {
      me = m.you;
      status.textContent = me.role === "watcher" ? `watching as ${me.name}` : `playing as ${me.name}`;
    } else if (m.type === "error") {
      if (m.fatal) { fatal = true; showMessage("Can't join", m.message); }
      else toast(m.message, "#ff8080");
    } else if (m.type === "redirect") {
      location.href = m.url;
    } else if (m.type === "pong") {
      meter.pong(m.t, performance.now());
    } else if (m.type === "state") {
      if (m.phase === "playing") meter.state(performance.now());
      onState(m);
    }
  };

  function onState(m: any) {
    const now = performance.now();
    const prevPhase = phase;
    phase = m.phase;
    m.lobby = lastLobby = keptLobby(m, lastLobby); // left out while playing when unchanged (room.py lobby_sent)
    if (m.phase === "lobby") {
      startAt = now + 1000 * (Number(m.lobby?.start_in) || 0);
      renderLobby(m.lobby);
      return;
    }
    if (!client && m.g) {
      client = FACTORIES[gi.slug]({ canvas, g2, hud, send: (x) => sendRaw({ type: "input", ...x }), meId: me.id,
        role: me.role, toast });
      if (prevPhase === "lobby") play("gong", { vol: 0.5 });
      toasts.style.top = client.toastTop != null ? `${client.toastTop}px` : "";
    }
    if (client && m.g) client.state(m.g, m.fx || [], m.static, now);
    if (m.phase === "ended") renderEnd(m.lobby);
    else overlay.classList.add("hidden");
  }

  function showMessage(title: string, text: string) {
    overlay.classList.remove("hidden");
    overlay.replaceChildren(el("div", { class: "card" }, el("h1", {}, title), el("p", {}, text),
      el("div", { class: "row" }, el("a", { class: "btn", href: LAUNCHER, style: "text-decoration:none" }, "Back to the launcher"))));
  }

  function renderLobby(lobby: any) {
    const model = lobbyModel(lobby, me.id, me.role);
    overlay.classList.remove("hidden");
    const players = el("div", { class: "players" });
    if (model.sides) { // pick a side; seats nobody takes are bots when the host starts
      const names = ["West", "East"];
      players.setAttribute("style", "display:flex;gap:14px;flex-wrap:wrap");
      for (const s of model.sides) {
        const col = el("div", { style: "flex:1;min-width:180px;background:rgba(255,255,255,.04);border-radius:8px;padding:8px" },
          el("b", {}, `${names[s.index] ?? "Side " + (s.index + 1)} · ${s.seats} seat${s.seats === 1 ? "" : "s"}`));
        for (const p of s.players) col.append(el("div", { class: "chip" + (p.connected ? "" : " off") },
          el("span", { style: `color:${color(p.index)}` }, "●"), p.name + (p.host ? " 👑" : "") + (p.you ? " (you)" : "")));
        for (let i = 0; i < s.open; i++) col.append(el("div", { class: "chip", style: "opacity:.6" }, "open seat (a bot if empty)"));
        if (s.canSit) { const b = el("button", {}, "Sit here"); b.onclick = () => sendRaw({ type: "side", side: s.index }); col.append(b); }
        players.append(col);
      }
    }
    if (model.grid) { // two teams of seats: sit / stand up; the host puts bots in seats (owner 2026-12-11)
      const tint = ["#ff6b6b", "#69db7c"];
      players.setAttribute("style", "display:flex;gap:14px;flex-wrap:wrap");
      for (const t of model.grid.teams) {
        const col = el("div", { style: "flex:1;min-width:200px;background:rgba(255,255,255,.04);border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:6px" },
          el("b", { style: `color:${tint[t.index] ?? "#fff"}` }, t.name));
        for (const s of t.seats) {
          const cell = el("div", { style: "display:flex;gap:6px;align-items:center;min-height:30px" },
            el("span", { style: "color:#9aa0b8;width:18px" }, String(s.seat + 1)));
          if (s.kind === "player" && s.player) {
            const p = s.player;
            cell.append(el("span", { class: "chip" + (p.connected ? "" : " off") }, p.name + (p.host ? " 👑" : "") + (p.you ? " (you)" : "")));
            if (p.you) { const b = el("button", {}, "Stand up"); b.onclick = () => sendRaw({ type: "stand" }); cell.append(b); }
          } else if (s.kind === "bot") {
            cell.append(el("span", { class: "chip" }, "🤖 Bot"));
            if (s.canBot) { const b = el("button", {}, "Remove bot"); b.onclick = () => sendRaw({ type: "bot_seat", team: s.team, seat: s.seat }); cell.append(b); }
          } else {
            cell.append(el("span", { class: "chip", style: "opacity:.5" }, "open"));
            if (s.canSit) { const b = el("button", {}, "Sit"); b.onclick = () => sendRaw({ type: "sit", team: s.team, seat: s.seat }); cell.append(b); }
            if (s.canBot) { const b = el("button", {}, "+ Bot"); b.onclick = () => sendRaw({ type: "bot_seat", team: s.team, seat: s.seat }); cell.append(b); }
          }
          col.append(cell);
        }
        players.append(col);
      }
      const st = model.grid.standing;
      players.append(el("div", { style: "flex-basis:100%;color:#9aa0b8" }, st.length
        ? "Standing: " + st.map((p) => p.name + (p.host ? " 👑" : "") + (p.you ? " (you)" : "")).join(", ") : "Everyone is seated."));
    }
    for (const p of model.sides || model.grid ? [] : model.players) {
      players.append(el("span", { class: "chip" + (p.connected ? "" : " off") },
        el("span", { style: `color:${color(p.index)}` }, "●"), p.name + (p.host ? " 👑" : "") + (p.you ? " (you)" : "")));
    }
    for (let i = 0; i < model.bots; i++) players.append(el("span", { class: "chip" }, "🤖 bot"));
    const row = el("div", { class: "row" });
    if (model.canEditBots) {
      const minus = el("button", {}, "−"), plus = el("button", {}, "+");
      minus.onclick = () => sendRaw({ type: "bots", n: model.bots - 1 });
      plus.onclick = () => sendRaw({ type: "bots", n: model.bots + 1 });
      row.append(el("span", { class: "stepper" }, "Bots ", minus, el("b", {}, String(model.bots)), plus));
    }
    clearTimeout(startTimer);
    if (model.isHost) {
      // owner (2026-12-09): the host starts AFTER the right people are in the right seats; never on page load or a key
      const wait = startAt - performance.now();
      const sb = startButton(model, wait, confirming);
      const start = el("button", { class: "btn", tabindex: "-1" }, sb.label) as HTMLButtonElement;
      start.disabled = !sb.enabled;
      start.onclick = (ev) => {
        const what = startClick(startButton(model, startAt - performance.now(), confirming), ev);
        if (what === "send") { confirming = false; sendRaw({ type: "start" }); }
        else if (what === "confirm") { confirming = true; renderLobby(lobby); }
      };
      row.append(start);
      if (confirming) {
        const back = el("button", { class: "btn ghost" }, "Wait for players");
        back.onclick = () => { confirming = false; renderLobby(lobby); };
        row.append(back);
      }
      if (sb.note) row.append(el("span", { style: "color:#9aa0b8" }, sb.note));
      if (wait > 0) startTimer = window.setTimeout(() => { if (phase === "lobby") renderLobby(lastLobby); }, Math.min(wait, 1000) + 20);
    } else {
      row.append(el("span", { style: "color:#9aa0b8" }, me.role === "watcher" ? "You're watching. The host starts the game." : "Waiting for the host to start…"));
    }
    if (invite) row.append(invite); // anyone in the lobby may invite (spec §10); moved, not rebuilt, so "Link copied" stays
    overlay.replaceChildren(el("div", { class: "card" },
      el("h1", {}, gi.name), el("p", {}, gi.tagline),
      el("h2", {}, "Lobby: players"), players,
      model.watchers.length ? el("p", { style: "color:#9aa0b8" }, "Watching: " + model.watchers.join(", ")) : "",
      row,
      el("h2", {}, "How to play"), el("ul", {}, ...gi.controls.map((c) => el("li", {}, c))),
      el("h2", {}, "Why it's fun"), el("p", { class: "fun" }, gi.fun),
      el("p", { style: "color:#9aa0b8;font-size:13px" }, joinNote(lobby, !!invite))));
  }

  function renderEnd(lobby: any) {
    overlay.classList.remove("hidden");
    const r = lobby.rematch;
    const row = el("div", { class: "row" });
    if (me.role === "player") {
      const accepted = r && r.names.includes(me.name);
      const b = el("button", { class: "btn" }, r ? (accepted ? "Waiting for others…" : `Join rematch (${r.from})`) : "Rematch");
      (b as HTMLButtonElement).disabled = !!accepted;
      b.onclick = () => sendRaw({ type: "rematch" });
      row.append(b);
    }
    row.append(el("a", { class: "btn ghost", href: LAUNCHER, style: "text-decoration:none" }, "Back to the launcher"));
    const watch = el("button", { class: "btn ghost" }, "Look at the board");
    watch.onclick = () => overlay.classList.add("hidden");
    row.append(watch);
    overlay.replaceChildren(el("div", { class: lobby.summary ? "card wide" : "card" },
      el("h1", {}, "Game over"), el("p", { style: "font-size:20px" }, lobby.result || ""),
      lobby.summary?.fell?.[me.id] ? el("p", { style: "color:#ff8787" }, lobby.summary.fell[me.id]) : "", // Bling: who took your Garage
      lobby.summary ? summaryTable(lobby.summary) : "",
      r ? el("p", { style: "color:#9aa0b8" }, "Rematch: " + r.names.join(", ")) : "", row));
  }

  function paintNet(now: number) {
    const look = meter.look(now, phase === "playing" && ws.readyState === WebSocket.OPEN);
    const key = `${look.level}|${look.badge}|${look.banner}|${!!client?.notice}`;
    if (key !== shownNet) {
      shownNet = key;
      netBadge.textContent = look.badge;
      netBadge.className = `net ${look.level}`;
      showLag(look.banner, client, lagBanner, () => stage.append(lagBanner)); // Skimmer: its HUD message line
    }
    const gap = meter.takeRecovery();
    recoveryNotice(gap, client, toast); // no popups in Skimmer: its HUD message line
  }

  function frame(now: number) {
    if (client) client.frame(now);
    paintNet(now);
    for (const t of toastClock.tick(performance.now(), !!client?.busy?.())) t.remove();
    for (const [t, look] of toastClock.looks()) paintToast(t, look); // the fade follows the clock, not wall time
    if (!client) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      canvas.width = w; canvas.height = h;
      g2.fillStyle = "#12141c"; g2.fillRect(0, 0, w, h);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  void lastLobby;
}

if (launch.slug === "skimmer-skirmish" && new URLSearchParams(location.search).has("bench")) {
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
} else if (launch.slug === "chonk-sticks" && new URLSearchParams(location.search).get("preview") === "wade") {
  // the wadeable ford preview (no server), the Menagerie's "Chonk wading" (docs/art/chonk-sticks.md step 3c)
  import("./games/chonkWadePreview").then(({ wadePreviewPage }) => wadePreviewPage(app));
} else if (info && launch.ticket) playPage(info);
else landing();
