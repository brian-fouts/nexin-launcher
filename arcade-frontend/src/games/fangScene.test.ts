// cto L1: one directional light (the sun), one hemisphere, exactly 4 pooled point lights, whatever the torch count
// and the hour; the pool lights the torches nearest the player and is never grown or removed.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { POOLED_LIGHTS } from "../art/fangLogic";
import { aimPool, axeParts, chiselBlock, lightCounts, makeRig } from "./fangScene";

describe("the light rig (L1)", () => {
  it("day -> night -> 32 torches: still 1 directional, 1 hemisphere, 4 point lights", () => {
    const rig = makeRig();
    const scene = new THREE.Scene();
    scene.add(rig.group);
    const want = { directional: 1, hemisphere: 1, point: POOLED_LIGHTS, other: 0 };
    expect(POOLED_LIGHTS).toBe(4);
    expect(lightCounts(scene)).toEqual(want);
    const focus = new THREE.Vector3(0, 0, 0);
    aimPool(rig.pool, [], false, focus, 0); // day
    expect(lightCounts(scene)).toEqual(want);
    const torches = Array.from({ length: 32 }, (_, i) => new THREE.Vector3(i * 3, 2, 0));
    aimPool(rig.pool, torches, true, focus, 0); // night, 32 torches
    expect(lightCounts(scene)).toEqual(want);
    expect(rig.pool.map((l) => l.position.x)).toEqual([0, 3, 6, 9]); // the nearest four
    expect(rig.pool.every((l) => l.intensity > 0)).toBe(true);
    aimPool(rig.pool, torches, false, focus, 0); // dawn: dark again, still there
    expect(rig.pool.every((l) => l.intensity === 0)).toBe(true);
    expect(lightCounts(scene)).toEqual(want);
  });
  it("only the sun casts shadows, from a 2048 map", () => {
    const rig = makeRig();
    expect(rig.sun.castShadow).toBe(true);
    expect(rig.sun.shadow.mapSize.x).toBe(2048);
    expect(rig.pool.some((l) => l.castShadow)).toBe(false);
  });
});

describe("resource pieces (art director 4b)", () => {
  it("the axe is bigger than life so it reads from the game camera", () => {
    const { handle, head } = axeParts();
    handle.computeBoundingBox(); head.computeBoundingBox();
    expect(handle.boundingBox!.max.y - handle.boundingBox!.min.y).toBeGreaterThan(1.4); // a 90 cm handle x1.7
    expect(head.boundingBox!.max.x - head.boundingBox!.min.x).toBeGreaterThan(0.4);
  });
  it("a quarry block has a broken top and grooved faces (not a smooth box)", () => {
    const g = chiselBlock(2, 1.5, 1.2, 3);
    const p = g.attributes.position as THREE.BufferAttribute;
    const tops = new Set<number>();
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.5) tops.add(Math.round(p.getY(i) * 100));
    expect(tops.size).toBeGreaterThan(5); // the top edge is broken, not one flat height
    expect(p.count).toBeGreaterThan(50);
  });
});
