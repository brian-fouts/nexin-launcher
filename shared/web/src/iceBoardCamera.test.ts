import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { TILT, tiltCamera } from "./iceBoardCamera";

describe("tilted ice board camera (owner: angled forward so the models show all three dimensions)", () => {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 400);
  tiltCamera(cam, 50, 30, 20, 12);
  const ndc = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(cam);

  it("puts the ground exactly where the straight-down view did, so the 2D layer still lines up", () => {
    for (const [x, z] of [[50, 30], [30, 18], [70, 42], [40, 35], [65, 20]]) {
      const p = ndc(x, 0, z);
      expect(p.x).toBeCloseTo((x - 50) / 20, 6);
      expect(p.y).toBeCloseTo(-(z - 30) / 12, 6); // map-north (-z) is screen-up
    }
  });

  it("shows height: something tall rises up the screen instead of vanishing into a dot", () => {
    const foot = ndc(50, 0, 30), head = ndc(50, 2, 30);
    expect(head.y - foot.y).toBeCloseTo((2 * Math.sin(TILT)) / (12 * Math.cos(TILT)), 6);
    expect(head.y).toBeGreaterThan(foot.y);
  });

  it("sees the front of things (it looks north and down, from the south)", () => {
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    expect(dir.y).toBeLessThan(-0.7);
    expect(dir.z).toBeLessThan(-0.4);
  });

  it("framing a big arena from far enough back keeps its near edge in front of the camera (Chonk Sticks' orcs)", () => {
    const big = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 8000);
    tiltCamera(big, 800, 450, 920, 570, undefined, 3000);
    for (const z of [0, 450, 900, 1020]) {
      const p = new THREE.Vector3(800, 60, z).project(big);
      expect(p.z).toBeGreaterThan(-1); // inside the near/far planes: drawn
      expect(p.z).toBeLessThan(1);
    }
  });
});
