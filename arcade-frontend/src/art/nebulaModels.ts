// Nexin Nebula's models on screen (docs/art/nexin-nebula.md): the Scout and the station, built by tools/nebula from our
// own meshes. World px, x right, y down the map; three.js y is height above the map. Positions given to `place` are
// relative to the camera (the shortest way round the map), so numbers stay small everywhere.
import { AmbientLight, Color, DirectionalLight, Group, Mesh, OrthographicCamera, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, BackSide, type BufferGeometry, type Texture, type WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadSheet, nebulaMaterial, setTeam, teamColor, type NebulaMaterial, type SheetMaps, PIECES } from "./nebulaMaterial";
import type { NebulaFx } from "./nebulaFx";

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
interface Glb { geo: Record<string, BufferGeometry>; at: Record<string, [number, number, number]>; mounts: Record<string, Mount> }
async function loadGlb(url: string): Promise<Glb> {
  const g = await new GLTFLoader().loadAsync(url), out: Glb = { geo: {}, at: {}, mounts: {} };
  for (const o of g.scene.children) {
    const mesh = o as Mesh;
    if (mesh.isMesh) { out.geo[o.name] = mesh.geometry; out.at[o.name] = [o.position.x, o.position.y, o.position.z]; }
    else out.mounts[o.name] = { x: o.position.x, y: o.position.z, z: o.position.y, a: -2 * Math.atan2(o.quaternion.y, o.quaternion.w) };
  }
  return out;
}

export interface NebulaModels { scout: Glb; scoutMaps: SheetMaps; station: Glb; deckMaps: SheetMaps; partMaps: SheetMaps; dock: Glb; dockMaps: SheetMaps }
export async function loadModels(): Promise<NebulaModels> {
  const [scout, scoutMaps, station, deckMaps, partMaps, dock, dockMaps] = await Promise.all([loadGlb("/models/nebula/scout.glb"), loadSheet("scout", true),
    loadGlb("/models/nebula/station.glb"), loadSheet("station_deck", false), loadSheet("station_parts", false), loadGlb("/models/nebula/dock.glb"), loadSheet("dock", true)]);
  return { scout, scoutMaps, station, deckMaps, partMaps, dock, dockMaps };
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
export class ScoutModel {
  readonly group = new Group();
  readonly mat: NebulaMaterial;
  private hull: Mesh; private hurt: Mesh; private guns: Mesh;
  private x = 0; private y = 0; private a = 0;
  constructor(private m: NebulaModels, readonly team: number) {
    this.mat = nebulaMaterial(m.scoutMaps); setTeam(this.mat, team);
    [this.hull, this.hurt, this.guns] = ["hull", "hull_hurt", "guns"].map((n) => new Mesh(m.scout.geo[n], this.mat));
    this.hurt.visible = false; this.group.add(this.hull, this.hurt, this.guns);
  }
  /** `order` 0.. = drawing order among stacked ships (your own last). */
  place(x: number, y: number, a: number, order = 0) { this.x = x; this.y = y; this.a = a; this.group.position.set(x, SHIP_Y + order * 0.01, y); this.group.rotation.y = -a; }
  look(o: { hurt?: boolean; flash?: number; shield?: number; t?: number }) {
    this.hurt.visible = !!o.hurt; this.hull.visible = !o.hurt;
    this.mat.u.uFlash.value = o.flash ?? 0; this.mat.u.uShield.value = o.shield ?? 0; this.mat.u.uTime.value = o.t ?? 0;
  }
  /** A mounting point on the map (relative to the camera). */
  point(name: string, out: { x: number; y: number; a: number }) {
    const p = this.m.scout.mounts[name], c = Math.cos(this.a), s = Math.sin(this.a);
    out.x = this.x + p.x * c - p.y * s; out.y = this.y + p.x * s + p.y * c; out.a = this.a + p.a; return out;
  }
  private tmp = { x: 0, y: 0, a: 0 };
  /** Exhaust from the nozzles on the side opposite the push (px, py: the way you thrust, length 0..1). */
  thrust(fx: NebulaFx, px: number, py: number, t: number, plume = 1) {
    if (px * px + py * py < 0.01) return;
    for (const n of JETS) {
      const q = this.point(n, this.tmp), p = Math.max(0, -(Math.cos(q.a) * px + Math.sin(q.a) * py) - 0.25) / 0.75;
      const main = n === "jet_main"; fx.jet(q.x, q.y, q.a, (main ? 24 : 12) * plume, main ? 9 : 4.6, Math.min(1, p * 1.25), t);
    }
  }
}
/** A Scout breaking up: its own six pieces keep its momentum, spread, turn over, burn and are gone in WRECK_S. */
export class WreckModel {
  readonly group = new Group();
  private mat: NebulaMaterial; private bits: Mesh[]; private at: [number, number, number][];
  constructor(m: NebulaModels) {
    this.mat = nebulaMaterial(m.scoutMaps); this.mat.transparent = true; this.group.visible = false;
    this.bits = [0, 1, 2, 3, 4, 5].map((i) => new Mesh(m.scout.geo[`piece_${i}`], this.mat)); this.at = [0, 1, 2, 3, 4, 5].map((i) => m.scout.at[`piece_${i}`]); this.group.add(...this.bits);
    for (const b of this.bits) b.renderOrder = 6; // see-through when it fades: after what lies under the ships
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
      const p = this.at[i], h = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453, q = h - Math.floor(h), n = Math.hypot(p[0], p[2]) || 1, v = 62 + 78 * q;
      const px = p[0] + (p[0] / n) * v * go + (q - 0.5) * 30 * go, pz = p[2] + (p[2] / n) * v * go * 1.25 + (((q * 7) % 1) - 0.5) * 40 * go;
      b.position.set(px, p[1], pz); b.rotation.set((q - 0.5) * 3.4 * age, (((q * 13) % 1) - 0.5) * 7 * age, (((q * 5) % 1) - 0.5) * 3.0 * age);
      if (i < 4 && k < 0.92) fx.burn(x + px * c - pz * s, y + px * s + pz * c, (15 - i * 1.6) * (1 - 0.75 * k), t, seed + i * 3);
    });
    fx.blast(x, y, 46, age / 0.5, seed); fx.shards(x, y, 34, age / 0.55, seed, null);
  }
}
const JETS = ["jet_main", "jet_left", "jet_right", "jet_nose_l", "jet_nose_r"];

export type ArmState = "whole" | "hurt" | "gone" | "none";
export interface StationLook {
  team: number;                 // the holder, -1 = nobody
  arms: readonly ArmState[];    // four, on the diagonals from the lower right, clockwise on screen
  orb: "whole" | "hurt" | "none";
  open: number;                 // petals 0 closed .. 1 open
  burnt: number;                // 0 clean .. 1 burnt out
  aim: readonly number[];       // where each arm's guns point (map angle)
  out?: readonly number[];      // how far each arm has slid out, 0..1 (1 when left out)
  power?: number;               // the holder's lamps and the windows, 0 off .. 1 (1 when left out)
  rise?: number;                // how far a new holder's orb has come up out of the hollow, 0..1 (1 when left out)
  scar?: number;                // how much of the charring shows, 0..1 (1 when left out)
  flash?: number;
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
        float vein = smoothstep(0.50, 0.72, v), deep = smoothstep(0.28, 0.75, w);
        vec3 c = uTeam * (0.05 + 0.26 * deep * up + 0.36 * vein * (0.35 + 0.65 * up));
        c = mix(c, vec3(0.75, 0.85, 1.0) * dot(uTeam, vec3(0.4)), vein * vein * 0.25);
        c += uTeam * 0.20 * pow(rim, 2.2);                                             // light caught in the glass edge
        c *= smoothstep(0.0, 0.30, up) * 0.75 + 0.25;
        vec3 l = normalize(vec3(-1.0, 1.55, -0.95)); float sp = max(0.0, dot(d, normalize(l + vec3(0.0, 1.0, 0.0))));
        c += vec3(0.9, 0.95, 1.0) * (0.55 * pow(sp, 260.0) + 0.10 * pow(sp, 18.0));     // the key light on the glass
        if (uCrack > 0.0) {
          vec2 k = cell(d.xz * 3.1 + n(vec3(d.xz * 6.0, 2.0)) * 0.35); float e = k.y - k.x;
          float r = length(d.xz - vec2(0.25, -0.15)); float on = uCrack * smoothstep(1.05, 0.25, r);
          c = mix(c, c * 0.35, on * 0.6 * smoothstep(0.35, 0.0, e));
          c += mix(uTeam, vec3(1.0), 0.65) * on * smoothstep(0.07, 0.0, e) * (0.8 + 0.2 * sin(uTime * 9.0 + r * 9.0));
        }
        c = min(c, vec3(0.62)) + vec3(1.0) * uFlash * 0.6 + (c - min(c, vec3(0.62))) * 0.6;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` });
}

export class StationModel {
  readonly group = new Group();
  private deckMat: NebulaMaterial; private parts: NebulaMaterial; private armMats: NebulaMaterial[] = [];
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
      const [whole, hurt] = ["arm", "arm_hurt"].map((n) => new Mesh(g[n], mat)), stump = new Mesh(g.stump, this.parts);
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
      if (arms[i] !== "whole" && arms[i] !== "hurt") continue;
      const c = Math.cos(ARM_ANGLES[i]), s = Math.sin(ARM_ANGLES[i]), u = Math.min(STATION.gunAt, Math.max(STATION.deckR, dx * c + dy * s));
      if ((dx - c * u) ** 2 + (dy - s * u) ** 2 < (STATION.armW / 2) ** 2) return true;
    }
    return false;
  }
  look(s: StationLook, t: number) {
    const held = s.team >= 0 && (s.burnt < 0.5 || s.scar !== undefined), on = s.power ?? 1, lamp = held ? 0.9 * on : s.burnt > 0 ? 0 : 0.10, power = held ? on : 0;
    for (const m of [this.deckMat, this.parts, ...this.armMats]) {
      setTeam(m, s.team); m.u.uLamp.value = lamp; m.u.uPower.value = power; m.u.uTime.value = t; m.u.uFlash.value = s.flash ?? 0;
    }
    this.deckMat.u.uBurn.value = s.burnt; this.deckMat.u.uScar.value = s.scar ?? 1;
    this.arms.forEach((a, i) => {
      const st = s.arms[i], on = st === "whole" || st === "hurt", out = s.out?.[i] ?? 1, back = (1 - out) * 82;
      a.root.visible = on && out > 0.01; a.root.position.x = -back; this.armMats[i].u.uClip.value = back > 0 ? back - 12 : -1e4;
      a.whole.visible = st === "whole"; a.hurt.visible = st === "hurt"; a.stump.visible = st === "gone";
      a.pod.visible = back < 40; a.gun.visible = st === "whole"; a.gunHurt.visible = st === "hurt";
      a.pod.rotation.y = -((s.aim[i] ?? ARM_ANGLES[i]) - ARM_ANGLES[i]);
    });
    for (const p of this.petals) {
      p.pivot.rotation.z = -s.open * (Math.PI - 0.06); const lid = s.orb !== "none" || s.open < 1;
      p.out.visible = lid && s.open < 0.5; p.inn.visible = lid && s.open > 0.45;
    }
    const u = this.orb.material.uniforms;
    const up = Math.max(0.05, s.rise ?? 1); this.orb.scale.set(up, 0.34 * up, up);
    this.orb.visible = s.orb !== "none" && s.open > 0; u.uTeam.value.set(teamColor(s.team)); u.uTime.value = t; u.uCrack.value = s.orb === "hurt" ? 1 : 0; u.uFlash.value = s.flash ?? 0;
  }
}

/** Home dock sizes (tools/nebula/dock.py builds to them): the cradle, and the protected ring its eight pylons stand on. */
export const DOCK = { r: 90, ring: 250 } as const;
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
