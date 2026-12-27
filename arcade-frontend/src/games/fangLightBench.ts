// Of Fire and Fang's light bench (step 36b): the torch shadows of a match on the real scene, in made-up towns. Nothing imports this:
// scripts/fang-light-bench.mjs loads it from the dev server into the page of ?bench=1, so no build holds it. It takes the
// drawing over: made-up lights and buildings (or rows handed in), each one switched by itself, both views, the shadows on or
// off; it times the GPU, and holds the drawn ground against fangLight.fixture.json.
import * as THREE from "three";
import { LIGHT, addPools, makePools, poolBrightness, poolLight, torchShadows, POOL_SLOTS, type GroundPools } from "../art/fangMaterials";
import { LightShadows, lightAt, lightEntries, type Box } from "./fangLight";
import { BRAZIER_FLAME, FangScene, MAP, ground } from "./fangScene";
import { TORCH } from "../art/fangLogic";
import { HUMANS, lookAt, unitRows } from "./fangLogic";
import { DAY_S } from "./fangSun";

export interface LightScene { lights: number[][]; buildings: number[][]; units?: number[]; at: [number, number]; side: number; shadows?: boolean }
/** A brazier's foot beside a torch's (fangScene.groundPools: the flames' heights, squared). */
const FOOT = (TORCH.flame * TORCH.flame) / (BRAZIER_FLAME * BRAZIER_FLAME);
type Square = { l: number[][]; b: Box[]; g: number[]; e: number[] };

/** Takes the running bench page's scene over (it must have loaded). */
export async function lightBench() {
  const P = FangScene.prototype, draw = P.draw, setLights = P.setLights, setBuildings = P.setBuildings;
  let S: any = null;
  P.draw = function (this: any, ...a: Parameters<typeof draw>) { S = this; return draw.apply(this, a); };
  while (!S?.forest) await new Promise((ok) => setTimeout(ok, 50));
  P.draw = () => {}; P.setLights = () => {}; P.setBuildings = () => {}; // the page's own feed stops here
  const u = S.groundMat.userData.pools as GroundPools, cuts = S.cuts as LightShadows, out = new Set<string>();
  let sc: LightScene = { lights: [], buildings: [], at: [MAP.village.x, MAP.village.y], side: HUMANS };
  const lights = () => sc.lights.filter((_, i) => !out.has(`l${i}`)), rows = () => sc.buildings.filter((r) => !out.has(`b${r[0]}`));
  S.groundPools = function (on: boolean, side: number, now: number) {
    P.groundPools.call(this, on, side, now); // off: the shader without them, the 24 first lights only
    if (torchShadows(u, on && sc.shadows !== false)) S.scene.traverse((o: any) => { for (const m of [o.material].flat()) if (m?.userData.fangPools || m?.userData.pools) m.needsUpdate = true; });
  };
  const put = () => { setLights.call(S, lights()); setBuildings.call(S, rows()); S.cutKey = null; }; // null: all of it at once
  const frame = (n = 1) => { const look = lookAt(DAY_S + 60, "normal", sc.side); for (let i = 0; i < n; i++) { S.follow(sc.at[0], sc.at[1], true); draw.call(S, 5000, n > 1 ? 0.1 : 0, unitRows(sc.units), look, { side: sc.side, uid: undefined }); } };
  const api = {
    set(next: Partial<LightScene>) { sc = { ...sc, ...next }; out.clear(); put(); frame(30); },
    /** Light i of the scene, or the building with that number, on or off. */
    light(i: number, on: boolean) { on ? out.delete(`l${i}`) : out.add(`l${i}`); put(); frame(3); },
    building(bid: number, on: boolean) { on ? out.delete(`b${bid}`) : out.add(`b${bid}`); put(); frame(3); },
    shadows(on: boolean) { sc.shadows = on; frame(2); },
    side(side: number) { sc.side = side; frame(30); },
    shot: (n = 2) => { frame(n); return S.renderer.domElement.toDataURL("image/png") as string; },
    /** A frame of a film, `ms` into it: the camera on `at`, these units, the lights numbered in `dark` out; the flames flicker as in a match. */
    film(ms: number, at: [number, number], units: number[], dark: number[] = []): string {
      const was = [...out].join(); sc.at = at; sc.units = units; for (const k of [...out]) if (k[0] === "l") out.delete(k); for (const i of dark) out.add(`l${i}`);
      if ([...out].join() !== was) setLights.call(S, lights());
      S.follow(at[0], at[1], true); draw.call(S, 5000 + ms, 1 / 30, unitRows(units), lookAt(DAY_S + 60, "normal", sc.side), { side: sc.side, uid: undefined }); return S.renderer.domElement.toDataURL("image/jpeg", 0.92);
    },
    info: () => { frame(1); S.renderer.info.reset(); S.renderer.shadowMap.needsUpdate = true; S.renderer.render(S.scene, S.camera); const r = S.renderer.info.render; return { calls: r.calls, triangles: r.triangles, slots: u.gPoolPos.value.filter((p) => p.w > 0).length, built: cuts.built }; },
    /** Mean luma of a patch of a building: a square of `n` x `n` spots between two corners in its own frame (x, height, z), seen from
     *  the camera as it is: a spot something hides is left out. [mean, spots seen]. */
    wall(bid: number, from: [number, number, number], to: [number, number, number], n = 12): [number, number] {
      frame(1); const b = sc.buildings.find((r) => r[0] === bid)!, m = new THREE.Matrix4().makeRotationY((-b[6] * Math.PI) / 2).setPosition((b[2] + b[4]) / 2, ground((b[2] + b[4]) / 2, (b[3] + b[5]) / 2), -(b[3] + b[5]) / 2);
      const d = S.renderer.domElement, c = document.createElement("canvas"); c.width = d.width; c.height = d.height; const g = c.getContext("2d")!; g.drawImage(d, 0, 0); const all = g.getImageData(0, 0, d.width, d.height).data;
      const v = new THREE.Vector3(), ray = new THREE.Raycaster(), hit: THREE.Object3D[] = []; S.scene.traverseVisible((o: any) => { if (o.isBatchedMesh && o.material.colorWrite !== false && o.material.visible) hit.push(o); });
      let sum = 0, seen = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const u = (i + 0.5) / n, w = (j + 0.5) / n, flat = from[1] === to[1]; v.set(from[0] + (to[0] - from[0]) * u, flat ? from[1] : from[1] + (to[1] - from[1]) * w, from[2] + (to[2] - from[2]) * (from[0] === to[0] || flat ? (flat ? w : u) : u)).applyMatrix4(m);
        const p = v.clone().project(S.camera), x = Math.floor(((p.x + 1) / 2) * d.width), y = Math.floor(((1 - p.y) / 2) * d.height); if (x < 1 || y < 1 || x >= d.width - 1 || y >= d.height - 1) continue;
        ray.setFromCamera(new THREE.Vector2(p.x, p.y), S.camera); const first = ray.intersectObjects(hit, false)[0]; if (first && first.distance < ray.ray.origin.distanceTo(v) - 0.3) continue;
        const o = 4 * (y * d.width + x); sum += (0.2126 * all[o] + 0.7152 * all[o + 1] + 0.0722 * all[o + 2]) / 255; seen++;
      } return [sum / Math.max(1, seen), seen]; },
    /** Luma (0..1, as on the screen) of the picture at map points. */
    luma(points: [number, number][]) { frame(1); const c = document.createElement("canvas"), d = S.renderer.domElement; c.width = d.width; c.height = d.height; const g = c.getContext("2d")!; g.drawImage(d, 0, 0);
      return points.map(([x, y]) => { const [px, py] = S.screenOf(x, y, d.width, d.height), q = g.getImageData(Math.round(px) - 4, Math.round(py) - 4, 9, 9).data; let s = 0; for (let i = 0; i < q.length; i += 4) s += 0.2126 * q[i] + 0.7152 * q[i + 1] + 0.0722 * q[i + 2]; return s / (q.length / 4) / 255; }); },
    /** The frame's time, ms, without and with the shadows, `n` rounds of the two in turn. A finished read-back ends each. */
    time(n = 12, reps = 8): [number, number][] {
      const gl = S.renderer.getContext() as WebGL2RenderingContext, px = new Uint8Array(4), read = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), out: [number, number][] = []; frame(5);
      for (let k = -2; k < n; k++) { const ms: [number, number] = [0, 0];
        for (const w of k % 2 ? [1, 0] : [0, 1]) { sc.shadows = w === 1; frame(1); read(); const t = performance.now(); for (let q = 0; q < reps; q++) { S.renderer.shadowMap.needsUpdate = true; S.renderer.render(S.scene, S.camera); } read(); ms[w] = (performance.now() - t) / reps; }
        if (k >= 0) out.push(ms); }
      sc.shadows = true; return out;
    },
    /** The pool shader on flat ground, a window of `H` m either side of `at` in 256 x 256 spots, with a match's own gains (a brazier's low flame lights
     *  its foot more than twice as much): the largest change from one spot to the next, as a share of a torch's foot, and where; with `line` also the brightness along
     *  the window's middle, from low y to high. No shadow's edge is a step: every one takes some centimetres. */
    steps(squares: { l: number[][]; b: Box[]; at: [number, number] }[], side = HUMANS, H = 1, line = false) {
      const r = S.renderer as THREE.WebGLRenderer, pools = makePools(), N = 256, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-H, H, H, -H, 0, 20); torchShadows(pools, true);
      const mat = addPools(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1 }), pools), plane = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2 * H).rotateX(-Math.PI / 2), mat); scene.add(plane);
      cam.up.set(0, 0, -1); const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType }), buf = new Float32Array(N * N * 4), tone = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
      pools.gPointScale.value = 0; pools.gPoolScale.value = Math.PI; pools.gPoolFirm.value = side === HUMANS ? 0 : 1; const out: { step: number; x: number; y: number; line?: number[] }[] = [];
      for (const q of squares) {
        const own = new LightShadows(); own.set(q.l, q.b.map(([x0, y0, x1, y1]) => ({ kind: "tower", hp: 1, x0: (x0 + x1) / 2 - 2, y0: (y0 + y1) / 2 - 2, x1: (x0 + x1) / 2 + 2, y1: (y0 + y1) / 2 + 2 }) as any), true); own.bind(pools);
        own.place(pools, null, (i, p, k) => { p.set(q.l[i][0], 0, -q.l[i][1], q.l[i][2]); k.set(q.l[i][2] > 12 ? FOOT : 1, 0); });
        own.place(pools, null, (i, p, k) => { p.set(q.l[i][0], 0, -q.l[i][1], q.l[i][2]); k.set(q.l[i][2] > 12 ? FOOT : 1, 0); });
        plane.position.set(q.at[0], 0, -q.at[1]); cam.position.set(q.at[0], 10, -q.at[1]); cam.lookAt(q.at[0], 0, -q.at[1]);
        r.setRenderTarget(rt); r.render(scene, cam); r.readRenderTargetPixels(rt, 0, 0, N, N, buf);
        const v = new Float32Array(N * N); for (let i = 0; i < N * N; i++) v[i] = 0.2126 * buf[4 * i] + 0.7152 * buf[4 * i + 1] + 0.0722 * buf[4 * i + 2];
        const top = { step: 0, x: 0, y: 0 } as (typeof out)[0]; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) for (const k of [i + 1 < N ? 1 : 0, j + 1 < N ? N : 0]) { const d = Math.abs(v[j * N + i] - v[j * N + i + k]); if (d > top.step) { top.step = d; top.x = q.at[0] + ((i + 0.5) / N * 2 - 1) * H; top.y = q.at[1] + ((j + 0.5) / N * 2 - 1) * H; } }
        if (line) top.line = Array.from({ length: N }, (_, j) => v[j * N + N / 2]);
        out.push(top); own.dispose();
      }
      r.setRenderTarget(null); r.toneMapping = tone; rt.dispose(); mat.dispose(); plane.geometry.dispose(); return out;
    },
    /** LS-R4's GPU check: the pool shader on flat ground, square by square, against the fixture's spots. A spot more than `near` m
     *  from an edge (of a shadow, a pool, or where one light takes over from a stronger one) must be as bright as the server's light says; the others are only counted. */
    check(squares: Square[], ground = false, near = 0.25) {
      const r = S.renderer as THREE.WebGLRenderer, pools = makePools(), H = 4, N = 256, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-H, H, H, -H, 0, 20), own = new LightShadows(); torchShadows(pools, true);
      const mat = addPools(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1 }), pools), plane = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2 * H).rotateX(-Math.PI / 2), mat); scene.add(plane); if (ground) mat.defines = { ...mat.defines, FANG_GROUND: "" }; // the map's own ground, every box a watchtower: what stands inside one is skipped, nothing outside changes
      cam.position.set(0, 10, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType }), buf = new Float32Array(N * N * 4), tone = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
      pools.gPointScale.value = 0; pools.gPoolScale.value = Math.PI; let far = 0, bad = 0, edge = 0, off = 0; const wrong: number[][] = [];
      for (const [s, q] of squares.entries()) {
        const e = lightEntries(q.l, q.b); (own as any).lights = q.l; (own as any).from = q.l.map((_, i) => i); (own as any).boxes = q.b; (own as any).towers = ground ? q.b : []; (own as any).todo = q.l.map((_, i) => i); for (let i = 0; i < POOL_SLOTS; i++) (own as any).clear(i); (own as any).rows.forEach((r: any) => { r.made = false; }); (own as any).whole = true; own.step(POOL_SLOTS); own.bind(pools);
        own.place(pools, null, (i, p, k) => { p.set(q.l[i][0], 0, -q.l[i][1], q.l[i][2]); k.set(1, 0); });
        r.setRenderTarget(rt); r.render(scene, cam); r.readRenderTargetPixels(rt, 0, 0, N, N, buf);
        const look = (x: number, y: number, want: number) => {
          if (ground && q.b.some((b) => x > b[0] && x < b[2] && y > b[1] && y < b[3])) return;
          const px = Math.min(N - 1, Math.floor(((x + H) / (2 * H)) * N)), py = Math.min(N - 1, Math.floor(((y + H) / (2 * H)) * N)), o = 4 * (py * N + px), got = 0.2126 * buf[o] + 0.7152 * buf[o + 1] + 0.0722 * buf[o + 2];
          let close = false; for (let a = 0; a < 16 && !close; a++) for (const d of [near / 2, near]) if (Math.abs(lightAt(e, x + d * Math.cos((a * Math.PI) / 8), y + d * Math.sin((a * Math.PI) / 8)) - want) > 0.05) close = true; // dark, or another light's
          if (close) { edge++; return; } far++;
          const x1 = want ? Math.sqrt((1 - want) / LIGHT.fall) : 1, show = poolLight(poolBrightness(x1)); // flicker 1 at time 0
          if (Math.abs(got - show) > 0.03 + 0.05 * show) { bad++; if (wrong.length < 12) wrong.push([s, x, y, want, got, show]); } off = Math.max(off, Math.abs(got - show));
        };
        q.g.forEach((v, k) => look((k % 8) + 0.5 - H, Math.floor(k / 8) + 0.5 - H, v)); for (let k = 0; k < q.e.length; k += 3) look(q.e[k], q.e[k + 1], q.e[k + 2]);
      }
      r.setRenderTarget(null); r.toneMapping = tone; rt.dispose(); mat.dispose(); plane.geometry.dispose(); own.dispose(); return { squares: squares.length, spots: far, bad, atEdge: edge, off, wrong };
    },
  };
  (window as any).__fangLight = api;
  return Object.keys(api).length;
}
