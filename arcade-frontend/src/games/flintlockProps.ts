// Capture the Flag's props and effects (docs/art/flintlock-flags.md "Replacement table" 10-21, "Flag rooms", "Shots in
// flight", "Effects and marks"). Everything is pooled and allocated once: instanced props, two particle systems (fire
// and smoke, Tower Defense's td/render/particles.ts), a 60-slot scorch and a 32-slot tar InstancedMesh (docs/tech
// A1-A3). No runtime lights (R5): fire, flashes and the power-up liquid are emissive or additive.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Particles } from "../td/render/particles";
import { FLAG_LIFT, POWER_LOOK, lockLeft, overFeet } from "./flintlockLogic";
import { base, kitPiece, loadTex } from "./flintlockAssets";
import { BallLaunches } from "./flintlockFxLogic";
import { clothAttrs, clothMaterial } from "./flintlockCloth";
import { WOOL_PATH } from "./flintlockClothLogic";
import { DYES, UNITS_PER_M } from "./flintlockGunner"; // the team dye on every team cloth too (brief "Team colour")
import { BANNER_SCALE, BrazierFire, ROOM, carriedSide, carriedYaw, flagSway, type Rooms } from "./flintlockRooms";

export const SCORCH_SLOTS = 60, TAR_SLOTS = 32, TAR_LIFE = 2600, MAX_BLASTS = 8;
/** Carried flags pooled up front (one per team's flag): never created after the load gate (L9). */
export const CARRIED_SLOTS = 2;
/** A captured flag back on its stand that can't be stolen yet (`fl[].lk`): how solid it is drawn. */
export const LOCKED_ALPHA = 0.35;
export const SIZES = { barrel: 40, keg: 26, flag: ROOM.flagH, flask: 30, mantlet: 80 };

/** A soft round particle sprite, computed (no canvas): alpha falls off smoothly to the edge. */
export function dotTexture(n = 32): THREE.DataTexture {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2);
    const a = Math.max(0, 1 - r) ** 1.6;
    d.set([255, 255, 255, Math.round(a * 255)], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(d, n, n);
  t.needsUpdate = true;
  return t;
}

/** The blunderbuss bell mouth, 0.171 m across: a tracer is never drawn wider (art-director round 2). */
export const BELL_M = 0.171;
/** Shot balls are hot tracers (docs/art/flintlock-flags.md "Shots in flight"; feedback 2026-12-17 AD5): unlit
 *  `#ffd9a0`, pellets dimmer, stretched along the flight (x3 balls, x2 pellets). The AD8 dark lead ball capped at the
 *  bore (1.3 units) was invisible in play (c9040634), so the radius is the brief's, capped at the bell mouth. */
export const BALL_LOOK = { ball: "#ffd9a0", pellet: "#d9a070", ballR: (BELL_M / 2) * UNITS_PER_M, pelletR: 3,
  stretch: 3, pelletStretch: 2 } as const;

/** A fixed-size instanced batch: begin(), add() per thing this frame, end(). */
export class Batch {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly cap: number, name: string) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.name = name;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  begin() { this.n = 0; }
  add(m: THREE.Matrix4, color?: THREE.Color) {
    if (this.n >= this.cap) return;
    this.mesh.setMatrixAt(this.n, m);
    if (color) this.mesh.setColorAt(this.n, color);
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  get count() { return this.n; }
}

/** One mesh's geometry and material from a small GLB (the decimated Poly Haven props). */
async function glbMesh(url: string): Promise<{ geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }> {
  const g = await new GLTFLoader().loadAsync(url);
  let found: THREE.Mesh | null = null;
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => { if (!found && (o as THREE.Mesh).isMesh) found = o as THREE.Mesh; });
  const m = found as unknown as THREE.Mesh;
  const mat = m.material as THREE.MeshStandardMaterial;
  mat.metalness = 0; // glTF's default is fully metallic: with no environment map that renders black
  mat.roughness = 0.85;
  return { geo: m.geometry.clone().applyMatrix4(m.matrixWorld), mat };
}

/** The pavise: a standing wall of planks with a rounded top, 1 unit wide and tall, `depth` thick (scaled per mantlet). */
export function paviseGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0.5, 0.86);
  s.quadraticCurveTo(0.5, 1, 0, 1); s.quadraticCurveTo(-0.5, 1, -0.5, 0.86); s.lineTo(-0.5, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -0.05);
  return g;
}

/** The power-up flask: a corked glass bulb (lathe), and the liquid inside it, `SIZES.flask` tall. */
export function flaskGeometry(): { glass: THREE.BufferGeometry; liquid: THREE.BufferGeometry; cork: THREE.BufferGeometry } {
  const v = (pts: number[][]) => pts.map(([r, y]) => new THREE.Vector2(r, y));
  const glass = new THREE.LatheGeometry(v([[0, 0], [6, 0.5], [9, 5], [9.5, 9], [8, 14], [4, 18], [3.2, 20], [3.2, 25], [3.8, 26]]), 12);
  const liquid = new THREE.LatheGeometry(v([[0, 0.6], [5.6, 1], [8.4, 5], [8.8, 9], [7.4, 13], [0, 13]]), 10);
  const cork = new THREE.LatheGeometry(v([[0, 24], [2.9, 24], [3.3, 28], [3.6, 30], [0, 30]]), 8);
  return { glass, liquid, cork };
}

type Blast = { t0: number; x: number; y: number; z: number; r: number };

export class Props {
  readonly group = new THREE.Group();
  readonly glow: Particles;
  readonly smoke: Particles;
  ready = false;
  /** Every texture the props draw with (maps and the cloth's shader uniforms): uploaded inside the load gate (L9). */
  textures: THREE.Texture[] = [];
  private barrels!: Batch;
  private kegs!: Batch;
  private mantlets!: Batch;
  private glass!: Batch;
  private liquid!: Batch;
  private cork!: Batch;
  private balls: Batch;
  private irons: Batch;
  private pots!: Batch;
  private scorch!: Batch;
  private tar!: Batch;
  private scorchAt = 0;
  private tarAt = 0;
  private tarT0 = new Float32Array(TAR_SLOTS).fill(-1e9);
  private tarAlpha!: THREE.InstancedBufferAttribute;
  private flagGeo: THREE.BufferGeometry | null = null;
  private bannerGeo: THREE.BufferGeometry | null = null;
  private teamMats: THREE.Material[] = [];
  private baseFlags: THREE.Mesh[] = [];
  private carried: THREE.Mesh[] = [];
  private locked: THREE.Mesh[] = []; // one per team: the faded flag on its stand while it can't be stolen
  private banners: THREE.InstancedMesh[] = [];
  private fire: BrazierFire | null = null;
  private blasts: Blast[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private lastFx = 0;
  private launches = new BallLaunches(); // AD8: balls drawn from the muzzle flash that fired them
  private off = { x: 0, y: 0, z: 0 };

  constructor() {
    const dot = dotTexture();
    this.glow = new Particles(1400, dot, true);
    this.smoke = new Particles(900, dot, false);
    this.group.add(this.glow.points, this.smoke.points);
    // musket balls and pellets: unlit hot tracers stretched along their flight (AD5; round enough not to read as a
    // polygon); the muzzle flash and smoke come from the gun (longGuns.ts); shells and bombs are iron balls
    this.balls = new Batch(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }), 400, "ff-balls");
    this.balls.mesh.setColorAt(0, new THREE.Color(BALL_LOOK.ball));
    this.irons = new Batch(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: "#2a2826", roughness: 0.45, metalness: 0.7 }), 64, "ff-irons");
    this.group.add(this.balls.mesh, this.irons.mesh);
  }

  /** Loads the props (CC0 files, kit pieces). The scene draws without them until they are in. */
  async load(): Promise<void> {
    const [barrel, pot, planks, flag, banner, atlas, wool] = await Promise.all([
      glbMesh(`${base()}models/flintlock/barrel.glb`),
      glbMesh(`${base()}models/flintlock/tar-pot.glb`), loadTex("art-textures/flintlock/weathered_planks_diff_512.jpg"),
      kitPiece("flag"), kitPiece("flag-banner-long"), loadTex("art-textures/flintlock/decals.png"), loadTex(WOOL_PATH)]);
    // powder barrel: staves painted dull red; keg: the same barrel smaller, unpainted dark oak
    const red = barrel.mat.clone(); red.color.set("#c0604c"); red.roughness = 0.8;
    const oak = barrel.mat.clone(); oak.color.set("#7a6450"); oak.roughness = 0.85;
    this.barrels = new Batch(barrel.geo, red, 24, "ff-barrels");
    this.kegs = new Batch(barrel.geo, oak, 24, "ff-kegs");
    const plank = new THREE.MeshStandardMaterial({ map: planks, color: "#b9a48a", roughness: 0.9 });
    this.mantlets = new Batch(paviseGeometry(), plank, 24, "ff-mantlets");
    const f = flaskGeometry();
    this.glass = new Batch(f.glass, new THREE.MeshStandardMaterial({ color: "#d8ece6", roughness: 0.08, transparent: true, opacity: 0.4, depthWrite: false }), 8, "ff-flask");
    this.liquid = new Batch(f.liquid, new THREE.MeshBasicMaterial({ color: "#ffffff" }), 8, "ff-liquid");
    this.liquid.mesh.setColorAt(0, new THREE.Color());
    this.cork = new Batch(f.cork, new THREE.MeshStandardMaterial({ color: "#8a6a48", roughness: 0.95 }), 8, "ff-cork");
    this.pots = new Batch(pot.geo, pot.mat, 32, "ff-pots");
    // scorch (lit, matte) and tar (lit, wet) decals: one atlas, per-instance cell and alpha
    this.scorch = this.decals(atlas, 1, SCORCH_SLOTS, "ff-scorch");
    this.tar = this.decals(atlas, 0.15, TAR_SLOTS, "ff-tar");
    this.tarAlpha = this.tar.mesh.geometry.getAttribute("aDecal") as THREE.InstancedBufferAttribute;
    // the flag rooms: kit flag and banners in team-dyed wool (weave + folds), undyed trim, no emblem, the flag's pole
    // dark weathered wood (flintlockCloth.ts); the braziers are the arena's (flintlockArenaView.ts, in its stone set)
    clothAttrs(flag, "flag");
    clothAttrs(banner, "banner");
    wool.colorSpace = THREE.NoColorSpace; // a plain multiplier, no sRGB decode (only the cloth uses this file)
    this.flagGeo = flag;
    this.bannerGeo = banner;
    this.teamMats = DYES.map((d, t) => clothMaterial(d, t, wool, planks));
    for (const b of [this.barrels, this.kegs, this.mantlets, this.cork, this.liquid, this.glass, this.pots, this.scorch, this.tar]) this.group.add(b.mesh);
    // L9: the carried flags exist from the start (hidden), so the first flag pickup creates nothing
    for (let i = 0; i < CARRIED_SLOTS; i++) {
      const o = this.carried[i] = new THREE.Mesh(flag, this.teamMats[i]);
      o.scale.setScalar(SIZES.flag / 0.87 * ROOM.carried);
      o.name = `ff-carried-${i}`;
      o.visible = false;
      this.group.add(o);
    }
    for (const t of [0, 1]) {
      const m = clothMaterial(DYES[t], t, wool, planks);
      m.transparent = true;
      m.opacity = LOCKED_ALPHA;
      const o = this.locked[t] = new THREE.Mesh(flag, m);
      o.scale.setScalar(SIZES.flag / 0.87);
      o.name = `ff-locked-${t}`;
      o.visible = false;
      this.group.add(o);
    }
    this.textures = [planks, atlas, wool, barrel.mat.map, pot.mat.map].filter((t): t is THREE.Texture => !!t);
    this.ready = true;
  }

  private decals(atlas: THREE.Texture, roughness: number, slots: number, name: string): Batch {
    const g = new THREE.BufferGeometry(); // a flat unit quad (2 triangles) on the ground
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 1, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aDecal", new THREE.InstancedBufferAttribute(new Float32Array(slots * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.MeshStandardMaterial({ map: atlas, roughness, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aDecal; varying float vDecalA;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vMapUv * vec2(0.25, 0.5) + aDecal.xy;\n#endif\nvDecalA = aDecal.z;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vDecalA;")
        .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= vDecalA;");
    };
    mat.customProgramCacheKey = () => "ff-decal";
    const b = new Batch(g, mat, slots, name);
    b.mesh.count = 0;
    return b;
  }

  /** The flag rooms (once per arena, flintlockRooms.ts roomLayout): the base flags (one Mesh per team: they sway and
   *  hide while away), the banners (one InstancedMesh per team, two each) and the braziers' fire. 4 draw calls. */
  rooms(R: Rooms, into: THREE.Object3D) {
    if (!this.flagGeo || !this.bannerGeo) return;
    this.clearRooms();
    for (const f of R.flags) {
      const flag = new THREE.Mesh(this.flagGeo, this.teamMats[f.team]);
      flag.scale.setScalar(SIZES.flag / 0.87);
      flag.position.set(f.x, f.y, f.z);
      flag.rotation.y = flagSway(0, f.team);
      flag.name = `ff-baseflag-${f.team}`;
      this.baseFlags[f.team] = flag;
      into.add(flag);
    }
    const { m, q, v, s } = this;
    R.banners.forEach((list, t) => {
      const im = new THREE.InstancedMesh(this.bannerGeo!, this.teamMats[t], list.length);
      list.forEach((a, i) => im.setMatrixAt(i, m.compose(v.set(a.x, a.y, a.z), q.setFromAxisAngle(s.set(0, 1, 0), a.rotY), s.setScalar(BANNER_SCALE))));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.name = `ff-banners-${t}`;
      im.matrixAutoUpdate = false;
      im.updateMatrix();
      this.banners.push(im);
      into.add(im);
    });
    this.fire = new BrazierFire(R.fires, this.glow, this.smoke);
  }

  /** Per frame: the dynamic things from the server's view (g: fl, pu, br, kg, m, pr) plus carried flags. */
  update(now: number, dt: number, g: any, ground: (x: number, y: number) => number,
    carriers: { id?: string; x: number; y: number; a: number; carry: number; jz?: number }[],
    drawn?: (id: string) => number | null) {
    const { m, q, v, s, c } = this;
    // shots in flight
    this.balls.begin(); this.irons.begin(); this.pots?.begin();
    const off = this.off;
    for (const p of g.pr ?? []) {
      let [, x, y, z] = p;
      const [id, , , , vx, vy, vz, k] = p;
      if (k !== "tar" && this.launches.offset(id, x, y, now, off, vx, vy)) { x += off.x; y += off.y; z += off.z; }
      v.set(vx, vz, vy);
      const sp = v.length() || 1;
      if (k === "ball" || k === "pellet") {
        q.setFromUnitVectors(s.set(1, 0, 0), v.divideScalar(sp));
        const pel = k === "pellet", r = pel ? BALL_LOOK.pelletR : BALL_LOOK.ballR;
        m.compose(s.set(x, z, y), q, v.set(r * (pel ? BALL_LOOK.pelletStretch : BALL_LOOK.stretch), r, r));
        this.balls.add(m, c.set(k === "pellet" ? BALL_LOOK.pellet : BALL_LOOK.ball));
      } else if (k === "tar" && this.pots) {
        q.setFromEuler(new THREE.Euler(now / 160, now / 230, 0));
        m.compose(s.set(x, z, y), q, v.setScalar(16 / 0.63));
        this.pots.add(m);
      } else {
        const r = k === "shell" ? 9 : 7;
        m.compose(s.set(x, z, y), q.identity(), v.setScalar(r));
        this.irons.add(m);
        this.glow.emit({ x, y: z + r, z: y, life: 0.25, size: 7, endSize: 2, color: "#ffd27a", endColor: "#ff6a1a", spread: 12 });
        if (now - this.lastFx > 80) this.smoke.emit({ x, y: z, z: y, life: 1.2, size: 10, endSize: 26, color: "#8a8378", alpha: 0.35, spread: 4 });
      }
    }
    this.balls.end(); this.irons.end(); this.pots?.end();
    this.launches.prune(now);
    if (!this.ready) { this.tick(now, dt); return; }
    // barrels, kegs (fuse spark while lit), mantlets
    this.barrels.begin(); this.kegs.begin(); this.mantlets.begin();
    for (const [x, y] of g.br ?? []) this.barrels.add(m.compose(s.set(x, ground(x, y), y), q.identity(), v.setScalar(SIZES.barrel / 0.933)));
    for (const k of g.kg ?? []) {
      const gy = ground(k.x, k.y);
      this.kegs.add(m.compose(s.set(k.x, gy, k.y), q.identity(), v.setScalar(SIZES.keg / 0.933)));
      this.glow.emit({ x: k.x, y: gy + SIZES.keg + 3, z: k.y, vy: 30, life: 0.3, size: 6, endSize: 1, color: "#ffe08a", endColor: "#ff5a1a", spread: 20 });
    }
    for (const mt of g.m ?? []) {
      const [x, y, w, h] = mt.r, cx = x + w / 2, cy = y + h / 2, along = w >= h;
      q.setFromAxisAngle(s.set(0, 1, 0), along ? 0 : Math.PI / 2);
      this.mantlets.add(m.compose(s.set(cx, ground(cx, cy), cy), q, v.set(Math.max(w, h), SIZES.mantlet, Math.min(w, h) * 2)));
    }
    this.barrels.end(); this.kegs.end(); this.mantlets.end();
    // power-up flasks: upright, rocking gently, never spinning or floating; a mote rises from the cork
    this.glass.begin(); this.liquid.begin(); this.cork.begin();
    for (const p of g.pu ?? []) {
      if (!p.k) continue;
      q.setFromEuler(new THREE.Euler(0.1 * Math.sin(now / 520 + p.x), 0, 0.1 * Math.sin(now / 610 + p.y)));
      m.compose(s.set(p.x, ground(p.x, p.y), p.y), q, v.setScalar(1));
      this.glass.add(m); this.cork.add(m); this.liquid.add(m, c.set(POWER_LOOK[p.k]?.color ?? "#ffffff"));
      if (Math.floor(now / 400) !== Math.floor((now - dt * 1000) / 400))
        this.glow.emit({ x: p.x, y: ground(p.x, p.y) + 30, z: p.y, vy: 18, life: 1.1, size: 5, endSize: 2, color: POWER_LOOK[p.k]?.color ?? "#fff", spread: 2 });
    }
    this.glass.end(); this.liquid.end(); this.cork.end();
    // base flags: on the stand when home or dropped, swaying slowly (never spinning); carried flags ride the carrier
    // (faded while it is locked after a capture)
    const home = [false, false];
    for (const o of this.locked) o.visible = false;
    for (const f of g.fl ?? []) {
      if (!this.baseFlags[f.tm]) continue;
      if (f.st === "carried" || f.st === "away") continue;
      const lock = lockLeft(f) > 0, o = lock ? this.locked[f.tm] : this.baseFlags[f.tm];
      if (lock) o.visible = true; else home[f.tm] = true;
      o.position.set(f.x, ground(f.x, f.y), f.y);
      o.rotation.y = flagSway(now, f.tm); // one matrix per flag, slow, never spins
    }
    this.baseFlags.forEach((o, t) => { if (o) o.visible = home[t]; });
    let i = 0;
    for (const p of carriers) {
      if (p.carry < 0) continue;
      const o = this.carried[i];
      if (!o) break; // the pool (CARRIED_SLOTS, one per flag): nothing is created mid-match
      o.material = this.teamMats[p.carry] ?? this.teamMats[0];
      o.visible = true;
      const gz = (p.id !== undefined ? drawn?.(p.id) : null) ?? ground(p.x, p.y); // the carrier's eased ground
      o.position.set(p.x - Math.cos(p.a) * 10, gz + overFeet(p.jz, FLAG_LIFT), p.y - Math.sin(p.a) * 10); // rides the jump
      const side = o.userData.side = carriedSide(p.a, o.userData.side ?? 1); // the cloth faces the camera, trailing the run
      o.rotation.set(0.08 * Math.sin(now / 180), carriedYaw(side, now), 0);
      i++;
    }
    for (; i < this.carried.length; i++) this.carried[i].visible = false;
    // braziers burn: the Effects-page fire on the pools, fixed rates, nothing allocated (flintlockRooms.ts)
    this.fire?.update(dt);
    // tar fades
    const a = this.tarAlpha;
    for (let k = 0; k < TAR_SLOTS; k++) a.setZ(k, Math.max(0, 1 - (now - this.tarT0[k]) / TAR_LIFE));
    a.needsUpdate = true;
    this.tick(now, dt);
  }

  private tick(now: number, dt: number) {
    if (now - this.lastFx > 80) this.lastFx = now;
    this.blasts = this.blasts.filter((b) => now - b.t0 < 600);
    this.glow.update(dt);
    this.smoke.update(dt);
  }

  /** Every pooled mesh, so the load gate can compile and upload them all at once (L9). */
  pools(): THREE.Mesh[] {
    if (!this.ready) return [this.balls.mesh, this.irons.mesh];
    return [this.balls, this.irons, this.barrels, this.kegs, this.mantlets, this.glass, this.liquid, this.cork, this.pots, this.scorch, this.tar]
      .map((b) => b.mesh as THREE.Mesh).concat(this.carried, this.locked);
  }

  /** L9: for the load gate's one hidden draw, every pool shows one instance (and the carried flags show), so the draw
   *  links every program and uploads every buffer; `false` puts them back. Nothing of it is ever seen: the HUD's
   *  loading line is up and the frame is never copied to the game canvas. */
  warm(on: boolean) {
    for (const o of this.pools()) {
      if ((o as THREE.InstancedMesh).isInstancedMesh) {
        const im = o as THREE.InstancedMesh;
        if (on) { im.userData.warmCount = im.count; im.count = Math.max(1, im.count); }
        else if (im.userData.warmCount !== undefined) { im.count = im.userData.warmCount; delete im.userData.warmCount; }
      } else if (on) { o.userData.warmVisible = o.visible; o.visible = true; }
      else if (o.userData.warmVisible !== undefined) { o.visible = o.userData.warmVisible; delete o.userData.warmVisible; }
    }
  }

  setViewportHeight(px: number) { this.glow.setViewportHeight(px); this.smoke.setViewportHeight(px); }

  /** An explosion (the Effects-page recipe without its light): flame burst, smoke column, sparks; scaled to r. */
  blast(x: number, y: number, z: number, r: number, now: number) {
    if (this.blasts.length >= MAX_BLASTS) this.blasts.shift();
    this.blasts.push({ t0: now, x, y, z, r });
    const k = r / 120, big = r >= 180;
    const rnd = () => Math.random() * 2 - 1;
    for (let i = 0; i < Math.round(28 * k + 14); i++) {
      this.glow.emit({ x, y: z + 10, z: y, vx: rnd() * r * 1.4, vy: Math.random() * r * 1.4, vz: rnd() * r * 1.4, drag: 3,
        life: 0.55, size: r * 0.45, endSize: r * 0.7, color: "#fff0b0", endColor: "#ff5a14", gravity: -40 });
    }
    for (let i = 0; i < Math.round((big ? 26 : 14) * k + 8); i++) {
      this.smoke.emit({ x: x + rnd() * r * 0.3, y: z + 20, z: y + rnd() * r * 0.3, vx: rnd() * r * 0.3, vy: (big ? 120 : 60) + Math.random() * 60,
        vz: rnd() * r * 0.3, drag: 1, life: big ? 3.2 : 2.2, size: r * 0.4, endSize: r * 1.1, color: "#4a4440", endColor: "#7d776f", alpha: 0.55, gravity: -10 });
    }
    for (let i = 0; i < Math.round(20 * k + 10); i++) {
      this.glow.emit({ x, y: z + 10, z: y, vx: rnd() * r * 3, vy: 80 + Math.random() * r * 2.5, vz: rnd() * r * 3, life: 0.9,
        size: 4, endSize: 2, color: "#ffd27a", endColor: "#ff7a1e", gravity: 600, drag: 0.3 });
    }
  }

  /** A scorch mark that stays for the match (newest 60; random cell, turn and 0.9-1.1 size). */
  mark(x: number, y: number, gy: number, r: number) {
    if (!this.scorch) return;
    const i = this.scorchAt++ % SCORCH_SLOTS;
    this.q.setFromAxisAngle(this.s.set(0, 1, 0), Math.random() * Math.PI * 2);
    this.scorch.mesh.setMatrixAt(i, this.m.compose(this.v.set(x, gy + 0.6, y), this.q, this.s.setScalar(r * (0.9 + Math.random() * 0.2))));
    const a = this.scorch.mesh.geometry.getAttribute("aDecal") as THREE.InstancedBufferAttribute;
    a.setXYZ(i, Math.floor(Math.random() * 4) * 0.25, 0.5, 1);
    a.needsUpdate = true;
    this.scorch.mesh.count = Math.min(SCORCH_SLOTS, this.scorchAt);
    this.scorch.mesh.instanceMatrix.needsUpdate = true;
  }

  /** A tar splat that fades over 2.6 s (32 slots, the oldest reused). */
  splat(x: number, y: number, gy: number, r: number, now: number) {
    if (!this.tar) return;
    const i = this.tarAt++ % TAR_SLOTS;
    this.q.setFromAxisAngle(this.s.set(0, 1, 0), Math.random() * Math.PI * 2);
    this.tar.mesh.setMatrixAt(i, this.m.compose(this.v.set(x, gy + 0.7, y), this.q, this.s.setScalar(r)));
    this.tarAlpha.setXYZ(i, Math.floor(Math.random() * 2) * 0.25, 0, 1);
    this.tarT0[i] = now;
    this.tar.mesh.count = Math.min(TAR_SLOTS, this.tarAt);
    this.tar.mesh.instanceMatrix.needsUpdate = true;
  }

  /** A small bright spark (a shot passing through a Gunner in their spawn grace): pooled glow particles. */
  spark(x: number, y: number, gy: number) {
    this.glow.emit({ x, y: gy + 40, z: y, life: 0.35, size: 14, endSize: 4, color: "#fff7c2", endColor: "#ffd34a",
      spread: 140, count: 6, gravity: 300 });
  }

  /** A shot fired from the server origin (x, y) whose muzzle flash sat (dx, dz-up, dy) off it (AD8). */
  launch(x: number, y: number, dx: number, dz: number, dy: number, now: number) { this.launches.add(x, y, dx, dy, dz, now); }

  /** A small smoke puff (a ball hitting a wall). */
  puff(x: number, y: number, gy: number) {
    this.smoke.emit({ x, y: gy + 40, z: y, life: 0.8, size: 10, endSize: 24, color: "#b9b2a6", alpha: 0.5, spread: 20, count: 3 });
  }

  clearRooms() {
    for (const f of this.baseFlags) f?.removeFromParent();
    this.baseFlags = [];
    for (const b of this.banners) { b.removeFromParent(); b.dispose(); }
    this.banners = [];
    this.fire = null;
  }
}
