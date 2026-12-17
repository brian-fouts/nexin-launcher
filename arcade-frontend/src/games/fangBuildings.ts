// Of Fire and Fang, the village in 3D (plan v1 step 5, art 5.2-5.4): the code-built timber kit for every building
// (wood and stone tiers, 3 build stages, inside the server's shade box + 0.3 m so the shadow is the server's), torches
// and braziers (a flame only where the light is lit tonight), gates whose leaves swing open for your side, the alarm
// bell swinging when rung, berry clusters on the bushes (gone when picked), pooled arrows flying a ballistic arc and
// sticking where they land, and the placement ghost (the real model, see-through). No indicators, rings or HP bars.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { palisadeSegment, torchParts } from "../art/fangLand";
import { TexCache, photoMaterial, triplanarMaterial } from "../art/fangMaterials";
import { limb } from "../art/fangTrees";
import { toScene } from "./fangLogic";
import { BOX, alongX, type BuildingRow, type Kind } from "./fangVillage";

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Mat = "bark" | "barkVc" | "planks" | "stone" | "iron" | "bronze";
type Part = [THREE.BufferGeometry, Mat];
/** Build stages 0..3 (server Building.stage): footing, half, nearly, done; the real model rising, never a ghost. */
export const STAGE_H = [0.15, 0.45, 0.75, 1];
export const MAX_ARROWS = 64;
export const STICK_S = 4;
export const GATE_OPEN_R = 3.5;

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** One building's parts at the origin, along x, ground at y 0 (leaves and the bell are their own moving meshes). */
export function kitParts(kind: Kind, stone: boolean): Part[] {
  return fitBox(kind, rawParts(kind, stone));
}

/** SH7 (art 5.3): a caster's model stays inside its server box + 0.3 m on every side and on top; a kit piece that
 *  pokes out (the palisade's raking braces) is pulled in along that axis. */
export const BOX_SLACK = 0.3;
function fitBox(kind: Kind, parts: Part[]): Part[] {
  const b = BOX[kind];
  if (!b) return parts;
  const bb = new THREE.Box3();
  for (const [g] of parts) { g.computeBoundingBox(); bb.union(g.boundingBox!); }
  const lim = [b[0] / 2 + BOX_SLACK, b[2] + BOX_SLACK, b[1] / 2 + BOX_SLACK];
  const k = [Math.max(-bb.min.x, bb.max.x), bb.max.y, Math.max(-bb.min.z, bb.max.z)].map((v, i) => (v > lim[i] ? lim[i] / v : 1));
  if (k.every((v) => v === 1)) return parts;
  for (const [g] of parts) g.scale(k[0], k[1], k[2]);
  return parts;
}

function rawParts(kind: Kind, stone: boolean): Part[] {
  const p: Part[] = [];
  if (kind === "wall") {
    if (!stone) { p.push([palisadeSegment(), "barkVc"]); return p; }
    p.push([box(4, 2.6, 0.6, 0, 1.3, 0), "stone"]);
    for (const x of [-1.5, -0.5, 0.5, 1.5]) p.push([box(0.5, 0.4, 0.6, x, 2.8, 0), "stone"]); // squared, capped (art 1.7)
  } else if (kind === "gate") {
    if (stone) { for (const x of [-1.8, 1.8]) p.push([box(0.8, 3.0, 0.6, x * 1.0, 1.5, 0), "stone"], [box(0.9, 0.12, 0.66, x, 3.06, 0), "stone"]); }
    else {
      for (const x of [-1.8, 1.8]) p.push([box(0.4, 3.1, 0.4, x, 1.55, 0), "bark"]);
      p.push([limb(v3(-2, 2.95, 0), v3(2, 2.95, 0), 0.15, 0.15, 6, 2.0), "bark"]);
    }
  } else if (kind === "tower") {
    const top = 8.0, c = 1.3;
    const legFrom = stone ? 3.0 : 0;
    if (stone) p.push([box(3, 3, 3, 0, 1.5, 0), "stone"]);
    for (const [x, z] of [[-c, -c], [c, -c], [c, c], [-c, c]]) p.push([limb(v3(x, legFrom - 0.2, z), v3(x, top, z), 0.16, 0.14, 6, 2.0), "bark"]);
    for (const [a, b] of [[[-c, -c], [c, -c]], [[c, -c], [c, c]], [[c, c], [-c, c]], [[-c, c], [-c, -c]]] as number[][][]) {
      p.push([limb(v3(a[0], legFrom + 0.4, a[1]), v3(b[0], 5.6, b[1]), 0.07, 0.07, 5, 2.0), "bark"]); // X braces
      p.push([limb(v3(b[0], legFrom + 0.4, b[1]), v3(a[0], 5.6, a[1]), 0.07, 0.07, 5, 2.0), "bark"]);
    }
    p.push([box(3, 0.2, 3, 0, 5.8, 0), "planks"]); // the platform at 5.8 m
    for (const [w, d, x, z] of [[3, 0.08, 0, -1.46], [3, 0.08, 0, 1.46], [0.08, 3, -1.46, 0], [0.08, 3, 1.46, 0]]) p.push([box(w, 1.1, d, x, 6.45, z), "planks"]);
    p.push([new THREE.ConeGeometry(2.15, 0.5, 4).rotateY(Math.PI / 4).translate(0, top + 0.25, 0), "planks"]); // eaves 8.0, ridge 8.5
  } else if (kind === "storehouse") {
    const W = 5.4, D = 3.4;
    for (let k = 0; k < 9; k++) {
      const y = 0.15 + k * 0.32;
      p.push([limb(v3(-W / 2 - 0.3, y, -D / 2), v3(W / 2 + 0.3, y, -D / 2), 0.17, 0.16, 7, 2.0), "bark"]);
      p.push([limb(v3(-W / 2 - 0.3, y, D / 2), v3(W / 2 + 0.3, y, D / 2), 0.17, 0.16, 7, 2.0), "bark"]);
      p.push([limb(v3(-W / 2, y + 0.16, -D / 2 - 0.3), v3(-W / 2, y + 0.16, D / 2 + 0.3), 0.17, 0.16, 7, 2.0), "bark"]);
      p.push([limb(v3(W / 2, y + 0.16, -D / 2 - 0.3), v3(W / 2, y + 0.16, D / 2 + 0.3), 0.17, 0.16, 7, 2.0), "bark"]);
    }
    for (const s of [-1, 1]) p.push([new THREE.BoxGeometry(6.0, 0.1, D / 2 + 0.35).rotateX(s * 0.3).translate(0, 3.35, s * (D / 4 + 0.1)), "planks"]); // low pitch, ridge < 3.8
    p.push([box(1.0, 1.9, 0.06, 0, 0.95, D / 2 + 0.2), "planks"]); // the door
  } else if (kind === "torch") {
    const t = torchParts();
    p.push([t.post, "bark"], [t.iron, "iron"], [t.rag, "bark"]);
    t.flame.dispose();
  } else if (kind === "brazier") {
    p.push([new THREE.CylinderGeometry(0.3, 0.42, 0.9, 8).translate(0, 0.45, 0), "stone"]);
    p.push([new THREE.CylinderGeometry(0.42, 0.24, 0.26, 10, 1, true).translate(0, 1.02, 0), "iron"]);
  } else if (kind === "bell") {
    for (const x of [-0.7, 0.7]) p.push([limb(v3(x, -0.2, 0), v3(x, 2.9, 0), 0.09, 0.08, 6, 2.0), "bark"]);
    p.push([limb(v3(-0.85, 2.8, 0), v3(0.85, 2.8, 0), 0.08, 0.08, 6, 2.0), "bark"]);
    p.push([box(1.8, 0.08, 0.8, 0, 3.0, 0), "planks"]);
  }
  return p;
}
/** The bell (pivot at the axle) and one gate leaf (hinge at x 0, closing toward +x). */
export const bellGeometry = () => new THREE.LatheGeometry([0, 0.12, 0.2, 0.26, 0.3, 0.32, 0].map((r, i) => new THREE.Vector2(r || 0.001, -0.62 + (i / 6) * 0.6)).reverse(), 12).translate(0, -0.12, 0);
export const leafGeometry = () => box(1.6, 2.5, 0.1, 0.8, 1.3, 0);

/** The building's placement on the map: centre, along x, ground height (the caller's ground()). */
export function placeOf(b: Pick<BuildingRow, "x0" | "y0" | "x1" | "y1">) {
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return { cx, cy, yaw: alongX(b) ? 0 : Math.PI / 2 };
}

/** One arrow's flight (fx "arrow"): from (x0, y0) at bow height to (x1, y1), `fl` s, peak dist/6 (art 5.2). */
export function arrowAt(a: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; fl: number; t0: number }, t: number) {
  const k = Math.min(1, Math.max(0, (t - a.t0) / Math.max(0.05, a.fl)));
  const d = Math.hypot(a.x1 - a.x0, a.y1 - a.y0), peak = d / 6;
  const pos = (u: number): [number, number, number] => [a.x0 + (a.x1 - a.x0) * u, a.y0 + (a.y1 - a.y0) * u, a.z0 + (a.z1 - a.z0) * u + 4 * peak * u * (1 - u)];
  const p = pos(k), q = pos(Math.min(1, k + 0.01)), r = k >= 1 ? pos(0.99) : p;
  const dir: [number, number, number] = k >= 1 ? [p[0] - r[0], p[1] - r[1], p[2] - r[2]] : [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  return { pos: p, dir, landed: k >= 1 };
}

/** The gate's leaf angle toward `open` (0 shut .. 1 open, 90 degrees inward), eased over ~1 s (art 5.3). */
export const gateStep = (cur: number, open: boolean, dt: number) => Math.max(0, Math.min(1, cur + (open ? dt : -dt)));
export const gateEase = (k: number) => k * k * (3 - 2 * k);
/** The bell's swing (rad) s seconds after it was rung: +-25 degrees, 2-3 decaying swings. */
export const bellSwing = (s: number) => (s < 0 || s > 3.5 ? 0 : 0.436 * Math.exp(-s * 0.9) * Math.sin(s * Math.PI * 1.6));

type Ground = (x: number, y: number) => number;

export class VillageView {
  readonly group = new THREE.Group();
  private mats: Record<Mat, THREE.Material>;
  private kits = new Map<string, Part[]>();
  private built = new THREE.Group();
  private movers = new THREE.Group();
  private gates: { leaves: THREE.Mesh[]; open: number; cx: number; cy: number }[] = [];
  private bells = new Map<number, { mesh: THREE.Mesh; rung: number }>();
  private leafGeo: THREE.BufferGeometry = leafGeometry();
  private bellGeo: THREE.BufferGeometry = bellGeometry();
  private berries: THREE.InstancedMesh | null = null;
  private bushAt: [number, number][] = [];
  private bushKey = "";
  private arrows: THREE.InstancedMesh;
  private flying: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; fl: number; t0: number }[] = [];
  private ghost: THREE.Group | null = null;
  private ghostKey = "";
  private ghostMat = new THREE.MeshStandardMaterial({ color: "#d8c8a0", transparent: true, opacity: 0.45, depthWrite: false });
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  /** Bumps when something casting a shadow changed (the scene's ShadowGate). */
  casters = 0;

  constructor(tex: TexCache, private readonly ground: Ground) {
    this.mats = {
      bark: photoMaterial(tex, "pine_bark_diff.jpg", "pine_bark_nor.jpg"),
      barkVc: photoMaterial(tex, "pine_bark_diff.jpg", "pine_bark_nor.jpg", { vertexColors: true }),
      planks: photoMaterial(tex, "planks_diff.jpg", "planks_nor.jpg"),
      stone: triplanarMaterial(tex, "quarry_diff.jpg", "quarry_nor.jpg", 1.8, { key: "quarry", tint: "#b8b8b4" }),
      iron: new THREE.MeshStandardMaterial({ color: "#2b2b2e", metalness: 0.7, roughness: 0.5 }),
      bronze: new THREE.MeshStandardMaterial({ color: "#5a4128", metalness: 0.8, roughness: 0.45 }),
    };
    const arrow = arrowGeometry();
    this.arrows = new THREE.InstancedMesh(arrow, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), MAX_ARROWS);
    this.arrows.count = 0;
    this.arrows.castShadow = false;
    this.arrows.frustumCulled = false;
    this.group.add(this.built, this.movers, this.arrows);
  }

  private kit(kind: Kind, stone: boolean): Part[] {
    const k = `${kind}:${stone ? 1 : 0}`;
    let p = this.kits.get(k);
    if (!p) { p = kitParts(kind, stone); this.kits.set(k, p); }
    return p;
  }

  private place(b: Pick<BuildingRow, "x0" | "y0" | "x1" | "y1">, sy = 1): THREE.Matrix4 {
    const { cx, cy, yaw } = placeOf(b);
    const [sx, sz] = toScene(cx, cy);
    return new THREE.Matrix4().compose(v3(sx, this.ground(cx, cy), sz), this.q.setFromAxisAngle(v3(0, 1, 0), yaw), v3(1, sy, 1));
  }

  /** Every building from the static rows, merged per material (one draw call each); gates and bells get their moving
   *  parts. Torches and braziers are posts and bowls here; their flames follow the lit lights (the scene). */
  setBuildings(rows: BuildingRow[]) {
    clear(this.built); clear(this.movers, false);
    this.gates = [];
    const old = this.bells;
    this.bells = new Map();
    const by = new Map<Mat, THREE.BufferGeometry[]>();
    for (const b of rows) {
      const m = this.place(b, STAGE_H[Math.max(0, Math.min(3, b.stage))]);
      for (const [g, mat] of this.kit(b.kind, b.stone)) {
        const list = by.get(mat) ?? [];
        list.push(g.clone().applyMatrix4(m));
        by.set(mat, list);
      }
      if (b.stage < 3) continue;
      if (b.kind === "gate") {
        const leaves = [-1, 1].map((s) => {
          const l = new THREE.Mesh(this.leafGeo, this.mats.planks);
          l.castShadow = l.receiveShadow = true;
          const hinge = new THREE.Group();
          hinge.applyMatrix4(m);
          const local = new THREE.Group();
          local.position.set(s * 1.6, 0, 0);
          local.scale.set(-s, 1, 1); // the left leaf hinges at -1.6 closing to +x, the right mirrored
          local.add(l);
          hinge.add(local);
          this.movers.add(hinge);
          return l;
        });
        const { cx, cy } = placeOf(b);
        this.gates.push({ leaves, open: 0, cx, cy });
      } else if (b.kind === "bell") {
        const bell = new THREE.Mesh(this.bellGeo, this.mats.bronze);
        bell.castShadow = true;
        const hang = new THREE.Group();
        hang.applyMatrix4(m);
        bell.position.set(0, 2.72, 0);
        hang.add(bell);
        this.movers.add(hang);
        this.bells.set(b.bid, { mesh: bell, rung: old.get(b.bid)?.rung ?? -1e9 });
      }
    }
    for (const [mat, list] of by) {
      const mesh = new THREE.Mesh(mergeGeometries(list)!, this.mats[mat]);
      list.forEach((g) => g.dispose());
      mesh.castShadow = mesh.receiveShadow = true;
      this.built.add(mesh);
    }
    this.casters++;
  }

  /** The bushes' spots (static nodes "b", in the view's "bush" order). */
  setBushes(spots: [number, number][]) {
    const key = JSON.stringify(spots);
    if (key === this.bushKey) return;
    this.bushKey = key;
    this.bushAt = spots;
    if (this.berries) { this.group.remove(this.berries); this.berries.geometry.dispose(); (this.berries.material as THREE.Material).dispose(); this.berries.dispose(); }
    this.berries = null;
    if (!spots.length) return;
    const geo = new THREE.IcosahedronGeometry(0.09, 0);
    this.berries = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: "#4a0f18", roughness: 0.3 }), spots.length * BERRY_CLUSTERS);
    this.berries.castShadow = false;
    this.group.add(this.berries);
    this.setBerries(spots.map(() => 0));
  }

  /** Clusters left on each bush (amount 0..5 of BERRY_BUSH): the rest hidden (picked bushes look picked, art 5.4). */
  setBerries(amounts: readonly number[]) {
    if (!this.berries) return;
    const s = v3(1, 1, 1), z = v3(0, 0, 0);
    this.bushAt.forEach(([x, y], i) => {
      const n = Math.round((BERRY_CLUSTERS * Math.max(0, Math.min(5, amounts[i] ?? 0))) / 5);
      for (let k = 0; k < BERRY_CLUSTERS; k++) {
        const a = k * 2.4 + i, r = 0.45 + (k % 3) * 0.15;
        const [sx, sz] = toScene(x + Math.cos(a) * r, y + Math.sin(a) * r);
        this.m4.compose(v3(sx, this.ground(x, y) + 0.45 + (k % 4) * 0.18, sz), this.q.identity(), k < n ? s : z);
        this.berries!.setMatrixAt(i * BERRY_CLUSTERS + k, this.m4);
      }
    });
    this.berries.instanceMatrix.needsUpdate = true;
  }

  /** fx "arrow": a new flight from the shooter (tower platform height when manned) to the target or the miss spot. */
  shoot(e: { x0: number; y0: number; x1: number; y1: number; fl: number; h: number; tw: number }, now: number) {
    if (this.flying.length >= MAX_ARROWS) this.flying.shift();
    this.flying.push({ x0: e.x0, y0: e.y0, z0: this.ground(e.x0, e.y0) + (e.tw ? 6.6 : 1.45), x1: e.x1, y1: e.y1,
      z1: this.ground(e.x1, e.y1) + (e.h ? 1.1 : 0.05), fl: e.fl, t0: now / 1000 });
  }

  /** fx "bell": the bell swings. */
  ring(bid: number, now: number) { const b = this.bells.get(bid); if (b) b.rung = now / 1000; }

  /** Per frame: arrows along their arcs (then stuck, then gone), gate leaves toward open when one of your side is near,
   *  bells swinging. `near(x, y, r)` says whether a unit of the gate's side stands within r. */
  update(now: number, dt: number, near: (x: number, y: number, r: number) => boolean) {
    const t = now / 1000;
    this.flying = this.flying.filter((a) => t - a.t0 < a.fl + STICK_S);
    let i = 0;
    for (const a of this.flying) {
      const f = arrowAt(a, t);
      const [sx, sz] = toScene(f.pos[0], f.pos[1]);
      const [dx, dz] = toScene(f.dir[0], f.dir[1]);
      const d = v3(dx, f.dir[2], dz);
      if (d.lengthSq() < 1e-9) d.set(0, -1, 0);
      this.q.setFromUnitVectors(v3(0, 0, 1), d.normalize());
      this.m4.compose(v3(sx, f.pos[2], sz), this.q, v3(1, 1, 1));
      this.arrows.setMatrixAt(i++, this.m4);
    }
    this.arrows.count = i;
    this.arrows.instanceMatrix.needsUpdate = true;
    for (const g of this.gates) {
      const was = g.open;
      g.open = gateStep(g.open, near(g.cx, g.cy, GATE_OPEN_R), dt);
      if (g.open !== was) {
        const r = gateEase(g.open) * (Math.PI / 2);
        g.leaves[0].parent!.rotation.y = r; g.leaves[1].parent!.rotation.y = -r; // mirrored leaves: both swing the same side
        this.casters++;
      }
    }
    for (const b of this.bells.values()) b.mesh.rotation.x = bellSwing(t - b.rung);
  }

  /** A building as it stands in the game (wood tier; "upgrade" = the stone wall), for the Build popover's icons. */
  model(kind: Kind, stone = false): THREE.Group {
    const g = new THREE.Group();
    for (const [geo, mat] of this.kit(kind, stone)) g.add(new THREE.Mesh(geo, this.mats[mat]));
    if (kind === "gate") for (const s of [-1, 1]) { const l = new THREE.Mesh(this.leafGeo, this.mats.planks); l.position.x = s * 1.6; l.scale.x = -s; g.add(l); }
    if (kind === "bell") { const b = new THREE.Mesh(this.bellGeo, this.mats.bronze); b.position.y = 2.72; g.add(b); }
    return g;
  }

  /** The placement ghost: the real model of `kind`, see-through, on the snapped footprint (null hides it). */
  setGhost(kind: Kind | null, f: { x0: number; y0: number; x1: number; y1: number } | null) {
    if (!kind || !f) { if (this.ghost) this.ghost.visible = false; return; }
    const key = kind;
    if (this.ghostKey !== key) {
      if (this.ghost) { this.group.remove(this.ghost); this.ghost.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
      this.ghost = new THREE.Group();
      const parts = this.kit(kind, false).map(([g]) => g.clone());
      if (kind === "gate") parts.push(leafGeometry().translate(-1.6, 0, 0), leafGeometry().scale(-1, 1, 1).translate(1.6, 0, 0));
      this.ghost.add(new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)).map(stripTo3))!, this.ghostMat));
      this.ghostKey = key;
      this.group.add(this.ghost);
    }
    this.ghost!.visible = true;
    this.ghost!.matrixAutoUpdate = false;
    this.ghost!.matrix.copy(this.place(f));
  }

  dispose() {
    clear(this.built); clear(this.movers, false);
    this.leafGeo.dispose(); this.bellGeo.dispose();
    this.kits.forEach((p) => p.forEach(([g]) => g.dispose()));
    Object.values(this.mats).forEach((m) => m.dispose());
    this.ghostMat.dispose();
    this.ghost?.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.arrows.geometry.dispose(); (this.arrows.material as THREE.Material).dispose(); this.arrows.dispose();
    if (this.berries) { this.berries.geometry.dispose(); (this.berries.material as THREE.Material).dispose(); this.berries.dispose(); }
  }
}
export const BERRY_CLUSTERS = 8;

/** Keeps position + normal only (mixed kit parts carry different attributes: merge needs the same set). */
function stripTo3(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const o = new THREE.BufferGeometry();
  o.setAttribute("position", g.getAttribute("position"));
  if (g.getAttribute("normal")) o.setAttribute("normal", g.getAttribute("normal"));
  else o.computeVertexNormals();
  return o;
}

function clear(g: THREE.Group, disposeGeo = true) {
  for (const o of [...g.children]) {
    o.traverse((c) => { if (disposeGeo && (c as THREE.Mesh).isMesh) (c as THREE.Mesh).geometry.dispose(); });
    g.remove(o);
  }
}

/** A 0.75 m arrow along +z (art 5.2, arrowProp's look): ash shaft, iron head, barred grey-brown fletching, one
 *  geometry with vertex colours so the pool is one draw call. */
export function arrowGeometry(): THREE.BufferGeometry {
  const paint = (g: THREE.BufferGeometry, c: string) => {
    const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    g.deleteAttribute("uv");
    return g.index ? g.toNonIndexed() : g;
  };
  const parts = [
    paint(new THREE.CylinderGeometry(0.006, 0.006, 0.7, 5).rotateX(Math.PI / 2).translate(0, 0, -0.35), "#a07a4e"),
    paint(new THREE.ConeGeometry(0.014, 0.05, 4).rotateX(Math.PI / 2).translate(0, 0, 0.025), "#5d6166"),
    ...[0, 1, 2].map((k) => paint(new THREE.PlaneGeometry(0.02, 0.1).translate(0.014, 0, -0.64).rotateZ((k / 3) * Math.PI * 2), "#7d746a")),
  ];
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

