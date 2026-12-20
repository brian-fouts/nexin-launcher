// Art 6.5: the three nest models at the map's nest spots, mouths due south toward the camera (ruling 2026-12-18),
// sleepers lying head to the back; their blocking boxes for the server (N12 round 3).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { TexCache } from "../art/fangMaterials";
import { HOLLOW_ROCKS, nestParts, rand, rockPile } from "../art/fangLand";
import mapData from "./fangMap.json";
import { DEEPWOOD_CASTERS, HEADROOM, HOLLOW_CASTERS, LIE_TURN, NEST_CASTERS, MODEL_OF, MOUTH_FACE, modelYaw, nestOccluders, nestPlaces, sleepFacing, type NestOccluder } from "./fangNests";

describe("nest models at the nest spots (art 6.5)", () => {
  const places = nestPlaces();
  it("one model per nest spot, the Hollow, Crypt and Deep Wood pieces all used", () => {
    const spots = (mapData as any).nest_areas.flatMap((a: any) => a.spots);
    expect(places.length).toBe(spots.length);
    expect(new Set(places.map((p) => p.model))).toEqual(new Set(["hollow", "crypt", "deepwood"]));
    for (const p of places) expect(MODEL_OF[p.kind]).toBe(p.model);
    expect(places.filter((p) => p.kind === "cave").every((p) => p.model === "hollow")).toBe(true);
  });
  it("step 6b: the server's nest occluders (fangMap.json kind 'nest') are exactly nestOccluders(), every way in >= 2 nav cells", () => {
    const m = mapData as any;
    const server = m.occluders.filter((o: any) => o.kind === "nest");
    const client = nestOccluders(places).filter((o) => o.kind !== "root");
    expect(server.length).toBe(client.length);
    for (const c of client) {
      const s = server.find((o: any) => o.nest === c.nest && [o.x0 - c.x0, o.y0 - c.y0, o.x1 - c.x1, o.y1 - c.y1].every((d) => Math.abs(d) < 1e-6));
      expect(s, JSON.stringify(c)).toBeTruthy();
      expect(s.h).toBe(c.h);
    }
    // the way in, on the nav grid (a cell is blocked when its centre is inside a box): from 8 m south of the spot up
    // to it, every row of cells keeps >= 2 adjacent free cells across the mouth, counting every nest's boxes
    const cell = m.cell, [px, py] = m.play;
    // boxes block by their footprint; a nest model's ellipsoid (kind "root") under HEADROOM by its plan ellipse + the
    // walker's body (fang_maps.ROCK_BODY_R 0.3); the map's boulders are left out (they never stand in a lane)
    const blocked = (x: number, y: number) => m.occluders.some((o: any) => {
      if (o.kind === "rock") return false;
      if (o.kind !== "root") return x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1;
      if (o.z0 >= HEADROOM) return false;
      const rx = (o.x1 - o.x0) / 2 + 0.3, ry = (o.y1 - o.y0) / 2 + 0.3;
      return ((x - (o.x0 + o.x1) / 2) / rx) ** 2 + ((y - (o.y0 + o.y1) / 2) / ry) ** 2 <= 1;
    });
    for (const p of places.filter((q) => q.model !== "deepwood")) {
      for (let y = p.y - 8; y <= p.y; y += cell) {
        const cy = py + (Math.floor((y - py) / cell) + 0.5) * cell;
        let run = 0, best = 0;
        for (let x = p.x - 4; x <= p.x + 4; x += cell) {
          const cx = px + (Math.floor((x - px) / cell) + 0.5) * cell;
          run = blocked(cx, cy) ? 0 : run + 1; best = Math.max(best, run);
        }
        expect(best, `${p.area} ${p.x},${p.y} row ${cy}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it("step 6b ruling 3: the server's root-hollow casters (kind 'root') are exactly the client's, at every Deep Wood spot", () => {
    const server = (mapData as any).occluders.filter((o: any) => o.kind === "root");
    const client = nestOccluders(places).filter((o) => o.kind === "root");
    expect(client.length).toBe(places.reduce((n, p) => n + (NEST_CASTERS[p.model]?.length ?? 0), 0));
    expect(client.filter((o) => o.model === "deepwood").length).toBe(DEEPWOOD_CASTERS.length * places.filter((p) => p.model === "deepwood").length);
    expect(server.length).toBe(client.length);
    client.forEach((c, i) => {
      const s = server[i];
      expect(s.nest).toBe(c.nest);
      for (const k of ["x0", "y0", "x1", "y1", "z0", "h"] as const) expect(s[k]).toBeCloseTo(c[k]!, 6);
      expect(s.at).toEqual(c.at);
    });
  });
  it("step 6b ruling 3: the root hollow's plate and trunk lie within 0.3 m of its casters (the model as the scene builds it)", () => {
    const tex = { get: () => new THREE.Texture() } as unknown as TexCache;
    const meshes: THREE.Mesh[] = [], group = new THREE.Group();
    const add = (x: THREE.Mesh) => { meshes.push(x); group.add(x); };
    const shape = nestParts("deepwood", tex, { mesh: (g, m) => add(new THREE.Mesh(g, m)), rocks: (l, m, d) => add(new THREE.Mesh(rockPile(l, d), m ?? new THREE.MeshStandardMaterial())) }, rand("deepwood".length * 31 + 7), true);
    const yaw = modelYaw(shape.mouth, MOUTH_FACE);
    group.rotation.y = yaw;
    const off = shape.sleep.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    group.position.set(-off.x, 0, -off.z);
    group.updateMatrixWorld(true);
    // meshes 0 and 1 are the trunk and the root plate; mesh 2 the hair roots (<= 0.2 m thick, left to the mask check)
    const grown = DEEPWOOD_CASTERS.map(([x, y, z, rx, ry, rz]) => [x, y, z, rx + 0.3, ry + 0.3, rz + 0.3]);
    let out = 0;
    for (const m of meshes.slice(0, 2)) {
      const pos = m.geometry.attributes.position as THREE.BufferAttribute, p = new THREE.Vector3();
      const col = m.geometry.attributes.color as THREE.BufferAttribute | undefined;
      for (let i = 0; i < pos.count; i++) {
        if (col && col.getX(i) < 0.9) continue; // the root mound in the plate's mesh casts nothing (section 19, mergeNest leaves it out of the caster)
        p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const q = [p.x, -p.z, p.y]; // map frame: x east, y north, z up
        if (!grown.some(([x, y, z, rx, ry, rz]) => ((q[0] - x) / rx) ** 2 + ((q[1] - y) / ry) ** 2 + ((q[2] - z) / rz) ** 2 <= 1)) out++;
      }
    }
    expect(out).toBe(0);
  });
  it("every mouth opens within 45 deg of south, toward the camera (art-director ruling 2026-12-18)", () => {
    for (const p of places) expect(Math.abs(p.face + 90)).toBeLessThanOrEqual(45);
  });
  it("Crypt boxes and Hollow ellipsoids leave a way in >= 4.2 m wide from the mouth to the spot, the spot >= 1.5 m inside", () => {
    const occ = nestOccluders(places);
    for (const p of places.filter((q) => q.model !== "deepwood")) {
      const own = occ.filter((b) => b.nest === `${p.area}:${p.x},${p.y}` && (b.kind !== "root" || b.z0! < HEADROOM));
      expect(own.length).toBeGreaterThanOrEqual(3);
      // a blocking piece's plan outline: the box, or the ellipse (sampled every 2 deg)
      const outline = (b: NestOccluder): [number, number][] => b.kind !== "root" ? [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]
        : Array.from({ length: 180 }, (_, k) => [(b.x0 + b.x1) / 2 + ((b.x1 - b.x0) / 2) * Math.cos(k * Math.PI / 90), (b.y0 + b.y1) / 2 + ((b.y1 - b.y0) / 2) * Math.sin(k * Math.PI / 90)]);
      // the 4.2 m lane from 8 m south of the spot up to it crosses none of its own blocking pieces
      for (const b of own) {
        if (b.kind !== "root") expect(b.x1 <= p.x - 2.1 || b.x0 >= p.x + 2.1 || b.y0 >= p.y + 0.5 || b.y1 <= p.y - 8, JSON.stringify(b)).toBe(true);
        else for (const [x, y] of outline(b)) expect(Math.abs(x - p.x) >= 2.1 || y >= p.y + 0.5 || y <= p.y - 8, JSON.stringify(b)).toBe(true);
      }
      // walls / side rocks reach >= 1.5 m south of the spot on both sides of the lane (the spot is inside)
      const front = (side: number) => Math.min(...own.filter((b) => (side < 0 ? b.x1 <= p.x - 2.0 : b.x0 >= p.x + 2.0) && b.y1 > p.y).map((b) => b.y0));
      expect(p.y - front(-1)).toBeGreaterThanOrEqual(1.5);
      expect(p.y - front(1)).toBeGreaterThanOrEqual(1.5);
      // and something closes the back
      expect(own.some((b) => b.x0 < p.x - 2 && b.x1 > p.x + 2 && b.y0 > p.y)).toBe(true);
    }
  });
  it("6b live round 1: the Hollow's casters are its drawn rocks' fits, one per rock, mirrored with the model", () => {
    expect(HOLLOW_CASTERS.length).toBe(HOLLOW_ROCKS.length);
    for (const p of places.filter((q) => q.model === "hollow")) {
      const own = nestOccluders([p]);
      own.forEach((o, i) => {
        const [dx, dy] = HOLLOW_CASTERS[i];
        expect((o.x0 + o.x1) / 2).toBeCloseTo(p.x + (p.mirror ? -dx : dx), 6);
        expect((o.y0 + o.y1) / 2).toBeCloseTo(p.y + dy, 6);
      });
    }
  });
  it("a sleeper at its nest lies facing into it (head to the back); away from a nest it keeps its own facing", () => {
    const p = places[0];
    const f = sleepFacing(p.x + 1, p.y, places)!;
    expect(f + LIE_TURN).toBeCloseTo(p.face + 180); // the head (facing + LIE_TURN) points into the nest: north
    expect(sleepFacing(p.x + 30, p.y + 30, places)).toBeNull();
  });
  it("modelYaw points the model's own mouth along the map facing", () => {
    for (const [mouth, face] of [[{ x: 0, y: 1 }, 90], [{ x: 0, y: 1 }, 0], [{ x: -0.6, y: -0.8 }, 225]] as const) {
      const t = modelYaw(mouth, face), c = Math.cos(t), s = Math.sin(t);
      const sx = mouth.x * c + mouth.y * s, sz = -mouth.x * s + mouth.y * c; // three's rotation about y
      const a = (face * Math.PI) / 180;
      expect(sx).toBeCloseTo(Math.cos(a) * Math.hypot(mouth.x, mouth.y), 5);
      expect(sz).toBeCloseTo(-Math.sin(a) * Math.hypot(mouth.x, mouth.y), 5);
    }
  });
});
