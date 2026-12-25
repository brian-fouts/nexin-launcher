import { loadClips, play as playSfx } from "../audio";
import { blendById, color, moveVector, Snapshots, type Fit } from "../util";
import { drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "./types";
import type { IceBoard } from "./iceBoard";
import { beastFor, heroKind, placeHeroes, placeMonsters } from "./iceMonstersLogic";
import { rideScale, rippleHeight } from "../art/iceRipples";
import { drawLoading, icePreload, progress } from "./iceLoading";
import { drawGiantShroom, drawPatchwork, drawShroom, mushroomSpots, tripFrame } from "./shroomTheme";
import { WAITING_RIVAL, boostLook, checkpointText, deathSound, iceSound, levelClearText, pickupText, raceGoal, raceRows, raceTip, readyText, reviveTip } from "./escapeRace";
const noSfx = (_n: string, _o?: unknown) => {};
import { drawQueue } from "./queuePath";
import type { ModelLayer } from "./modelLayer";
import { HEROES, SHROOM_IDLE, SHROOM_ROSTER, shroomBreaths, shroomCast } from "./modelLayerLogic";
import { bufferTiles, cameraFit, cameraScale, follow, PAN_SPEEDS, panBound, RespawnRecentre, screenRect, steerKeys, visibleRect } from "./escapeCamera";
import { Hud } from "./hud";
import { worldBiggerThanScreen, type ScoreRow } from "./hudLogic";
import { RESEND_GAP_MS, targetDue } from "./sendRate";
import { MarkPool } from "./groundMarksLogic";
import { buildAtlas, drawFires, drawMarks, drawTells } from "./groundMarksArt";
import { boomSfx, SHROOM_CLIPS, shroomHazard2D, type HazardCtx, type Shot } from "./shroomHazards";
import { EscapeLayers, setMatrix, TILE_MARGIN, tripToWorld, worldMatrix, type Mat } from "./escapeLayers";
import { checkpointMoment, reviveText, type BandGeom } from "./shroomOneWay";
import { ShroomSlots, ShroomTeach, WARN_TEXT, deathText, eatSlot, nearBranch, shroomTiles, timersText, tripStrength } from "./shroomInventory";
import { BAND, bandForward, drawBands } from "./shroomBands";
import { addLoops, cutLoops, MAX_OVER, pathOutline, type Loop } from "./shroomOutline";
import { hearEvent } from "./escapeSound";
import { IceTeach, levelLines, wrapLog } from "./iceTeach";
import { BankLip } from "./iceBankLip";

/** Race teams (Red, Blue, Green, Gold): matches arcade-backend escape.py TEAM_NAMES. */
const TEAM_COLORS = ["#ff6b6b", "#4dabf7", "#69db7c", "#ffd43b"];
const TEAM_LABELS = ["Red team", "Blue team", "Green team", "Gold team"];

export interface Theme { deadly: string; deadly2: string; ground: string; ice: string; mirror: string; fast: string; black: string; bg: string; enemy: Record<string, string> }
export const THEMES: Record<string, Theme> = {
  ice: { bg: "#0b1220", deadly: "#e9f1f7", deadly2: "#d4e2ec", ground: "#7c8a99", ice: "#9fd3f2", mirror: "#b9a3e8", fast: "#5fb3f0", black: "#1d2c38",
    enemy: { patrol: "🐺", spin: "⚪", chase: "🐻‍❄️", pack: "👺", guard: "🧌", charge: "🐎" } },
  polar: { bg: "#06121c", deadly: "#123a5a", deadly2: "#0f3150", ground: "#e8eef2", ice: "#a8e0f0", mirror: "#c1b2ee", fast: "#69c2ef", black: "#1d2c38",
    enemy: { patrol: "🐻‍❄️", spin: "⚪", chase: "🐻‍❄️" } },
  // Shroom World (the "sugar" rules): psychedelic; the void is drawn live (shroomTheme.ts), the paths hue-cycle
  sugar: { bg: "#12041f", deadly: "rgba(0,0,0,0)", deadly2: "rgba(0,0,0,0)", ground: "#3a1552", ice: "#7ef9ff", mirror: "#d0ff7a", fast: "#ffe066", black: "#3a2a44",
    enemy: { patrol: "🤡", spin: "🌀", chase: "👤" } },
};

/** The flat board's landscape buffer (step 11): the theme's '#' tiles (deadly / deadly2, as bakeTiles' checker) as a
 *  pattern aligned to the tile grid, so the buffer and the map's own border are seamless. Built once per theme. */
const banks = new Map<string, CanvasPattern | string>();
/** Your name in this snapshot (a log line about you gets your colour). */
const myName = (g: any): string | undefined => g.pl?.find((p: any) => p.id === g.me?.id)?.n;
export function bankPattern(g: CanvasRenderingContext2D, theme: Theme, T: number): CanvasPattern | string {
  const key = `${theme.deadly}|${theme.deadly2}|${T}`;
  let p = banks.get(key);
  if (p) return p;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 2 * T;
  const b = cv.getContext("2d");
  if (b) {
    for (let r = 0; r < 2; r++) for (let col = 0; col < 2; col++) { b.fillStyle = (r + col) % 2 ? theme.deadly : theme.deadly2; b.fillRect(col * T, r * T, T, T); }
  }
  p = (b && g.createPattern(cv, "repeat")) || theme.deadly2;
  banks.set(key, p);
  return p;
}

/** Fills world rect `r` (the whole view) with the bank pattern, under the frame's world matrix (one fillRect). */
export function drawBanks(g: CanvasRenderingContext2D, pattern: CanvasPattern | string, r: readonly [number, number, number, number]) {
  g.fillStyle = pattern;
  g.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
}

export default function escape(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(50); // views come 30 times a second: draw just behind the newest (owner: answer at once)
  let f: Fit | null = null;
  const fx: Fx[] = [];
  let tiles: HTMLCanvasElement | null = null;
  let tilesKey = "";
  let shrooms: ReturnType<typeof mushroomSpots> = [], shroomKey = -1;
  // Shroom World's players and monsters are Menagerie characters (owner: "all pc and npc art must be one of the models
  // from the menagerie"); loaded on first sight of the shroom rules, 2D stand-ins until then
  let cast: ModelLayer | null = null, castLoading = false, castT = 0;
  // Shroom World's ground keeps the damage (holes, stuck arrows, craters: groundMarks*.ts, at most 150, pooled)
  const shots = new Map<string, Shot>(); // hazard -> when it last fired and where its arrow hit
  const marks = new MarkPool();
  let atlas: HTMLCanvasElement | null = null, marksLevel = -1, frameNow = 0;
  // Shroom World's smooth path edge (shroomOutline.ts): the level's loops, and the part round the view as a clip for the marks
  let outline: Loop[] = [], outlineOf: unknown = null, pathArea: Path2D | null = null;
  const areaRect: [number, number, number, number] = [0, 0, 0, 0];
  const outlineFor = (map: string[], T: number) => { if (outlineOf !== map) { outlineOf = map; outline = pathOutline(map, T); pathArea = null; } return outline; };
  const aims = Array.from({ length: 8 }, () => ({ x: 0, z: 0, k: 0 })); // dragons taking aim (their throats glow)
  const aiming: typeof aims = [];
  let levelShown = -1;
  const iceTeach = new IceTeach(); // Ice: each mechanic explained once, in the log
  let lip: BankLip | null = null, lipKey: unknown = null; // Ice: the bank lip of the level shown (built once a level)
  // the WebGL canvas (ice board or the cast) and a 2D overlay are layers over c.canvas, never copied into it (step 1b):
  // one world -> screen matrix a frame (camera + trip) for all of them (escapeLayers.ts)
  const layers = new EscapeLayers(c.canvas);
  const M: Mat = [1, 0, 0, 1, 0, 0];
  const tripAt = { cx: 0, cy: 0, dx: 0, dy: 0, k: 1, rot: 0 };
  const picked = { x: 0, y: 0 }; // the cursor's world spot (tripToWorld through M, the last drawn frame's matrix)
  let patchNow = 0;
  const patchDraw = (pg: CanvasRenderingContext2D, r: [number, number, number, number]) => drawPatchwork(pg, r, patchNow);
  const NOWHERE: [number, number, number, number] = [0, 0, 0, 0];
  /** No game picture this frame (no state yet, loading): only the ground's background. */
  const bare = (g2: CanvasRenderingContext2D, w: number, h: number) => {
    g2.fillStyle = theme.bg; g2.fillRect(0, 0, w, h);
    layers.place(null, null, M); layers.patch(null, M, patchDraw); layers.tiles(null, NOWHERE, M);
  };
  let theme = THEMES.ice;
  const keys = new Set<string>();
  let mouseDown = false;
  const mouse = { x: 0, y: 0 };
  let lastK = "0,0";
  const maps = new Map<number, string[]>(); // level version -> map rows
  const bandsOf = new Map<number, BandGeom[]>(); // level version -> Shroom World's band geometry (static `bd`)
  // the camera (owner: big maps scroll; "if the game world is larger than 1 screen, then I should be able to choose my
  // camera mode (follow or manual)"): the shared HUD's toggle or C; Manual pans with the arrow keys. S = stop.
  // (the camera toggle shows its own mode: no toast on a switch, owner 2026-12-13)
  const hud = new Hud(c, { game: "escape", log: true, camera: "follow", onStop: () => c.send({ stop: 1 }) });
  // every log line (level name + hint, teach, deaths, revives, pickups) in every escape game goes through here:
  // word-wrapped to rows of <= 46 characters, so the bottom log never cuts a line (art-director step 8 fix round 2)
  const logRows = (text: string, kind?: string) => { for (const r of wrapLog(text)) hud.log(r, kind); };
  let boostTile: boolean | null = null; // the Boost tile is on the bar for boost levels (set once per change of rule)
  // Shroom World: the 6 inventory tiles (keys 1-6), their looks, and the first level's one-at-a-time tips (step 5)
  let shroomBar: boolean | null = null;
  const slots = new ShroomSlots(hud.bar);
  const teach = new ShroomTeach();
  let eaten = false; // you have eaten a shroom this game (the "press 1 to eat" tip has done its job)
  let teaching = false; // a teaching tip is up in the hint row
  const eat = (slot: number) => c.send({ eat: slot });
  let boardOf: unknown = null, boardList: ScoreRow[] = [];
  let cam: [number, number] | null = null;
  let camLevel = -1;
  let seen: [number, number, number, number] | null = null; // the world rect on screen in the last frame (what is heard)
  let panSpeed: number = PAN_SPEEDS.ice; // this game's manual camera speed (set with the theme, not per frame)
  const recentre = new RespawnRecentre(); // Manual: back onto me once when I respawn (feedback 724f8c29)
  let lastFrame = performance.now();
  // Ice and Polar levels: the real ice landscape in 3D under the game layer (loaded on demand; until it's ready, and
  // for the Sugar Rush candy theme, the flat tiles are drawn)
  let board: IceBoard | null = null;
  let boardLoading = false;
  let failed = false; // the 3D board couldn't load (no WebGL): the flat tiles, no loading screen
  let destroyed = false;
  const wantBoard = () => {
    if (board || boardLoading) return;
    boardLoading = true;
    icePreload.start().module!.then(({ IceBoard }) => { if (!destroyed) board = new IceBoard(); }).catch(() => { failed = true; /* flat tiles */ });
  };

  let lastT = "", lastTAt = 0;
  const sendTarget = () => { // checked every frame while the mouse is held: changes (<= 25/s), plus a resend 20 times a second
    if (!f) return;
    const p = tripToWorld(M, mouse.x, mouse.y, picked);
    const k = `${Math.round(p.x)},${Math.round(p.y)}`, now = performance.now();
    if (!targetDue(k !== lastT, now - lastTAt)) return; // under the server's input cap (sendRate.ts)
    lastT = k; lastTAt = now;
    c.send({ tx: Math.round(p.x), ty: Math.round(p.y) });
  };
  const sendKeys = (force = false) => {
    const [x, y] = moveVector(steerKeys(keys));
    const k = `${x},${y}`;
    if (k !== lastK || force) { c.send({ kx: x, ky: y }); lastK = k; }
  };
  const kd = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k === " ") { e.preventDefault(); if (!e.repeat) c.send({ boost: 1 }); return; } // speed boost (ice only)
    const slot = shroomBar ? eatSlot(k) : null;
    if (slot !== null) { if (!e.repeat) eat(slot); return; } // Shroom World: 1-6 eat from the inventory
    if (k.startsWith("arrow")) e.preventDefault();
    keys.add(k); sendKeys();
  };
  // watchers move the camera too
  const ckd = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); if (k.startsWith("arrow")) { e.preventDefault(); keys.add(k); } };
  const cku = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  const ku = (e: KeyboardEvent) => { keys.delete(e.key.toLowerCase()); sendKeys(); };
  const pos = (e: PointerEvent) => { const r = c.canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; };
  const md = (e: PointerEvent) => {
    pos(e);
    if (e.shiftKey && f) { // shift+click: one more waypoint after the ones already ordered (no follow-the-mouse)
      const p = tripToWorld(M, mouse.x, mouse.y, { x: 0, y: 0 });
      c.send({ tx: Math.round(p.x), ty: Math.round(p.y), queue: 1 });
      fx.push({ kind: "ring", ...p, r: 10, t0: performance.now(), life: 300, color: "#9be15d" });
      return;
    }
    mouseDown = true; lastT = ""; sendTarget(); fx.push({ kind: "ring", ...tripToWorld(M, mouse.x, mouse.y, { x: 0, y: 0 }), r: 14, t0: performance.now(), life: 300, color: "#fff" });
  };
  const mm = (e: PointerEvent) => pos(e);
  const mu = () => { mouseDown = false; };
  const cm = (e: Event) => e.preventDefault();
  const blur = () => { keys.clear(); sendKeys(); mouseDown = false; };
  let timer = 0;
  if (c.role === "player") {
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    c.canvas.addEventListener("pointerdown", md);
    window.addEventListener("pointerup", mu);
    // owner: input checked every frame (at least 20 times a second): key changes go at once (kd/ku), a held mouse
    // follows the pointer every frame, and held input is re-sent 20 times a second
    // (not while the mouse is held: its target already streams, and both together would pass the 30 msg/s cap)
    timer = window.setInterval(() => { if (keys.size && !mouseDown) sendKeys(true); }, RESEND_GAP_MS);
    const everyFrame = () => { if (destroyed) return; if (mouseDown) sendTarget(); requestAnimationFrame(everyFrame); };
    requestAnimationFrame(everyFrame);
  }
  if (c.role !== "player") { window.addEventListener("keydown", ckd); window.addEventListener("keyup", cku); }
  c.canvas.addEventListener("pointermove", mm);
  c.canvas.addEventListener("contextmenu", cm);

  /** The level's tiles as a picture; `markersOnly` keeps just the start, checkpoints and exit (over the 3D board). */
  function bakeTiles(lvl: any, markersOnly = false) {
    const T = lvl.t;
    const rows: string[] = lvl.map;
    const cv = document.createElement("canvas");
    cv.width = rows[0].length * T; cv.height = rows.length * T;
    const g = cv.getContext("2d")!, sugar = theme === THEMES.sugar;
    rows.forEach((row, r) => [...row].forEach((ch, col) => {
      const x = col * T, y = r * T;
      let fill = theme.ground;
      if (ch === "#") fill = (r + col) % 2 ? theme.deadly : theme.deadly2;
      else if (ch === ".") fill = theme.ice;
      else if (ch === "m") fill = theme.mirror;
      else if (ch === "f") fill = theme.fast;
      else if (ch === "u") fill = theme.black;
      else if (ch === "b") fill = "#8c4a3a";
      else if (ch === "g") fill = "#6f8f4e";
      else if (ch === "j") fill = "#f1f3f5";
      else if (ch === "r") fill = "#6b7178"; // Polar's rocks (the 3D board draws snow-capped boulders)
      if (!markersOnly && !(sugar && ch === "#")) { // Shroom World: a little past the square, trimmed to the smooth edge below
        const o = sugar ? MAX_OVER + 1 : 0;
        g.fillStyle = fill; g.fillRect(x - o, y - o, T + 2 * o, T + 2 * o);
      }
      if (!markersOnly && theme === THEMES.sugar && ch !== "#" && ch !== "C") { // dark purple paving that glitters (not on the calm bands)
        for (let k = 0; k < 14; k++) {
          const hh = ((col * 928371 + r * 123457 + k * 7919) >>> 0) % 1000;
          g.fillStyle = hh % 3 ? "rgba(170,80,230,.55)" : "rgba(255,140,255,.6)";
          g.fillRect(x + (hh % 31), y + ((hh * 7) % 31), 1.6, 1.6);
        }
      }
      if (ch === "j") { // festive path: a string of coloured lights along each edge that meets the snow bank
        const bulbs = ["#ff6b6b", "#ffd43b", "#69db7c", "#74c0fc"];
        const edges: [number, number, number, number][] = [];
        if (rows[r - 1]?.[col] === "#") edges.push([x, y + 3, 1, 0]);
        if (rows[r + 1]?.[col] === "#") edges.push([x, y + T - 3, 1, 0]);
        if (row[col - 1] === "#") edges.push([x + 3, y, 0, 1]);
        if (row[col + 1] === "#") edges.push([x + T - 3, y, 0, 1]);
        for (const [ex, ey, dx, dy] of edges) {
          g.strokeStyle = "rgba(40,40,40,.6)"; g.lineWidth = 1;
          g.beginPath(); g.moveTo(ex, ey); g.quadraticCurveTo(ex + dx * T / 2 + dy * 3, ey + dy * T / 2 + dx * 3, ex + dx * T, ey + dy * T); g.stroke();
          for (let k = 0; k < 4; k++) {
            const f = (k + 0.5) / 4, sag = Math.sin(f * Math.PI) * 2.5;
            g.fillStyle = bulbs[(col + r + k) % 4];
            g.shadowColor = g.fillStyle; g.shadowBlur = 6;
            g.beginPath(); g.arc(ex + dx * T * f + dy * sag, ey + dy * T * f + dx * sag, 2.2, 0, Math.PI * 2); g.fill();
            g.shadowBlur = 0;
          }
        }
      }
      if (!markersOnly && (ch === "." || ch === "m" || ch === "f")) {
        g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x + 6, y + T - 8); g.lineTo(x + T - 10, y + 6); g.stroke();
        if (ch === "f") { g.strokeStyle = "rgba(255,255,255,.6)"; g.beginPath(); g.moveTo(x + 4, y + T / 2); g.lineTo(x + T - 4, y + T / 2); g.stroke(); }
      }
      if (ch === "M") { // a milestone: a carved stone post on the brick paving
        if (!markersOnly) { g.fillStyle = "#8c4a3a"; g.fillRect(x + 1, y + 1, T - 2, T - 2); }
        g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(x + T / 2 + 2, y + T - 7, 8, 3, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#b8b2a6"; g.beginPath(); g.moveTo(x + 9, y + T - 7); g.lineTo(x + 9, y + 10); g.arc(x + T / 2, y + 10, 7, Math.PI, 0); g.lineTo(x + T - 9, y + T - 7); g.closePath(); g.fill();
        g.strokeStyle = "#6f6a60"; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = "#5c574e"; g.font = "bold 9px system-ui"; g.textAlign = "center"; g.fillText("M", x + T / 2, y + 17);
      }
      if (ch === "C" && theme !== THEMES.sugar) { // a checkpoint (Shroom World: mycelium bands, drawBands below): brick paving, safe from every monster (owner); one flag in the middle of the pad
        if (!markersOnly) {
          g.fillStyle = "#3a2018"; g.fillRect(x, y, T, T); // mortar
          for (let k = 0; k < 4; k++) for (let j = -1; j < 2; j++) {
            const bx = x + j * 16 + (k % 2) * 8 + 1, by = y + k * 8 + 1;
            const v = ((col * 31 + r * 17 + k * 7 + j * 3) % 5) * 6;
            g.fillStyle = `rgb(${150 + v},${74 + v / 2},${54 + v / 3})`; g.fillRect(Math.max(x, bx), by, Math.min(bx + 14, x + T) - Math.max(x, bx), 6);
            g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(Math.max(x, bx), by, Math.min(bx + 14, x + T) - Math.max(x, bx), 1); // lit top edge
          }
          const edge = (dc: number, dr: number) => rows[r + dr]?.[col + dc] !== "C";
          g.strokeStyle = "rgba(255,210,120,.55)"; g.lineWidth = 2; g.beginPath();
          if (edge(0, -1)) { g.moveTo(x, y + 1); g.lineTo(x + T, y + 1); }
          if (edge(0, 1)) { g.moveTo(x, y + T - 1); g.lineTo(x + T, y + T - 1); }
          if (edge(-1, 0)) { g.moveTo(x + 1, y); g.lineTo(x + 1, y + T); }
          if (edge(1, 0)) { g.moveTo(x + T - 1, y); g.lineTo(x + T - 1, y + T); }
          g.stroke();
        }
        const centre = [[-1, 0], [1, 0], [0, -1], [0, 1]].every(([dc, dr]) => rows[r + dr]?.[col + dc] === "C") || rows[r]?.[col - 1] !== "C" && rows[r]?.[col + 1] !== "C" && rows[r - 1]?.[col] !== "C";
        if (centre) { g.fillStyle = "#555"; g.fillRect(x + 14, y + 4, 3, 24); g.fillStyle = "#40c057"; g.fillRect(x + 17, y + 4, 12, 9); }
      }
      const box = (o: number) => { g.beginPath(); g.roundRect(x + o, y + o, T - 2 * o, T - 2 * o, sugar ? 10 : 0); g.fill(); }; // (no hard corners in Shroom World)
      if (ch === "S") { g.fillStyle = "rgba(255,255,255,.35)"; box(4); }
      if (ch === "E") { g.fillStyle = "#ffd43b"; box(sugar ? 4 : 2); g.fillStyle = "#e67700"; g.font = "bold 18px system-ui"; g.textAlign = "center"; g.fillText("⇲", x + T / 2, y + T / 2 + 6); }
    }));
    // Shroom World's checkpoints: mycelium bands with forward chevrons and a one-way lip (shroomBands.ts, step 7),
    // under the raised glowing edges so they tuck under the wall's edge
    if (sugar) {
      if (!markersOnly) { // the band's own paving, too, out to the smooth edge on its wall sides
        g.fillStyle = BAND.base;
        rows.forEach((row, r) => [...row].forEach((ch, col) => {
          if (ch !== "C") return;
          const wall = (dc: number, dr: number) => ((rows[r + dr]?.[col + dc] ?? "#") === "#" ? MAX_OVER + 1 : 0);
          const l = wall(-1, 0), u = wall(0, -1);
          g.fillRect(col * T - l, r * T - u, T + l + wall(1, 0), T + u + wall(0, 1));
        }));
      }
      drawBands(g, rows, T, bandForward(lvl), markersOnly);
    }
    if (markersOnly) return cv;
    if (sugar) { // the paving is trimmed to the smooth outline (shroomOutline.ts), and the raised glowing edge follows it
      const loops = outlineFor(rows, T);
      g.save();
      g.globalCompositeOperation = "destination-in"; g.fillStyle = "#000";
      g.beginPath(); addLoops(g, loops); g.fill();
      g.globalCompositeOperation = "source-over";
      g.shadowColor = "#d77dff"; g.shadowBlur = 8; g.strokeStyle = "#b04dff"; g.lineWidth = 3; g.lineJoin = "round";
      for (const l of loops) { g.beginPath(); addLoops(g, [l]); g.stroke(); }
      g.restore();
      return cv; // (the giant mushrooms are drawn live: they grow out past the map's edge too)
    }
    // edges between safe and deadly
    g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 2;
    rows.forEach((row, r) => [...row].forEach((ch, col) => {
      if (ch !== "#") return;
      const n = (cc: number, rr: number) => rows[rr]?.[cc] !== undefined && rows[rr][cc] !== "#";
      const x = col * T, y = r * T;
      if (n(col, r - 1)) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + T, y); g.stroke(); }
      if (n(col, r + 1)) { g.beginPath(); g.moveTo(x, y + T); g.lineTo(x + T, y + T); g.stroke(); }
      if (n(col - 1, r)) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + T); g.stroke(); }
      if (n(col + 1, r)) { g.beginPath(); g.moveTo(x + T, y); g.lineTo(x + T, y + T); g.stroke(); }
    }));
    return cv;
  }

  let loading = false; // the loading screen is up (the HUD message line holds still)
  return {
    busy: () => loading,
    notice: hud.notice, // every toast and arcade notice goes to the HUD message line, never over the board
    state(g, events, stat, now) {
      // the map comes once per level (static); every state carries the level's version
      if (stat?.map) { maps.set(stat.v, stat.map); if (stat.bd) bandsOf.set(stat.v, stat.bd); }
      g.lvl.map = maps.get(g.lvl.v);
      g.lvl.bd = bandsOf.get(g.lvl.v);
      if (!g.lvl.map) return; // not here yet
      const tk = g.rules.sugar ? "sugar" : g.rules.boots ? "polar" : "ice";
      theme = THEMES[tk]; panSpeed = PAN_SPEEDS[tk];
      snaps.push(g, now);
      if (g.lvl.i !== levelShown) {
        levelShown = g.lvl.i;
        for (const l of levelLines(g.lvl)) logRows(l, "teach"); // the bottom panel's log, never over the play view (AD9)
      }
      if (tk === "ice") { // first touch of each new thing: one teach line in the log (D10)
        const T = g.lvl.t, map: string[] = g.lvl.map;
        for (const l of iceTeach.next(g.pl.find((p: any) => p.id === g.me?.id), (x, y) => map[Math.floor(y / T)]?.[Math.floor(x / T)], g.rules)) logRows(l, "teach");
      }
      const mine = myName(g);
      if (g.rules.sugar) void loadClips(SHROOM_CLIPS); // Shroom World, once the sound is unlocked (loaded clips are skipped)
      // only what is near and on screen is heard (escapeSound.ts): from my character, or the view's middle when I'm
      // down or watching; nothing of a level that isn't drawn yet, except my own events
      const self = g.pl.find((p: any) => p.id === g.me?.id), T = g.lvl.t, view = camLevel === g.lvl.i ? seen : null;
      const ear: [number, number] = self?.al || !view ? [self?.x ?? 0, self?.y ?? 0] : [(view[0] + view[2]) / 2, (view[1] + view[3]) / 2];
      const heard: { name: string; opts: { vol: number; pan: number; gap?: number }; gain: number }[] = [];
      for (const e of events) {
        const at = hearEvent(e, mine, ear, view, T);
        const sound = (name: string, opts: { vol?: number; gap?: number } = {}) => {
          if (at) heard.push({ name, opts: { ...opts, vol: (opts.vol ?? 0.7) * at.gain, pan: at.pan }, gain: at.gain });
        };
        // Ice: its own soft clips for every event in the brief (step 18); the other escape games keep theirs below
        const ice = tk === "ice" ? iceSound(e.k, e.who === mine || e.by === mine) : null;
        if (ice) sound(ice.name, ice.opts);
        const play = ice ? noSfx : sound; // Ice no longer plays the shared e_*/turn/zap/whoosh/wrench/thud clips
        if (e.k === "die") {
          { const ds = deathSound(!!g.rules.sugar); play(ds.name, { vol: ds.vol }); }
          fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 600, color: color(e.c) });
          logRows(deathText(e.who, e.why), e.who === myName(g) ? "warn" : "normal"); // the bottom panel's log, never over the play view
        } else if (e.k === "revive") { play("e_boing", { vol: 0.5 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 40, t0: now, life: 500, color: "#69db7c" }); if (e.by) logRows(reviveText(e), "good"); } // the bottom panel's log
        else if (e.k === "milestone") {
          play("turn", { vol: 0.6 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 60, t0: now, life: 700, color: "#ffd8a8" });
          c.toast(e.brought?.length ? `Milestone! ${e.who} brought ${e.brought.join(", ")} along` : `Milestone! (${e.who})`, "#ffd8a8");
        }
        else if (e.k === "teleport") {
          play("teleport", { vol: 0.45 });
          fx.push({ kind: "ring", x: e.fx, y: e.fy, r: 26, t0: now, life: 400, color: "#b197fc" });
          fx.push({ kind: "ring", x: e.x, y: e.y, r: 26, t0: now, life: 500, color: "#b197fc" });
        }
        else if (e.k === "team_out") { c.toast(`${e.name} is out of this level!`, TEAM_COLORS[e.team % 4]); }
        else if (e.k === "finish") { play("e_cheer", { vol: 0.5 }); c.toast(`${e.name} finished ${["1st", "2nd", "3rd", "4th"][e.place - 1] ?? e.place + "th"}!${e.place === 1 ? ` The rest have ${e.close}s` : ""}`, TEAM_COLORS[e.team % 4]); }
        else if (e.k === "eliminated") { c.toast(`${e.name} is out of the race${e.why === "too_slow" ? " (too slow)" : ""}!`, "#ff8787"); }
        else if (e.k === "too_slow") c.toast(`${e.name} ran out of time on this level`, "#ff8787");
        else if (e.k === "all_out") c.toast("Every team is down: on to the next level", "#ff8787");
        else if (e.k === "practice") c.toast("No rival yet: back to the start", "#9aa0b8");
        else if (e.k === "restart") fx.push({ kind: "ring", x: e.x, y: e.y, r: 30, t0: now, life: 500, color: "#fff" });
        else if (e.k === "checkpoint") { play("turn", { vol: 0.5 }); c.toast(checkpointText(e), "#69db7c"); }
        else if (e.k === "level") { play("e_cheer", { vol: 0.6 }); c.toast(levelClearText(e), "#ffd43b"); }
        else if (e.k === "continue") { c.toast(`Everyone's down! ${e.left} continues left`, "#ff8787"); }
        else if (e.k === "gameover") play("e_trombone", { vol: 0.7 });
        else if (e.k === "boom") { // Shroom World: no ring, the ground shows the hit (groundMarks*.ts)
          const [clip, vol] = boomSfx(e.by);
          play(clip, { vol, gap: 0.08 });
          if (!g.rules.sugar) fx.push({ kind: "ring", x: e.x, y: e.y, r: e.r, t0: now, life: 400, color: "#ffa94d" });
        }
        else if (e.k === "candy") play("chips1", { vol: 0.3, gap: 0.05 }); // into the inventory (the tiles show it)
        else if (e.k === "eat") { play("e_boing", { vol: 0.35 }); if (e.who === g.pl.find((p: any) => p.id === g.me?.id)?.n) eaten = true; hud.pulse("score"); }
        else if (e.k === "golden") { c.toast(`🌟 ${e.who} found the golden shroom: +1 continue!`, "#ffd43b"); }
        else if (e.k === "skates" || e.k === "boots") { // the HUD message line, never floating text over the play view
          logRows(pickupText(e.k, e.who, e.who === myName(g)), "good");
        }
        else if (e.k === "boost") { play("whoosh1|whoosh2|whoosh3", { vol: 0.5 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 22, t0: now, life: 350, color: "#ffd43b" }); }
      }
      heard.sort((p, q) => q.gain - p.gain); // the nearest first: a clip plays once per moment (audio.ts MIN_GAP), so that one wins
      for (const s of heard) playSfx(s.name, s.opts);
    },
    frame(now) {
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      let g2 = c.g2; // the ground; everything after the WebGL layer goes on the overlay (layers.overlay)
      layers.begin(w, h, dpr);
      const pair = snaps.pair(now);
      if (!pair) { bare(g2, w, h); return; }
      // Shroom World: the patchwork layer under c.canvas shows through (clearing is cheap; a full fill is not, on a CPU canvas)
      if (pair[1].rules.sugar) g2.clearRect(0, 0, w, h);
      else { g2.fillStyle = theme.bg; g2.fillRect(0, 0, w, h); }
      const [a, b, t] = pair;
      const g = b;
      const T = g.lvl.t;
      const W = g.lvl.map[0].length * T, H = g.lvl.map.length * T;
      // camera: whole map when it fits, else scroll (follow me / my team, or free with the arrows)
      const dt = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      const vh = h, top = 0; // no strips: standings, players and tips are in the HUD (owner 2026-12-13)
      const s = cameraScale(w, vh, W, H, T);
      const mine = g.pl.find((p: any) => p.id === g.me?.id);
      const lead = (mine?.al ? mine : null) ?? g.pl.find((p: any) => p.al && (!g.me || p.tm === g.me.tm)) ?? g.pl.find((p: any) => p.al) ?? mine ?? g.pl[0];
      // the camera aims at the hero itself and never stops at the map's edge (step 11: a landscape buffer fills the view)
      // (always, even on a map that fits the screen whole: owner, the follow camera keeps the character centred)
      const target: [number, number] = lead ? [lead.x, lead.y] : [W / 2, H / 2];
      if (!cam || camLevel !== g.lvl.i) { cam = target; camLevel = g.lvl.i; }
      hud.hold(loading);
      hud.fit();
      hud.cameraAvailable(worldBiggerThanScreen(W, H, s, w, vh));
      recentre.watch(mine ? !!mine.al : undefined, hud.cameraMode !== "follow");
      if (hud.cameraMode === "follow") cam = [follow(cam[0], target[0], dt), follow(cam[1], target[1], dt)];
      else cam = panBound(...recentre.step(cam, target, keys, dt, panSpeed, s), W, H); // pans until the map would leave the screen
      f = cameraFit(cam[0], cam[1], w, vh, top, s);
      const view = visibleRect(f, w, vh, top, W, H); // the map in view (tile window, culling)
      const scr = screenRect(f, w, vh, top); // the whole view, the landscape buffer round the map included
      seen = scr;
      if (!g.rules.sugar) wantBoard();
      const three = !g.rules.sugar && board ? board : null;
      if (three) three.setLevel(g.lvl.i, g.lvl.map, g.lvl.rp);
      // riders over the frozen ripples (owner: players and monsters ride on top of the bumps, only on the ice)
      const rp = g.lvl.rp ?? [];
      const waveAt = (x: number, y: number) => {
        if (!rp.length || !".mfu".includes(g.lvl.map[Math.floor(y / T)]?.[Math.floor(x / T)] ?? "#")) return 0;
        return rippleHeight(rp, x / T * 2, y / T * 2);
      };
      const key = `${g.lvl.i}:${g.rules.sugar}:${g.rules.boots}:${three ? 3 : 2}`;
      if (key !== tilesKey) { tiles = bakeTiles(g.lvl, !!three); tilesKey = key; }
      // monsters are real beasts on the 3D board (emoji only until it loads, and for the sugar theme)
      if (three) three.setMonsters([...placeMonsters(g.en, !!g.rules.boots), ...placeHeroes(blendById(a.pl, b.pl, t, (e: any) => e.id, (e: any) => e.a, (e: any, v) => (e.a = v)) as any[])]
        .map((m) => ({ ...m, lift: waveAt(m.x * T / 2, m.z * T / 2) })));
      const land = three ? three.render(w, vh, now, scr) : null; // the whole view: the snow drifts past the map's edge too
      if (!g.rules.sugar && !failed && !(icePreload.ready && three?.ready)) {
        // owner: just "Loading" with a bar until everything is ready; never a partly loaded game
        bare(g2, w, h);
        drawLoading(g2, w, h, progress(icePreload.files, three ? three.loadSteps() : { done: 0, total: 4 }));
        loading = true;
        return;
      }
      loading = false;
      const trippy = !!g.rules.sugar;
      if (trippy) { // Shroom World: the world breathes, the void swirls, the paths cycle through the colours
        // the trip: the more shrooms active, the more the world sways (only the picture drifts: clicks map
        // back through this frame's matrix, so they land on the spot under the cursor, feedback 4ed033c6)
        tripFrame(tripAt, view, now, tripStrength(mine?.su ?? 0));
      }
      worldMatrix(M, f, trippy ? tripAt : null); // the one matrix of this frame: ground, WebGL layer and overlay
      g2.save();
      setMatrix(g2, M, dpr);
      // the flat tiles (no WebGL): the landscape buffer round the map is the theme's own bank tiles (step 11)
      if (!trippy && !land) drawBanks(g2, bankPattern(g2, theme, T), scr);
      let glImg: HTMLCanvasElement | null = null, glRect: [number, number, number, number] | null = null, glW = 0, glH = 0;
      if (trippy) {
        // the rainbow fills the whole screen, not just the map; giant mushrooms grow out of it, past the map's edge too
        const pad = 4 * T;
        const pr: [number, number, number, number] = [scr[0] - pad, scr[1] - pad, scr[2] + pad, scr[3] + pad];
        patchNow = now;
        layers.patch(pr, M, patchDraw); // its own low-res layer, scaled up by the GPU (escapeLayers.ts)
        if (shroomKey !== g.lvl.i) { shrooms = mushroomSpots(g.lvl.map, 2, 23, bufferTiles(g.lvl.map[0].length, g.lvl.map.length, T)); shroomKey = g.lvl.i; } // out into the buffer (step 11)
        const px = f.s * Math.min(2, window.devicePixelRatio || 1); // screen pixels per world unit (sprite bake size; not the breathing)
        for (const m of shrooms) {
          const x = (m.col + 0.5) * T, y = (m.row + 0.9) * T;
          if (x < pr[0] || x > pr[2] || y < pr[1] || y > pr[3] + 2 * T) continue;
          drawGiantShroom(g2, x, y, T, m.big, m.teal, px);
        }
      } else layers.patch(null, M, patchDraw);
      if (land) { glImg = land; glRect = scr; glW = w; glH = vh; g2 = layers.overlay(M, dpr); } // the ice board is a layer; markers go over it
      if (trippy) { // the paths: a window of the baked map around the view, its own layer; the rest goes on the mid layer
        layers.tiles(tiles, view, M);
        const m2 = layers.middle(M, dpr);
        m2.font = g2.font; m2.textAlign = g2.textAlign;
        g2 = m2;
      } else layers.tiles(null, view, M);
      if (tiles && !trippy) { // only the part in view (a big map's baked tiles are thousands of pixels across)
        const [x0, y0, x1, y1] = view.map(Math.floor);
        const vw2 = Math.min(tiles.width - x0, x1 - x0 + 1), vh2 = Math.min(tiles.height - y0, y1 - y0 + 1);
        if (vw2 > 0 && vh2 > 0) g2.drawImage(tiles, x0, y0, vw2, vh2, x0, y0, vw2, vh2);
      }
      if (land && !g.rules.sugar && !g.rules.boots) { // Ice: the exact deadly edge over the board's soft snow (AD fix, step 8)
        if (lipKey !== g.lvl.v) { lip = new BankLip(g.lvl.map, T); lipKey = g.lvl.v; }
        lip!.draw(g2, view, f.s);
      }
      frameNow = now;
      if (trippy) { // the ground keeps the damage, and shows where the next hit lands (no rings: docs/art/shroom-world.md)
        atlas ??= buildAtlas();
        if (marksLevel !== g.lvl.i) { marks.clear(); shots.clear(); marksLevel = g.lvl.i; }
        const loops = outlineFor(g.lvl.map, T), ar = areaRect;
        if (!pathArea || view[0] < ar[0] || view[1] < ar[1] || view[2] > ar[2] || view[3] > ar[3]) { // the view left the piece cut last
          ar[0] = view[0] - TILE_MARGIN; ar[1] = view[1] - TILE_MARGIN; ar[2] = view[2] + TILE_MARGIN; ar[3] = view[3] + TILE_MARGIN;
          pathArea = addLoops(new Path2D(), cutLoops(loops, ar));
        }
        marks.update(now);
        g2.save(); g2.clip(pathArea); // marks lie on the path, never on the void
        drawMarks(g2, atlas, marks, now, view, !cast?.ready);
        drawTells(g2, atlas, g.en, now);
        g2.restore();
        drawFires(g2, atlas, marks, g.en, now);
        aiming.length = 0;
        for (const e of g.en) if (e.k === "boom" && e.by === "fire-dragon" && e.s && aiming.length < aims.length) {
          const a = aims[aiming.length]; a.x = e.s[0]; a.z = e.s[1]; a.k = e.bl ? 1 : Math.max(0, ((e.fz ?? 0) - 0.1) / 0.9);
          aiming.push(a);
        }
      }
      g2.font = "20px system-ui"; g2.textAlign = "center";
      // teleporters: a swirling violet portal on each T, a faint ring where it sends you
      for (const [[tc, tr], [dc, dr]] of g.lvl.tp ?? []) {
        const x = (tc + 0.5) * T, y = (tr + 0.5) * T;
        for (let k = 0; k < 3; k++) {
          g2.strokeStyle = `rgba(177,151,252,${0.9 - k * 0.25})`; g2.lineWidth = 3 - k * 0.6;
          g2.beginPath(); g2.arc(x, y, 6 + k * 4, now / (260 - k * 40) + k * 2, now / (260 - k * 40) + k * 2 + Math.PI * 1.3); g2.stroke();
        }
        g2.strokeStyle = "rgba(177,151,252,.45)"; g2.lineWidth = 1.5; g2.setLineDash([4, 4]);
        g2.beginPath(); g2.arc((dc + 0.5) * T, (dr + 0.5) * T, 12, 0, Math.PI * 2); g2.stroke(); g2.setLineDash([]);
      }
      for (const [col, row, ch] of g.items) {
        const x = (col + 0.5) * T, y = (row + 0.5) * T + 7;
        if (ch === "B") g2.fillText("👢", x, y);
        else if (ch === "K") g2.fillText("⛸️", x, y + Math.sin(now / 300) * 1.5);
        else if (ch === "o") drawShroom(g2, x, y - 7, now, col * 31 + row);
        else if (ch === "*") { if (g.rules.sugar) drawShroom(g2, x, y - 7, now, 0, true); else g2.fillText("🌟", x, y + Math.sin(now / 200) * 2); }
      }
      const hz: HazardCtx | null = trippy ? { now, T, key: "", marks, rng: Math.random, atlas: atlas!, shots, emoji: theme.enemy,
        has: (k) => !!cast?.has(k), ok: (x, y) => { const ch = g.lvl.map[Math.floor(y / T)]?.[Math.floor(x / T)]; return ch !== undefined && ch !== "#" && ch !== "C"; } } : null;
      for (let ei = 0; ei < g.en.length; ei++) {
        const e = g.en[ei];
        if (hz) { hz.key = `${g.lvl.i}:${ei}`; shroomHazard2D(g2, e, hz); continue; } // Shroom World: shroomHazards.ts
        // owner: "nothing invisible should kill a person": every enemy gets a red danger ring on the 2D layer, whatever
        // the 3D board shows; a troll also shows how far it lunges
        for (const [x, y] of e.p) {
          g2.strokeStyle = "rgba(255,70,70,.75)"; g2.lineWidth = 2;
          g2.beginPath(); g2.ellipse(x, y + 4, 16, 10, 0, 0, Math.PI * 2); g2.stroke();
        }
        if (e.wu) { // a troll rearing up to lunge (the tell): its reach flashes red, get out of it
          g2.fillStyle = `rgba(255,60,60,${0.18 + 0.12 * Math.sin(now / 60)})`;
          g2.beginPath(); g2.arc(e.h?.[0] ?? e.c[0], e.h?.[1] ?? e.c[1], e.r, 0, Math.PI * 2); g2.fill();
        }
        if (e.r) {
          g2.strokeStyle = "rgba(255,70,70,.35)"; g2.setLineDash([6, 6]); g2.lineWidth = 1.5;
          g2.beginPath(); g2.arc(e.h?.[0] ?? e.c[0], e.h?.[1] ?? e.c[1], e.r, 0, Math.PI * 2); g2.stroke(); g2.setLineDash([]);
        }
        if (land && beastFor(e.k)) {
          if (e.k === "spin") { // the chain the snowballs swing on
            g2.strokeStyle = "rgba(40,50,60,.45)"; g2.lineWidth = 2;
            for (const [x, y] of e.p) { g2.beginPath(); g2.moveTo(e.c[0], e.c[1]); g2.lineTo(x, y); g2.stroke(); }
          }
          continue;
        }
        if (e.k === "spin") {
          g2.strokeStyle = "rgba(0,0,0,.25)"; g2.lineWidth = 2;
          for (const [x, y] of e.p) { g2.beginPath(); g2.moveTo(e.c[0], e.c[1]); g2.lineTo(x, y); g2.stroke(); }
          g2.fillStyle = g.rules.boots ? "#1c7ed6" : "#f8f9fa";
          for (const [x, y] of e.p) { g2.beginPath(); g2.arc(x, y, 11, 0, Math.PI * 2); g2.fill(); g2.strokeStyle = "#333"; g2.stroke(); }
        } else {
          for (const [x, y] of e.p) {
            g2.fillStyle = "rgba(0,0,0,.25)"; g2.beginPath(); g2.ellipse(x, y + 10, 11, 4, 0, 0, Math.PI * 2); g2.fill();
            g2.font = "22px system-ui"; g2.fillText(theme.enemy[e.k] || "👾", x, y + 8);
          }
        }
      }
      const pl = blendById(a.pl, b.pl, t, (e: any) => e.id, (e: any) => e.a, (e: any, v) => (e.a = v));
      if (trippy) { // the Menagerie cast: heroes and monsters, over the paths and under the labels
        if (!cast && !castLoading) {
          castLoading = true;
          Promise.all([import("./modelLayer"), import("./groundMarks3d")]).then(([{ ModelLayer }, { StuckArrows, ThroatGlows }]) => {
            const layer = new ModelLayer(SHROOM_ROSTER, 3000, 1.8, SHROOM_IDLE);
            const arrows = new StuckArrows(), glows = new ThroatGlows(); // stuck arrows, dragons' glowing throats
            layer.add(arrows.group, () => arrows.update(marks, frameNow));
            layer.add(glows.group, () => glows.update(layer.roots("fire-dragon"), aiming, frameNow));
            cast = layer;
          }).catch(() => { /* 2D stays */ });
        }
        const dtc = castT ? Math.min(0.1, (now - castT) / 1000) : 0;
        castT = now;
        if (cast?.ready) {
          const PADW = 3 * T, rect: [number, number, number, number] = [view[0] - PADW, view[1] - PADW, view[2] + PADW, view[3] + PADW];
          cast.breaths = shroomBreaths(g.en);
          const img = cast.render(shroomCast({ lvl: g.lvl, pl, en: g.en, from: a.pl, to: b.pl }), rect, (rect[2] - rect[0]) * f.s, (rect[3] - rect[1]) * f.s, dtc);
          if (img) { // the models are a layer; rings and labels go over them
            glImg = img; glRect = rect; glW = (rect[2] - rect[0]) * f.s; glH = (rect[3] - rect[1]) * f.s;
            const o2 = layers.overlay(M, dpr);
            o2.font = g2.font; o2.textAlign = g2.textAlign;
            g2 = o2;
          }
        }
      }
      for (const p of pl as any[]) {
        if (!p.al) {
          if (p.b) {
            const pulse = 1 + Math.sin(now / 160) * 0.2;
            g2.strokeStyle = color(p.c); g2.lineWidth = 3;
            g2.beginPath(); g2.arc(p.b[0], p.b[1], 12 * pulse, 0, Math.PI * 2); g2.stroke();
            label(g2, "✖", p.b[0], p.b[1] + 5, 14, color(p.c));
            label(g2, p.n, p.b[0], p.b[1] - 18, 10, "#fff"); // the name only: how to revive is in the hint row (reviveTip)
          }
          continue;
        }
        const mine = p.id === g.me?.id;
        if (mine && p.q?.length) drawQueue(g2, p.x, p.y, p.q, now);
        g2.save();
        g2.translate(p.x, p.y);
        const lift = waveAt(p.x, p.y);
        g2.fillStyle = "rgba(0,0,0,.25)"; g2.beginPath(); g2.ellipse(2 + lift * 6, 7 + lift * 6, 10, 4, 0, 0, Math.PI * 2); g2.fill();
        g2.scale(rideScale(lift), rideScale(lift));
        g2.rotate(p.a);
        if (g.mode && g.mode !== "co-op" && g.mode !== "free for all") { // team races: a ring in the team colour
          g2.strokeStyle = TEAM_COLORS[p.tm % 4]; g2.lineWidth = 3; g2.beginPath(); g2.arc(0, 0, 13, 0, Math.PI * 2); g2.stroke();
        }
        if ((trippy && cast?.has(HEROES[p.c % HEROES.length])) || (!trippy && land && three?.has(heroKind(p.c)))) { // the hero is the model: a ring in their colour at their feet
          g2.strokeStyle = mine ? "#fff" : color(p.c); g2.lineWidth = mine ? 2.5 : 2;
          g2.beginPath(); g2.ellipse(0, 4, 12, 8, -p.a, 0, Math.PI * 2); g2.stroke();
        } else {
          g2.fillStyle = color(p.c);
          g2.beginPath(); g2.arc(0, 0, 9, 0, Math.PI * 2); g2.fill();
          g2.strokeStyle = mine ? "#fff" : "#222"; g2.lineWidth = mine ? 2.5 : 1.5; g2.stroke();
          g2.fillStyle = "#fff"; g2.beginPath(); g2.moveTo(13, 0); g2.lineTo(6, -5); g2.lineTo(6, 5); g2.closePath(); g2.fill();
        }
        g2.restore();
        if (p.bo > 0) { // boosted: golden speed lines streaming behind
          g2.strokeStyle = "rgba(255,212,59,.85)"; g2.lineWidth = 2;
          for (const side of [-6, 0, 6]) {
            const ox = -Math.sin(p.a) * side, oy = Math.cos(p.a) * side;
            g2.beginPath(); g2.moveTo(p.x + ox - Math.cos(p.a) * 12, p.y + oy - Math.sin(p.a) * 12);
            g2.lineTo(p.x + ox - Math.cos(p.a) * (34 + (side === 0 ? 10 : 0)), p.y + oy - Math.sin(p.a) * (34 + (side === 0 ? 10 : 0))); g2.stroke();
          }
        }
        if (p.ice) { g2.strokeStyle = "rgba(255,255,255,.5)"; g2.lineWidth = 1.5; g2.beginPath(); g2.moveTo(p.x - Math.cos(p.a) * 12, p.y - Math.sin(p.a) * 12); g2.lineTo(p.x - Math.cos(p.a) * 24, p.y - Math.sin(p.a) * 24); g2.stroke(); }
        label(g2, p.n + (g.rules.boots ? (p.bt ? " 👢" : "") : "") + (g.rules.skates && p.sk ? " ⛸️" : ""), p.x, p.y - 15, 10, mine ? "#fff" : "#e9ecef");
      }
      drawFx(g2, fx, now, f.s);
      c.g2.restore();
      layers.place(glImg, glRect, M, glW, glH);
      // HUD
      hud.resources([{ key: "level", icon: "🗺", value: `${g.lvl.i + 1}/${g.n_levels} ${g.lvl.name}` },
        { key: "continues", icon: "❤", value: g.free ? "warm-up: wipes are free" : String(g.cont), title: "continues" },
        { key: "score", icon: "★", value: g.score }, { key: "time", icon: "⏱", value: `${g.lt.toFixed(0)}s` }]);
      const me = pl.find((p: any) => p.id === g.me?.id) as any;
      const wantShrooms = !!g.rules.sugar && c.role === "player";
      if (!!g.rules.boost !== boostTile || wantShrooms !== shroomBar) {
        boostTile = !!g.rules.boost; shroomBar = wantShrooms;
        hud.setTiles([...(boostTile ? [{ key: "boost", hot: "Space", label: "Boost", icon: "»", desc: "a burst of speed on ice",
          onClick: () => c.send({ boost: 1 }) }] : []), ...(shroomBar ? shroomTiles(eat) : [])]);
        slots.reset();
      }
      if (shroomBar) slots.update(me?.inv ?? 0, me?.act?.length ?? 0); // class swaps only on a change of count
      if (g !== boardOf) { // once a snapshot: race standings, then every player
        boardOf = g;
        boardList = [...(g.mode && g.mode !== "co-op" ? raceRows(g, TEAM_LABELS, TEAM_COLORS) : []),
          ...g.pl.slice().sort((x: any, y: any) => y.s - x.s || x.d - y.d)
            .map((p: any) => ({ name: p.n, color: color(p.c), score: `✖${p.d} · 🤝${p.sv}`, me: p.id === g.me?.id }))];
      }
      hud.board(boardList);
      if (g.mode && g.mode !== "co-op") { const [v, l] = raceGoal(g); hud.goal(v, l); }
      hud.select(me ? { title: `${me.n}${me.al ? "" : " (down)"}`, banner: g.rules.sugar ? timersText(me.act) || undefined : undefined,
        rows: [["Falls", String(me.d)], ["Saves", String(me.sv)],
        ...(g.rules.boots ? [["Boots", me.bt ? "on" : "none"] as [string, string]] : [])],
        hint: me.q?.length ? `${me.q.length} move${me.q.length > 1 ? "s" : ""} queued · S stops` : "click to walk · shift+click queues" } : { title: "Watching", watching: true });
      let tip = "";
      if (me) {
        if (g.rules.boots && !me.bt) tip = "No boots: you can't steer on ice! Grab 👢";
        else if (g.rules.skates && !me.sk && g.lvl.map.some((row: string) => row.includes("K"))) tip = "Grab the ⛸️ skates: you can't steer on mirror or fast ice without them";
        const rv = reviveTip(g, me, g.pl); // a teammate down: the hint row says how to bring them back
        if (rv) tip = rv;
        if (g.rules.sugar && me.al && (me.act?.length ?? 0) >= 2) tip = WARN_TEXT; // the tiles turn red too
        if (boostTile) hud.bar.update("boost", boostLook(me), now); // the boost meter is the tile's cooldown
        const rt = raceTip(g, me);
        if (rt) tip = rt;
        else if (!me.al && g.mode === "free for all" && g.rw === "last standing") tip = "Down: out of the race";
        else if (!me.al && g.mode === "free for all") tip = "Down! You start over at the beginning";
        else if (!me.al && g.rules.milestones) tip = (g.out ?? []).includes(me.tm) ? "Your whole team is down: out of this level" : "You're down: a teammate can touch your ✖ to bring you back at your milestone";
        else if (!me.al) tip = g.rules.touch && g.rules.cp ? "You're down: a teammate can touch your ✖, or cross the next checkpoint to bring you back"
          : g.rules.touch ? "You're down: a teammate can revive you by touching your ✖" : "You're down: a teammate reaching a checkpoint brings you back";
      }
      if (me?.al && me.rd > 0) tip = readyText(me.rd); // your respawn countdown: the hint row, not by your hero
      hud.hint(tip || (g.wr ? WAITING_RIVAL : "")); // the tips sit in the hint row (written only on change)
      // Shroom World's first level teaches one thing at a time in the hint row (side path, eating, the warning, a
      // one-way checkpoint; steps 6 and 10 wire the first and last)
      if (shroomBar && me?.al && g.lvl.i === 0 && !teaching && !teach.done && !hud.tipShowing) {
        const t = teach.next({ inv: me.inv ?? 0, eaten, active: me.act?.length ?? 0, branch: nearBranch(g.lvl.br, me.x, me.y, g.lvl.t),
          checkpoint: checkpointMoment(me.cr, g.lvl.bd) }); // after crossing band k: "Checkpoint k/n: no way back", once
        if (t) {
          teaching = true;
          hud.showTip(t.text, `shroom-${t.id}`, () => { teaching = false; teach.shown(t.id); }, () => { teaching = false; });
        }
      }
    },
    destroy() {
      destroyed = true;
      hud.destroy();
      layers.destroy();
      board?.dispose();
      cast?.dispose();
      clearInterval(timer);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keydown", ckd);
      window.removeEventListener("keyup", cku);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      window.removeEventListener("pointerup", mu);
      c.canvas.removeEventListener("pointerdown", md);
      c.canvas.removeEventListener("pointermove", mm);
      c.canvas.removeEventListener("contextmenu", cm);
    },
  };
}
