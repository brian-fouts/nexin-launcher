// Skimmer Skirmish (docs/arcade/skimmer-skirmish.md): teams of hover-skiffs play capture the flag in a top-down stone
// platform floating in space. WASD moves at full speed and stops when you let go (v2: no momentum), the mouse aims, hold
// the left button for lasers (energy), right click fires the selected special if it has a charge (owner rules 18-20:
// the mouse wheel or Q cycles the selection anywhere, a click on a strip tile selects; charges regenerate while alive and
// die with the ship). No popups (owner 2026-12-13): news goes on the HUD's message line. No mines, no items, no shop
// (owner rule 21).
// Server-authoritative: this sends intent and draws the server's view. Your own skiff is predicted (step 6: it moves
// the moment you press, with the server's formulas, and is reconciled to each snapshot; skimmerLogic OwnPredictor);
// everyone else is interpolated. Step 3 draws flat-shape skiffs in the team dyes until the art of step 5; the arena is
// drawn once into cached chunk canvases (C1, C2). The draw loop allocates nothing per frame (C4): the HUD is painted
// once per snapshot, bolts and the camera use scratch objects.
import { SKIMMER_POWER_CLIPS, audioCtx, loadClips, play, stopGroup } from "../audio";
import { Snapshots } from "../util";
import { Hud } from "./hud";
import {
  DOT, DROP_KEY, carryHint, coast, FreeCam, NEUTRAL, hullLevel, sparkKey, clampAspect, clipShot, influenceBox, minimapCell, minimapFit, DYES, FRINGE, HULL_LEN, InputSeq, BoltTracker, laserGapMs, MAGIC, OwnPredictor, PHYS, SkiffBlender, TEAM_NAMES,
  TileGrid, chunkPad, chunkRects, chunkScale, chunkSize, offscreenBudget, clockText, flagLine, gameZoom,
  manaFrac, scoreText, dmScoreText, PEN_CHARS, penLive, teamFlagLine, teamScoreParts, goalPlaque, DEATHMATCH, shipSpeed, shotsLeft, hullText, energyText, tileHash, viewRect, type Causes, type SkiffDraw,
  SELECT_KEY, STREAK, MSG_TEXT, WheelSteps, boltAt, nextSpecial, pickLine, shrapnelLines, specialRows, stripTile,
  wispAt, grenadeAt, penText, penTitle, predicts, ownCamera, SLIT_NOTE,
  KillFeed, FEED_ROWS, BOARD_HEAD_H, BOARD_ROW_H, skBarLayout, SFX, sfxOpts, type SfxKey, beltEntered, armorCritical, pickSfx, type SpecialInfo,
  CURRENT_CHARS, CURRENT_DIRS, PORTAL_CHARS, bannerDye, PLATFORM_MARGIN, PLATFORM_RIM, PLATFORM_SHADOW, layerBytes,
  SWITCHES, HOLD_KEY, CLAIM_KEY, holdLine, switchClaimLine, switchScoreText, WalkingDead,
  Canisters, POWER_TILE, TIMED, cycleIds, lobAt, powerHint, takenLines, timedRow, timedRows, type PowerStatic,
} from "./skimmerLogic";
import { FireButtons, HeldKeys, SPECIAL_KEY, SendBudget, isMove, keyName } from "./skimmerInput";
import { buildGalaxy, drawGalaxy, type GalaxyLayer } from "./skimmerSpace";
import { crosshairCursor, drawShip, muzzle, overEnemy, type ShipState } from "./skimmerShip";
import { MUZZLE_S, installShipArt, setShipExtras } from "./skimmerShipArt";
import {
  NEUTRAL_FLAG, bakeArena, buildFxAtlas, buildGalaxyLayers, buildPlatformArt, drawArenaLive, drawExplosion, drawGrenade, drawParticle,
  drawBurst, drawLaser, drawMissile, drawPuff, drawStand, drawToken, indexArena, type ArenaIndex, type Atlas, type Cam, type PlatformArt,
} from "./skimmerArt/atlas";
import { EMP_DIRS, POWER_IDS, empReach } from "./skimmerArt/power";
import { EMP_TIME, buildPowerArtAsync, drawCanister, drawEmpBurst, drawEmpShot, drawPowerUp, powerIconCanvas, type PowerArt } from "./skimmerArt/powerDraw";
import { canvasSize, type GameClient, type GameCtx } from "./types";

interface Static {
  arena: string; tile: number; grid: string[]; w: number; h: number; stands: number[][]; base_zone: number;
  capture_r: number; teams: string[]; mana_max: number; bolt_mana: number; bolt_cd?: number; bolt_speed?: number; hp: number; respawn: number;
  causes: Causes;
  specials?: Record<string, SpecialInfo>; special_ids?: string[]; ric_speed?: number; seeker_speed?: number; grenade_speed?: number;
  mode?: string; hold_t?: number; kill_limit?: number; neutral?: number[] | null; obelisks?: number[][]; portal_cd?: number;
  /** power-ups mode (feedback 140fa5ba); a room without the option never has it, and nothing of the mode runs or loads */
  pw?: PowerStatic;
}
/** Placeholder colours per portal pair (step 10's art replaces them): a pair shares its colour and letter. */
const PORTAL_COLORS = ["#b78cff", "#5fd3c6", "#ffb35c", "#ff7aa8"];
const SHARD_MS = 180; // how long a grenade's shrapnel streaks stay on screen
interface Shards { pts: number[]; t0: number; tm: number; on: boolean }

/** Frame-part timings (tech B2: net / ships / fx / arena / hud, ms), read by scripts/skimmer-bench.mjs; `pred`: the
 *  prediction's last replay (ticks), gap (px), round trip (ms) and reconcile cost (ms, C6); `heap`: used JS heap (MB)
 *  once a second where the browser reports it (C4's 2-minute heap check). */
export interface SkimPerf {
  ms: Record<string, number>; frames: number[];
  /** v2 step 5 (V6): the camera centre, the offscreen canvases' total (MB), the galaxy layers built */
  cam: { x: number; y: number }; offscreenMB: number; layers: number; budgetMB?: number;
  pred: { replay: number; gap: number; rtt: number; reconcileMs: number; snaps: number };
  heap: number[];
  /** FB6: DOM writes by the kill feed (0 while it doesn't change) */
  feedWrites: number;
}

/** A pooled particle; `key` = an FX-atlas spark frame drawn along its velocity ("" or no atlas: a small square). */
interface Particle { x: number; y: number; vx: number; vy: number; t0: number; life: number; c: string; r: number; key: string; on: boolean }
const MAX_PARTICLES = 300; // C4: pooled


export default function skimmer(c: GameCtx): GameClient {
  installShipArt(); // the artist's ships (skimmerShipArt.ts) through the drawShip seam
  const snaps = new Snapshots<any>(100);
  const isPlayer = c.role === "player";
  // owner rule 22: no camera toggle; the camera always follows your ship (in the pen: where it waits)
  const shell = new Hud(c, { game: "skimmer-skirmish" });
  const blender = new SkiffBlender();
  const input = new InputSeq();
  const heldKeys = new HeldKeys(), keys = heldKeys.keys;
  const mouse = { x: 0, y: 0 };
  const fire = new FireButtons(), sendBudget = new SendBudget();
  const aim = { x: 0, y: 0 };
  const parts: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({ x: 0, y: 0, vx: 0, vy: 0, t0: 0, life: 0, c: "", r: 0, key: "", on: false }));
  const perf: SkimPerf = { ms: { net: 0, ships: 0, fx: 0, arena: 0, hud: 0, total: 0 }, frames: [],
    cam: { x: 0, y: 0 }, offscreenMB: 0, layers: 0,
    pred: { replay: 0, gap: 0, rtt: -1, reconcileMs: 0, snaps: 0 }, heap: [], feedWrites: 0 };
  const pred = new OwnPredictor();
  let grid: TileGrid | null = null;
  let wasOnBelt = false;
  let mySpeed: number = shipSpeed(false); // a flag carrier's is 2/3 (the server's speed_of)
  const names = new Map<string, string>(); // id -> name, refilled per snapshot (C4: no board.find per skiff per frame)
  // scratch objects for the draw loop (C4)
  const pr = { a: undefined as any, b: undefined as any, t: 0, bt: 0 };
  const view = { x: 0, y: 0, w: 0, h: 0 };
  const bolt = { x: 0, y: 0 };
  const shards: Shards[] = Array.from({ length: 8 }, () => ({ pts: [], t0: 0, tm: 0, on: false })); // pooled
  let lastMe: any = null;
  // the special strip (owner rules 18-20): one bottom-HUD tile per special with n/max, its refill bar and the
  // selection highlight; the wheel, Q or a tile click selects (anywhere); a tile is a HUD button, so a click on it never
  // reaches the canvas and never fires
  let tilesFor = "";
  let picked: string | null = null; // the selection sent, shown at once (the server's me.sp confirms it)
  const pick = (id: string | null) => {
    if (!id || !isPlayer) return;
    const cue = pickSfx(held(), id);
    if (cue) sfx(cue, true); // the toggle itself, not the shot
    picked = id;
    send({ special: id });
    const row = specialRows(st?.special_ids, st?.specials, id).find((r) => r.id === id);
    if (row) shell.message(pickLine(row), undefined, "pick"); // a new pick replaces the last one in place
    else shell.clearMessage("pick"); // a timed weapon: no line, and not the last one's either
    paintTiles();
  };
  const held = () => { if (picked && lastMe?.sp === picked) picked = null; return picked ?? lastMe?.sp; };
  /** What Q, the wheel and the tiles go through: with power-ups on, the timed weapons you have too. */
  const cycle = () => cycleIds(st?.special_ids, st?.pw, lastMe?.pw);
  // power-ups mode: a fixed 3 x 2 grid in the same box; the seconds left of the timed weapons, by tile
  const secsEl = new Map<string, HTMLElement>();
  const paintPowerTiles = (pw: PowerStatic) => {
    const rows = specialRows(st?.special_ids, st?.specials, held(), lastMe?.ch, lastMe?.rf);
    const timed = timedRows(pw, lastMe?.pw, held());
    const key = `${timed.map((r) => r.id).join()}|${power ? 1 : 0}`;
    if (key !== tilesFor) {
      tilesFor = key;
      const tile = (id: string, name: string, icon: string) => ({ key: id, hot: SELECT_KEY.toUpperCase(), label: POWER_TILE[id] ?? name, icon, desc: "", onClick: () => pick(id) });
      shell.setTiles([...rows.map((r) => tile(r.id, r.name, r.icon)), ...TIMED.map((id) =>
        timed.some((r) => r.id === id) ? tile(id, id, "") : { key: id, hot: "", label: "", icon: "", desc: "", onClick: () => {}, blank: true })]);
      secsEl.clear();
      for (const r of timed) {
        const el = document.createElement("span");
        el.className = "sk-secs";
        shell.bar.tileEl(r.id)?.append(el);
        secsEl.set(r.id, el);
        if (power) shell.bar.picture(r.id, powerIconCanvas(power, r.id as "emp"));
      }
    }
    const disabled = !!lastMe?.pw?.ds;
    for (const r of rows) shell.bar.update(r.id, { ...stripTile(r), disabled });
    for (const r of timed) { // one shot: the seconds left say it all, no "1/1"
      shell.bar.update(r.id, { ...stripTile(r), cost: "", disabled });
      const el = secsEl.get(r.id)!, t = `${r.secs}s`;
      if (el.textContent !== t) el.textContent = t;
    }
  };
  const paintTiles = () => {
    if (st?.pw) { paintPowerTiles(st.pw); return; }
    const rows = specialRows(st?.special_ids, st?.specials, held(), lastMe?.ch, lastMe?.rf);
    const key = rows.map((r) => r.id).join();
    if (key !== tilesFor) {
      tilesFor = key;
      shell.setTiles(rows.map((r) => ({ key: r.id, hot: SELECT_KEY.toUpperCase(), label: r.name, icon: r.icon,
        desc: "", onClick: () => pick(r.id) })));
    }
    for (const r of rows) shell.bar.update(r.id, stripTile(r));
  };
  const wheel = new WheelSteps();
  const shipSt: ShipState = { x: 0, y: 0, team: 0, level: 4, shield: false, pen: false, carrying: false,
    moving: false, mine: false, now: 0, vx: 0, vy: 0, hitAge: 99, hitDir: 0, hitTeam: 0, fireAge: 99, fireDir: 0 }; // reused (C4)
  // art round 1 (a): per ship, its last hit (from "hit" events) and its last shot leaving the rim (ms, performance clock)
  const hits = new Map<string, { t: number; dir: number; tm: number }>();
  const shots = new Map<string, { t: number; dir: number }>();
  const noteShot = (id: string, dir: number) => { const o = shots.get(id); if (o) { o.t = performance.now(); o.dir = dir; } else shots.set(id, { t: performance.now(), dir }); };
  // the artist's platform, FX and galaxy (docs/art/skimmer-skirmish.md "Built"); built once on the first frame with the
  // arena; if they can't be built (no real canvas) the step-5 look stays
  let fx: Atlas | null = null, plat: PlatformArt | null = null, arenaIx: ArenaIndex | null = null, artTried = false;
  const camArt: Cam = { k: 1, ox: 0, oy: 0 };
  // power-ups mode: its art (built in the worker, only with the option on), the newest view (PW29: clouds, wells and
  // canisters are drawn from it, not from the pair the ships are blended from), and small pools
  let power: PowerArt | null = null, fresh: any = null, freshAt = 0, clipsAsked = false;
  const cans = new Canisters();
  const emps = Array.from({ length: 8 }, () => ({ x: 0, y: 0, t0: 0, side: 0, on: false, reach: new Float32Array(EMP_DIRS) }));
  const taken = Array.from({ length: 4 }, () => ({ x: 0, y: 0, t0: 0, on: false }));
  const TAKEN_S = 0.25;
  const see = { t: 1, nx: 0, ny: 0 };
  const sight = (x1: number, y1: number, x2: number, y2: number) => (grid?.trace(x1, y1, x2, y2, see, false) ? see.t : 1);
  const mySide = (side: number) => !!lastMe && side === lastMe.tm; // a watcher has no side: every zone is drawn as a danger
  let wells = 0, wellOn = false; // each well's sound in one of 4 groups, so all can be stopped
  const stopWells = () => { if (wellOn) for (let i = 0; i < 4; i++) stopGroup(`sk-well${i}`); wellOn = false; };
  const booms: { x: number; y: number; t0: number; r: number; seed: number; on: boolean }[] =
    Array.from({ length: 12 }, () => ({ x: 0, y: 0, t0: 0, r: 0, seed: 0, on: false }));
  const boom = (x: number, y: number, r: number) => {
    const b = booms.find((o) => !o.on) ?? booms[0];
    b.x = x; b.y = y; b.r = r; b.t0 = performance.now(); b.seed = Math.floor(Math.random() * 1000); b.on = true;
  };
  const puffs: { x: number; y: number; t0: number; seed: number; on: boolean }[] =
    Array.from({ length: 96 }, () => ({ x: 0, y: 0, t0: 0, seed: 0, on: false }));
  let puffAt = 0, puffSeed = 0;
  const PUFF_MS = 420;
  const switchTeam = new Int8Array(8).fill(-1);
  const SWITCH_IDLE = "#bff3ff"; // the neutral emissive (art brief: unclaimed switches)
  const clip = { x: 0, y: 0, dx: 1, dy: 0, hit: 0 };
  const bolts = new BoltTracker();
  const mz = { x: 0, y: 0 };
  let cursorHot = false, cursorSet = false;
  const drawnMe = { x: 0, y: 0, on: false }; // your ship where it was last drawn (the muzzle's origin)
  // walking dead (owner 2026-12-16): your death is shown when the shot that killed you visibly lands, not when the view
  // saying so arrives. `lastDrawn`: your living ship on the last frame; `heldG`: the newest view while held (its HUD
  // waits too); `wreck`: the camera stays on the spot through the break-up (0.6 s) before following you to the pen.
  const wd = new WalkingDead();
  const lastDrawn: SkiffDraw = { id: "", tm: 0, x: 0, y: 0, vx: 0, vy: 0, hd: 0, a: 0, hp: 0, hl: 4, sh: false, fl: -1, fa: 0, live: true };
  let haveDrawn = false;
  let heldG: any = null;
  let deathSpot: { x: number; y: number } | null = null;
  const wreck = { x: 0, y: 0, until: 0 };
  const WRECK_MS = 600; // the kill burst's life
  // a remote bolt's first drawn point: its shooter's drawn muzzle (a ship within 40 px of the bolt's path start)
  let drawnShips: SkiffDraw[] = [];
  const shooterAt = (r: number[], out: { x: number; y: number }) => {
    const sp = Math.hypot(r[3], r[4]) || 1, ux = r[3] / sp, uy = r[4] / sp;
    let best: SkiffDraw | undefined, bd = 40 * 40;
    for (const s of drawnShips) {
      if (s.tm !== r[5]) continue;
      // the shooter sits behind the bolt on its line: distance from the line's back-projection
      const dx = s.x - r[1], dy = s.y - r[2], along = dx * ux + dy * uy;
      if (along > 0) continue;
      const lat = dx * uy - dy * ux, d2 = lat * lat + Math.max(0, -along - 400) ** 2;
      if (d2 < bd) { bd = d2; best = s; }
    }
    if (!best) return false;
    out.x = best.x + ux * (PHYS.radius + 2); out.y = best.y + uy * (PHYS.radius + 2);
    noteShot(best.id, Math.atan2(uy, ux)); // its muzzle flash (art round 1 a)
    return true;
  };
  (window as any).__skimPerf = perf;
  let st: Static | null = null;
  let chunks: { x: number; y: number; w: number; h: number; cv: HTMLCanvasElement }[] = [];
  let chunkAt = 0; // the chunk scale they were drawn at
  let galaxy: GalaxyLayer[] | null = null; // built once, on the first frame (V6)
  let lastNow = 0;
  let cam = { x: 0, y: 0 };
  let zoom = 1;
  // a watcher (no ship in the view: stood in the lobby, or arrived late) drives a free camera over the whole map
  const fcam = new FreeCam();
  let watching = false;
  const wkeys = new Set<string>();
  const drag = { on: false, x: 0, y: 0 };
  let aspect = 16 / 9; // the map canvas's w / h, clamped: sent with every input (owner rule 22: the server's view box)

  // ------------------------------------------------------------------------------- bottom HUD (layout v3)
  // docs/art/skimmer-skirmish.md "Bottom panel layout v3" (feedback batch 1 step 5): the bottom panel's content row is
  // 1fr | 264px | 1fr (hud.css .cmdbar.sk-bar, Skimmer only). Left: the kill feed (6 rows, newest on top) and your pen
  // line (killer, cause, counter and the countdown); centre: hull (red), energy (blue) and the 3 special tiles; right:
  // minimap then scoreboard. Never over the map; text set with textContent only (S4/V7); the size never changes.
  const bar = shell.bar.el;
  bar.classList.add("sk-bar");
  const box = document.createElement("div");
  box.classList.add("sk-box");
  const feedEl = document.createElement("div");
  feedEl.classList.add("sk-feed");
  // the 6 row nodes, made once (FB6): killer, arrow (U+2192, text), victim, "(cause)"; only changed spans are written
  const feedRows = Array.from({ length: FEED_ROWS }, () => {
    const row = document.createElement("div");
    row.className = "sk-feed-row";
    const parts = ["sk-fn", "sk-fa", "sk-fn", "sk-ft"].map((cls) => {
      const sp = document.createElement("span"); sp.className = cls; row.append(sp); return sp;
    });
    feedEl.append(row);
    return { row, parts, kind: "", text: ["", "", "", ""] };
  });
  const feed = new KillFeed();
  let feedShown = -1;
  const paintFeed = () => { // only when the feed moved; then only the spans whose text changed (FB6)
    if (feed.version === feedShown) return;
    feedShown = feed.version;
    for (let i = 0; i < FEED_ROWS; i++) {
      const r = feed.rows[i], el = feedRows[i];
      const want = r ? [r.by, r.by ? " \u2192 " : "", r.v, r.tail] : ["", "", "", ""];
      for (let k = 0; k < 4; k++) if (el.text[k] !== want[k]) { el.text[k] = want[k]; el.parts[k].textContent = want[k]; perf.feedWrites++; }
      const kind = r ? r.kind : "";
      if (el.kind !== kind) { el.kind = kind; el.row.className = kind ? `sk-feed-row sk-k-${kind}` : "sk-feed-row"; perf.feedWrites++; }
    }
  };
  const penEl = document.createElement("div");
  penEl.classList.add("sk-pen");
  box.append(feedEl, penEl);
  shell.bar.status.style.display = "none";
  shell.bar.status.parentElement?.append(box);
  const mkBar = (cls: string, fill: string, back: string) => {
    const row = document.createElement("div");
    row.classList.add(cls);
    row.style.cssText = `position:relative;height:16px;background:${back};border:1px solid #0a0c10;border-radius:2px;overflow:hidden;` +
      "box-sizing:border-box;font:600 12px system-ui,sans-serif;color:#e8e4da";
    const f = document.createElement("div");
    f.style.cssText = `position:absolute;left:0;top:0;bottom:0;width:0;background:${fill}`;
    const t = document.createElement("span");
    t.style.cssText = "position:absolute;left:6px;top:0;line-height:14px;font-size:11px;text-shadow:0 1px 1px #000";
    row.append(f, t);
    bar.append(row); // centre column (hud.css: grid rows 2 and 4), above the special tiles
    return { el: row, f, t };
  };
  const hpBar = mkBar("sk-hp", "#d9534a", "#4a1814");
  const enBar = mkBar("sk-en", "#3d7bff", "#10203f");
  // the right column: minimap then scoreboard, right-aligned; their widths follow skBarLayout (set on resize only)
  const right = document.createElement("div");
  right.classList.add("sk-right");
  bar.append(right);
  // the minimap (owner rule 23): in the bottom panel (fixed size), never over the map: the platform around you out to
  // the influence box, your ship, the dots the server sends, flags / stands and your screen's rectangle
  const miniBoxEl = document.createElement("div"); // a flex box (the HUD's canvases are positioned: this holds its place)
  miniBoxEl.style.cssText = "flex:none;position:relative;height:100%;background:#05060c;" +
    "border:1px solid #2a2f3a;border-radius:2px;overflow:hidden;box-sizing:border-box";
  const mini = document.createElement("canvas");
  mini.classList.add("sk-mini");
  mini.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%";
  miniBoxEl.append(mini);
  right.append(miniBoxEl);
  let miniMap: HTMLCanvasElement | null = null; // the whole platform at 2 px per tile, built once
  const miniBox = { x: 0, y: 0, w: 0, h: 0 }, miniFit = { s: 1, ox: 0, oy: 0 };
  const paintMini = (g: any) => {
    if (!st) return;
    const mw = Math.max(1, Math.round(mini.clientWidth || 280)), mh = Math.max(1, Math.round(mini.clientHeight || 80));
    if (mini.width !== mw) mini.width = mw;
    if (mini.height !== mh) mini.height = mh;
    const m2 = mini.getContext("2d");
    if (!m2) return;
    if (!miniMap) {
      miniMap = document.createElement("canvas");
      const T = 2, rows = st.grid;
      miniMap.width = (rows[0]?.length ?? 0) * T; miniMap.height = rows.length * T;
      const c2 = miniMap.getContext("2d");
      if (c2) for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) {
        const col = minimapCell(rows[y][x]);
        if (col) { c2.fillStyle = col; c2.fillRect(x * T, y * T, T, T); }
      }
    }
    const cx = cam.x, cy = cam.y;
    if (watching) { miniBox.x = 0; miniBox.y = 0; miniBox.w = st.w; miniBox.h = st.h; } // the whole platform
    else influenceBox(cx, cy, aspect, miniBox);
    const f = minimapFit(miniBox, mw, mh, miniFit);
    const X = (x: number) => f.ox + x * f.s, Y = (y: number) => f.oy + y * f.s;
    m2.clearRect(0, 0, mw, mh);
    m2.save();
    m2.beginPath(); m2.rect(X(miniBox.x), Y(miniBox.y), miniBox.w * f.s, miniBox.h * f.s); m2.clip();
    m2.drawImage(miniMap, X(0), Y(0), st.w * f.s, st.h * f.s);
    // stands, then flags you can place (home, or on your screen), then the dots, then the ships on your screen
    if (st.mode !== DEATHMATCH) st.stands.forEach(([sx, sy], t) => { m2.strokeStyle = FRINGE[t] ?? "#ccc"; m2.lineWidth = 1; m2.strokeRect(X(sx) - 3, Y(sy) - 3, 6, 6); });
    if (st.pw) { // power-up pads: hollow neutral diamonds, with a dot inside while one waits there
      m2.strokeStyle = SWITCH_IDLE; m2.fillStyle = SWITCH_IDLE; m2.lineWidth = 1;
      for (const [px, py] of st.pw.spots) {
        const x = X(px), y = Y(py);
        m2.beginPath(); m2.moveTo(x, y - 3.5); m2.lineTo(x + 3.5, y); m2.lineTo(x, y + 3.5); m2.lineTo(x - 3.5, y); m2.closePath(); m2.stroke();
      }
      for (const w of g.pw ?? []) { const at = st.pw.spots[w[0]]; if (at) m2.fillRect(X(at[0]) - 1.5, Y(at[1]) - 1.5, 3, 3); }
    }
    for (const fl of g.fl ?? []) if (fl.x != null && fl.st !== "carried") { m2.fillStyle = bannerDye(fl.tm); m2.fillRect(X(fl.x) - 2, Y(fl.y) - 2, 4, 4); }
    for (const d of g.d ?? []) {
      const x = X((d[2] + 0.5) * st.tile), y = Y((d[3] + 0.5) * st.tile);
      m2.fillStyle = d[0] === DOT.flag ? bannerDye(d[1]) : FRINGE[d[1]] ?? "#ccc";
      const r = d[0] === DOT.ship ? 2 : d[0] === DOT.flag ? 2.5 : 1;
      m2.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (const p of g.s ?? []) {
      const own = p.id === g.me?.id;
      m2.fillStyle = own ? "#ffffff" : FRINGE[p.tm] ?? "#ccc";
      m2.beginPath(); m2.arc(X(own ? cx : p.x), Y(own ? cy : p.y), own ? 3 : 2, 0, Math.PI * 2); m2.fill();
      if (p.fl != null) { m2.fillStyle = bannerDye(p.fl); m2.fillRect(X(p.x) + 1, Y(p.y) - 5, 3, 3); }
    }
    // your screen's rectangle
    m2.strokeStyle = "rgba(255,255,255,.7)"; m2.lineWidth = 1;
    m2.strokeRect(X(view.x), Y(view.y), view.w * f.s, view.h * f.s);
    m2.restore();
  };

  const board = document.createElement("div");
  board.classList.add("sk-board");
  board.style.cssText = "flex:none;display:flex;flex-direction:column;overflow:hidden;" +
    "font:600 11px system-ui,sans-serif;color:#e8e4da";
  const boardHead = document.createElement("div");
  boardHead.style.cssText = `font-size:13px;height:${BOARD_HEAD_H}px;line-height:${BOARD_HEAD_H}px;margin-bottom:2px;white-space:nowrap;overflow:hidden`;
  const boardRows = document.createElement("div");
  boardRows.style.cssText = `display:grid;grid-template-columns:1fr 1fr;grid-auto-flow:row dense;column-gap:10px;row-gap:1px;grid-auto-rows:${BOARD_ROW_H - 1}px`;
  board.append(boardHead, boardRows);
  right.append(board);
  // the panel's width is read only after a resize (CTO D1: no layout reads per frame); the boxes follow skBarLayout
  let layoutDirty = true;
  const onResize = () => { layoutDirty = true; };
  window.addEventListener("resize", onResize);
  const fitBar = () => {
    if (!layoutDirty) return;
    layoutDirty = false;
    const l = skBarLayout(Number(c.canvas.parentElement?.clientWidth) || Number(window.innerWidth) || 1280);
    miniBoxEl.style.width = `${l.mini.w}px`;
    board.style.width = `${l.board.w}px`;
  };
  fitBar();
  // each 2-team / Deathmatch row: the name (ellipsized) then the stats, never cut (brief: flex row, tabular figures);
  // 3-4 team rows keep the stats-first text in the name span
  const rowEls: { d: HTMLDivElement; n: HTMLSpanElement; s: HTMLSpanElement }[] = [];
  let boardCols = 2;
  const paintBoard = (g: any, teams: string[]) => {
    const dm = st?.mode === DEATHMATCH;
    const multi = !dm && teams.length > 2; // step 9: one dyed score and one column per team (fixed 300 px slot)
    const head = dm ? dmScoreText(g.score, st?.kill_limit ?? 0, !g.me)
      : st?.mode === SWITCHES ? switchScoreText(g.score, teams) : scoreText(g.score, teams);
    if (boardHead.textContent !== head) {
      if (multi) {
        boardHead.replaceChildren();
        teamScoreParts(g.score, teams).forEach((p, i) => {
          if (i) boardHead.append("  ·  ");
          const sp = document.createElement("span");
          sp.textContent = p.text; sp.style.color = p.color;
          boardHead.append(sp);
        });
      } else boardHead.textContent = head;
    }
    const cols = multi ? teams.length : 2;
    if (cols !== boardCols) { boardCols = cols; boardRows.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`; }
    const rows = g.board as any[];
    while (rowEls.length < rows.length) {
      const d = document.createElement("div");
      d.className = "sk-brow";
      const n = document.createElement("span"), sp = document.createElement("span");
      n.className = "sk-bn"; sp.className = "sk-bs";
      d.append(n, sp);
      boardRows.append(d); rowEls.push({ d, n, s: sp });
    }
    for (let i = 0; i < rowEls.length; i++) {
      const r = rows[i], { d, n, s: sp } = rowEls[i];
      // server bot names already end in "(bot)"
      const nt = r ? (multi ? `${r.c}·${r.k} ${r.n}` : r.n) : "";
      const stt = r && !multi ? (dm ? `${r.k}/${r.d}` : `${r.c} · ${r.k}/${r.d}`) : "";
      if (n.textContent !== nt) n.textContent = nt;
      if (sp.textContent !== stt) sp.textContent = stt;
      const gc = multi && r ? String(r.tm + 1) : ""; // each team's ships in its own column
      if (d.style.gridColumn !== gc) d.style.gridColumn = gc;
      const col = r ? (r.id === g.me?.id ? "#ffffff" : FRINGE[r.tm] ?? "#ccc") : "";
      if (d.style.color !== col) d.style.color = col;
    }
  };
  const paintPen = (t: string) => { if (penEl.textContent !== t) penEl.textContent = t; }; // only on change
  const say = (text: string, kind?: string) => { if (text) shell.message(text, kind); }; // the HUD's message line (queued, one at a time)
  // Switches: the hold countdown on the message line under one key, written only when its text changes (once a second),
  // ahead of the queue while it runs (brief: "the countdown outranks queued messages"); never over the map
  let holdShown = "";
  const paintHold = (g: any) => {
    if (st?.mode !== SWITCHES) return;
    const n = st.obelisks?.length ?? 3;
    const gp = goalPlaque(st.mode, (st.teams ?? TEAM_NAMES).length, n, st.hold_t ?? 0)!;
    shell.goal(gp.value, gp.label); // the goal plaque (written only on change)
    const l = g.ht ? holdLine(g.ht, st.teams ?? TEAM_NAMES, g.me ? g.me.tm : null, n) : null;
    const key = l ? `${l.kind}\u0001${l.text}` : "";
    if (key === holdShown) return;
    if (l && !holdShown) shell.clearMessage(CLAIM_KEY); // the countdown starts: the claim lines are old news
    holdShown = key;
    if (l) shell.message(l.text, l.kind, HOLD_KEY, true);
    else shell.clearMessage(HOLD_KEY);
  };

  // ------------------------------------------------------------------------------- input
  const LET_GO = ["pointerup", "pointercancel", "pointermove", "pointerdown"];
  // Every packet restarts the 50 ms beat, so a change that went at once is not followed by a needless repeat: the
  // stream stays under the server's limit however fast you mash (feedback bb7292bd: over it, turns were dropped).
  let beat: ReturnType<typeof setTimeout> | null = null, waiting = false, gone = false;
  let click = false; // a press whose laser has not gone yet: however short, it gets one when the next is due (one waits at most)
  let tapL = false, tapR = false; // pressed since the last packet: a click shorter than a wait still fires
  const rebeat = (ms: number) => { if (beat) clearTimeout(beat); beat = gone ? null : setTimeout(() => send(), ms); };
  const aimNow = () => { aim.x = view.x + mouse.x / zoom; aim.y = view.y + mouse.y / zoom; };
  const page = Math.floor(Math.random() * 2 ** 31); // two pages open on one seat: whose counts these are
  const send = (extra?: Record<string, unknown>) => {
    if (!isPlayer || gone) return;
    const t = performance.now();
    sendBudget.spend(t);
    waiting = false;
    rebeat(50);
    let shoot = fire.down || tapL;
    if (lastMe?.pw?.ds) click = false; // a press while disabled is forgotten
    const special = fire.right || keys.has(SPECIAL_KEY) || tapR;
    tapL = tapR = false;
    aimNow(); // where the mouse is now, not at the last frame (owner 8872185d: a flick and a click fired the old way)
    const cmd = input.command(keys, aim.x, aim.y, shoot, special, fire.presses);
    // the way you see it, from your ship as drawn: the server's own ship is up to a round trip behind and gave another angle
    const aa = drawnMe.on ? Math.atan2(aim.y - drawnMe.y, aim.x - drawnMe.x) : undefined;
    pred.input(cmd.seq, cmd.mx, cmd.my, t); // predict with exactly what the server gets
    // V4: your laser leaves the drawn hull rim toward the mouse the moment you fire; the server's bolt (same seq) adopts it
    const able = aa !== undefined && !!lastMe && !lastMe.dn && !!st && !lastMe.pw?.ds; // none while an EMP has your weapons off; in the pen too: a harmless laser (owner 2026-12-26)
    if (!shoot && !click) bolts.release();
    if (aa !== undefined && lastMe && able && (shoot || click) &&
        bolts.ready(t, laserGapMs(st!.bolt_cd ?? 0.2), lastMe.mana ?? 0, st!.bolt_mana ?? 10)) {
      click = false; shoot = true; cmd.fire = 1;
      muzzle(drawnMe.x, drawnMe.y, aim.x, aim.y, mz);
      bolts.fire(cmd.seq, mz.x, mz.y, aim.x - drawnMe.x, aim.y - drawnMe.y, st!.bolt_speed ?? 400, lastMe.tm, t, drawnMe.x, drawnMe.y);
      if (lastMe.id) noteShot(lastMe.id, aa);
    }
    // the server's laser flies along the angle of the packet that raised n1; the next such packet goes the moment it is due
    const paid = able && bolts.paid(lastMe!.mana ?? 0, st?.bolt_mana ?? 10), more = paid && (fire.down || click);
    if (!paid) click = false;
    const next = Math.ceil(bolts.dueIn(t));
    if (more && next > 0 && next < 50) rebeat(next);
    cmd.n1 = bolts.shown; cmd.more = more ? 1 : 0;
    const out = { ...cmd, pg: page, ...(aa !== undefined && { aa }), aspect, ...extra };
    c.send(out as unknown as Record<string, unknown>);
  };
  /** The held input changed: tell the server now, or the moment the budget allows. */
  const changed = () => {
    if (waiting) return;
    const ms = sendBudget.wait(performance.now());
    if (ms <= 0) send(); else { waiting = true; rebeat(ms); }
  };
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.metaKey) return;
    const k = keyName(e);
    // Ctrl and Alt leave the commands to the browser, but never swallow a turn
    if ((e.ctrlKey || e.altKey) && !isMove(k)) return;
    if (k === " " || k.startsWith("arrow")) e.preventDefault();
    if (!e.repeat && k === SELECT_KEY) { pick(nextSpecial(cycle(), held())); return; }
    if (k === DROP_KEY) { if (!e.repeat) send({ drop: 1 }); return; } // FB5: never a held key (no fire, no move)
    if (!heldKeys.press(e)) return;
    if (k === SPECIAL_KEY) { tapR = true; fire.presses++; }
    if (isMove(k) || k === SPECIAL_KEY) changed();
  };
  const ku = (e: KeyboardEvent) => { if (heldKeys.release(e)) changed(); };
  const buttons = (e: PointerEvent, onCanvas: boolean) => {
    const was = fire.down;
    if (!fire.sync(e, onCanvas)) return;
    if (fire.down && !was) click = true;
    if (fire.down) tapL = true;
    if (fire.right) tapR = true;
    changed();
  };
  const pm = (e: PointerEvent) => { // on the canvas: the aim, then the buttons (a press aims where it lands)
    const r = c.canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
    buttons(e, true);
  };
  const pu = (e: PointerEvent) => buttons(e, false); // anywhere: only ever lets go
  const cm = (e: Event) => e.preventDefault();
  // the mouse wheel cycles the special (down = next, one per notch); never scrolls or zooms the page over the canvas
  const wh = (e: WheelEvent) => {
    e.preventDefault();
    const n = wheel.feed(e.deltaY, e.deltaMode);
    if (n) pick(nextSpecial(cycle(), held(), n));
  };
  const blur = () => { heldKeys.clear(); fire.clear(); tapL = tapR = click = false; send(); }; // at once: a hidden tab's timers crawl
  if (isPlayer) {
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    for (const t of LET_GO) window.addEventListener(t, pu as EventListener);
    c.canvas.addEventListener("pointermove", pm);
    c.canvas.addEventListener("pointerdown", pm);
    c.canvas.addEventListener("wheel", wh as EventListener, { passive: false });
  }
  c.canvas.addEventListener("contextmenu", cm);
  // the watcher's free camera: WASD / arrows or a drag pan, the wheel zooms, a minimap click jumps there
  const wkd = (e: KeyboardEvent) => {
    if (!watching || (e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k.startsWith("arrow")) e.preventDefault();
    wkeys.add(k);
  };
  const wku = (e: KeyboardEvent) => { wkeys.delete(e.key.toLowerCase()); };
  const wpd = (e: PointerEvent) => {
    if (!watching || e.button !== 0) return;
    drag.on = true; drag.x = e.clientX; drag.y = e.clientY; c.canvas.style.cursor = "grabbing";
  };
  const wpm = (e: PointerEvent) => {
    if (!drag.on) return;
    fcam.drag(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY;
  };
  const wpu = () => { if (drag.on) { drag.on = false; c.canvas.style.cursor = watching ? "grab" : c.canvas.style.cursor; } };
  const wwh = (e: WheelEvent) => {
    if (!watching) return;
    e.preventDefault();
    const r = c.canvas.getBoundingClientRect();
    fcam.wheel(Math.sign(e.deltaY), e.clientX - r.left, e.clientY - r.top);
  };
  const wmini = (e: PointerEvent) => {
    if (!watching || !st) return;
    const r = mini.getBoundingClientRect();
    fcam.look((e.clientX - r.left - miniFit.ox) / miniFit.s, (e.clientY - r.top - miniFit.oy) / miniFit.s);
  };
  const wblur = () => { wkeys.clear(); drag.on = false; };
  window.addEventListener("keydown", wkd);
  window.addEventListener("keyup", wku);
  window.addEventListener("blur", wblur);
  window.addEventListener("pointerup", wpu);
  window.addEventListener("pointermove", wpm);
  c.canvas.addEventListener("pointerdown", wpd);
  c.canvas.addEventListener("wheel", wwh as EventListener, { passive: false });
  mini.addEventListener("pointerdown", wmini);
  if (isPlayer) rebeat(50);
  const heapTimer = setInterval(() => {
    const m = (performance as any).memory;
    if (!m) return;
    perf.heap.push(Math.round(m.usedJSHeapSize / 1e5) / 10);
    if (perf.heap.length > 600) perf.heap.splice(0, 300);
  }, 1000);

  // ------------------------------------------------------------------------------- particles (pooled, C4)
  const burst = (x: number, y: number, color: string, n: number, speed: number, life: number, r = 2.2, key = "") => {
    const now = performance.now();
    for (let i = 0, k = 0; i < MAX_PARTICLES && k < n; i++) {
      const p = parts[i];
      if (p.on) continue;
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      p.x = x; p.y = y; p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s; p.t0 = now; p.life = life * (0.6 + Math.random() * 0.4);
      p.c = color; p.r = r; p.key = key; p.on = true;
      k++;
    }
  };

  /** The one-time art builds on the first frames: the artist's galaxy (the step-5 one if it can't be built), then,
   *  with the arena known, the platform and FX atlases (if they can't be built, the step-5 look stays). */
  // V6b: the offscreen budget for this device, and the bytes measured (chunks, the art's atlases and canvases)
  const budget = offscreenBudget((navigator as any)?.deviceMemory);
  let artBytes = 0, chunkBytes = 0;
  const measure = () => { perf.offscreenMB = Math.round((chunkBytes + layerBytes() + artBytes) / 1e5) / 10; }; // V6b: the measured total
  const canvasBytes = (o: any, seen = new Set<any>()): number => {
    if (!o || typeof o !== "object" || seen.has(o)) return 0;
    seen.add(o);
    if (typeof o.width === "number" && typeof o.height === "number" && typeof o.getContext === "function") return o.width * o.height * 4;
    let b = 0;
    for (const v of Array.isArray(o) ? o : Object.values(o)) b += canvasBytes(v, seen);
    return b;
  };
  function loadArt(g2: CanvasRenderingContext2D) {
    if (!galaxy) {
      try { galaxy = buildGalaxyLayers(g2); } catch { galaxy = null; }
      if (!galaxy || !galaxy.length) galaxy = buildGalaxy(g2, () => document.createElement("canvas"));
      perf.layers = galaxy.length;
    }
    if (artTried || !st) return;
    artTried = true;
    try {
      plat = buildPlatformArt();
      fx = buildFxAtlas(st.teams.length > 2 ? [0, 1, 2, 3] : [0, 1]); // step 9: sparks in every live team's dye
      arenaIx = indexArena({ grid: st.grid, tile: st.tile, stands: st.stands, neutral: st.neutral ?? null, capture_r: st.capture_r });
      setShipExtras(fx, plat);
      artBytes = canvasBytes(fx) + canvasBytes(plat);
      perf.budgetMB = budget.total / 1e6;
      chunks = []; // re-bake with the art
      if (st.pw) void loadPower(st.teams.length > 2 ? [0, 1, 2, 3] : [0, 1]);
    } catch { plat = null; fx = null; arenaIx = null; }
  }

  /** Power-ups mode: its art, about 0.2 s in the worker (the first power-up comes 10 s after Start). */
  async function loadPower(teams: number[]) {
    const p = await buildPowerArtAsync(teams).catch(() => null);
    if (!p || gone || !fx || !plat) return;
    power = p;
    setShipExtras(fx, plat, p.atlas);
    artBytes += canvasBytes(p);
    measure();
    feedZones();
    if (isPlayer && lastMe && !wd.on) paintTiles(); // the icons
  }
  /** The newest view's clouds, wells and canisters. */
  function feedZones() {
    if (!fresh || !st?.pw) return;
    cans.feed(fresh.cn, freshAt);
    power?.zones.clouds(fresh.gz, mySide, sight, performance.now() / 1000);
    power?.zones.wells(fresh.gw, mySide, performance.now() / 1000);
  }

  // ------------------------------------------------------------------------------- the arena, drawn once (C1)
  function buildChunks(dprZoom: number) {
    if (!st) return;
    // v2 step 5: the chunks cover the platform plus a margin, which holds its rim and drop shadow (baked, V6); past
    // them the canvas shows the galaxy
    const M = PLATFORM_MARGIN, W = st.w + 2 * M, H = st.h + 2 * M;
    const s = chunkScale(W, H, dprZoom, budget.chunks);
    if (chunks.length && Math.abs(s - chunkAt) < 0.05) return;
    chunkAt = s;
    const pad = chunkPad(s);
    chunkBytes = 0;
    chunks = chunkRects(W, H, chunkSize(s)).map((r0) => {
      // overlap the next chunk by >= 2 device px (no 1 px seams where fractional blits meet); not past the margin
      const r = { x: r0.x - M, y: r0.y - M, w: Math.min(r0.w + pad, W - r0.x), h: Math.min(r0.h + pad, H - r0.y) };
      const cv = document.createElement("canvas");
      cv.width = Math.ceil(r.w * s);
      cv.height = Math.ceil(r.h * s);
      const g = cv.getContext("2d")!;
      g.setTransform(s, 0, 0, s, -r.x * s, -r.y * s);
      if (plat) bakeArena(g, r, { grid: st!.grid, tile: st!.tile, stands: st!.stands, neutral: st!.neutral ?? null, capture_r: st!.capture_r, ...(st!.pw && { pads: st!.pw.spots }) }, plat);
      else drawTiles(g, r);
      chunkBytes += cv.width * cv.height * 4;
      return { ...r, w: cv.width / s, h: cv.height / s, cv }; // blit the canvas at its exact scale
    });
    measure();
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
      const pt = PEN_CHARS.indexOf(pc);
      if (pt < 0) continue;
      g.fillStyle = "#14161c"; g.fillRect(cx * T, cy * T, T, T);
      g.strokeStyle = penLive(pt, st!.stands.length) ? DYES[pt] : "#7a7f88"; g.lineWidth = 2; g.globalAlpha = 0.7;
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
  /** A ship through the art seam (skimmerShip.ts: the artist's art or the interim circle). No aim: the seam has none. */
  function drawSkiff(g2: CanvasRenderingContext2D, s: SkiffDraw, mine: boolean, now: number) {
    const o = shipSt;
    o.x = s.x; o.y = s.y; o.team = s.tm; o.level = mine ? hullLevel(s.hp, st?.hp ?? 100) : s.hl; o.shield = s.sh; o.pen = false;
    o.carrying = s.fl >= 0; o.carry = s.fl >= 0 && !(st?.neutral != null && s.fl === NEUTRAL) ? s.fl : -1; o.moving = s.vx !== 0 || s.vy !== 0; o.mine = mine; o.now = now;
    o.vx = s.vx; o.vy = s.vy;
    const pn = performance.now(), hi = hits.get(s.id), sh = shots.get(s.id);
    o.hitAge = hi ? (pn - hi.t) / 1000 : 99; o.hitDir = hi ? hi.dir : 0; o.hitTeam = hi ? hi.tm : 0;
    o.fireAge = sh ? (pn - sh.t) / 1000 : 99; o.fireDir = sh && o.fireAge < MUZZLE_S ? sh.dir : 0;
    if (st?.pw) { o.armor = s.ar; o.disabled = s.ds; o.armorOff = s.arEnd === undefined ? 99 : (now - s.arEnd) / 1000; }
    drawShip(g2, o);
    if (!plat) drawCarry(g2, s, now); // the art ship orbits the carried token itself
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

  // ------------------------------------------------------------------------------- switch beacons (Switches)
  // Art brief "Switches": a floor beacon, cyan-white, taking its owner's colour (the platform art's base + glow, drawn
  // by drawArenaLive), with a claim-progress arc in the claiming team's colour. Without the art: a plain floor disc.
  function drawObelisks(g2: CanvasRenderingContext2D, ob: number[][] | undefined, now: number) {
    const spots = st?.obelisks;
    if (!spots || !ob) return;
    for (let i = 0; i < spots.length && i < ob.length; i++) {
      const [x, y] = spots[i], [own, by, hold] = ob[i];
      if (!plat) {
        g2.globalAlpha = 0.55 + 0.2 * Math.sin(now / 300 + i);
        g2.fillStyle = own >= 0 ? DYES[own] ?? SWITCH_IDLE : SWITCH_IDLE;
        g2.beginPath(); g2.arc(x, y, 12, 0, Math.PI * 2); g2.fill();
        g2.globalAlpha = 1;
      }
      if (by >= 0) { // a claim in progress: the arc fills over the claim time (1 s)
        g2.strokeStyle = FRINGE[by] ?? MAGIC; g2.lineWidth = 3;
        g2.beginPath(); g2.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, hold), false); g2.stroke();
      }
    }
  }

  // ------------------------------------------------------------------------------- shots
  /** A laser-look streak: the head at (x, y), trailing back along (vx, vy) (owner rule 16: the ricochet looks like the
   *  laser). */
  function streak(g2: CanvasRenderingContext2D, x: number, y: number, vx: number, vy: number, tm: number, len: number) {
    const sp = Math.hypot(vx, vy) || 1;
    const tx = x - (vx / sp) * len, ty = y - (vy / sp) * len;
    g2.strokeStyle = FRINGE[tm] ?? MAGIC; g2.lineWidth = 4; g2.globalAlpha = 0.55;
    g2.beginPath(); g2.moveTo(tx, ty); g2.lineTo(x, y); g2.stroke();
    g2.strokeStyle = MAGIC; g2.lineWidth = 1.6; g2.globalAlpha = 1;
    g2.beginPath(); g2.moveTo(tx, ty); g2.lineTo(x, y); g2.stroke();
  }

  /** Missiles (with a pooled smoke trail), grenades, explosions: the artist's FX atlas. */
  function drawSpecialsArt(g2: CanvasRenderingContext2D, g: any, since: number) {
    const pn = performance.now(), tsec = pn / 1000;
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      if (!p.on) continue;
      if (pn - p.t0 >= PUFF_MS) { p.on = false; continue; }
      drawPuff(g2, fx!, p.x, p.y, (pn - p.t0) / 1000, PUFF_MS / 1000, p.seed, camArt);
    }
    const lay = pn - puffAt >= 30;
    if (lay) puffAt = pn;
    const ws: number[][] = g.w ?? [];
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i]; // [id, x, y, a, tm]
      wispAt(w, since, st?.seeker_speed ?? 400, bolt);
      if (grid) { clipShot(grid, w[1], w[2], bolt.x, bolt.y, clip); bolt.x = clip.x; bolt.y = clip.y; }
      drawMissile(g2, fx!, w[4], bolt.x, bolt.y, w[3], tsec, camArt);
      if (lay) {
        const p = puffs.find((o) => !o.on);
        if (p) { p.x = bolt.x - Math.cos(w[3]) * 7; p.y = bolt.y - Math.sin(w[3]) * 7; p.t0 = pn; p.seed = puffSeed++ % 1000; p.on = true; }
      }
    }
    const fs: number[][] = g.g ?? [];
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i]; // [id, x, y, vx, vy, tm, tx, ty]: flies straight over every wall to the landing point
      grenadeAt(f, since, bolt); // never past the landing point (no snap back)
      // a long dotted trail (0.8 s of flight) and a smoke trail, so it is obvious it's coming (owner 2026-12-13)
      drawGrenade(g2, fx!, bolt.x - f[3] * 0.8, bolt.y - f[4] * 0.8, bolt.x, bolt.y, 1, tsec, camArt);
      if (lay) {
        const p = puffs.find((o) => !o.on);
        if (p) { p.x = bolt.x; p.y = bolt.y; p.t0 = pn; p.seed = puffSeed++ % 1000; p.on = true; }
      }
    }
    for (let i = 0; i < booms.length; i++) {
      const b = booms[i];
      if (!b.on) continue;
      const u = (pn - b.t0) / 1000;
      if (u >= 3) { b.on = false; continue; }
      drawExplosion(g2, fx!, b.x, b.y, b.r, u, b.seed, camArt);
    }
    for (let i = 0; i < shards.length; i++) { // the grenade's 16 shrapnel streaks
      const sh = shards[i];
      if (!sh.on) continue;
      const q = (pn - sh.t0) / SHARD_MS;
      if (q >= 1) { sh.on = false; continue; }
      const p = sh.pts;
      g2.globalAlpha = 0.9 * (1 - q); g2.strokeStyle = "#ffd27a"; g2.lineWidth = 1.4;
      g2.beginPath();
      for (let j = 0; j < p.length; j += 4) { g2.moveTo(p[j], p[j + 1]); g2.lineTo(p[j + 2], p[j + 3]); }
      g2.stroke();
    }
    g2.globalAlpha = 1;
  }

  // ------------------------------------------------------------------------------- power-ups mode
  /** On the deck under the ships: the gas, then the wells. */
  function drawZones(g2: CanvasRenderingContext2D, t: number) {
    power!.zones.drawClouds(g2, t, camArt);
    power!.zones.drawWells(g2, t, camArt);
  }
  /** The waiting power-ups, and the burst where one was just taken. */
  function drawWaiting(g2: CanvasRenderingContext2D, t: number) {
    const rows: number[][] = fresh?.pw ?? [], spots = st!.pw!.spots;
    for (let i = 0; i < rows.length; i++) {
      const id = POWER_IDS[rows[i][1]], at = spots[rows[i][0]]; // no kind: it is off your screen
      if (id && at) drawPowerUp(g2, power!, fx!, id, at[0], at[1], t, camArt);
    }
    for (let i = 0; i < taken.length; i++) {
      const b = taken[i];
      if (!b.on) continue;
      if (t - b.t0 >= TAKEN_S) { b.on = false; continue; }
      drawBurst(g2, fx!, "spark.neutral", b.x, b.y, t - b.t0, false, camArt);
    }
  }
  /** Over the ships: EMP shots (blended as the missiles are), canisters, the EMP's bursts. */
  function drawPowerShots(g2: CanvasRenderingContext2D, g: any, since: number, t: number) {
    const es: number[][] = g.em ?? [], speed = st!.pw!.n.emp?.speed ?? 400;
    for (let i = 0; i < es.length; i++) {
      const w = es[i]; // [id, x, y, angle, side]
      wispAt(w, since, speed, bolt);
      if (grid) { clipShot(grid, w[1], w[2], bolt.x, bolt.y, clip); bolt.x = clip.x; bolt.y = clip.y; }
      drawEmpShot(g2, power!, fx!, w[4], bolt.x, bolt.y, w[3], t, camArt);
    }
    for (let i = 0; i < cans.list.length; i++) {
      const k = cans.list[i];
      if (k.id >= 0) drawCanister(g2, power!, fx!, k.kind, k.side, k.x0, k.y0, k.x1, k.y1, lobAt(k, t), t, camArt);
    }
    for (let i = 0; i < emps.length; i++) {
      const b = emps[i];
      if (!b.on) continue;
      if (t - b.t0 >= EMP_TIME) { b.on = false; continue; }
      drawEmpBurst(g2, power!, fx!, b.side, b.x, b.y, t - b.t0, b.reach, camArt);
    }
  }
  function empBurst(x: number, y: number, side: number) {
    const b = emps.find((o) => !o.on) ?? emps[0];
    b.x = x; b.y = y; b.side = side; b.t0 = performance.now() / 1000; b.on = true;
    // the event's spot is rounded: at a wall it can lie just inside the bar, where nothing is in sight. Take the open side.
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      empReach(x + dx, y + dy, sight, b.reach);
      if (b.reach.some((v) => v > 1)) break;
    }
  }

  const flight = { vx: 0, vy: 0, bank: true }; // a bouncing laser bounces off every wall
  function drawSpecials(g2: CanvasRenderingContext2D, g: any, since: number) {
    // ricochets: drawn like the laser, flown on between snapshots
    const rs: number[][] = g.r ?? [];
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i]; // [id, x, y, vx, vy, tm]
      boltAt(r, since, bolt);
      flight.vx = r[3]; flight.vy = r[4];
      if (grid) clipShot(grid, r[1], r[2], bolt.x, bolt.y, clip, flight); else { clip.x = bolt.x; clip.y = bolt.y; clip.dx = r[3]; clip.dy = r[4]; }
      if (fx) drawLaser(g2, fx, r[5], clip.x, clip.y, Math.atan2(clip.dy, clip.dx), 40, camArt);
      else streak(g2, clip.x, clip.y, clip.dx, clip.dy, r[5], STREAK);
    }
    if (fx) { drawSpecialsArt(g2, g, since); return; }
    // missiles: a dark body with a team-colour nose and a smoke trail
    const ws: number[][] = g.w ?? [];
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i]; // [id, x, y, a, tm]
      wispAt(w, since, st?.seeker_speed ?? 400, bolt);
      const ca = Math.cos(w[3]), sa = Math.sin(w[3]);
      g2.strokeStyle = "rgba(200,200,210,.35)"; g2.lineWidth = 4;
      g2.beginPath(); g2.moveTo(bolt.x - ca * 26, bolt.y - sa * 26); g2.lineTo(bolt.x - ca * 6, bolt.y - sa * 6); g2.stroke();
      g2.strokeStyle = "#d8dce4"; g2.lineWidth = 3.2;
      g2.beginPath(); g2.moveTo(bolt.x - ca * 7, bolt.y - sa * 7); g2.lineTo(bolt.x, bolt.y); g2.stroke();
      g2.fillStyle = FRINGE[w[4]] ?? MAGIC;
      g2.beginPath(); g2.arc(bolt.x, bolt.y, 2.2, 0, Math.PI * 2); g2.fill();
    }
    // grenades: a small dark ball with a blinking team light, rolling on toward the aimed point
    const fs: number[][] = g.g ?? [];
    const blink = Math.floor(performance.now() / 90) % 2 === 0;
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i]; // [id, x, y, vx, vy, tm, tx, ty]
      grenadeAt(f, since, bolt);
      g2.fillStyle = "#3a3f4a";
      g2.beginPath(); g2.arc(bolt.x, bolt.y, 10, 0, Math.PI * 2); g2.fill();
      g2.fillStyle = blink ? "#fff3b0" : DYES[f[5]] ?? "#ff8a2a";
      g2.fillRect(bolt.x - 3, bolt.y - 3, 6, 6);
    }
    // shrapnel: 16 short-lived streaks out of each burst
    const pnow = performance.now();
    for (let i = 0; i < shards.length; i++) {
      const sh = shards[i];
      if (!sh.on) continue;
      const k = (pnow - sh.t0) / SHARD_MS;
      if (k >= 1) { sh.on = false; continue; }
      const p = sh.pts;
      g2.globalAlpha = 0.9 * (1 - k); g2.strokeStyle = "#ffd27a"; g2.lineWidth = 1.4;
      g2.beginPath();
      for (let j = 0; j < p.length; j += 4) { g2.moveTo(p[j], p[j + 1]); g2.lineTo(p[j + 2], p[j + 3]); }
      g2.stroke();
    }
    g2.globalAlpha = 1;
  }

  function drawBanner(g2: CanvasRenderingContext2D, f: any, now: number) {
    if (f.st === "carried" || f.x == null) return; // drawn on the carrier; off screen: no spot sent (rule 22)
    const wave = Math.sin(now / 150 + f.tm) * 2;
    g2.strokeStyle = "#3a2e22"; g2.lineWidth = 3;
    g2.beginPath(); g2.moveTo(f.x, f.y); g2.lineTo(f.x, f.y - 26); g2.stroke();
    if (f.st === "gone") return; // a captured neutral banner, back on its stand soon
    g2.fillStyle = bannerDye(f.tm);
    g2.beginPath(); g2.moveTo(f.x, f.y - 26); g2.lineTo(f.x + 18, f.y - 21 + wave); g2.lineTo(f.x, f.y - 14); g2.fill();
    if (f.st === "dropped") { g2.strokeStyle = FRINGE[f.tm]; g2.lineWidth = 1.5; g2.beginPath(); g2.arc(f.x, f.y, 14, 0, Math.PI * 2); g2.stroke(); }
  }

  const sfx = (k: SfxKey, own: boolean, group?: string) => play(SFX[k], group ? { ...sfxOpts(k, own), group } : sfxOpts(k, own)); // the brief's vol, tonal clips exact (step 18)
  function onEvents(evs: any[], me: any, now: number) {
    for (const e of evs) {
      if (e.k === "shot") sfx("shot", e.pid === me?.id);
      else if (e.k === "blocked") bolts.blocked(e.q); // an ally stands at your muzzle: no laser
      else if (e.k === "hit") {
        burst(e.x, e.y, FRINGE[e.tm] ?? MAGIC, 8, 90, 300, 2.2, sparkKey(fx?.frames, e.tm)); sfx("hit", e.pid === me?.id);
        const v = e.pid != null ? drawnShips.find((d) => d.id === e.pid) : undefined;
        if (v) hits.set(v.id, { t: performance.now(), dir: Math.atan2(e.y - v.y, e.x - v.x), tm: e.tm ?? 0 });
      }
      else if (e.k === "puff") burst(e.x, e.y, "rgba(200,190,170,.9)", 5, 50, 260, 1.6);
      else if (e.k === "ward") burst(e.x, e.y, MAGIC, 6, 70, 260);
      else if (e.k === "spawn") { if (e.x != null) burst(e.x, e.y, MAGIC, 10, 60, 450); if (e.pid === me?.id) sfx("pen", true); }
      else if (e.k === "kill") {
        const at = e.vid === me?.id && deathSpot ? deathSpot : e; // your own: on your ship as you saw it
        if (at.x != null) burst(at.x, at.y, "#ffb060", 18, 120, 600, 2.8, sparkKey(fx?.frames, "fire"));
        sfx("kill", e.vid === me?.id || e.kid === me?.id);
        feed.push(e, me?.id, st?.causes); // the kill feed (bottom panel), never the top message line (layout v3)
        if (e.sl && e.vid === me?.id) say(SLIT_NOTE, "warn"); // step 8: shot through a firing slit (HUD line, not the map)
      } else if (e.k === "flag") {
        const teams = st?.teams ?? TEAM_NAMES;
        if (teams.length > 2) { // step 9: team lines, yours in brass, your losses in rust (the HUD message line)
          const l = teamFlagLine(e, teams, me ? me.tm : null);
          if (l.text) say(l.text, l.kind);
        } else {
          const line = flagLine(e, teams);
          if (line) say(line);
        }
        if (e.e === "captured") sfx("captured", true);
        else if (e.e === "taken") sfx("taken", true);
        else if (e.e === "returned") sfx("returned", true);
      } else if (e.k === "msg") { const t = MSG_TEXT[e.m]; if (t) say(t); }
      else if (e.k === "ric") sfx("ric", e.pid === me?.id);
      else if (e.k === "wisp") sfx("wisp", e.pid === me?.id);
      else if (e.k === "toss") sfx("toss", e.pid === me?.id);
      else if (e.k === "blast") {
        if (fx) boom(e.x, e.y, 32); else burst(e.x, e.y, "#ffb060", 10, 80, 320, 2);
        sfx("blast", !!me && e.tm === me.tm);
      }
      else if (e.k === "burst") {
        if (fx) boom(e.x, e.y, 48); else { burst(e.x, e.y, "#ff9a3c", 18, 130, 480, 3); burst(e.x, e.y, "#ffd27a", 8, 60, 360, 2); }
        sfx("burst", e.pid != null ? e.pid === me?.id : !!me && e.tm === me.tm);
        if (Array.isArray(e.r) && e.r.length) {
          const sh = shards.find((x) => !x.on) ?? shards[0];
          shrapnelLines(e.x, e.y, e.a ?? 0, e.r, sh.pts); sh.t0 = performance.now(); sh.tm = e.tm ?? 0; sh.on = true;
        }
      }
      else if (e.k === "portal") {
        burst(e.x, e.y, MAGIC, 10, 80, 350); if (e.tx != null) burst(e.tx, e.ty, MAGIC, 10, 80, 350);
        sfx("portal", e.pid === me?.id);
      } else if (e.k === "obelisk") {
        // one claim line at a time (CLAIM_KEY); a retake that stops the countdown goes on the line at once, ahead of the
        // countdown (cleared in paintHold this same view) and of any older claim line (verifier fix round 1)
        const l = switchClaimLine(e, st?.teams ?? TEAM_NAMES, me ? me.tm : null);
        shell.message(l.text, l.kind, CLAIM_KEY, e.stop ? "now" : false);
        sfx("obelisk", true);
      }
      // power-ups mode
      else if (e.k === "pick") {
        const b = taken.find((o) => !o.on) ?? taken[0];
        if (e.x != null) { b.x = e.x; b.y = e.y; b.t0 = performance.now() / 1000; b.on = true; }
        sfx("power", e.pid === me?.id);
      } else if (e.k === "got" && st?.pw) { // yours: what it does, on the message line
        takenLines(e.p, st.pw).forEach((t, i) => shell.message(t, "good", `got${i}`));
      } else if (e.k === "emp") sfx("emp", e.pid === me?.id);
      else if (e.k === "emph") {
        if (e.x != null) empBurst(e.x, e.y, e.tm);
        sfx("empHit", e.pid === me?.id || (me?.pw?.ds ?? 0) > (lastMe?.pw?.ds ?? 0)); // you fired it, or it hit you
      } else if (e.k === "gas") sfx("gas", e.pid === me?.id);
      else if (e.k === "well") {
        sfx("well", e.pid === me?.id, `sk-well${wells++ % 4}`);
        wellOn = true;
      }
    }
    void now;
  }

  function hudPaint(g: any) {
    const me = g.me;
    const teams = st?.teams ?? TEAM_NAMES;
    const dm = st?.mode === DEATHMATCH;
    const res: any[] = dm ? [
      { key: "score", icon: "☠", value: `${g.score[0]}/${st?.kill_limit ?? 0}`, title: dmScoreText(g.score, st?.kill_limit ?? 0, !me) },
      { key: "clock", icon: "⏱", value: clockText(g.t), title: "time left (then most kills wins; a tie is a draw)" },
    ] : st?.mode === SWITCHES ? [
      { key: "score", icon: "◈", value: `${g.score[0]}-${g.score[1]}`, title: switchScoreText(g.score, teams) },
      { key: "clock", icon: "⏱", value: clockText(g.t), title: "time left (then most switches held wins; a tie is a draw)" },
    ] : [
      { key: "score", icon: "🏳", value: g.score.join("-"), title: scoreText(g.score, teams) }, // 3-4 teams: "2-1-3-0"
      { key: "clock", icon: "⏱", value: clockText(g.t), title: "time left (most captures wins; a tie is a draw)" },
    ];
    if (me) res.push({ key: "kd", icon: "⚔", value: `${me.k}/${me.d}`, title: "kills / deaths" });
    shell.resources(res);
    const gp = st?.mode === SWITCHES ? null : goalPlaque(st?.mode, teams.length); // step 9 (top bar plaque); switches: paintHold
    if (gp) shell.goal(gp.value, gp.label);
    paintBoard(g, teams); // in the bottom HUD (fix round 1: the shared top-right scoreboard sat over the map)
    paintHold(g);
    // bottom HUD: hull (red) and energy (blue), the selector, the message line
    const hpMax = st?.hp ?? 100, enMax = st?.mana_max ?? 100;
    const hp = me ? Math.max(0, me.hp) : 0, en = me ? me.mana : 0;
    hpBar.f.style.width = `${Math.round(100 * Math.min(1, hp / hpMax))}%`;
    enBar.f.style.width = `${Math.round(100 * manaFrac(en, enMax))}%`;
    const plates = me?.pw?.a?.[0];
    const hpT = me ? hullText(hp, hpMax) + (plates ? ` \u00b7 Armor ${plates}` : "") : "Watching", enT = me ? `${energyText(en, enMax)} · ${shotsLeft(en, st?.bolt_mana ?? 10)} shots` : "";
    if (hpBar.t.textContent !== hpT) hpBar.t.textContent = hpT;
    if (enBar.t.textContent !== enT) enBar.t.textContent = enT;
    if (isPlayer && st) paintTiles();
    paintFeed();
    paintMini(g);
    // your own killer / cause / counter line with the countdown: the pen line in the bottom panel while you wait
    if (me && !me.alive) {
      const d = penTitle(me.cause, st?.causes);
      paintPen(`${penText(me.rs)} · ${d.counter ? `${d.title}. Counter: ${d.counter}` : d.title}`);
    } else paintPen("");
    const boosts = powerHint(me?.pw), flag = me && me.alive && !me.dn && me.fl >= 0 ? carryHint(g.fl, me.tm) : "";
    shell.hint(me ? (boosts && flag ? `${boosts} \u00b7 ${flag}` : boosts || flag)
      : "Watching the whole map: WASD, arrows or drag to move, wheel to zoom, click the minimap to jump");
  }

  /** Step 6: your skiff from this snapshot, replayed forward (only while alive: a respawn is the server's to show). */
  function reconcile(g: any) {
    const me = g.me;
    let row: any = null;
    if (me) for (let i = 0; i < g.s.length; i++) if (g.s[i].id === me.id) { row = g.s[i]; break; }
    if (!isPlayer || !grid || !predicts(me, !!row)) { pred.stop(); return; } // FB2: stopped while down and in the pen
    mySpeed = shipSpeed(me.fl >= 0);
    const r0 = performance.now();
    pred.reconcile(me, row.hd, r0, grid, mySpeed, g.gw);
    const p = perf.pred;
    p.reconcileMs = 0.9 * p.reconcileMs + 0.1 * (performance.now() - r0);
    p.replay = pred.replayed; p.gap = Math.round(pred.gap * 10) / 10; p.rtt = Math.round(pred.rttMs()); p.snaps++;
  }

  /** The shot landed: your death plays now (its held events, the HUD of the newest view) and the camera holds on the
   *  wreck through the break-up. */
  function release(now: number) {
    deathSpot = { x: wd.ship.x, y: wd.ship.y };
    wreck.x = wd.ship.x; wreck.y = wd.ship.y; wreck.until = now + WRECK_MS;
    onEvents(wd.end(), lastMe, now);
    deathSpot = null;
    if (heldG) { hudPaint(heldG); heldG = null; }
  }

  return {
    state(g, events, stat, now) {
      const t0 = performance.now();
      if (stat) { st = stat; bolts.marks = !!stat.shot_marks; chunks = []; grid = new TileGrid(stat.grid, stat.tile); power?.zones.clear(); if (stat.pw) bar.classList.add("sk-power"); }
      if (st?.pw && !clipsAsked && audioCtx()) { clipsAsked = true; void loadClips(SKIMMER_POWER_CLIPS); }
      snaps.push(g, now);
      const evs = g.ev || [];
      if (wd.on && (!g.me || g.me.alive)) release(now); // back already (a 0 s wait) or gone: show it at once
      if (wd.on) wd.hold(evs);
      else if (isPlayer && haveDrawn && g.me && !g.me.alive && lastMe?.alive) { // the view saying you died
        const buf = snaps.buf, n = buf.length;
        wd.start(now, buf[n - 1].t, n > 1 ? buf[n - 2].t : buf[n - 1].t, lastDrawn, evs);
      } else onEvents(evs, g.me, now);
      void events;
      names.clear();
      for (const r of g.board) names.set(r.id, r.n);
      if (st) reconcile(g);
      if (g.me?.pw?.ds && !lastMe?.pw?.ds) bolts.disable(g.b ?? []);
      if (isPlayer && armorCritical(lastMe, g.me, st?.hp ?? 100)) sfx("armor", true);
      lastMe = g.me;
      if (st?.pw) {
        // a timed weapon that ran out (or died with you) is not selected any more: the server went back to the old one (PW15)
        if (picked && st.pw.ids.includes(picked) && !timedRow(picked, st.pw, lastMe?.pw)) picked = null;
        fresh = g; freshAt = t0 / 1000;
        feedZones();
      }
      if (wd.on) heldG = g; // walking dead: the HUD still shows you alive until the shot lands
      else hudPaint(g); // the HUD changes only with a snapshot (15 Hz), never per frame (C4)
      perf.ms.net = 0.9 * perf.ms.net + 0.1 * (performance.now() - t0);
    },
    frame(now) {
      const f0 = performance.now();
      if (lastNow) { perf.frames.push(now - lastNow); if (perf.frames.length > 1200) perf.frames.splice(0, 600); }
      const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0;
      lastNow = now;
      shell.fit();
      fitBar();
      const g2 = c.g2;
      // sizeCanvas without its tuple (C4)
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cv = canvasSize(c.canvas), w = cv[0], h = cv[1]; // cached tuple: no layout read, no allocation
      if (c.canvas.width !== Math.round(w * dpr) || c.canvas.height !== Math.round(h * dpr)) {
        c.canvas.width = Math.round(w * dpr);
        c.canvas.height = Math.round(h * dpr);
      }
      g2.setTransform(dpr, 0, 0, dpr, 0, 0);
      g2.fillStyle = "#04050b"; // deep space under the galaxy layers
      g2.fillRect(0, 0, w, h);
      if (!galaxy || (!artTried && st)) loadArt(g2); // the one-time builds (load time, V6)
      if (!snaps.pairInto(now, pr) || !st) return;
      const b = pr.b;
      const g = b;
      const n0 = performance.now();
      const skiffs = blender.blend(pr.a.s, b.s, pr.t, now);
      const meId = g.me?.id;
      const late = now - snaps.delay - pr.bt; // no newer view yet: the others fly on a moment (hitching)
      if (grid && late > 0) for (let i = 0; i < skiffs.length; i++) if (!skiffs[i].pn) coast(skiffs[i], late, grid);
      let mine: SkiffDraw | undefined;
      for (let i = 0; i < skiffs.length; i++) if (skiffs[i].id === meId) { mine = skiffs[i]; break; }
      // step 6: your own skiff where the prediction has it (now), everyone else interpolated (110 ms ago)
      if (grid) pred.advance(dt, grid, mySpeed);
      if (mine && pred.active) {
        mine.x = pred.drawX(); mine.y = pred.drawY(); mine.hd = pred.drawHd();
      }
      if (wd.on) { // walking dead: your ship stays where you last saw it until the shot lands
        if (mine) Object.assign(mine, wd.ship);
        else { mine = wd.ship; skiffs.push(mine); }
      } else { haveDrawn = !!mine; if (mine) Object.assign(lastDrawn, mine); }
      drawnMe.on = !!mine; if (mine) { drawnMe.x = mine.x; drawnMe.y = mine.y; }
      // space sounds: a hum as your own (living) ship gets onto a conveyor belt
      const onBelt = !!(mine && grid && g.me?.alive && grid.currentAt(mine.x, mine.y) >= 0);
      if (beltEntered(wasOnBelt, onBelt)) sfx("belt", true);
      wasOnBelt = onBelt;
      drawnShips = skiffs;
      zoom = gameZoom(w, h);
      watching = !g.me;
      if (watching) { // the watcher's free camera (whole map, owner 2026-12-13)
        fcam.frame(st.w, st.h, w, h, zoom);
        const kx = (wkeys.has("d") || wkeys.has("arrowright") ? 1 : 0) - (wkeys.has("a") || wkeys.has("arrowleft") ? 1 : 0);
        const ky = (wkeys.has("s") || wkeys.has("arrowdown") ? 1 : 0) - (wkeys.has("w") || wkeys.has("arrowup") ? 1 : 0);
        if (kx || ky) fcam.pan(kx, ky, dt);
        zoom = fcam.zoom;
        cam.x = fcam.x; cam.y = fcam.y;
      } else {
        // owner rule 22: the camera is your ship, always (in the pen too; never clamped at the platform's edge);
        // walking dead: it holds on the wreck through the break-up; FB2: and on through the 2 s down (nothing new is
        // drawn there), then snaps to the pen
        if (g.me.alive) wreck.until = 0;
        if (wd.on) { cam.x = wd.ship.x; cam.y = wd.ship.y; } // (the view already has you down, at the server's spot behind you)
        else if (now < wreck.until || (g.me.dn && wreck.until > 0)) { cam.x = wreck.x; cam.y = wreck.y; }
        else ownCamera(g.me, mine, cam);
      }
      aspect = clampAspect(w, h);
      viewRect(cam.x, cam.y, w, h, zoom, view);
      perf.cam.x = cam.x; perf.cam.y = cam.y;
      aimNow();
      // the crosshair cursor (owner rule 13): set only when the hover state changes
      if (watching) {
        cursorSet = false;
        if (!drag.on && c.canvas.style.cursor !== "grab") c.canvas.style.cursor = "grab";
      } else {
        const hot = isPlayer && overEnemy(skiffs, g.me?.tm, aim.x, aim.y);
        if (hot !== cursorHot || !cursorSet) { cursorHot = hot; cursorSet = true; c.canvas.style.cursor = crosshairCursor(hot); }
      }
      perf.ms.net = 0.9 * perf.ms.net + 0.1 * (performance.now() - n0);
      // arena: the galaxy behind (one pattern fill per layer), then the on-screen platform chunks
      const a0 = performance.now();
      if (galaxy) drawGalaxy(g2, galaxy, cam.x, cam.y, zoom, w, h);
      buildChunks((watching ? gameZoom(w, h) : zoom) * dpr); // a watcher's zoom never rebakes them (FreeCam)
      g2.save();
      g2.scale(zoom, zoom);
      g2.translate(-view.x, -view.y);
      for (const ch of chunks) {
        if (ch.x + ch.w < view.x || ch.x > view.x + view.w || ch.y + ch.h < view.y || ch.y > view.y + view.h) continue;
        g2.drawImage(ch.cv, ch.x, ch.y, ch.w, ch.h);
      }
      const k = zoom * dpr;
      camArt.k = k; camArt.ox = -view.x * k; camArt.oy = -view.y * k;
      const tsec = now / 1000;
      if (plat && arenaIx) {
        if (g.ob) for (let i = 0; i < switchTeam.length; i++) switchTeam[i] = i < g.ob.length ? g.ob[i][0] : -1;
        drawArenaLive(g2, plat, arenaIx, st.tile, tsec, view.x, view.y, view.x + view.w, view.y + view.h, camArt, switchTeam);
      }
      perf.ms.arena = 0.9 * perf.ms.arena + 0.1 * (performance.now() - a0);
      // flags, ships, shots; with power-ups on: stands and switches, gas, wells, dropped flags, waiting power-ups, ships, shots
      const s0 = performance.now(), pt = s0 / 1000, pwOn = !!(st.pw && power && fx && plat);
      let pms = 0;
      if (wellOn && s0 - freshAt * 1000 > 400) stopWells(); // no views any more: the match is over
      if (plat) {
        const home = [false, false, false, false, false]; // 0-3 the teams, 4 the neutral banner
        for (const fl of g.fl) {
          const neut = st.neutral != null && fl.tm === NEUTRAL; // index 2 is Blue with 3-4 teams (no neutral there)
          const tm = neut ? NEUTRAL_FLAG : fl.tm;
          if (fl.st === "home") home[neut ? 4 : fl.tm] = true;
          else if (fl.st === "dropped" && fl.x != null && !pwOn) drawToken(g2, plat, tm, fl.x, fl.y, tsec, camArt);
        }
        if (st.mode !== DEATHMATCH) st.stands.forEach(([sx, sy], t) => drawStand(g2, plat!, t, sx, sy, home[t], tsec, camArt));
        if (st.neutral) drawStand(g2, plat, NEUTRAL_FLAG, st.neutral[0], st.neutral[1], home[4], tsec, camArt);
      } else for (const fl of g.fl) drawBanner(g2, fl, now);
      drawObelisks(g2, g.ob, now);
      if (pwOn) {
        const z0 = performance.now();
        drawZones(g2, pt);
        for (const fl of g.fl) if (fl.st === "dropped" && fl.x != null) drawToken(g2, plat!, st.neutral != null && fl.tm === NEUTRAL ? NEUTRAL_FLAG : fl.tm, fl.x, fl.y, tsec, camArt);
        drawWaiting(g2, pt);
        pms = performance.now() - z0;
      }
      for (const s of skiffs) drawSkiff(g2, s, s.id === meId, now);
      // bolts fly straight: placed at render time from the newer snapshot (behind it when blending toward it)
      const since = Math.max(-0.2, Math.min(0.2, (now - snaps.delay - pr.bt) / 1000));
      const touched = bolts.sync(g.b, since, performance.now(), shooterAt, grid, skiffs, wd.on ? wd.ship : null, meId);
      if (wd.due(now, now - snaps.delay, touched)) release(now);
      for (const bo of bolts.list) {
        if (bo.spent) continue; // your bolt reached an enemy hull (verify fix 2)
        if (fx) drawLaser(g2, fx, bo.tm, bo.x, bo.y, Math.atan2(bo.dy, bo.dx), Math.hypot(bo.x - bo.fx0, bo.y - bo.fy0), camArt);
        else streak(g2, bo.x, bo.y, bo.dx, bo.dy, bo.tm, STREAK);
      }
      drawSpecials(g2, g, since);
      if (pwOn) {
        const z0 = performance.now();
        drawPowerShots(g2, g, since, pt);
        perf.ms.power = 0.9 * (perf.ms.power ?? 0) + 0.1 * (pms + performance.now() - z0);
      }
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
      let sparkXf = false; // drawFrame left the atlas transform on the context
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = parts[i];
        if (!p.on) continue;
        const k = (pnow - p.t0) / p.life;
        if (k >= 1) { p.on = false; continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (fx && p.key) { // the artist's spark streak, along its flight, shrinking and fading
          drawParticle(g2, fx, p.key, p.x, p.y, p.vx, p.vy, k, camArt);
          sparkXf = true;
          continue;
        }
        if (sparkXf) { g2.setTransform(camArt.k, 0, 0, camArt.k, camArt.ox, camArt.oy); sparkXf = false; } // back to world
        g2.globalAlpha = 1 - k;
        g2.fillStyle = p.c;
        g2.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
      g2.globalAlpha = 1;
      g2.restore();
      // (the holding pen's countdown is on the pen line in the bottom panel: owner 2026-12-13 "or in the hud")
      perf.ms.fx = 0.9 * perf.ms.fx + 0.1 * (performance.now() - p0);
      const h0 = performance.now();
      perf.ms.hud = 0.9 * perf.ms.hud + 0.1 * (performance.now() - h0);
      perf.ms.total = 0.9 * perf.ms.total + 0.1 * (performance.now() - f0);
    },
    notice: shell.notice, // arcade notices (lag recovery) go to the HUD message line: no popups
    destroy() {
      window.removeEventListener("resize", onResize);
      c.canvas.style.cursor = "";
      gone = true;
      stopWells();
      if (beat) clearTimeout(beat);
      clearInterval(heapTimer);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      for (const t of LET_GO) window.removeEventListener(t, pu as EventListener);
      c.canvas.removeEventListener("pointermove", pm);
      c.canvas.removeEventListener("pointerdown", pm);
      c.canvas.removeEventListener("contextmenu", cm);
      c.canvas.removeEventListener("wheel", wh as EventListener);
      window.removeEventListener("keydown", wkd);
      window.removeEventListener("keyup", wku);
      window.removeEventListener("blur", wblur);
      window.removeEventListener("pointerup", wpu);
      window.removeEventListener("pointermove", wpm);
      c.canvas.removeEventListener("pointerdown", wpd);
      c.canvas.removeEventListener("wheel", wwh as EventListener);
      mini.removeEventListener("pointerdown", wmini);
      box.remove(); board.remove();
      shell.destroy();
    },
  };
}
