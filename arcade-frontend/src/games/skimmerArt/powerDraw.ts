// Skimmer Skirmish power-ups on the canvas (docs/art/skimmer-skirmish.md "Power-ups"; pixels and maths in power.ts). Built
// only for a room with the option on. Per frame: drawImage, setTransform, globalAlpha, one stored clip path a cloud and
// plain line calls for a well's streaks: no gradients, filters, rays or allocations (PW26). Zones are fed by the newest
// view (PW29): zones.clouds() and zones.wells(), then drawn from the clock.
//
// Order, bottom to top: drawArenaLive, stands -> zones.drawClouds -> zones.drawWells -> dropped flags -> drawPowerUp ->
// ships (drawShip: pose.armor, pose.disabled) -> drawEmpShot, drawCanister, drawEmpBurst -> names.
import { hash } from "./px";
import { TEAMS } from "./ships";
import { atlasFromPics, drawFrame, runJobAsync, sizedCanvas, type Atlas, type Cam } from "./atlas";
import { runJob } from "./jobs";
import {
  ARC_S, EMP_DIRS, POWER_IDS, POWER_R, STREAKS, STREAK_LEN, STREAK_SETS, STREAK_T, WELL_OWN, WISP_R, gasCut, newCut, outlineIn, streakAngle, streakR,
  type Cut, type PowerId, type Sight,
} from "./power";

/** The atlas (<= 1024 x 1024: a third one, so nothing of this touches the ship and FX atlases) and the zones. */
export interface PowerArt { atlas: Atlas; zones: PowerZones }
export const POWER_ATLAS_W = 1024;
export async function buildPowerArtAsync(teams: number[]): Promise<PowerArt> {
  const r = await runJobAsync({ kind: "power", teams });
  return powerFrom(atlasFromPics(r.pics, 4, r.ms, POWER_ATLAS_W));
}
/** Sync (blocks some 200 ms): tests and hosts without a worker. */
export function buildPowerArt(teams: number[]): PowerArt { return powerFrom(atlasFromPics(runJob({ kind: "power", teams }), 4, 0, POWER_ATLAS_W)); }
const powerFrom = (atlas: Atlas): PowerArt => ({ atlas, zones: new PowerZones(atlas) });

const TAU = Math.PI * 2;
const K = TEAMS.map((t) => ({ band: "band." + t.id, arc: "arc." + t.id, cut: "arcx." + t.id, ground: "ground." + t.id, light: "light." + t.id, streak: lighter(t.body) }));
const key = (t: number) => K[TEAMS[t] ? t : 0];
const UP: Record<string, string> = Object.fromEntries(POWER_IDS.map((k) => [k, "up." + k]));
const CAN = [["gascan0", "gascan1", "gascan2", "gascan3"], ["gravcan0", "gravcan1", "gravcan2", "gravcan3"]];
/** A team's light tone as a CSS colour (made once). */
function lighter(c: string) { const n = parseInt(c.slice(1), 16), f = (s: number) => Math.round(((n >> s) & 255) * 0.55 + 255 * 0.45); return `rgb(${f(16)},${f(8)},${f(0)})`; }

/** A waiting power-up on its pad: it hovers 1 px up and down in 2.4 s over a shadow that stays put. 2 drawImage. */
export function drawPowerUp(g: CanvasRenderingContext2D, pa: PowerArt, fx: Atlas, what: PowerId, x: number, y: number, t: number, cam: Cam) {
  drawFrame(g, fx, "gshadow", x + 2.2, y + 3.2, 0, 4.2, 0.85, cam);
  drawFrame(g, pa.atlas, UP[what], x, y - 0.8 + Math.sin(t * TAU / 2.4), 0, 1, 1, cam);
}
/** The EMP in flight along `ang`: the fork, its flickering arc, the team's light on the coil. No smoke, no trail. */
export function drawEmpShot(g: CanvasRenderingContext2D, pa: PowerArt, fx: Atlas, team: number, x: number, y: number, ang: number, t: number, cam: Cam) {
  drawFrame(g, pa.atlas, Math.floor(t * 18) & 1 ? "emp1" : "emp0", x, y, ang, 1, 1, cam);
  drawFrame(g, fx, key(team).light, x - Math.cos(ang) * 5.8, y - Math.sin(ang) * 5.8, 0, 0.9, 0.9, cam);
}
/** A gas (kind 0) or gravity (kind 1) canister in flight, as drawGrenade: u = 0..1 of the lob from (x0, y0) to (x1, y1),
 *  1.5x at the top, its shadow apart. No dotted trail: that one is the explosive grenade's. 3 drawImage. */
export function drawCanister(g: CanvasRenderingContext2D, pa: PowerArt, fx: Atlas, kind: number, team: number, x0: number, y0: number, x1: number, y1: number, u: number, t: number, cam: Cam) {
  if (u < 0 || u > 1) return;
  const h = Math.sin(u * Math.PI), x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u, f = Math.floor(t * 12) & 3, k = kind ? 1 : 0, sc = 1 + 0.5 * h;
  drawFrame(g, fx, "gshadow", x + (h * 9 + 3) * 2, y + (h * 9 + 3) * 2, 0, k ? 3 : 3.4, 0.8 - 0.4 * h, cam);
  drawFrame(g, pa.atlas, CAN[k][f], x, y - h * 6, 0, sc, 1, cam);
  const a = k ? f * Math.PI / 6 : f * Math.PI / 4, back = k ? 0 : -5 * sc; // the band sits behind the bottle's ochre one
  drawFrame(g, pa.atlas, key(team).band, x + Math.cos(a) * back, y - h * 6 + Math.sin(a) * back, a, k ? sc * 1.08 : sc * 0.98, 1, cam);
}

/** The EMP's burst, u s after it: 12 arcs run out to 64 px in 0.12 s and die there, or stop at a wall's face with a
 *  spark. `reach` = empReach(x, y, sight), worked out once. At most 13 drawImage. */
export const EMP_TIME = 0.35;
export function drawEmpBurst(g: CanvasRenderingContext2D, pa: PowerArt, fx: Atlas, team: number, x: number, y: number, u: number, reach: ArrayLike<number>, cam: Cam) {
  if (u < 0 || u >= EMP_TIME) return;
  const at = pa.atlas, k = cam.k, run = POWER_R.emp * Math.min(1, u / 0.12), q = u < 0.12 ? 0 : (u - 0.12) / (EMP_TIME - 0.12), c = key(team);
  for (let i = 0; i < EMP_DIRS; i++) {
    const cut = reach[i] < POWER_R.emp - 0.5, d = Math.min(run, reach[i]);
    if (d < 1.5) continue;
    const f = at.frames[cut && run >= reach[i] ? c.cut : c.arc];
    if (!f) continue;
    const a = i / EMP_DIRS * TAU, co = Math.cos(a) * k, si = Math.sin(a) * k, w = d * ARC_S, flip = (i + Math.floor(u * 30)) & 1 ? -1 : 1; // it crackles
    g.globalAlpha = (1 - q) * (0.75 + 0.25 * hash(i, Math.floor(u * 30), 61));
    g.setTransform(co, si, -si * flip, co * flip, k * x + cam.ox, k * y + cam.oy);
    g.drawImage(at.canvas, f.x + f.w - w, f.y, w, f.h, 0, -f.h / 2 / ARC_S, d, f.h / ARC_S); // its tip is always the picture's
  }
  g.globalAlpha = 1;
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
  if (u < 0.05) drawFrame(g, fx, "light.neutral", x, y, 0, 3.2, 1, cam);
}

// ------------------------------------------------------------------------------------------------ the zones on the deck
/** How long a cloud takes to thicken, and a cloud or a well to thin out after its last tick (s). */
export const ZONE_FADE = 0.15;
const TICK = 1 / 30, SLOTS = 8, S = 2, N = POWER_R.gas * 2 * S; // pooled canvases: 2 px per world px, 320 x 320
interface Cloud { id: number; x: number; y: number; team: number; own: boolean; from: number; to: number; lip: boolean; seen: boolean; cv: HTMLCanvasElement; g: CanvasRenderingContext2D; cut: Cut; path: Path2D | null }
interface Well { id: number; x: number; y: number; team: number; own: boolean; pull: number; to: number; seen: boolean }

/** The clouds and wells on the deck: at most 8 of each. `now` is the drawing clock in seconds. */
export class PowerZones {
  private cs: Cloud[] = [];
  private ws: Well[] = [];
  private side = sizedCanvas(N, N).getContext("2d")!; // where a cloud's lip is made
  private lips: [CanvasGradient, CanvasGradient][] = []; // one pair a team
  constructor(private at: Atlas) {
    outlineIn(0, 0); // its table is made at load, not by the first cloud
    for (let i = 0; i < SLOTS; i++) {
      const cv = sizedCanvas(N, N);
      this.cs.push({ id: -1, x: 0, y: 0, team: 0, own: false, from: 0, to: 0, lip: false, seen: false, cv, g: cv.getContext("2d")!, cut: newCut(), path: null });
      this.ws.push({ id: -1, x: 0, y: 0, team: 0, own: false, pull: 0, to: 0, seen: false });
    }
  }
  /** Forget everything (a new match). */
  clear() { for (const c of this.cs) c.id = -1; for (const w of this.ws) w.id = -1; }

  /** The newest view's clouds, rows [id, x, y, side, ticks left] (`gz`); mine(side) = it can't hurt you (your side's; for a
   *  watcher always false). A new one is cut and baked here, once. */
  clouds(rows: ArrayLike<number>[] | undefined, mine: (side: number) => boolean, sight: Sight, now: number) {
    for (const c of this.cs) c.seen = false;
    for (const r of rows ?? []) {
      const own = mine(r[3]);
      let c = this.cs.find((s) => s.id === r[0]);
      if (!c) {
        c = this.cs.find((s) => s.id < 0) ?? this.cs.find((s) => s.to <= now);
        if (!c) continue;
        c.id = r[0]; c.x = r[1]; c.y = r[2]; c.team = r[3]; c.own = own;
        c.from = now - Math.max(0, 150 - r[4]) * TICK;
        gasCut(c.x, c.y, sight, c.cut);
        this.bake(c, !own);
      } else if (c.own !== own || c.team !== r[3]) { c.own = own; c.team = r[3]; this.bake(c, !own); }
      c.seen = true; c.to = steady(c.to, now + r[4] * TICK);
    }
    for (const c of this.cs) if (c.id >= 0 && !c.seen && now < c.to - 0.25) c.id = -1; // off your screen, not over
  }
  /** The newest view's wells, rows [id, x, y, side, warning ticks, pull ticks] (`gw`). */
  wells(rows: ArrayLike<number>[] | undefined, mine: (side: number) => boolean, now: number) {
    for (const w of this.ws) w.seen = false;
    for (const r of rows ?? []) {
      let w = this.ws.find((s) => s.id === r[0]);
      const pull = now + (r[4] > 0 ? r[4] : r[5] - 90) * TICK, to = now + (r[4] + r[5]) * TICK;
      if (!w) {
        w = this.ws.find((s) => s.id < 0) ?? this.ws.find((s) => s.to <= now);
        if (!w) continue;
        w.id = r[0]; w.x = r[1]; w.y = r[2]; w.pull = pull; w.to = to;
      }
      w.team = r[3]; w.own = mine(r[3]); w.seen = true;
      w.pull = steady(w.pull, pull); w.to = steady(w.to, to);
    }
    for (const w of this.ws) if (w.id >= 0 && !w.seen && now < w.to - 0.25) w.id = -1;
  }

  /** A cloud's body in its canvas: crests in the team's body tone over its deep tone, folds by thickness, cut to the
   *  true shape, whose round edge wavers up to 3 px inward. `lip` = the brighter edge of an enemy's gas, 2 to 10 px thick
   *  and faint to strong by the same vapour. At a wall it just stops. */
  private bake(c: Cloud, lip: boolean) {
    const g = c.g, tm = TEAMS[c.team] ?? TEAMS[0], F = this.at.frames, wi = F.wisps, fo = F.folds, W = WISP_R * 2, R = POWER_R.gas, n = c.cut.n;
    const p = new Path2D(), seed = c.id % 97;
    const put = (a: number, r: number) => p.lineTo(Math.cos(a) * r, Math.sin(a) * r); // the first lineTo of a path starts it
    for (let i = 0; i < n; i++) {
      const a = c.cut.a[i], a1 = i + 1 < n ? c.cut.a[i + 1] : TAU, open = c.cut.r[i] > R - 0.01;
      put(a, open ? R - outlineIn(a, seed) : c.cut.r[i]);
      if (!open || c.cut.r[(i + 1) % n] <= R - 0.01) continue;
      const m = Math.ceil((a1 - a) / 0.03); // the round edge in steps of 2 px, so it never shows corners
      for (let q = 1; q < m; q++) { const b = a + (a1 - a) * q / m; put(b, R - outlineIn(b, seed)); }
    }
    p.closePath();
    c.path = p; c.lip = lip;
    const turn = hash(c.id, 3, 17) * TAU;
    const start = (q: CanvasRenderingContext2D) => {
      q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.globalCompositeOperation = "source-over"; q.clearRect(0, 0, N, N);
      q.setTransform(S, 0, 0, S, N / 2, N / 2);
    };
    const wisps = (q: CanvasRenderingContext2D) => { q.rotate(turn); q.drawImage(this.at.canvas, wi.x, wi.y, wi.w, wi.h, -W / 2, -W / 2, W, W); q.rotate(-turn); };
    if (lip) { // on the side canvas: a wide soft edge torn by the crests, then a faint thin one that never quite goes
      const e = this.side, tone = TEAMS[c.team] ? c.team : 0, [wide, thin] = this.lips[tone] ??= [this.lipOf(e, tone, 11, 1, 0.87), this.lipOf(e, tone, 5, 2.5, 0.25)];
      start(e);
      e.fillStyle = wide; e.fillRect(-R, -R, R * 2, R * 2);
      e.globalCompositeOperation = "destination-in"; wisps(e);
      e.globalCompositeOperation = "source-over"; e.fillStyle = thin; e.fillRect(-R, -R, R * 2, R * 2);
    }
    start(g);
    g.save();
    g.clip(p);
    wisps(g);
    g.rotate(turn);
    g.globalCompositeOperation = "source-in"; g.fillStyle = tm.body; g.fillRect(-W, -W, W * 2, W * 2);
    g.globalCompositeOperation = "destination-over"; g.fillStyle = tm.deep; g.fillRect(-W, -W, W * 2, W * 2);
    g.globalCompositeOperation = "destination-in"; g.drawImage(this.at.canvas, fo.x, fo.y, fo.w, fo.h, -fo.w / 2, -fo.h / 2, fo.w, fo.h);
    g.rotate(-turn);
    if (lip) { g.globalCompositeOperation = "source-over"; g.drawImage(this.side.canvas, -R, -R, R * 2, R * 2); }
    g.restore();
  }

  /** A lip's gradient: nothing `from` px inside the radius, `a` from `to` px inside it. */
  private lipOf(g: CanvasRenderingContext2D, team: number, from: number, to: number, a: number) {
    const R = POWER_R.gas, l = g.createRadialGradient(0, 0, R - from, 0, 0, R - to), col = K[team].streak.replace("rgb", "rgba"), at = (v: number) => col.replace(")", `,${v})`);
    l.addColorStop(0, at(0)); l.addColorStop(0.5, at(a * 0.35)); l.addColorStop(1, at(a));
    return l;
  }

  /** Every cloud: its body, then two neutral wisp layers turning slowly against each other inside the cut shape. 3
   *  drawImage a cloud. An enemy's is thick, your own side's thin. */
  drawClouds(g: CanvasRenderingContext2D, now: number, cam: Cam) {
    const k = cam.k, wi = this.at.frames.wisps, R = POWER_R.gas, cv = this.at.canvas;
    for (const c of this.cs) {
      if (c.id < 0) continue;
      const over = now - c.to;
      if (over >= ZONE_FADE) { c.id = -1; continue; }
      if (over >= 0 && c.lip) this.bake(c, false); // the last tick is over: the lip goes at once
      const age = Math.max(0, now - c.from), th = Math.min(1, 0.6 + 0.4 * age / ZONE_FADE) * (over > 0 ? 1 - over / ZONE_FADE : 1);
      const X = k * c.x + cam.ox, Y = k * c.y + cam.oy, t = now + c.id * 1.7;
      g.save();
      g.setTransform(k, 0, 0, k, X, Y);
      g.globalAlpha = (c.own ? 0.26 : 0.6) * th;
      g.drawImage(c.cv, -R, -R, R * 2, R * 2);
      g.clip(c.path!);
      g.globalAlpha = (c.own ? 0.08 : 0.14) * th;
      for (let i = 0; i < 2; i++) {
        const a = i ? 2 - t * 5 * Math.PI / 180 : t * 8 * Math.PI / 180, co = Math.cos(a) * k, si = Math.sin(a) * k;
        g.setTransform(co, si, -si, co, X, Y);
        g.drawImage(cv, wi.x, wi.y, wi.w, wi.h, -WISP_R, -WISP_R, WISP_R * 2, WISP_R * 2);
      }
      g.restore();
    }
    g.globalAlpha = 1;
    g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
  }

  /** Every well: the ground (with its torn fringe unless it is your own side's), the streaks, the core. Over the walls, uncut.
   *  Still in its warning; the claws open and the first streaks start on the first pulling tick. 2 drawImage a well. */
  drawWells(g: CanvasRenderingContext2D, now: number, cam: Cam) {
    for (const w of this.ws) {
      if (w.id < 0) continue;
      const over = now - w.to, t = now - w.pull;
      if (over >= ZONE_FADE) { w.id = -1; continue; }
      const fade = over > 0 ? 1 - over / ZONE_FADE : 1, own = w.own || over >= 0; // the fringe and streaks go on the last tick
      drawFrame(g, this.at, own ? "ground" : key(w.team).ground, w.x, w.y, 0, 1, (w.own ? WELL_OWN : 1) * fade, cam);
      if (t >= 0 && over < 0) this.streaks(g, w, t);
      drawFrame(g, this.at, t >= 0 ? "core" : "gravcan0", w.x, w.y, 0, t >= 0 ? 1 : 1.15, fade, cam);
    }
  }
  private streaks(g: CanvasRenderingContext2D, w: Well, t: number) {
    const every = STREAK_T / STREAK_SETS, last = Math.floor(t / every);
    g.strokeStyle = key(w.team).streak; g.lineCap = "round";
    for (let n = Math.max(0, last - STREAK_SETS); n <= last; n++) {
      const r = streakR(t - n * every);
      if (r < 9) continue;
      const tail = Math.min(POWER_R.well - 1, r + STREAK_LEN), a = (0.35 + 0.35 * (1 - r / POWER_R.well)) * (w.own ? 0.7 : 1) * Math.min(1, (tail - r) / 8); // a new one fades in as it grows
      if (tail - r < 0.5) continue;
      for (let pass = 0; pass < 3; pass++) { // a thin faint tail, thicker and brighter to the head: soft ends
        const r1 = Math.min(tail, r + STREAK_LEN * (pass === 0 ? 1 : pass === 1 ? 0.72 : 0.42)), r0 = r + pass * 0.5;
        if (r1 <= r0) continue;
        g.globalAlpha = a * (pass === 0 ? 0.4 : 0.55); g.lineWidth = pass === 0 ? 1 : pass === 1 ? 1.6 : 2;
        g.beginPath();
        for (let i = 0; i < STREAKS; i++) { const an = streakAngle(i, n), c = Math.cos(an), s = Math.sin(an); g.moveTo(w.x + c * r1, w.y + s * r1); g.lineTo(w.x + c * r0, w.y + s * r0); }
        g.stroke();
      }
    }
    g.globalAlpha = 1; g.lineCap = "butt";
  }
}
/** A time worked out from each view: kept unless a view moves it by more than 1.5 ticks (network jitter never shows). */
const steady = (old: number, t: number) => (Math.abs(old - t) > 0.05 ? t : old);

/** A HUD icon ("emp", "gas", "gravity") as its own canvas, 64 x 64 (26 CSS px in the tile). */
export function powerIconCanvas(pa: PowerArt, what: "emp" | "gas" | "gravity"): HTMLCanvasElement {
  const f = pa.atlas.frames["icon." + what], cv = sizedCanvas(f.w, f.h);
  cv.getContext("2d")!.drawImage(pa.atlas.canvas, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  return cv;
}
