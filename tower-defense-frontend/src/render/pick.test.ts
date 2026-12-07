import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { towerOfHit } from "./world";

describe("clicking a tower (owner: towers couldn't be clicked once the character walked up to them)", () => {
  it("hits the tower's model anywhere on its body, and the character standing in front isn't in the test", () => {
    const tower = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4, 10, 4));
    body.position.y = 5;
    tower.add(body);
    tower.position.set(0, 0, 0);
    const character = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2));
    character.position.set(0, 2, 4); // right in front of the tower
    const scene = new THREE.Scene();
    scene.add(tower, character);
    scene.updateMatrixWorld(true);
    // a ray from the camera's side through the tower's upper body (it meets the ground far behind the tower)
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 8, 30), new THREE.Vector3(0, -0.05, -1).normalize());
    const roots = new Map<THREE.Object3D, number>([[tower, 7]]);
    expect(towerOfHit(ray.intersectObjects([tower], true).map((h) => h.object), roots)).toBe(7);
    // and through the character's body: the character is never tested, so the tower behind it is still found
    const low = new THREE.Raycaster(new THREE.Vector3(0, 2, 30), new THREE.Vector3(0, 0, -1));
    expect(towerOfHit(low.intersectObjects([tower], true).map((h) => h.object), roots)).toBe(7);
  });

  it("misses when nothing is hit", () => {
    expect(towerOfHit([], new Map())).toBeNull();
  });
});
