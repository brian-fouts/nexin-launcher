// Skimmer Skirmish (docs/arcade/skimmer-skirmish.md): teams of hover-skiffs play capture the flag in a top-down stone
// arena. WASD thrusts (the skiff drifts: momentum), the mouse aims the prow crystal, hold the left button for arcane
// bolts (mana), hold the right button for your special (step 7: picked in the Loadout popover, C, at your base or
// while dead). V switches the camera. No fog of war (owner 2026-12-12), except enemy rune traps (the server sends one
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
  CAMERA_KEY, CHUNK, DYES, FRINGE, HINTS, HULL_LEN, InputSeq, MAGIC, OwnPredictor, PHYS, SkiffBlender, TEAM_NAMES,
  TileGrid, boltAt, chunkPad, chunkRects, chunkScale, clampCamera, clockText, deathText, fallLook, flagLine, gameZoom,
  manaFrac, scoreText, shotsLeft, tileHash, viewRect, type Causes, type FallLook, type SkiffDraw,
  LOADOUT_CLOSED_TOAST, LOADOUT_KEY, SPECIAL_ICON, TRAP_REFUSED_TOAST, flaskLift, loadoutOpen, loadoutRows, specialText,
  wispAt, type SpecialInfo,
  CURRENT_CHARS, CURRENT_DIRS, PORTAL_CHARS, bannerDye,
} from "./skimmerLogic";
import { Loadout } from "./skimmerLoadout";
import { buildSkiffAtlas, drawSkiffSprite, loadSkiffTextures, type SkiffAtlas, type SkiffCam } from "./skiffGen";
import { SKIFF_LOOK, SkiffMotion, newPose, skiffPose } from "./skiffGenLogic";
import { ShopAvailability } from "./shopLogic";
import { type GameClient, type GameCtx } from "./types";

interface Static {
  arena: string; tile: number; grid: string[]; w: number; h: number; stands: number[][]; base_zone: number;
  capture_r: number; teams: string[]; mana_max: number; bolt_mana: number; hp: number; respawn: number; fall: number;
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
  const beams: Beam[] = Array.from({ length: 16 }, () => ({ pts: [], t0: 0, tm: 0, on: false })); // pooled
  let lastMe: any = null;
  // step 7: the Loadout popover (C); the server's can_shop gates it (me.shop), this gating is cosmetic
  const loadout = isPlayer ? new Loadout(c.hud, (id) => { send({ special: id }); }) : null;
  const loadoutAvail = new ShopAvailability();
  const paintLoadout = () => { loadout?.update(loadoutRows(st?.special_ids, st?.specials, lastMe?.sp)); };
  const toggleLoadout = () => { // key and click handlers only: never opens by itself (shopLogic C5)
    if (!loadout) return;
    if (loadout.isOpen) { loadout.close(); return; }
    if (!loadoutOpen(lastMe)) { c.toast(LOADOUT_CLOSED_TOAST, "#ffd43b"); return; }
    paintLoadout();
    loadout.open();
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
    if (!e.repeat && k === LOADOUT_KEY) { toggleLoadout(); return; }
    if (k === "escape" && loadout?.isOpen) { loadout.close(); return; }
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
    if (loadout?.covers(e.clientX, e.clientY)) return; // a click meant for the popover never fires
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
      if (ch === "#" || ch === "%" || ch === "o") continue;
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
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) if (at(cx, cy) === "#" || at(cx, cy) === "%") g.fillRect(cx * T + 6, cy * T + 6, T, T);
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
      const wc = at(cx, cy);
      if (wc !== "#" && wc !== "%") continue;
      const h = tileHash(cx, cy, 7);
      g.fillStyle = `hsl(36,8%,${36 + h * 6}%)`;
      g.fillRect(cx * T, cy * T, T, T);
      g.fillStyle = `hsl(36,8%,${44 + h * 6}%)`; // the coping
      g.fillRect(cx * T + 3, cy * T + 3, T - 6, T - 6);
      g.strokeStyle = "rgba(25,22,18,.55)"; g.lineWidth = 1;
      g.strokeRect(cx * T + 3.5, cy * T + 3.5, T - 7, T - 7);
      if (wc === "%") { // warded: a glowing rune border (it bounces skiffs back)
        g.strokeStyle = "rgba(120,190,255,.9)"; g.lineWidth = 2;
        g.strokeRect(cx * T + 2, cy * T + 2, T - 4, T - 4);
        g.beginPath(); g.moveTo(cx * T + T / 2, cy * T + 8); g.lineTo(cx * T + T - 8, cy * T + T / 2);
        g.lineTo(cx * T + T / 2, cy * T + T - 8); g.lineTo(cx * T + 8, cy * T + T / 2); g.closePath(); g.stroke();
      } else if (h > 0.75) { g.fillStyle = "rgba(60,90,45,.6)"; g.fillRect(cx * T + 4, cy * T + 4 + h * 10, 8, 5); } // ivy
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
      else if (e.k === "nope" && e.why === "trap") c.toast(TRAP_REFUSED_TOAST, "#ffd43b");
      else if (e.k === "portal") {
        burst(e.x, e.y, MAGIC, 10, 80, 350); if (e.tx != null) burst(e.tx, e.ty, MAGIC, 10, 80, 350);
        play("whoosh2", { vol: e.pid === me?.id ? 0.35 : 0.12, gap: 0.05 });
      } else if (e.k === "obelisk") {
        say(`${(st?.teams ?? TEAM_NAMES)[e.tm]} claimed an obelisk`, e.tm === myTeam ? "#bfe6a8" : "#ffb0a0");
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
    if (me) {
      res.push({ key: "mana", icon: "✦", value: `${me.mana}`, title: `mana: ${shotsLeft(me.mana, st?.bolt_mana ?? 10)} bolts (10 each, refills 25 a second)` });
      res.push({ key: "kd", icon: "⚔", value: `${me.k}/${me.d}`, title: "kills / deaths" });
      if (me.sp) {
        const info = st?.specials?.[me.sp];
        res.push({ key: "special", icon: SPECIAL_ICON[me.sp] ?? "✦", value: specialText(me.spcd ?? 0),
          title: `${info?.name ?? me.sp}: hold right click · change it in the Loadout (${LOADOUT_KEY.toUpperCase()}) at your base or while dead` });
      }
    }
    shell.resources(res);
    shell.scoreboard(g.board.map((r: any) => ({ name: r.n /* server bot names already end in "(bot)" */, color: DYES[r.tm], score: `${r.c} · ${r.k}/${r.d}`, me: r.id === me?.id })));
    shell.select(me ? {
      title: `${teams[me.tm]} skiff${me.fl >= 0 ? " · carrying the banner" : ""}`,
      rows: [["Hull", `${me.hp}/${st?.hp ?? 100}`], ["Mana", `${me.mana}/${st?.mana_max ?? 100}`], ["Captures", String(me.c)], ["Kills / deaths", `${me.k}/${me.d}`]],
      hint: `WASD thrust (you drift) · mouse aims · left click: arcane bolt · right click: ${st?.specials?.[me.sp]?.name ?? "spell"} · ${LOADOUT_KEY.toUpperCase()} Loadout · V camera`,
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
      if (stat) { st = stat; chunks = []; grid = new TileGrid(stat.grid, stat.tile); startAtlas(stat.teams?.length ?? 2); }
      snaps.push(g, now);
      onEvents(g.ev || [], g.me, now);
      void events;
      names.clear();
      for (const r of g.board) names.set(r.id, r.n);
      if (st) reconcile(g);
      lastMe = g.me;
      if (loadout) { // closes on its own when you leave the base (closing isn't popping up); never opens here
        if (loadoutAvail.update(loadoutOpen(g.me), loadout.isOpen) === "close") loadout.close();
        if (loadout.isOpen) paintLoadout();
      }
      hudPaint(g); // the HUD changes only with a snapshot (15 Hz), never per frame (C4)
      perf.ms.net = 0.9 * perf.ms.net + 0.1 * (performance.now() - t0);
    },
    frame(now) {
      const f0 = performance.now();
      if (lastNow) { perf.frames.push(now - lastNow); if (perf.frames.length > 1200) perf.frames.splice(0, 600); }
      const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0;
      frameDt = dt;
      lastNow = now;
      loadout?.frame();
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
      skCam.k = dpr * zoom; skCam.ox = -view.x * skCam.k; skCam.oy = -view.y * skCam.k;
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
      feedEl.remove(); death.remove(); loadout?.destroy();
      shell.destroy();
    },
  };
}
