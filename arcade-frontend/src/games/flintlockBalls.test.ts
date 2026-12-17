// CTF shots in flight (docs/art/flintlock-flags.md "Shots in flight"; feedback 2026-12-17 step 6, owner c9040634):
// musket and volley balls are hot tracers, unlit #ffd9a0, stretched x3 along their path, leaving the muzzle. The AD8
// round-2 dark lead ball capped at the bore drew 1.3 units wide and dark, so neither gun's balls could be seen.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BALL_EASE } from "./flintlockFxLogic";
import { BALL_LOOK, BELL_M, Props } from "./flintlockProps";
import { UNITS_PER_M } from "./flintlockAnim";

function balls(p: Props): THREE.InstancedMesh {
  return p.group.children.find((o) => o.name === "ff-balls") as THREE.InstancedMesh;
}

/** Instance i of the batch: position (server x, y on the ground; z up), scale and colour. */
function inst(mesh: THREE.InstancedMesh, i: number) {
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  mesh.getMatrixAt(i, m);
  m.decompose(pos, q, sc);
  const c = new THREE.Color();
  mesh.getColorAt(i, c);
  const along = new THREE.Vector3(1, 0, 0).applyQuaternion(q); // the stretched axis, in three's (x, up, y)
  return { x: pos.x, y: pos.z, z: pos.y, sc, c, along };
}

describe("shot balls are hot tracers (AD5)", () => {
  it("look: unlit #ffd9a0, pellets dimmer, x3 balls / x2 pellets, big enough to see, never wider than the bell", () => {
    expect(BALL_LOOK.ball).toBe("#ffd9a0");
    expect(BALL_LOOK.pellet).toBe("#d9a070");
    expect(BALL_LOOK.stretch).toBe(3);
    expect(BALL_LOOK.pelletStretch).toBe(2);
    expect(BALL_LOOK.ballR).toBeGreaterThanOrEqual(3); // the brief's radius 4, at most the bell mouth
    expect(2 * BALL_LOOK.ballR).toBeLessThanOrEqual(BELL_M * UNITS_PER_M + 1e-9);
    const mat = balls(new Props()).material as THREE.Material;
    expect(mat).toBeInstanceOf(THREE.MeshBasicMaterial); // unlit: no light can darken it
  });

  it("a musket ball and a volley ball in a snapshot are drawn in ff-balls, from the muzzle, then on their path", () => {
    const p = new Props(), now = 10_000;
    // two shots this frame: the musket fired from (0, 0), its muzzle flash 20 forward and 12 up; the volley gun from
    // (1000, 500) facing -y, its muzzle 18 down -y and 10 up (dx, dz up, dy: Props.launch's argument order)
    p.launch(0, 0, 20, 12, 0, now);
    p.launch(1000, 500, 0, 10, -18, now);
    // the snapshot one tick later: both balls a tick down their paths (musket 2600 u/s, volley 1900 u/s, 30 Hz)
    const g = { pr: [[1, 87, 0, 40, 2600, 0, 0, "ball", 0], [2, 1000, 437, 40, 0, -1900, 0, "ball", 1]] };
    p.update(now, 0.016, g, () => 0, []);
    const mesh = balls(p);
    expect(mesh.count).toBe(2);
    const musket = inst(mesh, 0), volley = inst(mesh, 1);
    // first frame: on the muzzle (origin + flash offset), not a tick down the path
    expect([musket.x, musket.y, musket.z]).toEqual([20, 0, 52]);
    expect(volley.x).toBeCloseTo(1000);
    expect(volley.y).toBeCloseTo(482);
    expect(volley.z).toBeCloseTo(50);
    for (const b of [musket, volley]) {
      expect(b.c.getHexString()).toBe("ffd9a0");
      expect(b.sc.x / b.sc.y).toBeCloseTo(3); // stretched x3 ...
      expect(b.sc.y).toBeCloseTo(BALL_LOOK.ballR);
    }
    expect(Math.abs(musket.along.x)).toBeCloseTo(1); // ... along the flight (+x)
    expect(Math.abs(volley.along.z)).toBeCloseTo(1); // (-y on the ground is three's z)
    // after the ease they fly on the server's path: a ball that moves, not a line drawn back to the gun
    const g2 = { pr: [[1, 87 + 2600 * 0.2, 0, 40, 2600, 0, 0, "ball", 0], [2, 1000, 437 - 380, 40, 0, -1900, 0, "ball", 1]] };
    p.update(now + BALL_EASE + 50, 0.016, g2, () => 0, []);
    const m2 = inst(mesh, 0), v2 = inst(mesh, 1);
    expect([m2.x, m2.y, m2.z]).toEqual([607, 0, 40]);
    expect([v2.x, v2.y]).toEqual([1000, 57]);
    expect(m2.sc.x).toBeLessThan(5 * BALL_LOOK.ballR); // a tracer, never a beam
  });

  it("blunderbuss pellets: dimmer, stretched x2", () => {
    const p = new Props();
    p.update(0, 0.016, { pr: [[3, 50, 0, 40, 1500, 0, 0, "pellet", 0]] }, () => 0, []);
    const b = inst(balls(p), 0);
    expect(b.c.getHexString()).toBe("d9a070");
    expect(b.sc.x / b.sc.y).toBeCloseTo(2);
  });
});
