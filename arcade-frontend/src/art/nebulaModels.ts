// Nexin Nebula's models on screen (docs/art/nexin-nebula.md): the Scout and the station, built by tools/nebula from our
// own meshes. World px, x right, y down the map; three.js y is height above the map. Positions given to `place` are
// relative to the camera (the shortest way round the map), so numbers stay small everywhere.
import { AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, InstancedMesh, Matrix4, Mesh, OrthographicCamera, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, BackSide, DoubleSide, type Texture, type WebGLRenderer } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { artUrl } from "../artVersion";
import { loadSheet, nebulaMaterial, setTeam, teamColor, type NebulaMaterial, type SheetMaps, breakInto, PIECES, SCOUT_PIECES } from "./nebulaMaterial";
import type { NebulaFx } from "./nebulaFx";
import { HULLS, HULL_WRECK_S, HullModel, HullWreck, isHull, type FleetModels, type HullId } from "./nebulaHulls";

/** Station sizes (Balance v1; tools/nebula/station.py builds to them). */
export const STATION = { deckR: 160, armTip: 240, armW: 46, gunAt: 217, orbR: 44 } as const;
export const ARM_ANGLES = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4] as const;
/** How long a broken-off arm tumbles and burns (s), and how long a wreck does. */
export const ARM_SPLIT_S = 1.05, ARM_OFF_S = 2.5, WRECK_S = 1.2;
const HINGE_R = STATION.orbR + 11;
/** The view: 800,000 px² of world on every screen shape. */
export const VIEW_AREA = 800_000;
export const MAX_ASPECT = 3, MIN_ASPECT = 1;
export function viewSize(w: number, h: number) {
  const a = Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, w / Math.max(1, h)));
  return { w: Math.sqrt(VIEW_AREA * a), h: Math.sqrt(VIEW_AREA / a) };
}

export interface Mount { x: number; y: number; z: number; a: number }
export interface Glb { geo: Record<string, BufferGeometry>; at: Record<string, [number, number, number]>; mounts: Record<string, Mount> }
/** The files hold 16-bit positions and mostly no UVs (tools/nebula/slim.py): a texture is a top view, so u and v follow from x and z. */
function unpack(g: BufferGeometry, scale: number): BufferGeometry {
  const p = g.attributes.position, own = g.attributes.uv, uv = g.userData.uv as number[];
  const at = new Float32Array(p.count * 3), to = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * scale, z = p.getZ(i) * scale; at.set([x, p.getY(i) * scale, z], i * 3);
    to.set(own ? [own.getX(i), own.getY(i)] : [uv[0] * x + uv[1] * z + uv[2], uv[3] * x + uv[4] * z + uv[5]], i * 2);
  }
  const out = new BufferGeometry(); out.setIndex(g.index); out.setAttribute("position", new BufferAttribute(at, 3)); out.setAttribute("uv", new BufferAttribute(to, 2)); return out;
}
async function loadGlb(url: string): Promise<Glb> {
  const g = await new GLTFLoader().loadAsync(url), out: Glb = { geo: {}, at: {}, mounts: {} };
  for (const o of g.scene.children) {
    const mesh = o as Mesh;
    if (mesh.isMesh) { out.geo[o.name] = unpack(mesh.geometry, o.scale.x); out.at[o.name] = [o.position.x, o.position.y, o.position.z]; }
    else out.mounts[o.name] = { x: o.position.x, y: o.position.z, z: o.position.y, a: -2 * Math.atan2(o.quaternion.y, o.quaternion.w) };
  }
  return out;
}

/** What a ship carries: the step of each part (0 = none .. 3), and which gun ("base", or the upgraded one's id); `cls` = the
 *  hull, a Scout when left out. */
export interface Loadout { engine: number; shield: number; bot: number; gun: "base" | "needle" | "focus" | "rail" | "charged" | "remote" | "shock"; cls?: "scout" | HullId }
/** The hulls whose art is finished. One that isn't here is never sold, shown or drawn. */
export const HULL_ART: ReadonlySet<string> = new Set(["scout", ...Object.keys(HULLS)]);
export const BARE: Loadout = { engine: 0, shield: 0, bot: 0, gun: "base" };
export interface NebulaModels { scout: Glb; scoutMaps: SheetMaps; loadout: Glb; loadoutMaps: SheetMaps; kits: Map<string, BufferGeometry>; station: Glb; deckMaps: SheetMaps; partMaps: SheetMaps; dock: Glb; dockMaps: SheetMaps; fleet: FleetModels }
export async function loadModels(): Promise<NebulaModels> {
  const [scout, scoutMaps, loadout, loadoutMaps, station, deckMaps, partMaps, dock, dockMaps, maps, ...big] = await Promise.all([loadGlb(artUrl("/art-textures/nebula/scout.glb")), loadSheet("scout", true), loadGlb(artUrl("/art-textures/nebula/loadout.glb")), loadSheet("loadout", true),
    loadGlb(artUrl("/art-textures/nebula/station.glb")), loadSheet("station_deck", false), loadSheet("station_parts", false), loadGlb(artUrl("/art-textures/nebula/dock.glb")), loadSheet("dock", true), loadSheet("fleet", true), loadGlb(artUrl("/art-textures/nebula/interceptor.glb")), loadGlb(artUrl("/art-textures/nebula/fighter.glb")), loadGlb(artUrl("/art-textures/nebula/gunship.glb")), loadGlb(artUrl("/art-textures/nebula/frigate.glb")), loadGlb(artUrl("/art-textures/nebula/dreadnought.glb"))]);
  return { scout, scoutMaps, loadout, loadoutMaps, kits: new Map(), station, deckMaps, partMaps, dock, dockMaps, fleet: { maps, hulls: { interceptor: big[0], fighter: big[1], gunship: big[2], frigate: big[3], dreadnought: big[4] }, loadout, loadoutMaps, made: new Map() } };
}

/** One cold key light fixed at the upper left of the screen, a violet-blue fill, a thin cool rim from the lower right. */
export function lightScene(scene: Scene, renderer: WebGLRenderer) {
  const key = new DirectionalLight("#f3f6ff", 3.7); key.position.set(-1, 1.55, -0.95);
  scene.add(key, new AmbientLight("#8f93c8", 0.5));
  // what bare steel reflects: a soft white panel at the upper left, violet above, a dim cool strip at the lower right
  const room = new Scene(), sky = new Mesh(new SphereGeometry(10, 48, 24), new ShaderMaterial({ side: BackSide, depthWrite: false,
    vertexShader: "varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 p; void main() { vec3 d = normalize(p);
      vec3 c = mix(vec3(0.020, 0.018, 0.035), vec3(0.16, 0.16, 0.25), smoothstep(-0.2, 1.0, d.y));
      c += vec3(2.6, 2.75, 3.0) * smoothstep(0.80, 0.97, dot(d, normalize(vec3(-1.0, 1.35, -0.95))));
      c += vec3(0.30, 0.42, 0.70) * smoothstep(0.75, 0.98, dot(d, normalize(vec3(1.0, 0.45, 0.95))));
      gl_FragColor = vec4(c, 1.0); }` }));
  room.add(sky);
  const pm = new PMREMGenerator(renderer); const env: Texture = pm.fromScene(room, 0.02).texture; pm.dispose();
  scene.environment = env; scene.environmentIntensity = 0.75;
}

export function topCamera() { const c = new OrthographicCamera(-1, 1, 1, -1, 1, 400); c.position.set(0, 200, 0); c.up.set(0, 0, -1); c.lookAt(0, 0, 0); return c; }

const SHIP_Y = 48; // height ships fly at, above everything on the station
/** Everything bolted on, as one mesh, so a full build costs the same draw call as the bare guns. */
function kit(m: NebulaModels, l: Loadout): BufferGeometry {
  const names = [l.gun === "needle" ? "needles" : "guns", l.engine && `engine_${l.engine}`, l.shield && `shield_${l.shield}`, l.bot === 3 && "cradle"].filter(Boolean) as string[], key = names.join();
  let g = m.kits.get(key); if (!g) m.kits.set(key, g = mergeGeometries(names.map((n) => m.loadout.geo[n]))!);
  return g;
}
/** Length, width and heat of the main plume at each engine step. */
const PLUME = [[24, 9, 1], [31, 11, 1], [38, 13, 1.04], [48, 15, 1.12]] as const;
/** Where the repair bot welds, on the ship (x forward, y right): the plates that get hit. Then home, onto its clamp. */
const WELDS = [[-1.5, 4.6], [6.4, -2.2], [-9.5, -5.6], [2.5, 3.8]] as const, HOME = [-10, 0] as const, WELD_S = 1.6, CRAWL = 11;
export class ScoutModel {
  readonly group = new Group();
  readonly mat: NebulaMaterial; private kitMat: NebulaMaterial;
  private hull: Mesh; private hurt: Mesh; private kit: Mesh; private bot: Mesh; private load: Loadout = { ...BARE };
  private x = 0; private y = 0; private a = 0;
  constructor(private m: NebulaModels, readonly team: number) {
    this.mat = nebulaMaterial(m.scoutMaps); setTeam(this.mat, team); this.kitMat = nebulaMaterial(m.loadoutMaps);
    Object.assign(this.kitMat.u, this.mat.u, { uPane: { value: new Color(0.30, 0.70, 1.0) }, uPower: { value: 1.1 }, uHurt: { value: 0 } }); // its plates scorch with the hull's, but it is never torn open
    [this.hull, this.hurt] = ["hull", "hull_hurt"].map((n) => new Mesh(m.scout.geo[n], this.mat));
    this.kit = new Mesh(kit(m, BARE), this.kitMat); this.bot = new Mesh(m.loadout.geo.bot_1, this.kitMat);
    this.hurt.visible = this.bot.visible = false; this.group.add(this.hull, this.hurt, this.kit, this.bot);
  }
  /** Bolts on what the ship carries now (cheap when nothing changed). */
  fit(l: Loadout) {
    const o = this.load; if (o.engine === l.engine && o.shield === l.shield && o.bot === l.bot && o.gun === l.gun) return;
    this.load = { ...l }; this.kit.geometry = kit(this.m, l); if (l.bot) this.bot.geometry = this.m.loadout.geo[`bot_${l.bot}`]; if (l.bot !== o.bot) { [this.bx, this.by] = HOME; this.ba = 0; }
  }
  /** `order` 0.. = drawing order among stacked ships (your own last), at most 12. */
  place(x: number, y: number, a: number, order = 0) { this.x = x; this.y = y; this.a = a; this.group.position.set(x, SHIP_Y + order * 2.4, y); this.group.rotation.y = -a; }
  /** `hurt`: 1 below two thirds of its hull, 2 below one third. `struck`: a shot the shield stopped, `k` 0..1 through its
   *  0.25 s, from the map direction `a`. */
  look(o: { hurt?: number; flash?: number; shield?: number; t?: number; struck?: { a: number; k: number } | null }) {
    const h = o.hurt ?? 0, u = this.mat.u; this.hurt.visible = h >= 2; this.hull.visible = h < 2; u.uHurt.value = h === 1 ? 1 : 0; this.kitMat.u.uHurt.value = h * 0.5;
    u.uFlash.value = o.flash ?? 0; u.uShield.value = o.shield ?? 0; u.uTime.value = o.t ?? 0; this.bot.visible = this.load.bot > 0;
    const s = o.struck; if (s && s.k < 1) { const a = s.a - this.a; u.uPatch.value.set(Math.cos(a) * 12, Math.sin(a) * 7.5, 1 - s.k, 0); } else u.uPatch.value.z = 0;
  }
  private bx = HOME[0] as number; private by = HOME[1] as number; private ba = 0; private stay = 0; private spot = 0; private last = 0;
  /** The repair bot: while `on` it crawls from one damaged plate to the next and welds; otherwise it walks home and clamps on. */
  mend(fx: NebulaFx, on: boolean, t: number) {
    const dt = Math.min(0.1, Math.max(0, t - this.last)), n = this.load.bot; this.last = t; if (!n) return;
    const [gx, gy] = on ? WELDS[this.spot % WELDS.length] : HOME, dx = gx - this.bx, dy = gy - this.by, d = Math.hypot(dx, dy), walk = d > 0.05; let to = this.ba, sway = 0, lift = 0;
    if (walk) {
      const go = Math.min(d, CRAWL * dt); this.bx += dx / d * go; this.by += dy / d * go; to = Math.atan2(dy, dx); this.stay = 0;
      sway = 0.16 * Math.sin(t * 26); lift = 0.25 * Math.abs(Math.sin(t * 26)); if (!on && d < 3) to = 0;
    } else if (on) { this.stay += dt; sway = 0.05 * Math.sin(t * 17) + 0.03 * Math.sin(t * 41); if (this.stay > WELD_S) { this.spot++; this.stay = 0; } } else to = 0;
    this.ba += Math.atan2(Math.sin(to - this.ba), Math.cos(to - this.ba)) * Math.min(1, dt * 12);
    // it climbs over the spine and the collar, and stands lower out on the plates
    const z = 4.6 + 1.6 * Math.max(0, 1 - Math.abs(this.by) / 4), b = this.ba + sway, near = HOME[0] - this.bx; this.bot.position.set(this.bx, z + lift + (n === 3 && Math.abs(near) < 1 ? 0.5 : 0), this.by); this.bot.rotation.y = -b;
    if (!on || walk || this.stay < 0.15) return;
    const r = 3.4 + 0.7 * n, hx = this.bx + Math.cos(b + 0.3) * r, hy = this.by + Math.sin(b + 0.3) * r, c = Math.cos(this.a), s = Math.sin(this.a); fx.weld(this.x + hx * c - hy * s, this.y + hx * s + hy * c, t, this.team);
  }
  /** A mounting point on the map (relative to the camera). */
  point(name: string, out: { x: number; y: number; a: number }) {
    const p = this.m.scout.mounts[name] ?? this.m.loadout.mounts[name], c = Math.cos(this.a), s = Math.sin(this.a);
    out.x = this.x + p.x * c - p.y * s; out.y = this.y + p.x * s + p.y * c; out.a = this.a + p.a; return out;
  }
  /** The muzzle that fires shot number `n`: two barrels in turn, or the needle gun's four. */
  muzzle(n: number, out: { x: number; y: number; a: number }) { return this.point(this.load.gun === "needle" ? NEEDLES[n & 3] : n & 1 ? "muzzle_l" : "muzzle_r", out); }
  /** The engine catching as the ship leaves its dock, `k` 0..1: a long white-hot burst with a glow on the floor behind it. */
  flare(fx: NebulaFx, k: number, t: number) {
    if (k < 0 || k >= 1) return;
    const e = this.load.engine, q = this.point(e ? `plume_${e}` : "jet_main", this.tmp), f = 1 - k, l = PLUME[e][0];
    fx.jet(q.x, q.y, q.a, l * (1.4 + 2.2 * f), PLUME[e][1] * (1.3 + 1.1 * f), Math.min(1, f * 2), t, 1.25); fx.backwash(q.x + Math.cos(q.a) * 16, q.y + Math.sin(q.a) * 16, q.a, 92, k);
  }
  private tmp = { x: 0, y: 0, a: 0 };
  /** Exhaust from the nozzles on the side opposite the push (px, py: the way you thrust, length 0..1). */
  thrust(fx: NebulaFx, px: number, py: number, t: number) {
    if (px * px + py * py < 0.01) return;
    const e = this.load.engine, [len, wide, heat] = PLUME[e];
    for (const n of JETS) {
      const main = n === "jet_main", q = this.point(main && e ? `plume_${e}` : n, this.tmp), p = Math.max(0, -(Math.cos(q.a) * px + Math.sin(q.a) * py) - 0.25) / 0.75;
      fx.jet(q.x, q.y, q.a, main ? len : 12, main ? wide : 4.6, Math.min(1, p * 1.25), t, main ? heat : 1);
    }
  }
}
/** One of the ships in a match: a Scout or one of the big hulls, whichever its player flies now. Both are made before the match
 *  starts, so changing hulls builds nothing (tech F6). */
export class ShipModel {
  readonly group = new Group(); readonly scout: ScoutModel; readonly hull: HullModel; private now: ScoutModel | HullModel;
  constructor(m: NebulaModels, readonly team: number) { this.scout = new ScoutModel(m, team); this.hull = new HullModel(m.fleet, team); this.now = this.scout; this.hull.group.visible = false; this.group.add(this.scout.group, this.hull.group); }
  /** Its hit radius. */
  get r() { return this.now === this.hull ? HULLS[this.hull.id].r : 15; }
  get big(): HullId | null { return this.now === this.hull ? this.hull.id : null; }
  /** `up` 1: with its better gun (a Scout's gun is named in the loadout). */
  fit(l: Loadout, cls: string | undefined = l.cls, up = l.gun === "base" ? 0 : 1) { const big = isHull(cls); this.now = big ? this.hull : this.scout; this.hull.group.visible = big; this.scout.group.visible = !big; if (big) this.hull.fit(cls, l, up); else this.scout.fit(l); }
  place(x: number, y: number, a: number, order = 0) { this.now.place(x, y, a, order); }
  look(o: Parameters<HullModel["look"]>[0]) { this.now.look(o); }
  mend(fx: NebulaFx, on: boolean, t: number) { this.now.mend(fx, on, t); }
  muzzle(n: number, out: { x: number; y: number; a: number }) { return this.now.muzzle(n, out); }
  /** Its better gun is on. */
  get up() { return this.now === this.hull && this.hull.better; }
  thrust(fx: NebulaFx, px: number, py: number, t: number) { this.now.thrust(fx, px, py, t); }
  flare(fx: NebulaFx, k: number, t: number) { this.now.flare(fx, k, t); }
  /** Its gun went off at `t`: a big one runs back. */
  fire(t: number, n?: number) { if (this.now === this.hull) this.hull.fire(t, n); }
  /** Where the missile it fired last stood in its tube; null: it has no tubes. */
  launched(out: { x: number; y: number; a: number }) { return this.now === this.hull && this.hull.tubes ? this.hull.launched(out) : null; }
  /** What burns on a hull that is torn open. */
  burn(fx: NebulaFx, t: number, seed: number) { if (this.now === this.hull) return this.hull.smoulder(fx, t, seed); const p = this.scout.point("mount_shield_2", TMP); fx.burn(p.x, p.y, 9, t, seed); }
  /** Its shadow on the steel under it. */
  shadow(fx: NebulaFx, x: number, y: number, a: number, strength = 1) { const b = this.big; if (b) fx.big.shadow(b, x, y, a, 13, strength); else fx.shipShadow(x, y, a, 60, 9, strength); }
}
const TMP = { x: 0, y: 0, a: 0 };
/** Whatever breaks up: a Scout or a big hull. */
export class ShipWreck {
  readonly group = new Group(); private scout: WreckModel; private hull: HullWreck;
  constructor(m: NebulaModels) { this.scout = new WreckModel(m); this.hull = new HullWreck(m.fleet); this.group.add(this.scout.group, this.hull.group); }
  /** How long one of this class takes, s. */
  static lasts(cls?: string) { return isHull(cls) ? HULL_WRECK_S : WRECK_S; }
  hide() { this.scout.hide(); this.hull.hide(); }
  draw(fx: NebulaFx, x: number, y: number, a: number, team: number, age: number, seed: number, t: number, cls?: string) {
    this.hide(); if (isHull(cls)) this.hull.draw(fx, cls, x, y, a, team, age, seed, t); else this.scout.draw(fx, x, y, a, team, age, seed, t);
  }
}
const WRECK_MID = 3; // the height a piece turns about
const NEEDLES = ["muzzle_n0", "muzzle_n1", "muzzle_n2", "muzzle_n3"] as const;
/** A Scout breaking up: its own six pieces, one mesh cut in the shader, keep its momentum, spread, turn over, burn and are gone in WRECK_S. */
export class WreckModel {
  readonly group = new Group();
  private mat: NebulaMaterial; private bits: Group[];
  constructor(m: NebulaModels) {
    this.mat = nebulaMaterial(m.scoutMaps); breakInto(this.mat, SCOUT_PIECES, [3.4, 0.36]); this.group.visible = false;
    this.bits = SCOUT_PIECES.map(([x, z], i) => { // each copy shows one piece and turns about that piece's middle
      const own = nebulaMaterial(m.scoutMaps), mine = own.u.uPiece; Object.assign(own.u, this.mat.u, { uPiece: mine }); mine.value = i;
      own.transparent = true; own.side = DoubleSide; own.forceSinglePass = true; // you look into a piece where it is torn
      const bit = new Group(), mesh = new Mesh(m.scout.geo.wreck, own); mesh.position.set(-x, -WRECK_MID, -z); mesh.renderOrder = 6; bit.add(mesh); return bit; // see-through when it fades: after what lies under the ships
    });
    this.group.add(...this.bits);
  }
  hide() { this.group.visible = false; }
  /** The ship died at (x, y) heading `a`, `age` seconds ago (positions already moved on with its momentum). */
  draw(fx: NebulaFx, x: number, y: number, a: number, team: number, age: number, seed: number, t: number) {
    const on = age >= 0 && age < WRECK_S; this.group.visible = on; if (!on) return;
    const k = age / WRECK_S, go = (1 - Math.exp(-2.6 * age)) / 2.6; setTeam(this.mat, team);
    this.group.position.set(x, SHIP_Y - 4, y); this.group.rotation.y = -a;
    this.mat.u.uFlash.value = Math.max(0, 1 - age / 0.12); this.mat.u.uGone.value = Math.max(0, (k - 0.40) / 0.60);
    const c = Math.cos(a), s = Math.sin(a);
    this.bits.forEach((b, i) => {
      const [ax, az] = SCOUT_PIECES[i], h = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453, q = h - Math.floor(h), n = Math.hypot(ax, az) || 1, v = 62 + 78 * q;
      const px = ax + (ax / n) * v * go + (q - 0.5) * 30 * go, pz = az + (az / n) * v * go * 1.25 + (((q * 7) % 1) - 0.5) * 40 * go;
      b.position.set(px, WRECK_MID, pz); b.rotation.set((q - 0.5) * 3.4 * age, (((q * 13) % 1) - 0.5) * 7 * age, (((q * 5) % 1) - 0.5) * 3.0 * age);
      if (i < 4 && k < 0.92) fx.burn(x + px * c - pz * s, y + px * s + pz * c, (15 - i * 1.6) * (1 - 0.75 * k), t, seed + i * 3);
    });
    fx.blast(x, y, 46, age / 0.5, seed); fx.shards(x, y, 34, age / 0.55, seed, null);
  }
}
const JETS = ["jet_main", "jet_left", "jet_right", "jet_nose_l", "jet_nose_r"];

/** `worn`: below two thirds of its health; `hurt`: below one third. */
export type ArmState = "whole" | "worn" | "hurt" | "gone" | "none";
export const armUp = (a: ArmState) => a === "whole" || a === "worn" || a === "hurt";
export interface StationLook {
  team: number;                 // the holder, -1 = nobody
  arms: readonly ArmState[];    // four, on the diagonals from the lower right, clockwise on screen
  orb: "whole" | "worn" | "hurt" | "none";
  open: number;                 // petals 0 closed .. 1 open
  burnt: number;                // 0 clean .. 1 burnt out
  aim: readonly number[];       // where each arm's guns point (map angle)
  out?: readonly number[];      // how far each arm has slid out, 0..1 (1 when left out)
  power?: number;               // the holder's lamps and the windows, 0 off .. 1 (1 when left out)
  rise?: number;                // how far a new holder's orb has come up out of the hollow, 0..1 (1 when left out)
  scar?: number;                // how much of the charring shows, 0..1 (1 when left out)
  flash?: number;
  sweep?: number;               // how far a new holder's light has run out from the well, px (everywhere when left out)
}

/** The orb: a dark glass ball with slow light turning deep inside it, in the holder's colour. */
function orbMaterial() {
  return new ShaderMaterial({ uniforms: { uTeam: { value: new Color() }, uTime: { value: 0 }, uCrack: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: "varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 p; uniform vec3 uTeam; uniform float uTime, uCrack, uFlash;
      float h(vec3 q) { q = fract(q * 0.3183099 + 0.1); q *= 17.0; return fract(q.x * q.y * q.z * (q.x + q.y + q.z)); }
      float n(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fb(vec3 q) { return n(q) * 0.5 + n(q * 2.1 + 3.7) * 0.27 + n(q * 4.3 + 1.3) * 0.15 + n(q * 8.9) * 0.08; }
      vec2 cell(vec2 x) { vec2 i = floor(x), f = fract(x); float a = 9.0, b = 9.0;
        for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec2 g = vec2(float(z), float(y)); vec2 o = vec2(h(vec3(i + g, 1.7)), h(vec3(i + g, 5.1)));
          float d = length(g + o - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return vec2(a, b); }
      void main() {
        vec3 d = normalize(p); float up = d.y, rim = 1.0 - up;
        float t = uTime * 0.10; vec3 q = vec3(d.x * cos(t) - d.z * sin(t), d.y, d.x * sin(t) + d.z * cos(t));
        float w = fb(q * 2.2 + vec3(0.0, uTime * 0.05, 0.0)); float v = fb(q * 3.4 + w * 2.4 + vec3(uTime * 0.04));
        float vein = pow(1.0 - abs(2.0 * v - 1.0), 9.0) * smoothstep(0.25, 0.65, w), deep = smoothstep(0.28, 0.75, w); // thin threads of light, never patches: patches look like land
        vec3 c = uTeam * (0.05 + 0.17 * deep * up + 0.34 * vein * (0.35 + 0.65 * up));
        { // the inner ring: a toothed wheel of light deep in the ball, tilting slowly as it turns
          vec3 ax = normalize(vec3(0.24 * sin(uTime * 0.23), 1.0, 0.24 * cos(uTime * 0.31))); float hgt = dot(d, ax), r = length(d - ax * hgt), an = atan(d.z, d.x) + uTime * 0.35;
          float tooth = smoothstep(0.10, 0.16, abs(fract(an * 2.8648) - 0.5)); c += uTeam * (0.42 * smoothstep(0.045, 0.02, abs(r - 0.60)) * tooth + 0.22 * smoothstep(0.022, 0.008, abs(r - 0.69)));
          c *= 1.0 - 0.45 * smoothstep(0.05, 0.03, abs(r - 0.645)); }
        c += uTeam * 0.20 * pow(rim, 2.2);                                             // light caught in the glass edge
        c *= smoothstep(0.0, 0.30, up) * 0.75 + 0.25;
        vec3 l = normalize(vec3(-1.0, 1.55, -0.95)); float sp = max(0.0, dot(d, normalize(l + vec3(0.0, 1.0, 0.0))));
        c += vec3(0.9, 0.95, 1.0) * (0.55 * pow(sp, 260.0) + 0.10 * pow(sp, 18.0));     // the key light on the glass
        if (uCrack > 0.0) {
          vec2 k = cell(d.xz * 3.1 + n(vec3(d.xz * 6.0, 2.0)) * 0.35); float e = k.y - k.x;
          float r = length(d.xz - vec2(0.25, -0.15)); float on = min(1.0, uCrack * 2.5) * smoothstep(mix(0.42, 1.05, uCrack), mix(0.20, 0.25, uCrack), r); // a few at first, then a web
          if (uCrack > 0.8) c *= 0.55 + 0.45 * step(0.3, h(vec3(floor(uTime * 12.0), 1.0, 3.0))) ; // and its light stutters
          c = mix(c, c * 0.35, on * 0.6 * smoothstep(0.35, 0.0, e));
          c += mix(uTeam, vec3(1.0), 0.65) * on * smoothstep(0.07, 0.0, e) * (0.8 + 0.2 * sin(uTime * 9.0 + r * 9.0));
        }
        c = min(c, vec3(0.62)) + vec3(1.0) * uFlash * 0.6 + (c - min(c, vec3(0.62))) * 0.6;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` });
}

/** Where a worn arm is torn open first (x out from its root, z across; tools/nebula/station.py ARM_HIT), and how wide. */
const HOLE = [21, 14, 16] as const;
export class StationModel {
  readonly group = new Group();
  private deckMat: NebulaMaterial; private parts: NebulaMaterial; private armMats: NebulaMaterial[] = []; private holeMats: NebulaMaterial[] = [];
  private arms: { root: Group; whole: Mesh; hurt: Mesh; stump: Mesh; pod: Group; gun: Mesh; gunHurt: Mesh }[] = [];
  private petals: { pivot: Group; out: Mesh; inn: Mesh }[] = [];
  private orb: Mesh<SphereGeometry, ShaderMaterial>;
  private offs: { root: Group; mat: NebulaMaterial; whole: Mesh; bits: Group[] }[] = [];
  constructor(m: NebulaModels) {
    const g = m.station.geo;
    this.deckMat = nebulaMaterial(m.deckMaps); this.parts = nebulaMaterial(m.partMaps);
    this.group.add(new Mesh(g.deck, this.deckMat));
    for (const a of ARM_ANGLES) {
      const mat = nebulaMaterial(m.partMaps); this.armMats.push(mat);
      const root = new Group(), slide = new Group(), pod = new Group(); root.rotation.y = -a;
      const hole = nebulaMaterial(m.partMaps); this.holeMats.push(hole); // the torn arm, seen through the first hole in the whole one
      const [whole, hurt] = ["arm", "arm_hurt"].map((n) => new Mesh(g[n], n === "arm" ? mat : hole)), stump = new Mesh(g.stump, this.parts);
      const [gun, gunHurt] = ["gun", "gun_hurt"].map((n) => new Mesh(g[n], this.parts));
      pod.position.set(STATION.gunAt - STATION.deckR, 0, 0); pod.add(gun, gunHurt); slide.add(whole, hurt, pod); slide.name = "slide";
      root.position.set(Math.cos(a) * STATION.deckR, 0, Math.sin(a) * STATION.deckR); root.add(slide, stump);
      this.group.add(root); this.arms.push({ root: slide, whole, hurt, stump, pod, gun, gunHurt });
    }
    for (let i = 0; i < 4; i++) { // the pieces that break away: the arm outside its torn root, with the pod's lamps dead
      const mat = nebulaMaterial(m.partMaps), root = new Group(), whole = new Mesh(g.arm_off, mat); mat.transparent = true; root.visible = false;
      const bits = PIECES.map(([px, pz], n) => { // the same arm again, each showing one piece of it, turning about that piece's middle
        const own = nebulaMaterial(m.partMaps); own.transparent = true; const mine = own.u.uPiece; Object.assign(own.u, mat.u, { uPiece: mine }); mine.value = n;
        const bit = new Group(), mesh = new Mesh(g.arm_off, own); mesh.position.set(-px, -8, -pz); mesh.renderOrder = 4; bit.add(mesh); bit.visible = false; return bit;
      });
      whole.renderOrder = 4; root.add(whole, ...bits); this.group.add(root); this.offs.push({ root, mat, whole, bits });
    }
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, side = new Group(), pivot = new Group(), out = new Mesh(g.petal, this.parts), inn = new Mesh(g.petal_in, this.parts);
      side.rotation.y = -a; side.position.set(Math.cos(a) * HINGE_R, 21, Math.sin(a) * HINGE_R);
      inn.rotation.z = Math.PI; inn.position.y = -0.2; // modelled face up: turned over about the hinge it is the lid's underside
      pivot.add(out, inn); side.add(pivot); this.group.add(side); this.petals.push({ pivot, out, inn });
    }
    this.orb = new Mesh(new SphereGeometry(STATION.orbR, 64, 20, 0, Math.PI * 2, 0, Math.PI / 2), orbMaterial());
    this.orb.scale.y = 0.34; this.orb.position.y = 6; this.group.add(this.orb);
  }
  place(x: number, y: number) { this.group.position.set(x, 0, y); }
  /** An arm that broke off, `age` seconds ago: it swings out from its root, turns over slowly and burns
   *  black; at ARM_SPLIT_S it comes apart, and the pieces fade in their smoke by ARM_OFF_S. A negative or later age hides
   *  it. The middles of its pieces (from the station's) go to `out`. */
  breakOff(i: number, age: number, team: number, out?: { x: number; y: number }[]) {
    const { root, mat, whole, bits } = this.offs[i]; root.visible = age >= 0 && age < ARM_OFF_S; if (!root.visible) return;
    const a = ARM_ANGLES[i], k = age / ARM_OFF_S, way = 78 * age - 9 * age * age, turnTo = a + (i % 2 ? -1 : 1) * (0.16 * age + 0.30 * age * age), r = STATION.deckR + way * 0.75;
    // the mesh turns about its own middle, 42 px out from the root
    const mx = Math.cos(a) * (r + 42) - Math.sin(a) * 10 * age, my = Math.sin(a) * (r + 42) + Math.cos(a) * 10 * age;
    root.position.set(mx - Math.cos(turnTo) * 42, 6, my - Math.sin(turnTo) * 42); root.rotation.set(0, -turnTo, 0); root.rotateX((i % 2 ? 1 : -1) * 0.42 * age); root.scale.setScalar(1 - 0.10 * k);
    setTeam(mat, team); mat.u.uLamp.value = age < 0.3 ? 0.5 * (Math.sin(age * 90) > 0 ? 1 : 0.2) : 0; mat.u.uGone.value = Math.max(0, (age - 0.55) / (ARM_OFF_S - 0.55)); mat.u.uFlash.value = Math.max(0, 0.5 - age * 6);
    const apart = Math.max(0, age - ARM_SPLIT_S), go = (1 - Math.exp(-1.6 * apart)) / 1.6, c = Math.cos(turnTo), s = Math.sin(turnTo); whole.visible = apart <= 0;
    bits.forEach((b, n) => {
      const [px, pz] = PIECES[n], x = px + (px - 44) * 0.9 * go + (n % 2 ? 5 : -4) * go, z = pz + pz * 2.4 * go;
      b.visible = apart > 0; b.position.set(x, 8, z); b.rotation.set((n % 2 ? 0.5 : -0.6) * go, [0.9, -1.2, 1.1, -0.8][n] * go, (n > 1 ? -0.5 : 0.4) * go);
      if (out) { out[n].x = root.position.x + x * c - z * s; out[n].y = root.position.z + x * s + z * c; }
    });
  }
  /** Whether a point (from the station's middle) is over the deck or an arm: ships there drop a shadow. */
  static covers(dx: number, dy: number, arms: readonly ArmState[]) {
    if (dx * dx + dy * dy < STATION.deckR ** 2) return true;
    for (let i = 0; i < 4; i++) {
      if (!armUp(arms[i])) continue;
      const c = Math.cos(ARM_ANGLES[i]), s = Math.sin(ARM_ANGLES[i]), u = Math.min(STATION.gunAt, Math.max(STATION.deckR, dx * c + dy * s));
      if ((dx - c * u) ** 2 + (dy - s * u) ** 2 < (STATION.armW / 2) ** 2) return true;
    }
    return false;
  }
  look(s: StationLook, t: number) {
    const held = s.team >= 0 && (s.burnt < 0.5 || s.scar !== undefined), on = s.power ?? 1, lamp = held ? 0.9 * on : s.burnt > 0 ? 0 : 0.10, power = held ? on : 0;
    const weak = s.orb === "hurt" ? 1 : s.orb === "worn" ? 0.35 : 0;
    for (const m of [this.deckMat, this.parts, ...this.armMats, ...this.holeMats]) {
      setTeam(m, s.team); m.u.uLamp.value = lamp; m.u.uPower.value = power; m.u.uTime.value = t; m.u.uFlash.value = s.flash ?? 0; m.u.uWeak.value = weak;
    }
    this.deckMat.u.uBurn.value = s.burnt; this.deckMat.u.uScar.value = s.scar ?? 1; this.deckMat.u.uSweep.value = s.sweep ?? 1e4; this.deckMat.u.uCrack.value = s.orb === "hurt" && s.open > 0.5 ? s.rise ?? 1 : 0;
    this.arms.forEach((a, i) => {
      const st = s.arms[i], on = armUp(st), out = s.out?.[i] ?? 1, back = (1 - out) * 82;
      a.root.visible = on && out > 0.01; a.root.position.x = -back; this.armMats[i].u.uClip.value = back > 0 ? back - 12 : -1e4;
      a.whole.visible = st === "whole" || st === "worn"; this.armMats[i].u.uHurt.value = st === "worn" ? 1 : 0; a.hurt.visible = st === "hurt" || st === "worn"; a.root.rotation.y = st === "hurt" ? (i % 2 ? 0.055 : -0.055) : 0; // bent on its root
      const w = st === "worn"; this.armMats[i].u.uHole.value.set(HOLE[0], HOLE[1], HOLE[2], w ? 1 : 0); this.holeMats[i].u.uHole.value.set(HOLE[0], HOLE[1], HOLE[2], w ? -1 : 0); this.holeMats[i].u.uClip.value = this.armMats[i].u.uClip.value;
      a.stump.visible = st === "gone";
      a.pod.visible = back < 40; a.gun.visible = st === "whole" || st === "worn"; a.gunHurt.visible = st === "hurt";
      a.pod.rotation.y = -((s.aim[i] ?? ARM_ANGLES[i]) - ARM_ANGLES[i]);
    });
    for (const p of this.petals) {
      p.pivot.rotation.z = -s.open * (Math.PI - 0.06); const lid = s.orb !== "none" || s.open < 1;
      p.out.visible = lid && s.open < 0.5; p.inn.visible = lid && s.open > 0.45;
    }
    const u = this.orb.material.uniforms;
    const up = Math.max(0.05, s.rise ?? 1); this.orb.scale.set(up, 0.34 * up, up);
    this.orb.visible = s.orb !== "none" && s.open > 0; u.uTeam.value.set(teamColor(s.team)); u.uTime.value = t; u.uCrack.value = s.orb === "hurt" ? 1 : s.orb === "worn" ? 0.4 : 0; u.uFlash.value = s.flash ?? 0;
  }
}

/** Home dock sizes (tools/nebula/dock.py builds to them): the cradle, and the protected ring its eight pylons stand on. */
export const DOCK = { r: 90, ring: 250 } as const;
/** The clamps in every dock's floor: two jaws hold what stands there by its sides, slide off when it launches and close on the
 *  next. One draw call for all docks. */
const SCOUT_HOLD = 9.5; // half the Scout's width where the jaws take it
export class ClampModel {
  readonly mesh: InstancedMesh; private docks: { k: number; a: number; open: number; half: number; mid: number }[]; private m = new Matrix4(); private last = 0;
  constructor(m: NebulaModels, many: number) {
    const mat = nebulaMaterial(m.loadoutMaps); this.mesh = new InstancedMesh(m.loadout.geo.jaw, mat, many * 2); this.mesh.frustumCulled = false;
    this.docks = Array.from({ length: many }, () => ({ k: 0, a: 0, open: -1e9, half: SCOUT_HOLD, mid: -2 }));
  }
  /** Someone launched from dock `i`: the jaws let go. */
  release(i: number, t: number) { this.docks[i].open = t; }
  /** Dock `i` at (x, y) from the camera; `a` = the nose of the ship standing in it, null = nobody; `cls` = its hull: they shut on its sides. */
  place(i: number, x: number, y: number, a: number | null, t: number, cls?: string) {
    const d = this.docks[i], shut = a !== null && t - d.open > 0.7, dt = Math.min(0.1, Math.max(0, t - this.last)); if (a !== null && (d.k <= 0 || shut)) { d.a = a; d.half = isHull(cls) ? HULLS[cls].half + 0.4 : SCOUT_HOLD; d.mid = isHull(cls) ? HULLS[cls].clampX : -2; }
    d.k = Math.min(1, Math.max(0, d.k + (shut ? dt / 0.4 : -dt / 0.25))); const e = d.k * d.k * (3 - 2 * d.k), off = d.half + 9 + 12.5 * (1 - e),  c = Math.cos(d.a), s = Math.sin(d.a);
    for (const side of [0, 1]) { // each jaw points at the ship from its side: down into the floor when open
      const f = side ? 1 : -1, nx = -s * f, ny = c * f; // out from the ship
      this.m.set(-nx, 0, ny, x + nx * off + c * d.mid, 0, 1, 0, 4 + 5 * e, -ny, 0, -nx, y + ny * off + s * d.mid, 0, 0, 0, 1); this.mesh.setMatrixAt(i * 2 + side, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  /** After every dock has been placed. */
  done(t: number) { this.last = t; }
}
/** A team's home dock: the cradle with the emblem plate and the eight shield pylons. One draw call. */
export class DockModel {
  readonly group = new Group();
  private mat: NebulaMaterial;
  constructor(m: NebulaModels, readonly team: number) {
    this.mat = nebulaMaterial(m.dockMaps); setTeam(this.mat, team); this.mat.u.uLamp.value = 0.9; this.mat.u.uPower.value = 1;
    this.group.add(new Mesh(m.dock.geo.dock, this.mat));
  }
  /** `a` = the way from the dock to the station: the cradle's open side. */
  place(x: number, y: number, a: number) { this.group.position.set(x, 0, y); this.group.rotation.y = -a; }
  /** Whether a point (from the dock's middle, which opens towards `a`) is over the cradle: ships there drop a shadow. */
  static covers(dx: number, dy: number, a: number) {
    const r = Math.hypot(dx, dy); if (r < 45) return true;
    return r < DOCK.r && Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - a), Math.cos(Math.atan2(dy, dx) - a))) > 0.95;
  }
}
