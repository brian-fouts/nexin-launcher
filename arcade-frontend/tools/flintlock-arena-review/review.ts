// Flintlock Flags arena review shots (level art pass, brief docs/art/flintlock-flags.md "Review shots"): drawn by the
// game's own FlintScene at the game camera (1400x620), per arena: a Red and a Green Gunner side by side on each level
// (colour + greyscale, with the measured floor mean per level and each team's marker mean), each flag room, mid-map,
// a cliff + ramp, the watcher view; plus renderer.info with 12 Gunners and the first frame after the load gate.
//
// Run: copy the private art (stage-arcade textures/flintlock and characters/game + guns/game) under
// tools/flintlock-arena-review/.out/art/ (gitignored), start the arcade-frontend dev server, then
// `python3 tools/flintlock-arena-review/save.py http://localhost:5300 <out dir> [gpu|swiftshader] [query]`;
// query `film=1` films the stairs, `runstart=1` idle -> run starts on flat ground (the cloak streak fix), `rooms=1` the
// flag rooms (step 6: stills, close-ups, one full flag-sway loop at the game camera and 2 s of brazier fire close up;
// `arena=fort|quarry` takes one arena).
import * as THREE from "three";
import { FlintScene, type PlayerDraw } from "../../src/games/flintlockScene";
import { ARENA_FIXTURES } from "../../src/games/flintlockArena.fixture";
import { ARENA_LOOK } from "../../src/games/flintlockArena";
import type { Static } from "../../src/games/flintlockLogic";
import { MASK_URL } from "../../src/games/flintlockGunner";
import { SWAY_MS } from "../../src/games/flintlockRooms";

type Any = any; // the scene's private parts, for the mask pass only

THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/(_v\/[0-9a-f]+\/)?/, "/tools/flintlock-arena-review/.out/art/"));
const W = 1400, H = 620;
// console errors and warnings (shader compile logs etc.) go into the report
const consoleLog: string[] = [];
for (const k of ["error", "warn"] as const) {
  const orig = console[k].bind(console);
  console[k] = (...a: unknown[]) => { consoleLog.push(`${k}: ${a.map(String).join(" ").slice(0, 2000)}`); orig(...a); };
}
// tuning aids: ?look={"Quarry":{"exposure":1.2,...}} overrides ARENA_LOOK fields; ?levels=1 takes only the level shots
const q = new URLSearchParams(location.search);
for (const [a, o] of Object.entries(JSON.parse(q.get("look") ?? "{}") as Record<string, Any>)) {
  const look = (ARENA_LOOK as Any)[a];
  for (const [k, v] of Object.entries(o)) look[k] = typeof v === "object" && !Array.isArray(v) ? { ...look[k], ...(v as object) } : v;
}
const levelsOnly = q.get("levels") === "1";
const gapsOnly = q.get("gaps") === "1";
const filmOnly = q.get("film") === "1";
const runStartOnly = q.get("runstart") === "1"; // streak fix: idle -> run starts on flat ground, 50 fps, every frame // step 5 live review: a Gunner walked up and down a flight, 15 fps frames // jump plan step 3 (A8): only the gap shots (+ renderer.info)
const roomsOnly = q.get("rooms") === "1";
const gateOnly = q.get("gate") === "1"; // L9: first frames after the load gate (programs, frame times, gaps), 3 s of a match
const spawnOnly = q.get("spawn") === "1"; // step 7: the game camera on each team's spawns (edge + corner), and the watcher
const onlyArena = q.get("arena") === "fort" ? "Old Fort" : q.get("arena") === "quarry" ? "Quarry" : null; // rooms=1 only: one arena
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const luma = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;


function stat(fs: FlintScene, x: number, y: number, players: PlayerDraw[], g: Any, far = false) {
  for (let i = 0; i < 8; i++) { fs.follow(x, y, far); fs.draw(performance.now(), 0.12, players, g); }
}

/** ID material that writes `id` on faces lit by the sun and `id + 1` on faces turned away from it. */
function shadeId(id: number, sun: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: sun.clone() }, uId: { value: id / 255 } },
    vertexShader: `varying vec3 vN; void main() {
      #ifdef USE_INSTANCING
      vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
      #else
      vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      #endif
    }`,
    fragmentShader: `uniform vec3 uSun; uniform float uId; varying vec3 vN;
      void main() { gl_FragColor = vec4(uId + (dot(normalize(vN), uSun) <= 0.05 ? 1.0 / 255.0 : 0.0), 0.0, 0.0, 1.0); }`,
  });
}

/** Renders an ID pass: floor level k -> colour k, Red markers -> 10, Green -> 11, everything else 0; returns per-pixel ids. */
function idPass(fs: FlintScene): Uint8Array {
  const s = fs as Any, scene: THREE.Scene = s.scene, r: THREE.WebGLRenderer = fs.renderer;
  const saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const basic = (v: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(v / 255, 0, 0), side: THREE.DoubleSide });
  const floors: THREE.Mesh[] = s.arenaView.floors;
  const sunDir = new THREE.Vector3().subVectors(s.sun.position, s.sun.target.position).normalize();
  const rings = new Map<THREE.Object3D, number>();
  for (const a of s.actors.values()) rings.set(a.ring, a.tm);
  scene.traverse((o: Any) => {
    if (!o.isMesh && !o.isSprite) return;
    saved.set(o, o.material);
    const lv = floors.indexOf(o);
    const kit = { "kit:parapet": 40, "kit:wall": 50, "kit:pillar": 50, "kit:stairs": 60, cliffs: 70,
      "rock:blocks": 50, "rock:steps": 60, "rock:lips": 80, "rock:scatter": 90, shelf: 120,
      skirt0: 110, skirt1: 110, skirt2: 110, skirt3: 110 }[o.name as string];
    // walls and cliffs split by the sun: faces turned away from it (N.L ≤ 0.05) are "in shade" (id + 1)
    const lit = kit === 50 || kit === 70 || kit === 120;
    o.material = lv >= 0 ? basic(10 * (lv + 1)) : rings.has(o) ? basic(100 + rings.get(o)!) : lit ? shadeId(kit!, sunDir) : kit ? basic(kit) : basic(0);
  });
  const fog = scene.fog, tm = r.toneMapping, cs = r.outputColorSpace;
  scene.fog = null; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  r.setClearColor("#000");
  r.render(scene, fs.camera);
  const gl = r.getContext(), px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
  gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (const [o, m] of saved) (o as Any).material = m;
  scene.fog = fog; r.toneMapping = tm; r.outputColorSpace = cs;
  r.setClearColor(ARENA_LOOK[s.arenaView.layout.arena as "Quarry"].sky);
  const ids = new Uint8Array(px.length / 4);
  for (let i = 0; i < ids.length; i++) ids[i] = px[i * 4];
  return ids;
}

/** Each team's dyed-pixel grey (brief L-4): a pass drawing only the Gunners with their team mask (red = mask,
 *  green = mask on team 1), then the mean luma of the colour shot where the mask is > 0.5, per team. */
let maskTex: THREE.Texture | null = null;
async function dyed(fs: FlintScene, col: Uint8Array) {
  if (!maskTex) { maskTex = await new THREE.TextureLoader().loadAsync(MASK_URL()); maskTex.flipY = false; maskTex.colorSpace = THREE.NoColorSpace; }
  const s = fs as Any, scene: THREE.Scene = s.scene, r: THREE.WebGLRenderer = fs.renderer;
  const saved = new Map<THREE.Object3D, THREE.Material | THREE.Material[] | boolean>();
  const team = new Map<THREE.Object3D, number>();
  for (const a of s.actors.values()) a.g.root.traverse((o: Any) => { if (o.isMesh) team.set(o, a.tm); });
  scene.traverse((o: Any) => {
    if (!o.isMesh && !o.isSprite && !o.isLine && !o.isPoints) return;
    const tm = team.get(o);
    if (tm === undefined) { saved.set(o, o.visible); o.visible = false; return; }
    saved.set(o, o.material);
    o.material = new THREE.MeshBasicMaterial({ map: maskTex, color: new THREE.Color(1, tm, 0) });
  });
  const fog = scene.fog, tm = r.toneMapping, cs = r.outputColorSpace;
  scene.fog = null; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  r.setClearColor("#000");
  r.render(scene, fs.camera);
  const gl = r.getContext(), px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
  gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (const [o, m] of saved) { if (typeof m === "boolean") o.visible = m; else (o as Any).material = m; }
  scene.fog = fog; r.toneMapping = tm; r.outputColorSpace = cs;
  r.setClearColor(ARENA_LOOK[s.arenaView.layout.arena as "Quarry"].sky);
  const acc = [{ s: 0, n: 0 }, { s: 0, n: 0 }];
  for (let i = 0; i < px.length; i += 4) {
    if (px[i] < 128) continue;
    const t = px[i + 1] > 64 ? 1 : 0;
    acc[t].s += luma(col[i], col[i + 1], col[i + 2]); acc[t].n++;
  }
  return { red: { grey: acc[0].n ? +(acc[0].s / acc[0].n).toFixed(3) : null, px: acc[0].n }, green: { grey: acc[1].n ? +(acc[1].s / acc[1].n).toFixed(3) : null, px: acc[1].n } };
}

function colourPx(fs: FlintScene): Uint8Array {
  const gl = fs.renderer.getContext(), px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
  gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px;
}

function means(col: Uint8Array, ids: Uint8Array) {
  const acc = new Map<number, { s: number; n: number; v: number[]; sat: number; rgb: number[] }>();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (![10, 20, 30, 40, 50, 51, 60, 70, 71, 80, 90, 100, 101, 110, 120, 121].includes(id)) continue; // MSAA edge blends are skipped
    const r = col[i * 4], gg = col[i * 4 + 1], b = col[i * 4 + 2];
    const l = luma(r, gg, b), mx = Math.max(r, gg, b);
    const e = acc.get(id) ?? { s: 0, n: 0, v: [], sat: 0, rgb: [0, 0, 0] };
    e.rgb[0] += r; e.rgb[1] += gg; e.rgb[2] += b;
    e.s += l; e.n++; if (id < 100 || id >= 110) e.v.push(l);
    e.sat += mx ? (mx - Math.min(r, gg, b)) / mx : 0; // HSV saturation (step 7: shaded stone ≤ 0.06, skirt ≤ 0.25)
    acc.set(id, e);
  }
  const out: Record<string, { mean: number; px: number; p99?: number; std?: number; sat?: number; rgb?: number[] }> = {};
  for (const [id, e] of acc) {
    const k = id >= 100 && id < 110 ? (id === 100 ? "red" : "green") : id >= 40 ? ({ 40: "parapet", 50: "wall", 51: "wallShade", 60: "stairs", 70: "cliff", 71: "cliffShade", 80: "lip", 90: "scatter", 110: "skirt", 120: "shelf", 121: "shelfShade" } as Record<number, string>)[id] : `floor${id / 10 - 1}`;
    const p99 = e.v.length ? e.v.sort((a, b) => a - b)[Math.floor(e.v.length * 0.99)] : undefined;
    const m = e.s / e.n, std = e.v.length ? Math.sqrt(e.v.reduce((a, v) => a + (v - m) ** 2, 0) / e.v.length) : undefined; // texture std (step 5 Done)
    out[k] = { mean: +m.toFixed(3), px: e.n, sat: +(e.sat / e.n).toFixed(3), rgb: e.rgb.map((c) => Math.round(c / e.n)), ...(p99 !== undefined ? { p99: +p99.toFixed(3) } : {}), ...(std !== undefined ? { std: +std.toFixed(3) } : {}) };
  }
  return out;
}

function grey(url: string): Promise<string> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const g = c.getContext("2d")!; g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) { const l = luma(d.data[i], d.data[i + 1], d.data[i + 2]) * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = l; }
      g.putImageData(d, 0, 0); res(c.toDataURL("image/png"));
    };
    img.src = url;
  });
}

/** A tile centre on level lv with its 3x3 all on that level, nearest the given point. */
function spot(st: Static, lv: number, nx: number, ny: number): [number, number] | null {
  let best: [number, number] | null = null, bd = Infinity;
  const at = (cx: number, cy: number) => st.grid[cy]?.[cx];
  for (let cy = 1; cy < st.grid.length - 1; cy++) for (let cx = 1; cx < st.grid[0].length - 1; cx++) {
    let ok = true;
    for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1 && ok; dx++) ok = at(cx + dx, cy + dy) === String(lv);
    if (!ok) continue;
    const x = (cx + 0.5) * st.tile, y = (cy + 0.5) * st.tile, d = Math.hypot(x - nx, y - ny);
    if (d < bd) { bd = d; best = [x, y]; }
  }
  return best;
}

const P = (id: string, tm: number, x: number, y: number, a = Math.PI / 2): PlayerDraw =>
  ({ id, tm, x, y, a, moving: false, rolling: false, firing: false, carry: -1, shield: false, buffs: [] });

/** Films a Gunner running up then down one flight at 60 fps (frames kept at 15 fps), each frame drawn the way the
 *  game draws it (follow camera, then a zoomed camera), with a 76 ms hitch on entering the ramp tile like the live
 *  capture. Reports per frame the drawn feet y and the Gunner's height on screen (a pose glitch shows as a jump). */
/** A half-size PNG of the canvas (the film is ~130 frames: full size overflowed the DevTools reply). */
function half(c: HTMLCanvasElement): string {
  const h = document.createElement("canvas");
  h.width = c.width / 2; h.height = c.height / 2;
  h.getContext("2d")!.drawImage(c, 0, 0, h.width, h.height);
  return h.toDataURL("image/png");
}

async function film(fs: FlintScene, arena: string, st: Any, out: Record<string, unknown>, report: Record<string, unknown>) {
  const T = st.tile, s = fs as Any;
  // Quarry: the flight at tile 10,4 climbing west (the live FAIL); Old Fort: tile 14,11 climbing east
  const [cx, cy, dx] = arena === "Quarry" ? [10, 4, -1] : [14, 11, 1];
  const y = (cy + 0.5) * T, xFoot = (cx + 0.5 - 1.6 * dx) * T, xTop = (cx + 0.5 + 1.6 * dx) * T;
  const g = { fl: [], pu: [], br: [], m: [], kg: [], pr: [] };
  const rows: Any[] = [];
  const key = arena === "Quarry" ? "quarry" : "fort";
  let n = 0, t = 1000;
  const box = new THREE.Box3(), v = new THREE.Vector3();
  const height = () => { // the Gunner's height on screen (px): its skinned bounds, projected
    const a = [...s.actors.values()][0];
    if (!a) return 0;
    box.setFromObject(a.g.root, true);
    let lo = Infinity, hi = -Infinity;
    for (const cx3 of [box.min.x, box.max.x]) for (const cy3 of [box.min.y, box.max.y]) for (const cz3 of [box.min.z, box.max.z]) {
      v.set(cx3, cy3, cz3).applyMatrix4(fs.camera.matrixWorldInverse).applyMatrix4(fs.camera.projectionMatrix);
      lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
    }
    return Math.round(((hi - lo) / 2) * H);
  };
  for (const [leg, from, to] of [["up", xFoot, xTop], ["down", xTop, xFoot]] as const) {
    const dir = Math.sign(to - from), a = dir > 0 ? 0 : Math.PI;
    let x = from, hitched = false;
    for (let i = 0; i < 6; i++) { fs.follow(x, y); fs.draw(t += 16, 0.016, [{ ...P("film", 0, x, y, a), moving: false }], g); } // settle idle
    while ((to - x) * dir > 0) {
      const entering = !hitched && Math.floor(x / T) === cx;
      const dt = entering ? 0.076 : 1 / 60;
      if (entering) hitched = true;
      x += dir * 200 * dt;
      const p = { ...P("film", 0, x, y, a), moving: true, input: true };
      fs.follow(x, y);
      fs.draw(t += dt * 1000, dt, [p], g);
      if (n % 4 === 0 || entering) {
        const f = String(rows.length).padStart(3, "0");
        rows.push({ f, leg, x: Math.round(x), drawY: +fs.ground(x, y).toFixed(1), px: height(), hitch: entering });
        document.title = `film ${arena} ${leg} ${f}`;
        out[`film_${key}_${f}`] = half(fs.renderer.domElement);
        const gz = fs.ground(x, y); // zoom: near, low, from the side of the flight
        fs.camera.position.set(x - 40, gz + 150, y + 190); fs.camera.lookAt(x, gz + 30, y);
        fs.renderer.render(s.scene, fs.camera);
        out[`zoom_${key}_${f}`] = half(fs.renderer.domElement);
      }
      n++;
    }
  }
  report[arena] = { film: rows };
}

/** Films idle -> run starts on flat ground (the cloak-streak FAIL): per start, a Red and a Green Gunner stand 0.5 s
 *  facing one way, then run off another way at 250 u/s, drawn at 50 fps (dt 20 ms) like the live capture. Every frame
 *  of the first 0.4 s is kept as a 240 px crop around each Gunner, and the report lists per frame the cloak's reach
 *  behind the hips (the Cloak bones' farthest horizontal distance from the Hips, cm) and its tip height. */
async function runStart(fs: FlintScene, arena: string, st: Any, out: Record<string, unknown>, report: Record<string, unknown>) {
  const s = fs as Any, T = st.tile, g = { fl: [], pu: [], br: [], m: [], kg: [], pr: [] };
  const spot0 = spot(st, 0, st.w * 0.3, st.h / 2) ?? [st.w / 2, st.h / 2];
  const [x0, y0] = spot0;
  const key = arena === "Quarry" ? "quarry" : "fort";
  const rows: Any[] = [];
  const v = new THREE.Vector3(), hip = new THREE.Vector3();
  const reach = (id: string) => { // cm: farthest Cloak bone from the Hips, horizontally; and the lowest cloak bone's height above the feet
    const a = s.actors.get(id);
    let far = 0, low = Infinity;
    if (!a) return { far: 0, low: 0 };
    let hips: THREE.Object3D | null = null;
    const cloak: THREE.Object3D[] = [];
    a.g.root.traverse((o: THREE.Object3D) => { if (/Hips$/.test(o.name)) hips = o; if (/Cloak\d$/.test(o.name)) cloak.push(o); });
    if (!hips) return { far: 0, low: 0 };
    (hips as THREE.Object3D).getWorldPosition(hip);
    for (const c of cloak) { c.getWorldPosition(v); far = Math.max(far, Math.hypot(v.x - hip.x, v.z - hip.z)); low = Math.min(low, v.y); }
    const k = 100 / 41; // world units -> cm
    return { far: Math.round(far * k), low: Math.round((low - a.g.root.position.y * 41) * k) };
  };
  const STARTS: [number, number][] = [[Math.PI / 2, Math.PI / 2], [0, Math.PI], [Math.PI / 2, 0], [-Math.PI / 2, Math.PI / 4]];
  let t = 5000, n = 0;
  for (const [si, [face, dirA]] of STARTS.entries()) {
    let x = x0, y = y0;
    const who = (moving: boolean, a: number) => [{ ...P("red", 0, x - 30, y, a), moving, input: moving },
      { ...P("green", 1, x + 30, y + 40, a), moving, input: moving }];
    for (let i = 0; i < 25; i++) { fs.follow(x, y); fs.draw(t += 20, 0.02, who(false, face), g); }
    for (let i = 0; i < 20; i++) {
      const a = i < 3 ? face + (dirA - face) * (i + 1) / 3 : dirA; // the facing blends over ~3 frames like the view pair
      x += Math.cos(dirA) * 250 * 0.02; y += Math.sin(dirA) * 250 * 0.02;
      fs.follow(x, y);
      fs.draw(t += 20, 0.02, who(true, a), g);
      const f = `s${si}_${String(i).padStart(2, "0")}`;
      rows.push({ f, red: reach("red"), green: reach("green") });
      const c = fs.renderer.domElement, crop = document.createElement("canvas");
      crop.width = 480; crop.height = 240;
      const sx = c.width / W, sy = c.height / H; // canvas px per CSS px
      for (const [k, [px, py]] of [[0, [x - 30, y]], [1, [x + 30, y + 40]]] as const) {
        const sp = fs.toScreen(px, py, 30, W, H);
        crop.getContext("2d")!.drawImage(c, (sp.x - 60) * sx, (sp.y - 60) * sy, 120 * sx, 120 * sy, k * 240, 0, 240, 240);
      }
      out[`runstart_${key}_${f}`] = crop.toDataURL("image/png");
      n++;
    }
  }
  report[arena] = { runStart: rows, frames: n };
}

/** A crop of the canvas around a world point (CSS px box w x h centred on its screen spot), as a PNG data URL. */
function crop(fs: FlintScene, x: number, y: number, lift: number, w: number, h: number): string {
  const c = fs.renderer.domElement, o = document.createElement("canvas");
  o.width = w; o.height = h;
  const sp = fs.toScreen(x, y, lift, W, H), sx = c.width / W, sy = c.height / H;
  o.getContext("2d")!.drawImage(c, (sp.x - w / 2) * sx, (sp.y - h / 2) * sy, w * sx, h * sy, 0, 0, w, h);
  return o.toDataURL("image/png");
}

/** Step 6 motion review: per arena, each flag room at the game camera (colour; grey copies are made by the motion
 *  script), a close-up still of each room, then one full flag-sway loop (2π · SWAY_MS) of room 0 at the game camera
 *  (82 frames, the loop's last frame runs into its first) and 2 s of one brazier's fire close up at 30 fps. The
 *  frames are drawn on a fixed clock (not real time), so the loop is exact. The report lists the flag's yaw per frame. */
async function roomsFilm(fs: FlintScene, arena: string, st: Any, g: Any, out: Record<string, unknown>, report: Record<string, unknown>) {
  const s = fs as Any, key = arena === "Quarry" ? "quarry" : "fort";
  for (let i = 0; i < 400 && !s.roomsBuilt; i++) await wait(25);
  if (!s.roomsBuilt) throw new Error(`${arena}: flag rooms not built`);
  const R = s.arenaView.rooms;
  const pair = (x: number, y: number) => [P("red", 0, x - 22, y + 110), P("green", 1, x + 22, y + 110)];
  let t = 10000;
  const draw = (x: number, y: number, dt: number, who: PlayerDraw[] = []) => { fs.follow(x, y); fs.draw(t += dt * 1000, dt, who, g); };
  for (const [tm, [bx, by]] of st.bases.entries()) {
    for (let i = 0; i < 60; i++) draw(bx, by, 1 / 30, pair(bx, by)); // 2 s: the fire is up
    out[`rooms_${key}_room${tm}_game`] = fs.renderer.domElement.toDataURL("image/png");
    const gz = fs.ground(bx, by);
    fs.camera.position.set(bx, gz + 200, by + 300); fs.camera.lookAt(bx, gz + 40, by);
    fs.renderer.render(s.scene, fs.camera);
    out[`rooms_${key}_room${tm}_close`] = fs.renderer.domElement.toDataURL("image/png");
  }
  // the carried flag (step 6 live FAIL: only the pole showed): each team's flag carried by the other team's Gunner
  // running north, east, south and west near the carrier's own base, at the game camera (a crop) and a closer camera
  for (const tm of [0, 1]) {
    const [cx, cy] = st.bases[1 - tm], x0 = cx + 180, y0 = cy + 260;
    for (const [dir, a] of [["north", -Math.PI / 2], ["east", 0], ["south", Math.PI / 2], ["west", Math.PI]] as const) {
      const who = [{ ...P(`carrier${tm}`, 1 - tm, x0, y0, a), moving: true, carry: tm }, ...pair(...(st.bases[1] as [number, number]))]; // the stills' pair stays (a Gunner dropped from the list lies down)
      const gc = { ...g, fl: g.fl.map((f: Any) => (f.tm === tm ? { ...f, st: "carried" } : f)) };
      for (let i = 0; i < 20; i++) { fs.follow(x0, y0); fs.draw(t += 33, 0.033, who, gc); }
      out[`rooms_${key}_carried${tm}_${dir}_game`] = crop(fs, x0, y0, 40, 420, 260);
    }
  }
  const [bx, by] = st.bases[0], loop = 2 * Math.PI * SWAY_MS, N = 82, dt = loop / N / 1000;
  for (let i = 0; i < 30; i++) draw(bx, by, 1 / 30);
  t = Math.ceil(t / loop) * loop; // the loop starts at a whole period: its last frame lands on the next period
  const yaw: number[] = [];
  for (let i = 0; i < N; i++) {
    draw(bx, by, dt);
    yaw.push(+(s.props.baseFlags[0].rotation.y as number).toFixed(4));
    out[`film_${key}_flag_${String(i).padStart(3, "0")}`] = crop(fs, bx, by, 40, 560, 360);
  }
  const b0 = R.braziers[0];
  const fire = (i: number) => {
    const gz = b0.y;
    fs.camera.position.set(b0.x, gz + 70, b0.z + 110); fs.camera.lookAt(b0.x, gz + 22, b0.z);
    fs.renderer.render(s.scene, fs.camera);
    const c = fs.renderer.domElement, o = document.createElement("canvas");
    o.width = 480; o.height = 360;
    o.getContext("2d")!.drawImage(c, (c.width - 960) / 2, (c.height - 720) / 2, 960, 720, 0, 0, 480, 360);
    out[`film_${key}_fire_${String(i).padStart(3, "0")}`] = o.toDataURL("image/png");
  };
  for (let i = 0; i < 60; i++) { draw(bx, by, 1 / 30); fire(i); }
  report[arena] = { flagLoopMs: +loop.toFixed(1), flagFrames: N, flagYaw: yaw, fireFrames: 60, fireFps: 30,
    braziers: R.braziers.map((b: Any) => [Math.round(b.x), Math.round(b.y), Math.round(b.z)]),
    banners: R.banners.flat().map((b: Any) => [Math.round(b.x), Math.round(b.y), Math.round(b.z)]) };
}

/** Step 7: what a player sees on spawning. Per team, the spawn nearest the outer wall and a corner spawn
 *  (arcade-backend flintlock_maps.py, mirrored for Green), the own Gunner there with an enemy beside it, plus the
 *  watcher camera; colour + greyscale, with the floor / skirt / shelf / shaded-stone means and each team's dye grey. */
async function spawnShots(fs: FlintScene, arena: string, st: Static, g: Any, out: Record<string, unknown>, report: Record<string, unknown>) {
  const key = arena === "Old Fort" ? "fort" : "quarry", T = st.tile, cols = st.grid[0].length;
  const SPAWNS: Record<string, Record<string, [number, number]>> = {
    "Old Fort": { edge: [1.5, 8.5], corner: [5.5, 18.5] }, Quarry: { edge: [2.5, 8.5], corner: [5.5, 17.5] },
  };
  const rep: Record<string, unknown> = {};
  const shot = async (name: string, dye = true) => { // the colour frame first: the id and dye passes draw over it
    const col = colourPx(fs), u = fs.renderer.domElement.toDataURL("image/png");
    out[`spawn_${key}_${name}`] = u; out[`spawn_${key}_${name}_grey`] = await grey(u);
    rep[name] = { ...means(col, idPass(fs)), ...(dye ? { dyedGrey: await dyed(fs, col) } : {}) };
  };
  for (const [tm, team] of [[0, "red"], [1, "green"]] as const) for (const [where, [sx, sy]] of Object.entries(SPAWNS[arena])) {
    const x = (tm ? cols - sx : sx) * T, y = sy * T;
    const who = [P(team, tm, x, y), P(tm ? "red" : "green", 1 - tm, x + (tm ? -44 : 44), y)];
    stat(fs, x, y, who, g);
    await shot(`${team}_${where}`);
  }
  stat(fs, st.w / 2, st.h / 2, [], g, true);
  await shot("watcher", false);
  report[arena] = rep;
}

/** L9: from "ready", 3 s of a match on rAF the way the game draws it (12 Gunners running, shots in flight, a blast at
 *  0.5 s, a tar splat at 1 s, a flag pickup at 1.5 s): the first frame's CPU time (draw + a 1 px read to finish it),
 *  the largest gap between frames, and the shader programs at ready vs after. */
async function gateRun(fs: FlintScene, arena: string, st: Any, gateMs: number, report: Record<string, unknown>) {
  const gl = fs.renderer.getContext(), one = new Uint8Array(4), info = fs.renderer.info as Any;
  const programsAtReady = info.programs?.length ?? -1;
  const keysAtReady = new Set((info.programs ?? []).map((p: Any) => p.cacheKey));
  const cx = st.w / 2, cy = st.h / 2, T = st.tile;
  const frames: number[] = [], stamps: number[] = [];
  const t0 = performance.now();
  await new Promise<void>((done) => {
    const step = (now: number) => {
      const t = (now - t0) / 1000;
      if (t > 3) { done(); return; }
      const players = Array.from({ length: 12 }, (_, i) => ({ ...P(`g${i}`, i % 2, cx + ((i % 6) - 2.5) * 70 + 60 * Math.sin(t * 2 + i), cy + (i < 6 ? -90 : 90)),
        moving: true, firing: true, carry: i === 0 && t > 1.5 ? 1 : -1 }));
      const k = Math.floor(now / 16);
      const g = { fl: st.bases.map(([x, y]: number[], tm: number) => ({ tm, st: tm === 1 && t > 1.5 ? "carried" : "home", x, y })),
        pu: [{ k: "haste", x: cx + 2 * T, y: cy }], br: [[cx - 2 * T, cy]], kg: [{ x: cx, y: cy + 2 * T }], m: [{ r: [cx - T, cy - 2 * T, 80, 20] }],
        pr: [[k, cx + (k % 40) * 9, cy, 40, 2600, 0, 0, "ball"], [k + 1e5, cx, cy + (k % 40) * 9, 40, 0, 650, 0, "pellet"],
          [k + 2e5, cx - (k % 40) * 5, cy, 60, -300, 0, 50, "tar"], [k + 3e5, cx, cy - (k % 40) * 5, 60, 0, -300, 50, "shell"]] };
      if (frames.length === 30) { fs.boom(cx, cy, 160, now); fs.puff(cx, cy); }
      if (frames.length === 60) fs.splat(cx + 60, cy, 50, now);
      if (frames.length % 20 === 5) fs.shot("g1", now, cx, cy);
      const a = performance.now();
      fs.follow(cx, cy);
      fs.draw(now, 1 / 60, players, g);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
      frames.push(performance.now() - a);
      stamps.push(now);
      document.title = `gate ${arena} ${frames.length}`;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const gaps = stamps.slice(1).map((s, i) => s - stamps[i]);
  const late = (info.programs ?? []).filter((p: Any) => !keysAtReady.has(p.cacheKey)).map((p: Any) => `${p.name}: ${String(p.cacheKey).slice(0, 160)}`);
  report[arena] = { gateMs: Math.round(gateMs), programsAtReady, late, programsAfter: info.programs?.length ?? -1, frames: frames.length,
    firstFrameMs: +frames[0].toFixed(1), maxFrameMs: +Math.max(...frames).toFixed(1), maxGapMs: +Math.max(...gaps).toFixed(1),
    first10: frames.slice(0, 10).map((f) => +f.toFixed(1)), gapsOver50: gaps.map((g, i) => [i + 1, +g.toFixed(0)]).filter(([, g]) => g > 50) };
}

async function run() {
  const out: Record<string, unknown> = {};
  const report: Record<string, unknown> = {};
  for (const arena of ["Old Fort", "Quarry"] as const) {
    if (onlyArena && arena !== onlyArena) continue;
    const fx = ARENA_FIXTURES[arena];
    const st = { ...fx, blurb: "", w: fx.grid[0].length * fx.tile, h: fx.grid.length * fx.tile, base_r: 320, view: 900, teams: ["Red", "Green"],
      guns: {}, gadgets: {}, swap_lock: 2 } as unknown as Static;
    const fs = new FlintScene();
    fs.resize(W, H, 1);
    for (let i = 0; i < 300 && !fs.usingArt; i++) await wait(50);
    const t0 = performance.now();
    fs.arena(st);
    for (let i = 0; i < 600 && fs.arenaStatus === "loading"; i++) await wait(20);
    const gateMs = performance.now() - t0;
    if (fs.arenaStatus !== "ready") throw new Error(`${arena}: arena ${fs.arenaStatus}`);
    const g = { fl: st.bases.map(([x, y], tm) => ({ tm, st: "home", x, y })), pu: [], br: [], m: [], kg: [], pr: [] };
    if (filmOnly) { await film(fs, arena, st, out, report); fs.destroy(); continue; }
    if (runStartOnly) { await runStart(fs, arena, st, out, report); fs.destroy(); continue; }
    if (roomsOnly) { await roomsFilm(fs, arena, st, g, out, report); fs.destroy(); continue; }
    if (spawnOnly) { await spawnShots(fs, arena, st, g, out, report); fs.destroy(); continue; }
    if (gateOnly) { await gateRun(fs, arena, st, gateMs, report); fs.destroy(); continue; }
    // first frame after the gate (arena only), then steady frames
    const gl = fs.renderer.getContext(), one = new Uint8Array(4);
    const frame = (players: PlayerDraw[]) => { const a = performance.now(); fs.follow(st.w / 2, st.h / 2); fs.draw(performance.now(), 0.016, players, g); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); return performance.now() - a; };
    const first = frame([]);
    const steady = Array.from({ length: 10 }, () => frame([])).sort((a, b) => a - b)[5];
    // 12 Gunners (B1/B3) around mid-map
    const twelve = Array.from({ length: 12 }, (_, i) => P(`g${i}`, i % 2, st.w / 2 + ((i % 6) - 2.5) * 70, st.h / 2 + (i < 6 ? -90 : 90)));
    const firstGunners = frame(twelve);
    for (let i = 0; i < 6; i++) frame(twelve);
    const info = fs.renderer.info;
    report[arena] = {
      gateMs: Math.round(gateMs), firstFrameMs: +first.toFixed(1), steadyFrameMs: +steady.toFixed(1), firstFrameWith12GunnersMs: +firstGunners.toFixed(1),
      info12: { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures },
      gl: (() => { const e = gl.getExtension("WEBGL_debug_renderer_info"); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?"; })(),
      levels: {} as Record<string, unknown>,
    };
    const key = arena === "Old Fort" ? "fort" : "quarry";
    const shot = async (name: string) => { const u = fs.renderer.domElement.toDataURL("image/png"); out[`${key}_${name}`] = u; out[`${key}_${name}_grey`] = await grey(u); };
    // per level: Red and Green side by side
    for (const lv of [0, 1, 2]) {
      const sp = spot(st, lv, st.w * 0.3, st.h / 2);
      if (!sp) continue;
      const [x, y] = sp;
      const pair = [P("red", 0, x - 22, y), P("green", 1, x + 22, y)];
      stat(fs, x, y, pair, g);
      const col = colourPx(fs);
      await shot(`level${lv}`);
      const ids = idPass(fs);
      (report[arena] as Any).levels[`level${lv}`] = { at: [x, y], ...means(col, ids), dyedGrey: await dyed(fs, col) };
    }
    if (levelsOnly) { fs.destroy(); continue; }
    // jump plan step 3 (A8): each gap from the game camera, the watcher view and one close-up (cliff faces both sides)
    const T0 = st.tile;
    // gap centre (tiles), and whether the jump runs along x; left half + the centre gaps (the right half mirrors)
    const GAPS: Record<string, [string, number, number, boolean][]> = {
      Quarry: [["q1_north_1tile", 13.5, 2.5, true], ["q2_south_2tile", 14, 21.5, true], ["q3_bluff_mesa", 12, 12, true]],
      "Old Fort": [["f1_bastion_spur_1tile", 17, 5.5, false], ["f2_south_2tile", 17, 18, false],
        ["f3_centre_north", 20, 4, true], ["f3_centre_south", 20, 20, true], ["f4_centre_lane", 20, 12, true]],
    };
    for (const [name, gx, gy, alongX] of GAPS[arena]) {
      const x = gx * T0, y = gy * T0;
      // a Red Gunner on each rim, a Green one down on the gap floor (a short jump)
      const who = alongX ? [P("red", 0, x - 1.6 * T0, y), P("red2", 0, x + 1.6 * T0, y), P("green", 1, x, y + 10)]
        : [P("red", 0, x, y - 1.6 * T0), P("red2", 0, x, y + 1.6 * T0), P("green", 1, x + 10, y)];
      stat(fs, x, y, who, g); await shot(`gap_${name}_game`);
      stat(fs, x, y, who, g, true); await shot(`gap_${name}_watcher`);
      const s = fs as Any, gz = fs.ground(x, y);
      stat(fs, x, y, who, g);
      // close-up: low, looking along the gap so both cliff faces show
      if (alongX) fs.camera.position.set(x, gz + 150, y + 230); else fs.camera.position.set(x + 230, gz + 150, y);
      fs.camera.lookAt(x, gz + 20, y);
      fs.renderer.render(s.scene, fs.camera);
      await shot(`gap_${name}_close`);
    }
    if (gapsOnly) { fs.destroy(); continue; }
    // flag rooms, mid-map, cliff + ramp, watcher
    const pair = (x: number, y: number) => [P("red", 0, x - 22, y + 60), P("green", 1, x + 22, y + 60)];
    for (const [t, [bx, by]] of st.bases.entries()) { stat(fs, bx, by, pair(bx, by), g); await shot(`flagroom${t}`); }
    stat(fs, st.w / 2, st.h / 2, pair(st.w / 2, st.h / 2), g); await shot("midmap");
    const ramp = (() => { for (let cy = 0; cy < st.grid.length; cy++) { const cx = st.grid[cy].indexOf("a"); if (cx >= 0) return [(cx + 0.5) * st.tile, (cy + 0.5) * st.tile]; } return [st.w / 2, st.h / 2]; })();
    stat(fs, ramp[0], ramp[1], pair(ramp[0], ramp[1]), g); await shot("cliff_ramp");
    stat(fs, st.w / 2, st.h / 2, [], g, true); await shot("watcher");
    // close-ups per new piece (step 4: kit walls, pillars, stairs, parapets): a low, near camera, re-rendered
    const close = async (name: string, x: number, y: number, up = 260, back = 300, side = 0, who = pair(x, y)) => {
      stat(fs, x, y, who, g);
      const s = fs as Any, gz = fs.ground(x, y);
      fs.camera.position.set(x + side, gz + up, y + back); fs.camera.lookAt(x, gz, y);
      fs.renderer.render(s.scene, fs.camera);
      const col = colourPx(fs);
      await shot(name);
      (report[arena] as Any).levels[name] = means(col, idPass(fs));
    };
    if (arena === "Old Fort") {
      const T = st.tile;
      await close("close_wall", 6.5 * T, 4.5 * T, 200, 330); // the keep's north wall run + a corner pillar
      await close("close_pillar", 3.5 * T, 9 * T, 180, 260, 160); // wall ends at the gate stairs
      // the stairs up onto the centre mound (tile 14,11 climbs east): Gunners at the bottom, middle and top of the flight
      const sy = 11.5 * T, sx = 14 * T;
      const onStair = [P("red", 0, sx + 4, sy), P("green", 1, sx + T / 2, sy), P("red2", 0, sx + T - 4, sy)];
      await close("close_stairs", sx + T / 2, sy + 10, 120, 200, -190, onStair);
      (report[arena] as Any).stairDraw = onStair.map((p) => ({ x: p.x, y: p.y, drawY: fs.ground(p.x, p.y), serverY: (fs as Any).hs.ground(p.x, p.y) }));
      await close("close_parapet", 20 * T, 9.2 * T, 150, 230); // the centre mound's coping edge (level 1 above level 0)
    } else { // Quarry rock pieces (step 5)
      const T = st.tile;
      await close("close_block", 15 * T, 5.3 * T, 200, 300); // the 2x2 rock block north of mid-map
      await close("close_lip", 9.6 * T, 12 * T, 150, 230, 140); // the west plateau's rock lip (level 1 above level 0)
      // the rock steps at tile 18,8 (climbing south onto the centre plateau): Gunners at the bottom, middle and top
      const sx = 18.5 * T, sy = 8 * T;
      const onSteps = [P("red", 0, sx, sy + 4), P("green", 1, sx, sy + T / 2), P("red2", 0, sx, sy + T - 4)];
      await close("close_steps", sx, sy + T / 2, 150, -230, -150, onSteps); // from the north-west, below the flight
      (report[arena] as Any).stairDraw = onSteps.map((p) => ({ x: p.x, y: p.y, drawY: fs.ground(p.x, p.y), serverY: (fs as Any).hs.ground(p.x, p.y) }));
      await close("close_scatter", 20 * T, 2 * T, 380, 300); // rubble on the north border blocks
      await close("close_floor", 20 * T, 5.5 * T, 140, 200); // level 0 gravel and broken rock
      await close("close_floor2", 3.5 * T, 3 * T, 140, 200); // level 2 shelf
    }
    fs.destroy();
  }
  report.console = consoleLog;
  out.report = report;
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.style.display = "none"; // tens of MB of data URLs: laying them out as text froze the page
  pre.textContent = JSON.stringify(out);
  document.body.append(pre);
}
run().catch((e) => { const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = JSON.stringify({ report: { error: String(e), stack: e?.stack } }); document.body.append(pre); });
