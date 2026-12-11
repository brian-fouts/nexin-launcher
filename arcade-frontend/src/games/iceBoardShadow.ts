// The ice board's sun shadows: the shadow camera's box fitted to the ground in view (Polar Pickup step 11 frame
// budget). A square box round the view (1.3x its larger half-side) put about twice the scenery into the shadow pass;
// fitted to the view's ground, seen along the sun, it holds just what can cast a shadow into view (and the 2048 px
// shadow map covers less ground, so shadows get crisper too).
import * as THREE from "three";

export type Box = { left: number; right: number; top: number; bottom: number };

const cam = new THREE.OrthographicCamera();
const p = new THREE.Vector3();

/**
 * The light-space box (an OrthographicCamera's left/right/top/bottom for a sun at `sun` looking at `target`) covering
 * the ground rectangle `rect` = [x0, z0, x1, z1] metres from height `lo` to `hi`, plus `margin` metres.
 */
export function shadowBox(sun: THREE.Vector3, target: THREE.Vector3, rect: [number, number, number, number], margin = 2, lo = -1.5, hi = 2.5): Box {
  cam.position.copy(sun);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  const inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const x of [rect[0], rect[2]]) for (const z of [rect[1], rect[3]]) for (const y of [lo, hi]) {
    p.set(x, y, z).applyMatrix4(inv);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  return { left: x0 - margin, right: x1 + margin, bottom: y0 - margin, top: y1 + margin };
}
