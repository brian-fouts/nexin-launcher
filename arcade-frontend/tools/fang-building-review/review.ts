// Of Fire and Fang building review (repairs brief 2, 3 and 7): the game's own scene, light, night vision and camera on
// the village green, the kit's buildings put there one at a time. window.sheet(kind, tier, light) draws every look (one
// column each: built, battered, wrecked, and with the bar broken / the bowl down) in all four facings (rows);
// window.strip(kind, tier, look, light, facing) the sabotage moment frame by frame. Both return a PNG data URL at the
// game's own pixel size. window.look(...) returns one crop's pixels for the contrast measurements.
import { FangScene, MAP, ground } from "../../src/games/fangScene";
import { DAY_S } from "../../src/games/fangSun";
import { lookAt } from "../../src/games/fangLogic";
import { AnimationMixer, Euler, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FORGE_STAND, FangBuildingKit, SABOTAGE_KINDS, SABOTAGE_SECONDS, SHADOW_MODE, proxyBox, type FangBuild, type FangBuildingObject, type FangState, type FangTier } from "../../src/art/fangBuildings";

type Light = "noon" | "moon" | "nv";
const W = 1280, H = 720;
let CW = 400, CH = 340, north = 0; // the crop, and how far north of the piece the camera looks (tall ones fit)
const scene = new FangScene();
document.body.append(scene.renderer.domElement);
const kit = new FangBuildingKit((scene as any).tex);
const vx = MAP.village.x as number, vy = MAP.village.y as number;
const NIGHT = DAY_S + Number(new URLSearchParams(location.search).get("night") ?? 240); // seconds into the night
let now = 1000, UNITS: any[] = []; // the bodies in the picture
const frame = (light: Light) => {
  const side = light === "nv" ? 1 : 0, look = lookAt(light === "noon" ? 150 : NIGHT, "normal", side);
  now += 16;
  scene.follow(vx, vy + north, true);
  scene.resize(W, H, 1);
  scene.renderer.shadowMap.needsUpdate = true;
  kit.mats.flame.uniforms.fOn.value = light === "noon" ? 0 : 1;
  scene.draw(now, 0.016, UNITS, look, side === 1 ? { side, hidden: true } : { side });
};
let shown: FangBuildingObject | null = null;
function put(kind: FangBuild, tier: FangTier, state: FangState, sab: boolean, face: number) {
  [CW, CH, north] = kind === "watchtower" ? [460, 700, 5] : kind === "storehouse" ? [560, 480, 1.5] : kind === "forge" ? [340, 320, 0] : [400, 340, 0];
  shown?.group.removeFromParent();
  shown = kit.make(kind, tier, state, sab, face);
  shown.group.position.set(vx, ground(vx, vy), -vy);
  shown.group.rotation.y = (face * Math.PI) / 2;
  if (kind === "forge" && SHADOW_MODE[kind] === "proxy" && state !== "rubble") shown.group.add(proxyBox(kind)!);
  scene.scene.add(shown.group);
  return shown;
}
/** The canvas crop round the piece: its middle a little above the frame's centre. */
const up = (kind: FangBuild) => (kind === "watchtower" ? 0 : 30);
function grab(kind: FangBuild, light: Light, to: CanvasRenderingContext2D, x: number, y: number) {
  frame(light);
  to.drawImage(scene.renderer.domElement, (W - CW) / 2, (H - CH) / 2 - up(kind), CW, CH, x, y, CW, CH);
}
const board = (cols: number, rows: number) => {
  const c = document.createElement("canvas"); c.width = cols * CW; c.height = rows * CH;
  const g = c.getContext("2d", { willReadFrequently: true })!; g.font = "14px sans-serif";
  return { c, g };
};
const label = (g: CanvasRenderingContext2D, s: string, x: number, y: number) => { g.fillStyle = "#000a"; g.fillRect(x, y, s.length * 8 + 8, 20); g.fillStyle = "#fff"; g.fillText(s, x + 4, y + 15); };
const LOOKS: [FangState, string][] = [["built", "built"], ["battered", "battered"], ["damaged", "wrecked"]];

Object.assign(window as any, {
  sheet(kind: FangBuild, tier: FangTier, light: Light) {
    const sab = SABOTAGE_KINDS.includes(kind), cols = LOOKS.length * (sab ? 2 : 1); put(kind, tier, "built", false, 0); const { c, g } = board(cols, 4);
    for (let f = 0; f < 4; f++) for (let i = 0; i < cols; i++) {
      const [st, name] = LOOKS[i % 3];
      put(kind, tier, st, i >= 3, f);
      grab(kind, light, g, i * CW, f * CH);
      label(g, `${kind} ${tier} ${name}${i >= 3 ? " + sabotaged" : ""} f${f}`, i * CW, f * CH);
    }
    return c.toDataURL("image/png");
  },
  strip(kind: FangBuild, tier: FangTier, state: FangState, light: Light, face: number, n = 10) {
    const o = put(kind, tier, state, true, face), { c, g } = board(5, Math.ceil(n / 5)), end = SABOTAGE_SECONDS[kind]!;
    for (let i = 0; i < n; i++) {
      const t = (end * i) / (n - 1);
      o.setSabotage(t, face);
      grab(kind, light, g, (i % 5) * CW, Math.floor(i / 5) * CH);
      label(g, `${t.toFixed(2)} s`, (i % 5) * CW, Math.floor(i / 5) * CH);
    }
    return c.toDataURL("image/png");
  },
  /** Skills brief 14: a gate with its bar broken beside the same gate only damaged and held open, a villager in the
   *  opening, through the game's own village (rows: tier x HP look, columns: facing x broken / damaged). */
  async gates(light: Light, brazier = true) {
    [CW, CH, north] = [320, 300, 0]; shown?.group.removeFromParent(); shown = null;
    const { c, g } = board(8, 4), rows: [string, number, number][] = [["wood", 0, 100], ["wood", 0, 30], ["stone", 1, 100], ["stone", 1, 30]];
    for (let r = 0; r < 4; r++) for (let f = 0; f < 4; f++) for (const sab of [1, 0]) {
      const [tier, stone, hp] = rows[r], [w, d] = f % 2 ? [1, 2] : [2, 1], bx = vx + (f % 2 ? 1 : 4), by = vy + (f % 2 ? 4 : 1);
      scene.setLights(brazier ? [[bx, by, 18, 1]] : []);
      scene.setBuildings([[1, 1, vx - w, vy - d, vx + w, vy + d, stone, 3, sab ? hp : Math.min(hp, 60), f, 0, 1, sab], ...(brazier ? [[2, 4, bx - 1, by - 1, bx + 1, by + 1, 0, 3, 100, 0, 0, 0, 0]] : [])]);
      UNITS = [{ uid: 41, kind: 2, x: vx + (f % 2 ? 0.3 : 0), y: vy, a: [270, 0, 90, 180][f], state: 0, hp: 100 } as any];
      for (let i = 0; i < 90; i++) frame(light);
      const x = (f * 2 + 1 - sab) * CW, y = r * CH;
      grab("gate", light, g, x, y);
      label(g, `${tier} ${hp === 100 ? (sab ? "whole" : "battered") : "wrecked"} ${sab ? "BROKEN" : "damaged only"} f${f}`, x, y);
      if (f === 3 && !sab) await new Promise((ok) => setTimeout(ok, 0));
    }
    UNITS = []; scene.setLights([]); scene.setBuildings([]);
    return c.toDataURL("image/png");
  },
  /** Skills brief 18, 1 to 5: the forge's looks (columns) in its four facings (rows); `torch`: one burns beside it. */
  async forge(light: Light, torch = false, states: FangState[] = ["built", "battered", "damaged"], names = true) {
    put("forge", "wood", "built", false, 0); const { c, g } = board(states.length, 4);
    scene.setLights(torch ? [[vx - 3, vy - 2, 12, 1]] : []); scene.setBuildings(torch ? [[2, 3, vx - 3.5, vy - 2.5, vx - 2.5, vy - 1.5, 0, 3, 100, 0, 0, 0, 0]] : []);
    for (let f = 0; f < 4; f++) for (let i = 0; i < states.length; i++) {
      put("forge", "wood", states[i], false, f);
      grab("forge", light, g, i * CW, f * CH); if (names) label(g, `forge ${states[i] === "damaged" ? "wrecked" : states[i]} f${f}`, i * CW, f * CH);
    }
    scene.setLights([]); scene.setBuildings([]);
    return c.toDataURL("image/png");
  },
  /** ... beside a storehouse and a watchtower (columns: the facings). */
  beside(lights: Light[]) {
    put("forge", "wood", "built", false, 0); [CW, CH, north] = [900, 560, 1]; const { c, g } = board(2, 2 * lights.length);
    scene.setBuildings([[1, 6, vx - 9, vy - 2, vx - 3, vy + 2, 0, 3, 100, 0, 0, 1, 0], [2, 2, vx + 3.5, vy - 2, vx + 6.5, vy + 1, 0, 3, 100, 0, 0, 1, 0]]);
    lights.forEach((l, k) => { for (let f = 0; f < 4; f++) { put("forge", "wood", "built", false, f); [CW, CH, north] = [900, 560, 1]; grab("forge", l, g, (f % 2) * CW, (k * 2 + (f >> 1)) * CH); } });
    scene.setBuildings([]);
    return c.toDataURL("image/png");
  },
  /** ... with a smith at his stand, `clip` at `times` (columns), at each facing (rows); `near` > 1 comes closer. */
  async smith(who: string, times: number[], light: Light, near = 1, clip = "smith") {
    put("forge", "wood", "built", false, 0); const { c, g } = board(times.length, 4);
    const gltf = await new GLTFLoader().loadAsync(`/art/characters/${who}.glb`), body: Object3D = gltf.scene, mx = new AnimationMixer(body), a = mx.clipAction(gltf.animations.find((x) => x.name === clip)!);
    body.traverse((o) => { o.frustumCulled = false; o.castShadow = true; }); a.play();
    const cam = (scene as any).camera, zoom = cam.zoom;
    for (let f = 0; f < 4; f++) for (let i = 0; i < times.length; i++) {
      const o = put("forge", "wood", "built", false, f); body.position.set(FORGE_STAND.x, 0, FORGE_STAND.z); body.rotation.copy(new Euler(0, FORGE_STAND.yaw, 0)); o.group.add(body);
      mx.setTime(times[i]); cam.zoom = near; cam.updateProjectionMatrix();
      const at = new Vector3(...FORGE_STAND.anvil).applyMatrix4((o.group.updateMatrixWorld(true), o.group.matrixWorld));
      frame(light); const s = at.project(cam), dx = near > 1 ? (s.x * W) / 2 : 0, dy = near > 1 ? (-s.y * H) / 2 : -30;
      g.drawImage(scene.renderer.domElement, (W - CW) / 2 + dx, (H - CH) / 2 + dy, CW, CH, i * CW, f * CH, CW, CH);
      label(g, `${times[i].toFixed(2)} s f${f}`, i * CW, f * CH);
    }
    cam.zoom = zoom; cam.updateProjectionMatrix();
    return c.toDataURL("image/png");
  },
  /** One crop with (a) and without (b) nothing changed but the look: mean luminance difference over the changed pixels. */
  contrast(kind: FangBuild, tier: FangTier, state: FangState, sab: boolean, light: Light, face: number) {
    const lum = (st: FangState, s: boolean) => {
      put(kind, tier, st, s, face); const { g } = board(1, 1); grab(kind, light, g, 0, 0);
      const d = g.getImageData(0, 0, CW, CH).data, out = new Float32Array(CW * CH);
      for (let i = 0; i < out.length; i++) out[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
      return out;
    };
    const a = lum("built", false), b = lum(state, sab), diff = a.map((v, i) => Math.abs(v - b[i]));
    const big = Array.from(diff).filter((v) => v >= (light === "noon" ? 0.1 : 0.06));
    return { px: big.length, mean: big.reduce((s, v) => s + v, 0) / Math.max(1, big.length) };
  },
});
const loop = () => { frame("noon"); if (now > 1000 + 16 * 60 && scene.status === "ready") (window as any).__ready = true; else requestAnimationFrame(loop); };
requestAnimationFrame(loop);
