// Flintlock Flags' 3D view (three.js), copied each frame into the game's 2D canvas like Chonk Sticks' orcs, so the
// shared HUD and the 2D name plates sit on top. The look follows the genre's (review page, 2026-12-11): a high, steep,
// slightly tilted camera; a muted stone stage with railings on cliff edges and white paint on ramps; glowing team
// circles under the flags; big blasts (flintlockFxLogic.ts: flash, fireballs, smoke, sparks, a shockwave) leave scorch
// marks that fade; bombs fly as fused grenades, mortar shells as cannonballs, tar as clay pots.
// Gunners: the plan-18 Gunner (private art, /art/characters/game/gunner.glb + /art/characters/guns/game/blunderbuss.glb)
// when the art image has it; until then (and in local dev) a placeholder Gunner of simple shapes, same interface.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { Heights, POWER_LOOK, Ring, TEAM, rayGround, tileBox, type Static } from "./flintlockLogic";
import { RING_MS, explosionParts, fireColor, partAlpha, partAt, scorchAlpha, type Part, type PartKind } from "./flintlockFxLogic";

const WALL_DRAW = 110; // walls block everything on the server; drawn lower so the tilted camera sees past them
const CAM = { up: 820, back: 430, fov: 45 };
const BODY = 74; // a Gunner's height in world units (the server's BODY_H 72)
const base = () => (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");
export const GUNNER_URL = () => `${base()}art/characters/game/gunner.glb`;
export const GUN_URL = () => `${base()}art/characters/guns/game/blunderbuss.glb`;

export type PlayerDraw = { id: string; tm: number; x: number; y: number; a: number; moving: boolean; rolling: boolean;
  firing: boolean; carry: number; shield: boolean; buffs: string[] };
type Actor = { root: THREE.Object3D; ring: THREE.Mesh; flag: THREE.Object3D; mixer: THREE.AnimationMixer | null;
  acts: Map<string, THREE.AnimationAction>; clip: string; dying: number | null; seen: number; tm: number };
type Burst = { mesh: THREE.Mesh; t0: number; life: number; r: number };
type Blast = { x: number; y: number; gz: number; t0: number; parts: Part[]; sprites: (THREE.Sprite | null)[]; ring: THREE.Mesh; r: number };
type Scorch = { mesh: THREE.Mesh; t0: number };

export class FlintScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(CAM.fov, 1, 10, 6000);
  private scene = new THREE.Scene();
  private hs: Heights | null = null;
  private st: Static | null = null;
  private actors = new Map<string, Actor>();
  private gunner: { tpl: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; scale: number } | null = null;
  private shotMesh: THREE.InstancedMesh;
  private lobMesh: THREE.InstancedMesh;
  private bursts: Burst[] = [];
  private scorch = new Ring<Scorch>(60);
  private blasts: Blast[] = [];
  private spritePool = new Map<PartKind, THREE.Sprite[]>(); // free sprites per kind
  private fireTex = softTex(1);
  private smokeTex = smokeTexture();
  private sparkTex = radialTex("rgba(255,255,235,1)", "rgba(255,170,60,0)");
  private ringMat = new THREE.MeshBasicMaterial({ color: "#ffe2b0", transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  private ringGeo = new THREE.RingGeometry(0.82, 1, 48);
  // grenades (Powder bomb): a small iron ball with a brass fuse neck and a lit, sparking fuse; tar: a clay pot
  private grenadeGeo = new THREE.SphereGeometry(6.5, 14, 10);
  private neckGeo = new THREE.CylinderGeometry(2.2, 2.8, 4, 10);
  private ironMat = new THREE.MeshStandardMaterial({ color: "#1d1d20", roughness: 0.35, metalness: 0.6 });
  private brassMat = new THREE.MeshStandardMaterial({ color: "#c9a04a", roughness: 0.3, metalness: 0.9 });
  private potMat = new THREE.MeshStandardMaterial({ color: "#8a5a32", roughness: 0.9 });
  private trailT = 0;
  private scorchTex = radialTex("rgba(20,14,10,0.85)", "rgba(20,14,10,0)");
  private flashTex = radialTex("rgba(255,230,160,1)", "rgba(255,120,30,0)");
  private dyn = new THREE.Group(); // flags, power-ups, barrels, mantlets, kegs: rebuilt cheaply each frame from pools
  private pools = new Map<string, THREE.Object3D[]>();
  private used = new Map<string, number>();
  private look = new THREE.Vector3();
  private dead = false;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor("#14171a");
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.scene.fog = new THREE.Fog("#14171a", 1400, 2600);
    const sun = new THREE.DirectionalLight("#fff0dc", 2.6);
    sun.position.set(-600, 1200, 400);
    this.scene.add(sun, new THREE.HemisphereLight("#dfe8f2", "#3a3530", 1.4), this.dyn);
    const ball = new THREE.SphereGeometry(4, 8, 6);
    this.shotMesh = new THREE.InstancedMesh(ball, new THREE.MeshBasicMaterial({ color: "#fff2c0" }), 400);
    this.lobMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(9, 10, 8), new THREE.MeshStandardMaterial({ color: "#2b2522", roughness: 0.6 }), 64);
    this.shotMesh.frustumCulled = this.lobMesh.frustumCulled = false;
    this.scene.add(this.shotMesh, this.lobMesh);
    const loader = new GLTFLoader();
    Promise.all([loader.loadAsync(GUNNER_URL()), loader.loadAsync(GUN_URL()).catch(() => null)]).then(([g, gun]) => {
      if (this.dead) return;
      const model = g.scene;
      const box = new THREE.Box3().setFromObject(model, true);
      const h = box.max.y - box.min.y || 1;
      model.position.y = -box.min.y;
      if (gun) attachGun(model, gun.scene);
      const wrap = new THREE.Group();
      wrap.add(model);
      this.gunner = { tpl: wrap, clips: new Map(g.animations.map((c) => [c.name, c])), scale: BODY / h };
      for (const [id, a] of this.actors) { this.scene.remove(a.root); this.actors.delete(id); } // swap placeholders out
    }).catch(() => { /* no art here (local dev, or the arcade art image lacks the Gunner): placeholders stay */ });
  }

  get usingArt() { return this.gunner !== null; }

  /** Build the arena from the server's static info (once per connection). */
  arena(st: Static) {
    if (this.st && this.st.arena === st.arena) return;
    this.st = st;
    const hs = (this.hs = new Heights(st.grid, st.tile, st.lh, st.wall_h));
    const T = st.tile;
    const groups: Record<string, THREE.Matrix4[]> = { l0: [], l1: [], l2: [], ramp: [], wall: [], rail: [] };
    const m = new THREE.Matrix4();
    for (let cy = 0; cy < hs.rows; cy++) for (let cx = 0; cx < hs.cols; cx++) {
      const lv = hs.levelAt(cx, cy);
      const { top, h } = tileBox(lv, st.lh, WALL_DRAW); // the top is exactly the ground the rest of the scene uses
      const key = lv === null ? "wall" : lv === 0.5 || lv === 1.5 ? "ramp" : `l${lv}`;
      groups[key].push(m.clone().compose(new THREE.Vector3((cx + 0.5) * T, top - h / 2, (cy + 0.5) * T), new THREE.Quaternion(),
        new THREE.Vector3(T, h, T)));
      if (lv !== null && lv >= 1) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!hs.cliff(cx, cy, dx, dy)) continue; // a metal railing along the cliff edge (the genre's look)
        const px = (cx + 0.5 + dx * 0.47) * T, pz = (cy + 0.5 + dy * 0.47) * T;
        groups.rail.push(m.clone().compose(new THREE.Vector3(px, lv * st.lh + 9, pz), new THREE.Quaternion(),
          new THREE.Vector3(dx ? 3 : T, 18, dx ? T : 3)));
      }
    }
    const box = new THREE.BoxGeometry(1, 1, 1);
    const mats: Record<string, THREE.Material> = {
      l0: new THREE.MeshStandardMaterial({ color: "#5b5d5c", roughness: 0.95, map: gridTex("#5b5d5c", "#4f5150") }),
      l1: new THREE.MeshStandardMaterial({ color: "#77716a", roughness: 0.9, map: gridTex("#77716a", "#69635c") }),
      l2: new THREE.MeshStandardMaterial({ color: "#8e8679", roughness: 0.9, map: gridTex("#8e8679", "#7e766a") }),
      ramp: new THREE.MeshStandardMaterial({ color: "#7d7a72", roughness: 0.85, map: rampTex() }),
      wall: new THREE.MeshStandardMaterial({ color: "#3f3b36", roughness: 1 }),
      rail: new THREE.MeshStandardMaterial({ color: "#9aa3ab", metalness: 0.6, roughness: 0.4 }),
    };
    for (const [k, list] of Object.entries(groups)) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(box, mats[k], list.length);
      list.forEach((mx, i) => im.setMatrixAt(i, mx));
      this.scene.add(im);
    }
    // the flag rooms: a glowing circle in the team's colour (the genre's rune circles)
    st.bases.forEach(([x, y], t) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(st.capture_r - 10, st.capture_r, 48),
        new THREE.MeshBasicMaterial({ color: TEAM[t], transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, hs.ground(x, y) + 1.5, y);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(st.capture_r, 48),
        new THREE.MeshBasicMaterial({ color: TEAM[t], transparent: true, opacity: 0.18, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(x, hs.ground(x, y) + 1, y);
      this.scene.add(ring, glow);
    });
  }

  ground(x: number, y: number) { return this.hs ? this.hs.ground(x, y) : 0; }

  resize(w: number, h: number, dpr: number) {
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    const c = this.renderer.domElement;
    if (c.width !== W || c.height !== H) {
      this.renderer.setSize(W, H, false);
      this.camera.aspect = W / H;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Point the camera at a world spot (follow you; watchers: the middle). */
  follow(x: number, y: number, far = false) {
    const k = far ? 1.9 : 1;
    this.look.lerp(new THREE.Vector3(x, this.ground(x, y), y), this.look.lengthSq() ? 0.18 : 1);
    this.camera.position.set(this.look.x, this.look.y + CAM.up * k, this.look.z + CAM.back * k);
    this.camera.lookAt(this.look);
  }

  /** The world point under a canvas pixel (CSS px), or null. */
  pick(px: number, py: number, w: number, h: number): { x: number; y: number } | null {
    if (!this.hs) return null;
    const v = new THREE.Vector3((px / w) * 2 - 1, -(py / h) * 2 + 1, 0.5).unproject(this.camera);
    const o = this.camera.position;
    const d = v.sub(o).normalize();
    return rayGround({ x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, this.hs, WALL_DRAW);
  }

  /** Canvas position (CSS px) of a world point `lift` units above the ground. */
  toScreen(x: number, y: number, lift: number, w: number, h: number): { x: number; y: number; on: boolean } {
    const v = new THREE.Vector3(x, this.ground(x, y) + lift, y).project(this.camera);
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, on: v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 };
  }

  // ------------------------------------------------------------------ Gunners
  private make(tm: number): Actor {
    let root: THREE.Object3D, mixer: THREE.AnimationMixer | null = null;
    const acts = new Map<string, THREE.AnimationAction>();
    if (this.gunner) {
      const inner = SkeletonUtils.clone(this.gunner.tpl);
      inner.scale.setScalar(this.gunner.scale);
      inner.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
      root = new THREE.Group();
      root.add(inner);
      mixer = new THREE.AnimationMixer(inner);
      for (const [name, clip] of this.gunner.clips) {
        const a = mixer.clipAction(clip);
        if (name === "die" || name === "attack" || name === "roll" || name === "hit") { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
        acts.set(name, a);
      }
    } else root = placeholderGunner(tm);
    const ring = new THREE.Mesh(new THREE.RingGeometry(20, 25, 28),
      new THREE.MeshBasicMaterial({ color: TEAM[tm], transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 1;
    const flag = flagModel(TEAM[1 - tm], 0.55);
    flag.position.set(-6, 30, -10);
    flag.visible = false;
    const holder = new THREE.Group();
    holder.add(root, ring, flag);
    this.scene.add(holder);
    const a: Actor = { root: holder, ring, flag, mixer, acts, clip: "", dying: null, seen: 0, tm };
    this.play(a, "idle");
    return a;
  }

  private play(a: Actor, clip: string) {
    if (a.clip === clip || !a.mixer) { a.clip = clip; return; }
    const next = a.acts.get(clip) ?? a.acts.get("idle");
    const prev = a.acts.get(a.clip);
    if (!next) return;
    next.reset().fadeIn(0.15).play();
    prev?.fadeOut(0.15);
    a.clip = clip;
  }

  died(id: string) {
    const a = this.actors.get(id);
    if (a && a.dying === null) {
      a.dying = performance.now();
      a.flag.visible = false;
      this.play(a, "die");
    }
  }

  // ------------------------------------------------------------------ the frame
  draw(now: number, dt: number, players: PlayerDraw[], g: any) {
    if (!this.hs || !this.st) return;
    const stamp = now;
    for (const p of players) {
      let a = this.actors.get(p.id);
      if (!a || a.tm !== p.tm) { if (a) this.scene.remove(a.root); a = this.make(p.tm); this.actors.set(p.id, a); }
      if (a.dying !== null) { a.dying = null; this.play(a, "idle"); } // respawned
      a.seen = stamp;
      a.root.visible = true;
      a.root.position.set(p.x, this.ground(p.x, p.y), p.y);
      a.root.rotation.y = Math.PI / 2 - p.a; // model faces +Z; world angle 0 = +x
      a.flag.visible = p.carry >= 0;
      (a.ring.material as THREE.MeshBasicMaterial).opacity = p.shield ? 0.35 + 0.3 * Math.sin(now / 90) : 0.85;
      this.play(a, p.rolling ? "roll" : p.firing ? "attack" : p.moving ? "run" : "aim");
      if (!a.mixer) bob(a.root, p.moving, now);
    }
    for (const [id, a] of this.actors) {
      if (a.seen === stamp) { a.mixer?.update(dt); continue; }
      if (a.dying !== null && now - a.dying < 2500) { a.mixer?.update(dt); if (!a.mixer) a.root.rotation.z = Math.min(1.4, (now - a.dying) / 300); continue; }
      a.root.visible = false; // out of sight (fog) or gone
      if (a.dying !== null || now - a.seen > 30000) { this.scene.remove(a.root); this.actors.delete(id); }
    }
    this.things(g, now);
    this.shots(g.pr ?? [], now);
    this.tickBursts(now);
    this.renderer.render(this.scene, this.camera);
  }

  private take(kind: string, make: () => THREE.Object3D): THREE.Object3D {
    const list = this.pools.get(kind) ?? [];
    this.pools.set(kind, list);
    const i = this.used.get(kind) ?? 0;
    this.used.set(kind, i + 1);
    if (!list[i]) { list[i] = make(); this.dyn.add(list[i]); }
    list[i].visible = true;
    return list[i];
  }

  private things(g: any, now: number) {
    this.used.clear();
    for (const f of g.fl ?? []) {
      if (f.st === "carried" || f.st === "away") continue;
      const o = this.take(`flag${f.tm}`, () => flagModel(TEAM[f.tm], 1));
      o.position.set(f.x, this.ground(f.x, f.y), f.y);
      o.rotation.y = now / 900;
    }
    for (const p of g.pu ?? []) {
      if (!p.k) continue;
      const o = this.take(`pu-${p.k}`, () => new THREE.Mesh(new THREE.IcosahedronGeometry(11),
        new THREE.MeshStandardMaterial({ color: POWER_LOOK[p.k]?.color ?? "#fff", emissive: POWER_LOOK[p.k]?.color ?? "#fff", emissiveIntensity: 0.6 })));
      o.position.set(p.x, this.ground(p.x, p.y) + 22 + 5 * Math.sin(now / 300), p.y);
      o.rotation.set(now / 700, now / 500, 0);
    }
    for (const [x, y] of g.br ?? []) {
      const o = this.take("barrel", () => new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 36, 14),
        new THREE.MeshStandardMaterial({ color: "#8a3b22", roughness: 0.7 })));
      o.position.set(x, this.ground(x, y) + 18, y);
    }
    for (const mt of g.m ?? []) {
      const [x, y, w, h] = mt.r;
      const o = this.take("mantlet", () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: "#7a5532", roughness: 0.9 })));
      o.scale.set(w, 70, h);
      o.position.set(x + w / 2, this.ground(x + w / 2, y + h / 2) + 35, y + h / 2);
    }
    for (const k of g.kg ?? []) {
      const o = this.take("keg", () => new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 26, 12),
        new THREE.MeshStandardMaterial({ color: "#5a3c22", emissive: "#ff3b1a", emissiveIntensity: 0 })));
      o.position.set(k.x, this.ground(k.x, k.y) + 13, k.y);
      ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = Math.sin(now / Math.max(40, k.fuse * 60)) > 0.6 ? 0.8 : 0;
    }
    for (const [kind, list] of this.pools) {
      const n = this.used.get(kind) ?? 0;
      for (let i = n; i < list.length; i++) list[i].visible = false;
    }
  }

  private shots(pr: any[], now: number) {
    const m = new THREE.Matrix4();
    const trail = now - this.trailT > 45; // a smoke puff behind lobbed things ~20 times a second
    if (trail) this.trailT = now;
    let n = 0, l = 0;
    for (const s of pr) {
      const [, x, y, z, , , , k] = s;
      if (k === "ball" || k === "pellet") {
        if (n < 400) this.shotMesh.setMatrixAt(n++, m.makeScale(k === "pellet" ? 0.7 : 1.1, 1, 1).setPosition(x, z, y));
      } else if (k === "shell") {
        if (l < 64) this.lobMesh.setMatrixAt(l++, m.makeScale(1, 1, 1).setPosition(x, z, y));
        if (trail) this.puff(x, y, z, "smoke", 14, 600);
      } else {
        const o = this.take(k === "tar" ? "tarpot" : "grenade", () => k === "tar" ? this.makePot() : this.makeGrenade());
        o.position.set(x, z, y);
        o.rotation.set(now / 90 + s[0], now / 140, 0); // tumbles in flight
        if (k !== "tar") {
          const spark = o.userData.spark as THREE.Sprite;
          spark.scale.setScalar(10 + 6 * Math.random()); // the fuse sputters
          if (trail) this.puff(x, y, z + 6, "smoke", 9, 500);
        }
      }
    }
    for (const kind of ["grenade", "tarpot"]) {
      const list = this.pools.get(kind) ?? [];
      for (let i = this.used.get(kind) ?? 0; i < list.length; i++) list[i].visible = false;
    }
    this.shotMesh.count = n;
    this.lobMesh.count = l;
    this.shotMesh.instanceMatrix.needsUpdate = this.lobMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------ effects
  /** An explosion: a fireball that grows and fades, and a scorch mark that stays. */
  boom(x: number, y: number, r: number, now: number) {
    const parts = explosionParts(r);
    const ring = new THREE.Mesh(this.ringGeo, this.ringMat.clone());
    ring.rotation.x = -Math.PI / 2;
    const gz = this.ground(x, y);
    ring.position.set(x, gz + 2, y);
    this.scene.add(ring);
    this.blasts.push({ x, y, gz, t0: now, parts, sprites: parts.map(() => null), ring, r });
    this.decal(x, y, r * 0.85, this.scorchTex, true, now);
  }

  /** A lone particle (a trail puff): a one-part blast with no ring. */
  private puff(x: number, y: number, z: number, kind: PartKind, size: number, life: number) {
    const p: Part = { kind, x: 0, y: 0, z, vx: 0, vy: 0, vz: 12, s0: size, s1: size * 2.4, delay: 0, life, grav: 0, drag: 0 };
    this.blasts.push({ x, y, gz: 0, t0: performance.now(), parts: [p], sprites: [null], ring: null as unknown as THREE.Mesh, r: 0 });
  }

  private sprite(kind: PartKind): THREE.Sprite {
    const free = this.spritePool.get(kind) ?? [];
    this.spritePool.set(kind, free);
    const s = free.pop();
    if (s) { s.visible = true; return s; }
    const additive = kind !== "smoke";
    const n = new THREE.Sprite(new THREE.SpriteMaterial({ map: kind === "smoke" ? this.smokeTex : kind === "spark" ? this.sparkTex : this.fireTex,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false }));
    n.renderOrder = kind === "smoke" ? 2 : 3;
    this.scene.add(n);
    return n;
  }

  private release(kind: PartKind, s: THREE.Sprite) {
    s.visible = false;
    this.spritePool.get(kind)!.push(s);
  }

  private makeGrenade(): THREE.Object3D {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.grenadeGeo, this.ironMat);
    const neck = new THREE.Mesh(this.neckGeo, this.brassMat);
    neck.position.y = 7;
    const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sparkTex, color: "#ffd27a", transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending }));
    spark.position.y = 11;
    g.add(body, neck, spark);
    g.userData.spark = spark;
    return g;
  }

  private makePot(): THREE.Object3D {
    const pts = [[0, -7], [6, -6], [8, -1], [6, 5], [3, 7], [3.5, 9]].map(([px, py]) => new THREE.Vector2(px, py));
    return new THREE.Mesh(new THREE.LatheGeometry(pts, 12), this.potMat);
  }

  flash(x: number, y: number, now: number, size = 26, color = "#ffd27a") {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, color, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending }));
    s.position.set(x, this.ground(x, y) + 46, y);
    s.scale.setScalar(size);
    this.scene.add(s);
    this.bursts.push({ mesh: s as unknown as THREE.Mesh, t0: now, life: 120, r: 0 });
  }

  splat(x: number, y: number, r: number, color: string) {
    const d = this.decal(x, y, r, radialTex(color, "rgba(0,0,0,0)"), false);
    setTimeout(() => { this.scene.remove(d); }, 2600);
  }

  private decal(x: number, y: number, r: number, tex: THREE.Texture, keep: boolean, now = 0) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    d.rotation.x = -Math.PI / 2;
    d.rotation.z = Math.random() * Math.PI * 2;
    d.position.set(x, this.ground(x, y) + 0.8, y);
    this.scene.add(d);
    if (keep) { const old = this.scorch.push({ mesh: d, t0: now }); if (old) this.scene.remove(old.mesh); }
    return d;
  }

  private tickBursts(now: number) {
    this.tickBlasts(now);
    this.bursts = this.bursts.filter((b) => {
      const p = (now - b.t0) / b.life;
      if (p >= 1) { this.scene.remove(b.mesh); return false; }
      if (b.r) {
        b.mesh.scale.setScalar(b.r * (0.3 + 0.7 * Math.sqrt(p)));
        const mat = b.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.95 * (1 - p);
        mat.color.set(p < 0.35 ? "#ffcf6a" : "#ff7a1e");
      } else (b.mesh.material as THREE.SpriteMaterial).opacity = 1 - p;
      return true;
    });
  }

  private tickBlasts(now: number) {
    const col = new THREE.Color();
    this.blasts = this.blasts.filter((b) => {
      const t = now - b.t0;
      let alive = false;
      b.parts.forEach((p, i) => {
        const at = partAt(p, t);
        let s = b.sprites[i];
        if (!at) {
          if (s && t > p.delay) { this.release(p.kind, s); b.sprites[i] = null; }
          if (t <= p.delay) alive = true;
          return;
        }
        alive = true;
        if (!s) s = b.sprites[i] = this.sprite(p.kind);
        s.position.set(b.x + at.x, b.gz + at.z, b.y + at.y);
        s.scale.setScalar(at.size);
        const mat = s.material as THREE.SpriteMaterial;
        mat.opacity = partAlpha(p.kind, at.age);
        if (p.kind === "fire") { const [r, g, bl] = fireColor(at.age); mat.color.setRGB(r * 1.6, g * 1.3, bl); }
        else if (p.kind === "smoke") mat.color.set(col.setRGB(0.22, 0.2, 0.19).lerp(new THREE.Color(0.45, 0.43, 0.41), at.age));
        else if (p.kind === "flash") mat.color.setRGB(1.6, 1.5, 1.2);
        else mat.color.setRGB(1.4, 1.1, 0.6);
      });
      if (b.ring) {
        const k = t / RING_MS;
        if (k < 1) {
          b.ring.visible = true;
          b.ring.scale.setScalar(b.r * (0.2 + 1.1 * Math.sqrt(k)));
          (b.ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
          alive = true;
        } else if (b.ring.parent) { this.scene.remove(b.ring); (b.ring.material as THREE.Material).dispose(); }
      }
      if (!alive) b.sprites.forEach((s, i) => { if (s) this.release(b.parts[i].kind, s); });
      return alive;
    });
    // scorch marks fade away (owner: "a decal on the ground that fades with time")
    for (let i = this.scorch.items.length - 1; i >= 0; i--) {
      const sc = this.scorch.items[i];
      const a = scorchAlpha(now - sc.t0);
      if (a <= 0) { this.scene.remove(sc.mesh); this.scorch.items.splice(i, 1); continue; }
      (sc.mesh.material as THREE.MeshBasicMaterial).opacity = a;
    }
  }

  destroy() {
    this.dead = true;
    this.renderer.dispose();
  }
}

// ------------------------------------------------------------------ shapes and textures
function placeholderGunner(tm: number): THREE.Object3D {
  const g = new THREE.Group();
  const leather = new THREE.MeshStandardMaterial({ color: "#5b4130", roughness: 0.8 });
  const cloak = new THREE.MeshStandardMaterial({ color: TEAM[tm], roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(11, 30, 4, 10), leather);
  body.position.y = 30;
  const hood = new THREE.Mesh(new THREE.ConeGeometry(12, 24, 10), cloak);
  hood.position.y = 62;
  const cape = new THREE.Mesh(new THREE.BoxGeometry(22, 36, 4), cloak);
  cape.position.set(0, 36, -11);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 46), new THREE.MeshStandardMaterial({ color: "#2e221a" }));
  gun.position.set(9, 40, 16);
  g.add(body, hood, cape, gun);
  return g;
}

function bob(o: THREE.Object3D, moving: boolean, now: number) {
  const inner = o.children[0];
  if (inner) inner.position.y = moving ? Math.abs(Math.sin(now / 110)) * 3 : 0;
}

function flagModel(color: string, s: number): THREE.Object3D {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 70, 6), new THREE.MeshStandardMaterial({ color: "#d9d3c7" }));
  pole.position.y = 35;
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(34, 22),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, side: THREE.DoubleSide }));
  cloth.position.set(17, 58, 0);
  g.add(pole, cloth);
  g.scale.setScalar(s);
  return g;
}

/** The game gun in the right hand (grip node at the origin, barrel along +Z, as plan 18's gun files). */
function attachGun(model: THREE.Object3D, gun: THREE.Object3D) {
  let hand: THREE.Object3D | null = null;
  model.traverse((o) => { if (!hand && /RightHand$/i.test(o.name)) hand = o; });
  if (!hand) return;
  const h = hand as THREE.Object3D;
  const ws = new THREE.Vector3();
  h.getWorldScale(ws);
  gun.scale.setScalar(1 / (ws.x || 1));
  h.add(gun);
}

function canvasTex(draw: (g: CanvasRenderingContext2D, s: number) => void, s = 64): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = s;
  draw(c.getContext("2d")!, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function gridTex(fill: string, line: string) {
  return canvasTex((g, s) => {
    g.fillStyle = fill;
    g.fillRect(0, 0, s, s);
    g.strokeStyle = line;
    g.lineWidth = 2;
    g.strokeRect(1, 1, s - 2, s - 2);
  });
}

function rampTex() { // white paint chevrons mark ramps (the genre's look)
  return canvasTex((g, s) => {
    g.fillStyle = "#7d7a72";
    g.fillRect(0, 0, s, s);
    g.fillStyle = "rgba(240,240,232,.85)";
    for (let i = 0; i < 3; i++) g.fillRect(6, 8 + i * 20, s - 12, 6);
  });
}

function radialTex(inner: string, outer: string) {
  return canvasTex((g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, inner);
    gr.addColorStop(1, outer);
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
  }, 128);
}

/** A soft white blob (tinted per sprite): fireballs. */
function softTex(_: number) {
  return canvasTex((g, sz) => {
    const gr = g.createRadialGradient(sz / 2, sz / 2, 0, sz / 2, sz / 2, sz / 2);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.35, "rgba(255,255,255,0.85)");
    gr.addColorStop(0.7, "rgba(255,255,255,0.25)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, sz, sz);
  }, 128);
}

/** A lumpy smoke puff: overlapping soft blobs, so it doesn't read as a perfect disc. */
function smokeTexture() {
  return canvasTex((g, sz) => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, d = rnd() * sz * 0.22;
      const cx = sz / 2 + Math.cos(a) * d, cy = sz / 2 + Math.sin(a) * d, r = sz * (0.16 + rnd() * 0.16);
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      gr.addColorStop(0, "rgba(255,255,255,0.5)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, sz, sz);
    }
  }, 128);
}
