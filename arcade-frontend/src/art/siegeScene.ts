// Nexin Siege: everything the page draws of a match but the HUD: the map (siegeMapArt.ts), the soldiers (siegeCrowd.ts),
// shots, marks and flags. The game hands over what it knows each frame, in the map's own metres and angles (x east,
// y south, a = atan2(vy, vx)), and this draws it: no rule of the game is here. docs/art/nexin-siege.md, budget in
// docs/tech/nexin-siege.md F. Loaded only when a match opens (siegeFiles.ts).
import * as THREE from "three";
import { artUrl } from "../artVersion";
import { OPEN, SILL, SiegeMap } from "../games/siegeMapLogic";
import { GRENADE, SiegeBlasts, SiegeFlyers } from "./siegeArtBlasts";
import { SUPPLY_KINDS, SiegeSupplies, loadSupplies, type SupplyArt, type SupplyView } from "./siegeArtSupplies";
import { SiegeDebris } from "./siegeArtDebris";
import { CLASSES, GUNS, GUN_ART, isEnergy } from "./siegeArtGuns";
import { SiegePulses } from "./siegeArtPulse";
import { SiegeSmoke } from "./siegeArtSmoke";
import { CANNON_R, SiegePlasma } from "./siegeArtPlasma";
import { SPLASH, SiegeShots, type EnergyGun } from "./siegeArtShots";
import { NEAR_MEN, SiegeCrowd, type SoldierView } from "./siegeCrowd";
import { FLAME, HULL_TOP, OVER_HULL, SiegeCars, loadCar, type CarArt, type CarView } from "./siegeArtCar";
import { BUILT_KINDS, SiegeBuilts, loadBuilt, type BuiltArt, type BuiltView } from "./siegeKitBuilt";
import { CAMERA_DOWN, SUN, SiegeFlag, SiegeLight, aimCamera, loadKit, type KitMaterials } from "./siegeKit";
import type { FlagState } from "./siegeKitFlag";
import { MATS, type Kit } from "./siegeKitGeometry";
import { bends, SiegeShimmers } from "./siegeKitShimmer";
import { buildMap, type MapPicture } from "./siegeMapArt";
import { SiegeMarks } from "./siegeMarks";
import { loadSoldier, type SoldierArt } from "./siegeSoldier";

/** m: the map is cut in squares this big, so only what the camera (or the sun's shadow box) sees is drawn */
export const PIECE = 20;
/** One mesh per material per square. Neither the camera nor the sun ever turns, so the camera is given only the sides that face
 *  it, and the sun's shadow only the sides that face away from the sun (the card draws no others): half the work, the same
 *  picture. Each square holds first what only the camera needs, then what both do, then what only the shadow does. */
export function pieces(kit: Kit, m: KitMaterials, size = PIECE): THREE.Group {
  const out = new THREE.Group();
  for (const k of MATS) {
    const t = kit[k], at = new Map<string, number[]>();
    for (let i = 0; i < t.pos.length; i += 9) {
      const key = `${Math.floor((t.pos[i] + t.pos[i + 3] + t.pos[i + 6]) / 3 / size)},${Math.floor((t.pos[i + 2] + t.pos[i + 5] + t.pos[i + 8]) / 3 / size)}`;
      const l = at.get(key); if (l) l.push(i); else at.set(key, [i]);
    }
    const casts = k === "steel" || k === "ground";
    for (const [, all] of at) {
      const some: number[][] = [[], [], []];
      for (const i of all) {
        const p = t.pos, ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, e = 1e-3 * Math.hypot(nx, ny, nz); // side on counts as both
        const seen = ny * Math.sin(CAMERA_DOWN) + nz * Math.cos(CAMERA_DOWN) > -e, dark = casts && nx * SUN[0] + ny * SUN[1] + nz * SUN[2] < e;
        if (seen || dark) some[seen ? (dark ? 1 : 0) : 2].push(i);
      }
      const list = some.flat(), only = some[0].length * 3, eye = only + some[1].length * 3;
      if (!list.length) continue;
      const g = new THREE.BufferGeometry();
      for (const [name, a, n] of [["position", t.pos, 3], ["normal", t.nor, 3], ["uv", t.uv, 2], ["color", t.col, 3]] as const) {
        const to = new Float32Array(list.length * 3 * n); let o = 0;
        for (const i of list) { const s = (i / 9) * 3 * n; for (let j = 0; j < 3 * n; j++) to[o++] = a[s + j]; }
        g.setAttribute(name, new THREE.BufferAttribute(to, n));
      }
      g.computeBoundingSphere();
      const o = new THREE.Mesh(g, m[k]); o.name = k; o.receiveShadow = k !== "glow"; o.castShadow = casts; o.matrixAutoUpdate = false; out.add(o);
      g.setDrawRange(0, eye); o.onBeforeShadow = () => { g.setDrawRange(only, Infinity); }; o.onAfterShadow = () => { g.setDrawRange(0, eye); };
    }
  }
  return out;
}

export interface SiegeArt { kit: KitMaterials; soldier: SoldierArt; built?: BuiltArt; car?: CarArt; supplies?: SupplyArt }
let art: Promise<SiegeArt> | null = null;
/** Downloads the textures, the soldiers, their guns and what they build: call it when a Nexin Siege match opens, never before. */
export function loadSiegeArt(): Promise<SiegeArt> {
  return (art ??= Promise.all([loadKit(artUrl), loadSoldier(artUrl), loadBuilt(), loadCar(), loadSupplies()]).then(([kit, soldier, built, car, supplies]) => { breakUp(kit.ground); for (const k of ["steel", "floor", "ground"] as const) bends(kit[k]); return { kit, soldier, built, car, supplies }; }).catch((e) => { art = null; throw e; }));
}

/** m: a wreck's blast looks this big; it hurts nobody by itself */
const WRECK_R = 1.5, CAR_WRECK_R = 2.8;
/** parts of a blast's radius that stay burnt */
const SCORCHED = 0.63;
/** s after a blast in which who dies near it falls away from it */
const THROWN_S = 0.25;
/** the height shots fly at; aim the cursor on this plane (`under`), or a shot passes beside what you point at */
export const SHOT_Y = 1.25;
/** m a wall goes on above that */
const WALL_UP = 0.6;
/** a spent can on its side */
const CAN = { p: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler(), s: new THREE.Vector3(GRENADE, GRENADE, GRENADE) };
/** the last shots' muzzles, where their plasma sets out from */
const LOWS = 48;
/** the two grenades: one blows up, one burns and blinds */
export type NadeKind = "frag" | "smoke";
export type FlagView = { state: FlagState; x: number; y: number; /** who carries it */ by?: string };

/** One match. Each frame: soldier() for everybody the page may show, bullet() for every shot in the air, flag() for each
 *  flag, look() at your man, then update(dt) and render(). Between frames: fired, bounced, struck, died, gone.
 *  Step 4: soldier() also takes his class, gun, armour, weight and healing; grenade() and rocket() are told each frame
 *  like bullet(), threw() and blast() once.
 *  Step 5: soldier() takes `build` while an engineer builds or repairs; built() says how each turret and barricade stands
 *  (as often as it changes, or every frame), builtFired() and wrecked() once, unbuilt() when it is out of sight.
 *  Step 6: soldier() takes `blade`, `scope` and `hidden` (own side only), stabbed() once a blow, plasma() each frame like
 *  bullet() and burst() once where it hits, shimmer() for what there is to see of an invisible enemy close by, and built()
 *  the sensor. An enemy the sensor finds is told of as any other: soldier(). For the scope's view: siegeArtScope.ts.
 *  Step 6b, energy guns (`plasma`, `plasma-rifle`, `plasma-carbine`): soldier() takes `core`, true as well while he holds
 *  something else; fired() and reload() as with any gun (reload() charges it, GUN_ART[gun].reload seconds; a sprint or
 *  another gun ends it); plasma() and burst() take the gun as their last argument. Sounds: lands(), reload(s, gun), empty().
 *  Step 6c: grenade() takes its kind; smoke() and inSmoke() each frame, pulse() once a press, flung() once for each thing
 *  a pulse throws another way; soldier() takes `choking`.
 *  Step 6d: supply() for everything that lies in a building, as often as you like; supplyTaken() once when somebody takes
 *  it, unsupply() when it is gone or forgotten.
 *  Step 7: car() each frame for every car the page may show, finished or not, carFired(), carHit() and carWrecked() once,
 *  uncar() when it is out of sight; soldier() takes `ride` for who sits in one (tell died() for them when it is wrecked). */
export class SiegeScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera();
  readonly light: SiegeLight;
  readonly land: THREE.Group;
  readonly men: SiegeCrowd;
  readonly shots = new SiegeShots();
  readonly marks = new SiegeMarks();
  /** the energy cannon's ball, the light in its mouth and its splash */
  readonly plasmas = new SiegePlasma();
  readonly blasts = new SiegeBlasts();
  readonly builts: SiegeBuilts | null;
  readonly cars: SiegeCars | null;
  readonly shimmers = new SiegeShimmers();
  readonly clouds = new SiegeSmoke(artUrl);
  readonly pulses = new SiegePulses();
  readonly debris = new SiegeDebris();
  readonly supplies: SiegeSupplies | null;
  private flyers = new SiegeFlyers(this.blasts); private weld = 0; private welds = 0; private m4 = new THREE.Matrix4();
  private flags = new Map<number, { f: SiegeFlag; v: FlagView }>();
  private t = 0; private x = 0; private y = 0; private hw = 30; private hh = 20; private spot = { x: 0, y: 0, dx: 1, dy: 0 };
  private floors: string;
  constructor(readonly map: MapPicture, readonly art: SiegeArt) {
    this.scene.background = new THREE.Color("#4a3e34");
    this.light = new SiegeLight(this.scene, 24);
    this.land = pieces(buildMap(map), art.kit);
    this.men = new SiegeCrowd(art.soldier);
    this.builts = art.built ? new SiegeBuilts(art.built, this.blasts) : null;
    if (this.builts) this.scene.add(this.builts.root);
    this.supplies = art.supplies ? new SiegeSupplies(art.supplies) : null; if (this.supplies) this.scene.add(this.supplies.root);
    this.cars = art.car ? new SiegeCars(art.car, this.blasts) : null;
    if (this.cars) {
      const c = this.cars; this.scene.add(c.root); c.steel = (x, z) => this.steel(x, z); c.flame = (x, y, z) => this.shots.flame(x, y, z, 0.15, 1, FLAME);
      c.bays = (map.bases ?? []).flatMap((b) => (b.workshop ? [b.workshop] : [])); this.men.seat = (id, seat, out) => c.seat(id, seat, out);
    }
    if (this.builts) this.builts.onPlate = (x, y, z, dx, dz) => this.debris.drop(x, y, z, dx, dz);
    const m = new SiegeMap(map);
    this.men.solid = (x, y) => { const c = m.at(Math.floor(x), Math.floor(y)); return c !== OPEN && c !== SILL; };
    this.floors = map.floors ? atob(map.floors) : "";
    this.scene.add(this.land, this.men.root, this.shots.root, this.marks.mesh, this.plasmas.root, this.blasts.root, this.clouds.root, this.pulses.root, this.debris.root);
    this.flyers.onBounce = (x, y, z, dx, dz) => { const steel = this.steel(x, z); this.debris.chip(x, y, z, dx, dz, steel); this.blasts.puff(x, y, z, 0.16, steel ? 0.6 : 1.1, 0.4, 0.3, true); };
  }
  /** Everything is made and compiled now, behind the loading screen, the first shot and the first fall included. */
  warm(r: THREE.WebGLRenderer, men = 40): void {
    this.men.warm(men);
    const [x, y] = this.map.places?.[0] ?? [this.map.size / 2, this.map.size / 2];
    for (let i = 0; i < 24; i++) this.men.set(`warm${i}`, { x: x + (i % 12) - 6, y: y + 2 + Math.floor(i / 12) * 2, vx: 0, vy: 0, a: 0, enemy: i % 2 > 0, cls: CLASSES[i % CLASSES.length], gun: GUNS[i % GUNS.length], heal: i === 5 ? "injector" : null, build: i === 3 });
    this.men.set("warmh", { x, y: y + 3, vx: 0, vy: 0, a: 0, enemy: false, cls: "infiltrator", gun: "plasma", hidden: true }); this.shimmer("warm", x, y, 3);
    BUILT_KINDS.forEach((kind, i) => { this.built(`warm${i}`, { kind, x: x + i * 2, y: y + 1, a: 0, enemy: i > 0, done: 1, health: 0.2 }); this.builtFired(`warm${i}`); });
    this.wrecked("warm0", false); this.car("warm", { x, y: y + 2, a: 0, crew: "own", health: 0.1 }); this.carFired("warm");
    this.grenade("warm", x, y, 1); this.grenade("warms", x, y, 1, "smoke"); this.smoke("warm", { x, y, r: 3, age: 2, left: 5 }); this.inSmoke(2); this.pulse("warm3", x, y, 3, 0.2); this.rocket("warm", x, y, 1, 0); this.blast(x, y, 3);
    for (const kind of SUPPLY_KINDS) this.supply(`warm${kind}`, { kind, x: x + 1, y });
    this.flag(1, { state: "planted", x, y });
    this.look(x, y, 1280, 720, 28); this.update(1 / 60);
    for (let i = 0; i < 4; i++) { this.fired("warm0"); this.struck("warm1", 1, 0); this.bounced(x, y, 0, 1); }
    this.threw("warm3"); this.stabbed("warm4"); this.plasma(x, y, 1, 0, 3, "plasma-cannon"); this.burst(x, y, 1, 0, "plasma-cannon"); this.plasma(x, y, 1, 0, 3); this.plasma(x, y, 1, 0, 3, "plasma-rifle"); this.burst(x, y, 1, 0); this.bullet(x, y, 1, 0, 1); this.died("warm2", 1, 0); this.update(1 / 60); r.compile?.(this.scene, this.camera); this.render(r); this.update(1 / 60); this.drawAll(r);
    this.men.clear(); this.shots.clear(); this.marks.clear(); this.plasmas.clear(); this.blasts.clear(); this.flyers.clear(); this.shimmers.clear(); this.clouds.clear(); this.pulses.clear(); this.debris.clear(); this.inSmoke(null); this.supplies?.clear(); this.builts?.clear(); this.cars?.clear(); this.noFlags();
  }

  /** Draws every mesh there is once, the whole map and what nobody has used yet included, with its shadow. What is first drawn
   *  in a match is compiled and sent to the graphics card in that frame: up to 0.1 s on a first visit. Never the first frame:
   *  three.js makes the shadows' shaders again once it has seen the light. */
  private drawAll(r: THREE.WebGLRenderer): void {
    const back: (() => void)[] = [];
    this.scene.traverse((o) => {
      const { visible, castShadow, frustumCulled } = o, m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry | undefined, k = o as THREE.InstancedMesh;
      o.visible = true; back.push(() => { o.visible = visible; });
      if (!m.isMesh) return;
      const n = g!.instanceCount, count = k.count, range = { ...g!.drawRange };
      o.frustumCulled = false; if (m.customDepthMaterial || (o as THREE.BatchedMesh).isBatchedMesh) o.castShadow = true;
      if (g!.isInstancedBufferGeometry && n === 0) g!.instanceCount = 1;
      if (k.isInstancedMesh && !count) k.count = 1;
      if (!range.count) g!.setDrawRange(range.start, 3);
      back.push(() => { o.castShadow = castShadow; o.frustumCulled = frustumCulled; if (g!.isInstancedBufferGeometry) g!.instanceCount = n; if (k.isInstancedMesh) k.count = count; g!.setDrawRange(range.start, range.count); });
    });
    this.render(r); for (const f of back) f();
  }

  soldier(id: string, o: SoldierView): void { this.men.set(id, o); }
  gone(id: string): void { this.men.gone(id); }
  reload(id: string): void { this.men.reload(id); }
  /** he fired: the gun kicks and flashes; a launcher smokes behind him too */
  fired(id: string): void {
    const m = this.men.shot(id);
    if (!m) return;
    const s = this.men.barrel(id)!, g = this.men.gun(id);
    if (isEnergy(g)) { if (!this.clouds.hides(m.x, m.z)) this.shots.flares(m.x, m.y, m.z, s.x, s.z, GUN_ART[g].flash); Object.assign(this.low[this.lows++ % LOWS], { x: m.x, y: m.y, z: m.z, t: this.t }); return; }
    if (!this.clouds.hides(m.x, m.z)) this.shots.blaze(m.x, m.y, m.z, s.x, s.z, GUN_ART[g].flash); // the smoke swallows it
    if (g === "launcher") for (let i = 0; i < 4; i++) this.blasts.puff(m.x - s.x * (1.5 + i * 0.3), m.y, m.z - s.z * (1.5 + i * 0.3), 0.2 + i * 0.05, 0.6, 0.4);
  }
  /** he throws a grenade now (start telling grenade() at once, or THROW_OUT later) */
  threw(id: string, kind: NadeKind = "frag"): void { this.men.threw(id, `grenade-${kind}`); }
  /** one blow with the knife, anybody's: it lands STAB_HIT after this, straight ahead. Tell cut() then */
  stabbed(id: string): void { this.men.stabs(id); }
  /** His blow lands now. `on`: a body (`who`, unless he dies of it: tell died() along the same way, `knife` true), steel, stone or nothing
   *  but air; (x, y): where. An unseen enemy's blow is told of without an `id`. */
  cut(id: string | null, on: "body" | "steel" | "stone" | "miss", x = 0, y = 0, who?: string): void {
    const at = id ? this.men.place(id) : null, b = id ? this.men.barrel(id) : null; if (id) this.men.lands(id, on === "body" ? "body" : on === "miss" ? "miss" : "stop");
    const v = who ? this.men.place(who) : null; let fx = at ? x - at.x : 0, fy = at ? y - at.z : 0; if (v && at) { fx = v.x - at.x; fy = v.z - at.z; } else if (!at && v) { fx = v.x - x; fy = v.z - y; }
    if (!fx && !fy && b) { fx = b.x; fy = b.z; } const l = Math.hypot(fx, fy) || 1, dx = fy / l, dy = -fx / l; // from his right to his left
    if (who) this.men.cut(who, dx + (fx / l) * 0.5, dy + (fy / l) * 0.5);
    if (on === "miss" || !this.sees(x, y)) return;
    if (on === "steel") { this.shots.spray(x, SHOT_Y, y, dx - fx / l, dy - fy / l, "spark"); return; }
    if (on === "body") this.shots.spray(x, SHOT_Y, y, dx, dy, "cloth");
    for (let i = 0; i < 2; i++) this.blasts.puff(x + dx * 0.14 * i, SHOT_Y, y + dy * 0.14 * i, on === "stone" ? 0.17 : 0.26 + i * 0.08, 1.35, on === "stone" ? 0.6 : 0.7, 0.24, true);
  }
  /** a plasma shot in the air now: its point at (x, y), flying along (dx, dy), `run` metres from the muzzle. `gun`: whose;
   *  the sniper's is a long lance, the rifle's and the carbine's a plump drop */
  plasma(x: number, y: number, dx: number, dy: number, run: number, gun: EnergyGun = "plasma"): void {
    if (!this.sees(x, y, 6)) return;
    const p = this.lane(x, y, dx, dy, run); if (gun === "plasma-cannon") { this.plasmas.ball(p.x, p.y, p.z, dx, dy, run); return; }
    if (gun === "plasma") this.shots.bolt(p.x, p.y, p.z, dx, dy, run); else this.shots.drop(p.x, p.y, p.z, dx, dy, run, gun);
  }
  /** where a shot is drawn: out of the muzzle as it is drawn, of a man on one knee or a gun on a roof, and after a few metres on its real line */
  private lane(x: number, y: number, dx: number, dy: number, run: number): { x: number; y: number; z: number } {
    const o = this.laneAt; o.x = x; o.y = SHOT_Y; o.z = y; if (run > 4) return o;
    const l = Math.hypot(dx, dy) || 1, k = Math.min(1, run / 4), x0 = x - (dx / l) * run, y0 = y - (dy / l) * run, low = this.muzzle(x0, y0);
    if (!low) return o;
    const ux = dx / l, uy = dy / l, side = ((low.x - x0) * -uy + (low.z - y0) * ux) * (1 - k);
    o.x = x - uy * side; o.y = low.y + (SHOT_Y - low.y) * k; o.z = y + ux * side; return o;
  }
  private laneAt = { x: 0, y: 0, z: 0 };
  /** the muzzle of a shot fired just now nearest to where this one came from */
  private muzzle(x: number, y: number): { x: number; y: number; z: number } | null { let b: { x: number; y: number; z: number } | null = null, d = 1.6; for (const q of this.low) { const e = Math.hypot(q.x - x, q.z - y); if (this.t - q.t < 0.5 && e < d) { b = q; d = e; } } return b; }
  private low: { x: number; y: number; z: number; t: number }[] = Array.from({ length: LOWS }, () => ({ x: 0, y: 0, z: 0, t: -9 })); private lows = 0;
  /** a plasma shot that flew along (dx, dy) ended at (x, y), in somebody or on a wall (which it burns a little). The cannon's
   *  ball runs out flat over the floor to the `r` metres it hurts, as far as no wall stands in its way */
  burst(x: number, y: number, dx: number, dy: number, gun: EnergyGun = "plasma", r = CANNON_R): void {
    if (!this.sees(x, y, gun === "plasma-cannon" ? r + 1 : 2)) return;
    if (gun === "plasma-cannon") {
      const l = Math.hypot(dx, dy) || 1, ox = x - (dx / l) * 0.2, oy = y - (dy / l) * 0.2, way = (a: number, b: number, max: number) => this.open(ox, oy, a, b, max), steel = this.steel(ox, oy);
      this.plasmas.splash(ox, oy, r, way, steel); this.marks.scorch(ox, oy, r * (steel ? 0.4 : 0.48), way); this.men.jolt(ox, oy, r); this.builts?.shake(ox, oy, r, way); this.cars?.shake(ox, oy, r);
      const n = this.map.size, row = Math.floor(y - 0.1); if (dy < 0 && this.solid(row * n + Math.floor(x))) for (let i = -2; i <= 2; i++) if (this.solid(row * n + Math.floor(x + i * 0.3))) { this.marks.burn(x + i * 0.3, row + 1, SHOT_Y + (i % 2 ? -0.35 : 0.1), 0.42 - Math.abs(i) * 0.08); }
      if (dy < 0 && this.solid(row * n + Math.floor(x))) this.plasmas.splash(x, row + 1.12, 1.4, (a, b, max) => Math.min(max, b < -0.01 ? 1.2 / -b : b > 0.01 ? WALL_UP / b : max, Math.abs(a) > 0.01 ? this.face(x, row, Math.sign(a), max) / Math.abs(a) : max), steel, SHOT_Y);
      return;
    }
    this.shots.flares(x, SHOT_Y, y, -dx, -dy, SPLASH[gun]);
    const up = Math.floor(y - 0.1) * this.map.size + Math.floor(x); // a face that looks south, just north of here
    if (dy < 0 && this.solid(up)) this.marks.burn(x, Math.floor(y - 0.1) + 1, SHOT_Y, SPLASH[gun] * 0.3);
  }
  /** What there is to see of an invisible enemy close by: the floor bends at about (x, y), in one of three strengths, until
   *  it hasn't been told of for a moment. `id`: the row's own number; nothing here says who, what or whose he is. */
  shimmer(id: string, x: number, y: number, strength: 1 | 2 | 3): void { this.shimmers.set(id, x, y, strength); }
  /** his row is gone: it fades at once */
  unshimmer(id: string): void { this.shimmers.gone(id); }
  /** a grenade this frame: its place and how high over the floor it is, metres. `id`: the same one each frame */
  grenade(id: string, x: number, y: number, height: number, kind: NadeKind = "frag"): void { if (this.sees(x, y)) this.men.flyer(`grenade-${kind}`, this.flyers.grenade(id, x, Math.max(0, height), y, this.m4, `grenade-${kind}`)); }
  /** A smoke grenade's cloud, every frame while it hurts and hides: `r` its radius now, `left` seconds until it ends. Not
   *  told of any more: it is over, and what is left of it (rags for a second, the spent can for five) ends by itself. */
  smoke(id: string, v: { x: number; y: number; r: number; age: number; left: number }): void { if (this.sees(v.x, v.y, v.r + 2)) this.clouds.set(id, { x: v.x, z: v.y, r: v.r, age: v.age, left: v.left }, (dx, dy, max) => this.open(v.x, v.y, dx, dy, max)); }
  /** your own soldier stands in one: how far he sees, metres, each frame; null while he doesn't */
  inSmoke(sight: number | null): void { this.sight = sight; }
  private sight: number | null = null;
  /** soldier `id` presses his pulse at (x, y): it reaches `r` metres from there, walls stop it, and it works for `seconds` */
  pulse(id: string, x: number, y: number, r: number, seconds = 0.2): void {
    this.men.pulses(id); if (!this.sees(x, y, r + 1)) return;
    const way = (dx: number, dy: number, max: number) => this.open(x, y, dx, dy, max), steel = (a: number, b: number) => this.steel(a, b);
    this.pulses.pulse(x, y, r, seconds, way, steel); this.debris.blow(x, y, r, steel, way); this.clouds.push(x, y, r); this.men.jolt(x, y, r, id);
  }
  /** a pulse threw this another way, along (dx, dy) now: tell it on from here as before */
  flung(kind: "bullet" | "plasma" | "rocket" | NadeKind, x: number, y: number, dx: number, dy: number): void {
    if (!this.sees(x, y)) return;
    const up = kind === "bullet" || kind === "plasma" || kind === "rocket" ? SHOT_Y : 0.4; if (kind !== "bullet" && kind !== "plasma") this.flyers.flung(x, y);
    for (let i = 0; i < 2; i++) this.blasts.puff(x - dx * 0.12 * i, up, y - dy * 0.12 * i, 0.2 - i * 0.05, this.steel(x, y) ? 0.66 : 1.15, 0.5, 0.25, true);
  }
  /** a rocket this frame: its nose at (x, y), flying along (dx, dy) */
  rocket(id: string, x: number, y: number, dx: number, dy: number): void {
    if (!this.sees(x, y)) return;
    const l = Math.hypot(dx, dy) || 1;
    this.men.flyer("rocket", this.flyers.rocket(id, x, SHOT_Y, y, dx, dy, this.m4)); this.shots.flame(x - (dx / l) * 0.88, SHOT_Y, y - (dy / l) * 0.88, dx, dy);
  }
  /** a turret or a barricade: how far it is built, how whole it is, whose, and where it points */
  supply(id: string, v: SupplyView): void { this.supplies?.set(id, v); }
  /** somebody at (x, y) picks it up */
  supplyTaken(id: string, x: number, y: number): void { this.supplies?.take(id, x, y); }
  unsupply(id: string): void { this.supplies?.gone(id); }
  built(id: string, v: BuiltView): void { this.builts?.set(id, v); }
  /** out of sight, or packed up: nothing is left of it */
  unbuilt(id: string): void { this.builts?.gone(id); }
  /** a turret fires along the `a` it was last told of: the barrel jumps and flashes, or a rocket leaves its tube (tell rocket() from then on) */
  builtFired(id: string): void {
    const m = this.builts?.fired(id);
    if (!m) return;
    this.shots.blaze(m.x, m.y, m.z, m.dx, m.dz, m.rocket ? 1.3 : 1.1);
    if (m.rocket) for (let i = 0; i < 3; i++) this.blasts.puff(m.x - m.dx * (1.1 + i * 0.3), m.y, m.z - m.dz * (1.1 + i * 0.3), 0.2 + i * 0.05, 0.6, 0.4);
  }
  /** it is destroyed (one blast, for the eye only), or falls apart by itself (`loud` false): a dark wreck for six seconds */
  wrecked(id: string, loud = true): void {
    const p = this.builts?.wreck(id);
    if (!p || !this.sees(p.x, p.z)) return;
    if (loud) { const way = (dx: number, dy: number, max: number) => this.open(p.x, p.z, dx, dy, max); this.blasts.blast(p.x, p.z, WRECK_R, way, 0.09, this.ground(p.x, p.z)); this.debris.drop(p.x, 0.8, p.z, 1, 0); this.debris.drop(p.x, 0.8, p.z, -1, 0); this.marks.scorch(p.x, p.z, WRECK_R * 0.8, way); }
    else for (let i = 0; i < 4; i++) this.blasts.puff(p.x + (i - 1.5) * 0.25, 0.2, p.z, 0.3, 0.3, 0.3, 0.7);
  }
  /** An armoured car, finished or not: where it and its gun point, how far it is built and paid, how whole it is, whose
   *  people sit in it. Its weight, wheels, dust and smoke follow from how it moves. */
  car(id: string, v: CarView): void { this.cars?.set(id, v); }
  /** out of sight, or taken away */
  uncar(id: string): void { this.cars?.gone(id); }
  /** its gun fires along the `gun` it was last told of: tell bullet() from then on */
  carFired(id: string): void { const m = this.cars?.fired(id); if (!m) return; this.shots.blaze(m.x, m.y, m.z, m.dx, m.dz, 1.45); Object.assign(this.low[this.lows++ % LOWS], { x: m.x, y: m.y, z: m.z, t: this.t }); }
  /** something flying along (dx, dy) hits it at (x, y): sparks, and it rocks; `hard` 1 for a bullet, 10 for a rocket */
  carHit(id: string, x: number, y: number, dx: number, dy: number, hard = 1): void { this.cars?.hit(id, dx, dy, hard); if (this.sees(x, y)) this.shots.spray(x, SHOT_Y, y, -dx, -dy, "spark"); }
  /** it blows up: one blast for the eye, its gun and a wheel thrown off, a dark wreck for six seconds */
  carWrecked(id: string): void {
    const p = this.cars?.wreck(id);
    if (!p || !this.sees(p.x, p.z, 4)) return;
    for (let i = 0; i < 7; i++) this.shots.blaze(p.x + Math.cos(i * 2.4) * 0.7, 1.4, p.z + Math.sin(i * 2.4) * 0.7, Math.cos(i * 0.9), Math.sin(i * 0.9), 3.2); // it goes up from inside
    const way = (dx: number, dy: number, max: number) => this.open(p.x, p.z, dx, dy, max); this.blasts.blast(p.x, p.z, CAR_WRECK_R, way, 0.09, this.ground(p.x, p.z)); this.blasts.blast(p.x, p.z, CAR_WRECK_R * OVER_HULL, way, HULL_TOP, "nothing"); this.shots.splinters(p.x, p.z, CAR_WRECK_R, way); this.marks.scorch(p.x, p.z, CAR_WRECK_R * 0.8, way);
  }
  /** something went off at (x, y) and hurt everybody within `r` metres whom no wall covers */
  blast(x: number, y: number, r: number): void {
    if (!this.sees(x, y, r + 1)) return;
    const way = (dx: number, dy: number, max: number) => this.open(x, y, dx, dy, max), steel = this.steel(x, y);
    this.blasts.blast(x, y, r, way, 0.09, steel ? "steel" : "earth"); this.shots.splinters(x, y, r, way); this.marks.scorch(x, y, r * SCORCHED, way); this.debris.burst(x, y, r, steel, way);
    if (steel) for (let i = 0; i < 3; i++) this.shots.spray(x, 0.2, y, Math.cos(i * 2.1 + x), Math.sin(i * 2.1 + x), "spark");
    this.builts?.shake(x, y, r, way); this.cars?.shake(x, y, r); this.men.jolt(x, y, r); Object.assign(this.last[this.lasts++ % this.last.length], { x, y, r, t: this.t });
  }
  private last = Array.from({ length: 4 }, () => ({ x: 0, y: 0, r: 0, t: -9 })); private lasts = 0;
  /** what lies on the floor there, for the dust a blast drives out */
  private ground(x: number, y: number): "steel" | "earth" { return this.steel(x, y) ? "steel" : "earth"; }
  /** metres the face of a wall that looks south goes on to one side of x */
  private face(x: number, row: number, way: number, max: number): number { const n = this.map.size; for (let d = 0; d < max; d += 0.1) { const c = Math.floor(x + way * d); if (!this.solid(row * n + c) || this.solid((row + 1) * n + c)) return d; } return max; }
  /** metres from (x, y) along (dx, dy) to the first wall, at most `max` */
  private open(x: number, y: number, dx: number, dy: number, max: number): number {
    const n = this.map.size;
    for (let d = 0.1; d < max; d += 0.1) { const a = Math.floor(x + dx * d), b = Math.floor(y + dy * d); if (a < 0 || b < 0 || a >= n || b >= n || this.solid(b * n + a)) return d; }
    return max;
  }
  /** a shot in the air now: its front at (x, y), flying along (dx, dy); metres since the muzzle or its last bounce */
  bullet(x: number, y: number, dx: number, dy: number, run: number, bounces = 0): void { if (!this.sees(x, y)) return; const p = bounces ? null : this.lane(x, y, dx, dy, run); this.shots.put(p ? p.x : x, p ? p.y : SHOT_Y, p ? p.z : y, dx, dy, run, bounces); }
  /** a shot met steel or stone at (x, y) and flies on along (dx, dy); (0, 0) when it ended there */
  bounced(x: number, y: number, dx: number, dy: number): void {
    if (!this.sees(x, y)) return;
    this.shots.spray(x, SHOT_Y, y, dx, dy || 1, "spark");
    const n = this.map.size, up = Math.floor(y - 0.05) * n + Math.floor(x); // a face that looks south: solid just north of here
    if (dy > 0 && this.solid(up)) this.marks.chip(x, Math.floor(y - 0.05) + 1, SHOT_Y);
  }
  /** hit by a shot flying along (dx, dy) */
  struck(id: string, dx: number, dy: number): void { const p = this.men.place(id); if (!p) return; this.men.hit(id, dx, dy); const l = Math.hypot(dx, dy) || 1; this.shots.spray(p.x - (dx / l) * 0.2, SHOT_Y, p.z - (dy / l) * 0.2, dx, dy, "blood"); }
  /** he falls the way the shot flew; or, when something went off beside him just now, away from that */
  died(id: string, dx: number, dy: number, knife = false): void {
    const at = this.men.place(id); if (at) for (const b of this.last) { const a = at.x - b.x, c = at.z - b.y; if (this.t - b.t < THROWN_S && Math.hypot(a, c) < b.r + 0.5 && Math.hypot(a, c) > 0.1) { dx = a; dy = c; } }
    const p = this.men.die(id, dx, dy, knife); if (p && this.sees(p.x, p.y)) { const l = Math.hypot(dx, dy) || 1; if (!knife) this.shots.spray(p.x - (dx / l) * 0.2, SHOT_Y, p.y - (dy / l) * 0.2, dx, dy, "blood"); this.marks.stain(p.toX, p.toY, dx, dy, knife ? Math.max(0.6, p.lands) : p.lands); } }
  flag(n: number, v: FlagView): void { let q = this.flags.get(n); if (!q) { q = { f: new SiegeFlag(this.art.kit, n), v }; this.flags.set(n, q); this.scene.add(q.f.root); } q.v = v; }
  noFlags(): void { for (const q of this.flags.values()) q.f.dispose(); this.flags.clear(); }

  /** the camera over (x, y) for a view of w by h pixels at `px` pixels a metre (28 at 1280 x 720, 49 at 1920 x 1080) */
  look(x: number, y: number, w: number, h: number, px: number): void {
    this.x = x; this.y = y; this.hw = w / px / 2; this.hh = h / px / 2 / Math.sin(CAMERA_DOWN);
    this.builts?.view(x, y, this.hw, this.hh); this.cars?.view(x, y, this.hw, this.hh); this.light.follow(x, y); aimCamera(this.camera, x, y, w, h, px); this.men.view(x, y, this.hw, this.hh);
  }
  /** the map's place under a point of the view (0..1 from its top left), at the height shots fly */
  under(u: number, v: number, out: { x: number; y: number }, height = SHOT_Y): void {
    out.x = this.x + (u - 0.5) * 2 * this.hw; out.y = this.y + (v - 0.5) * 2 * this.hh + (height - 0.9) / Math.tan(CAMERA_DOWN);
  }
  sees(x: number, y: number, more = 2): boolean { return Math.abs(x - this.x) < this.hw + more && Math.abs(y - this.y) < this.hh + more; }
  /** a footstep here rings on steel (false: dirt) */
  steel(x: number, y: number): boolean { const i = Math.floor(y) * this.map.size + Math.floor(x); return !!this.floors && ((this.floors.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3) > 0; }
  private cells = "";
  private solid(i: number): boolean { this.cells ||= atob(this.map.cells); return ((this.cells.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3) === 1; }

  update(dt: number): void {
    this.t += dt;
    this.builts?.update(dt); this.cars?.update(dt); this.supplies?.update(dt);
    const cars = this.cars?.count ?? 0; this.men.full = Math.max(cars > 3 ? 1 : cars > 2 ? 2 : cars ? 3 : 5, NEAR_MEN - Math.floor((this.builts?.count ?? 0) / 2.8 + cars * 1.3)); // one budget for all
    this.clouds.sight(this.sight === null ? null : { x: this.x, z: this.y, r: this.sight }); this.clouds.eachCan((x, z, turn) => this.men.flyer("grenade-smoke", this.m4.compose(CAN.p.set(x, 0.11, z), CAN.q.setFromEuler(CAN.e.set(Math.PI / 2, 0, turn)), CAN.s)));
    this.shimmers.update(dt); this.men.update(dt); this.men.eachCharge((k, m, w, spent) => this.plasmas.mouth(m.x, m.y, m.z, w.x, w.z, k, spent)); this.plasmas.update(dt); this.sparks(dt); this.shots.update(dt); this.marks.update(dt); this.blasts.update(dt); this.flyers.update(dt); this.clouds.update(dt); this.pulses.update(dt); this.debris.update(dt);
    for (const q of this.flags.values()) {
      const { f, v } = q, s = this.spot, on = v.state === "carried" ? !!v.by && this.men.back(v.by, s) : this.sees(v.x, v.y, 4);
      f.root.visible = on;
      if (!on) continue;
      if (v.state === "carried") {
        let i = 0, k = 0;
        for (const o of this.flags.values()) if (o.v.state === "carried" && o.v.by === v.by) { k++; if (o.f.n < f.n) i++; }
        f.update("carried", s.x, 0.98, s.y, s.dx, s.dy, this.t, dt, i, k);
      }
      else f.update(v.state, v.x, v.state === "planted" ? 0.2 : 0, v.y, 1, 0.25, this.t, dt);
    }
  }
  /** where an engineer works: small flickers and sparks at the tip of his tool, a dozen times a second */
  private sparks(dt: number): void {
    if ((this.weld -= dt) > 0) return;
    this.weld = 0.045 + ((this.welds * 7) % 5) * 0.018; this.welds++;
    this.men.eachWelder(this.spark);
  }
  private spark = (p: THREE.Vector3, d: THREE.Vector3): void => {
    const n = this.welds % 4; this.shots.blaze(p.x, p.y, p.z, d.x + (n - 1.5) * 0.5, d.z, 0.3);
    if (n !== 2) this.shots.spray(p.x, p.y, p.z, -d.x + (n - 1) * 0.8, -d.z, "spark");
  };
  render(r: THREE.WebGLRenderer): void { r.render(this.scene, this.camera); }
  dispose(): void { this.noFlags(); this.shimmers.clear(); this.men.dispose(); this.supplies?.dispose(); this.builts?.dispose(); this.cars?.dispose(); this.shots.dispose(); this.marks.dispose(); this.plasmas.dispose(); this.blasts.dispose(); this.clouds.dispose(); this.pulses.dispose(); this.debris.dispose(); for (const o of this.land.children) (o as THREE.Mesh).geometry.dispose(); this.light.sun.shadow.map?.dispose(); this.scene.clear(); }
}

/** The ground is seen at two sizes and turns at once, so nobody sees its ten-metre tile come round again. */
export function breakUp(m: THREE.Material): void {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `#ifdef USE_MAP
  vec2 gA = vMapUv, gB = mat2(.78, .62, -.62, .78) * vMapUv * .63 + .37;
  float gW = clamp(.5 + .55 * sin(vMapUv.x * 2.9 + 1.3 * sin(vMapUv.y * 1.7)) * sin(vMapUv.y * 2.3 + 1.1 * sin(vMapUv.x * 1.9)), .22, .78);
  vec3 gC = mix(texture2D(map, gA).rgb, texture2D(map, gB).rgb, gW), gS = mix(textureLod(map, gA, 5.).rgb, textureLod(map, gB, 5.).rgb, gW), gM = textureLod(map, gA, 12.).rgb;
  diffuseColor.rgb *= gC * mix(vec3(1.), gM / max(gS, vec3(.01)), .6); // its own big dark blots mostly taken out
#endif`);
  };
  m.customProgramCacheKey = () => "siege-ground";
}
