// Nexin Siege: every soldier on screen in at most eighteen draw calls (docs/tech/nexin-siege.md F2). Each man is a
// SiegeSoldier that works out his pose; his bones go into one texture, and two batches a class (the near model, the far
// one) draw everybody from it: team paint, armour and dulling per man. All guns, and what flies, are one batch. Only men in view are posed.
// In: the game's own map metres and angles (x east, y south, a = atan2(vy, vx)).
import * as THREE from "three";
import type { CarSeat } from "./siegeArtCar";
import { castPlain, plainBody, withPlain } from "./siegeKitShade";
import { FLY, flyStep } from "./siegeKitFlag";
import { ARM_NAMES, CLASSES, START_ARMOUR, START_GUN, isEnergy, type ArmName, type FlyerName, type GrenadeName, type GunName, type SoldierClass, type ToolName } from "./siegeArtGuns";
import { COIL_DARK, SIEGE_TEAM, SiegeSoldier, coilPaint, type BlowEnd, type SoldierArt, type SoldierKit, type SoldierSeat } from "./siegeSoldier";
import { smooth } from "./siegeSoldierMotion";

type Seat = { at: THREE.Vector3; yaw: number; lean: THREE.Quaternion; beside: readonly [number, number, number] };

/** What the game knows of a man this frame. `a`: where he points. `carries`: the flag's number, 0 for none. */
export interface SoldierView { x: number; y: number; vx: number; vy: number; a: number; enemy: boolean; sprint?: boolean; firing?: boolean; carries?: number;
  /** what he is, holds and wears: a rifleman with a rifle and a light vest, or what his class starts with, unless told */
  cls?: SoldierClass; gun?: GunName; armour?: 0 | 1 | 2;
  /** how far over his weight limit he is, as a part of it (0.1: 10% over; from 0.5 he can't move), and the way he tries to go when stuck */
  over?: number; pushX?: number; pushY?: number;
  /** he heals with the medic's tool, or uses a medkit; on one knee while he stands still */
  heal?: "injector" | "medkit" | null;
  /** he builds or repairs: the build tool in his hands, on one knee while he stands still, sparks at its tip */
  build?: boolean;
  /** he holds the button with the energy cannon in his hands: it charges (CHARGE_S), or goes out again when this ends */
  charging?: boolean;
  /** not drawn any more: everybody's knife is on his chest, and stabs() takes it out */
  blade?: boolean;
  /** he looks through his scope: on one knee while he stands still, the long gun up on its legs */
  scope?: boolean;
  /** he is invisible: to himself and his team half there, without a shadow or a footstep. The page is never told of an enemy
   *  who is (SiegeScene.shimmer); told anyway, nothing of him is drawn */
  hidden?: boolean;
  /** the energy core on his belt. Left out: there with an energy gun in his hands. Say true as well while he holds his
   *  pistol or a tool and carries an energy gun */
  core?: boolean;
  /** what he carries in his other slot (primary or secondary): it hangs on him. The day `gun` is that one, he changes over (SWAP_S) */
  other?: GunName | "injector" | "welder" | null;
  /** he stands in the smoke: bent over and coughing, his gun still up */
  choking?: boolean;
  /** he sits in a car (SiegeScene.car): at the wheel, or standing at its gun. He climbs in and out by himself as this changes */
  ride?: { car: string; seat: CarSeat } | null }

/** s: a body lies, then fades (docs/art/nexin-siege.md "Blood and bodies") */
export const LIE_S = 10, FADE_S = 1;
/** men alive at most, and bodies on the ground at most (the oldest goes first) */
export const MEN = 64, BODIES = 24;
/** grenades and rockets drawn at once */
export const FLYERS = 56;
/** the cuffs on the near men's arms and the grenades in hands, the knives on their chests, drawn at once */
export const SMALLS = 64;
/** the men nearest the middle get the full model (2.9k triangles), the rest the far one (0.8k) */
export const NEAR_MEN = 10;
/** s to go invisible and to be solid again; how much of him his own side still sees */
export const VEIL_S = 0.4, UNVEIL_S = 0.15, GHOST = 0.5;

/** s: to climb into a car and out of it; how high over a straight line he goes */
export const CLIMB_S = 0.5;
/** s: until whoever was in a car that blew up lies beside it */
export const LANDS_S = 0.7;
const OVER = 0.5;
/** where the hands are in each seat: on the gun's grips, or down at the wheel */
const HANDS: Record<CarSeat, readonly [number, number, number]> = { gun: [0.13, 1.23, 0.36], drive: [0.17, 1.02, 0.36] };

/** invisible at once at most, of those the page may see */
const GHOSTS = 24;
/** s: no man's steps are told of closer together */
const STEP_GAP = 0.2;
/** metres kept free round each bone of a body on the ground, and the seconds in which he falls to that place */
const SKIN = 0.14, FALL = 0.8;
const yaw = (a: number) => Math.PI / 2 - a; // the soldier's own: 0 is south (+z), a quarter turn is east

class Man {
  ride: { car: string; seat: CarSeat } | null = null; climb = 0; high = 0; offX = 0; offZ = 0; charging = false; scope = false; core = false; hidden = false; veil = 0;
  on = false; id = ""; seen = false; dead = false; age = 0; enemy = false; far = false; still = false;
  x = 0; z = 0; vx = 0; vz = 0; aim = 0; sprint = false; firing = false; carries = 0; rank = 0; over = 0; pushX = 0; pushZ = 0; heal: ToolName | null = null; other: GunName | ToolName | null = null; choking = false; cls: SoldierClass = "rifleman"; gun: GunName = "rifle"; armour: 0 | 1 | 2 = 0; stepped = 0; fly = FLY; flew = -1; fromX = 0; fromZ = 0; toX = 0; toZ = 0;
  readonly feet = [true, true];
  constructor(readonly s: SiegeSoldier, readonly slot: number) {}
}

/** The soldier's paint for a batch: bones from a texture, team, dullness and fading per man. */
function batchMaterial(art: SoldierKit, bones: THREE.DataTexture, ghost = false): { paint: THREE.Material; depth: THREE.Material } {
  const plates = !!art.near.geometry.getAttribute("uv1");
  const skin = (s: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, normals: boolean) => {
    s.uniforms.uBones = { value: bones };
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
uniform highp sampler2D uBones; attribute vec4 skinIndex; attribute vec4 skinWeight; attribute vec4 aMan; ${plates ? "attribute vec2 uv1; " : ""}varying vec3 vMan;
mat4 boneAt(float b) { int i = int(b) * 3, r = int(aMan.x); vec4 x = texelFetch(uBones, ivec2(i, r), 0), y = texelFetch(uBones, ivec2(i + 1, r), 0), z = texelFetch(uBones, ivec2(i + 2, r), 0);
  return mat4(x.x, y.x, z.x, 0., x.y, y.y, z.y, 0., x.z, y.z, z.z, 0., x.w, y.w, z.w, 1.); }`);
    const at = normals ? "#include <beginnormal_vertex>" : "#include <begin_vertex>";
    s.vertexShader = s.vertexShader.replace(at, `mat4 skinM = boneAt(skinIndex.x) * skinWeight.x + boneAt(skinIndex.y) * skinWeight.y + boneAt(skinIndex.z) * skinWeight.z + boneAt(skinIndex.w) * skinWeight.w; vMan = vec3(mod(aMan.y, 2.), aMan.zw);
${at}`);
    if (normals) s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n objectNormal = mat3(skinM) * objectNormal;");
    s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed = (skinM * vec4(transformed, 1.)).xyz;");
    // the plates of armour he doesn't wear are put out of the picture
    if (plates) s.vertexShader = s.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n if (uv1.x > floor(aMan.y * .5) + .5) gl_Position = vec4(2., 2., 2., 1.);");
  };
  // a body goes by coming apart into fine grain, so it needs no sorting and no see-through pass
  const grain = "if (vMan.z > 0. && fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711, .00584)))) < vMan.z) discard;";
  const paint = art.base.clone();
  // one who is invisible: the man's fourth number is how much of him is gone, and only his nearest side shows
  if (ghost) { paint.transparent = true; paint.depthWrite = false; }
  paint.metalness = 0.35; paint.roughness = 1; paint.side = THREE.FrontSide;
  paint.onBeforeCompile = (s) => {
    skin(s, true);
    s.uniforms.uMask = { value: art.mask }; s.uniforms.uOwn = { value: new THREE.Color(SIEGE_TEAM.own) }; s.uniforms.uFoe = { value: new THREE.Color(SIEGE_TEAM.enemy) };
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uMask; uniform vec3 uOwn; uniform vec3 uFoe; varying vec3 vMan;")
      // the same sum as siegeSoldier.ts paint(), the team from the man
      .replace("#include <map_fragment>", `${ghost ? "diffuseColor.a = 1. - vMan.z;" : grain}
#include <map_fragment>
  vec2 tm = texture2D(uMask, vMapUv).rg;
  float wearL = dot(diffuseColor.rgb, vec3(.3, .6, .1));
  float bar = min(tm.g, tm.r) * vMan.x;
  vec3 pc = mix(uOwn, uFoe, vMan.x) * clamp(.76 + wearL * 3., .66, 1.12);
  pc = mix(pc, mix(vec3(dot(pc, vec3(.3, .6, .1))), pc, .35) * .13, vMan.y);
  diffuseColor.rgb = diffuseColor.rgb * (1. - tm.r) + pc * (tm.r - bar) + vec3(.012, .011, .012) * bar;
  diffuseColor.rgb *= 1. - .86 * vMan.y * smoothstep(.1, .35, wearL); // nothing bright stays on a body`);
  };
  paint.customProgramCacheKey = () => `siege-crowd${plates}${ghost}`;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => { skin(s, false); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vMan;").replace("#include <clipping_planes_fragment>", `${grain}\n#include <clipping_planes_fragment>`); };
  depth.customProgramCacheKey = () => `siege-crowd-depth${plates}`;
  return { paint, depth };
}

type Batch = { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; man: THREE.InstancedBufferAttribute; n: number };

export class SiegeCrowd {
  readonly root = new THREE.Group();
  /** a foot comes down: where, whose, whether he is sprinting, his class, and whether he is an enemy */
  onStep: ((x: number, y: number, id: string, sprint: boolean, cls: SoldierClass, enemy: boolean) => void) | null = null;
  /** what a body can't lie in (walls, slabs, crates), by the map's place */
  solid: ((x: number, y: number) => boolean) | null = null;
  /** where a seat is (siegeArtCar.ts seat()) */
  seat: ((id: string, seat: CarSeat, out: Seat) => boolean) | null = null;
  private sit: Seat = { at: new THREE.Vector3(), yaw: 0, lean: new THREE.Quaternion(), beside: [0, 0, 0] }; private hold: SoldierSeat = { lift: 0, lean: this.sit.lean, hands: HANDS.drive };
  /** for the checks: how many were posed and how many drawn near */
  posed = 0; near = 0;
  /** how many may be drawn in full now: fewer where turrets and barricades fill the view too (siegeScene.ts) */
  full = NEAR_MEN;
  private men: Man[] = []; private byId = new Map<string, Man>();
  private bones: THREE.DataTexture; private data: Float32Array; private wide: number;
  private batch = {} as Record<SoldierClass, [Batch, Batch]>; private all: Batch[] = [];
  /** the infiltrator's two bodies once more, see-through, and the guns of who is: made when the first goes invisible */
  private ghosts: { b: [Batch, Batch]; meshes: THREE.Mesh[]; arms: THREE.BatchedMesh; shape: Map<string, number>; n: number; was: number } | null = null; private grey = new THREE.Color();
  /** every gun, tool, grenade and rocket; one copy a man and one a flyer */
  private arms: THREE.BatchedMesh; private shape = new Map<string, number>(); private copies: { shape: number; on: boolean; dim: number; charge: number }[] = []; private flying = 0; private smalls = 0; private smallsWas = 0;
  private cx = 0; private cz = 0; private hw = 1e9; private hh = 1e9; private tick = 0; private round = 0; private drawn = new Int32Array(MEN + BODIES); private time = 0;
  private lie = new Map<string, number[]>(); private ranked: Man[] = [];

  constructor(readonly art: SoldierArt) {
    const rows = MEN + BODIES; this.wide = art.names.length * 3;
    this.data = new Float32Array(this.wide * rows * 4);
    this.bones = new THREE.DataTexture(this.data, this.wide, rows, THREE.RGBAFormat, THREE.FloatType); this.bones.needsUpdate = true;
    const make = (body: THREE.SkinnedMesh, { paint, depth }: ReturnType<typeof batchMaterial>, plain: ReturnType<typeof plainBody>, far: THREE.SkinnedMesh): Batch => {
      const geo = new THREE.InstancedBufferGeometry(), eye = withPlain(body.geometry, geo, ["position", "normal", "uv", "uv1", "skinIndex", "skinWeight"], plain, far.geometry);
      const man = new THREE.InstancedBufferAttribute(new Float32Array(rows * 4), 4); man.setUsage(THREE.DynamicDrawUsage); geo.setAttribute("aMan", man); geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, paint); mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; castPlain(mesh, eye); this.root.add(mesh);
      const b = { mesh, geo, man, n: 0 }; this.all.push(b); return b;
    };
    for (const c of CLASSES) { const k = art.kits[c]; if (!k) continue; const m = batchMaterial(k, this.bones), plain = plainBody(k.far.geometry); this.batch[c] = [make(k.near, m, plain, k.far), make(k.far, m, plain, k.far)]; }
    // the guns: three's own batch of many shapes, one call for all of them
    const shapes: [string, THREE.BufferGeometry][] = ARM_NAMES.flatMap((n) => { const a = art.arms[n]; return a ? [[n, plain(a.near.geometry)], [`${n}-far`, plain(a.far.geometry)]] as [string, THREE.BufferGeometry][] : []; });
    const sum = (f: (g: THREE.BufferGeometry) => number) => shapes.reduce((n, [, g]) => n + f(g), 0);
    this.arms = new THREE.BatchedMesh(rows * 3 + FLYERS + SMALLS, sum((g) => g.getAttribute("position").count), sum((g) => g.index!.count), coilPaint((art.arms.rifle.near.material as THREE.Material).clone()));
    this.arms.perObjectFrustumCulled = this.arms.sortObjects = false; this.arms.frustumCulled = false; this.arms.castShadow = this.arms.receiveShadow = true;
    for (const [n, g] of shapes) this.shape.set(n, this.arms.addGeometry(g));
    for (let i = 0; i < rows * 3 + FLYERS + SMALLS; i++) { const k = this.shape.get("rifle")!; this.arms.addInstance(k); this.arms.setVisibleAt(i, false); this.copies.push({ shape: k, on: false, dim: 0, charge: 0 }); }
    this.arms.setColorAt(0, this.grey.setRGB(1, 1, 1)); // its table of tints is there from the start
    this.root.add(this.arms);
  }
  private haunt(): NonNullable<SiegeCrowd["ghosts"]> {
    if (this.ghosts) return this.ghosts;
    const k = this.art.kits.infiltrator ?? this.art.kits.rifleman, { paint, depth } = batchMaterial(k, this.bones, true), pre = new THREE.MeshBasicMaterial({ colorWrite: false }), meshes: THREE.Mesh[] = [];
    pre.transparent = true; pre.customProgramCacheKey = () => "siege-ghost-depth"; // his nearest surface first, so his own far side never shows through him
    pre.onBeforeCompile = (s, r) => { depth.onBeforeCompile.call(depth, s, r); s.fragmentShader = s.fragmentShader.replace(/if \(vMan\.z > 0\.[^;]*discard;/, ""); };
    const b = [k.near, k.far].map((body) => {
      const geo = new THREE.InstancedBufferGeometry(), g = body.geometry; geo.index = g.index;
      for (const n of ["position", "normal", "uv", "uv1", "skinIndex", "skinWeight"]) if (g.getAttribute(n)) geo.setAttribute(n, g.getAttribute(n));
      const man = new THREE.InstancedBufferAttribute(new Float32Array(GHOSTS * 4), 4); man.setUsage(THREE.DynamicDrawUsage); geo.setAttribute("aMan", man); geo.instanceCount = 0;
      const first = new THREE.Mesh(geo, pre), mesh = new THREE.Mesh(geo, paint); first.renderOrder = 10; mesh.renderOrder = 11; mesh.customDepthMaterial = depth; mesh.receiveShadow = true;
      for (const m of [first, mesh]) { m.frustumCulled = false; m.visible = false; this.root.add(m); meshes.push(m); }
      return { mesh, geo, man, n: 0 };
    }) as unknown as [Batch, Batch];
    const mat = (this.art.arms.rifle.near.material as THREE.MeshStandardMaterial).clone(); mat.transparent = true;
    mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "diffuseColor.a *= vColor.r;"); }; mat.customProgramCacheKey = () => "siege-ghost-gun";
    const shapes = (Object.keys(this.art.arms) as ArmName[]).filter((n) => !n.startsWith("grenade") && n !== "rocket" && n !== "cuff").map((n) => [n, plain(this.art.arms[n]!.near.geometry)] as const), sum = (f: (g: THREE.BufferGeometry) => number) => shapes.reduce((n, [, g]) => n + f(g), 0);
    const arms = new THREE.BatchedMesh(GHOSTS * 4, sum((g) => g.getAttribute("position").count), sum((g) => g.index!.count), mat), shape = new Map<string, number>();
    arms.perObjectFrustumCulled = arms.sortObjects = false; arms.frustumCulled = false; arms.receiveShadow = true; arms.renderOrder = 12; arms.visible = false;
    for (const [n, g] of shapes) shape.set(n, arms.addGeometry(g));
    for (let i = 0; i < GHOSTS * 4; i++) { arms.addInstance(shape.get("rifle")!); arms.setColorAt(i, this.grey.setRGB(1, 1, 1)); arms.setVisibleAt(i, false); }
    this.root.add(arms);
    return (this.ghosts = { b, meshes, arms, shape, n: 0, was: 0 });
  }
  /** a man who is invisible, or on his way in or out: `gone` 0 to 1 */
  private ghost(m: Man, gone: number): void {
    const g = this.haunt(), b = g.b[m.far ? 1 : 0], o = b.n * 4, a = b.man.array as Float32Array;
    if (g.n >= GHOSTS * 4 - 3) return;
    a[o] = m.slot; a[o + 1] = (m.enemy ? 1 : 0) + m.s.armour * 2; a[o + 2] = 0; a[o + 3] = gone; b.n++;
    const put = (n: ArmName, at: THREE.Matrix4): void => { const i = g.n++; g.arms.setGeometryIdAt(i, g.shape.get(n) ?? g.shape.get("rifle")!); g.arms.setMatrixAt(i, at); g.arms.setColorAt(i, this.grey.setRGB(1 - gone, 1, 1)); g.arms.setVisibleAt(i, true); };
    put(m.s.held, m.s.gunAt); if (m.s.core) put("energy-core", m.s.coreAt); if (m.s.armed) put("blade", m.s.knifeAt); if (m.s.hung) put(m.s.hung, m.s.hungAt);
  }
  private haunted(): void {
    const g = this.ghosts; if (!g || (!g.n && !g.was)) return;
    g.b.forEach((b, k) => {
      b.geo.instanceCount = b.n; b.man.needsUpdate = true; g.meshes[k * 2].visible = g.meshes[k * 2 + 1].visible = b.n > 0;
      let solid = false; for (let i = 0; i < b.n; i++) if (b.man.array[i * 4 + 3] < GHOST * 0.9) solid = true;
      b.mesh.castShadow = solid; b.n = 0; // his shadow thins out with him, and then there is none
    });
    for (let i = g.n; i < g.was; i++) g.arms.setVisibleAt(i, false);
    g.arms.visible = g.n > 0; g.was = g.n; g.n = 0;
  }
  /** copy `i` of the guns' batch is this shape, here */
  private arm(i: number, name: string, m: THREE.Matrix4, dim = 0, charge = 0): void {
    const c = this.copies[i], k = this.shape.get(name) ?? this.shape.get("rifle")!;
    if (c.shape !== k) { c.shape = k; this.arms.setGeometryIdAt(i, k); }
    if (!c.on) { c.on = true; this.arms.setVisibleAt(i, true); }
    if (c.dim !== dim || c.charge !== charge) { c.dim = dim; c.charge = charge; this.arms.setColorAt(i, this.grey.setRGB(1 - dim * COIL_DARK, 1, 1 - charge)); } // his gun's coil goes dark while it is charged
    this.arms.setMatrixAt(i, m);
  }
  /** his energy core's copy: the last `rows` of the batch */
  private core(m: Man, on: boolean): void { const i = MEN + BODIES + FLYERS + m.slot; if (on) this.arm(i, m.far ? FAR_NAME["energy-core"] : "energy-core", m.s.coreAt); else this.disarm(i); }
  /** the weapon that hangs on him: the far model, the batch's very last `rows` */
  private hang(m: Man): void { const i = (MEN + BODIES) * 2 + FLYERS + SMALLS + m.slot, n = m.s.hung; if (n) this.arm(i, FAR_NAME[n], m.s.hungAt); else this.disarm(i); }
  private disarm(i: number): void { const c = this.copies[i]; if (c.on) { c.on = false; this.arms.setVisibleAt(i, false); } }
  /** what is small on a man: his cuffs, the grenade in his hand */
  private small(name: ArmName, at: THREE.Matrix4): void { if (this.smalls < SMALLS && this.shape.has(name)) this.arm((MEN + BODIES) * 2 + FLYERS + this.smalls++, name, at); }
  /** something in the air, this frame only: call it before update() */
  flyer(kind: FlyerName, m: THREE.Matrix4): void { if (this.flying < FLYERS && this.shape.has(kind)) this.arm(MEN + BODIES + this.flying++, kind, m); }

  /** Everybody the page may show, every frame. A new name stands up where he is. */
  set(id: string, o: SoldierView): void {
    let m = this.byId.get(id);
    if (!m) { const f = this.free(); if (!f) return; m = f; m.id = id; m.on = true; m.dead = m.seen = m.still = false; m.age = 0; m.carries = 0; m.ride = o.ride ?? null; m.climb = o.ride ? 1 : 0; m.high = 0; m.veil = o.hidden || (o.enemy && o.cls === "infiltrator") ? 1 : 0; this.byId.set(id, m); } // an infiltrator who comes into view may have been invisible: he is there within UNVEIL_S, without a flash
    m.x = o.x; m.z = o.y; m.vx = o.vx; m.vz = o.vy; m.aim = yaw(o.a); m.sprint = !!o.sprint; m.firing = !!o.firing; m.carries = o.carries ?? 0;
    m.over = o.over ?? 0; m.pushX = o.pushX ?? 0; m.pushZ = o.pushY ?? 0; m.heal = o.build ? "welder" : o.heal ?? null; m.cls = o.cls ?? "rifleman"; m.gun = o.gun ?? START_GUN[m.cls]; m.armour = o.armour ?? START_ARMOUR[m.cls];
    m.ride = o.ride ?? null;
    m.charging = !!o.charging; m.choking = !!o.choking; m.scope = !!o.scope; m.hidden = !!o.hidden; m.other = o.other ?? null; m.core = o.core ?? (isEnergy(m.gun) || (m.other !== null && isEnergy(m.other as GunName)));
    if (m.enemy !== o.enemy) m.enemy = o.enemy;
  }
  /** out of sight, or gone from the match: nothing is left of him (a body stays) */
  gone(id: string): void { const m = this.byId.get(id); if (m) { this.byId.delete(id); m.on = false; } }
  clear(): void { for (const m of this.men) m.on = false; this.byId.clear(); }
  reload(id: string): void { this.byId.get(id)?.s.reload(); }
  /** he fires one: the gun kicks. Answers where its muzzle is, or null when he isn't in view */
  shot(id: string): THREE.Vector3 | null { const m = this.byId.get(id); if (!m || !m.seen) return null; m.s.shot(); return m.s.muzzle; }
  /** he throws a grenade: the arm swings, the gun waits in his other hand */
  threw(id: string, what?: GrenadeName): void { this.byId.get(id)?.s.throws(what); }
  /** he presses his pulse */
  pulses(id: string): void { this.byId.get(id)?.s.pulses(); }
  /** air from (x, y) goes past everybody within `r` metres but `but` */
  jolt(x: number, y: number, r: number, but = ""): void { for (const m of this.men) if (m.on && m.seen && !m.dead && m.id !== but) { const dx = m.x - x, dz = m.z - y; if (dx * dx + dz * dz < r * r) m.s.jolt(dx, dz); } }
  /** one blow with the knife, and what it met; and who is cut by one along (dx, dy) */
  stabs(id: string): void { this.byId.get(id)?.s.stabs(); }
  lands(id: string, on: BlowEnd): void { this.byId.get(id)?.s.lands(on); }
  cut(id: string, dx: number, dy: number): void { this.byId.get(id)?.s.cut(dx, dy); }
  /** every cannon that glows, in view: how much, where its mouth is and the way it points */
  eachCharge(f: (power: number, mouth: THREE.Vector3, way: THREE.Vector3, spent: boolean) => void): void { for (const m of this.men) if (m.on && m.seen && !m.dead && m.s.power > 0.01) f(m.s.power, m.s.muzzle, m.s.barrel, !m.charging); }
  /** the tip of every build tool at work in view, and the way it points */
  eachWelder(f: (tip: THREE.Vector3, way: THREE.Vector3) => void): void { for (const m of this.men) if (m.on && m.seen && !m.dead && m.heal === "welder" && m.s.held === "welder" && !m.s.striking) f(m.s.muzzle, m.s.barrel); }
  /** the gun in his hands */
  gun(id: string): GunName { return this.byId.get(id)?.gun ?? "rifle"; }
  /** the way his barrel points, and where he is */
  barrel(id: string): THREE.Vector3 | null { return this.byId.get(id)?.s.barrel ?? null; }
  place(id: string): { x: number; z: number } | null { return this.byId.get(id) ?? null; }
  /** hit by something flying along (dx, dy) */
  hit(id: string, dx: number, dy: number): void { this.byId.get(id)?.s.hit(dx, dy); }
  /** He falls away from the shot, to (toX, toY) when a wall is in the way of where he stood. His body is its own from now on: the same name may stand up again somewhere else. */
  die(id: string, dx: number, dy: number, cut = false): { x: number; y: number; toX: number; toY: number; lands: number } | null {
    const m = this.byId.get(id);
    if (!m) return null;
    this.byId.delete(id);
    const sat = m.climb > 0 && m.ride && this.seat?.(m.ride.car, m.ride.seat, this.sit);
    if (!m.seen) { m.s.setKit(m.cls, m.gun, m.armour, m.core, m.other); m.s.setTeam(m.enemy); m.s.reset(m.x, m.z, m.aim); m.s.update(1 / 60, m.x, m.z, m.vx, m.vz, m.aim); m.seen = true; }
    m.hidden = false; m.dead = true; m.age = 0; m.still = false; m.fromX = m.x; m.fromZ = m.z; m.id = ""; m.s.die(dx, dy, cut); if (sat) { m.fromX = m.x = this.sit.at.x; m.fromZ = m.z = this.sit.at.z; m.high = this.sit.at.y; } const to = this.room(m, sat ? this.sit.beside : null); m.toX = to.x; m.toZ = to.z;
    let old: Man | null = null, n = 0;
    for (const q of this.men) if (q.on && q.dead) { n++; if (!old || q.age > old.age) old = q; }
    if (n > BODIES && old) old.on = false;
    return { x: m.x, y: m.z, toX: to.x, toY: to.z, lands: sat ? LANDS_S : 0 };
  }
  /** where a flag on his back stands and which way its cloth flies; false when he isn't drawn */
  back(id: string, out: { x: number; y: number; dx: number; dy: number }): boolean {
    const m = this.byId.get(id);
    if (!m || !m.seen) return false;
    const a = m.s.motion.body, bx = -Math.sin(a), bz = -Math.cos(a), run = Math.hypot(m.vx, m.vz) > 0.5;
    let dx = run ? -m.vx : bx + 0.4, dy = run ? -m.vz : bz;
    const l = Math.hypot(dx, dy) || 1, fresh = this.time - m.flew > 0.1;
    dx /= l; dy /= l;
    if (fresh) m.fly = FLY;
    if (!fresh) m.fly = flyStep(m.fly, dx, dy, this.time - m.flew);
    m.flew = this.time;
    out.dx = Math.sin(m.fly); out.dy = -Math.cos(m.fly);
    // and its pole stands by the shoulder on that side, so the cloth starts clear of his helmet
    const aside = (m.fly / FLY) * 0.2 * Math.max(0, bz);
    const far = m.cls === "rifleman" ? 0.26 : m.cls === "infiltrator" ? 0.3 : 0.4; // behind what he has on his back
    out.x = m.x + bx * far + aside; out.y = m.z + bz * far;
    return true;
  }
  private free(): Man | null {
    for (const m of this.men) if (!m.on) return m;
    if (this.men.length >= MEN + BODIES) return null;
    const m = new Man(new SiegeSoldier(this.art), this.men.length); this.men.push(m); return m;
  }
  /** makes `n` men now, behind the loading screen, so nobody waits for one later */
  warm(n: number): void { if (!this.lie.size) this.warmFalls(); while (this.men.length < Math.min(n, MEN + BODIES)) this.men.push(new Man(new SiegeSoldier(this.art), this.men.length)); }

  /** what the camera sees: its middle and half its width and depth on the ground, metres */
  view(x: number, y: number, halfW: number, halfH: number): void { this.cx = x; this.cz = y; this.hw = halfW + 2.5; this.hh = halfH + 2.5; }

  update(dt: number): void {
    this.tick++; this.time += dt;
    const r = this.ranked; r.length = 0;
    for (const m of this.men) {
      if (!m.on) continue;
      m.veil = m.hidden ? Math.min(1, m.veil + dt / VEIL_S) : Math.max(0, m.veil - dt / UNVEIL_S);
      if (m.hidden && m.enemy && m.veil >= 1) continue; // nothing of him at all
      if (m.dead && (m.age += dt) > LIE_S + FADE_S) { m.on = false; continue; }
      if (Math.abs(m.x - this.cx) > this.hw || Math.abs(m.z - this.cz) > this.hh) { if (!m.dead) m.seen = false; continue; }
      m.rank = (m.x - this.cx) ** 2 + (m.z - this.cz) ** 2 - (m.far ? 0 : 4) + (m.dead ? 200 : m.ride ? 100 : 0); // who is near stays near, unless plainly passed; then who sits in a car, half hidden by it; bodies come last
      r.push(m);
    }
    r.sort(byRank);
    for (const b of this.all) b.n = 0;
    for (let i = this.flying; i < FLYERS; i++) this.disarm(MEN + BODIES + i);
    this.flying = 0; this.round++;
    this.posed = 0; this.near = Math.min(r.length, this.full);
    for (let i = 0; i < r.length; i++) {
      const m = r[i], s = m.s;
      m.far = i >= this.full;
      if (!m.still) { // a body that lies still is never worked out again
        if (!m.dead && (s.cls !== m.cls || s.gunName !== m.gun || s.armour !== m.armour || s.core !== m.core || s.other !== m.other)) s.setKit(m.cls, m.gun, m.armour, m.core, m.other);
        if (!m.seen) { s.setTeam(m.enemy); s.reset(m.x, m.z, m.aim); m.seen = true; m.feet[0] = m.feet[1] = true; }
        // a far man who only stands is posed every other frame
        const rides = !m.dead && this.riding(m, Math.min(dt, 0.1));
        if (rides || !(m.far && !m.dead && s.motion.state === "idle" && !m.firing && !m.heal && !m.over && (this.tick + m.slot) % 2)) {
          if (m.dead) { const k = Math.min(1, m.age / FALL), e = k * k * (3 - 2 * k); m.x = m.fromX + (m.toX - m.fromX) * e; m.z = m.fromZ + (m.toZ - m.fromZ) * e; }
          if (!rides) s.update(m.dead ? dt : Math.min(dt, 0.1), m.x, m.z, m.dead ? 0 : m.vx, m.dead ? 0 : m.vz, m.aim, m);
          if (m.dead && m.high > 0) s.root.position.y = m.high * (1 - smooth(m.age, 0.05, 0.45)); // out of a car he falls to the floor
          s.writeBones(this.data, m.slot * this.wide * 4); this.posed++;
          if (m.dead) { if (m.age > 1.3) m.still = true; }
          else for (const f of [0, 1] as const) {
            const down = (f ? s.motion.right : s.motion.left).planted;
            if (down && !m.feet[f] && s.motion.moving && this.time - m.stepped > STEP_GAP && !m.hidden && !rides) { m.stepped = this.time; this.onStep?.(m.x, m.z, m.id, m.sprint, m.cls, m.enemy); } // a foot set right again isn't a step
            m.feet[f] = down;
          }
        }
      }
      if (m.veil > 0) { this.ghost(m, m.enemy ? m.veil : m.veil * GHOST); continue; } // his own gun is in the see-through batch too
      const b = (this.batch[s.cls] ?? this.batch.rifleman)[m.far ? 1 : 0], o = b.n * 4, a = b.man.array as Float32Array;
      a[o] = m.slot; a[o + 1] = (m.enemy ? 1 : 0) + s.armour * 2; a[o + 2] = s.dull; a[o + 3] = m.dead ? Math.max(0, (m.age - LIE_S) / FADE_S) : 0;
      if (a[o + 3] < 0.5 && !(m.ride && m.climb > 0.3)) { this.arm(m.slot, m.far ? FAR_NAME[s.held] : s.held, s.gunAt, s.dim, s.power); this.core(m, s.core); this.hang(m); if (!m.far && !m.dead) for (let k = 0; k < s.cuffCount; k++) this.small("cuff", s.cuffAt[k]); if (s.tied) { this.small("strap", s.strapAt); this.small("cable", s.cableAt); } if (!m.far && !m.dead) { this.small(s.armed ? "sheath-empty" : "sheath", s.sheathAt); if (s.armed) this.small("blade", s.knifeAt); } if (s.holdsNade) this.small(s.nade, s.nadeAt); this.drawn[m.slot] = this.round; }
      b.n++;
    }
    for (let i = this.smalls; i < this.smallsWas; i++) this.disarm((MEN + BODIES) * 2 + FLYERS + i);
    this.smallsWas = this.smalls; this.smalls = 0;
    this.haunted();
    this.bones.needsUpdate = this.posed > 0;
    for (let i = 0; i < this.drawn.length; i++) if (this.drawn[i] !== this.round) { this.disarm(i); this.disarm(MEN + BODIES + FLYERS + i); this.disarm((MEN + BODIES) * 2 + FLYERS + SMALLS + i); }
    for (const b of this.all) { b.geo.instanceCount = b.n; b.mesh.visible = b.n > 0; if (b.n) b.man.needsUpdate = true; }
  }
  /** In a car, or on his way in or out: poses him there and says so. Halfway he runs and jumps; in the seat he sits. */
  private riding(m: Man, dt: number): boolean {
    const p = this.sit, s = m.s, on = m.ride && this.seat?.(m.ride.car, m.ride.seat, p);
    if (on) {
      if (m.climb <= 0) { m.offX = m.x; m.offZ = m.z; }
      if ((m.climb = Math.min(1, m.climb + dt / CLIMB_S)) >= 1) {
        this.hold.lift = p.at.y; this.hold.hands = HANDS[m.ride!.seat]; this.hold.bare = m.ride!.seat === "drive"; // the gunner stands in the open with his kit on
        m.high = p.at.y; m.offX = p.at.x; m.offZ = p.at.z; s.update(dt, p.at.x, p.at.z, 0, 0, p.yaw, { seat: this.hold }); return true;
      }
      const e = smooth(m.climb, 0, 1), vx = (p.at.x - m.offX) / CLIMB_S, vz = (p.at.z - m.offZ) / CLIMB_S;
      s.update(dt, m.offX + (p.at.x - m.offX) * e, m.offZ + (p.at.z - m.offZ) * e, vx, vz, Math.atan2(vx, vz)); m.high = p.at.y * e + Math.sin(m.climb * Math.PI) * OVER; s.root.position.y = m.high; return true;
    }
    if (m.climb <= 0) return false;
    if (m.climb >= 1) m.fromX = m.high; // how high the seat was
    if ((m.climb -= dt / CLIMB_S) <= 0) { m.climb = m.high = 0; return false; }
    const e = smooth(1 - m.climb, 0, 1), vx = (m.x - m.offX) / CLIMB_S, vz = (m.z - m.offZ) / CLIMB_S;
    s.update(dt, m.offX + (m.x - m.offX) * e, m.offZ + (m.z - m.offZ) * e, vx, vz, m.aim); s.root.position.y = m.fromX * (1 - e) + Math.sin(m.climb * Math.PI) * OVER; return true;
  }
  /** Where a body can lie: he falls toward a wall, so he comes down just beside it instead of in it. `lie` is the pose each
   *  fall ends in, seen from his feet, worked out once. */
  private room(m: Man, beside: readonly number[] | null = null): { x: number; z: number } {
    const at = beside ? { x: beside[0], z: beside[2] } : { x: m.x, z: m.z };
    if (!this.solid) return at;
    let p = this.lie.get(m.s.falls);
    if (!p) { this.warmFalls(); p = this.lie.get(m.s.falls)!; }
    const a = m.s.lies, c = Math.cos(a), s = Math.sin(a);
    for (let n = 0; n < 12; n++) {
      let px = 0, pz = 0;
      for (let b = 0; b < p.length; b += 2) {
        const x = at.x + p[b] * c + p[b + 1] * s, z = at.z - p[b] * s + p[b + 1] * c, sx = Math.sign(m.x - x) || 1, sz = Math.sign(m.z - z) || 1;
        for (const [qx, qz] of [[x - sx * SKIN, z], [x, z - sz * SKIN]]) {
          if (!this.solid(qx, qz)) continue;
          // out through the nearer of the two faces that look back to him, if there is room behind it
          const cx = Math.floor(qx), cz = Math.floor(qz), fx = sx > 0 ? cx + 1 - qx : qx - cx, fz = sz > 0 ? cz + 1 - qz : qz - cz, ox = !this.solid(cx + 0.5 + sx, qz), oz = !this.solid(qx, cz + 0.5 + sz);
          if (ox && (!oz || fx <= fz)) { if (fx > Math.abs(px)) px = sx * fx; } else if (oz) { if (fz > Math.abs(pz)) pz = sz * fz; } else { px ||= sx * 0.1; pz ||= sz * 0.1; }
        }
      }
      if (!px && !pz) break;
      at.x += px + Math.sign(px) * 0.01; at.z += pz + Math.sign(pz) * 0.01;
    }
    return at;
  }
  private warmFalls(): void {
    const s = new SiegeSoldier(this.art), d = new Float32Array(this.wide * 4);
    for (const way of [1, -1]) {
      s.reset(0, 0, 0); s.update(1 / 60, 0, 0, 0, 0, 0); s.die(0, way);
      for (let i = 0; i < 90; i++) s.update(1 / 60, 0, 0, 0, 0, 0);
      s.writeBones(d, 0);
      const a = s.motion.body, c = Math.cos(a), n = Math.sin(a), p: number[] = [];
      for (let b = 0; b < d.length; b += 12) { const x = d[b + 3], z = d[b + 11]; p.push(x * c - z * n, x * n + z * c); }
      this.lie.set(s.falls, p);
    }
  }
  dispose(): void { this.bones.dispose(); this.arms.dispose(); (this.arms.material as THREE.Material).dispose(); if (this.ghosts) { const g = this.ghosts; g.arms.dispose(); (g.arms.material as THREE.Material).dispose(); for (const m of g.meshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.customDepthMaterial?.dispose(); } } for (const b of this.all) { b.geo.dispose(); (b.mesh.material as THREE.Material).dispose(); b.mesh.customDepthMaterial!.dispose(); } this.root.removeFromParent(); }
}
const byRank = (a: Man, b: Man) => a.rank - b.rank;
const FAR_NAME = Object.fromEntries(ARM_NAMES.map((n) => [n, `${n}-far`])) as Record<ArmName, string>;
/** only what the guns' batch draws with */
function plain(g: THREE.BufferGeometry): THREE.BufferGeometry { const o = new THREE.BufferGeometry(); o.index = g.index; for (const k of ["position", "normal", "uv", "coil"]) if (g.getAttribute(k)) o.setAttribute(k, g.getAttribute(k)); return o; }
