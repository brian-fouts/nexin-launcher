// CR: a townsperson's hidden tools, loads and weapons aren't drawn, and nothing that shows is ever left out.
// @ts-ignore node types are not in the build
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { crowdRows } from "./fangBenchPage";
import { WEAPONS, WEAPON_CODE } from "./fangLogic";
import { shrink } from "./fangShrink";
import { Shrinker } from "./fangShrinkLater";
import { BodyLists, Crowd, type Person, FAR_BODY, FULL_KEEP_M, FULL_MAX, FullPick, PROP_GONE, dress, shadeFar, skinOf, type Dressed } from "./fangCrowd";

type V = { at: [number, number, number]; on: [number, number][] }; // a vertex and its [bone, weight]s
/** A small rig: hips > hand > prop_bow > string, hand > prop_axe; a body triangle, one of each prop's, the string's, and two
 *  that hang on a prop only in part. */
function rig() {
  const names = ["hips", "hand", "prop_bow", "string", "prop_axe"], parent = [-1, 0, 1, 2, 1];
  const bones = names.map((n) => Object.assign(new THREE.Bone(), { name: n }));
  parent.forEach((p, i) => { if (p >= 0) bones[p].add(bones[i]); bones[i].position.set(0.1 * i, 0.2, 0); });
  const tri = (b: number | [number, number][], y: number): V[] => [0, 1, 2].map((k) => ({ at: [k * 0.1, y + (k === 1 ? 0.1 : 0), 0.05 * k], on: typeof b === "number" ? [[b, 1]] : b }));
  const mixed = tri(4, 5); mixed[1] = { ...mixed[1], on: [[1, 1]] }; // one corner in the hand
  const tris = [tri(0, 0), tri(2, 1), tri(3, 2), tri(4, 3), tri([[1, 0.5], [2, 0.5]], 4), mixed];
  const v = tris.flat(), g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v.flatMap((q) => q.at), 3));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(v.flatMap((q) => [0, 1, 2, 3].map((k) => q.on[k]?.[0] ?? 2)), 4)); // unused slots name a prop: weight 0 counts for nothing
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(v.flatMap((q) => [0, 1, 2, 3].map((k) => q.on[k]?.[1] ?? 0)), 4));
  g.setIndex(v.map((_, i) => i));
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial()), root = new THREE.Group();
  mesh.add(bones[0]); root.add(mesh); root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  return { root, mesh, bones };
}
/** The triangles of `m` that have any size as it stands now, as sorted corner keys. */
function seen(m: THREE.SkinnedMesh): string[] {
  m.updateMatrixWorld(true);
  const i = m.geometry.index!.array, p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], out: string[] = [];
  for (let t = 0; t < i.length; t += 3) {
    p.forEach((v, k) => m.getVertexPosition(i[t + k], v));
    if (new THREE.Triangle(...(p as [THREE.Vector3, THREE.Vector3, THREE.Vector3])).getArea() > 1e-9) out.push([i[t], i[t + 1], i[t + 2]].join());
  }
  return out.sort();
}
const worn = (mesh: THREE.SkinnedMesh, lists: BodyLists): Dressed => ({ lists, mesh, mask: -1 });

describe("the props of a townsperson (CR)", () => {
  it("draws exactly the triangles that have any size, for every mix of props and in the middle of a change", () => {
    const { mesh, bones } = rig(), full = mesh.geometry, d = worn(mesh, BodyLists.of(mesh)!);
    for (const bow of [0, 1e-4, 0.01, 0.4, 1]) for (const axe of [0, 1e-4, 0.01, 0.4, 1]) {
      bones[2].scale.setScalar(bow); bones[4].scale.setScalar(axe);
      mesh.geometry = full; const was = seen(mesh);
      dress({ ...d, mask: -1 }); expect(seen(mesh), `${bow} ${axe}`).toEqual(was);
    }
  });

  it("a hidden prop costs nothing; what hangs on it only in part always stays", () => {
    const { mesh, bones } = rig(), d = worn(mesh, BodyLists.of(mesh)!);
    const n = (bow: number, axe: number) => { bones[2].scale.setScalar(bow); bones[4].scale.setScalar(axe); dress(d); return mesh.geometry.drawRange.count / 3; };
    expect(n(0, 0)).toBe(3); // the body and the two mixed ones
    expect(n(1, 0)).toBe(5); // with the bow its string
    expect(n(0, 1)).toBe(4);
    expect(n(1, 1)).toBe(6);
    expect(n(PROP_GONE, 0)).toBe(3);
  });

  it("actors of one model share the lists and the vertex data, each shows its own props", () => {
    const { root, mesh, bones } = rig(), lists = BodyLists.of(mesh)!;
    const [a, b] = [0, 1].map(() => skinOf(SkeletonUtils.clone(root))!);
    const [da, db] = [worn(a, lists), worn(b, lists)];
    a.skeleton.bones[2].scale.setScalar(0); b.skeleton.bones[4].scale.setScalar(0);
    dress(da); dress(db);
    expect(a.geometry).not.toBe(b.geometry);
    expect(a.geometry.getAttribute("position")).toBe(mesh.geometry.getAttribute("position"));
    expect(bones[2].scale.x).toBe(1); // the template's own stay
    const first = a.geometry;
    a.skeleton.bones[2].scale.setScalar(1); a.skeleton.bones[4].scale.setScalar(0); dress(da);
    expect(a.geometry).toBe(b.geometry); // the same props: the same list
    a.skeleton.bones[2].scale.setScalar(0); a.skeleton.bones[4].scale.setScalar(1); dress(da);
    expect(a.geometry).toBe(first);
  });

  it("a model with no triangle list keeps its whole mesh; one without props is all body", () => {
    const { mesh } = rig();
    mesh.geometry.setIndex(null); expect(BodyLists.of(mesh)).toBeNull();
    const bare = rig(); bare.bones[2].name = "bow"; bare.bones[4].name = "axe";
    expect(BodyLists.of(bare.mesh)!.body).toHaveLength(18);
  });

  it("a far body is short and holds the whole of what it holds, and changes nobody else's", () => {
    // a round body of 2280 triangles on the hips, an axe of 6 on its bone
    const g = new THREE.SphereGeometry(0.5, 40, 30), n = g.getAttribute("position").count, bones = ["hips", "prop_axe"].map((k) => Object.assign(new THREE.Bone(), { name: k }));
    const p = [...g.getAttribute("position").array], idx = [...g.index!.array], body = idx.length / 3;
    for (let t = 0; t < 6; t++) { p.push(1, t, 0, 2, t, 0, 1, t + 1, 0); idx.push(n + t * 3, n + t * 3 + 1, n + t * 3 + 2); }
    const at = new THREE.BufferGeometry(), count = p.length / 3, b = (v: number) => (v < n ? 0 : 1);
    at.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); at.setIndex(idx);
    at.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(Array.from({ length: count }, (_, v) => [b(v), 0, 0, 0]).flat(), 4));
    at.setAttribute("skinWeight", new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [1, 0, 0, 0]).flat(), 4));
    const mesh = new THREE.SkinnedMesh(at); bones[0].add(bones[1]); mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones));
    const lists = BodyLists.of(mesh)!, d = worn(mesh, lists), tris = () => mesh.geometry.drawRange.count / 3;
    expect(body).toBeGreaterThan(2000);
    dress(d); expect(tris()).toBe(body + 6); // nobody has asked yet: whole
    dress(d, false); expect(tris()).toBe(body + 6); // the shorter list isn't in yet
    lists.setFar(shrink(lists.body, lists.points(), FAR_BODY));
    dress(d); expect(d.full).toBe(false); expect(tris()).toBeLessThanOrEqual(FAR_BODY + 6); expect(tris()).toBeGreaterThan(FAR_BODY - 50);
    expect([...mesh.geometry.index!.array].slice(-18)).toEqual(idx.slice(-18)); // the axe, triangle for triangle
    const far = mesh.geometry; bones[1].scale.setScalar(0); dress(d); expect(d.full).toBe(false); expect(tris()).toBeLessThanOrEqual(FAR_BODY); // still far, its hands empty
    const farBody = tris();
    dress(d, true); expect(tris()).toBe(body); expect(far.getAttribute("position")).toBe(at.getAttribute("position"));
    // a full body throws the far one's shadow, and is whole again for the picture
    shadeFar(mesh); bones[1].scale.setScalar(1); dress(d); expect(tris()).toBe(body + 6);
    const draw = mesh.geometry.drawRange, nope = [null, null, null, null, null, null] as any;
    (mesh.onBeforeShadow as any)(...nope); expect(draw.start / 3).toBe(body + 6); expect(tris()).toBe(farBody + 6);
    const all = [...mesh.geometry.index!.array]; expect(all.slice(0, draw.start).slice(-18)).toEqual(idx.slice(-18)); expect(all.slice(-18)).toEqual(idx.slice(-18));
    (mesh.onAfterShadow as any)(...nope); expect([draw.start, tris()]).toEqual([0, body + 6]);
    dress(d, false); (mesh.onBeforeShadow as any)(...nope); expect([draw.start, tris()]).toEqual([0, farBody + 6]); (mesh.onAfterShadow as any)(...nope); expect(tris()).toBe(farBody + 6);
  });
});

describe("the shorter lists come from a worker (CR)", () => {
  class Fake { static made = 0; static ended = 0; static mode: "answers" | "fails" | "silent" | "refuses" = "answers"; onmessage: any; onerror: any;
    constructor() { Fake.made++; }
    postMessage(d: any) {
      if (Fake.mode === "refuses") throw new Error("can't be sent");
      if (Fake.mode !== "silent") queueMicrotask(() => (Fake.mode === "fails" ? this.onerror() : this.onmessage({ data: { id: d.id, list: shrink(d.idx, d.pts, d.target) } })));
    }
    terminate() { Fake.ended++; } }
  const use = (mode: typeof Fake.mode) => { vi.stubGlobal("Worker", Fake); Fake.made = Fake.ended = 0; Fake.mode = mode; return new Shrinker(); };
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const g = new THREE.SphereGeometry(1, 16, 12), idx = Uint32Array.from(g.index!.array), pts = { position: g.getAttribute("position").array };
  const model = (setFar = vi.fn()) => ({ body: idx, points: () => pts, setFar });

  it("one worker for all models, ended after the last", async () => {
    const s = use("answers"), [a, b] = await Promise.all([s.shrink(idx, pts, 100), s.shrink(idx, pts, 60)]);
    expect([a!.length / 3 <= 100, b!.length / 3 <= 60, Fake.made, Fake.ended]).toEqual([true, true, 1, 1]);
    const m = model(); await s.far(m, 100); expect(m.setFar.mock.calls).toEqual([[a]]);
  });
  it("without one, or when it fails or takes nothing, everybody keeps the full body", async () => {
    for (const mode of ["fails", "refuses"] as const) {
      const s = use(mode), a = model(), b = model(); await Promise.all([s.far(a, 100), s.far(b, 90)]);
      expect([a.setFar.mock.calls.length, b.setFar.mock.calls.length, Fake.made - Fake.ended]).toEqual([0, 0, 0]);
    }
    const s = use("answers"), m = model(); vi.stubGlobal("Worker", undefined); await s.far(m, 100); expect(m.setFar).not.toHaveBeenCalled();
  });
  it("an error on the way is said, never thrown", async () => {
    const said = vi.spyOn(console, "warn").mockImplementation(() => {});
    await use("answers").far(model(vi.fn(() => { throw new Error("no"); })), 100);
    await use("answers").far({ ...model(), points: () => { throw new Error("no"); } }, 100);
    expect(said).toHaveBeenCalledTimes(2);
  });
  it("a worker that hasn't answered ends with the scene, and nothing comes after", async () => {
    const s = use("silent"), m = model(), job = s.far(m, 100); expect([Fake.made, Fake.ended]).toEqual([1, 0]);
    s.dispose(); await job; expect([m.setFar.mock.calls.length, Fake.ended]).toEqual([0, 1]);
    await s.far(m, 100); expect(Fake.made).toBe(1);
    const late = use("answers"), n = model(), j = late.far(n, 100); await Promise.resolve(); late.dispose(); await j; expect(n.setFar).not.toHaveBeenCalled();
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string;
    expect(src.slice(src.indexOf("  destroy() {"))).toMatch(/this\.shrinker\.dispose\(\);/); // the scene does end it
  });
});

describe("the crowd bench (CR)", () => {
  it("48 people, 16 of them with the four weapons, nobody on top of another or of you", () => {
    const u = crowdRows(48, 10, 20), at = Array.from({ length: 48 }, (_, i) => [u[i * 7 + 2] / 10, u[i * 7 + 3] / 10]);
    expect(u).toHaveLength(48 * 7); expect(new Set(at.map((_, i) => u[i * 7])).size).toBe(48);
    for (const w of WEAPONS) expect(at.filter((_, i) => u[i * 7 + 1] === WEAPON_CODE[w])).toHaveLength(4);
    at.forEach(([x, y], i) => { expect(Math.hypot(x - 10, y - 20)).toBeGreaterThan(1.1); at.slice(0, i).forEach(([a, b]) => expect(Math.hypot(x - a, y - b)).toBeGreaterThan(0.7)); });
  });
});

describe("who keeps the full body (CR)", () => {
  const ring = (n: number) => Array.from({ length: n }, (_, i) => [1 + i, 0]).flat();
  it("the 12 nearest to the point the camera follows", () => {
    const p = new FullPick(), full: boolean[] = [];
    p.pick(48, ring(48), 0, 0, full);
    expect(full.map((f, i) => (f ? i : -1)).filter((i) => i >= 0)).toEqual([...Array(FULL_MAX).keys()]);
    p.pick(5, ring(5), 0, 0, full); expect(full.slice(0, 5)).toEqual(Array(5).fill(true));
  });
  it("whoever is full keeps it until somebody is 0.6 m nearer", () => {
    const p = new FullPick(), pos = ring(13), full: boolean[] = [];
    p.pick(13, pos, 0, 0, full);
    pos[24] = 12 - FULL_KEEP_M + 0.05; p.pick(13, pos, 0, 0, full); expect([full[11], full[12]]).toEqual([true, false]);
    pos[24] = 12 - FULL_KEEP_M - 0.05; p.pick(13, pos, 0, 0, full); expect([full[11], full[12]]).toEqual([false, true]);
    pos[24] = 12 + FULL_KEEP_M - 0.05; p.pick(13, pos, 0, 0, full); expect([full[11], full[12]]).toEqual([false, true]);
  });
  it("five times a second, and at once for somebody new", () => {
    const p = new FullPick();
    expect([p.due(1000, false), p.due(1100, false), p.due(1100, true), p.due(1290, false), p.due(1301, false)]).toEqual([true, false, true, false, true]);
  });
  const person = (x: number, more: Partial<Person> = {}): Person => { const { mesh } = rig(); return { dressed: worn(mesh, BodyLists.of(mesh)!), x, z: 0, root: { visible: true }, ...more }; };
  const whole = (ps: Person[]) => ps.map((p) => p.dressed!.full);
  it("your own hero and everybody lying are full on top of the 12, however far", () => {
    const crowd = new Crowd(), ps = Array.from({ length: 20 }, (_, i) => person(i + 1)), me = person(0, { own: true }), dead = person(40, { lying: true });
    crowd.dress([me, dead, ...ps], 0, 0, 0);
    expect(whole([me, dead])).toEqual([true, true]); expect(whole(ps)).toEqual(ps.map((_, i) => i < FULL_MAX));
    ps[19].lying = true; crowd.dress([me, dead, ...ps], 10, 0, 0); expect(whole([ps[19]])).toEqual([true]); // at once
  });
  it("somebody new gets a body at once; the others wait for the next look; the hidden and the far away don't count", () => {
    const crowd = new Crowd(), ps = Array.from({ length: 12 }, (_, i) => person(i + 1));
    ps.push(person(0.5, { root: { visible: false } }), person(NaN));
    crowd.dress(ps, 0, 0, 0); expect(whole(ps)).toEqual([...Array(12).fill(true), undefined, undefined]);
    ps[0].x = 30; crowd.dress(ps, 50, 0, 0); expect(ps[0].dressed!.full).toBe(true); // 12 are 12
    ps.push(person(2.5)); crowd.dress(ps, 60, 0, 0); expect([ps[0].dressed!.full, ps[14].dressed!.full]).toEqual([false, true]);
    ps[0].x = 0.1; crowd.dress(ps, 100, 0, 0); expect(ps[0].dressed!.full).toBe(false); crowd.dress(ps, 261, 0, 0); expect(ps[0].dressed!.full).toBe(true);
  });
  it("what somebody is, does or stands in changes nothing", () => {
    const ps = () => Array.from({ length: 20 }, (_, i) => person(i + 1)), a = ps(), b = ps().map((p, i) => Object.assign(p, { state: i, kind: i % 3, w: "axe", shade: 1, hp: 5 }));
    new Crowd().dress(a, 0, 0, 0); new Crowd().dress(b, 0, 0, 0); expect(whole(b)).toEqual(whole(a));
  });
});
