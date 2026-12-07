// The ice board's camera (owner: not straight down but angled a little forward, so the 3D models show all three
// dimensions; straight down they could have been sprites). An orthographic camera tilted by TILT from vertical,
// framed so the ground under it lands exactly where a straight-down view put it: the 2D layer (players, effects) still
// lines up with the ground, and anything with height (monsters, trees, snowmen) shows its front and stands up.
import * as THREE from "three";

/** Radians from straight down (about 35 degrees). */
export const TILT = 0.6;
const DIST = 100;

/** Points `camera` at the ground rectangle centred on (cx, cz) metres, hw x hd metres half-size, tilted forward. */
export function tiltCamera(camera: THREE.OrthographicCamera, cx: number, cz: number, hw: number, hd: number, tilt = TILT, dist = DIST) {
  const c = Math.cos(tilt);
  Object.assign(camera, { left: -hw, right: hw, top: hd * c, bottom: -hd * c });
  // from the south (+z, the bottom of the screen), up high, looking at the centre: screen-up is still map-north (-z)
  // (`dist` must exceed the half-depth of what's framed, or the near edge is behind the camera and clipped)
  camera.position.set(cx, dist * c, cz + dist * Math.sin(tilt));
  camera.up.set(0, 1, 0);
  camera.lookAt(cx, 0, cz);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
