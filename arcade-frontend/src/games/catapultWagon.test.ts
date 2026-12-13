// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
// @ts-ignore: as above
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { WagonFleet, sameGeometry, wagonLights } from "./catapultWagon";
import { WAGON_FILE, WAGON_NODES, WAGON_RIG } from "./catapultWagonLogic";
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
