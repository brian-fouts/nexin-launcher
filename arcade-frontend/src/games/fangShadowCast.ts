// Of Fire and Fang's shadow-pass budget (cto FB2, FB3): shadow-only meshes on a layer the main pass never draws, and
// the actors that cast picked by what the camera can see. No WebGL here (fangShadowCast.test.ts drives it).
import * as THREE from "three";

/** cto FB2: the layer of the shadow-only meshes (crown proxies, occluder boxes, scenery and nest casters, the village's
 *  shadow boxes). The main pass never draws it; the shadow pass does (castOnLayer). */
export const CASTER_LAYER = 3;

/** Puts `o` and everything under it on CASTER_LAYER only: drawn in the shadow pass, never in the main pass. */
export function shadowOnly<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => c.layers.set(CASTER_LAYER));
  return o;
}

/** Wires CASTER_LAYER into `light`'s shadow pass for every render of `scene`. Three draws into the shadow map what the
 *  *viewing* camera's layers hold, after it has listed the main pass's objects. So `scene.onBeforeRender` takes the
 *  layer off the viewing camera (the main pass skips the shadow-only meshes) and the light's `updateMatrices`, which
 *  three calls at the start of the shadow pass, puts it back on that camera for the shadow pass. The shadow camera gets
 *  the layer too. With no shadow-map update the layer stays off. */
export function castOnLayer(scene: THREE.Scene, light: THREE.DirectionalLight, layer = CASTER_LAYER) {
  let viewing: THREE.Camera | null = null;
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (...args) {
    const cam = args[2];
    cam.layers.disable(layer);
    viewing = cam;
    before.apply(this, args);
  };
  const shadow = light.shadow, update = shadow.updateMatrices.bind(shadow);
  shadow.camera.layers.enable(layer);
  shadow.updateMatrices = (l: THREE.Light) => {
    update(l);
    viewing?.layers.enable(layer);
  };
}

/** cto FB3 / SH8: an actor casts only while it, or the shadow it throws, is inside the camera's view + CAST_MARGIN_M;
 *  at most CAST_MAX of them, nearest your hero first, rechecked CAST_HZ times a second. */
export const CAST_MARGIN_M = 5;
export const CAST_MAX = 12;
export const CAST_HZ = 5;
/** Whoever casts already counts this much nearer (m): at the edge of the picked, a shadow doesn't blink as you walk. */
export const CAST_KEEP_M = 0.6;
/** The height of an actor's shadow test (a stag's antlers, a vampire's wings: 3 m covers every model). */
export const CAST_H_M = 3;
/** A low sun's shadow is tested this far at most (its tip is faint and the 80 m shadow box ends anyway). */
export const CAST_REACH_M = 30;

const PM = new THREE.Matrix4(), SPHERE = new THREE.Sphere();

/** Picks the casting actors. Reuses its scratch arrays: nothing is allocated once it has seen the most actors. */
export class CasterPick {
  readonly frustum = new THREE.Frustum();
  private near: number[] = [];
  private order: number[] = [];
  private next = 0;

  /** True every 1 / CAST_HZ s (`now` ms): time to pick again. */
  due(now: number): boolean {
    if (now < this.next) return false;
    this.next = now + 1000 / CAST_HZ;
    return true;
  }

  /** Is the actor standing at scene (x, y, z), or its shadow along `toSun` (unit vector toward the sun), within
   *  `margin` metres of `this.frustum`? */
  seen(x: number, y: number, z: number, toSun: THREE.Vector3, margin = CAST_MARGIN_M): boolean {
    const r = margin + CAST_H_M / 2;
    if (this.frustum.intersectsSphere(SPHERE.set(SPHERE.center.set(x, y + CAST_H_M / 2, z), r))) return true;
    const flat = Math.hypot(toSun.x, toSun.z);
    if (toSun.y <= 0.01 || flat < 1e-6) return false; // no sun up (no shadow) or straight overhead (under its feet)
    const len = Math.min(CAST_REACH_M, (CAST_H_M * flat) / toSun.y), dx = -toSun.x / flat, dz = -toSun.z / flat;
    for (let s = margin; s < len + margin; s += margin) {
      const k = Math.min(s, len);
      if (this.frustum.intersectsSphere(SPHERE.set(SPHERE.center.set(x + dx * k, y, z + dz * k), r))) return true;
    }
    return false;
  }

  /** `cast[i]` = whether actor i (scene x, y, z in `pos` as x0, y0, z0, x1, ...) casts: seen (above) and among the
   *  `max` nearest `focus`; what it holds coming in = who casts now (CAST_KEEP_M). `camera`'s matrices must be current. Returns how many cast. */
  pick(n: number, pos: ArrayLike<number>, camera: THREE.Camera, toSun: THREE.Vector3, focus: THREE.Vector3, cast: boolean[], max = CAST_MAX): number {
    this.frustum.setFromProjectionMatrix(PM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const near = this.near, order = this.order;
    order.length = 0;
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const had = cast[i];
      cast[i] = false;
      if (!this.seen(x, y, z, toSun)) continue;
      near[i] = Math.hypot(x - focus.x, z - focus.z) - (had ? CAST_KEEP_M : 0);
      order.push(i);
    }
    if (order.length > max) order.sort((a, b) => near[a] - near[b]);
    const k = Math.min(max, order.length);
    for (let j = 0; j < k; j++) cast[order[j]] = true;
    return k;
  }
}
