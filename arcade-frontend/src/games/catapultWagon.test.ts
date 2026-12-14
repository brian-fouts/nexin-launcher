// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
// @ts-ignore: as above
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { WAGON_SLOTS, WagonFleet, liveRows, mergeWagon, sameGeometry, wagonLights } from "./catapultWagon";
import { WAGON_FILE, WAGON_NODES, WAGON_PARTS, WAGON_RIG } from "./catapultWagonLogic";
import { UNITS_EXPOSURE, drawPasses } from "./castleUnits";

const geo = (pos: number[], idx: number[]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
};

describe("Catapult Wagon batches (P7: one draw per kit mesh for all wagons)", () => {
  it("sameGeometry finds identical meshes (one batch) and tells different ones apart", () => {
    expect(sameGeometry(geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]), geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]))).toBe(true);
    expect(sameGeometry(geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]), geo([0, 0, 0, 1, 0, 0, 0, 2, 0], [0, 1, 2]))).toBe(false);
    expect(sameGeometry(geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]), geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 2, 1]))).toBe(false);
  });
  it("the kit's four wheels are two shapes (so wagons draw in ≤ 6 calls: frame, arm, 2 wheels, rock, flag)", () => {
    const b = readFileSync(fileURLToPath(new URL(`../../public/models/castle/${WAGON_FILE}.glb`, import.meta.url)));
    const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
    const wheels = j.nodes.filter((n: { name: string }) => n.name === WAGON_NODES.wheel).map((n: { mesh: number }) => j.meshes[n.mesh].primitives[0]);
    const binAt = 20 + b.readUInt32LE(12) + 8;
    const read = (acc: number, size: number) => { // an accessor's values (floats, or uint16/uint32 indices)
      const a = j.accessors[acc], v = j.bufferViews[a.bufferView], at = binAt + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const out: number[] = [];
      for (let i = 0; i < a.count * size; i++) {
        out.push(a.componentType === 5126 ? b.readFloatLE(at + i * 4) : a.componentType === 5123 ? b.readUInt16LE(at + i * 2)
          : a.componentType === 5121 ? b.readUInt8(at + i) : b.readUInt32LE(at + i * 4));
      }
      return out;
    };
    const geoOf = (p: any) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(read(p.attributes.POSITION, 3), 3));
      if (p.attributes.TEXCOORD_0 != null) g.setAttribute("uv", new THREE.Float32BufferAttribute(read(p.attributes.TEXCOORD_0, 2), 2));
      g.setIndex(read(p.indices, 1));
      return g;
    };
    expect(wheels).toHaveLength(4);
    // the near pair is one shape, the far pair (mirrored in the kit) another: 2 wheel batches
    const gs = wheels.map(geoOf);
    const kinds: THREE.BufferGeometry[] = [];
    for (const g of gs) if (!kinds.some((k) => sameGeometry(k, g))) kinds.push(g);
    expect(kinds).toHaveLength(2);
    expect(sameGeometry(gs[0], gs[1])).toBe(true);
    expect(sameGeometry(gs[2], gs[3])).toBe(true);
    expect(sameGeometry(geoOf(j.meshes[j.nodes.find((n: { name: string }) => n.name === WAGON_NODES.arm).mesh].primitives[0]), gs[0])).toBe(false);
    // frame + arm + 2 wheels + rock + flag
    expect(2 + kinds.length + 2).toBeLessThanOrEqual(6);
  });
});

describe("Catapult Wagon look (owner 2026-12-11: faded and see-through in matches, the Menagerie's is good)", () => {
  it("the wagon is seen under the Menagerie's light: its sun and sky, exposure 1 (not the units' 2)", () => {
    expect(WAGON_RIG.exposure).toBe(1);
    expect(UNITS_EXPOSURE).toBe(2);
    const [sun, sky] = wagonLights() as [THREE.DirectionalLight, THREE.HemisphereLight];
    expect(sun.isDirectionalLight).toBe(true);
    expect(sun.intensity).toBe(2.8);
    expect(sun.color.getHexString()).toBe(new THREE.Color("#fff1dc").getHexString());
    expect(sun.position.toArray()).toEqual([6, 12, 5]);
    expect(sky.isHemisphereLight).toBe(true);
    expect(sky.intensity).toBe(1.2);
    expect(sky.color.getHexString()).toBe(new THREE.Color("#dfe8f4").getHexString());
    expect(sky.groundColor.getHexString()).toBe(new THREE.Color("#5c5444").getHexString());
  });

  it("the wagons draw first under their rig, then the units over them in the same depth; the renderer is restored", () => {
    const calls: { scene: string; exposure: number; autoClear: boolean }[] = [];
    const r = { autoClear: true, toneMappingExposure: UNITS_EXPOSURE,
      render(s: THREE.Object3D) { calls.push({ scene: s.name, exposure: this.toneMappingExposure, autoClear: this.autoClear }); } };
    const wagons = new THREE.Scene(), units = new THREE.Scene();
    wagons.name = "wagons"; units.name = "units";
    drawPasses(r, new THREE.Camera(), [{ scene: wagons, exposure: WAGON_RIG.exposure }, { scene: units, exposure: UNITS_EXPOSURE }]);
    expect(calls).toEqual([
      { scene: "wagons", exposure: 1, autoClear: true }, // clears the frame
      { scene: "units", exposure: 2, autoClear: false }, // keeps the wagons and their depth
    ]);
    expect(r.autoClear).toBe(true);
    expect(r.toneMappingExposure).toBe(UNITS_EXPOSURE);
  });

  it("the wagon's material is solid: opaque, full opacity, writes depth, the kit's colour (no tone-down)", () => {
    const fleet = new WagonFleet(1) as unknown as { kit: unknown; instancedStone(): THREE.MeshStandardMaterial };
    const kitMat = new THREE.MeshStandardMaterial();
    const wagon = new THREE.Group();
    wagon.add(new THREE.Mesh(new THREE.BoxGeometry(), kitMat));
    fleet.kit = { wagon, rock: new THREE.Group(), flag: new THREE.Group() };
    const m = fleet.instancedStone();
    expect(m.transparent).toBe(false);
    expect(m.opacity).toBe(1);
    expect(m.depthWrite).toBe(true);
    expect(m.blending).toBe(THREE.NormalBlending);
    expect(m.color.toArray()).toEqual([1, 1, 1]);
  });
});

describe("the wagons' instanced shader compiles with or without the grain texture (verifier 2026-12-12)", () => {
  for (const grain of [null, new THREE.Texture()]) {
    it(`declares and sets vPlayerC / vFadeC wherever it reads them (grain ${grain ? "loaded" : "missing"})`, () => {
      const fleet = new WagonFleet(1) as unknown as { kit: unknown; grain: THREE.Texture | null; instancedStone(): THREE.MeshStandardMaterial };
      const wagon = new THREE.Group();
      wagon.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
      fleet.kit = { wagon, rock: new THREE.Group(), flag: new THREE.Group() };
      fleet.grain = grain;
      const m = fleet.instancedStone();
      const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      m.onBeforeCompile(sh as never, {} as never);
      expect(sh.fragmentShader).toMatch(/discard/); // the fade dissolve is in
      for (const v of ["vPlayerC", "vFadeC"]) {
        expect(sh.fragmentShader).toMatch(new RegExp(`varying (vec3|float) ${v};`));
        expect(sh.vertexShader).toMatch(new RegExp(`varying (vec3|float) ${v};`));
        expect(sh.vertexShader).toMatch(new RegExp(`${v} = a(Player|Fade);`));
      }
    });
  }
});

describe("Catapult Wagons off screen are not posed into the batches (PERF-1: units ms at game zoom)", () => {
  const fleetWith = () => {
    const fleet = new WagonFleet(8) as any;
    fleet.kit = {};
    const mk = () => ({ id: 0, x: 0, z: 0, dist: 0, hp: 1, color: "#fff", tier: 0, blur: 0, discs: [], throwT: null, lastThrow: -1e9, hitT: null,
      dying: null, root: new THREE.Group(), meshes: [] });
    fleet.make = mk; fleet.reset = () => {}; fleet.pose = () => {};
    const drawn: number[] = [], posed: number[] = [];
    fleet.draw = (root: THREE.Object3D) => { drawn.push(root.position.x); };
    fleet.poseWreck = (w: { x: number }) => { posed.push(w.x); };
    return { fleet, drawn, posed };
  };
  const list = [{ id: 1, x: 100, z: 100, heading: 0, speed: 0 }, { id: 2, x: 5000, z: 100, heading: 0, speed: 0 }] as any[];
  const view = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
  it("only wagons in the view (+ pad) are drawn; without a view (the Menagerie) all are", () => {
    const a = fleetWith();
    a.fleet.update(list, 0.016, view, 240);
    expect(a.drawn).toEqual([100]);
    const b = fleetWith();
    b.fleet.update(list, 0.016);
    expect(b.drawn).toEqual([100, 5000]);
    const c = fleetWith();
    c.fleet.update(list, 0.016, view, 4100); // the pad reaches the far one
    expect(c.drawn).toEqual([100, 5000]);
  });
  it("an off-screen wreck still advances its fall (posed every frame), it is only not drawn", () => {
    const a = fleetWith();
    a.fleet.update(list, 0.016, view, 240);
    a.fleet.kill(2);
    a.drawn.length = 0;
    a.fleet.update([list[0]], 0.016, view, 240);
    expect(a.posed).toEqual([5000]);
    expect(a.drawn).toEqual([100]);
  });
});

describe("Catapult Wagon battle LOD: one geometry, parts moved by their own matrices (OW13, CTO 623635e1)", () => {
  const kit = () => {
    const root = new THREE.Group(), shaker = new THREE.Group();
    root.add(shaker);
    const parts = {} as Record<string, THREE.Object3D>;
    for (const p of WAGON_PARTS) { const o = new THREE.Group(); o.name = p; shaker.add(o); parts[p] = o; }
    parts.arm.position.set(2, 1, 0);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    box.position.set(0.5, 0, 0);
    parts.arm.add(box);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, 1), new THREE.MeshStandardMaterial());
    shaker.add(deck); // under no part: the frame's slot
    return { root, shaker, parts: parts as Record<(typeof WAGON_PARTS)[number], THREE.Object3D>, box, deck };
  };
  it("every kit mesh lands in one indexed geometry, each vertex in its part's space with its slot", () => {
    const k = kit();
    const g = mergeWagon(k.root, k.parts, k.shaker);
    const n = k.box.geometry.attributes.position.count + k.deck.geometry.attributes.position.count;
    expect(g.attributes.position.count).toBe(n);
    expect(g.index!.count).toBe(k.box.geometry.index!.count + k.deck.geometry.index!.count);
    const slots = new Set(Array.from(g.attributes.aPart.array as Float32Array));
    expect([...slots].sort()).toEqual([WAGON_PARTS.indexOf("arm"), WAGON_SLOTS.length - 1].sort());
    // the arm's box: in the arm's space (its own offset 0.5 kept, the arm's 2, 1 not)
    const p = g.attributes.position, kp = g.attributes.aKitP;
    expect(p.getX(0)).toBeCloseTo(k.box.geometry.attributes.position.getX(0) + 0.5);
    expect(kp.getX(0)).toBeCloseTo(k.box.geometry.attributes.position.getX(0)); // the kit position (fittings) as it was
    for (const a of ["uv", "normal", "aPaint", "aFit", "aFitBox", "aFitKind"]) expect(g.attributes[a]).toBeTruthy();
  });
  it("draw() writes one instance: each slot's world matrix in its row, a hidden part (the thrown boulder) at scale 0", () => {
    const k = kit();
    const fleet = new WagonFleet(2) as any;
    const parts = new THREE.DataTexture(new Float32Array(WAGON_SLOTS.length * 16 * 6), WAGON_SLOTS.length * 4, 6, THREE.RGBAFormat, THREE.FloatType);
    const f3 = () => new THREE.InstancedBufferAttribute(new Float32Array(18), 3), f1 = () => new THREE.InstancedBufferAttribute(new Float32Array(6), 1);
    fleet.batch = { mesh: new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 6), player: f3(), fade: f1(), tier: f1(), parts, n: 0 };
    k.parts.boulder.visible = false;
    k.root.position.set(10, 0, 0);
    fleet.draw(k.root, { parts: k.parts, shaker: k.shaker }, new THREE.Color(1, 0, 0), 1, 2);
    expect(fleet.batch.n).toBe(1);
    expect(fleet.batchCount).toBe(1);
    const row = parts.image.data as Float32Array, at = (s: number) => new THREE.Matrix4().fromArray(row, s * 16);
    expect(at(WAGON_PARTS.indexOf("arm")).elements[12]).toBeCloseTo(12); // the arm: root 10 + its own 2
    expect(at(WAGON_PARTS.indexOf("boulder")).elements[0]).toBe(0); // hidden
    expect(at(WAGON_SLOTS.length - 1).elements[12]).toBeCloseTo(10); // the frame
    // a boulder in flight: only its slot shown
    const b = new THREE.Group(); b.position.set(5, 3, 0);
    fleet.draw(b, null, new THREE.Color(1, 0, 0), 1, 0);
    const base = WAGON_SLOTS.length;
    expect(at(base + WAGON_PARTS.indexOf("boulder")).elements[13]).toBeCloseTo(3);
    expect(at(base + WAGON_PARTS.indexOf("arm")).elements[0]).toBe(0);
  });
  it("the merged shader reads each vertex's part matrix by instance (texelFetch, gl_InstanceID) and moves normals with it", () => {
    const fleet = new WagonFleet(1) as unknown as { kit: unknown; grain: THREE.Texture | null; instancedStone(m: boolean): THREE.MeshStandardMaterial };
    const wagon = new THREE.Group();
    wagon.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
    fleet.kit = { wagon, rock: new THREE.Group(), flag: new THREE.Group() };
    fleet.grain = null;
    const m = fleet.instancedStone(true);
    const sh = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(sh as never, {} as never);
    expect(sh.vertexShader).toMatch(/texelFetch\(uParts, ivec2\(x, y\), 0\)/);
    expect(sh.vertexShader).toMatch(/gl_InstanceID/);
    expect(sh.vertexShader).toMatch(/objectNormal = mat3\(partM\) \* objectNormal;/);
    expect(sh.vertexShader).toMatch(/transformed = \(partM \* vec4\(transformed, 1\.0\)\)\.xyz;/);
    expect(sh.vertexShader).toMatch(/vFitP = aKitP;/);
    expect(sh.uniforms.uParts).toBeTruthy();
  });
});

// CTO 6d24f582 (non-blocking note): the part-matrix texture uploads only the rows of the instances drawn this frame
describe("the wagons' part texture uploads only its live rows", () => {
  it("one update range per drawn row (three's ranges may not span rows), none for an empty frame", () => {
    const W = WAGON_SLOTS.length * 4, t = new THREE.DataTexture(new Float32Array(W * 4 * 10), W, 10, THREE.RGBAFormat, THREE.FloatType);
    const v0 = t.version;
    liveRows(t, 3);
    expect(t.updateRanges).toEqual([0, 1, 2].map((r) => ({ start: r * W * 4, count: W * 4 })));
    expect(t.version).toBe(v0 + 1);
    liveRows(t, 0);
    expect(t.updateRanges).toEqual([]);
    liveRows(t, 99); // (never past the texture)
    expect(t.updateRanges).toHaveLength(10);
  });
  it("the fleet's spin blur is its effect root (counted as fx)", () => {
    const fleet = new WagonFleet(1);
    expect(fleet.fxRoot).toBeNull(); // (before the kit loads)
  });
});
