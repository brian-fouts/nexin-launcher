// Of Fire and Fang's light bench (step 36b): torch shadows on the real scene, before any match has them. Nothing imports this:
// scripts/fang-light-bench.mjs loads it from the dev server into the page of ?bench=1, so no build holds it. It takes the
// drawing over: made-up lights and buildings (or rows handed in), each one switched by itself, both views, the shadows on or
// off; it times the GPU, and holds the drawn ground against fangLight.fixture.json.
import * as THREE from "three";
import { LIGHT, addPools, makePools, poolBrightness, poolLight, poolPhase, torchShadows, POOL_SLOTS, type GroundPools } from "../art/fangMaterials";
import { TORCH } from "../art/fangLogic";
import { LightShadows, lightAt, lightEntries, type Box } from "./fangLight";
import { FangScene, MAP, ground } from "./fangScene";
import { HUMANS, lookAt, unitRows } from "./fangLogic";
import { DAY_S } from "./fangSun";
import { buildingRows } from "./fangVillage";

export interface LightScene { lights: number[][]; buildings: number[][]; units?: number[]; at: [number, number]; side: number; shadows?: boolean }
type Square = { l: number[][]; b: Box[]; g: number[]; e: number[] };

/** Takes the running bench page's scene over (it must have loaded). */
export async function lightBench() {
  const P = FangScene.prototype, draw = P.draw, setLights = P.setLights, setBuildings = P.setBuildings;
  let S: any = null;
  P.draw = function (this: any, ...a: Parameters<typeof draw>) { S = this; return draw.apply(this, a); };
  while (!S?.forest) await new Promise((ok) => setTimeout(ok, 50));
  P.draw = () => {}; P.setLights = () => {}; P.setBuildings = () => {}; // the page's own feed stops here
  const u = S.groundMat.userData.pools as GroundPools, cuts = new LightShadows(), out = new Set<string>();
  let sc: LightScene = { lights: [], buildings: [], at: [MAP.village.x, MAP.village.y], side: HUMANS };
  const lights = () => sc.lights.filter((_, i) => !out.has(`l${i}`)), rows = () => sc.buildings.filter((r) => !out.has(`b${r[0]}`));
  /** The ground the picture shows, as a map box. */
  const view = (): Box | null => {
    const c = S.renderer.domElement, p = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => S.pick(a * c.width, b * c.height, c.width, c.height)); if (p.some((q) => !q)) return null;
    return [Math.min(...p.map((q) => q[0])) - 1, Math.min(...p.map((q) => q[1])) - 1, Math.max(...p.map((q) => q[0])) + 1, Math.max(...p.map((q) => q[1])) + 1];
  };
  S.groundPools = function (on: boolean, side: number, now: number) {
    P.groundPools.call(this, on, side, now); // scale, edge and tint of this view; then every light, not the nearest 24
    cuts.step();
    cuts.place(u, view(), (i, p, k) => { const t = S.torches[i], fh = t.y - ground(t.x, -t.z); p.set(t.x, t.y, t.z, on ? S.torchR[i] : 0); k.set((TORCH.flame * TORCH.flame) / Math.max(1, fh * fh), poolPhase(i)); });
    const cut = on && sc.shadows !== false; cuts.bind(u); // off: the very shader a match has today
    S.scene.traverse((o: any) => { for (const m of [o.material].flat()) if (m) torchShadows(m, cut); });
  };
  const put = () => { setLights.call(S, lights()); setBuildings.call(S, rows()); cuts.set(lights(), buildingRows(rows()), true); };
  const frame = (n = 1) => { const look = lookAt(DAY_S + 60, "normal", sc.side); for (let i = 0; i < n; i++) { S.follow(sc.at[0], sc.at[1], true); draw.call(S, 5000, n > 1 ? 0.1 : 0, unitRows(sc.units), look, { side: sc.side, uid: undefined }); } };
  const api = {
    set(next: Partial<LightScene>) { sc = { ...sc, ...next }; out.clear(); put(); frame(30); },
    /** Light i of the scene, or the building with that number, on or off. */
    light(i: number, on: boolean) { on ? out.delete(`l${i}`) : out.add(`l${i}`); put(); frame(3); },
    building(bid: number, on: boolean) { on ? out.delete(`b${bid}`) : out.add(`b${bid}`); put(); frame(3); },
    shadows(on: boolean) { sc.shadows = on; frame(2); },
    side(side: number) { sc.side = side; frame(30); },
    shot: (n = 2) => { frame(n); return S.renderer.domElement.toDataURL("image/png") as string; },
    info: () => { frame(1); S.renderer.info.reset(); S.renderer.shadowMap.needsUpdate = true; S.renderer.render(S.scene, S.camera); const r = S.renderer.info.render; return { calls: r.calls, triangles: r.triangles, slots: u.gPoolPos.value.filter((p) => p.w > 0).length, built: cuts.built }; },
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
    /** LS-R4's GPU check: the pool shader on flat ground, square by square, against the fixture's spots. A spot more than `near` m
     *  from an edge (of a shadow, a pool, or where one light takes over from a stronger one) must be as bright as the server's light says; the others are only counted. */
    check(squares: Square[], near = 0.25) {
      const r = S.renderer as THREE.WebGLRenderer, pools = makePools(), H = 4, N = 256, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-H, H, H, -H, 0, 20), own = new LightShadows();
      const mat = addPools(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1 }), pools), plane = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2 * H).rotateX(-Math.PI / 2), mat); scene.add(plane);
      cam.position.set(0, 10, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType }), buf = new Float32Array(N * N * 4), tone = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
      pools.gPointScale.value = 0; pools.gPoolScale.value = Math.PI; let far = 0, bad = 0, edge = 0, off = 0; const wrong: number[][] = [];
      for (const [s, q] of squares.entries()) {
        const e = lightEntries(q.l, q.b); (own as any).lights = q.l; (own as any).from = q.l.map((_, i) => i); (own as any).boxes = q.b; (own as any).todo = q.l.map((_, i) => i); for (let i = 0; i < POOL_SLOTS; i++) (own as any).mark(i, undefined, null); own.step(POOL_SLOTS); own.bind(pools); torchShadows(mat, true);
        own.place(pools, null, (i, p, k) => { p.set(q.l[i][0], 0, -q.l[i][1], q.l[i][2]); k.set(1, 0); });
        r.setRenderTarget(rt); r.render(scene, cam); r.readRenderTargetPixels(rt, 0, 0, N, N, buf);
        const look = (x: number, y: number, want: number) => {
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
