// Nexin Nebula's big hulls on screen (docs/art/nexin-nebula.md, Release 3 brief): one model class for all of them, driven by a
// table, because they share one texture set, the Scout's engines, shield studs and repair bots, and one set of four draw calls:
// the hull with its gun's bed, what recoils, everything bolted on, and the bot.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { breakInto, nebulaMaterial, setTeam, teamColor, type NebulaMaterial, type SheetMaps } from "./nebulaMaterial";
import type { NebulaFx } from "./nebulaFx";
import FITTINGS from "./nebulaFittings.json";
import type { Glb, Loadout } from "./nebulaModels";

export type HullId = "interceptor" | "fighter" | "gunship" | "frigate" | "dreadnought";
type Spot = readonly [number, number];
interface HullSpec {
  r: number; half: number;                         // hit radius; half its width, where a dock's clamps hold it
  clampX: number;                                  // and how far forward of its middle
  guns: readonly [string, string];                 // base and upgraded gun: `<name>` recoils, `<name>_bed` stands still
  muzzles: readonly [string, string];
  jets: readonly string[];                         // the bare hull's own main nozzles
  plume: readonly [number, number];                // their length and width
  studs: number; first?: number; studUp: number;   // pairs of studs a shield step (and more in the first), and how high they stand
  kick: readonly [number, number]; back: number; rock: number; // how far each gun runs back (px), how long until it stands again (s), and how far the hull rocks
  block?: boolean;                                 // its engines stand shoulder to shoulder: each keeps its outer pod
  /** What is lit in its hull and gun: warm windows, or its team's own fire, which churns by itself and swells with the charge. */
  fire?: { rest: number; full: number; churn: number };
  /** Its guns are rows of open tubes (tools/nebula/frigate.py: ROW, PITCH): how far out each row's middle stands, how far apart
   *  its tubes are, the middle of a missile and the plate behind it, and how long a tube stays empty (s). Base, heavy. */
  tubes?: { row: Spot; pitch: Spot; mid: Spot; back: Spot; empty: number; mast: number };
  slot?: Spot;                                     // the better gun charges: the rear and front end of the slot that heats
  home: Spot; welds: readonly Spot[]; bot: number; // the repair bot: where it lives, where it works, how much bigger than the Scout's
  floor: number;                                   // the ribs in a hole lie below this (tools/nebula: TEAR_Z)
  pieces: readonly Spot[]; rag: readonly [number, number];
  /** How much of a part that sits at (x, y) is painted for each team: the same places as the hull's own masks. */
  paint(x: number, y: number): [number, number, number, number];
  engines: readonly (0 | 1)[];                     // which engines stand in Yellow's band
}
export const HULLS: Record<HullId, HullSpec> = {
  interceptor: { r: 17, half: 16.2, clampX: -3.6, guns: ["laser", "focus"], muzzles: ["muzzle", "muzzle_big"], jets: ["jet_main_0", "jet_main_1"], plume: [24, 6.5], studs: 1, studUp: 9.4, kick: [0, 0], back: 0.5, rock: 0,
    home: [-10.6, 0], welds: [[-9, 8], [8, -9], [-5, -11], [10, 8.5]], bot: 1, floor: 5, fire: { rest: 1.3, full: 2.4, churn: 0.25 },
    pieces: [[13, 8.6], [13, -8.6], [-1, 0], [-9, 11], [-12, -8]], rag: [5, 0.22],
    paint: (x, y) => { const a = Math.abs(y); return [+(x > 0.9), +(x <= 0.9 && a > 8.4), +(x <= 0.9 && a <= 8.4), +(x < -5.4)]; }, engines: [1, 1] },
  fighter: { r: 19, half: 20.5, clampX: -1.2, guns: ["cannon", "rail"], muzzles: ["muzzle", "muzzle_big"], jets: ["jet_main_0", "jet_main_1"], plume: [25, 7], studs: 1, studUp: 9.4, kick: [3.4, 4.6], back: 0.42, rock: 0.9, block: true,
    fire: { rest: 1, full: 1, churn: 0 }, slot: [8.6, 24.2],
    home: [-10.4, 0], welds: [[-9, 4.5], [-1.5, -11], [-1, 13], [9, 3.4]], bot: 0.9, floor: 5.4,
    pieces: [[17, 0], [4.6, 0], [-1.5, 14], [-1, -14], [-9, 1], [-17.5, -1]], rag: [5, 0.22],
    paint: (x, y) => { const a = Math.abs(y); return [+(x > -0.6 && a < 6.7), +(a > 7.2 && x > -6.9), +(a < 6.7), +(x < -2.9)]; }, engines: [1, 1] },
  gunship: { r: 23, half: 24, clampX: -6, guns: ["plasma", "charged"], muzzles: ["muzzle", "muzzle_big"], jets: ["jet_main_0", "jet_main_1", "jet_main_2"], plume: [26, 9], studs: 1, first: 1, studUp: 10.4, kick: [3.6, 5.6], back: 0.62, rock: 1.2,
    home: [-8, 0], welds: [[-9, 11], [7, -13], [-13, -9], [3, 5]], bot: 1.25, floor: 6, fire: { rest: 1.15, full: 1.9, churn: 1 },
    pieces: [[23, 0], [9, 12], [8, -13], [-1, 0], [-8, 17], [-9, -17], [-16, 1]], rag: [6, 0.2],
    paint: (x, y) => { const a = Math.abs(y); return [+(x > 6.4), +(a > 12.6 + 0.016 * (x + 3) ** 2), +(a < 8.6), +(x < -4.6)]; }, engines: [1, 0, 0] },
  frigate: { r: 26, half: 19, clampX: -4, guns: ["missile", "remote"], muzzles: ["muzzle", "muzzle_big"], jets: ["jet_main_0", "jet_main_1"], plume: [28, 9.5], studs: 1, first: 1, studUp: 8.6, kick: [0, 0], back: 0.5, rock: 0.8,
    tubes: { row: [13.6, 14.6], pitch: [3.45, 4.0], mid: [0.5, 0.7], back: [-9.6, -12.4], empty: 1.5, mast: 6.8 },
    home: [3.5, 0], welds: [[14, 7], [-16.5, -7], [3.5, 5], [-17, 9], [24, -4]], bot: 0.8, floor: 5.2,
    pieces: [[28, 0], [18, 10.5], [17, -11], [3, 13.5], [2, -13.5], [3.5, 0], [-15, 13], [-16, -11]], rag: [6, 0.2],
    paint: (x, y) => { const a = Math.abs(y); return [+(x > 5.6), +(a > 8.2 && x > -22.2 && x < 20.5), +(a <= 8.2 && x > -19.4), +(x < -6.5)]; }, engines: [0, 0] },
  dreadnought: { r: 32, half: 29, clampX: -14, guns: ["siege", "shock"], muzzles: ["muzzle", "muzzle_big"], jets: ["jet_main_0", "jet_main_1", "jet_main_2", "jet_main_3"], plume: [30, 9], studs: 2, studUp: 10, kick: [7.5, 7.5], back: 0.95, rock: 2.2, block: true,
    home: [-12.6, 0], welds: [[-12, 9.5], [16, -9], [-21, -11], [4, 7], [-9, -16]], bot: 1.4, floor: 6,
    pieces: [[34, 0], [21, 13], [20, -12], [6, 1], [-9, 19], [-10, -20], [-13, 0], [-27, 12], [-28, -10]], rag: [6.5, 0.2],
    paint: (x, y) => { const a = Math.abs(y); return [+(x > 9), +(x > 4 ? a > 11 : x > -21 && a > 15.4), +(a < 9.3), +(x < -3.6)]; }, engines: [1, 1, 0, 0] },
};
export const isHull = (c: string | undefined): c is HullId => !!c && c in HULLS;

export interface FleetModels { maps: SheetMaps; hulls: Record<HullId, Glb>; loadout: Glb; loadoutMaps: SheetMaps; made: Map<string, BufferGeometry> }
/** Ships are only ever seen from straight above, so in flight they are pressed almost flat: a ship that passes over another
 *  covers all of it instead of poking through. */
export const FLAT = 0.12;

/** A copy moved to (x, z), `s` times as large, `up` higher (and pressed flat), painted for each team as `paint` says. */
function moved(g: BufferGeometry, x: number, z: number, s: number, up: number, paint?: readonly number[]): BufferGeometry {
  const p = g.attributes.position, n = p.count, at = new Float32Array(n * 3), c = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { at.set([x + p.getX(i) * s, (p.getY(i) * s + up) * FLAT, z + p.getZ(i) * s], i * 3); if (paint) c.set(paint, i * 4); }
  const out = new BufferGeometry(); out.setIndex(g.index); out.setAttribute("position", new BufferAttribute(at, 3)); out.setAttribute("uv", g.attributes.uv); if (paint) out.setAttribute("paint", new BufferAttribute(c, 4)); return out;
}
/** One stud out of the Scout's first shield step, its middle at 0, 0. */
function oneStud(g: BufferGeometry): BufferGeometry {
  const p = g.attributes.position, uv = g.attributes.uv, i = g.index!, at: number[] = [], to: number[] = [];
  for (let k = 0; k < i.count; k += 3) { const v = [i.getX(k), i.getX(k + 1), i.getX(k + 2)]; if (v.some((q) => p.getZ(q) < 0)) continue; for (const q of v) { at.push(p.getX(q) + 1.4, p.getY(q) - 4.4, p.getZ(q) - 6); to.push(uv.getX(q), uv.getY(q)); } }
  const out = new BufferGeometry(), n = at.length / 3; out.setAttribute("position", new BufferAttribute(new Float32Array(at), 3)); out.setAttribute("uv", new BufferAttribute(new Float32Array(to), 2)); out.setIndex([...Array(n).keys()]); return out;
}
/** Of several engines side by side each keeps only its outer pod: the triangles further than 4.7 px from its middle on the
 *  other side (`out` = which side is outside, 1 or -1) stay out, so a block of nozzles reads as nozzles. */
function outward(g: BufferGeometry, out: number): BufferGeometry {
  const p = g.attributes.position, i = g.index!, keep: number[] = [];
  for (let k = 0; k < i.count; k += 3) { const v = [i.getX(k), i.getX(k + 1), i.getX(k + 2)]; if ((p.getZ(v[0]) + p.getZ(v[1]) + p.getZ(v[2])) / 3 * out > -4.7) keep.push(...v); }
  const r = g.clone(); r.setIndex(keep); return r;
}
const once = (m: FleetModels, key: string, make: () => BufferGeometry) => { let g = m.made.get(key); if (!g) m.made.set(key, g = make()); return g; };
/** The hull with what shows through its holes and the bed of its gun. */
const body = (m: FleetModels, id: HullId, big: number) => once(m, `${id}/body${big}`, () => {
  const g = m.hulls[id].geo, tb = HULLS[id].tubes, bed = g[`${HULLS[id].guns[big]}_bed`], parts = ["hull", "ribs_0", "ribs_1", "ribs_2"].map((n) => moved(g[n], 0, 0, 1, 0));
  if (tb) { for (const side of [1, -1]) parts.push(moved(bed, 0, side * tb.row[big], 1, 0)); if (big) parts.push(moved(g.mast, 0, tb.mast, 1, 0)); } else parts.push(moved(bed, 0, 0, 1, 0));
  return mergeGeometries(parts)!;
});
/** The middle of tube number `n`: first the inner one of each side, then the middle ones, then the outer. */
export const tubeAt = (s: HullSpec, big: number, n: number): Spot => { const t = s.tubes!, k = n % 6, side = k & 1 ? -1 : 1; return [t.mid[big], side * (t.row[big] + ((k >> 1) - 1) * t.pitch[big])]; };
const barrel = (m: FleetModels, id: HullId, big: number) => once(m, `${id}/barrel${big}`, () => {
  const g = m.hulls[id].geo[HULLS[id].guns[big]], s = HULLS[id]; return s.tubes ? mergeGeometries([0, 1, 2, 3, 4, 5].map((n) => moved(g, 0, tubeAt(s, big, n)[1], 1, 0)))! : moved(g, 0, 0, 1, 0);
});
/** Everything bolted on: more of the Scout's parts, not bigger ones, each painted by where it sits on this hull. */
const kit = (m: FleetModels, id: HullId, l: Loadout) => once(m, `${id}/kit${l.engine}${l.shield}${l.bot === 3 ? 1 : 0}`, () => {
  const f = FITTINGS[id], s = HULLS[id], out: BufferGeometry[] = [], stud = once(m, "stud", () => oneStud(m.loadout.geo.shield_1));
  if (l.engine) f.engines.forEach(([x, y, k, up], i) => { const g = m.loadout.geo[`engine_${l.engine}`]; out.push(moved(s.block || id === "interceptor" ? outward(g, y < 0 ? -1 : 1) : g, x, y, k, up, [0, 0, s.engines[i], 1])); });
  for (const [x, y] of f.studs.slice(0, l.shield ? l.shield * s.studs + (s.first ?? 0) : 0)) for (const side of [1, -1]) out.push(moved(stud, x, y * side, 1.12, x > 9 ? 8.6 : s.studUp, s.paint(x, y)));
  if (l.bot === 3) out.push(moved(m.loadout.geo.cradle, s.home[0] + 10 * Math.min(1.15, s.bot), s.home[1], Math.min(1.15, s.bot), 2.6, s.paint(...s.home)));
  return mergeGeometries(out)!;
});
const bot = (m: FleetModels, id: HullId, step: number) => once(m, `${id}/bot${step}`, () => moved(m.loadout.geo[`bot_${step}`], 0, 0, HULLS[id].bot, 0, HULLS[id].paint(...HULLS[id].home)));

/** Length, width and heat of each big engine's plume at steps 1 to 3 (the bare hull's own are in the table). */
const PLUME = [[0, 0, 1], [37, 11, 1], [45, 13, 1.05], [55, 14, 1.12]] as const;
/** A gun runs back in KICK_S and returns slowly, all the way by `back`; the hull rocks back with it. 0..1 of its way. */
const KICK_S = 0.06;
export const kick = (age: number, back = 0.95) => age < 0 ? 0 : age < KICK_S ? Math.sin(age / KICK_S * Math.PI / 2) : age < back ? 0.5 + 0.5 * Math.cos(Math.PI * Math.max(0, (age - KICK_S - 0.07) / (back - KICK_S - 0.07))) : 0;
const WARM = new Color(1, 0.82, 0.55), WHITE = new Color(1, 1, 1);
const WELD_S = 1.6, CRAWL = 13, SIDE_JETS = ["jet_left", "jet_right", "jet_nose_l", "jet_nose_r"] as const;
const smoothly = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

export class HullModel {
  readonly group = new Group(); readonly mat: NebulaMaterial; private kitMat: NebulaMaterial; private gunMat: NebulaMaterial;
  private hull: Mesh; private gun: Mesh; private kit: Mesh; private bot: Mesh;
  id: HullId = "dreadnought"; private load: Loadout = { engine: -1, shield: 0, bot: 0, gun: "base" };
  private x = 0; private y = 0; private a = 0; private shot = -1e9; private now = 0;
  constructor(private m: FleetModels, readonly team: number) {
    this.mat = nebulaMaterial(m.maps); setTeam(this.mat, team); this.kitMat = nebulaMaterial(m.loadoutMaps, true); this.gunMat = nebulaMaterial(m.maps);
    Object.assign(this.gunMat.u, this.mat.u, { uHeat: this.gunMat.u.uHeat, uTube: this.gunMat.u.uTube });
    Object.assign(this.kitMat.u, this.mat.u, { uPane: { value: new Color(0.30, 0.70, 1.0) }, uPower: { value: 1.1 }, uHurt: { value: 0 }, uTorn: { value: 0 }, uChurn: { value: 0 } }); this.warm = this.mat.u.uPower.value;
    const g = new BufferGeometry(); this.hull = new Mesh(g, this.mat); this.gun = new Mesh(g, this.gunMat); this.kit = new Mesh(g, this.kitMat); this.bot = new Mesh(g, this.kitMat);
    for (const o of [this.hull, this.gun, this.kit, this.bot]) o.frustumCulled = false;
    this.group.add(this.hull, this.gun, this.kit, this.bot); this.fit("dreadnought", { engine: 0, shield: 0, bot: 0, gun: "base" });
  }
  get spec() { return HULLS[this.id]; }
  get better() { return this.big > 0; }
  private big = 0; private warm = 0;
  /** Bolts on what the ship carries now (cheap when nothing changed). */
  fit(id: HullId, l: Loadout, big = l.gun === "base" ? 0 : 1) {
    const o = this.load; if (this.id === id && o.engine === l.engine && o.shield === l.shield && o.bot === l.bot && this.big === big) return;
    const m = this.m, home = this.id !== id || o.bot !== l.bot; this.id = id; this.load = { ...l }; this.big = big; const s = this.spec;
    this.hull.geometry = body(m, id, big); this.gun.geometry = barrel(m, id, big);
    this.kit.visible = l.engine + l.shield > 0 || l.bot === 3; if (this.kit.visible) this.kit.geometry = kit(m, id, l);
    this.bot.visible = l.bot > 0; if (l.bot) this.bot.geometry = bot(m, id, l.bot); if (home) { [this.bx, this.by] = s.home; this.ba = 0; }
    if (s.fire) this.mat.u.uPane.value.set(teamColor(this.team)).lerp(WHITE, 0.04); else this.mat.u.uPane.value.copy(WARM);
    this.mat.u.uFloor.value = s.floor * FLAT; this.mat.u.uTear.value.forEach((v, i) => { const t = m.hulls[id].mounts[`tear_${i}`]; v.set(t.x, t.y, t.z); });
  }
  place(x: number, y: number, a: number, order = 0, high = 48) {
    const s = this.spec, k = s.rock * kick(this.now - this.shot, s.back); this.x = x - Math.cos(a) * k; this.y = y - Math.sin(a) * k; this.a = a;
    this.group.position.set(this.x, high + order * 2.4, this.y); this.group.rotation.y = -a;
  }
  /** The gun went off at `t` (the page's clock). */
  fire(t: number, n?: number) { if (n !== undefined) this.tube = n; else if (t !== this.shot) this.tube++; this.shot = t; }
  private tube = 0;
  /** Where the missile that left last stood in its tube, on the map (relative to the camera). */
  launched(out: { x: number; y: number; a: number }) { const [x, y] = tubeAt(this.spec, this.big, this.tube); return this.on(x, y, 0, out); }
  get tubes() { return !!this.spec.tubes; }
  look(o: { hurt?: number; flash?: number; shield?: number; t?: number; struck?: { a: number; k: number } | null; charge?: number }) {
    const h = o.hurt ?? 0, u = this.mat.u, s = this.spec; this.now = o.t ?? 0;
    u.uHurt.value = h ? 1 : 0; this.kitMat.u.uHurt.value = h * 0.45; u.uTorn.value = h >= 2 ? 1 : 0; u.uFlash.value = o.flash ?? 0; u.uShield.value = (o.shield ?? 0) * 0.5; u.uTime.value = this.now;
    const age = this.now - this.shot, c = o.charge ?? 0, lit = s.fire; this.gun.position.x = -s.kick[this.big] * kick(age, s.back);
    if (lit) { u.uPower.value = (lit.rest + (lit.full - lit.rest) * c) * (1 - 0.55 * kick(age, s.back) * +(age < s.back)); u.uChurn.value = lit.churn * (1 + c); } // a shot drains the chambers
    else { u.uPower.value = this.warm; u.uChurn.value = 0; }
    const heat = this.gunMat.u.uHeat.value, tb = s.tubes, tube = this.gunMat.u.uTube.value;
    if (s.slot && this.big) { const cools = Math.max(0, 1 - Math.max(0, age) / 0.55) * +(age >= 0); heat.set(s.slot[0], s.slot[1], c > 0 ? c : 1, c > 0 ? 0.55 + 0.75 * c : 1.1 * cools * cools); } else heat.w = -1;
    if (tb && age >= 0 && age < tb.empty) { const [, y] = tubeAt(s, this.big, this.tube), in_ = smoothly((age - tb.empty + 0.32) / 0.32); tube.set(tb.back[this.big], y, tb.pitch[this.big] / 2, 30 * (1 - in_)); } else tube.z = 0; // the empty tube, then the next missile slides in from behind
    const q = o.struck; if (q && q.k < 1) { const a = q.a - this.a; u.uPatch.value.set(Math.cos(a) * s.r * 0.85, Math.sin(a) * s.half * 0.78, 1 - q.k, 5); } else u.uPatch.value.z = 0;
  }
  private bx = 0; private by = 0; private ba = 0; private stay = 0; private spot = 0; private last = 0;
  /** The repair bot, as on the Scout: from one damaged plate to the next, then home onto its clamp. */
  mend(fx: NebulaFx, on: boolean, t: number) {
    const dt = Math.min(0.1, Math.max(0, t - this.last)), n = this.load.bot, s = this.spec; this.last = t; if (!n) return;
    const [gx, gy] = on ? s.welds[this.spot % s.welds.length] : s.home, dx = gx - this.bx, dy = gy - this.by, d = Math.hypot(dx, dy), walk = d > 0.05; let to = this.ba, sway = 0, lift = 0;
    if (walk) { const go = Math.min(d, CRAWL * dt); this.bx += dx / d * go; this.by += dy / d * go; to = Math.atan2(dy, dx); this.stay = 0; sway = 0.15 * Math.sin(t * 24); lift = 0.03 * Math.abs(Math.sin(t * 24)); if (!on && d < 4) to = 0; }
    else if (on) { this.stay += dt; sway = 0.05 * Math.sin(t * 17) + 0.03 * Math.sin(t * 41); if (this.stay > WELD_S) { this.spot++; this.stay = 0; } } else to = 0;
    this.ba += Math.atan2(Math.sin(to - this.ba), Math.cos(to - this.ba)) * Math.min(1, dt * 10); const b = this.ba + sway;
    this.bot.position.set(this.bx, 1.9 + lift, this.by); this.bot.rotation.y = -b; if (!on || walk || this.stay < 0.15) return;
    const r = (3.4 + 0.7 * n) * s.bot, hx = this.bx + Math.cos(b + 0.3) * r, hy = this.by + Math.sin(b + 0.3) * r, c = Math.cos(this.a), q = Math.sin(this.a); fx.weld(this.x + hx * c - hy * q, this.y + hx * q + hy * c, t, this.team);
  }
  /** A place on the hull, on the map (relative to the camera). */
  on(x: number, y: number, a: number, out: { x: number; y: number; a: number }) { const c = Math.cos(this.a), s = Math.sin(this.a); out.x = this.x + x * c - y * s; out.y = this.y + x * s + y * c; out.a = this.a + a; return out; }
  point(name: string, out: { x: number; y: number; a: number }) { const p = this.m.hulls[this.id].mounts[name]; return this.on(p.x, p.y, p.a, out); }
  muzzle(_n: number, out: { x: number; y: number; a: number }) { return this.point(this.spec.muzzles[this.big], out); }
  private tmp = { x: 0, y: 0, a: 0 };
  /** Every main nozzle with what comes out of it: place, length, width, heat. */
  private each(f: (q: { x: number; y: number; a: number }, len: number, wide: number, heat: number) => void) {
    const e = this.load.engine, s = this.spec; if (!e) { for (const n of s.jets) f(this.point(n, this.tmp), s.plume[0], s.plume[1], 1); return; }
    const [len, wide, heat] = PLUME[e]; for (const [x, y, k] of FITTINGS[this.id].engines) f(this.on(x - 19.2 * k, y, Math.PI, this.tmp), len, wide, heat);
  }
  thrust(fx: NebulaFx, px: number, py: number, t: number) {
    if (px * px + py * py < 0.01) return; const push = (a: number) => Math.max(0, -(Math.cos(a) * px + Math.sin(a) * py) - 0.25) / 0.75;
    const p = Math.min(1, push(this.a + Math.PI) * 1.25); if (p > 0) this.each((q, len, wide, heat) => fx.jet(q.x, q.y, q.a, len, wide, p, t, heat));
    for (const n of SIDE_JETS) { const q = this.point(n, this.tmp); fx.jet(q.x, q.y, q.a, 20, 7.5, Math.min(1, push(q.a) * 1.25), t); }
  }
  flare(fx: NebulaFx, k: number, t: number) {
    if (k < 0 || k >= 1) return; const f = 1 - k;
    this.each((q, len, wide) => fx.jet(q.x, q.y, q.a, len * (1.2 + 1.6 * f), wide * (1.3 + 1.0 * f), Math.min(1, f * 2), t, 1.25));
    const q = this.on(-58, 0, Math.PI, this.tmp); fx.backwash(q.x, q.y, q.a, 170, k);
  }
  /** Fire and smoke out of the holes of a badly hurt hull. */
  smoulder(fx: NebulaFx, t: number, seed: number) { for (let i = 0; i < 2; i++) { const p = this.m.hulls[this.id].mounts[`tear_${i}`], q = this.on(p.x - p.z * 0.35, p.y + p.z * (i ? -0.3 : 0.35), 0, this.tmp); fx.burn(q.x, q.y, i ? 8.5 : 11, t, seed + i * 5); } }
}

export const HULL_WRECK_S = 1.7;
const WRECK_MID = 5;
/** A big hull breaking up: its own pieces, cut out of one mesh in the shader; the heavy ones spread and turn more slowly. */
export class HullWreck {
  readonly group = new Group(); private mat: NebulaMaterial; private bits: { group: Group; mesh: Mesh }[]; private id: HullId | null = null;
  constructor(private m: FleetModels) {
    this.mat = nebulaMaterial(m.maps); this.group.visible = false;
    this.bits = Array.from({ length: 9 }, (_, i) => {
      const own = nebulaMaterial(m.maps), mine = own.u.uPiece; Object.assign(own.u, this.mat.u, { uPiece: mine }); mine.value = i; own.transparent = true; own.side = DoubleSide; own.forceSinglePass = true;
      const group = new Group(), mesh = new Mesh(m.hulls.dreadnought.geo.wreck, own); mesh.renderOrder = 6; group.add(mesh); return { group, mesh };
    });
    this.group.add(...this.bits.map((b) => b.group));
  }
  hide() { this.group.visible = false; }
  draw(fx: NebulaFx, id: HullId, x: number, y: number, a: number, team: number, age: number, seed: number, t: number) {
    const on = age >= 0 && age < HULL_WRECK_S; this.group.visible = on; if (!on) return; const s = HULLS[id];
    if (id !== this.id) { this.id = id; breakInto(this.mat, s.pieces, s.rag); this.bits.forEach((b, i) => { b.group.visible = i < s.pieces.length; b.mesh.geometry = this.m.hulls[id].geo.wreck; const p = s.pieces[i]; if (p) b.mesh.position.set(-p[0], -WRECK_MID, -p[1]); }); }
    const k = age / HULL_WRECK_S, go = (1 - Math.exp(-2.2 * age)) / 2.2, c = Math.cos(a), n = Math.sin(a); setTeam(this.mat, team);
    this.group.position.set(x, 44, y); this.group.rotation.y = -a; this.mat.u.uFlash.value = Math.max(0, 1 - age / 0.14); this.mat.u.uGone.value = Math.max(0, (k - 0.42) / 0.58); this.mat.u.uHurt.value = 1;
    s.pieces.forEach(([ax, az], i) => {
      const h = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453, q = h - Math.floor(h), far = Math.hypot(ax, az) || 1, e = (i * 0.618 + seed * 0.377) % 1, v = 26 + 84 * e ** 1.6, off = (q - 0.5) * (e < 0.5 ? 5 : 1.6), dx = (ax * Math.cos(off) - az * Math.sin(off)) / far, dz = (ax * Math.sin(off) + az * Math.cos(off)) / far; // some drift across the middle, some are flung away, none straight out: no ring of pieces
      const px = ax + dx * v * go, pz = az + dz * v * go, turn = (0.35 + 1.5 * ((e * 3.7 + q) % 1)) * (1 - 0.35 * smoothly(age));
      this.bits[i].group.position.set(px, WRECK_MID, pz); this.bits[i].group.rotation.set((q - 0.5) * 2.4 * age * turn, (((q * 13) % 1) - 0.5) * 3.6 * age * turn, (((q * 5) % 1) - 0.5) * 2.2 * age * turn);
      if (i % 2 === 0 && k < 0.9) fx.burn(x + px * c - pz * n, y + px * n + pz * c, (21 - i * 1.2) * (1 - 0.75 * k), t, seed + i * 3);
    });
    // its own explosion hurts nobody: three ragged bursts one after the other, no front, inside 1.3 r
    [[0, 0, 0, 1.45], [0.13, 0.42, 0.9, 0.95], [0.24, -0.45, -1.2, 0.85]].forEach(([at, out, turn, size], i) => fx.blast(x + Math.cos(a + turn) * out * s.r, y + Math.sin(a + turn) * out * s.r, s.r * size, (age - at) / 0.6, seed + i * 11));
    fx.shards(x, y, s.r * 1.25, age / 0.7, seed, null, 14);
  }
}
