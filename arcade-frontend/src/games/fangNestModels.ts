// Of Fire and Fang's nest models as the game builds them (art 6.5), with see-through roofs (feedback 6517f251): the
// sink that turns nestParts into meshes (a roof piece's vertex spans ride on its mesh, its material learns the cut),
// the placing at a nest spot, and the roof pieces each placed model gives the RoofCut. No WebGL here (tested).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rockPile, type NestShape, type NestSink } from "../art/fangLand";
import { cutAttribute, cutawayMaterial, roofCells, type RoofPiece } from "../art/fangCutaway";
import { modelYaw, type NestPlace } from "./fangNests";
import { toScene } from "./fangLogic";
import { shadowOnly } from "./fangShadowCast";

/** A sink that adds the pieces to `group`; rocks without a material get `rock()`. */
export function nestSink(group: THREE.Group, rock: () => THREE.Material): NestSink {
  const add = (g: THREE.BufferGeometry, m: THREE.Material, roof?: true | [number, number][], cast?: boolean) => {
    const mesh = new THREE.Mesh(g, m);
    if (cast === false) mesh.userData.noCast = true; // the scene casts every nest part but these (section 18: the den mound)
    if (roof) { mesh.userData.roof = roof === true ? [[0, g.attributes.position.count]] : roof; cutawayMaterial(m); }
    group.add(mesh);
    return mesh;
  };
  return {
    mesh: (g, m, cast, roof) => add(g, m, roof, cast),
    rocks: (list, m, detail, roof) => {
      const spans: [number, number][] = [];
      const g = rockPile(list, detail, spans);
      return add(g, m ?? rock(), roof === true ? true : roof?.map((i) => spans[i]));
    },
  };
}

/** Turns and places a model at its spot so the spot is the sleeper's place deep in the mouth (mirrored where the spot
 *  says so); `groundY` the ground there (scene y). */
/** Lays each draped floor (fangLand.drape) of a placed nest on the ground: every vertex `lift` m over
 *  `ground(map x, map y)`. `own`: the model is a clone sharing geometry, so the floor's geometry is copied first (to
 *  `made`). Runs before roofPieces (the roof cells read the draped positions). */
export function drapeFloors(g: THREE.Object3D, ground: (x: number, y: number) => number, own: boolean, made: THREE.BufferGeometry[] = []) {
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.geometry.userData.drape === undefined) return;
    if (own) { m.geometry = m.geometry.clone(); made.push(m.geometry); }
    const pos = m.geometry.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), inv = m.matrixWorld.clone().invert(), lift = m.geometry.userData.drape as number;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      v.y = ground(v.x, -v.z) + lift; // scene (x, z) -> map (x, y): toScene's inverse
      v.applyMatrix4(inv);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox();
  });
}

export function placeNest(g: THREE.Object3D, p: NestPlace, shape: NestShape, groundY: number) {
  const yaw = modelYaw(shape.mouth, p.face);
  g.rotation.y = yaw;
  g.scale.x = p.mirror ? -1 : 1; // step 6b: mirrored east-west at this spot (fangNests.NestPlace.mirror)
  const off = shape.sleep.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const [sx, sz] = toScene(p.x, p.y);
  g.position.set(sx - off.x, groundY, sz - off.z);
  g.userData.nest = p;
}

/** A placed model's roof pieces (one per span), its world matrices current. `own`: the model is a clone that shares
 *  geometry with another, so each roof geometry is copied first (its own aCut: one nest fades alone; no draw call is
 *  added); the copies go to `made` for disposal. Every mesh drawn with a cut material gets aCut (0: solid), so none
 *  reads an unbound attribute. */
export function roofPieces(g: THREE.Object3D, own: boolean, made: THREE.BufferGeometry[] = []): RoofPiece[] {
  g.updateMatrixWorld(true);
  const pieces: RoofPiece[] = [];
  g.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    const roof = m.userData.roof as [number, number][] | undefined;
    if (roof && own) { m.geometry = m.geometry.clone(); made.push(m.geometry); }
    if (!(m.material as THREE.Material).userData.fangCut) return;
    const a = cutAttribute(m.geometry);
    if (!roof) return;
    for (const [start, count] of roof) pieces.push({ cells: roofCells(m.geometry, start, count, m.matrixWorld), spans: [{ a, start, count }] });
  });
  return pieces;
}

/** Which parts of a nest model cast (art 6.5 ruling 2026-12-18, shade beats seeing the sleeper): the rock, walls and
 *  roof, so the sleeper deep inside lies in drawn shade (the server's cover rule there); never the dark inner shells
 *  (BackSide), nor anything of the Hollow (6b live round 1: its lumpy rocks' fitted ellipsoids cast, fangScene
 *  buildRocks), nor a part marked userData.noCast. */
export function nestCasts(kind: string, m: THREE.Mesh): boolean {
  return kind !== "hollow" && (m.material as THREE.Material).side !== THREE.BackSide && !m.userData.noCast;
}

/** cto FB4: a built nest model (nestSink's meshes in `group`) in as few draw calls as it can: the drawn parts merged
 *  per material (none casts), and what `casts(mesh)` says casts merged into one hidden caster per shadow side (the
 *  shadow pass draws a FrontSide mesh's back faces, a DoubleSide one's both), on the shadow-only layer (FB2). A roof
 *  piece's vertex spans move with it into the merged mesh, so roofPieces and the RoofCut work as before: each placed
 *  nest still fades its roof as one. A draped floor (geometry.userData.drape) stays its own mesh (drapeFloors moves
 *  it per spot). On a material with userData.fangShadowWhite, a triangle with a vertex colour under 0.9 casts nothing
 *  (the den mound merged into the root plate). Runs once per model, before the model is cloned per spot. */
export function mergeNest(group: THREE.Group, casts: (m: THREE.Mesh) => boolean): { drawn: THREE.Mesh[]; casters: THREE.Mesh[] } {
  const parts = group.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh);
  for (const m of parts) m.updateMatrix();
  // the casters: positions only, in the group's frame, grouped by the side the shadow pass draws
  const bySide = new Map<THREE.Side, number[]>();
  for (const m of parts) {
    if (!casts(m)) continue;
    const mat = m.material as THREE.Material, side = mat.shadowSide ?? mat.side;
    const g = m.geometry, pos = g.attributes.position as THREE.BufferAttribute, idx = g.index;
    const col = mat.userData.fangShadowWhite ? (g.getAttribute("color") as THREE.BufferAttribute | undefined) : undefined;
    let out = bySide.get(side);
    if (!out) bySide.set(side, (out = []));
    const v = new THREE.Vector3(), n = idx ? idx.count : pos.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const tri = [0, 1, 2].map((k) => (idx ? idx.getX(t + k) : t + k));
      if (col && tri.some((i) => col.getX(i) < 0.9)) continue;
      for (const i of tri) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrix); out.push(v.x, v.y, v.z); }
    }
  }
  const casters: THREE.Mesh[] = [];
  for (const [side, xyz] of bySide) {
    if (!xyz.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    g.computeBoundingSphere();
    const c = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side }));
    c.name = "nest-caster";
    c.userData.caster = true;
    c.castShadow = true; c.receiveShadow = false;
    casters.push(shadowOnly(c));
  }
  // the drawn parts: one mesh per material and index kind (vertex spans keep their meaning; a part that won't merge
  // with the others keeps its own mesh)
  const groups = new Map<string, THREE.Mesh[]>(), drawn: THREE.Mesh[] = [], ids = new Map<THREE.Material, number>();
  for (const m of parts) {
    if (m.geometry.userData.drape !== undefined || Array.isArray(m.material)) { drawn.push(m); continue; }
    if (!ids.has(m.material)) ids.set(m.material, ids.size);
    const key = `${ids.get(m.material)}|${m.geometry.index ? 1 : 0}`, list = groups.get(key);
    if (list) list.push(m); else groups.set(key, [m]);
  }
  for (const list of groups.values()) {
    if (list.length === 1 && list[0].matrix.equals(IDENTITY)) { drawn.push(list[0]); continue; }
    const geos = list.map((m) => m.geometry.clone().applyMatrix4(m.matrix));
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    if (!merged) { drawn.push(...list); continue; }
    const mesh = new THREE.Mesh(merged, list[0].material);
    const roof: [number, number][] = [];
    let at = 0;
    for (const m of list) {
      for (const [s, n] of (m.userData.roof ?? []) as [number, number][]) roof.push([at + s, n]);
      at += m.geometry.attributes.position.count;
      m.geometry.dispose();
    }
    if (roof.length) mesh.userData.roof = roof;
    drawn.push(mesh);
  }
  for (const m of drawn) m.castShadow = false;
  group.clear();
  group.add(...drawn, ...casters);
  return { drawn, casters };
}
const IDENTITY = new THREE.Matrix4();
