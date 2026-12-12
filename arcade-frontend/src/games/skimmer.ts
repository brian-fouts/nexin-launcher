// Skimmer Skirmish (docs/arcade/skimmer-skirmish.md): teams of hover-skiffs play capture the flag in a top-down stone
// arena. WASD thrusts (the skiff drifts: momentum), the mouse aims the prow crystal, hold the left button for arcane
// bolts (mana). V switches the camera (C is the Loadout, step 7). No fog of war (owner 2026-12-12).
// Server-authoritative: this sends intent and draws the server's view. Your own skiff is predicted (step 6: it moves
// the moment you press, with the server's formulas, and is reconciled to each snapshot; skimmerLogic OwnPredictor);
// everyone else is interpolated. Step 3 draws flat-shape skiffs in the team dyes until the art of step 5; the arena is
// drawn once into cached chunk canvases (C1, C2). The draw loop allocates nothing per frame (C4): the HUD is painted
// once per snapshot, bolts and the camera use scratch objects.
import { play } from "../audio";
import { Snapshots } from "../util";
import { Hud } from "./hud";
import {
  CAMERA_KEY, CHUNK, DYES, FRINGE, HINTS, HULL_LEN, InputSeq, MAGIC, OwnPredictor, PHYS, SkiffBlender, TEAM_NAMES,
  TileGrid, boltAt, chunkPad, chunkRects, chunkScale, clampCamera, clockText, deathText, fallLook, flagLine, gameZoom,
  manaFrac, scoreText, shotsLeft, tileHash, viewRect, type Causes, type FallLook, type SkiffDraw,
} from "./skimmerLogic";
import { type GameClient, type GameCtx } from "./types";

interface Static {
  arena: string; tile: number; grid: string[]; w: number; h: number; stands: number[][]; base_zone: number;
  capture_r: number; teams: string[]; mana_max: number; bolt_mana: number; hp: number; respawn: number; fall: number;
  causes: Causes;
}

/** Frame-part timings (tech B2: net / ships / fx / arena / hud, ms), read by scripts/skimmer-bench.mjs; `pred`: the
 *  prediction's last replay (ticks), gap (px), round trip (ms) and reconcile cost (ms, C6); `heap`: used JS heap (MB)
 *  once a second where the browser reports it (C4's 2-minute heap check). */
export interface SkimPerf {
  ms: Record<string, number>; frames: number[];
  pred: { replay: number; gap: number; rtt: number; reconcileMs: number; snaps: number };
  heap: number[];
}

interface Particle { x: number; y: number; vx: number; vy: number; t0: number; life: number; c: string; r: number; on: boolean }
const MAX_PARTICLES = 300; // C4: pooled

export default function skimmer(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(100);
  const isPlayer = c.role === "player";
  const shell = new Hud(c, { game: "skimmer-skirmish", camera: "follow", cameraKey: CAMERA_KEY });
  const blender = new SkiffBlender();
  const input = new InputSeq();
  const keys = new Set<string>();
  const mouse = { x: 0, y: 0, down: false };
  const aim = { x: 0, y: 0 };
  const parts: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({ x: 0, y: 0, vx: 0, vy: 0, t0: 0, life: 0, c: "", r: 0, on: false }));
  const perf: SkimPerf = { ms: { net: 0, ships: 0, fx: 0, arena: 0, hud: 0, total: 0 }, frames: [],
    pred: { replay: 0, gap: 0, rtt: -1, reconcileMs: 0, snaps: 0 }, heap: [] };
  const pred = new OwnPredictor();
  let grid: TileGrid | null = null;
  let myThrust: number = PHYS.thrust; // a banner carrier's is lower (the server's thrust_of)
  const names = new Map<string, string>(); // id -> name, refilled per snapshot (C4: no board.find per skiff per frame)
  // scratch objects for the draw loop (C4)
  const pr = { a: undefined as any, b: undefined as any, t: 0, bt: 0 };
  const camOut: [number, number] = [0, 0];
  const view = { x: 0, y: 0, w: 0, h: 0 };
  const bolt = { x: 0, y: 0 };
  const look: FallLook = { scale: 1, tilt: 0, dark: 0, shadow: 1, alpha: 1 };
  (window as any).__skimPerf = perf;
  let st: Static | null = null;
  let chunks: { x: number; y: number; w: number; h: number; cv: HTMLCanvasElement }[] = [];
  let chunkAt = 0; // the chunk scale they were drawn at
  let lastNow = 0;
  let cam = { x: 0, y: 0 };
  let zoom = 1;
  let camPrimed = false;
  let deathKey = "";

  // ------------------------------------------------------------------------------- DOM: feed + death screen
  const feedEl = document.createElement("div");
  feedEl.className = "sk-feed";
  feedEl.style.cssText = "position:absolute;left:12px;top:52px;font:600 13px system-ui,sans-serif;color:#e8e4da;" +
    "text-shadow:0 1px 2px #000;pointer-events:none;display:flex;flex-direction:column;gap:2px";
  const death = document.createElement("div");
  death.style.cssText = "position:absolute;left:50%;top:32%;transform:translate(-50%,-50%);padding:16px 24px;" +
    "background:rgba(14,16,22,.82);border:1px solid #5a5446;border-radius:8px;color:#efe8d8;text-align:center;" +
    "font:600 15px system-ui,sans-serif;pointer-events:none;display:none;max-width:420px";
  const deathTitle = document.createElement("div");
  deathTitle.style.cssText = "font-size:22px;margin-bottom:6px;color:#ffcf8a";
  const deathCounter = document.createElement("div");
  deathCounter.style.cssText = "font-weight:400;color:#cfc8b8;margin-bottom:8px";
  const deathClock = document.createElement("div");
  death.append(deathTitle, deathCounter, deathClock);
  c.hud.append(feedEl, death);
  const feed: { el: HTMLDivElement; t0: number }[] = [];
  const say = (text: string, color = "#e8e4da") => {
    const d = document.createElement("div");
    d.textContent = text; // S4: names never as HTML
    d.style.color = color;
    feedEl.append(d);
    feed.push({ el: d, t0: performance.now() });
    while (feed.length > 6) feed.shift()!.el.remove();
  };

  // ------------------------------------------------------------------------------- input
  const send = () => {
    if (!isPlayer) return;
    const cmd = input.command(keys, aim.x, aim.y, mouse.down);
    pred.input(cmd.seq, cmd.mx, cmd.my, performance.now()); // predict with exactly what the server gets
    c.send(cmd as unknown as Record<string, unknown>);
  };
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === " " || k.startsWith("arrow")) e.preventDefault();
    const had = keys.has(k);
    keys.add(k);
    if (!had && "wasd".includes(k) && k.length === 1) send();
  };
  const ku = (e: KeyboardEvent) => { keys.delete(e.key.toLowerCase()); send(); };
  const pm = (e: PointerEvent) => {
    const r = c.canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
  };
  const pd = (e: PointerEvent) => { pm(e); if (e.button === 0) { mouse.down = true; send(); } };
  const pu = (e: PointerEvent) => { if (e.button === 0) { mouse.down = false; send(); } };
  const cm = (e: Event) => e.preventDefault();
  const blur = () => { keys.clear(); mouse.down = false; };
  if (isPlayer) {
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    window.addEventListener("pointerup", pu);
    c.canvas.addEventListener("pointermove", pm);
    c.canvas.addEventListener("pointerdown", pd);
  }
  c.canvas.addEventListener("contextmenu", cm);
  const timer = setInterval(send, 50);
  const heapTimer = setInterval(() => {
    const m = (performance as any).memory;
    if (!m) return;
    perf.heap.push(Math.round(m.usedJSHeapSize / 1e5) / 10);
    if (perf.heap.length > 600) perf.heap.splice(0, 300);
  }, 1000);

  // ------------------------------------------------------------------------------- particles (pooled, C4)
  const burst = (x: number, y: number, color: string, n: number, speed: number, life: number, r = 2.2) => {
    const now = performance.now();
    for (let i = 0, k = 0; i < MAX_PARTICLES && k < n; i++) {
      const p = parts[i];
      if (p.on) continue;
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      p.x = x; p.y = y; p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s; p.t0 = now; p.life = life * (0.6 + Math.random() * 0.4);
      p.c = color; p.r = r; p.on = true;
      k++;
    }
  };

  // ------------------------------------------------------------------------------- the arena, drawn once (C1)
  function buildChunks(dprZoom: number) {
    if (!st) return;
    const s = chunkScale(st.w, st.h, dprZoom);
    if (chunks.length && Math.abs(s - chunkAt) < 0.05) return;
    chunkAt = s;
    const pad = chunkPad(s);
    chunks = chunkRects(st.w, st.h, CHUNK).map((r0) => {
      // overlap the next chunk by >= 2 device px (no 1 px seams where fractional blits meet); not past the arena
      const r = { x: r0.x, y: r0.y, w: Math.min(r0.w + pad, st!.w - r0.x), h: Math.min(r0.h + pad, st!.h - r0.y) };
      const cv = document.createElement("canvas");
      cv.width = Math.ceil(r.w * s);
      cv.height = Math.ceil(r.h * s);
      const g = cv.getContext("2d")!;
      g.setTransform(s, 0, 0, s, -r.x * s, -r.y * s);
      drawTiles(g, r);
      return { ...r, w: cv.width / s, h: cv.height / s, cv }; // blit the canvas at its exact scale
    });
  }

  function drawTiles(g: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }) {
    const T = st!.tile, grid = st!.grid;
    const at = (cx: number, cy: number) => (cy >= 0 && cy < grid.length && cx >= 0 && cx < grid[0].length ? grid[cy][cx] : "#");
    const x0 = Math.floor(r.x / T) - 1, y0 = Math.floor(r.y / T) - 1;
    const x1 = Math.ceil((r.x + r.w) / T) + 1, y1 = Math.ceil((r.y + r.h) / T) + 1;
    // flagstones (worn limestone, moss in the joints)
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
      const ch = at(cx, cy);
      if (ch === "#" || ch === "o") continue;
      const h = tileHash(cx, cy), l = 58 + h * 10;
      g.fillStyle = `hsl(${38 + h * 8},${12 + h * 6}%,${l}%)`;
      g.fillRect(cx * T, cy * T, T, T);
      g.fillStyle = `rgba(70,60,45,${0.10 + tileHash(cx, cy, 1) * 0.12})`;
      if (tileHash(cx, cy, 2) > 0.5) g.fillRect(cx * T, cy * T + T / 2, T, 1); // a split stone
      g.strokeStyle = "rgba(60,72,40,.45)";
      g.lineWidth = 1;
      g.strokeRect(cx * T + 0.5, cy * T + 0.5, T - 1, T - 1);
      if (tileHash(cx, cy, 3) > 0.7) { g.fillStyle = "rgba(78,98,52,.55)"; g.fillRect(cx * T + tileHash(cx, cy, 4) * T, cy * T, 3, 2); }
    }
    // banner stands: a ring of darker paving at the capture radius
    st!.stands.forEach(([sx, sy], t) => {
      g.fillStyle = "rgba(90,84,74,.55)";
      g.beginPath(); g.arc(sx, sy, st!.capture_r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(48,44,38,.8)"; g.lineWidth = 2;
      g.beginPath(); g.arc(sx, sy, st!.capture_r, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = DYES[t]; g.lineWidth = 1; g.globalAlpha = 0.5;
      g.beginPath(); g.arc(sx, sy, st!.capture_r - 4, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
      g.fillStyle = "#6f675a"; g.fillRect(sx - 9, sy - 9, 18, 18); // the plinth
      g.fillStyle = "#857c6c"; g.fillRect(sx - 7, sy - 7, 14, 14);
    });
    // chasms: a drop into dark mist, with a crumbling lip where the floor breaks off
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
      if (at(cx, cy) !== "o") continue;
      const gr = g.createLinearGradient(cx * T, cy * T, cx * T, cy * T + T);
      gr.addColorStop(0, "#151821"); gr.addColorStop(1, "#07080c");
      g.fillStyle = gr;
      g.fillRect(cx * T, cy * T, T, T);
      g.fillStyle = "rgba(120,110,95,.85)";
      if (at(cx, cy - 1) !== "o") for (let i = 0; i < 5; i++) g.fillRect(cx * T + i * 7 + tileHash(cx, cy, i) * 3, cy * T, 5, 2 + tileHash(cx, cy, i + 9) * 4);
      if (at(cx - 1, cy) !== "o") for (let i = 0; i < 5; i++) g.fillRect(cx * T, cy * T + i * 7, 2 + tileHash(cx, cy, i + 5) * 3, 5);
      if (at(cx + 1, cy) !== "o") for (let i = 0; i < 5; i++) g.fillRect(cx * T + T - 3, cy * T + i * 7, 3, 4);
      g.fillStyle = "rgba(0,0,0,.45)"; // the far side's shadow falls into the drop
      if (at(cx, cy - 1) !== "o") g.fillRect(cx * T, cy * T + 4, T, 6);
    }
    // ramparts: cast shadow down-right first, then the stone top
    g.fillStyle = "rgba(20,18,14,.35)";
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) if (at(cx, cy) === "#") g.fillRect(cx * T + 6, cy * T + 6, T, T);
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
      if (at(cx, cy) !== "#") continue;
      const h = tileHash(cx, cy, 7);
      g.fillStyle = `hsl(36,8%,${36 + h * 6}%)`;
      g.fillRect(cx * T, cy * T, T, T);
      g.fillStyle = `hsl(36,8%,${44 + h * 6}%)`; // the coping
      g.fillRect(cx * T + 3, cy * T + 3, T - 6, T - 6);
      g.strokeStyle = "rgba(25,22,18,.55)"; g.lineWidth = 1;
      g.strokeRect(cx * T + 3.5, cy * T + 3.5, T - 7, T - 7);
      if (h > 0.75) { g.fillStyle = "rgba(60,90,45,.6)"; g.fillRect(cx * T + 4, cy * T + 4 + h * 10, 8, 5); } // ivy
    }
  }

  // ------------------------------------------------------------------------------- drawing
  function drawSkiff(g2: CanvasRenderingContext2D, s: SkiffDraw, mine: boolean, now: number) {
    fallLook(s.fa, look);
    const R = PHYS.radius;
    // the shadow: never rotated, a fixed offset down-right (art brief)
    if (look.shadow > 0) {
      g2.globalAlpha = 0.35 * look.shadow;
      g2.fillStyle = "#000";
      g2.beginPath(); g2.ellipse(s.x + 5, s.y + 7, 15 * look.scale, 10 * look.scale, 0, 0, Math.PI * 2); g2.fill();
    }
    g2.globalAlpha = look.alpha;
    g2.save();
    g2.translate(s.x, s.y);
    g2.rotate(s.hd + look.tilt);
    g2.scale(look.scale, look.scale);
    const L = HULL_LEN / 2, B = 8;
    // keel glow under the hull
    g2.fillStyle = "rgba(207,239,255,.25)";
    g2.beginPath(); g2.ellipse(-2, 0, L + 3, B + 3, 0, 0, Math.PI * 2); g2.fill();
    // hull: oak planks, a pointed bow
    g2.fillStyle = "#6b5640";
    g2.beginPath(); g2.moveTo(L, 0); g2.quadraticCurveTo(L * 0.4, -B, -L, -B * 0.8); g2.lineTo(-L, B * 0.8);
    g2.quadraticCurveTo(L * 0.4, B, L, 0); g2.fill();
    g2.fillStyle = "#806a50";
    g2.fillRect(-L + 3, -B * 0.45, L * 1.4, B * 0.9);
    // the dyed stripe and sail (the team read)
    g2.fillStyle = DYES[s.tm] ?? "#888";
    g2.fillRect(-L + 2, -B * 0.8, L * 1.5, 2);
    g2.fillRect(-L + 2, B * 0.8 - 2, L * 1.5, 2);
    g2.fillRect(-6, -7, 9, 14);
    g2.fillStyle = "rgba(255,255,255,.35)";
    g2.fillRect(-4, -1, 5, 2);
    if (look.dark > 0) {
      g2.globalAlpha = look.alpha * look.dark * 0.8; // alpha, not an rgba string per frame (C4)
      g2.fillStyle = "#07080c"; g2.fillRect(-L - 2, -B - 2, 2 * L + 4, 2 * B + 4);
      g2.globalAlpha = look.alpha;
    }
    g2.restore();
    // the prow crystal + aim spur: its own rotation, to the mouse aim
    if (s.fa <= 0) {
      const px = s.x + Math.cos(s.hd) * (L - 2), py = s.y + Math.sin(s.hd) * (L - 2);
      g2.strokeStyle = MAGIC; g2.lineWidth = 2;
      g2.beginPath(); g2.moveTo(px, py); g2.lineTo(px + Math.cos(s.a) * 8, py + Math.sin(s.a) * 8); g2.stroke();
      g2.fillStyle = MAGIC;
      g2.beginPath(); g2.arc(px, py, 3, 0, Math.PI * 2); g2.fill();
    }
    // the banner a carrier tows (bigger than the sail: a carrier is seen first)
    if (s.fl >= 0) {
      const bx = s.x - Math.cos(s.hd) * (L + 2), by = s.y - Math.sin(s.hd) * (L + 2);
      const wave = Math.sin(now / 120) * 2;
      g2.strokeStyle = "#3a2e22"; g2.lineWidth = 2;
      g2.beginPath(); g2.moveTo(bx, by); g2.lineTo(bx, by - 16); g2.stroke();
      g2.fillStyle = DYES[s.fl];
      g2.beginPath(); g2.moveTo(bx, by - 16); g2.lineTo(bx - 13, by - 13 + wave); g2.lineTo(bx, by - 8); g2.fill();
    }
    if (s.sh) { // the spawn ward
      g2.globalAlpha = 0.55 + 0.25 * Math.sin(now / 90);
      g2.strokeStyle = MAGIC; g2.lineWidth = 2;
      g2.beginPath(); g2.arc(s.x, s.y, R + 6, 0, Math.PI * 2); g2.stroke();
    }
    g2.globalAlpha = 1;
    if (mine && s.fa <= 0) { g2.strokeStyle = "rgba(255,255,255,.7)"; g2.lineWidth = 1; g2.beginPath(); g2.arc(s.x, s.y, R + 10, 0, Math.PI * 2); g2.stroke(); }
  }

  function drawBanner(g2: CanvasRenderingContext2D, f: any, now: number) {
    if (f.st === "carried") return; // drawn on the carrier
    const wave = Math.sin(now / 150 + f.tm) * 2;
    g2.strokeStyle = "#3a2e22"; g2.lineWidth = 3;
    g2.beginPath(); g2.moveTo(f.x, f.y); g2.lineTo(f.x, f.y - 26); g2.stroke();
    g2.fillStyle = DYES[f.tm];
    g2.beginPath(); g2.moveTo(f.x, f.y - 26); g2.lineTo(f.x + 18, f.y - 21 + wave); g2.lineTo(f.x, f.y - 14); g2.fill();
    if (f.st === "dropped") { g2.strokeStyle = FRINGE[f.tm]; g2.lineWidth = 1.5; g2.beginPath(); g2.arc(f.x, f.y, 14, 0, Math.PI * 2); g2.stroke(); }
  }

  function onEvents(evs: any[], me: any, now: number) {
    const myTeam = me?.tm;
    for (const e of evs) {
      if (e.k === "shot") play("zap1|zap2", { vol: e.pid === me?.id ? 0.18 : 0.08, gap: 0.05 });
      else if (e.k === "hit") { burst(e.x, e.y, FRINGE[e.tm] ?? MAGIC, 8, 90, 300); play("thud1|thud2", { vol: 0.3 }); }
      else if (e.k === "puff") burst(e.x, e.y, "rgba(200,190,170,.9)", 5, 50, 260, 1.6);
      else if (e.k === "ward") burst(e.x, e.y, MAGIC, 6, 70, 260);
      else if (e.k === "fall") { burst(e.x, e.y, "rgba(210,220,230,.6)", 10, 30, 700, 3); play("whoosh2", { vol: 0.4 }); }
      else if (e.k === "spawn") { if (e.x != null) burst(e.x, e.y, MAGIC, 10, 60, 450); }
      else if (e.k === "kill") {
        if (e.x != null) burst(e.x, e.y, "#ffb060", 18, 120, 600, 2.8);
        play("boom2", { vol: e.vid === me?.id || e.kid === me?.id ? 0.5 : 0.2 });
        const name = st?.causes?.[e.w]?.name ?? e.w;
        if (e.w === "chasm") say(`${e.v} fell into a chasm`, "#cfc8b8");
        else say(e.by ? `${e.by} sank ${e.v} (${name})` : `${e.v} went down`, e.bt === myTeam ? "#bfe6a8" : "#ffb0a0");
      } else if (e.k === "flag") {
        const line = flagLine(e, st?.teams ?? TEAM_NAMES);
        if (line) say(line, e.tm === myTeam ? "#ffb0a0" : "#bfe6a8");
        if (e.e === "captured") play("e_cheer", { vol: 0.5 });
        else if (e.e === "taken") play("gong", { vol: 0.35 });
        else if (e.e === "returned") play("level", { vol: 0.3 });
      } else if (e.k === "sudden") { c.toast("Sudden death: the next capture wins", "#ffd43b"); play("gong", { vol: 0.5 }); }
      else if (e.k === "hint") { const t = HINTS[e.h]; if (t) shell.showTip(t, `skimmer-hint-${e.h}`); }
    }
    void now;
  }

  function hudPaint(g: any) {
    const me = g.me;
    const teams = st?.teams ?? TEAM_NAMES;
    const res: any[] = [
      { key: "score", icon: "🏳", value: `${g.score[0]}-${g.score[1]}`, title: scoreText(g.score, teams) },
      { key: "clock", icon: "⏱", value: clockText(g.t, g.sd), title: "time left (most captures wins; a tie goes to sudden death)" },
    ];
    if (me) {
      res.push({ key: "mana", icon: "✦", value: `${me.mana}`, title: `mana: ${shotsLeft(me.mana, st?.bolt_mana ?? 10)} bolts (10 each, refills 25 a second)` });
      res.push({ key: "kd", icon: "⚔", value: `${me.k}/${me.d}`, title: "kills / deaths" });
    }
    shell.resources(res);
    shell.scoreboard(g.board.map((r: any) => ({ name: r.n /* server bot names already end in "(bot)" */, color: DYES[r.tm], score: `${r.c} · ${r.k}/${r.d}`, me: r.id === me?.id })));
    shell.select(me ? {
      title: `${teams[me.tm]} skiff${me.fl >= 0 ? " · carrying the banner" : ""}`,
      rows: [["Hull", `${me.hp}/${st?.hp ?? 100}`], ["Mana", `${me.mana}/${st?.mana_max ?? 100}`], ["Captures", String(me.c)], ["Kills / deaths", `${me.k}/${me.d}`]],
      hint: "WASD thrust (you drift) · mouse aims · hold left click: arcane bolt · V camera",
    } : { title: "Watching" });
    // death screen
    if (me && !me.alive) {
      const d = deathText(me.cause, st?.causes);
      const key = d.title + d.counter;
      if (key !== deathKey) { deathKey = key; deathTitle.textContent = d.title; deathCounter.textContent = d.counter; }
      deathClock.textContent = `Back in ${Math.max(0, me.rs).toFixed(1)} s`;
      death.style.display = "";
    } else if (death.style.display !== "none") { death.style.display = "none"; deathKey = ""; }
    const t = performance.now();
    while (feed.length && t - feed[0].t0 > 7000) feed.shift()!.el.remove();
  }

  /** Step 6: your skiff from this snapshot, replayed forward (only while alive and not falling: a fall and a
   *  respawn are the server's to show). */
  function reconcile(g: any) {
    const me = g.me;
    let row: any = null;
    if (me) for (let i = 0; i < g.s.length; i++) if (g.s[i].id === me.id) { row = g.s[i]; break; }
    if (!isPlayer || !grid || !me || !me.alive || !row || (row.fa ?? 0) > 0) { pred.stop(); return; }
    myThrust = PHYS.thrust * (me.fl >= 0 ? PHYS.carrier_thrust : 1);
    const r0 = performance.now();
    pred.reconcile(me, row.hd, r0, grid, myThrust);
    const p = perf.pred;
    p.reconcileMs = 0.9 * p.reconcileMs + 0.1 * (performance.now() - r0);
    p.replay = pred.replayed; p.gap = Math.round(pred.gap * 10) / 10; p.rtt = Math.round(pred.rttMs()); p.snaps++;
  }

  function bars(g2: CanvasRenderingContext2D, w: number, h: number, me: any) {
    if (!me || !me.alive) return;
    const bw = Math.min(320, w * 0.3), x = (w - bw) / 2, y = h - 30;
    g2.fillStyle = "rgba(10,12,16,.6)"; g2.fillRect(x - 2, y - 2, bw + 4, 24);
    g2.fillStyle = "#7a2a20"; g2.fillRect(x, y, bw, 8);
    g2.fillStyle = "#d9534a"; g2.fillRect(x, y, bw * Math.max(0, me.hp) / (st?.hp ?? 100), 8);
    g2.fillStyle = "#1c3550"; g2.fillRect(x, y + 12, bw, 8);
    g2.fillStyle = MAGIC; g2.fillRect(x, y + 12, bw * manaFrac(me.mana, st?.mana_max ?? 100), 8);
    // a tick per bolt's worth of mana
    g2.fillStyle = "rgba(10,12,16,.7)";
    const n = (st?.mana_max ?? 100) / (st?.bolt_mana ?? 10);
    for (let i = 1; i < n; i++) g2.fillRect(x + (bw * i) / n, y + 12, 1, 8);
  }

  return {
    state(g, events, stat, now) {
      const t0 = performance.now();
      if (stat) { st = stat; chunks = []; grid = new TileGrid(stat.grid, stat.tile); }
      snaps.push(g, now);
      onEvents(g.ev || [], g.me, now);
      void events;
      names.clear();
      for (const r of g.board) names.set(r.id, r.n);
      if (st) reconcile(g);
      hudPaint(g); // the HUD changes only with a snapshot (15 Hz), never per frame (C4)
      perf.ms.net = 0.9 * perf.ms.net + 0.1 * (performance.now() - t0);
    },
    frame(now) {
      const f0 = performance.now();
      if (lastNow) { perf.frames.push(now - lastNow); if (perf.frames.length > 1200) perf.frames.splice(0, 600); }
      const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0;
      lastNow = now;
      shell.fit();
      const g2 = c.g2;
      // sizeCanvas without its tuple (C4)
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = c.canvas.clientWidth, h = c.canvas.clientHeight;
      if (c.canvas.width !== Math.round(w * dpr) || c.canvas.height !== Math.round(h * dpr)) {
        c.canvas.width = Math.round(w * dpr);
        c.canvas.height = Math.round(h * dpr);
      }
      g2.setTransform(dpr, 0, 0, dpr, 0, 0);
      g2.fillStyle = "#0b0d12";
      g2.fillRect(0, 0, w, h);
      if (!snaps.pairInto(now, pr) || !st) return;
      const b = pr.b;
      const g = b;
      const n0 = performance.now();
      const skiffs = blender.blend(pr.a.s, b.s, pr.t);
      const meId = g.me?.id;
      let mine: SkiffDraw | undefined;
      for (let i = 0; i < skiffs.length; i++) if (skiffs[i].id === meId) { mine = skiffs[i]; break; }
      // step 6: your own skiff where the prediction has it (now), everyone else interpolated (110 ms ago)
      if (grid) pred.advance(dt, grid, myThrust);
      if (mine && pred.active) {
        mine.x = pred.drawX(); mine.y = pred.drawY(); mine.hd = pred.drawHd();
        mine.a = Math.atan2(aim.y - mine.y, aim.x - mine.x);
      }
      zoom = gameZoom(h, w, st.w, st.h);
      const vw = w / zoom, vh = h / zoom;
      shell.cameraAvailable(st.w > vw || st.h > vh);
      if (shell.cameraMode === "follow" || !camPrimed) {
        const tx = mine ? mine.x : g.me ? g.me.x : st.w / 2, ty = mine ? mine.y : g.me ? g.me.y : st.h / 2;
        clampCamera(tx, ty, st.w, st.h, vw, vh, camOut);
        cam.x = camOut[0]; cam.y = camOut[1];
        camPrimed = true;
      } else { // manual: the arrow keys pan
        const pan = 700 * dt;
        let px = 0, py = 0;
        if (keys.has("arrowleft")) px -= pan;
        if (keys.has("arrowright")) px += pan;
        if (keys.has("arrowup")) py -= pan;
        if (keys.has("arrowdown")) py += pan;
        clampCamera(cam.x + px, cam.y + py, st.w, st.h, vw, vh, camOut);
        cam.x = camOut[0]; cam.y = camOut[1];
      }
      viewRect(cam.x, cam.y, w, h, zoom, view);
      aim.x = view.x + mouse.x / zoom;
      aim.y = view.y + mouse.y / zoom;
      perf.ms.net = 0.9 * perf.ms.net + 0.1 * (performance.now() - n0);
      // arena: blit the on-screen chunks
      const a0 = performance.now();
      buildChunks(zoom * dpr);
      g2.save();
      g2.scale(zoom, zoom);
      g2.translate(-view.x, -view.y);
      for (const ch of chunks) {
        if (ch.x + ch.w < view.x || ch.x > view.x + view.w || ch.y + ch.h < view.y || ch.y > view.y + view.h) continue;
        g2.drawImage(ch.cv, ch.x, ch.y, ch.w, ch.h);
      }
      perf.ms.arena = 0.9 * perf.ms.arena + 0.1 * (performance.now() - a0);
      // banners, skiffs, bolts
      const s0 = performance.now();
      for (const fl of g.fl) drawBanner(g2, fl, now);
      for (const s of skiffs) drawSkiff(g2, s, s.id === meId, now);
      // bolts fly straight: placed at render time from the newer snapshot (behind it when blending toward it)
      const since = Math.max(-0.2, Math.min(0.2, (now - snaps.delay - pr.bt) / 1000));
      for (const bo of g.b) {
        boltAt(bo, since, bolt);
        const bx = bolt.x, by = bolt.y;
        const sp = Math.hypot(bo[3], bo[4]) || 1;
        const tx = bx - (bo[3] / sp) * 14, ty = by - (bo[4] / sp) * 14;
        g2.strokeStyle = FRINGE[bo[5]] ?? MAGIC; g2.lineWidth = 4; g2.globalAlpha = 0.55;
        g2.beginPath(); g2.moveTo(tx, ty); g2.lineTo(bx, by); g2.stroke();
        g2.strokeStyle = MAGIC; g2.lineWidth = 1.6; g2.globalAlpha = 1;
        g2.beginPath(); g2.moveTo(tx, ty); g2.lineTo(bx, by); g2.stroke();
      }
      // names and hull bars
      g2.font = "600 11px system-ui, sans-serif";
      g2.textAlign = "center";
      for (const s of skiffs) {
        if (s.fa > 0) continue;
        const name = names.get(s.id);
        if (name) { g2.fillStyle = s.id === meId ? "#fff" : "#efe8d8"; g2.fillText(name, s.x, s.y - 24); }
        g2.fillStyle = "rgba(0,0,0,.55)"; g2.fillRect(s.x - 15, s.y - 21, 30, 3);
        g2.fillStyle = s.hp > 40 ? "#8fd18a" : "#e86a5a"; g2.fillRect(s.x - 15, s.y - 21, 30 * s.hp / (st.hp || 100), 3);
      }
      perf.ms.ships = 0.9 * perf.ms.ships + 0.1 * (performance.now() - s0);
      // particles
      const p0 = performance.now();
      const pnow = performance.now();
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = parts[i];
        if (!p.on) continue;
        const k = (pnow - p.t0) / p.life;
        if (k >= 1) { p.on = false; continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        g2.globalAlpha = 1 - k;
        g2.fillStyle = p.c;
        g2.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
      g2.globalAlpha = 1;
      g2.restore();
      perf.ms.fx = 0.9 * perf.ms.fx + 0.1 * (performance.now() - p0);
      const h0 = performance.now();
      bars(g2, w, h, g.me);
      perf.ms.hud = 0.9 * perf.ms.hud + 0.1 * (performance.now() - h0);
      perf.ms.total = 0.9 * perf.ms.total + 0.1 * (performance.now() - f0);
    },
    destroy() {
      clearInterval(timer);
      clearInterval(heapTimer);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      window.removeEventListener("pointerup", pu);
      c.canvas.removeEventListener("pointermove", pm);
      c.canvas.removeEventListener("pointerdown", pd);
      c.canvas.removeEventListener("contextmenu", cm);
      feedEl.remove(); death.remove();
      shell.destroy();
    },
  };
}
