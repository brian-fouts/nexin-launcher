// Shroom World's 3D marks and tells in the Menagerie model layer (brief docs/art/shroom-world.md step 10): the
// Effects-page arrow (src/art/arrowProp.ts, the shared copy) stuck in the ground, on an archer's string and in flight
// (step 8), one InstancedMesh per arrow part for all of them (tech D4/SW18: no allocation per spawn or frame), and a
// fire dragon's throat and mouth glowing over its fuse.
import * as THREE from "three";
import { makeArrow } from "../art/arrowProp";
import { FLIGHT_CAP } from "./arrowFlightLogic";
import { arrowPose, CAP, FLIGHT_STATE, KIND, type MarkPool } from "./groundMarksLogic";

/** The arrow is 0.795 m long in arrowProp; `THICK` fattens it across (a real 8 mm shaft is sub-pixel at game camera,
 *  as on the Effects page). */
const MODEL_LEN = 0.795, THICK = 6;

/** The ground is the 2D canvas under this layer (no ground mesh hides anything), so the buried part of a stuck arrow
 *  would show through it and the arrow would read twice as long: its material drops what is below y = 0. */
export const GROUND_CLIP = "if (vGroundY < 0.0) discard;";
function underGround(src: THREE.Material): THREE.Material {
  const m = src.clone();
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = "varying float vGroundY;\n" + sh.vertexShader.replace("#include <project_vertex>",
      "#include <project_vertex>\n  vGroundY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;");
    sh.fragmentShader = "varying float vGroundY;\n" + sh.fragmentShader.replace("void main() {", "void main() {\n  " + GROUND_CLIP);
  };
  m.customProgramCacheKey = () => "stuck-arrow-ground-clip";
  return m;
}

export class StuckArrows {
  readonly group = new THREE.Group();
  private parts: THREE.InstancedMesh[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private d = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3(0, 0, 1);
  private pose = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };

  /** `cap`: stuck arrows plus arrows on strings and in the air. */
  constructor(cap = CAP + FLIGHT_CAP) {
    const proto = makeArrow();
    proto.updateMatrixWorld(true);
    proto.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const im = new THREE.InstancedMesh(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), underGround(mesh.material as THREE.Material), cap);
      im.count = 0;
      im.frustumCulled = false;
      this.parts.push(im);
      this.group.add(im);
    });
  }

  /** This frame's stuck arrows from the pool, then the ones nocked or flying (pool.flights). */
  update(pool: MarkPool, now: number) { this.drawArrows(pool, now); }

  private drawArrows(pool: MarkPool, now: number) { // (named for the effects line in tools/shroom-perf, SW19)
    let n = 0;
    const cap = this.parts[0]?.instanceMatrix.count ?? 0;
    for (const mk of pool.marks) {
      if (!mk.live || mk.kind !== KIND.arrow || n >= cap) continue;
      this.put(n++, arrowPose(mk, now, this.pose), mk.size);
    }
    const fl = pool.flights;
    for (let i = 0; i < fl.slots.length && n < cap; i++) {
      if (fl.slots[i].state === FLIGHT_STATE.free) continue;
      this.put(n++, fl.pose(i, now, this.pose), fl.slots[i].size);
    }
    for (const im of this.parts) { im.count = n; im.instanceMatrix.needsUpdate = true; }
  }

  /** Instance `n`: an arrow `size` long, its nock at o.x, o.y, o.z pointing along o.d*. */
  private put(n: number, o: { x: number; y: number; z: number; dx: number; dy: number; dz: number }, size: number) {
    const k = size / MODEL_LEN;
    this.q.setFromUnitVectors(this.fwd, this.d.set(o.dx, o.dy, o.dz));
    this.m.compose(this.p.set(o.x, o.y, o.z), this.q, this.s.set(k * THICK, k * THICK, k));
    for (const im of this.parts) im.setMatrixAt(n, this.m);
  }
}

/** Where a fire dragon's throat glows while it takes aim: its last neck bone and its upper teeth (European Dragon rig). */
const THROAT = /^DEF-?neck\.?004/, MOUTH = /^DEF-?Teeth_?Top/;

export class ThroatGlows {
  readonly group = new THREE.Group();
  private sprites: THREE.Sprite[] = [];
  private bones = new WeakMap<THREE.Object3D, [THREE.Object3D | null, THREE.Object3D | null]>();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();

  constructor(max = 8) {
    const cv = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
    const g = cv.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,230,160,1)"); grad.addColorStop(0.3, "rgba(255,140,50,.8)");
    grad.addColorStop(0.7, "rgba(255,60,120,.25)"); grad.addColorStop(1, "rgba(255,40,140,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthWrite: false,
      depthTest: false, transparent: true, toneMapped: false });
    for (let i = 0; i < max; i++) { const s = new THREE.Sprite(mat.clone()); s.visible = false; this.sprites.push(s); this.group.add(s); }
  }

  /** `dragons`: the dragons' roots (their Horde instances); `aims`: each aiming dragon's post and how far its fuse has
   *  burnt (0..1). The glow sits between its throat and mouth and swells with the fuse. */
  update(dragons: THREE.Object3D[], aims: { x: number; z: number; k: number }[], now: number) {
    let n = 0;
    for (const aim of aims) {
      if (aim.k <= 0 || n >= this.sprites.length) continue;
      let root: THREE.Object3D | null = null, best = 4;
      for (const r of dragons) {
        const d = Math.hypot(r.position.x - aim.x, r.position.z - aim.z);
        if (r.visible && d < best) { best = d; root = r; }
      }
      if (!root) continue;
      let bones = this.bones.get(root);
      if (!bones) {
        let t: THREE.Object3D | null = null, m: THREE.Object3D | null = null;
        root.traverse((o) => { if (!t && THROAT.test(o.name)) t = o; if (!m && MOUTH.test(o.name)) m = o; });
        bones = [t, m];
        this.bones.set(root, bones);
      }
      if (!bones[0] && !bones[1]) continue;
      // getWorldPosition brings each bone's chain up to date itself: no forced update of the dragon's whole skeleton (SW23)
      (bones[0] ?? bones[1])!.getWorldPosition(this.a);
      (bones[1] ?? bones[0])!.getWorldPosition(this.b);
      const s = this.sprites[n++];
      s.visible = true;
      s.position.copy(this.a).lerp(this.b, 0.55);
      const size = (6 + 14 * aim.k) * (0.9 + 0.1 * Math.sin(now / 80 + n));
      s.scale.set(size, size, 1);
      s.material.opacity = 0.35 + 0.65 * aim.k;
    }
    for (let i = n; i < this.sprites.length; i++) this.sprites[i].visible = false;
  }
}
