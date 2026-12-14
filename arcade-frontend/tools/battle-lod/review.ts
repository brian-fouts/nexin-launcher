// Battle LOD review (docs/art/castle-squabble.md "Step 10 brief", "How it is reviewed"): old (game LOD) vs battle LOD
// through the game's own renderer (CastleUnits / VatHorde, same rig, exposure, tier and side colours), same pose.
import * as THREE from "three";
import { CastleUnits } from "../../src/games/castleUnits";
import { CASTLE_ROSTER, PAD } from "../../src/games/castleUnitsLogic";
import type { UnitDraw } from "../../src/games/castleUnitLists";
import { grassTile } from "../../src/games/castleGround";
import { VatHorde } from "../../src/games/castleVat";
import { modelUrl } from "../../src/td/render/horde";
import { battleUrl } from "../../src/games/castleUnits";
import { vatFrame } from "../../src/games/castleVatLogic";
import { kindScale } from "../../src/games/castleUnitLists";
import { unitTier } from "../../src/games/castleUnitTier";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LEVELS = [1, 4, 7, 10];
const SIDES = ["#e8343a", "#3b8cff"]; // red, blue (brief: two side colours)

/** Math.random seeded (mulberry32), so both renders start every unit at the same clip time. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function ready(u: CastleUnits, kind: string) {
  for (let i = 0; i < 600; i++) { if ((u as any).hordes.get(kind)?.ready) return; await wait(50); }
  throw new Error(`${kind}: not loaded`);
}

const COL = 190;
/** The row's field y: fliers drawn higher on screen by their altitude (L10 x 1.63), so they get the room. */
const topOf = (kind: string) => 170 + (CASTLE_ROSTER[kind].altitude ?? 0) * 2.2;
/** One render of `kind` at L1/4/7/10 x red/blue, `steps` frames marched (fight: attacking in place). */
async function shot(u: CastleUnits, kind: string, scale: number, steps: number, fight: boolean): Promise<HTMLCanvasElement> {
  const TOP = topOf(kind), W = 120 + COL * 8, H = TOP + 90;
  const list: UnitDraw[] = [];
  const realRandom = Math.random;
  Math.random = seeded(7);
  let cv: HTMLCanvasElement | null = null;
  const c = document.createElement("canvas"); c.width = Math.round(W * scale); c.height = Math.round(H * scale);
  try {
    for (let f = 0; f <= steps; f++) {
      list.length = 0;
      let id = 1;
      for (const col of SIDES) for (const lvl of LEVELS) {
        const i = id - 1;
        list.push({ id: id++, kind, tm: col === SIDES[0] ? 0 : 1, x: 100 + i * COL + (fight ? 0 : f * 2), y: TOP, fight, lvl, col, ...(fight ? { ax: 100 + i * COL + 200, ay: TOP } : {}) });
      }
      cv = u.render(list, [W, H], (W + 2 * PAD) * scale, (H + 2 * PAD) * scale, 1 / 30) ?? cv;
      if (f === steps && cv) c.getContext("2d")!.drawImage(cv, -PAD * scale, -PAD * scale, (W + 2 * PAD) * scale, (H + 2 * PAD) * scale);
    }
  } finally { Math.random = realRandom; }
  return c;
}

/** Lit pixels (alpha in either) and how many differ by more than 24/255 in any channel; mean abs diff (0..255). */
function diff(a: HTMLCanvasElement, b: HTMLCanvasElement, x0: number, x1: number) {
  const ga = a.getContext("2d")!, gb = b.getContext("2d")!;
  const w = Math.max(1, x1 - x0), A = ga.getImageData(x0, 0, w, a.height).data, B = gb.getImageData(x0, 0, w, b.height).data;
  let lit = 0, over = 0, sum = 0;
  for (let i = 0; i < A.length; i += 4) {
    if (A[i + 3] < 8 && B[i + 3] < 8) continue;
    lit++;
    // over a mid grey, as the alpha would composite
    let m = 0;
    for (let k = 0; k < 3; k++) {
      const ca = (A[i + k] * A[i + 3] + 110 * (255 - A[i + 3])) / 255, cb = (B[i + k] * B[i + 3] + 110 * (255 - B[i + 3])) / 255;
      const d = Math.abs(ca - cb); m = Math.max(m, d); sum += d / 3;
    }
    if (m > 24) over++;
  }
  return { lit, over: lit ? over / lit : 0, mean: lit ? sum / lit : 0 };
}

/** The A/B sheet for one kind at one zoom: old row over battle row on grass, numbers per unit. */
export async function review(kind: string, q: URLSearchParams) {
  const scale = Number(q.get("zoom") ?? 0.67), fight = q.get("fight") === "1", steps = Number(q.get("steps") ?? 20);
  const old = new CastleUnits(false), neu = new CastleUnits(true);
  await Promise.all([ready(old, kind), ready(neu, kind)]);
  // diagnostics: ?nonormal=1 draws the old LOD without its normal map (what share of the diff is the dropped map)
  for (const m of [((old as any).hordes.get(kind).mesh.material)].flat()) {
    if (q.get("oldao") === "0") { m.aoMap = null; m.needsUpdate = true; }
    if (q.get("oldmetal") === "0") { m.metalnessMap = null; m.metalness = 0; m.needsUpdate = true; }
    if (q.get("oldrough") === "0") { m.roughnessMap = null; m.needsUpdate = true; }
  }
  if (q.get("nonormal") === "1") for (const m of [((old as any).hordes.get(kind).mesh.material)].flat()) { m.normalMap = null; m.needsUpdate = true; }
  const a = await shot(old, kind, scale, steps, fight), b = await shot(neu, kind, scale, steps, fight);
  const nums = Array.from({ length: 8 }, (_, i) => {
    const x0 = Math.round((100 + i * COL - COL / 2) * scale), x1 = Math.round((100 + i * COL + COL / 2) * scale);
    const d = diff(a, b, Math.max(0, x0), x1);
    return { lvl: LEVELS[i % 4], side: i < 4 ? "red" : "blue", lit: d.lit, over: +(d.over * 100).toFixed(2), mean: +d.mean.toFixed(2) };
  });
  const all = nums.reduce((s, n) => ({ lit: s.lit + n.lit, overN: s.overN + n.over * n.lit / 100, meanN: s.meanN + n.mean * n.lit }), { lit: 0, overN: 0, meanN: 0 });
  // the sheet: labels, grass, old over battle; upscaled (nearest) so the reviewer sees the real pixels
  const up = Math.max(1, Math.round(Number(q.get("up") ?? (scale < 0.3 ? 4 : 1))));
  const S = document.createElement("canvas"); S.width = a.width * up; S.height = (a.height * 2 + 70) * up + 40;
  const g = S.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = g.createPattern(grassTile(), "repeat")!; g.fillRect(0, 0, S.width, S.height);
  g.drawImage(a, 0, 30 * up, a.width * up, a.height * up);
  if (q.get("heat") === "1") { // diagnostics: |old - battle| x 4 instead of the battle row
    const A = a.getContext("2d")!.getImageData(0, 0, a.width, a.height), B = b.getContext("2d")!.getImageData(0, 0, b.width, b.height);
    for (let i = 0; i < A.data.length; i += 4) { const m = Math.max(...[0, 1, 2].map((k) => Math.abs(A.data[i + k] * A.data[i + 3] - B.data[i + k] * B.data[i + 3]) / 255)); B.data[i] = B.data[i + 1] = B.data[i + 2] = Math.min(255, m * 4); B.data[i + 3] = 255; }
    b.getContext("2d")!.putImageData(B, 0, 0);
  }
  g.drawImage(b, 0, (a.height + 60) * up, b.width * up, b.height * up);
  g.font = "600 14px sans-serif"; g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 3;
  const label = (s: string, x: number, y: number) => { g.strokeText(s, x, y); g.fillText(s, x, y); };
  label(`${CASTLE_ROSTER[kind].name}  zoom ${scale} px/unit${up > 1 ? ` (shown x${up})` : ""}  ${fight ? "attack" : "march"}  top: game LOD   bottom: battle LOD`, 8, 18);
  nums.forEach((n, i) => {
    const x = (100 + i * COL - COL / 2) * scale * up + 4;
    label(`L${n.lvl} ${n.side}`, x, (a.height + 50) * up);
    label(`${n.over}% >24  mean ${n.mean}`, x, S.height - 12);
  });
  return { png: S.toDataURL("image/png").split(",")[1], numbers: { kind, scale, fight, units: nums,
    total: { over: +((all.overN / Math.max(1, all.lit)) * 100).toFixed(2), mean: +(all.meanN / Math.max(1, all.lit)).toFixed(2) } },
    vatMB: { old: (old as any).hordes.get(kind).bytes / 1048576, battle: (neu as any).hordes.get(kind).bytes / 1048576 } };
}

/** Motion frames of one clip row from both LODs' own VAT bakes, side camera and game camera, old | battle. */
export async function motion(kind: string, q: URLSearchParams) {
  const row = Number(q.get("row") ?? 0), lvl = Number(q.get("lvl") ?? 4), nF = Number(q.get("frames") ?? 0);
  const spec = CASTLE_ROSTER[kind];
  const hs = [new VatHorde(kind, 4, CASTLE_ROSTER), new VatHorde(kind, 4, CASTLE_ROSTER)];
  // ?oldfps=1: the game LOD at the bake rates of before OW13c (gait 15, march 30) vs the battle LOD at today's (12)
  if (q.get("oldfps") === "1") hs[0].rates = (march) => [undefined, undefined, undefined, march ? 30 : undefined];
  await hs[0].load(modelUrl(spec.model)); await hs[1].load(battleUrl(spec.model));
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  const PX = 360;
  r.setSize(PX * 2, PX * 2);
  r.setClearColor("#6b7a52", 1);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 2;
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight("#fff1dc", 3); sun.position.set(-300, 900, 500);
  const front = new THREE.DirectionalLight("#ffffff", 1.5); front.position.set(0, 300, 900);
  scene.add(sun, front, new THREE.HemisphereLight("#eef4ff", "#8a7a5a", 2.6));
  const height = (spec.height ?? 80) * kindScale(kind, lvl), alt = (spec.altitude ?? 0) * kindScale(kind, lvl);
  const meshes = hs.map((h, i) => {
    const m = (h as any).mesh as THREE.InstancedMesh;
    scene.add(h.group);
    m.count = 1;
    const mat = new THREE.Matrix4().compose(new THREE.Vector3(0, alt, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), new THREE.Vector3().setScalar(height));
    m.setMatrixAt(0, mat); m.instanceMatrix.needsUpdate = true;
    const P = m.geometry.attributes.aPaint as THREE.InstancedBufferAttribute, col = new THREE.Color(SIDES[0]);
    P.setXYZW(0, col.r, col.g, col.b, unitTier(lvl)); P.needsUpdate = true;
    h.group.visible = false;
    return { m, A: m.geometry.attributes.aAnim as THREE.InstancedBufferAttribute, clip: (h as any).baked.clips[row], i };
  });
  const clip = meshes[0].clip;
  // ?atf=f1,...: the same as fractions of the clip (0.9,0.95,0,0.05: the loop seam)
  const at = q.get("at") ? q.get("at")!.split(",").map(Number) : q.get("atf") ? q.get("atf")!.split(",").map((f) => Number(f) * clip.duration) : null;
  // ?at=s1,s2,...: those clip times (seconds) only: the loop seam, the frames round a strike or a fall

  const n = at ? at.length : nF || Math.max(12, Math.round(clip.duration * 15));
  // (art-director review 2: feet and bodies were cut off: centred lower, 1.8 heights; fliers: the wingspan fits)
  const box = height * (alt > 0 ? 3.4 : 1.8), top = alt + height * 0.45;
  const side = new THREE.OrthographicCamera(-box / 2, box / 2, top + box / 2, top - box / 2, 1, 5000);
  side.position.set(0, top, 1500); side.lookAt(0, top, 0); side.updateProjectionMatrix();
  // the game camera: CastleUnits' (straight down the field's y, tilted): from above and the front
  const game = new THREE.OrthographicCamera(-box / 2, box / 2, box / 2, -box / 2, 1, 10000);
  game.position.set(0, 2000, 1200); game.lookAt(0, top * 0.5, 0); game.updateProjectionMatrix();
  const frames: string[] = [];
  for (let f = 0; f < n; f++) {
    const t = at ? Math.min(clip.duration, Math.max(0, at[f])) : clip.loop ? (clip.duration * f) / n : (clip.duration * f) / (n - 1);
    r.setScissorTest(false); r.autoClear = false; // (a clear under the last view's scissor clears that view only:
    r.clear();                                   //  the other views stacked their frames, art-director review 1)
    for (const { m, A, clip: cl, i } of meshes) {
      const fr = vatFrame(cl, t);
      A.setXYZW(0, fr, fr, 0, 1); A.needsUpdate = true;
      for (const [cam, vx, vy] of [[side, i * PX, PX], [game, i * PX, 0]] as const) {
        hs.forEach((h, k) => { h.group.visible = k === i; });
        r.setViewport(vx, vy, PX, PX); r.setScissor(vx, vy, PX, PX); r.setScissorTest(true);
        r.autoClear = false;
        r.render(scene, cam);
      }
    }
    frames.push(r.domElement.toDataURL("image/png").split(",")[1]);
  }
  return { frames, clip: { row, duration: clip.duration, frames: clip.frames, loop: clip.loop, n }, vat: hs.map((h) => h.bytes) };
}
