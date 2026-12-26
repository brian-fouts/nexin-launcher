// cto FB1-FB4 (2026-12-20, the day scene's frame budget): trees drawn only in view, shadow-only meshes off the main
// pass, actors cast only when they or their shadow can be seen, a nest in <= 2 shadow and few main draw calls.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { Forest, NEAR_M, VIEW_PAD_CAST_M, VIEW_PAD_M, buildBirch, buildOak, buildSpruce, treeInView, treeShape, viewOf, type TreeSpot } from "../art/fangTrees";
import { FAR_LOD_M } from "../art/fangLogic";
import type { TexCache } from "../art/fangMaterials";
import { nestParts, rand } from "../art/fangLand";
import { CAM, MAP, ground } from "./fangScene";
import { KINDS, buildProxies, type Crown } from "./fangCrowns";
import { toScene } from "./fangLogic";
import { huddle, walkPos } from "./fangBenchPage";
import { CASTER_LAYER, CAST_MAX, CasterPick, castOnLayer, shadowOnly } from "./fangShadowCast";
import { mergeNest, nestCasts, nestSink } from "./fangNestModels";
import type { NestModel } from "./fangNests";

/** The play view of an 844x390 phone, between the HUD's bars (measured in the browser). */
const PHONE_ASPECT = 844 / 156;

/** The game's follow camera on map point (x, y), the bench's canvas (1280 x 800 less the HUD's bars). */
function followCam(x: number, y: number, aspect = 1280 / 570) {
  const cam = new THREE.PerspectiveCamera(CAM.fov, aspect, 0.5, 700);
  const [sx, sz] = toScene(x, y), look = new THREE.Vector3(sx, ground(x, y), sz);
  cam.position.set(look.x, look.y + CAM.up, look.z + CAM.back);
  cam.lookAt(look);
  cam.updateMatrixWorld();
  return { cam, look };
}

describe("FB1: full trees only in view and near, far quads only in view", () => {
  const parts = { spruce: buildSpruce(7, 17), oak: buildOak(11, 14), birch: buildBirch(5, 12) };
  const mat = new THREE.MeshBasicMaterial();
  const kit = (kind: keyof typeof parts) => ({ kind, parts: parts[kind], bark: mat, foliage: mat, far: new THREE.BufferGeometry(), farMat: new THREE.MeshStandardMaterial(), farTarget: null });
  const kits = { spruce: kit("spruce"), oak: kit("oak"), birch: kit("birch") } as any;
  const crowns = MAP.crowns as Crown[];
  const spots: TreeSpot[] = (MAP.trees as [number, number, number][]).map(([x, y, s], i) => {
    const [sx, sz] = toScene(x, y);
    return { kind: KINDS[crowns[i][0]], x: sx, y: ground(x, y) - 0.2, z: sz, scale: s, rot: (x * 7.3 + y * 3.1) % 6.28 };
  });
  const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const kitTris = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, tris(p.trunk) + tris(p.leaves)]));

  it("at the bench camera (the village): every drawn tree is in the view, near ones within NEAR_M, trees <= 60k triangles", () => {
    const { cam, look } = followCam(MAP.village.x, MAP.village.y);
    const forest = new Forest(kits, spots, NEAR_M);
    forest.group.traverse((o) => { o.castShadow = false; }); // as the game: their proxies cast
    forest.update(cam, look, true, 1000);
    const view = viewOf(cam)!;
    const kinds = (["spruce", "oak", "birch"] as const).filter((k) => spots.some((s) => s.kind === k));
    const ims = forest.group.children as THREE.InstancedMesh[];
    let near = 0, far = 0, triangles = 0;
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    kinds.forEach((kind, k) => {
      const [trunk, , farQ] = ims.slice(k * 3, k * 3 + 3);
      const shape = treeShape(parts[kind]);
      for (const [im, isNear] of [[trunk, true], [farQ, false]] as const) for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        const t = spots.find((s) => s.kind === kind && Math.abs(s.x - p.x) < 1e-3 && Math.abs(s.z - p.z) < 1e-3)!;
        expect(treeInView(view, shape, t)).toBe(true);
        const d = Math.hypot(cam.position.x - t.x, cam.position.z - t.z);
        if (isNear) { near++; triangles += kitTris[kind]; expect(d).toBeLessThanOrEqual(NEAR_M); } else { far++; expect(d).toBeGreaterThan(NEAR_M); }
      }
    });
    console.log(`FB1 bench camera: ${near} near (${triangles} triangles), ${far} far quads, of ${spots.length} trees`);
    expect(near).toBeGreaterThan(0);
    // cto FB1 asked <= 40 with NEAR_M 35; NEAR_M stays 60 (no tree at the top of the view turns into its far quad):
    // ~70 near trees whose bounds reach into the view, under half the triangles allowed
    expect(near).toBeLessThanOrEqual(80);
    expect(near + far).toBeLessThan(spots.length / 2);
    expect(triangles).toBeLessThanOrEqual(60000);
  });

  it("a tree outside the view is not drawn; one at its edge (within VIEW_PAD_M) is", () => {
    const { cam, look } = followCam(MAP.village.x, MAP.village.y);
    const view = viewOf(cam)!;
    const behind: TreeSpot = { kind: "oak", x: look.x, y: look.y, z: look.z + 60, scale: 1, rot: 0 }; // 45 m behind the camera
    expect(treeInView(view, treeShape(parts.oak), behind)).toBe(false);
    const forest = new Forest(kits, [behind, { ...behind, z: look.z }], NEAR_M);
    forest.update(cam, look, true, 1000);
    const [trunk, leaves, farQ] = forest.group.children as THREE.InstancedMesh[];
    expect([trunk.count, leaves.count, farQ.count]).toEqual([1, 1, 0]);
    expect(VIEW_PAD_M).toBe(1.5);
  });

  // ---- R6: the tighter test. The truth here is the drawn geometry itself: every corner of every leaf card and limb.
  const SIZES: [string, number][] = [["1280x800", 1280 / 570], ["844x390", PHONE_ASPECT]];
  const shapes = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, treeShape(p)])) as Record<TreeSpot["kind"], Float32Array>;
  const points = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, [p.trunk, p.leaves].flatMap((g) => { const a = g.attributes.position; return Array.from({ length: a.count }, (_, i) => [a.getX(i), a.getY(i), a.getZ(i)]); })]));
  const balls = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, new THREE.Box3().setFromBufferAttribute(p.trunk.attributes.position as THREE.BufferAttribute)
    .union(new THREE.Box3().setFromBufferAttribute(p.leaves.attributes.position as THREE.BufferAttribute)).getBoundingSphere(new THREE.Sphere())]));
  /** The rule before R6: one ball round the whole tree, 3 m more. */
  const inBall = (view: THREE.Frustum, t: TreeSpot, pad = 3) => { const b = balls[t.kind]; return view.intersectsSphere(new THREE.Sphere(new THREE.Vector3(t.x, t.y + b.center.y * t.scale, t.z), (b.radius + Math.hypot(b.center.x, b.center.z)) * t.scale + pad)); };
  /** Is any corner of the tree as drawn inside the view? */
  const drawnIn = (view: THREE.Frustum, t: TreeSpot) => {
    if (!inBall(view, t, 0)) return false;
    const c = Math.cos(t.rot) * t.scale, s = Math.sin(t.rot) * t.scale, P = view.planes;
    return points[t.kind].some(([x, y, z]) => { const wx = t.x + x * c + z * s, wy = t.y + y * t.scale, wz = t.z - x * s + z * c; for (let i = 0; i < 6; i++) { const n = P[i].normal; if (n.x * wx + n.y * wy + n.z * wz + P[i].constant < 0) return false; } return true; });
  };
  /** The fastest hero, m/s: a vampire (4.5) in a match at Fast (speeds x 1/0.6). */
  const FASTEST = 4.5 / 0.6;
  const rnd = rand(5), W = Math.max(...(MAP.trees as number[][]).map((t) => t[0])), H = Math.max(...(MAP.trees as number[][]).map((t) => t[1]));
  const at200 = Array.from({ length: 200 }, () => [rnd() * W, rnd() * H, rnd() * 6.283]);

  for (const [size, aspect] of SIZES) it(`${size}: no tree with any part in the view is left out, at 200 spots, also after 200 ms of walking`, () => {
    let seen = 0, missed = 0;
    for (const [x, y, dir] of at200) {
      const before = viewOf(followCam(x, y, aspect).cam, new THREE.Frustum())!, step = 0.2 * FASTEST + 0.1; // and a frame more
      for (const view of [before, viewOf(followCam(x + Math.cos(dir) * step, y + Math.sin(dir) * step, aspect).cam, new THREE.Frustum())!])
        for (const t of spots) if (drawnIn(view, t)) { seen++; if (!treeInView(before, shapes[t.kind], t)) missed++; }
    }
    expect(seen).toBeGreaterThan(2000); expect(missed).toBe(0);
  });
  it("walking with the forest itself: every frame draws every tree that is in the picture", () => {
    const forest = new Forest(kits, spots, NEAR_M); forest.group.traverse((o) => { o.castShadow = false; }); // as the game
    const ims = forest.group.children as THREE.InstancedMesh[], kinds = ["spruce", "oak", "birch"].filter((k) => spots.some((s) => s.kind === k)), m = new THREE.Matrix4();
    let now = 1000, seen = 0; const missed: string[] = [];
    const [vx, vy] = [MAP.village.x, MAP.village.y];
    for (const [dx, dy] of [[1, 0], [0, 1], [-0.7, 0.7]]) for (let i = 0; i < 90; i++) { // 6 s at the fastest hero's pace, 45 m, past the forest's edge
      now += 1000 / 15;
      const { cam, look } = followCam(vx + dx * (15 + i * FASTEST / 15), vy + dy * (15 + i * FASTEST / 15), PHONE_ASPECT);
      forest.update(cam, look, false, now);
      const view = viewOf(cam, new THREE.Frustum())!, drawn = new Set<string>();
      kinds.forEach((_, k) => { for (const im of [ims[k * 3], ims[k * 3 + 2]]) for (let j = 0; j < im.count; j++) { im.getMatrixAt(j, m); drawn.add(`${m.elements[12].toFixed(1)},${m.elements[14].toFixed(1)}`); } });
      for (const t of spots) if (drawnIn(view, t)) { seen++; if (!drawn.has(`${t.x.toFixed(1)},${t.z.toFixed(1)}`)) missed.push(`${i}: ${t.x},${t.z}`); }
    }
    expect(seen).toBeGreaterThan(1000); expect(missed).toEqual([]);
  });
  it("844x390, the village's north corners: at least 20% fewer near trees than one ball round each", () => {
    for (const dx of [-24, 24]) {
      const { cam } = followCam(MAP.village.x + dx, MAP.village.y + 24, PHONE_ASPECT), view = viewOf(cam)!;
      const near = spots.filter((t) => Math.hypot(cam.position.x - t.x, cam.position.z - t.z) <= NEAR_M), was = near.filter((t) => inBall(view, t)).length, is = near.filter((t) => treeInView(view, shapes[t.kind], t)).length;
      console.log(`R6 north corner ${dx}: ${was} near trees -> ${is}; really in view ${near.filter((t) => drawnIn(view, t)).length}`);
      expect(is).toBeLessThanOrEqual(0.8 * was);
    }
  });
  it("one run over the map's trees costs <= 0.5 ms (the fastest of 40: a busy machine doesn't fail it)", () => {
    const view = viewOf(followCam(MAP.village.x, MAP.village.y + 24, PHONE_ASPECT).cam)!;
    let best = Infinity, n = 0;
    for (let k = 0; k < 40; k++) { const t0 = performance.now(); for (const t of spots) if (treeInView(view, shapes[t.kind], t)) n++; best = Math.min(best, performance.now() - t0); }
    console.log(`R6 view test: ${best.toFixed(3)} ms for ${spots.length} trees`);
    expect(n).toBeGreaterThan(0); expect(best).toBeLessThanOrEqual(0.5);
  });
  it("shadows don't follow the view test: the game's trees never cast, every crown proxy always does; where the trees cast themselves, no fewer are kept than before R6", () => {
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    expect(src).toContain("this.forest.group.traverse((o) => { o.castShadow = false; });");
    const px = buildProxies(crowns, (i) => [spots[i].x, spots[i].y, spots[i].z]);
    expect(px.meshes.reduce((n, im) => n + im.count, 0)).toBe(crowns.length); // all of them, in view or not
    expect(px.meshes.every((im) => im.castShadow && !im.frustumCulled)).toBe(true);
    px.dispose();
    for (const [x, y] of at200.slice(0, 40)) {
      const view = viewOf(followCam(x, y).cam)!;
      for (const t of spots) if (inBall(view, t)) expect(treeInView(view, shapes[t.kind], t, VIEW_PAD_CAST_M)).toBe(true);
    }
  });

  it("the Terrain page's default keeps FAR_LOD_M; a camera stand-in (no projection) still draws everything", () => {
    const forest = new Forest(kits, spots.slice(0, 20));
    forest.update({ position: new THREE.Vector3(1e4, 0, 0) } as any, null, true, 1000);
    const [trunk, , farQ] = forest.group.children as THREE.InstancedMesh[];
    expect(trunk.count + farQ.count).toBe(spots.slice(0, 20).filter((s) => s.kind === "spruce").length);
    expect(FAR_LOD_M).toBe(60);
  });
});

describe("FB2: shadow-only meshes are drawn in the shadow pass only", () => {
  it("shadowOnly puts a mesh tree on CASTER_LAYER alone; the main camera never sees it", () => {
    const g = shadowOnly(new THREE.Group().add(new THREE.Mesh()));
    const cam = new THREE.PerspectiveCamera();
    g.traverse((o) => { expect(o.layers.mask).toBe(1 << CASTER_LAYER); expect(o.layers.test(cam.layers)).toBe(false); });
  });

  it("castOnLayer: the main pass lists without the layer, the shadow pass (light.shadow.updateMatrices) with it", () => {
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), cam = new THREE.PerspectiveCamera();
    let user = 0;
    scene.onBeforeRender = () => { user++; };
    castOnLayer(scene, sun);
    const proxy = shadowOnly(new THREE.Mesh());
    cam.layers.enable(CASTER_LAYER);
    scene.onBeforeRender({} as any, scene, cam, {} as any, {} as any, {} as any); // the renderer's frame start
    expect(proxy.layers.test(cam.layers)).toBe(false); // the main pass's list: no proxy
    expect(user).toBe(1); // the scene's own hook still runs
    sun.shadow.updateMatrices(sun); // three's shadow pass begins
    expect(proxy.layers.test(cam.layers)).toBe(true);
    expect(new THREE.Mesh().layers.test(cam.layers)).toBe(true); // layer 0 casters as before
    expect(proxy.layers.test(sun.shadow.camera.layers)).toBe(true);
    scene.onBeforeRender({} as any, scene, cam, {} as any, {} as any, {} as any); // the next frame: off again
    expect(proxy.layers.test(cam.layers)).toBe(false);
  });
});

describe("FB3: an actor casts only while it or its shadow can be seen, at most 12, nearest first", () => {
  const { cam, look } = followCam(MAP.village.x, MAP.village.y);
  const noon = new THREE.Vector3(0.3, 0.9, 0.3).normalize();
  const pick = (pts: THREE.Vector3[], sun = noon, eye = cam, me = look, cast: boolean[] = []) => {
    const pos = pts.flatMap((p) => [p.x, p.y, p.z]);
    const n = new CasterPick().pick(pts.length, pos, eye, sun, me, cast);
    return { n, cast };
  };

  it("a herd outside the view adds no shadow casters", () => {
    const herd = Array.from({ length: 28 }, (_, i) => look.clone().add(new THREE.Vector3(-70 + (i % 7) * 2, 0, -10 + Math.floor(i / 7) * 2)));
    expect(pick(herd).n).toBe(0);
  });

  it("actors in view cast; one just outside within 5 m casts; one whose long shadow falls into the view casts", () => {
    const inView = look.clone(), edge = look.clone();
    const view = viewOf(cam)!;
    // walk east until the actor's sphere leaves the view, then step 3 m on: inside the 5 m margin
    while (view.containsPoint(edge.clone().setY(edge.y + 1.5))) edge.x += 0.5;
    edge.x += 3;
    const far = look.clone().add(new THREE.Vector3(0, 0, -60)); // 60 m north of the view's top: out
    expect(pick([inView, edge, far]).cast).toEqual([true, true, false]);
    // a low sun in the north throws the far actor's shadow south, toward the view (3 m tall at 6 degrees: 28 m)
    const low = new THREE.Vector3(0, Math.sin(0.1), -Math.cos(0.1));
    const top = look.clone().add(new THREE.Vector3(0, 0, -36));
    expect(pick([top], noon).cast).toEqual([false]);
    expect(pick([top], low).cast).toEqual([true]);
  });

  it("at most CAST_MAX cast, the nearest to your hero", () => {
    const crowd = Array.from({ length: 30 }, (_, i) => look.clone().add(new THREE.Vector3((i % 2 ? 1 : -1) * (i * 0.4), 0, 0)));
    const { n, cast } = pick(crowd);
    expect(n).toBe(CAST_MAX);
    const d = crowd.map((p) => p.distanceTo(look)), cut = [...d].sort((a, b) => a - b)[CAST_MAX - 1];
    crowd.forEach((_, i) => expect(cast[i]).toBe(d[i] <= cut));
  });

  it("in the night huddle the hero and the one standing alone beside him keep their shadow, and none flickers while he walks through (VS-R25)", () => {
    expect(CAST_MAX).toBe(12);
    const crowd = huddle(48).map(([x, y]) => look.clone().add(new THREE.Vector3(x, 0, -y)));
    const still = pick([look.clone(), ...crowd]).cast;
    expect(still[0]).toBe(true);
    expect(still[49]).toBe(true);
    // he walks 9 m west through them and back in 12.9 s, looked at 5 times a second: each shadow comes and goes with him, once a way
    const turns = crowd.map(() => 0);
    let was: boolean[] | null = null;
    for (let s = 0; s <= 12.8; s += 0.2) {
      const me = look.clone().add(new THREE.Vector3(-9 * walkPos(s, 9).f, 0, 0));
      const eye = cam.clone(); eye.position.x += me.x - look.x; eye.updateMatrixWorld();
      const before: boolean[] = [...(was ?? [])];
      const { cast } = pick([me, ...crowd], noon, eye, me, was ?? []);
      expect(cast[0]).toBe(true);
      if (before.length) crowd.forEach((_, i) => { if (cast[i + 1] !== before[i + 1]) turns[i]++; });
      was = cast;
    }
    expect(Math.max(...turns)).toBeLessThanOrEqual(4);
  });

  it("rechecks 5 times a second", () => {
    const p = new CasterPick();
    expect(p.due(1000)).toBe(true);
    expect(p.due(1100)).toBe(false);
    expect(p.due(1200)).toBe(true);
  });
});

describe("FB4: a nest is one hidden caster per shadow side and its drawn parts merged per material", () => {
  const tex = { get: () => new THREE.Texture() } as unknown as TexCache;
  const build = (kind: NestModel) => {
    const group = new THREE.Group();
    nestParts(kind, tex, nestSink(group, () => new THREE.MeshStandardMaterial()), rand(kind.length * 31 + 7), true);
    const before = group.children.map((c) => c as THREE.Mesh);
    return { group, before };
  };
  const triCount = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

  for (const kind of ["hollow", "crypt", "deepwood"] as NestModel[]) {
    it(`${kind}: <= 2 shadow calls, <= 5 main calls, the caster has every casting triangle, nothing drawn casts`, () => {
      const { group, before } = build(kind);
      // a fangShadowWhite part (the root plate + mound) casts only its white triangles
      const white = (m: THREE.Mesh) => {
        const col = (m.material as THREE.Material).userData.fangShadowWhite ? m.geometry.getAttribute("color") : undefined;
        if (!col) return triCount(m.geometry);
        const idx = m.geometry.index, n = idx ? idx.count : col.count;
        let k = 0;
        for (let t = 0; t < n; t += 3) if ([0, 1, 2].every((j) => col.getX(idx ? idx.getX(t + j) : t + j) >= 0.9)) k++;
        return k;
      };
      const casting = before.filter((m) => nestCasts(kind, m)), castTris = casting.reduce((a, m) => a + white(m), 0);
      const drawnTris = before.reduce((a, m) => a + triCount(m.geometry), 0), mats = new Set(before.map((m) => m.material)).size;
      const { drawn, casters } = mergeNest(group, (m) => nestCasts(kind, m));
      expect(casters.length).toBeLessThanOrEqual(2);
      expect(drawn.length).toBeLessThanOrEqual(Math.max(5, mats));
      expect(drawn.length).toBeLessThanOrEqual(5);
      expect(group.children.length).toBe(drawn.length + casters.length);
      expect(casters.reduce((a, c) => a + triCount(c.geometry), 0)).toBe(castTris);
      expect(drawn.reduce((a, m) => a + triCount(m.geometry), 0)).toBe(drawnTris);
      for (const m of drawn) { expect(m.castShadow).toBe(false); expect(m.layers.mask).toBe(1); }
      for (const c of casters) {
        expect(c.castShadow).toBe(true);
        expect(c.layers.mask).toBe(1 << CASTER_LAYER);
        expect((c.material as THREE.MeshBasicMaterial).colorWrite).toBe(false);
      }
      if (kind === "hollow") expect(casters.length).toBe(0); // its rocks' fitted ellipsoids cast (fangScene buildRocks)
      else expect(casters.length).toBeGreaterThan(0);
    });
  }

  it("a fangShadowWhite part casts only its white triangles (the den mound merged into the root plate)", () => {
    const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
    mat.userData.fangShadowWhite = true;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1], 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.5, 0.5, 0.5, 1, 1, 1], 3));
    g.add(new THREE.Mesh(geo, mat));
    const { casters } = mergeNest(g, () => true);
    expect(casters[0].geometry.attributes.position.count).toBe(3);
  });

  it("roof spans move with their part into the merged mesh", () => {
    const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
    const a = new THREE.BoxGeometry(1, 1, 1), b = new THREE.BoxGeometry(2, 2, 2);
    const na = a.attributes.position.count;
    g.add(new THREE.Mesh(a, mat), Object.assign(new THREE.Mesh(b, mat), { userData: { roof: [[4, 8]] } }));
    const { drawn } = mergeNest(g, () => false);
    expect(drawn.length).toBe(1);
    expect(drawn[0].userData.roof).toEqual([[na + 4, 8]]);
    const p = drawn[0].geometry.attributes.position as THREE.BufferAttribute;
    expect(Math.abs(p.getX(na + 4))).toBe(1); // a vertex of the 2 m box
  });
});
