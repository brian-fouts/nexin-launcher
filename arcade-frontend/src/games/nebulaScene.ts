// Nexin Nebula on screen: three.js from straight above, the camera always on your ship, everything placed relative to it
// the shortest way round the map (P8), so numbers stay small and the seam is nowhere. Only the artist's pieces are drawn
// ("dev graphics are not allowed"): what has no art yet is simply not there. Nothing is allocated per frame.
import { NoToneMapping, Scene, SRGBColorSpace, WebGLRenderer } from "three";
import { NebulaFx } from "../art/nebulaFx";
import { teamColor } from "../art/nebulaMaterial";
import { ARM_ANGLES, ARM_SPLIT_S, DOCK, ClampModel, DockModel, lightScene, loadModels, ShipModel, StationModel, STATION, topCamera, ShipWreck, BARE, type Loadout, type StationLook } from "../art/nebulaModels";
import { StationShow } from "../art/nebulaShow";
import { loadHudArt } from "../art/nebulaHudArt";
import { BLAST_S, CHARGED_R, PLASMA_R, smokeLeft, type BlastKind } from "../art/nebulaBig";
import { NebulaSpace } from "../art/nebulaSpace";
import { diff } from "./nebulaWrap";
import type { Beam, Shot } from "./nebulaPredict";
import RULES from "./nebulaFullRules.json";

/** One of the 12 ships, as drawn this frame. */
export interface ShipDraw { on: boolean; x: number; y: number; a: number; px: number; py: number; /** 0 whole, 1 scorched (below two thirds), 2 torn open (below one third) */ hurt: number; shield: boolean; flash: number; /** what is bolted on */ fit: Loadout; /** its hull (a Scout when left out), its better gun (0 / 1) and how far that is charged or heated (0..1) */ cls?: string; up?: number; charge?: number; /** standing in its dock */ docked: boolean; /** its repair bot is welding */ mend: boolean; /** a shot its shield stopped: from the map direction `a`, `k` 0..1 through the shimmer (1: none) */ struck: { a: number; k: number } }
export interface Spark { on: boolean; x: number; y: number; a: number; team: number; t: number; size: number; seed: number; /** a needle that stays in this ship: which one, where on it (its own axes; `a` too), and how many in a row (-1: an ordinary spark) */ ship: number; ox: number; oy: number; streak: number; /** the gun it came from, when its hit looks like nothing else's ("cannon", "rail") */ w?: string }
/** A shot stopped by a dock's protected ring: `a` = the way out from the dock, `team` = whose dock. */
export interface Ripple { on: boolean; x: number; y: number; a: number; team: number; t: number }
export interface DockAt { x: number; y: number; a: number }
export interface Flash { on: boolean; ship: number; gun: number; side: number; a: number; t: number }
export interface Boom { on: boolean; x: number; y: number; vx: number; vy: number; t: number; a: number; team: number; seed: number; /** the class of the ship, a Scout when left out */ cls?: string }
/** A shell burst at (x, y): the server's "blast" event. `r` = its true radius from there, `w` = the gun, `t` = when it is first drawn. */
export interface Burst { on: boolean; x: number; y: number; r: number; w: string; team: number; t: number; seed?: number }
export interface Frame {
  now: number; // s, the page's clock
  cx: number; cy: number; w: number; h: number; // camera and the world box on screen
  me: number; ships: ShipDraw[]; shots: readonly Shot[]; sparks: Spark[]; flashes: Flash[]; booms: Boom[]; ripples: Ripple[]; bursts?: Burst[]; beams?: readonly Beam[];
  station: { x: number; y: number; look: StationLook } | null;
}
export const FLARE_S = 0.55, MUZZLE_S = 0.05, BIG_MUZZLE_S = 0.34, SPIT_S = 0.2, BARK_S = 0.16, LAUNCH_S = 0.4, SPARK_S = 0.35, STUCK_S = 0.4, RIPPLE_S = 0.4;

/** A line some shots leave behind: the railgun's, and a missile's smoke. It outlives the shot. */
interface Line { shot: Shot | null; born: number; t: number; x: number; y: number; a: number; len: number; side: number; rail: boolean; big: boolean; team: number; open: boolean; /** its smoke ends here: a blast has blown the rest away */ cut: number }
const LINES = 36;
/** How long each big hull's muzzle fire lasts. */
const FIRES: Record<string, number> = { gunship: SPIT_S, fighter: BARK_S, frigate: LAUNCH_S };
/** How many ships can be breaking up at once (as many as there are ships). */
const BOOMS = 12;
export class NebulaScene {
  readonly calls = { draw: 0, triangles: 0 };
  private constructor(readonly canvas: HTMLCanvasElement, private renderer: WebGLRenderer, private scene: Scene, private cam: ReturnType<typeof topCamera>,
    private space: NebulaSpace, private fx: NebulaFx, private models: ShipModel[], private station: StationModel, private docks: DockModel[], private at: readonly DockAt[], private wrecks: ShipWreck[], private clamps: ClampModel) {}
  private stood: boolean[] = []; private left: number[] = []; // which ships stood in their dock, and when each launched
  private show = new StationShow();

  /** Loads everything, then draws one frame with all of it, so nothing is built or uploaded mid-match (F6). */
  static async load(under: HTMLCanvasElement, teamOf: readonly number[], at: readonly DockAt[]): Promise<NebulaScene> {
    const [models, space, fx] = await Promise.all([loadModels(), NebulaSpace.load(), NebulaFx.load(), loadHudArt()]);
    const canvas = document.createElement("canvas");
    canvas.style.pointerEvents = "none"; // the page's own canvas under it takes the mouse
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NoToneMapping; renderer.setClearColor(0x05040d);
    const scene = new Scene(), cam = topCamera();
    lightScene(scene, renderer);
    const ships = teamOf.map((t) => new ShipModel(models, t)), station = new StationModel(models), docks = at.map((_, t) => new DockModel(models, t)), clamps = new ClampModel(models, at.length);
    const wrecks = Array.from({ length: BOOMS }, () => new ShipWreck(models)); for (const w of wrecks) scene.add(w.group);
    scene.add(space.group, ...fx.meshes, station.group, clamps.mesh, ...docks.map((d) => d.group), ...ships.map((s) => s.group));
    const s = new NebulaScene(canvas, renderer, scene, cam, space, fx, ships, station, docks, at, wrecks, clamps);
    s.size(64, 64, 1);
    for (const hurt of [false, true]) for (const cls of ["scout", "interceptor", "fighter", "gunship", "frigate", "dreadnought"] as const) {
      ships.forEach((m, i) => { m.fit(hurt ? FULL : BARE, cls, +hurt); m.place(i * 40 - 220, 0, i, i); m.look({ hurt: hurt ? 2 : 1, shield: 1 }); m.mend(fx, false, 0); });
      const p = hurt ? "hurt" as const : "whole" as const;
      station.place(0, 0); station.look({ team: 0, arms: [p, p, p, "gone"], orb: p, open: hurt ? 1 : 0, burnt: 0, aim: ARM_ANGLES }, 0); for (let i = 0; i < 4; i++) station.breakOff(i, hurt ? ARM_SPLIT_S + 0.1 : 0.1, 0); // whole, then in pieces
      fx.begin(); fx.burn(0, 0, 9, 0, 1); fx.slug(9, 9, 0, teamColor(0)); fx.jet(0, 0, 0, 20, 9, 1, 0); wrecks[0].draw(fx, 0, 0, 0, 0, 0.1, 1, 0, cls); fx.big.shell("siege", 0, 0, 0, teamColor(0), 0); fx.big.shadow("dreadnought", 0, 0, 0, 9); fx.big.burst("shock", 0, 0, 100, 0.1, 1); fx.big.burst("charged", 0, 0, 95, 0.1, 1); fx.big.beam(true, 0, 0, 200, 0, teamColor(0), 1, 0, true, 1); fx.big.charging(0, 0, 0, teamColor(0), 1, 0); fx.big.rail(0, 0, 0, 200, 0.1, teamColor(0), true, 1); fx.big.trail(0, 0, 0, 90, 0.2, teamColor(0), true, 1); fx.big.missile(true, 0, 0, 0, teamColor(0), 0, 1); fx.end();
      s.box(1192, 671); space.update(0, 0, 596, 335, 1); renderer.render(scene, cam);
    }
    for (let i = 0; i < 4; i++) station.breakOff(i, -1, 0); wrecks[0].hide(); for (const m of ships) m.fit(BARE);
    under.after(canvas);
    return s;
  }
  private box(w: number, h: number) { const c = this.cam; if (c.right !== w / 2 || c.top !== h / 2) { c.left = -w / 2; c.right = w / 2; c.top = h / 2; c.bottom = -h / 2; c.updateProjectionMatrix(); } }
  private sw = 0; private sh = 0; private dpr = 0;
  size(w: number, h: number, dpr: number) {
    if (w === this.sw && h === this.sh && dpr === this.dpr) return;
    this.sw = w; this.sh = h; this.dpr = dpr;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
  }
  /** Keeps to the play area the HUD leaves (the page's canvas). */
  follow(under: HTMLCanvasElement) {
    const a = this.canvas.style, b = under.style;
    if (a.top !== b.top) a.top = b.top;
    if (a.height !== b.height) a.height = b.height;
  }
  /** When each heavy shell was first drawn: it leaves as wide as the bore. */
  private flown = new WeakMap<Shot, { born: number; t: number }>();
  private lines: Line[] = Array.from({ length: LINES }, () => ({ shot: null, born: 0, t: -1e9, x: 0, y: 0, a: 0, len: 0, side: 0, rail: false, big: false, team: 0, open: true, cut: 1e9 }));
  /** A shot that leaves a line is seen for the first time: it starts at the muzzle or the tube of the ship that just fired it. */
  private begin(f: Frame, b: Shot, cx: number, cy: number): Line {
    let q = this.lines[0], who = -1, best = 90; for (const l of this.lines) if (l.t < q.t) q = l;
    for (const z of f.flashes) if (z.on && z.gun < 0 && f.ships[z.ship].on && this.models[z.ship].team === b.team && Math.abs(f.now - z.t) < 0.2) { const o = f.ships[z.ship], d = Math.hypot(diff(o.x, b.px), diff(o.y, b.py)); if (d < best) { best = d; who = z.ship; if (this.models[who].big) this.models[who].fire(z.t); } }
    const rail = b.w === "rail"; q.shot = b; q.born = b.born; q.t = f.now; q.rail = rail; q.big = b.w === "remote"; q.team = b.team; q.a = b.a; q.x = b.px; q.y = b.py; q.side = 0; q.len = 0; q.open = true; q.cut = 1e9;
    if (who >= 0) { const m = this.models[who], p = (!rail && m.launched(P)) || m.muzzle(0, P), dx = diff(b.px, cx + p.x), dy = diff(b.py, cy + p.y), c = Math.cos(b.a), s = Math.sin(b.a); q.side = rail ? 0 : dy * c - dx * s; if (rail) { q.x = cx + p.x; q.y = cy + p.y; } else { q.x = b.px + c * (dx * c + dy * s) - s * q.side; q.y = b.py + s * (dx * c + dy * s) + c * q.side; } }
    return q;
  }
  /** The place of a ship's muzzle on the map's axes, relative to the camera, as it stands now. */
  muzzle(i: number, side: number, x: number, y: number, a: number, out: { x: number; y: number; a: number }) {
    const m = this.models[i]; m.place(x, y, a, i); return m.muzzle(side, out);
  }

  /** A rail shot or a missile: the line it leaves grows with it. A missile leaves its own tube and flies dead straight to where
   *  the middle line's shot ends: it never bends towards anything. */
  private line(f: Frame, b: Shot, cx: number, cy: number) {
    let q: Line | undefined; for (const l of this.lines) if (l.shot === b && l.born === b.born) { q = l; break; } q ??= this.begin(f, b, cx, cy);
    const c = Math.cos(b.a), s = Math.sin(b.a), fx = this.fx, g = RULES.weapons[b.w as "rail"] as { range: number; speed: number; top?: number };
    if (q.rail) { q.len = Math.max(0, diff(q.x, b.px) * c + diff(q.y, b.py) * s); q.a = b.a; return; }
    const at = Math.max(0, diff(q.x, b.px) * c + diff(q.y, b.py) * s), left = q.side * Math.max(0, 1 - at / g.range), x = b.px - s * left, y = b.py + c * left, dx = diff(q.x, x), dy = diff(q.y, y), far = Math.hypot(dx, dy), a = at > 3 ? Math.atan2(dy, dx) : b.a, big = b.w === "remote", tail = big ? 13 : 10;
    q.a = a; q.len = Math.max(0, far - tail); const age = f.now - q.t; fx.big.missile(big, diff(cx, x), diff(cy, y), a, teamColor(b.team), f.now, Math.min(1, age * 700 / 600), b.team + q.t % 7);
  }

  private overDock(x: number, y: number) { for (const d of this.at) if (DockModel.covers(diff(d.x, x), diff(d.y, y), d.a)) return true; return false; }

  draw(f: Frame) {
    const { fx, station: st } = this, { cx, cy, now } = f, hw = f.w / 2 + 90, hh = f.h / 2 + 90;
    this.box(f.w, f.h); this.space.update(cx, cy, f.w / 2, f.h / 2, this.dpr); fx.begin();
    const s = f.station, sx = s ? diff(cx, s.x) : 0, sy = s ? diff(cy, s.y) : 0;
    const sees = !!s && Math.abs(sx) < hw + STATION.armTip && Math.abs(sy) < hh + STATION.armTip;
    st.group.visible = sees;
    if (s && sees) {
      st.place(sx, sy); this.show.draw(st, s.look, sx, sy, now, fx);
    }
    let near = false; const per = f.ships.length / Math.max(1, this.docks.length);
    for (let i = 0; i < this.docks.length; i++) {
      const d = this.at[i], x = diff(cx, d.x), y = diff(cy, d.y), on = Math.abs(x) < hw + DOCK.ring && Math.abs(y) < hh + DOCK.ring;
      this.docks[i].group.visible = on; if (on) this.docks[i].place(x, y, d.a);
      let nose: number | null = null, cls: string | undefined; // of the ship on top
      for (let k = i * per; k < (i + 1) * per; k++) if (f.ships[k].on && f.ships[k].docked && (nose === null || k === f.me)) { nose = f.ships[k].a; cls = f.ships[k].cls; }
      near ||= on; this.clamps.place(i, x, y, nose, now, cls);
    }
    this.clamps.done(now); this.clamps.mesh.visible = near;
    for (let i = 0; i < f.ships.length; i++) {
      const o = f.ships[i]; if (this.stood[i] && o.on && !o.docked) { this.left[i] = now; this.clamps.release(Math.floor(i / per), now); } this.stood[i] = o.on && o.docked;
      const m = this.models[i], x = diff(cx, o.x), y = diff(cy, o.y), on = o.on && Math.abs(x) < hw && Math.abs(y) < hh;
      m.group.visible = on;
      if (!on) continue;
      m.fit(o.fit, o.cls, o.up); m.look({ hurt: o.hurt, shield: o.shield ? 1 : 0, flash: o.flash, struck: o.struck, t: now, charge: o.charge ?? 0 }); m.place(x, y, o.a, i === f.me ? 12 : i);
      if (s && sees && StationModel.covers(diff(s.x, o.x), diff(s.y, o.y), s.look.arms)) m.shadow(fx, x, y, o.a, 1 - 0.8 * this.show.glare);
      else if (this.overDock(o.x, o.y)) m.shadow(fx, x, y, o.a);
      m.thrust(fx, o.px, o.py, now); m.mend(fx, o.mend, now); if (this.left[i] !== undefined) m.flare(fx, (now - this.left[i]) / FLARE_S, now);
      if (o.hurt === 2) m.burn(fx, now, i);
      if (o.charge && m.big === "gunship" && m.up) { const p = m.muzzle(0, P); fx.big.charging(p.x, p.y, p.a, teamColor(m.team), o.charge, now + i); }
      if (o.charge && m.big === "fighter" && m.up) { const p = m.muzzle(0, P); fx.big.heating(p.x, p.y, p.a, teamColor(m.team), o.charge, now + i); }
    }
    if (f.beams) for (const b of f.beams) {
      if (!b.on || (b.w !== "laser" && b.w !== "focus")) continue; const x2 = diff(cx, b.x2), y2 = diff(cy, b.y2); let x = diff(cx, b.x), y = diff(cy, b.y);
      if (Math.max(x, x2) < -hw || Math.min(x, x2) > hw || Math.max(y, y2) < -hh || Math.min(y, y2) > hh) continue;
      const m = b.i >= 0 && this.models[b.i].group.visible ? this.models[b.i] : null; if (m) { const p = m.muzzle(0, P); x = p.x; y = p.y; } // from its lens as it stands now
      fx.big.beam(b.w === "focus", x, y, x2, y2, teamColor(b.team), b.i >= 0 ? f.ships[b.i].charge ?? 0 : 0, now + Math.max(0, b.i), b.stopped, Math.max(0, b.i) + 1);
    }
    if (f.bursts) for (const q of f.bursts) {
      if (!q.on) continue;
      const age = now - q.t; if (age >= BLAST_S || age < 0) { q.on = false; continue; }
      const seed = q.seed ?? Math.floor(q.t * 60) % 997, x = diff(cx, q.x), y = diff(cy, q.y); if (Math.abs(x) > hw + q.r || Math.abs(y) > hh + q.r || !(q.w in HEAVY)) continue;
      fx.big.burst(q.w as BlastKind, x, y, q.r, age, seed, teamColor(q.team));
      if (q.w === "shock") for (let i = 0; i < f.ships.length; i++) { // the wave takes the exhaust and dust of every ship in it along
        const o = f.ships[i]; if (!o.on || !this.models[i].group.visible) continue; const dx = diff(q.x, o.x), dy = diff(q.y, o.y), d = Math.hypot(dx, dy), r = this.models[i].r;
        if (d < q.r + r) fx.big.blown(x + dx, y + dy, Math.atan2(dy, dx), r, (age - 0.10 - 0.12 * Math.min(1, d / q.r)) / 0.45, i + seed);
      }
    }
    for (const b of f.shots) {
      if (b.done) continue;
      let left = this.flown.get(b); if (b.w in BORED && (!left || left.born !== b.born)) this.flown.set(b, left = { born: b.born, t: now }); // the slots are used again: a new birth is a new shot
      const x = diff(cx, b.px), y = diff(cy, b.py);
      if (Math.abs(x) > hw || Math.abs(y) > hh) continue;
      if (b.w === "siege" || b.w === "shock") fx.big.shell(b.w, x, y, b.a, teamColor(b.team), now, now - left!.t); else if (b.w === "plasma" || b.w === "charged") fx.big.plasma(x, y, b.a, b.r || (b.w === "charged" ? CHARGED_R : PLASMA_R), teamColor(b.team), now, now - left!.t, b.w === "charged"); else if (b.w === "cannon") fx.big.slug(x, y, b.a, teamColor(b.team), now, now - left!.t); else if (b.w in LINED) this.line(f, b, cx, cy); else if (b.w === "arm") fx.shell(x, y, b.a, teamColor(b.team)); else if (b.w === "needle") fx.needle(x, y, b.a, teamColor(b.team)); else fx.slug(x, y, b.a, teamColor(b.team));
    }
    for (const q of this.lines) { // what those shots leave behind, also after they are gone
      const age = now - q.t; if (q.shot && (q.shot.done || !q.shot.on || q.shot.born !== q.born)) { q.open = !q.shot.done; q.shot = null; }
      if (!q.shot && !q.rail && f.bursts) for (const z of f.bursts) if (z.on && z.team === q.team && z.w === (q.big ? "remote" : "missile")) { // its own blast blows the end of its smoke away
        const dx = diff(q.x, z.x), dy = diff(q.y, z.y), c = Math.cos(q.a), n = Math.sin(q.a), far = dx * c + dy * n; if (Math.abs(dy * c - dx * n) < 14 && Math.abs(far - q.len) < 45) q.cut = smokeLeft(q.len, far, z.r, now - z.t); }
      const len = Math.min(q.len, q.cut); if (len < 2) continue;
      if (age < 0 || age > (q.rail ? 0.6 : 2) || q.len < 2) continue; const x = diff(cx, q.x), y = diff(cy, q.y); if (Math.min(Math.abs(x), Math.abs(x + Math.cos(q.a) * q.len)) > hw && Math.abs(x) < hw * 3 || Math.min(Math.abs(y), Math.abs(y + Math.sin(q.a) * q.len)) > hh && Math.sign(y) === Math.sign(y + Math.sin(q.a) * q.len)) continue;
      const seed = Math.floor(q.t * 60) % 97; if (q.rail) fx.big.rail(x, y, q.a, q.len, age, teamColor(q.team), q.open, seed); else fx.big.trail(x, y, q.a, len, age, teamColor(q.team), q.big, seed);
    }
    for (const q of f.flashes) {
      if (!q.on) continue;
      const heavy = q.gun < 0 && this.models[q.ship].big !== null, k = (now - q.t) / (heavy ? FIRES[this.models[q.ship].big!] ?? BIG_MUZZLE_S : MUZZLE_S);
      if (k >= 1 || k < 0) { q.on = false; continue; }
      if (q.gun >= 0) {
        if (!s || !sees) continue;
        const gx = sx + Math.cos(ARM_ANGLES[q.gun]) * STATION.gunAt, gy = sy + Math.sin(ARM_ANGLES[q.gun]) * STATION.gunAt, side = q.side ? 5 : -5;
        fx.muzzle(gx + Math.cos(q.a) * 23 - Math.sin(q.a) * side, gy + Math.sin(q.a) * 23 + Math.cos(q.a) * side, q.a, teamColor(s.look.team), 24, k);
      } else if (heavy) { const m = this.models[q.ship]; m.fire(q.t); if (m.group.visible) { const p = m.muzzle(0, P), seed = q.ship + Math.floor(q.t * 10); if (m.big === "gunship") fx.big.spit(p.x, p.y, p.a, teamColor(m.team), k, seed, m.up ? 1.35 : 1); else if (m.big === "fighter") { if (m.up) fx.big.snap(p.x, p.y, p.a, teamColor(m.team), k, seed); else fx.big.bark(p.x, p.y, p.a, teamColor(m.team), k, seed); } else if (m.big === "frigate") { const u = m.launched(P)!, back = m.up ? 13 : 10; fx.big.launch(u.x - Math.cos(u.a) * back, u.y - Math.sin(u.a) * back, u.a, teamColor(m.team), k, seed); } else fx.big.muzzle(p.x, p.y, p.a, teamColor(m.team), k, seed); } }
      else if (this.models[q.ship].group.visible) { const p = this.models[q.ship].muzzle(q.side, P); fx.muzzle(p.x, p.y, p.a, teamColor(this.models[q.ship].team), 14, k); }
    }
    for (const q of f.sparks) {
      if (!q.on) continue;
      const o = q.ship >= 0 ? f.ships[q.ship] : null, k = (now - q.t) / (o ? STUCK_S : SPARK_S);
      if (k >= 1 || k < 0 || (o && !o.on)) { q.on = false; continue; }
      const c = o ? Math.cos(o.a) : 1, n = o ? Math.sin(o.a) : 0, x = diff(cx, o ? o.x + q.ox * c - q.oy * n : q.x), y = diff(cy, o ? o.y + q.ox * n + q.oy * c : q.y);
      if (Math.abs(x) >= hw || Math.abs(y) >= hh) continue;
      if (q.w === "cannon") fx.big.chips(x, y, q.a + (o ? o.a : 0), teamColor(q.team), k, q.seed);
      else if (q.w === "rail") fx.big.pierced(x, y, q.a + (o ? o.a : 0) + Math.PI, o ? this.models[q.ship].r * 1.5 : 0, teamColor(q.team), k, q.seed);
      else if (o) fx.stuck(x, y, q.a + o.a, teamColor(q.team), k, q.streak, q.seed); else fx.impact(x, y, q.a, teamColor(q.team), q.size, k, q.seed);
    }
    for (const q of f.ripples) {
      if (!q.on) continue;
      const k = (now - q.t) / RIPPLE_S;
      if (k >= 1 || k < 0) { q.on = false; continue; }
      const x = diff(cx, q.x), y = diff(cy, q.y);
      if (Math.abs(x) < hw && Math.abs(y) < hh) fx.ripple(x, y, q.a, teamColor(q.team), k);
    }
    for (let i = 0; i < this.wrecks.length; i++) { // a ship going down breaks into its own pieces
      const q = f.booms[i], w = this.wrecks[i]; w.hide();
      if (!q?.on) continue;
      const age = now - q.t;
      if (age >= ShipWreck.lasts(q.cls) || age < 0) { q.on = false; continue; }
      const x = diff(cx, q.x) + q.vx * age, y = diff(cy, q.y) + q.vy * age;
      if (Math.abs(x) < hw && Math.abs(y) < hh) w.draw(fx, x, y, q.a, q.team, age, q.seed, now, q.cls);
    }
    fx.end(); this.renderer.render(this.scene, this.cam);
    this.calls.draw = this.renderer.info.render.calls; this.calls.triangles = this.renderer.info.render.triangles;
  }
  destroy() { this.renderer.dispose(); this.canvas.remove(); }
}
/** Guns whose shells burst with a blast. */
const HEAVY = { siege: 1, shock: 1, plasma: 1, charged: 1, missile: 1, remote: 1 } as const;
/** Shots that leave a line, and the one that only grows out of its bore. */
const LINED = { rail: 1, missile: 1, remote: 1 } as const, BORED = { ...HEAVY, cannon: 1 } as const;
const P = { x: 0, y: 0, a: 0 }, FULL: Loadout = { engine: 3, shield: 3, bot: 3, gun: "needle" };
