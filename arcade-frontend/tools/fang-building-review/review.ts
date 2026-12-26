// Of Fire and Fang building review (repairs brief 2, 3 and 7): the game's own scene, light, night vision and camera on
// the village green, the kit's buildings put there one at a time. window.sheet(kind, tier, light) draws every look (one
// column each: built, battered, wrecked, and with the bar broken / the bowl down) in all four facings (rows);
// window.strip(kind, tier, look, light, facing) the sabotage moment frame by frame. Both return a PNG data URL at the
// game's own pixel size. window.look(...) returns one crop's pixels for the contrast measurements.
import { CAM, FangScene, MAP, ground } from "../../src/games/fangScene";
import { DAY_S } from "../../src/games/fangSun";
import { lookAt } from "../../src/games/fangLogic";
import { AnimationMixer, Euler, Triangle, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FORGE_STAND, FangBuildingKit, SABOTAGE_KINDS, SABOTAGE_SECONDS, SHADOW_MODE, buildingModel, proxyBox, type FangBuild, type FangBuildingObject, type FangState, type FangTier } from "../../src/art/fangBuildings";

import { clone as cloneBody } from "three/examples/jsm/utils/SkeletonUtils.js";
import { FANG_ICON, ORDER_ICON, type FangIcon } from "../../src/games/fangIcons";
import { TITLES, TITLE_ATLAS, TITLE_LOOK, drawTitleAtlas, pickTitles, titleBox, titleCell, titlePhone, type Titled } from "../../src/art/fangTitles";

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

/** window.joins(cells, cols, crop, k, light): the walls of each cell as the game draws them from server rows (kind, dx, dy,
 *  facing, stone, stage, hp, bar broken; dx, dy whole metres from the green's middle), joins included; k: camera distance. */
function joins(cells: { name: string; rows: number[][]; unit?: number[] }[], cols: number, crop: [number, number] = [400, 300], k = 1, light: Light = "noon"): string {
  const up0 = CAM.up, back0 = CAM.back;
  CAM.up *= k; CAM.back *= k; [CW, CH, north] = [crop[0], crop[1], 0];
  const { c, g } = board(cols, Math.ceil(cells.length / cols));
  cells.forEach((cell, i) => {
    const x0 = Math.round(vx / 2) * 2, y0 = Math.round(vy / 2) * 2;
    scene.setBuildings(cell.rows.map(([kind, dx, dy, f, stone = 0, stage = 3, hp = 100, sab = 0], n) => {
      const w = f % 2 ? 1 : 2, d = f % 2 ? 2 : 1;
      return [n + 1, kind, x0 + dx - w, y0 + dy - d, x0 + dx + w, y0 + dy + d, stone, stage, hp, f, 0, 1, sab];
    }));
    scene.village.update(now, 5, () => false);
    grab("wall", light, g, (i % cols) * CW, Math.floor(i / cols) * CH);
    label(g, cell.name, (i % cols) * CW + 4, Math.floor(i / cols) * CH + 4);
  });
  scene.setBuildings([]); CAM.up = up0; CAM.back = back0;
  return c.toDataURL();
}

Object.assign(window as any, {
  joins,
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
  /** ... and how near his body and hammer come (m) to anything of the forge but the anvil and its stump, over the whole clip. */
  async smithClear(who: string, state: FangState = "built", clip = "smith") {
    const gltf = await new GLTFLoader().loadAsync(`/art/characters/${who}.glb`), body: Object3D = gltf.scene, mx = new AnimationMixer(body), an = gltf.animations.find((x) => x.name === clip)!;
    mx.clipAction(an).play(); body.position.set(FORGE_STAND.x, 0, FORGE_STAND.z); body.rotation.set(0, FORGE_STAND.yaw, 0);
    const [ax, , az] = FORGE_STAND.anvil, tris: { t: Triangle; k: string }[] = [];
    for (const [k, geo] of Object.entries(buildingModel("forge", "wood", state).parts)) {
      const q = (geo!.index ? geo!.toNonIndexed() : geo!).getAttribute("position");
      for (let i = 0; i < q.count; i += 3) { const [a, b, c] = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(q as any, i + j)); if ([a, b, c].some((v) => Math.hypot(v.x - ax, v.z - az) > 0.5)) tris.push({ t: new Triangle(a, b, c), k }); }
    }
    const best: Record<string, any> = {}, p = new Vector3(), n = new Vector3();
    for (let f = 0; f <= 18; f++) {
      mx.setTime((f / 18) * an.duration * 0.999); body.updateMatrixWorld(true);
      body.traverse((o: any) => { if (!o.isSkinnedMesh) return; const names = o.skeleton.bones.map((b: any) => b.name), sk = o.geometry.getAttribute("skinIndex"), hammer = names.indexOf("prop_hammer");
        for (let i = 0; i < o.geometry.getAttribute("position").count; i += sk.getX(i) === hammer ? 1 : 4) {
          o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld); if (p.y < 0.03) continue;
          const who = sk.getX(i) === hammer ? "hammer" : "body";
          for (const { t, k } of tris) { t.closestPointToPoint(p, n); const d = n.distanceTo(p), key = `${who} ${n.x > 1.35 ? "wall" : n.x < -0.35 && n.z > 1 ? "rack" : n.z < 0.8 && Math.abs(n.x) < 0.6 ? "trough" : "other " + k}`; if (!best[key] || d < best[key].d) best[key] = { d: +d.toFixed(3), at: n.toArray().map((v) => +v.toFixed(2)), s: +((f / 18) * an.duration).toFixed(2) }; }
        } });
    }
    return best;
  },
  /** Skills brief 16: the skill glyphs beside the order tiles' own, at 18 px and 5 times as big, in colour and in grey. */
  async icons(keys: FangIcon[]) {
    const all = [...Object.values(ORDER_ICON), ...keys.map((k) => FANG_ICON[k])], c = document.createElement("canvas"); c.width = Math.max(all.length * 40, keys.length * 100); c.height = 230;
    const g = c.getContext("2d")!; g.fillStyle = "#2a2825"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false; g.font = "12px sans-serif";
    const small = document.createElement("canvas"); small.width = small.height = 18; const sg = small.getContext("2d")!;
    const load = async (svg: string) => { const im = new Image(); im.src = "data:image/svg+xml," + encodeURIComponent(svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')); await im.decode(); return im; };
    for (let i = 0; i < all.length; i++) { const im = await load(all[i]); g.filter = "none"; g.drawImage(im, 10 + i * 40, 10, 18, 18); g.filter = "grayscale(1)"; g.drawImage(im, 10 + i * 40, 46, 18, 18); }
    g.filter = "none"; g.fillStyle = "#fff";
    for (let i = 0; i < keys.length; i++) { sg.clearRect(0, 0, 18, 18); sg.drawImage(await load(FANG_ICON[keys[i]]), 0, 0, 18, 18); g.drawImage(small, i * 100 + 5, 90, 90, 90); g.fillText(keys[i], i * 100 + 5, 205); }
    return c.toDataURL("image/png");
  },
  /** Skills brief 13, 14 and 15: `n` villagers with titles over them (n < 5: the shortest and the longest text), at the map
   *  place `at`; `sel` is selected. The labels are the atlas's cells copied at the size and place the rule gives. */
  async titles(n: number, light: Light, at: [number, number] = [vx, vy], torch = false, view: [number, number] = [1280, 720], dpr = 1, sel = -1) {
    shown?.group.removeFromParent();
    const gltf = await new GLTFLoader().loadAsync("/art/characters/fang-worker.glb"), src = gltf.scene, idle = gltf.animations.find((x) => x.name === "idle")!, bodies: Object3D[] = [], cam = (scene as any).camera, who = n < 5 ? [15, 1] : [];
    scene.setLights(torch ? [[at[0] - 2, at[1] - 1, 12, 1]] : []);
    for (let i = 0; i < n; i++) {
      const b = cloneBody(src), r = n < 5 ? (i - (n - 1) / 2) * 2.4 : Math.sqrt(i) * 0.62, a = n < 5 ? 0 : i * 2.4, x = at[0] + Math.cos(a) * r, y = at[1] + Math.sin(a) * r;
      b.position.set(x, ground(x, y), -y); b.rotation.y = i * 1.3; b.traverse((o) => { o.frustumCulled = false; if (/^prop_/.test(o.name)) o.scale.setScalar(0); }); scene.scene.add(b); bodies.push(b); const mx = new AnimationMixer(b); mx.clipAction(idle).play(); mx.setTime(i * 0.37);
    }
    const look = lookAt(light === "noon" ? 150 : NIGHT, "normal", 0);
    now += 16; scene.follow(at[0], at[1], true); scene.resize(view[0], view[1], dpr); scene.renderer.shadowMap.needsUpdate = true; scene.draw(now, 0.016, [], look, { side: 0 });
    const c = document.createElement("canvas"); c.width = view[0] * dpr; c.height = view[1] * dpr; const g = c.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(scene.renderer.domElement, 0, 0, c.width, c.height);
    const atlas = document.createElement("canvas"); atlas.width = TITLE_ATLAS.w; atlas.height = TITLE_ATLAS.h; const widths = drawTitleAtlas(atlas.getContext("2d")!), phone = titlePhone(view[0], view[1]);
    const at2 = (p: Vector3) => { p.project(cam); return [(p.x + 1) / 2 * view[0], (1 - p.y) / 2 * view[1]]; };
    const men: Titled[] = bodies.map((b, i) => { const [x, y] = at2(new Vector3(b.position.x, b.position.y + 1.74, b.position.z)), [, y2] = at2(new Vector3(b.position.x, b.position.y + 1.45, b.position.z)), t = who[i] ?? i % 18, h = (y2 - y) / 2;
      return { id: i, selected: i === sel, d2: i, head: { x0: x - h, y0: y, x1: x + h, y1: y2 }, box: titleBox(x, y, widths[t], i === sel, phone) }; });
    const got = pickTitles(men, new Set(), { w: view[0], h: view[1] }), k = titleBox(0, 0, TITLE_ATLAS.cellW, false, phone);
    g.globalAlpha = light === "noon" ? TITLE_LOOK.day : TITLE_LOOK.night;
    for (const id of got) { const cell = titleCell(who[id] ?? id % 18), b = men[id].box, m = (b.x0 + b.x1) / 2; g.drawImage(atlas, cell.x, cell.y, cell.w, cell.h, (m + k.x0) * dpr, b.y0 * dpr, (k.x1 - k.x0) * dpr, (b.y1 - b.y0) * dpr); }
    g.globalAlpha = 1;
    if (sel >= 0) { g.strokeStyle = "#c9a24a"; g.lineWidth = dpr; const h = men[sel].head; g.strokeRect(h.x0 * dpr, h.y0 * dpr, (h.x1 - h.x0) * dpr, (h.y1 - h.y0) * dpr); }
    for (const b of bodies) b.removeFromParent();
    scene.setLights([]); (window as any).__titles = { shown: got.length, widths, first: got[0] };
    return c.toDataURL("image/png");
  },
  titlesInfo: () => (window as any).__titles,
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
