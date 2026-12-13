// Skimmer Skirmish (docs/arcade/skimmer-skirmish.md): teams of hover-skiffs play capture the flag in a top-down stone
// arena. WASD moves at full speed and stops when you let go (v2: no momentum), the mouse aims the prow crystal, hold the left button for arcane
// bolts (mana), hold the right button for your special (v2 step 6: picked in the bottom HUD's selector, Q or a click, at your
// base or in the holding pen). V switches the camera. No popups (owner 2026-12-13): news goes on the HUD's message line. No fog of war (owner 2026-12-12), except enemy rune traps (the server sends one
// only within 3 tiles in the clear).
// Server-authoritative: this sends intent and draws the server's view. Your own skiff is predicted (step 6: it moves
// the moment you press, with the server's formulas, and is reconciled to each snapshot; skimmerLogic OwnPredictor);
// everyone else is interpolated. Step 3 draws flat-shape skiffs in the team dyes until the art of step 5; the arena is
// drawn once into cached chunk canvases (C1, C2). The draw loop allocates nothing per frame (C4): the HUD is painted
// once per snapshot, bolts and the camera use scratch objects.
import { play } from "../audio";
import { Snapshots } from "../util";
import { Hud } from "./hud";
import {
  CAMERA_KEY, CHUNK, DYES, FRINGE, HULL_LEN, InputSeq, MAGIC, OwnPredictor, PHYS, SkiffBlender, TEAM_NAMES,
  TileGrid, boltAt, chunkPad, chunkRects, chunkScale, panCamera, clockText, deathText, fallLook, flagLine, gameZoom,
  manaFrac, scoreText, shipSpeed, shotsLeft, tileHash, viewRect, type Causes, type FallLook, type SkiffDraw,
  SELECT_KEY, MSG_TEXT, MessageLine, PICK_REFUSED, canPick, flaskLift, nextSpecial, pickLine, specialRows, specialText,
  wispAt, type SpecialInfo,
  CURRENT_CHARS, CURRENT_DIRS, PORTAL_CHARS, bannerDye, PLATFORM_MARGIN, PLATFORM_RIM, PLATFORM_SHADOW, layerBytes,
} from "./skimmerLogic";
import { buildGalaxy, drawGalaxy, type GalaxyLayer } from "./skimmerSpace";
import { buildSkiffAtlas, drawSkiffSprite, loadSkiffTextures, type SkiffAtlas, type SkiffCam } from "./skiffGen";
import { SKIFF_LOOK, SkiffMotion, newPose, skiffPose } from "./skiffGenLogic";
import { type GameClient, type GameCtx } from "./types";

interface Static {
  arena: string; tile: number; grid: string[]; w: number; h: number; stands: number[][]; base_zone: number;
  capture_r: number; teams: string[]; mana_max: number; bolt_mana: number; hp: number; respawn: number;
  causes: Causes;
  specials?: Record<string, SpecialInfo>; special_ids?: string[]; flask_flight?: number; splash?: number; trap_r?: number;
  mode?: string; neutral?: number[] | null; obelisks?: number[][]; portal_cd?: number;
}
/** Placeholder colours per portal pair (step 10's art replaces them): a pair shares its colour and letter. */
const PORTAL_COLORS = ["#b78cff", "#5fd3c6", "#ffb35c", "#ff7aa8"];
const WISP_SPEED = 300; // the server's SEEKER speed (px/s), for drawing between snapshots
const BEAM_MS = 220; // how long a beam's line stays on screen
interface Beam { pts: number[]; t0: number; tm: number; on: boolean }

/** Frame-part timings (tech B2: net / ships / fx / arena / hud, ms), read by scripts/skimmer-bench.mjs; `pred`: the
 *  prediction's last replay (ticks), gap (px), round trip (ms) and reconcile cost (ms, C6); `heap`: used JS heap (MB)
 *  once a second where the browser reports it (C4's 2-minute heap check). */
export interface SkimPerf {
  ms: Record<string, number>; frames: number[];
  /** v2 step 5 (V6): the camera centre, the offscreen canvases' total (MB), the galaxy layers built */
  cam: { x: number; y: number }; offscreenMB: number; layers: number;
  pred: { replay: number; gap: number; rtt: number; reconcileMs: number; snaps: number };
  heap: number[];
}

interface Particle { x: number; y: number; vx: number; vy: number; t0: number; life: number; c: string; r: number; on: boolean }
const MAX_PARTICLES = 300; // C4: pooled
const WAKE_STEP = 9; // px of travel per wake mote
const WAKE_LIFE = 500; // ms (art brief: the wake fades in 0.5 s)
const WAKE_COLOR = "rgba(207,239,255,.5)";

export default function skimmer(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(100);
  const isPlayer = c.role === "player";
  const shell = new Hud(c, { game: "skimmer-skirmish", camera: "follow", cameraKey: CAMERA_KEY });
  const blender = new SkiffBlender();
  const input = new InputSeq();
  const keys = new Set<string>();
  const mouse = { x: 0, y: 0, down: false, right: false };
  const aim = { x: 0, y: 0 };
  const parts: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({ x: 0, y: 0, vx: 0, vy: 0, t0: 0, life: 0, c: "", r: 0, on: false }));
  const perf: SkimPerf = { ms: { net: 0, ships: 0, fx: 0, arena: 0, hud: 0, total: 0 }, frames: [],
    cam: { x: 0, y: 0 }, offscreenMB: 0, layers: 0,
    pred: { replay: 0, gap: 0, rtt: -1, reconcileMs: 0, snaps: 0 }, heap: [] };
  const pred = new OwnPredictor();
  let grid: TileGrid | null = null;
  let mySpeed: number = shipSpeed(false); // a flag carrier's is 2/3 (the server's speed_of)
  const names = new Map<string, string>(); // id -> name, refilled per snapshot (C4: no board.find per skiff per frame)
  // scratch objects for the draw loop (C4)
  const pr = { a: undefined as any, b: undefined as any, t: 0, bt: 0 };
  const camOut: [number, number] = [0, 0];
  const view = { x: 0, y: 0, w: 0, h: 0 };
  const bolt = { x: 0, y: 0 };
  const beams: Beam[] = Array.from({ length: 16 }, () => ({ pts: [], t0: 0, tm: 0, on: false })); // pooled
  let lastMe: any = null;
  // v2 step 6: the special selector (bottom HUD tiles; Q cycles). The server's can_shop gates it (me.shop: base or
  // pen); a tile is a HUD button, so a click on it never reaches the canvas and never fires
  let tilesFor = "";
  const pick = (id: string | null) => {
    if (!id || !isPlayer) return;
    if (!canPick(lastMe)) { msg.post(PICK_REFUSED, performance.now()); paintMsg(); return; }
    send({ special: id });
    const row = specialRows(st?.special_ids, st?.specials, id).find((r) => r.id === id);
    if (row) { msg.post(pickLine(row), performance.now()); paintMsg(); }
  };
  const paintTiles = () => {
    const rows = specialRows(st?.special_ids, st?.specials, lastMe?.sp);
    const key = rows.map((r) => r.id).join();
    if (key !== tilesFor) {
      tilesFor = key;
      shell.setTiles(rows.map((r) => ({ key: r.id, hot: SELECT_KEY.toUpperCase(), label: r.name, icon: r.icon,
        desc: "", onClick: () => pick(r.id) })));
    }
    const open = canPick(lastMe);
    for (const r of rows) shell.bar.update(r.id, { on: r.held, disabled: !open, cost: r.held ? specialText(lastMe?.spcd ?? 0) : "" });
  };
  const look: FallLook = { scale: 1, tilt: 0, dark: 0, shadow: 1, alpha: 1 };
  // step 4: the generated skiff (skiffGen): built once at load for this match's teams; the flat shapes until it's ready
  let atlas: SkiffAtlas | null = null;
  let atlasFor = 0; // the team count it was built for
  const motions = new Map<string, SkiffMotion>(); // per skiff id, reused every frame (C4)
  const wakeAt = new Map<string, number>(); // px travelled since the last wake mote
  const pose = newPose();
  const skCam: SkiffCam = { k: 1, ox: 0, oy: 0 };
  let frameDt = 0;
  const startAtlas = (teams: number) => {
    if (atlasFor === teams || typeof Image === "undefined") return;
    atlasFor = teams;
    loadSkiffTextures().then((tex) => {
      atlas = buildSkiffAtlas(SKIFF_LOOK, DYES.slice(0, Math.max(2, teams)), tex);
      perf.ms.atlas = atlas.ms;
    }).catch(() => { atlasFor = 0; });
  };
  (window as any).__skimPerf = perf;
  let st: Static | null = null;
  let chunks: { x: number; y: number; w: number; h: number; cv: HTMLCanvasElement }[] = [];
  let chunkAt = 0; // the chunk scale they were drawn at
  let galaxy: GalaxyLayer[] | null = null; // built once, on the first frame (V6)
  let lastNow = 0;
  let cam = { x: 0, y: 0 };
  let zoom = 1;
  let camPrimed = false;

  // ------------------------------------------------------------------------------- bottom HUD (v2 step 6)
  // Inside the shared bottom panel's fixed-size left column (never over the map): hull (red) and energy (blue) bars,
  // then the one message line (textContent only, S4/V7). The panel's own selection text is not used.
  const box = document.createElement("div");
  box.classList.add("sk-box");
  box.style.cssText = "display:flex;flex-direction:column;gap:6px;height:100%;font:600 12px system-ui,sans-serif;color:#e8e4da";
  const mkBar = (fill: string, back: string) => {
    const row = document.createElement("div");
    row.style.cssText = `position:relative;height:16px;background:${back};border:1px solid #0a0c10;border-radius:2px;overflow:hidden`;
    const f = document.createElement("div");
    f.style.cssText = `position:absolute;left:0;top:0;bottom:0;width:0;background:${fill}`;
    const t = document.createElement("span");
    t.style.cssText = "position:absolute;left:6px;top:0;line-height:16px;font-size:11px;text-shadow:0 1px 1px #000";
    row.append(f, t);
    box.append(row);
    return { f, t };
  };
  const hpBar = mkBar("#d9534a", "#4a1814");
  const enBar = mkBar("#3d7bff", "#10203f");
  const msgEl = document.createElement("div");
  msgEl.classList.add("sk-msg");
  msgEl.style.cssText = "flex:1;min-height:0;overflow:hidden;font-weight:500;line-height:1.35;color:#efe8d8";
  box.append(msgEl);
  shell.bar.status.style.display = "none";
  shell.bar.status.parentElement?.append(box);
  // the scoreboard: team scores and each player's captures · kills/deaths, at the bottom panel's right end (never over
  // the map); rows are reused, text set with textContent only
  const board = document.createElement("div");
  board.classList.add("sk-board");
  board.style.cssText = "margin-left:auto;flex:none;width:300px;display:flex;flex-direction:column;gap:2px;overflow:hidden;" +
    "font:600 11px system-ui,sans-serif;color:#e8e4da";
  const boardHead = document.createElement("div");
  boardHead.style.cssText = "font-size:13px;margin-bottom:2px";
  const boardRows = document.createElement("div");
  boardRows.style.cssText = "display:grid;grid-template-columns:1fr 1fr;column-gap:10px;row-gap:1px";
  board.append(boardHead, boardRows);
  shell.bar.el.append(board);
  const rowEls: HTMLDivElement[] = [];
  const paintBoard = (g: any, teams: string[]) => {
    const head = scoreText(g.score, teams);
    if (boardHead.textContent !== head) boardHead.textContent = head;
    const rows = g.board as any[];
    while (rowEls.length < rows.length) {
      const d = document.createElement("div");
      d.style.cssText = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
      boardRows.append(d); rowEls.push(d);
    }
    for (let i = 0; i < rowEls.length; i++) {
      const r = rows[i], d = rowEls[i];
      const t = r ? `${r.n}  ${r.c} · ${r.k}/${r.d}` : ""; // server bot names already end in "(bot)"
      if (d.textContent !== t) d.textContent = t;
      const col = r ? (r.id === g.me?.id ? "#ffffff" : FRINGE[r.tm] ?? "#ccc") : "";
      if (d.style.color !== col) d.style.color = col;
    }
  };
  const msg = new MessageLine();
  let penLeft = "";
  const paintMsg = () => {
    const t = msg.text(performance.now(), penLeft);
    if (msgEl.textContent !== t) msgEl.textContent = t;
  };
  const say = (text: string) => { msg.post(text, performance.now()); paintMsg(); };

  // ------------------------------------------------------------------------------- input
  const send = (extra?: Record<string, unknown>) => {
    if (!isPlayer) return;
    const cmd = input.command(keys, aim.x, aim.y, mouse.down, mouse.right);
    pred.input(cmd.seq, cmd.mx, cmd.my, performance.now()); // predict with exactly what the server gets
    c.send(extra ? { ...cmd, ...extra } : cmd as unknown as Record<string, unknown>);
  };
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === " " || k.startsWith("arrow")) e.preventDefault();
    if (!e.repeat && k === SELECT_KEY) { pick(nextSpecial(st?.special_ids, lastMe?.sp)); return; }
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
  const pd = (e: PointerEvent) => {
    pm(e);
    if (e.button === 0) { mouse.down = true; send(); }
    if (e.button === 2) { mouse.right = true; send(); }
  };
  const pu = (e: PointerEvent) => {
    if (e.button === 0) { mouse.down = false; send(); }
    if (e.button === 2) { mouse.right = false; send(); }
  };
  const cm = (e: Event) => e.preventDefault();
  const blur = () => { keys.clear(); mouse.down = false; mouse.right = false; };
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
    // v2 step 5: the chunks cover the platform plus a margin, which holds its rim and drop shadow (baked, V6); past
    // them the canvas shows the galaxy
    const M = PLATFORM_MARGIN, W = st.w + 2 * M, H = st.h + 2 * M;
    const s = chunkScale(W, H, dprZoom);
    if (chunks.length && Math.abs(s - chunkAt) < 0.05) return;
    chunkAt = s;
    const pad = chunkPad(s);
    let bytes = 0;
    chunks = chunkRects(W, H, CHUNK).map((r0) => {
      // overlap the next chunk by >= 2 device px (no 1 px seams where fractional blits meet); not past the margin
      const r = { x: r0.x - M, y: r0.y - M, w: Math.min(r0.w + pad, W - r0.x), h: Math.min(r0.h + pad, H - r0.y) };
      const cv = document.createElement("canvas");
      cv.width = Math.ceil(r.w * s);
      cv.height = Math.ceil(r.h * s);
      const g = cv.getContext("2d")!;
      g.setTransform(s, 0, 0, s, -r.x * s, -r.y * s);
      drawTiles(g, r);
      bytes += cv.width * cv.height * 4;
      return { ...r, w: cv.width / s, h: cv.height / s, cv }; // blit the canvas at its exact scale
    });
    perf.offscreenMB = Math.round((bytes + layerBytes()) / 1e5) / 10;
  }

  function drawTiles(g: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }) {
    const T = st!.tile, grid = st!.grid;
    // "~" (step-4 legend), "o" and everything past the grid is open space: nothing is drawn there, the galaxy shows
    const at = (cx: number, cy: number) => (cy >= 0 && cy < grid.length && cx >= 0 && cx < grid[0].length ? grid[cy][cx] : "~");
    // low walls ("o") are windows onto space too (owner's screenshots: the holes you shoot across show the galaxy)
    const deck = (cx: number, cy: number) => { const c = at(cx, cy); return c !== "~" && c !== "o"; };
    const x0 = Math.floor(r.x / T) - 1, y0 = Math.floor(r.y / T) - 1;
    const x1 = Math.ceil((r.x + r.w) / T) + 1, y1 = Math.ceil((r.y + r.h) / T) + 1;
    // the platform floats in space (owner 2026-12-13) and need not be a rectangle: its drop shadow on the void is the
    // union of its tiles shifted down-right, filled as one path per softness step (even alpha where tiles meet; no
    // shadowBlur), then a hull rim on every deck edge that faces space; baked here once, never per frame (V6)
    const S = PLATFORM_SHADOW, RIM = PLATFORM_RIM, SR = Math.ceil(S / T) + 1;
    for (const [d, grow, a] of [[S + 6, -2, 0.12], [S, 2, 0.16], [S - 6, 6, 0.12]] as const) {
      g.beginPath();
      for (let cy = y0 - SR; cy < y1; cy++) for (let cx = x0 - SR; cx < x1; cx++) {
        if (deck(cx, cy)) g.rect(cx * T + d - grow, cy * T + d - grow, T + 2 * grow, T + 2 * grow);
      }
      g.fillStyle = `rgba(0,0,0,${a})`;
      g.fill("nonzero");
    }
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
      if (!deck(cx, cy)) continue;
      const X = cx * T, Y = cy * T;
      const up = !deck(cx, cy - 1), dn = !deck(cx, cy + 1), lf = !deck(cx - 1, cy), rt = !deck(cx + 1, cy);
      g.fillStyle = "#2b3140";
      if (up) g.fillRect(X - (lf ? RIM : 0), Y - RIM, T + (lf ? RIM : 0) + (rt ? RIM : 0), RIM);
      if (dn) g.fillRect(X - (lf ? RIM : 0), Y + T, T + (lf ? RIM : 0) + (rt ? RIM : 0), RIM);
      if (lf) g.fillRect(X - RIM, Y, RIM, T);
      if (rt) g.fillRect(X + T, Y, RIM, T);
      g.fillStyle = "#56617a"; // the lit outer edge (light from the top left)
      if (up) g.fillRect(X - (lf ? RIM : 0), Y - RIM, T + (lf ? RIM : 0) + (rt ? RIM : 0), 1.5);
      if (lf) g.fillRect(X - RIM, Y - (up ? RIM : 0), 1.5, T + (up ? RIM : 0));
      g.fillStyle = "rgba(120,200,255,.6)"; // running lights
      if (up && (cx & 1) === 0) g.fillRect(X + T / 2 - 1, Y - RIM + 2, 3, 2);
      if (dn && (cx & 1) === 0) g.fillRect(X + T / 2 - 1, Y + T + RIM - 4, 3, 2);
      if (lf && (cy & 1) === 0) g.fillRect(X - RIM + 2, Y + T / 2 - 1, 2, 3);
      if (rt && (cy & 1) === 0) g.fillRect(X + T + RIM - 4, Y + T / 2 - 1, 2, 3);
    }
    // deck plates: flat grey metal (owner's screenshots), faint seams, the odd rivet; walls stand on plating too
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
      if (!deck(cx, cy)) continue;
      const h = tileHash(cx, cy);
      g.fillStyle = `hsl(220,4%,${27 + h * 3}%)`;
      g.fillRect(cx * T, cy * T, T, T);
      g.fillStyle = `rgba(255,255,255,${0.02 + tileHash(cx, cy, 1) * 0.03})`; // speckle wear
      g.fillRect(cx * T + tileHash(cx, cy, 5) * (T - 6), cy * T + tileHash(cx, cy, 6) * (T - 6), 4, 3);
      if ((cx & 1) === 0) { g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(cx * T, cy * T, 1, T); } // 2x2-tile plate seams
      if ((cy & 1) === 0) { g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(cx * T, cy * T, T, 1); }
      if (tileHash(cx, cy, 3) > 0.85) { g.fillStyle = "rgba(200,205,215,.25)"; g.fillRect(cx * T + 3, cy * T + 3, 2, 2); }
    }
    // the windows' frames: a brick-like trim inside each deck edge that faces a hole or space
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
      if (!deck(cx, cy)) continue;
      const X = cx * T, Y = cy * T;
      g.fillStyle = "#5c5650";
      if (!deck(cx, cy - 1)) g.fillRect(X, Y, T, 4);
      if (!deck(cx, cy + 1)) g.fillRect(X, Y + T - 4, T, 4);
      if (!deck(cx - 1, cy)) g.fillRect(X, Y, 4, T);
      if (!deck(cx + 1, cy)) g.fillRect(X + T - 4, Y, 4, T);
      g.fillStyle = "rgba(0,0,0,.35)"; // the brick joints
      if (!deck(cx, cy - 1)) for (let k = 0; k < T; k += 8) g.fillRect(X + k + ((cx & 1) * 4), Y, 1, 4);
      if (!deck(cx, cy + 1)) for (let k = 0; k < T; k += 8) g.fillRect(X + k + ((cx & 1) * 4), Y + T - 4, 1, 4);
      if (!deck(cx - 1, cy)) for (let k = 0; k < T; k += 8) g.fillRect(X, Y + k + ((cy & 1) * 4), 4, 1);
      if (!deck(cx + 1, cy)) for (let k = 0; k < T; k += 8) g.fillRect(X + T - 4, Y + k + ((cy & 1) * 4), 4, 1);
    }
    // step 9 map pieces (placeholder shapes until the art of step 10)
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
      const ch = at(cx, cy);
      const k = CURRENT_CHARS.indexOf(ch);
      if (k >= 0) { // ley current: a teal wash and a chevron along the push
        const [dx, dy] = CURRENT_DIRS[k], mx = cx * T + T / 2, my = cy * T + T / 2;
        g.fillStyle = "rgba(70,190,200,.28)"; g.fillRect(cx * T, cy * T, T, T);
        g.strokeStyle = "rgba(150,240,245,.85)"; g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(mx - dx * 6 - dy * 7, my - dy * 6 - dx * 7); g.lineTo(mx + dx * 5, my + dy * 5); g.lineTo(mx - dx * 6 + dy * 7, my - dy * 6 + dx * 7);
        g.stroke();
      }
      const p = PORTAL_CHARS.indexOf(ch);
      if (p >= 0) { // portal stone: a ring in its pair's colour, the pair's letter in the middle
        const mx = cx * T + T / 2, my = cy * T + T / 2;
        g.fillStyle = "#4a4640"; g.beginPath(); g.arc(mx, my, T * 0.46, 0, Math.PI * 2); g.fill();
        g.strokeStyle = PORTAL_COLORS[p]; g.lineWidth = 3; g.beginPath(); g.arc(mx, my, T * 0.38, 0, Math.PI * 2); g.stroke();
        g.fillStyle = PORTAL_COLORS[p]; g.font = "700 13px serif"; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(ch.toUpperCase(), mx, my + 1);
      }
    }
    if (st!.neutral) { // the neutral banner stand: an ivory ring and plinth
      const [nx, ny] = st!.neutral;
      g.strokeStyle = "rgba(239,232,216,.7)"; g.lineWidth = 2;
      g.beginPath(); g.arc(nx, ny, st!.capture_r * 0.6, 0, Math.PI * 2); g.stroke();
      g.fillStyle = "#857c6c"; g.fillRect(nx - 7, ny - 7, 14, 14);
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
    // low walls (v2, the old chasm tiles): windows onto space (left undrawn above, framed in trim); ships can't cross,
    // shots fly over
    // holding pens (v2 step 3, placeholder look until the space art): a dark bay edged in the team dye
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
      const pc = at(cx, cy);
      if (pc !== "[" && pc !== "]") continue;
      g.fillStyle = "#14161c"; g.fillRect(cx * T, cy * T, T, T);
      g.strokeStyle = DYES[pc === "[" ? 0 : 1]; g.lineWidth = 2; g.globalAlpha = 0.7;
      g.strokeRect(cx * T + 3, cy * T + 3, T - 6, T - 6);
      g.globalAlpha = 1;
    }
    // walls: thin raised metal rails along each run of wall tiles (owner's screenshots), a post where runs meet; the
    // shadow falls down-right first
    const wall = (cx: number, cy: number) => { const c = at(cx, cy); return c === "#" || c === "%"; };
    const RW = 10, R0 = (T - RW) / 2;
    const rails = (dx: number, col: (cx: number, cy: number) => string) => {
      for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
        if (!wall(cx, cy)) continue;
        const X = cx * T + dx, Y = cy * T + dx;
        g.fillStyle = col(cx, cy);
        g.fillRect(X + R0, Y + R0, RW, RW); // the post
        if (wall(cx + 1, cy)) g.fillRect(X + R0, Y + R0, T, RW);
        if (wall(cx, cy + 1)) g.fillRect(X + R0, Y + R0, RW, T);
      }
    };
    rails(4, () => "rgba(0,0,0,.4)");
    rails(0, (cx, cy) => (at(cx, cy) === "%" ? "#8fb4d8" : "#6d7078"));
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) { // the lit top edge of each rail
      if (!wall(cx, cy)) continue;
      const X = cx * T, Y = cy * T, warded = at(cx, cy) === "%";
      g.fillStyle = warded ? "rgba(200,240,255,.95)" : "#a3a6ae";
      g.fillRect(X + R0, Y + R0, wall(cx + 1, cy) ? T : RW, 2);
      g.fillRect(X + R0, Y + R0, 2, wall(cx, cy + 1) ? T : RW);
      if (warded) { g.fillStyle = "rgba(120,190,255,.5)"; g.fillRect(X + R0 - 2, Y + R0 - 2, RW + 4, RW + 4); } // bounce wall: a bright edge
    }
  }

  // ------------------------------------------------------------------------------- drawing
  function drawSkiff(g2: CanvasRenderingContext2D, s: SkiffDraw, mine: boolean, now: number) {
    const R = PHYS.radius;
    if (atlas) {
      let m = motions.get(s.id);
      if (!m) { m = new SkiffMotion(s.id); motions.set(s.id, m); }
      // your own thrust is known (the keys); everyone else's is read from their acceleration
      const own = mine ? keys.has("w") || keys.has("a") || keys.has("s") || keys.has("d") : null;
      const stt = m.update(frameDt, s.hd, s.a, s.vx, s.vy, s.hp, s.sh, s.fl >= 0, s.fa, own);
      skiffPose(SKIFF_LOOK, stt, now / 1000, pose);
      drawSkiffSprite(g2, atlas, s.tm, pose, s.x, s.y, skCam);
      // the wake: faint cyan motes left along the velocity (C4: pooled particles), more the faster it goes
      if (s.fa <= 0) {
        const sp = Math.hypot(s.vx, s.vy);
        const w = (wakeAt.get(s.id) ?? 0) + sp * frameDt;
        if (w > WAKE_STEP && sp > 20) {
          const bx = s.x - Math.cos(s.hd) * HULL_LEN * 0.45, by = s.y - Math.sin(s.hd) * HULL_LEN * 0.45;
          burst(bx, by, WAKE_COLOR, 1, 12, WAKE_LIFE, 1.3);
          wakeAt.set(s.id, w - WAKE_STEP);
        } else wakeAt.set(s.id, w);
      }
      drawCarry(g2, s, now);
      if (mine && s.fa <= 0) { g2.strokeStyle = "rgba(255,255,255,.7)"; g2.lineWidth = 1; g2.beginPath(); g2.arc(s.x, s.y, R + 10, 0, Math.PI * 2); g2.stroke(); }
      return;
    }
    fallLook(s.fa, look);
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
    drawCarry(g2, s, now);
    if (s.sh) { // the spawn ward
      g2.globalAlpha = 0.55 + 0.25 * Math.sin(now / 90);
      g2.strokeStyle = MAGIC; g2.lineWidth = 2;
      g2.beginPath(); g2.arc(s.x, s.y, R + 6, 0, Math.PI * 2); g2.stroke();
    }
    g2.globalAlpha = 1;
    if (mine && s.fa <= 0) { g2.strokeStyle = "rgba(255,255,255,.7)"; g2.lineWidth = 1; g2.beginPath(); g2.arc(s.x, s.y, R + 10, 0, Math.PI * 2); g2.stroke(); }
  }

  /** The banner a carrier tows (bigger than the sail: a carrier is seen first); step 5 replaces it. */
  function drawCarry(g2: CanvasRenderingContext2D, s: SkiffDraw, now: number) {
    const L = HULL_LEN / 2;
    if (s.fl >= 0) {
      const bx = s.x - Math.cos(s.hd) * (L + 2), by = s.y - Math.sin(s.hd) * (L + 2);
      const wave = Math.sin(now / 120) * 2;
      g2.strokeStyle = "#3a2e22"; g2.lineWidth = 2;
      g2.beginPath(); g2.moveTo(bx, by); g2.lineTo(bx, by - 16); g2.stroke();
      g2.fillStyle = bannerDye(s.fl);
      g2.beginPath(); g2.moveTo(bx, by - 16); g2.lineTo(bx - 13, by - 13 + wave); g2.lineTo(bx, by - 8); g2.fill();
    }
  }

  // ------------------------------------------------------------------------------- obelisks (step 9; Switches)
  function drawObelisks(g2: CanvasRenderingContext2D, ob: number[][] | undefined, now: number) {
    const spots = st?.obelisks;
    if (!spots || !ob) return;
    for (let i = 0; i < spots.length && i < ob.length; i++) {
      const [x, y] = spots[i], [own, by, hold] = ob[i];
      g2.fillStyle = "#5b5850"; g2.fillRect(x - 6, y - 18, 12, 24); // the stone
      g2.fillStyle = own >= 0 ? DYES[own] : "#9a948a"; g2.fillRect(x - 4, y - 14, 8, 8); // the owner's swatch
      if (by >= 0) { // a claim in progress: a ring filling over the claim time
        g2.strokeStyle = FRINGE[by] ?? MAGIC; g2.lineWidth = 3;
        g2.beginPath(); g2.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, hold), false); g2.stroke();
      }
      g2.globalAlpha = 0.35 + 0.15 * Math.sin(now / 300 + i);
      g2.strokeStyle = own >= 0 ? FRINGE[own] : "#cfc8b8"; g2.lineWidth = 1;
      g2.beginPath(); g2.arc(x, y, 32, 0, Math.PI * 2); g2.stroke();
      g2.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------------------------- specials (step 7)
  function drawTraps(g2: CanvasRenderingContext2D, ms: number[][] | undefined, myTm: number | undefined, now: number) {
    if (!ms) return;
    const r = st?.trap_r ?? 20;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i]; // [id, x, y, tm, armed]
      const ours = m[3] === myTm;
      g2.globalAlpha = m[4] ? 0.75 + 0.2 * Math.sin(now / 200 + m[0]) : 0.35;
      g2.strokeStyle = ours ? FRINGE[m[3]] ?? MAGIC : "#e04aff";
      g2.lineWidth = 2;
      g2.beginPath(); g2.arc(m[1], m[2], r * 0.7, 0, Math.PI * 2); g2.stroke();
      g2.lineWidth = 1.2;
      g2.beginPath(); // the rune: a cross in a diamond
      g2.moveTo(m[1], m[2] - r * 0.5); g2.lineTo(m[1] + r * 0.5, m[2]); g2.lineTo(m[1], m[2] + r * 0.5); g2.lineTo(m[1] - r * 0.5, m[2]); g2.closePath();
      g2.moveTo(m[1] - r * 0.25, m[2]); g2.lineTo(m[1] + r * 0.25, m[2]);
      g2.moveTo(m[1], m[2] - r * 0.25); g2.lineTo(m[1], m[2] + r * 0.25);
      g2.stroke();
    }
    g2.globalAlpha = 1;
  }

  function drawSpecials(g2: CanvasRenderingContext2D, g: any, since: number, now: number) {
    // homing wisps: a pale orb with a short tail, flown on between snapshots
    const ws: number[][] = g.w ?? [];
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      wispAt(w, since, WISP_SPEED, bolt);
      const tx = bolt.x - Math.cos(w[3]) * 12, ty = bolt.y - Math.sin(w[3]) * 12;
      g2.strokeStyle = FRINGE[w[4]] ?? MAGIC; g2.lineWidth = 5; g2.globalAlpha = 0.4;
      g2.beginPath(); g2.moveTo(tx, ty); g2.lineTo(bolt.x, bolt.y); g2.stroke();
      g2.globalAlpha = 1; g2.fillStyle = "#f4fbff";
      g2.beginPath(); g2.arc(bolt.x, bolt.y, 4, 0, Math.PI * 2); g2.fill();
    }
    // fire flasks: a bottle on its arc (lifted by the throw's parabola), its shadow on the floor, a fuse glow
    const fs: number[][] = g.g ?? [];
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i]; // [id, x, y, flight left 1..0, fuse s, tm]
      const lift = flaskLift(f[3]);
      g2.globalAlpha = 0.35; g2.fillStyle = "#000";
      g2.beginPath(); g2.ellipse(f[1] + 3, f[2] + 4, 5, 3, 0, 0, Math.PI * 2); g2.fill();
      g2.globalAlpha = 1; g2.fillStyle = "#7a4a2a";
      g2.beginPath(); g2.arc(f[1], f[2] - lift, 5, 0, Math.PI * 2); g2.fill();
      g2.fillStyle = f[4] < 0.35 && Math.floor(now / 80) % 2 ? "#fff3b0" : "#ff8a2a";
      g2.fillRect(f[1] - 1.5, f[2] - lift - 8, 3, 4);
      if (f[3] <= 0) { // on the floor: the splash ring it will burst in
        g2.globalAlpha = 0.25; g2.strokeStyle = "#ff8a2a"; g2.lineWidth = 1;
        g2.beginPath(); g2.arc(f[1], f[2], st?.splash ?? 64, 0, Math.PI * 2); g2.stroke();
        g2.globalAlpha = 1;
      }
    }
    // bouncing beams: the bent line, fading
    const pnow = performance.now();
    for (let i = 0; i < beams.length; i++) {
      const bm = beams[i];
      if (!bm.on) continue;
      const k = (pnow - bm.t0) / BEAM_MS;
      if (k >= 1) { bm.on = false; continue; }
      const p = bm.pts;
      g2.globalAlpha = 0.6 * (1 - k); g2.strokeStyle = FRINGE[bm.tm] ?? MAGIC; g2.lineWidth = 5;
      g2.beginPath(); g2.moveTo(p[0], p[1]);
      for (let j = 2; j < p.length; j += 2) g2.lineTo(p[j], p[j + 1]);
      g2.stroke();
      g2.globalAlpha = 1 - k; g2.strokeStyle = "#f4fbff"; g2.lineWidth = 1.6;
      g2.stroke();
    }
    g2.globalAlpha = 1;
  }

  function drawBanner(g2: CanvasRenderingContext2D, f: any, now: number) {
    if (f.st === "carried") return; // drawn on the carrier
    const wave = Math.sin(now / 150 + f.tm) * 2;
    g2.strokeStyle = "#3a2e22"; g2.lineWidth = 3;
    g2.beginPath(); g2.moveTo(f.x, f.y); g2.lineTo(f.x, f.y - 26); g2.stroke();
    if (f.st === "gone") return; // a captured neutral banner, back on its stand soon
    g2.fillStyle = bannerDye(f.tm);
    g2.beginPath(); g2.moveTo(f.x, f.y - 26); g2.lineTo(f.x + 18, f.y - 21 + wave); g2.lineTo(f.x, f.y - 14); g2.fill();
    if (f.st === "dropped") { g2.strokeStyle = FRINGE[f.tm]; g2.lineWidth = 1.5; g2.beginPath(); g2.arc(f.x, f.y, 14, 0, Math.PI * 2); g2.stroke(); }
  }

  function onEvents(evs: any[], me: any, now: number) {
    for (const e of evs) {
      if (e.k === "shot") play("zap1|zap2", { vol: e.pid === me?.id ? 0.18 : 0.08, gap: 0.05 });
      else if (e.k === "hit") { burst(e.x, e.y, FRINGE[e.tm] ?? MAGIC, 8, 90, 300); play("thud1|thud2", { vol: 0.3 }); }
      else if (e.k === "puff") burst(e.x, e.y, "rgba(200,190,170,.9)", 5, 50, 260, 1.6);
      else if (e.k === "ward") burst(e.x, e.y, MAGIC, 6, 70, 260);
      else if (e.k === "spawn") { if (e.x != null) burst(e.x, e.y, MAGIC, 10, 60, 450); }
      else if (e.k === "kill") {
        if (e.x != null) burst(e.x, e.y, "#ffb060", 18, 120, 600, 2.8);
        play("boom2", { vol: e.vid === me?.id || e.kid === me?.id ? 0.5 : 0.2 });
        const name = st?.causes?.[e.w]?.name ?? e.w;
        say(e.by ? `${e.by} sank ${e.v} (${name})` : `${e.v} went down`);
      } else if (e.k === "flag") {
        const line = flagLine(e, st?.teams ?? TEAM_NAMES);
        if (line) say(line);
        if (e.e === "captured") play("e_cheer", { vol: 0.5 });
        else if (e.e === "taken") play("gong", { vol: 0.35 });
        else if (e.e === "returned") play("level", { vol: 0.3 });
      } else if (e.k === "sudden") { say("Sudden death: the next capture wins"); play("gong", { vol: 0.5 }); }
      else if (e.k === "msg") { const t = MSG_TEXT[e.m]; if (t) say(t); }
      else if (e.k === "beam") {
        const bm = beams.find((x) => !x.on) ?? beams[0];
        bm.pts = e.pts ?? []; bm.t0 = performance.now(); bm.tm = e.tm ?? 0; bm.on = bm.pts.length >= 4;
        play("zap1|zap2", { vol: e.pid === me?.id ? 0.3 : 0.12, gap: 0.05 });
      } else if (e.k === "wisp") play("whoosh2", { vol: e.pid === me?.id ? 0.25 : 0.1, gap: 0.05 });
      else if (e.k === "toss") play("whoosh2", { vol: e.pid === me?.id ? 0.2 : 0.08, gap: 0.05 });
      else if (e.k === "burst") { burst(e.x, e.y, "#ff9a3c", 22, 150, 520, 3); burst(e.x, e.y, "#ffd27a", 10, 70, 400, 2); play("boom2", { vol: 0.3 }); }
      else if (e.k === "lay") { if (e.pid === me?.id) play("thud1", { vol: 0.2 }); }
      else if (e.k === "trap") { burst(e.x, e.y, "#d06cff", 16, 110, 500, 2.6); play("boom2", { vol: 0.35 }); }
      else if (e.k === "trapgone") burst(e.x, e.y, "#b89cff", 8, 60, 300, 1.8);
      else if (e.k === "portal") {
        burst(e.x, e.y, MAGIC, 10, 80, 350); if (e.tx != null) burst(e.tx, e.ty, MAGIC, 10, 80, 350);
        play("whoosh2", { vol: e.pid === me?.id ? 0.35 : 0.12, gap: 0.05 });
      } else if (e.k === "obelisk") {
        say(`${(st?.teams ?? TEAM_NAMES)[e.tm]} claimed an obelisk`);
        play("gong", { vol: 0.3 });
      }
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
    if (me) res.push({ key: "kd", icon: "⚔", value: `${me.k}/${me.d}`, title: "kills / deaths" });
    shell.resources(res);
    paintBoard(g, teams); // in the bottom HUD (fix round 1: the shared top-right scoreboard sat over the map)
    // bottom HUD: hull (red) and energy (blue), the selector, the message line
    const hpMax = st?.hp ?? 100, enMax = st?.mana_max ?? 100;
    const hp = me ? Math.max(0, me.hp) : 0, en = me ? me.mana : 0;
    hpBar.f.style.width = `${Math.round(100 * Math.min(1, hp / hpMax))}%`;
    enBar.f.style.width = `${Math.round(100 * manaFrac(en, enMax))}%`;
    const hpT = me ? `Hull ${hp}/${hpMax}` : "Watching", enT = me ? `Energy ${en}/${enMax} · ${shotsLeft(en, st?.bolt_mana ?? 10)} shots` : "";
    if (hpBar.t.textContent !== hpT) hpBar.t.textContent = hpT;
    if (enBar.t.textContent !== enT) enBar.t.textContent = enT;
    if (isPlayer && st) paintTiles();
    // your own killer / cause / counter line: held while you wait in the pen, with the countdown after it
    if (me && !me.alive) {
      const d = deathText(me.cause, st?.causes);
      msg.hold(d.counter ? `${d.title}. Counter: ${d.counter}` : d.title);
      penLeft = `Back in ${Math.max(0, Math.ceil(me.rs))} s`;
    } else if (msg.holding) { msg.release(); penLeft = ""; }
    paintMsg();
  }

  /** Step 6: your skiff from this snapshot, replayed forward (only while alive: a respawn is the server's to show). */
  function reconcile(g: any) {
    const me = g.me;
    let row: any = null;
    if (me) for (let i = 0; i < g.s.length; i++) if (g.s[i].id === me.id) { row = g.s[i]; break; }
    if (!isPlayer || !grid || !me || !me.alive || !row) { pred.stop(); return; }
    mySpeed = shipSpeed(me.fl >= 0);
    const r0 = performance.now();
    pred.reconcile(me, row.hd, r0, grid, mySpeed);
    const p = perf.pred;
    p.reconcileMs = 0.9 * p.reconcileMs + 0.1 * (performance.now() - r0);
    p.replay = pred.replayed; p.gap = Math.round(pred.gap * 10) / 10; p.rtt = Math.round(pred.rttMs()); p.snaps++;
  }

  return {
    state(g, events, stat, now) {
      const t0 = performance.now();
      if (stat) { st = stat; chunks = []; grid = new TileGrid(stat.grid, stat.tile); startAtlas(stat.teams?.length ?? 2); }
      snaps.push(g, now);
      onEvents(g.ev || [], g.me, now);
      void events;
      names.clear();
      for (const r of g.board) names.set(r.id, r.n);
      if (st) reconcile(g);
      lastMe = g.me;
      hudPaint(g); // the HUD changes only with a snapshot (15 Hz), never per frame (C4)
      perf.ms.net = 0.9 * perf.ms.net + 0.1 * (performance.now() - t0);
    },
    frame(now) {
      const f0 = performance.now();
      if (lastNow) { perf.frames.push(now - lastNow); if (perf.frames.length > 1200) perf.frames.splice(0, 600); }
      const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0;
      frameDt = dt;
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
      g2.fillStyle = "#04050b"; // deep space under the galaxy layers
      g2.fillRect(0, 0, w, h);
      if (!galaxy) { galaxy = buildGalaxy(g2, () => document.createElement("canvas")); perf.layers = galaxy.length; }
      if (!snaps.pairInto(now, pr) || !st) return;
      const b = pr.b;
      const g = b;
      const n0 = performance.now();
      const skiffs = blender.blend(pr.a.s, b.s, pr.t);
      const meId = g.me?.id;
      let mine: SkiffDraw | undefined;
      for (let i = 0; i < skiffs.length; i++) if (skiffs[i].id === meId) { mine = skiffs[i]; break; }
      // step 6: your own skiff where the prediction has it (now), everyone else interpolated (110 ms ago)
      if (grid) pred.advance(dt, grid, mySpeed);
      if (mine && pred.active) {
        mine.x = pred.drawX(); mine.y = pred.drawY(); mine.hd = pred.drawHd();
        mine.a = Math.atan2(aim.y - mine.y, aim.x - mine.x);
      }
      zoom = gameZoom(h);
      shell.cameraAvailable(true);
      if (shell.cameraMode === "follow" || !camPrimed) {
        // v2 step 5: the camera is your ship, everywhere (never clamped at the platform's edge: space shows past it)
        cam.x = mine ? mine.x : g.me ? g.me.x : st.w / 2;
        cam.y = mine ? mine.y : g.me ? g.me.y : st.h / 2;
        camPrimed = true;
      } else { // manual: the arrow keys pan
        const pan = 700 * dt;
        let px = 0, py = 0;
        if (keys.has("arrowleft")) px -= pan;
        if (keys.has("arrowright")) px += pan;
        if (keys.has("arrowup")) py -= pan;
        if (keys.has("arrowdown")) py += pan;
        panCamera(cam.x + px, cam.y + py, st.w, st.h, camOut);
        cam.x = camOut[0]; cam.y = camOut[1];
      }
      viewRect(cam.x, cam.y, w, h, zoom, view);
      perf.cam.x = cam.x; perf.cam.y = cam.y;
      skCam.k = dpr * zoom; skCam.ox = -view.x * skCam.k; skCam.oy = -view.y * skCam.k;
      aim.x = view.x + mouse.x / zoom;
      aim.y = view.y + mouse.y / zoom;
      perf.ms.net = 0.9 * perf.ms.net + 0.1 * (performance.now() - n0);
      // arena: the galaxy behind (one pattern fill per layer), then the on-screen platform chunks
      const a0 = performance.now();
      drawGalaxy(g2, galaxy, cam.x, cam.y, zoom, w, h);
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
      drawTraps(g2, g.m, g.me?.tm, now);
      drawObelisks(g2, g.ob, now);
      for (const s of skiffs) drawSkiff(g2, s, s.id === meId, now);
      if (motions.size > 64) for (const k of motions.keys()) if (!blender.list.some((d) => d.id === k)) { motions.delete(k); wakeAt.delete(k); }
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
      drawSpecials(g2, g, since, now);
      // names (world labels: no bars over ships, v2 step 6)
      g2.font = "600 11px system-ui, sans-serif";
      g2.textAlign = "center";
      for (const s of skiffs) {
        if (s.fa > 0) continue;
        const name = names.get(s.id);
        if (name) { g2.fillStyle = s.id === meId ? "#fff" : "#efe8d8"; g2.fillText(name, s.x, s.y - 24); }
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
      paintMsg(); // (a text write only when the line changes)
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
      box.remove(); board.remove();
      shell.destroy();
    },
  };
}
