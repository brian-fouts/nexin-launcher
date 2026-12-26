// Of Fire and Fang step 9 (owner 52e4abcd: "select units and see what i selected. it should work the same as bling my
// grunt"): Bling's selection marker in the Fang palette: a pulsing ring at each selected villager's feet and a small
// marker over its head. cto FC6: two InstancedMeshes (2 draw calls), the pulse is one material opacity, matrices are
// written into reused objects (no allocation a frame). Added to the scene from fang.ts; fangScene is untouched.

import * as THREE from "three";
import { toScene } from "./fangLogic";
import { MAX_PICK } from "./fangSelect";

/** Fang palette (art: bone on forged iron, damp tones; never neon): a warm bone ring, a brass head marker. */
export const MARK_BONE = 0xc9c0a8, // art 14: bone, not white
  MARK_BRASS = 0xb08d57;
export const RING_R = 0.62, HEAD_UP = 2.25;
const HEAD_CONE_R = 0.16, HEAD_CONE_H = 0.34, HEAD_BOB = 0.08;
/** The height over the ground that no part of the head marker passes on screen, from the game's camera: its rim at the top of its
 *  bob, the far side of it counted as height (a title stands above it). */
export const MARK_TOP = HEAD_UP + HEAD_CONE_H / 2 + HEAD_BOB + HEAD_CONE_R * 1.6;

export interface MarkUnit { uid: number; x: number; y: number }

export class SelectMarks {
  readonly group = new THREE.Group();
  readonly rings: THREE.InstancedMesh;
  readonly heads: THREE.InstancedMesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3(1, 1, 1);
  private readonly flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  private readonly xy: [number, number] = [0, 0];

  constructor() {
    this.ringMat = new THREE.MeshBasicMaterial({ color: MARK_BONE, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    this.rings = new THREE.InstancedMesh(new THREE.RingGeometry(RING_R * 0.78, RING_R, 32), this.ringMat, MAX_PICK);
    const head = new THREE.ConeGeometry(HEAD_CONE_R, HEAD_CONE_H, 4);
    head.rotateX(Math.PI); // points down at the head
    this.heads = new THREE.InstancedMesh(head, new THREE.MeshBasicMaterial({ color: MARK_BRASS }), MAX_PICK);
    for (const o of [this.rings, this.heads]) {
      o.count = 0;
      o.frustumCulled = false;
      o.renderOrder = 2;
      o.castShadow = o.receiveShadow = false;
      this.group.add(o);
    }
  }

  /** Writes the selected units' markers where they are drawn this frame. `ground` gives the height, `drawn` the actor
   *  offset (a chopper at its trunk); t in seconds drives the pulse. Returns how many are marked. */
  update(units: readonly MarkUnit[], ids: ReadonlySet<number>, t: number, ground: (x: number, y: number) => number,
    drawn: ((uid: number) => { ox: number; oy: number } | null) | null = null): number {
    let n = 0;
    if (ids.size) {
      for (const u of units) {
        if (n >= MAX_PICK || !ids.has(u.uid)) continue;
        const o = drawn?.(u.uid);
        const x = u.x + (o?.ox ?? 0), y = u.y + (o?.oy ?? 0);
        toScene(x, y, this.xy);
        const h = ground(x, y);
        this.p.set(this.xy[0], h + 0.06, this.xy[1]);
        this.m.compose(this.p, this.flat, this.s);
        this.rings.setMatrixAt(n, this.m);
        this.p.set(this.xy[0], h + HEAD_UP + HEAD_BOB * Math.sin(t * 4), this.xy[1]);
        this.q.setFromAxisAngle(Y, t * 1.5);
        this.m.compose(this.p, this.q, this.s);
        this.heads.setMatrixAt(n, this.m);
        n++;
      }
    }
    if (n !== this.rings.count || n) {
      this.rings.count = this.heads.count = n;
      this.rings.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = n > 0;
    }
    this.ringMat.opacity = 0.6 + 0.3 * (0.5 + 0.5 * Math.sin(t * 5)); // Bling's pulse, one uniform
    this.group.visible = n > 0;
    return n;
  }

  dispose() {
    this.rings.geometry.dispose(); this.heads.geometry.dispose();
    this.ringMat.dispose(); (this.heads.material as THREE.Material).dispose();
    this.rings.dispose(); this.heads.dispose();
  }
}

const Y = new THREE.Vector3(0, 1, 0);
