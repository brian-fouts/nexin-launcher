// Of Fire and Fang's nest models as the game builds them (art 6.5), with see-through roofs (feedback 6517f251): the
// sink that turns nestParts into meshes (a roof piece's vertex spans ride on its mesh, its material learns the cut),
// the placing at a nest spot, and the roof pieces each placed model gives the RoofCut. No WebGL here (tested).
import * as THREE from "three";
import { rockPile, type NestShape, type NestSink } from "../art/fangLand";
import { cutAttribute, cutawayMaterial, roofCells, type RoofPiece } from "../art/fangCutaway";
import { modelYaw, type NestPlace } from "./fangNests";
import { toScene } from "./fangLogic";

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

/** The shadow-map material for a nest mesh whose material says `userData.fangShadowWhite` (the root plate + mound,
 *  section 19): only its white vertices cast, so the mound merged into the plate's mesh still casts nothing (SH7). */
let whiteDepth: THREE.MeshDepthMaterial | null = null
export function whiteOnlyDepth(): THREE.MeshDepthMaterial {
  if (whiteDepth) return whiteDepth
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  m.vertexColors = true
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying float vFangWhite;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFangWhite = color.r;')
    s.fragmentShader = 'varying float vFangWhite;\n' + s.fragmentShader.replace('void main() {', 'void main() {\n  if (vFangWhite < 0.9) discard;')
  }
  m.customProgramCacheKey = () => 'fang-white-depth'
  return (whiteDepth = m)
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
