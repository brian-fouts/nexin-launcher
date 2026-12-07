// The laser's barrel and its beam (owner: "the tower must rotate its barrel to be perfectly parallel with the beam").

/** The head's rotation.y that points a tower at (tx, tz) along the ground toward (hx, hz): the models face +x at 0 and
 *  turn by -angle (world.ts sets head.rotation.y = -aim for every turning tower). */
export function barrelYaw(tx: number, tz: number, hx: number, hz: number): number {
  return -Math.atan2(hz - tz, hx - tx);
}

/** The barrel's forward direction on the ground for a head rotation.y (the inverse of barrelYaw). */
export function barrelForward(yaw: number): [number, number] {
  return [Math.cos(-yaw), Math.sin(-yaw)];
}
