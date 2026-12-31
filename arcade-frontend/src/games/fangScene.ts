// Of Fire and Fang's 3D view (plan v1 step 4b): Fang Vale from the server's map (fangMap.json, hash-checked, N2),
// built from the Terrain page's pieces (art/fang*.ts: CC0 photo textures, instanced spruce/oak/birch with far LODs,
// palisade logs, torches) and the private-art characters (fang-vampire, red deer; heroes wait for fang-hero).
// One rig (cto L1): 1 directional light that IS the server's sun (fangSun: it moves dawn -> noon -> dusk, and its
// shadow camera follows the player), 1 hemisphere, exactly POOLED_LIGHTS point lights given to the torches nearest the
// player. Shadows (owner 2026-12-17: shadows the player can hide in): trees cast only from their crown proxies (fangCrowns,
// the server's caster model, cto SH2/SH7), palisades, buildings, rocks and the storehouse with their models; one fitted
// shadow camera (SH9) re-rendered only when it moves, the light turns or a caster changes. Vampires at night see through
// the night-vision grade pass (art 1.4b); their own vampire draws darker and cooler while hidden from humans.
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import mapData from "./fangMap.json";
import { pairOrder, pairStats } from "./fangShadowProbe";
import { TexCache, addNvFloor, setCrownFloor, shadeFloorAt, addPools, flameMaterial, groundMaterial, photoMaterial, poolPhase, torchShadows, triplanarMaterial, waterMaterial, type GroundPools } from "../art/fangMaterials";
import { Forest, NEAR_M, limb, treeKits, type TreeSpot } from "../art/fangTrees";
import { LIFT_K, PropCut, ROCK_MIN_M, RoofCut, batchCutMaterial, cutawayMaterial, cylOf } from "../art/fangCutaway";
import { applyOwnFloor, ownFloor, type OwnFloorU } from "./fangOwnFloor";
import { drapeFloors, mergeNest, nestCasts, nestSink, placeNest, roofPieces } from "./fangNestModels";
import { Arrivals, addLeave, enterStart, enterStep, leaveEnd, leaveStep, type Leaving } from "./fangLeave";
import { ActorPool, DyeCache } from "./fangActors";
import { BodyLists, FAR_BODY, FAR_HERO, Crowd, shadeFar, skinOf, type Dressed } from "./fangCrowd";
import { Shrinker } from "./fangShrinkLater";
import { CasterPick, castOnLayer, shadowOnly } from "./fangShadowCast";
import { color } from "../util";
import { KINDS, boulderGeometry, buildProxies, proxyMaterial, ROCK_LIFT, ROCK_RV, ROCK_SEED, rockProxy, type Crown } from "./fangCrowns";
import { nestParts, rand, rockGeometry, roughBox, torchParts } from "../art/fangLand";
import { nestPlaces, sleepFacing, type NestModel, type NestPlace } from "./fangNests";
import { HEMI_UNITS, POOLED_LIGHTS, SUN_UNITS, TORCH, poolLights } from "../art/fangLogic";
import { loadCharacter } from "../td/render/horde";
import { FangBeastView, beastOf } from "./fangBeastView";
import {
  CHUNKS, FALLBACK, HIDE, HUMANS, KIND, MODEL, modelsFor, guardClip, propBones, setWeapon, soldierClip, type Weapon, NV, POOL, SHADOW_HALF, SHADOW_MAP, ShadowGate, VAMPIRES, VAMP_FLOOR, chunkRanges, clipFor, heightFor, modelName, VAMPIRE_S3_MODEL,
  STATE, WORKING, CHOP_NONE, ChopClaims, chopStand, chopTrees, clipOrFallback, clipTf, CLIP_FROM, isBody, isDrained, isSinking, clipRate, strideRate, trackSpeed, dyeFor, groundAt, hideDarken, hideStep, modelUrl, shadowFrame, toScene, yawOf, type ChopTree, type HeightField, type Look, type UnitRow,
} from "./fangLogic";
import { VillageView } from "./fangBuildings";
import { buildScenery, sceneryMaterials, type SceneryRow } from "../art/fangScenery";
import { groundLayers } from "../art/fangGroundLayers";
import { FangBuildingKit, berryMaterials, buildingPools } from "../art/fangBuildings";
import { buildingRows, type BuildingRow } from "./fangVillage";
import { LightShadows, lightsKey, type Box } from "./fangLight";
import { POSE, REPAIR_NIGHT, WORK_CONTACT, WORK_NONE, newRest, placeStep, smithStand, type Rest, blowStep, mendClip, workBuilding, workStand } from "./fangRepair";
import { sunScene } from "./fangSun";
import { BURN_ANCHOR, SunBurnFx, addScorch, scorchStep, type ScorchU } from "../art/fangBurn";
import { BITE_GROUND, BODY, biteGround, biteMap, biteStain, drainProbe, drainedMaterial, neckStain, type DrainU } from "../art/fangBodies";
import { bodyGeometries, fedAt, makeBite, stepBite, type BodyBite } from "./fangBite";
import BITES from "../art/fangBiteStain.json";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { AnimFsm, smithWays } from "../art/animGraph";
import { BuildingCut, type CutBox } from "./fangBuildingCut";
import { deckAt, pickShift } from "./fangTowers";
import { animStep, deerGait, graphOf, isUrgent, playsOnce, viaGaps, wantOf, STEP } from "./fangAnim";
import { DragView, handAnchor, handBones, lieOffset, yawOfDir, type DragRec, type Hands } from "./fangDrag";

export const MAP = mapData as any;
const WORLD = MAP.world[0] as number;
const HF = MAP.height as HeightField;
export const ground = (x: number, y: number) => groundAt(HF, WORLD, x, y);
const FLOOR_XZ: [number, number] = [0, 0]; // floorAt's scratch pair
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A map point (x east, y north) at ground height + `up`, in scene axes. */
/** draw()'s scratch for toScene (A1: one pair, reused every actor every frame). */
const SCENE_XZ: [number, number] = [0, 0];
const at = (x: number, y: number, up = 0) => { const [sx, sz] = toScene(x, y); return v3(sx, ground(x, y) + up, sz); };

/** The ground chunks are also on this layer: the SH7 shadow-mask camera sees only them in its colour pass. */
export const MASK_LAYER = 5;
/** onScreen's scratch (A1: no allocation a sound). */
const SND = new THREE.Vector3();
const CORNERS = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;
/** The map box round the picture's four corners on the ground: 1 m to spare, and VIEW_SOUTH_M at the lower edge (the camera
 *  looks north). */
export const VIEW_SOUTH_M = 9;
export const viewBox = (p: readonly (readonly [number, number])[]): Box => {
  const x = p.map((q) => q[0]), y = p.map((q) => q[1]);
  return [Math.min(...x) - 1, Math.min(...y) - VIEW_SOUTH_M, Math.max(...x) + 1, Math.max(...y) + 1];
};
/** SH7 mask: pixels per grid cell in the readout, odd so a pixel centre sits on each cell centre (the server samples there). */
export const MASK_PX = 5;
/** Ground pool brightness vs the point light at its foot (human view): centre within the art brief's 0.40-0.65. */
export const GROUND_POOL_GAIN = 0.52;
/** The ground pools per view (step 11 task 1): gain (brightness 1 = GROUND_POOL_GAIN x a torch's foot), edge (firm 1 =
 *  night vision's poolBrightnessFirm) and white share in the tint. Night vision's gain lands its pools at 0.60-0.80 on
 *  screen through the grade (bench --pools --side 1). */
export const POOL_VIEW: Record<number, { gain: number; firm: number; white: number }> = {
  [HUMANS]: { gain: GROUND_POOL_GAIN, firm: 0, white: 0.3 },
  [VAMPIRES]: { gain: 0.9, firm: 1, white: 0.05 },
};

/** Follow camera: metres up and back (south) of the player, field of view. 18 m away at a 48.6 degree pitch (art 17
 *  step A: a 1.8 m hero stands 43-46 px tall in the 1280 x 486 play view at 1280 x 720; was 22.7 m). */
export const CAM = { up: 13.5, back: 11.9, fov: 42 };
/** UD-R2: the server sends townspeople inside a play view of this aspect (fang_maps.PLAY_VIEW_ASPECT); a wider one narrows
 *  its camera's angle to the same ground, down to MIN_FOV (aspect 3.66): past that the far sides show no townspeople. */
export const VIEW_ASPECT = 3.1, MIN_FOV = 36;
export const fovAt = (aspect: number): number =>
  aspect <= VIEW_ASPECT ? CAM.fov : Math.max(MIN_FOV, (Math.atan(Math.tan((CAM.fov * Math.PI) / 360) * (VIEW_ASPECT / aspect)) * 360) / Math.PI);
/** A brazier's flame height (its bowl at 1.1 m, art 5.3). */
export const BRAZIER_FLAME = 1.35;
const RAY = new THREE.Raycaster();
/** The burn layer's weight over the playing clip: three blends same-bone channels by weight, so 10 : 1 = the layer's ~91%
 *  (its clip has upper-body channels only: the legs keep the walk or run). */
const BURN_LAYER = 10;
const STAIN_UP = new THREE.Vector3(0, 0.1, 0);
const DRAG_FADE = 0.2; // F6 G3: drag <-> hold crossfade (s)
const LIE_BOX = new THREE.Box3(), LIE_C = new THREE.Vector3(), LIE_P = new THREE.Vector3(), LIE_Q = new THREE.Vector3();
const LIE_OUT = { dyaw: 0, ox: 0, oz: 0 };
const TO_SUN = new THREE.Vector3(); // cto FB3: the sun's direction (scratch)

/** The light rig, cto L1: one directional (the sun / moon), one hemisphere, exactly POOLED_LIGHTS point lights. */
export function makeRig() {
  const sun = new THREE.DirectionalLight("#ffffff", SUN_UNITS);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 400 });
  sun.shadow.camera.updateProjectionMatrix();
  const hemi = new THREE.HemisphereLight("#b8c4cf", "#4a4234", HEMI_UNITS * 0.45);
  const pool = Array.from({ length: POOLED_LIGHTS }, () => {
    const l = new THREE.PointLight(TORCH.color, 0, TORCH.range * 1.6, 2);
    l.castShadow = false; // shadows come from the sun only (one shadow map, L1)
    return l;
  });
  const group = new THREE.Group();
  group.add(sun, sun.target, hemi, ...pool);
  return { sun, hemi, pool, group };
}

/** Light count by type in a scene graph (the L1 test). */
export function lightCounts(root: THREE.Object3D) {
  const n = { directional: 0, hemisphere: 0, point: 0, other: 0 };
  root.traverse((o) => {
    const l = o as THREE.Light & { isDirectionalLight?: boolean; isHemisphereLight?: boolean; isPointLight?: boolean };
    if (!l.isLight) return;
    if (l.isDirectionalLight) n.directional++;
    else if (l.isHemisphereLight) n.hemisphere++;
    else if (l.isPointLight) n.point++;
    else n.other++;
  });
  return n;
}

/** Points the pooled lights at the lit torches nearest `focus` (scene coords); unused ones go dark, never removed. */
export function aimPool(pool: THREE.PointLight[], torches: THREE.Vector3[], on: boolean, focus: THREE.Vector3, now: number, side = HUMANS) {
  const ps = POOL[side] ?? POOL[HUMANS]; // the vampire view's pools have a firmer edge (art 1.4b)
  const pick = on ? poolLights(torches.map((t) => [t.x, t.y, t.z] as [number, number, number]), [focus.x, focus.y, focus.z]) : pool.map(() => -1);
  pool.forEach((l, i) => {
    const k = pick[i];
    if (k < 0) { l.intensity = 0; return; }
    l.position.copy(torches[k]);
    l.distance = TORCH.range * ps.reach; l.decay = ps.decay;
    const f = Math.sin(now * 0.011 + k) * 0.5 + Math.sin(now * 0.023 + k * 2) * 0.3 + Math.sin(now * 0.0047) * 0.2;
    l.intensity = TORCH.intensity * ps.gain * (1 + TORCH.flicker * f);
  });
}

/**
 * A dressed quarry block: a rough box with a broken top edge, chisel striations across its faces (rows of shallow
 * grooves, cut by hand) and a few chipped corners, so it reads as quarried stone, not a boulder (art director 4b).
 */
export function chiselBlock(w: number, h: number, d: number, seed: number): THREE.BufferGeometry {
  const g = roughBox(w, h, d, seed, 0.06, 0.22 * h);
  const p = g.attributes.position as THREE.BufferAttribute;
  const r = rand(seed);
  const chips = Array.from({ length: 3 }, () => v3((r() - 0.5) * w, h * (0.2 + r() * 0.3), (r() - 0.5) * d));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const side = Math.max(Math.abs(x) / (w / 2), Math.abs(z) / (d / 2));
    if (side > 0.92) { // a vertical face: grooves every ~11 cm, 1.5 cm deep, slightly slanted like a pitching chisel
      const g1 = Math.abs(Math.sin((y + 0.15 * (x + z)) * 28)) ** 6 * 0.015;
      const k = 1 - g1 / Math.max(0.2, Math.hypot(x, z));
      p.setXYZ(i, x * k, y, z * k);
    }
    for (const c of chips) { // a knocked-off corner: pushed in toward the centre near the chip
      const dd = Math.hypot(x - c.x * 1.6, y - c.y, z - c.z * 1.6);
      if (dd < 0.35) p.setXYZ(i, p.getX(i) * (0.9 + dd * 0.28), p.getY(i) - (0.35 - dd) * 0.2, p.getZ(i) * (0.9 + dd * 0.28));
    }
  }
  g.computeVertexNormals();
  return g;
}

/** A felling axe, bigger than life (x1.7) so it reads from the game camera: ash handle, dark forged head, bright edge. */
export function axeParts(): { handle: THREE.BufferGeometry; head: THREE.BufferGeometry; edge: THREE.BufferGeometry } {
  const S = 1.7;
  const handle = limb(v3(0, 0, 0), v3(0, 0.9 * S, 0), 0.03 * S, 0.026 * S, 6, 1.0);
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.05); shape.lineTo(0.12, -0.07); shape.quadraticCurveTo(0.25, -0.13, 0.27, -0.16);
  shape.lineTo(0.27, 0.12); shape.quadraticCurveTo(0.22, 0.08, 0.12, 0.06); shape.lineTo(0, 0.05); shape.lineTo(0, -0.05);
  const head = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }).translate(0, 0, -0.025).scale(S, S, S).translate(0, 0.82 * S, 0);
  const edge = new THREE.BoxGeometry(0.03, 0.29, 0.056).translate(0.27, -0.02, 0).scale(S, S, S).translate(0, 0.82 * S, 0);
  return { handle, head, edge };
}

const SIZE = new THREE.Vector2();
const CHOP_OUT = { x: 0, y: 0, a: 0 }; // F4: chopStand's scratch (no allocation a frame)
const isTownsfolk = (kind: number) => kind === KIND.villager || kind === KIND.soldier;
const CHOP_CLAIMS = new ChopClaims(); // F4: this frame's chop stands (one chopper per side of a trunk)

/** RP: workStand's scratch, and the via state after a tearing (tear-end: only once the bar has given way). */
const WORK_OUT = { x: 0, y: 0, a: 0 };
/** CR: who is drawn by fangCrowd's lists. */
const CROWD_MODELS: ReadonlySet<string> = new Set([MODEL[KIND.hero], MODEL[KIND.villager], MODEL[KIND.soldier], "fang-worker-girl"]);
const TEAR_END = graphOf(KIND.vampire).names.indexOf("tear~idle");

interface Actor {
  /** cto FB3: casting now (undefined: as loaded, casting) and its meshes (collected at the first pick) */
  cast?: boolean; casters?: THREE.Mesh[];
  root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationClip>; clip: string; kind: number; seen: number;
  /** the row's code last seen (N17: a soldier's weapon), his weapon and his cached prop bones (F2b; null: none) */
  code: number; w?: Weapon; props: ReturnType<typeof propBones>;
  /** frame time (ms) of his last ATTACKING row (the sword guard between slashes: guardClip) */
  atk: number;
  /** AS4: the unit's animation state machine (its kind's graph), the via states its model lacks (a plain fade), the
   *  deer's gait by speed */
  fsm: AnimFsm; gaps: Uint8Array; gait: string;
  model: string; x: number; z: number; mats: THREE.Material[]; hide: number; uHide: HideU | null; dye: string;
  /** art 17 B: this is the local player's own unit and wears the own-unit light floor (fangOwnFloor) */
  own?: boolean;
  /** F4: the chopper's draw offset from its server spot to its stand at a trunk (game metres, eased) */
  ox: number; oy: number;
  /** RP: the building it mends or tears at (chosen again when its heading or the rows change), when it last worked and
   *  when its building gave way (ms), and the repair clip's time last frame (the blows) */
  work?: { b: BuildingRow | null; a: number; v: number; at: number; torn: number; clipT: number; on?: string; rest: Rest };
  /** the clip actually playing (a fallback when the model lacks the asked one); the drawn position last frame and the
   *  smoothed drawn speed (m/s), which sets a moving clip's rate (strideRate) */
  have: string; px: number; py: number; spd: number;
  /** vampires (art 6.2): the skin's scorch uniform on its own material copies, the smoke anchors, the burn layer */
  /** bodies (art 6.3): drained copies swapped in once compiled, the neck stain, how far it has sunk under a hide */
  body?: { u: DrainU; stain: THREE.Mesh; neck: THREE.Object3D; sunk: number; depth: number; swapped: boolean; bite: BodyBite | null };
  burn?: { u: ScorchU; anchors: THREE.Object3D[]; pts: THREE.Vector3[]; layer: THREE.AnimationAction | null; on: boolean };
  /** F6: a vampire's hand-anchor bones (null: none; undefined: not looked up yet) */
  hands?: Hands | null;
  /** CR: which of its props are drawn (fangCrowd); absent: its whole mesh */
  dressed?: Dressed; lying?: boolean;
  /** UD1: on its way out: its row is gone (fangLeave) */
  leave?: Leaving;
  /** F6 G6: a body let go from a drag lies where its dragged pose lay: turned dyaw and moved (ox, oy game metres)
   *  while its row stays at (x, y) */
  lie?: { dyaw: number; ox: number; oy: number; x: number; y: number };
}
/** What the frame knows about the viewer: side, own unit, hidden from humans (server), the speed's time factor. */
export interface Viewer { side: number; uid?: number; hidden?: boolean; timeFactor?: number;
  /** vampires in the sun: uid -> seconds in the sun (fangLogic.burning(view.sun)); absent = in shade (art 6.2) */
  burn?: Map<number, number>;
  /** the camera follows this unit (false: it is on a creature you steer): only then do buildings before it fade (VS-R32) */
  follows?: boolean }

/** The night-vision grade (art 1.4b) as a full-screen pass after tone mapping: fangLogic.nvGrade's maths. */
export const GRADE_FRAG = `
uniform sampler2D tFrame; uniform float uK; uniform vec3 uTint; uniform float uSat; uniform float uVig;
uniform vec2 uWarmLum; uniform vec2 uWarmHue; varying vec2 vUv;
float hueOf(vec3 c) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn;
  if (d <= 1e-6) return 0.0;
  float h = mx == c.r ? mod((c.g - c.b) / d, 6.0) : mx == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0;
  return mod(h * 60.0 + 360.0, 360.0);
}
void main() {
  vec4 src = texture2D(tFrame, vUv);
  gl_FragColor = vec4(src.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 c = gl_FragColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float mx = max(c.r, max(c.g, c.b)), sat0 = mx > 0.0 ? (mx - min(c.r, min(c.g, c.b))) / mx : 0.0;
  float h = hueOf(c);
  float keep = smoothstep(uWarmHue.x - 8.0, uWarmHue.x, h) * (1.0 - smoothstep(uWarmHue.y, uWarmHue.y + 8.0, h))
             * smoothstep(uWarmLum.x, uWarmLum.y, l) * smoothstep(0.25, 0.45, sat0);
  float sat = 1.0 - (1.0 - uSat) * uK * (1.0 - keep);
  vec3 g = (vec3(l) + (c - vec3(l)) * sat) * (vec3(1.0) + (uTint - vec3(1.0)) * uK * (1.0 - keep));
  float l2 = dot(g, vec3(0.2126, 0.7152, 0.0722));
  g *= l2 > 0.0 ? l / l2 : 1.0;
  vec2 q = vUv - 0.5;
  g *= 1.0 - uVig * uK * smoothstep(0.2, 0.5, dot(q, q));
  gl_FragColor = vec4(g, 1.0);
}`;

/** The hidden look on a vampire's materials (art 1.4b, 5.6): albedo saturation x HIDE.sat, luminance x uDark (HIDE.lum
 *  unless that sinks it into the shade: fangLogic.hideDarken), cooler, and a faint cool moon-rim at grazing angles
 *  (#c9d6ff, <= VAMP_FLOOR.rim on screen: uRim is that over the exposure; not a glow, nothing past the mesh). */
const RIM = new THREE.Color(VAMP_FLOOR.rimColor);
const RIM_LUM = 0.2126 * RIM.r + 0.7152 * RIM.g + 0.0722 * RIM.b; // three keeps Color linear
type HideU = { uHide: { value: number }; uDark: { value: number }; uRim: { value: number } };
function hideMaterial(m: THREE.Material, u: HideU): THREE.Material {
  const t = m.clone(), prev = m.onBeforeCompile.bind(m); // keeps the material's own patches (sun scorch, torch pools)
  t.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uHide; uniform float uDark; uniform float uRim;")
      // after the colour patches (scorch, night vision's albedo floor), so the hidden look darkens the lifted cloth too
      .replace("#include <color_fragment>", `#include <color_fragment>
  { float hl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    diffuseColor.rgb = (vec3(hl) + (diffuseColor.rgb - vec3(hl)) * (1.0 - ${(1 - HIDE.sat).toFixed(2)} * uHide)) * (1.0 - (1.0 - uDark) * uHide);
    diffuseColor.rgb *= vec3(1.0 - 0.08 * uHide, 1.0, 1.0 + 0.08 * uHide); }`)
      .replace("#include <opaque_fragment>", `{ float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
    outgoingLight += vec3(${(RIM.r / RIM_LUM).toFixed(3)}, ${(RIM.g / RIM_LUM).toFixed(3)}, ${(RIM.b / RIM_LUM).toFixed(3)}) * uRim * fr * uHide; }
#include <opaque_fragment>`);
  };
  t.customProgramCacheKey = () => `fang-hide-${m.name}-${m.customProgramCacheKey?.() ?? ""}`;
  return t;
}
/** Puts `one(material)` on every mesh under `root`, once for each material; the new ones go into `made`. */
function wear(root: THREE.Object3D, one: (m: THREE.Material) => THREE.Material, made: THREE.Material[]) {
  const done = new Map<THREE.Material, THREE.Material>();
  const put = (x: THREE.Material) => { let t = done.get(x); if (!t) { t = one(x); done.set(x, t); made.push(t); } return t; };
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map(put) : put(m.material); });
}
type Model = { model: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; unit: number; lists: BodyLists | null };

export class FangScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(CAM.fov, 1, 0.5, 700);
  readonly rig = makeRig();
  /** "loading" until the textures are in and the far trees are baked (the HUD status line says so; held messages). */
  status: "loading" | "ready" = "loading";
  private tex = new TexCache();
  private owned: { dispose(): void }[] = [];
  private forest: Forest | null = null;
  /** Tall props that fade between the camera and your hero (art 13.10). */
  readonly propCut = new PropCut();
  /** Nest roofs and overhangs that fade over your hero in or under a nest (feedback 6517f251). */
  readonly roofCut = new RoofCut();
  private trees: ReturnType<typeof treeKits>;
  private fog = new THREE.Fog("#9aa3a3", 90, 300);
  private bg = new THREE.Color();
  private look = v3(MAP.village.x, 0, -MAP.village.y); // the village until the first snapshot (step 5 map)
  private flame = flameMaterial();
  /** vampires' sun burn smoke + embers (art 6.2): one pooled points draw, no light */
  private burnFx = new SunBurnFx();
  private water = waterMaterial();
  private torchGroup = new THREE.Group();
  private buildGroup = new THREE.Group();
  readonly village: VillageView;
  private kit: FangBuildingKit;
  /** Night vision's albedo floor on every vampire's materials (fangMaterials.addNvFloor): the grade's strength. */
  readonly nvLift = { uNvLift: { value: 0 } };
  /** art 17 B: the own-unit light floor's factor on its sky light (fangOwnFloor.ownFloor), this frame's key. */
  readonly ownU: OwnFloorU = { uOwnFloor: { value: 1 } };
  torches: THREE.Vector3[] = [];
  torchR: number[] = []; // each lit light's server radius R (torch 10, brazier 18): the ground pool ends there
  private lit: number[][] = []; // the lit lights' own rows, map metres, in the order of `torches`
  /** LS: buildings in the way of torchlight, from this page's own static. */
  readonly cuts = new LightShadows();
  /** Does this page draw a torch shadow at (x, y), map metres? */
  shadowAt(x: number, y: number): boolean { return this.cuts.hides(x, y); }
  private cutRows: BuildingRow[] = []; // the buildings it is made of
  private cutKey: string | null = null; // null: none yet, so the first static's shadows come at once
  private cutNews = false;
  private groundMat: THREE.MeshStandardMaterial | null = null;
  private models = new Map<string, Model | "loading" | "missing">();
  private chopAt: ChopTree[] = chopTrees(MAP.trees, (MAP.crowns as Crown[]).map((c) => KINDS[c[0]]), MAP.resources); // F4
  private arrivals = new Arrivals(); // UD1: which townspeople fade in this frame
  private actors = new ActorPool<Actor>(); // R4: made once per unit, hidden out of sight, never re-cloned
  private dyeCache = new DyeCache(); // A1: one dyed material set per colour, shared
  private proxies: ReturnType<typeof buildProxies>;
  private gate = new ShadowGate();
  /** cto FB3: which actors cast (CasterPick), with its scratch lists (no allocation a frame) */
  private castPick = new CasterPick();
  private castList: Actor[] = [];
  private castPos: number[] = [];
  private castOn: boolean[] = [];
  private casters = 0; // bumps when a shadow caster changes (buildings, actors moving)
  private dyes = new Map<number, string>(); // hero uid -> player colour
  private gradeRT: THREE.WebGLRenderTarget | null = null;
  private gradeMat = new THREE.ShaderMaterial({
    uniforms: { tFrame: { value: null }, uK: { value: 0 }, uTint: { value: new THREE.Vector3(...NV.tint) }, uSat: { value: NV.saturation },
      uVig: { value: NV.vignette }, uWarmLum: { value: new THREE.Vector2(...NV.warmLum) }, uWarmHue: { value: new THREE.Vector2(...NV.warmHue) } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: GRADE_FRAG, depthTest: false, depthWrite: false,
  });
  private gradeScene = new THREE.Scene();
  private gradeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private frameNo = 0;
  private disposed = false;
  /** F6: the view's drags ([vampire uid, body uid, speed m/s x 10]; fang.ts sets it from each view's "dr") */
  drags: readonly number[][] = [];
  /** F6: the dragged bodies (the victims' drag poses at the vampires' hands; G1-G6) */
  readonly drag = new DragView(ground, (url) => new GLTFLoader().loadAsync(url).then((g) => g.scene),
    (o) => this.prebuild(o), () => this.biteTex(), (m) => this.pooled(m));

  /** `m` with the pools' torchlight in place of the 4 point lights', which know no building's shadow (LS-R13: else it glows in one). */
  private pooled<M extends THREE.Material | THREE.Material[]>(m: M): M {
    const pools = this.groundMat?.userData.pools as GroundPools | undefined;
    if (pools) for (const x of [m].flat() as THREE.Material[]) addPools(x, pools);
    return m;
  }

  /** Texture files asked for and still loading (art 20: the bench and the load film wait for pending 0). */
  texState() { return { asked: this.tex.size, pending: this.tex.pending }; }
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // SH9: re-rendered only when needed (ShadowGate)
    this.renderer.info.autoReset = false; // B1 counts the whole frame: shadow pass (when it runs), scene, grade pass
    this.gradeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.gradeMat));
    this.scene.fog = this.fog;
    this.scene.add(this.rig.group, this.torchGroup, this.buildGroup, this.burnFx.points);
    this.owned.push(this.burnFx);
    this.buildGround();
    this.buildRiver();
    this.buildRocks();
    this.buildScenery();
    this.buildNests();
    this.buildResources();
    this.kit = new FangBuildingKit(this.tex);
    const pools = this.groundMat?.userData.pools as GroundPools | undefined;
    if (pools) buildingPools(this.kit.mats, pools); // art brief 15 fix 3: torchlight on walls, doors and roofs
    for (const [k, m] of Object.entries(this.kit.mats)) if (k !== "flame") batchCutMaterial(m); // VS-R28: after the roof's and the pools' own shader changes
    this.village = new VillageView(this.kit, ground, berryMaterials(this.tex, true), (m) => this.pooled(m));
    this.scene.add(this.village.group);
    const crowns = MAP.crowns as Crown[];
    const treeAt = (i: number): [number, number, number] => { const [x, y] = MAP.trees[i]; const [sx, sz] = toScene(x, y); return [sx, ground(x, y), sz]; };
    this.proxies = buildProxies(crowns, treeAt); // the trees' only shadow casters (SH2/SH7)
    this.scene.add(shadowOnly(this.proxies.group)); // cto FB2: drawn in the shadow pass only
    castOnLayer(this.scene, this.rig.sun);
    this.trees = treeKits(this.renderer, this.tex);
    this.trees.baked.then(() => {
      if (this.disposed) return;
      const spots: TreeSpot[] = (MAP.trees as [number, number, number][]).map(([x, y, s], i) => {
        const [sx, sz] = toScene(x, y);
        return { kind: KINDS[crowns[i][0]], x: sx, y: ground(x, y) - 0.2, z: sz, scale: s, rot: (x * 7.3 + y * 3.1) % 6.28 };
      });
      this.forest = new Forest(this.trees.kits, spots, NEAR_M); // cto FB1: full trees only in view and within 35 m
      this.forest.group.traverse((o) => { o.castShadow = false; }); // the visible trees cast nothing: their proxies do (SH7)
      this.scene.add(this.forest.group);
      this.casters++;
      this.status = "ready";
    });
    this.loadModels(false);
    this.scene.add(this.beasts.group, this.drag.group);
  }

  /** The match's models (modelsFor): the base set at start; the S3 vampire once the static says the wings are on (cto
   *  WC1). Loads each name once. */
  loadModels(wings: boolean) { for (const name of modelsFor(wings)) this.loadModel(name); }
  /** AS6 round 3 (bench harness): one unit's FSM state, clip, action time, rate and weight every frame. */
  private logUid = -1;
  private animLog: (string | number)[][] = [];
  logAnim(uid: number) { this.logUid = uid; this.animLog = []; return this.animLog; }
  private logFrame(a: Actor, now: number) {
    const cur = a.have ? a.mixer.existingAction(a.clips.get(a.have)!) : null;
    this.animLog.push([Math.round(now), a.fsm.g.names[a.fsm.s], a.clip, a.have, cur ? +cur.time.toFixed(3) : -1,
      cur ? +cur.timeScale.toFixed(3) : -1, cur ? +cur.getEffectiveWeight().toFixed(2) : -1, a.model, a.gaps[a.fsm.s], +a.root.rotation.y.toFixed(3), +a.x.toFixed(3), +a.z.toFixed(3)]);
    if (this.animLog.length > 3000) this.animLog.shift();
  }

  /** Each requested model's state (the bench harness, WC3: did the S3 vampire load?). */
  modelStates(): Record<string, "loading" | "missing" | "ready"> {
    return Object.fromEntries([...this.models].map(([k, m]) => [k, typeof m === "string" ? m : "ready"]));
  }

  private keep<T extends THREE.Object3D>(o: T, cast = true, parent: THREE.Object3D = this.scene): T {
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = cast; m.receiveShadow = true;
      this.owned.push(m.geometry);
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => this.owned.push(x));
    });
    parent.add(o);
    return o;
  }

  // ------------------------------------------------------------------------------------------------ the land
  /** The heightfield in CHUNKS x CHUNKS meshes; meadow / forest floor / mud weights from the map's zones and water. */
  private buildGround() {
    const layers = groundLayers(MAP, ground); // brief 13.2: the path and gravel layers from the map's data
    this.owned.push(layers.tex);
    const mat = groundMaterial(this.tex, layers);
    this.groundMat = mat;
    torchShadows(mat.userData.pools, true); this.cuts.bind(mat.userData.pools); this.owned.push(this.cuts); // before anything with the pools compiles
    const n = HF.n, sp = WORLD / (n - 1);
    const river = (MAP.water as any[])[0];
    const nearRiver = (x: number, y: number) => {
      let best = 1e9;
      const pts = river.pts as [number, number][];
      for (let i = 1; i < pts.length; i++) best = Math.min(best, segDist(x, y, pts[i - 1], pts[i]));
      return best;
    };
    const clearing = (MAP.zones as any[]).filter((z) => z.kind === "clearing" || z.kind === "quarry");
    for (const [i0, j0, i1, j1] of chunkRanges(n)) {
      const w = i1 - i0, h = j1 - j0;
      const pos = new Float32Array((w + 1) * (h + 1) * 3), mix = new Float32Array((w + 1) * (h + 1) * 3);
      let k = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++, k++) {
        const x = i * sp, y = j * sp, [sx, sz] = toScene(x, y);
        pos.set([sx, HF.data[j * n + i] * HF.step, sz], k * 3);
        const dr = nearRiver(x, y) - river.width / 2;
        const mud = Math.max(0, Math.min(1, 1 - dr / 6));
        const open = Math.max(0, ...clearing.map((z) => Math.min(1, (z.r - Math.hypot(x - z.x, y - z.y)) / 8 + 0.5)));
        mix.set([open * (1 - mud), (1 - open) * (1 - mud), mud], k * 3);
      }
      const idx: number[] = [];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const a = j * (w + 1) + i, b = a + 1, c = a + w + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("aMix", new THREE.BufferAttribute(mix, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      this.keep(new THREE.Mesh(g, mat), false).layers.enable(MASK_LAYER);
    }
    void CHUNKS;
  }

  /** The river: a ribbon along the map's line at its width, dark water with flowing ripples (no shadow cast). */
  private buildRiver() {
    const r = (MAP.water as any[])[0];
    const pts = r.pts as [number, number][], half = r.width / 2 + 1.5;
    const pos: number[] = [], col: number[] = [], uv: number[] = [], flow: number[] = [], idx: number[] = [];
    const deep = new THREE.Color("#1e2a2c"), shallow = new THREE.Color("#3f4a44");
    let along = 0;
    const level = Math.min(...pts.map(([x, y]) => ground(x, y))) + 0.9;
    pts.forEach(([x, y], i) => {
      const [nx, ny] = pts[Math.min(i + 1, pts.length - 1)], [px, py] = pts[Math.max(i - 1, 0)];
      const dx = nx - px, dy = ny - py, L = Math.hypot(dx, dy) || 1;
      if (i > 0) along += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
      for (const s of [-1, 0, 1]) {
        const mx = x - (dy / L) * half * s, my = y + (dx / L) * half * s;
        const [sx, sz] = toScene(mx, my);
        pos.push(sx, level, sz);
        const c = s === 0 ? deep : shallow;
        col.push(c.r, c.g, c.b);
        uv.push(s * half, along);
        const [fx, fz] = toScene(dx / L, dy / L);
        flow.push(fx, fz);
      }
      if (i > 0) { const b = (i - 1) * 3; for (const [p, q] of [[0, 1], [1, 2]]) idx.push(b + p, b + q, b + 3 + p, b + q, b + 3 + q, b + 3 + p); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("aFlow", new THREE.Float32BufferAttribute(flow, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.keep(new THREE.Mesh(g, this.water), false);
  }

  /** The map's occluders: rocks as lumpy mossy boulders, ruins as broken crypt masonry (both cast shadows). */
  private buildRocks() {
    const rock = triplanarMaterial(this.tex, "rock_diff.jpg", "rock_nor.jpg", 3.0, { topMoss: 0.6, key: "rock" });
    const crypt = triplanarMaterial(this.tex, "crypt_diff.jpg", "crypt_nor.jpg", 2.0, { key: "crypt" });
    const rocks: THREE.BufferGeometry[] = [], ruins: THREE.BufferGeometry[] = [];
    (MAP.occluders as any[]).forEach((o, i) => {
      const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2, w = o.x1 - o.x0, d = o.y1 - o.y0;
      const p = at(cx, cy);
      if (o.kind === "nest" || o.kind === "root") return; // the nest model stands there (buildNests), step 6b
      if (o.kind === "rock") {
        const g = rockGeometry(ROCK_SEED + i, 3).scale(w / 2, o.h * ROCK_RV, d / 2).translate(p.x, p.y + o.h * ROCK_LIFT, p.z);
        rocks.push(g);
      } else {
        ruins.push(roughBox(w, o.h, d, 61 + i, 0.12, o.h * 0.35).translate(p.x, p.y + o.h / 2 - 0.2, p.z));
      }
    });
    // SH7: the lumpy rock and broken ruin don't fill the server's box, so they cast nothing; a hidden box per occluder
    // (the server's: footprint, ground at its centre, h up; colorWrite/depthWrite off like the crown proxies) does
    // tall rocks and ruins between the camera and your hero fade (art 13.10); none of these casts, so the shade stays
    for (const [list, mat] of [[rocks, cutawayMaterial(rock)], [ruins, cutawayMaterial(crypt)]] as const) {
      if (!list.length) continue;
      const merged = mergeGeometries(list)!;
      this.propCut.addMerged(list, merged, list.map((g) => cylOf(g)), list === rocks ? ROCK_MIN_M : undefined); // rocks at any height (art 17 B)
      this.keep(new THREE.Mesh(merged, mat), false);
    }
    rocks.concat(ruins).forEach((g) => g.dispose());
    // boulders cast from their fitted smooth ellipsoid (fang_crowns.rock_proxy, BOULDER), ruins from their box: the
    // same casters as the server's shade (art 1.4c, art-director 6a; live 6a: no faceted corners)
    const ball = boulderGeometry(); // non-indexed, like the boxes
    // a root hollow's ellipsoids (kind "root", model "deepwood") are the model's own fit: the model casts there itself
    // (buildNests); the Hollow's (model "hollow") are its lumpy rocks' fitted ellipsoids: they cast here, the rocks don't
    const boxes = (MAP.occluders as any[]).flatMap((o, i) => o.kind === "root" && o.model !== "hollow" ? [] : [[o, i] as const]).map(([o, i]) => {
      if (o.kind === "root") {
        const [sx, sz] = toScene((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2);
        return ball.clone().scale((o.x1 - o.x0) / 2, (o.h - o.z0) / 2, (o.y1 - o.y0) / 2).translate(sx, ground(o.at[0], o.at[1]) + (o.z0 + o.h) / 2, sz);
      }
      if (o.kind === "rock") {
        const [cx, cy, cz, rx, ry, rz] = rockProxy(i, o, ground((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2));
        const [sx, sz] = toScene(cx, cy);
        return ball.clone().scale(rx, rz, ry).translate(sx, cz, sz); // non-indexed, like the box below
      }
      const [sx, sz] = toScene((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2);
      const b = new THREE.BoxGeometry(o.x1 - o.x0, o.h, o.y1 - o.y0).translate(sx, ground((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2) + o.h / 2, sz);
      return b.toNonIndexed();
    });
    ball.dispose();
    if (boxes.length) {
      const px = new THREE.Mesh(mergeGeometries(boxes)!, proxyMaterial());
      px.name = "occluder-proxy";
      this.keep(shadowOnly(px), true); // cto FB2: drawn in the shadow pass only
      px.receiveShadow = false;
      boxes.forEach((g) => g.dispose());
    }
  }

  /** The map's scenery rows (art brief 13, cto FS1-FS3): one merged mesh per kit material, none casting; the tall
   *  boulders and wall stubs cast from hidden casters (the server's shade shapes, FM5). Nothing is scattered here. */
  sceneryTris = 0;
  private buildScenery() {
    const rows = (MAP.scenery ?? []) as SceneryRow[];
    if (!rows.length) return;
    const caster = proxyMaterial();
    const s = buildScenery(rows, ground, sceneryMaterials(this.tex), caster, this.propCut);
    this.sceneryTris = s.tris;
    for (const m of s.meshes) {
      const cast = m.castShadow;
      this.keep(m, cast); m.receiveShadow = !cast;
      if (m.material === caster) shadowOnly(m); // cto FB2: the hidden casters are drawn in the shadow pass only
    }
  }

  /** The nest models (art 6.5: the Terrain page's 4a pieces, fangLand nestParts on flat ground) at the map's nest
   *  spots, each turned so its mouth faces out (fangNests) and placed so the server's spot is the sleeper's place deep
   *  in the mouth. They cast and receive the scene's shadows (the sleeper lies in drawn shade: the server's roofed
   *  cover rule there, plus the nest boxes, fangNests.nestOccluders); one model is built per kind and shared. */
  readonly nests: NestPlace[] = nestPlaces();
  private buildNests() {
    const built = new Map<NestModel, { group: THREE.Group; shape: ReturnType<typeof nestParts> }>();
    const model = (kind: NestModel) => {
      let b = built.get(kind);
      if (!b) {
        const group = new THREE.Group();
        const sink = nestSink(group, () => triplanarMaterial(this.tex, "rock_diff.jpg", "rock_nor.jpg", 3.0, { topMoss: 0.6, key: "rock" })); // roofs cut (6517f251)
        const shape = nestParts(kind, this.tex, sink, rand(kind.length * 31 + 7), true);
        mergeNest(group, (m) => nestCasts(kind, m)); // cto FB4: drawn parts per material, one hidden caster
        b = { group, shape };
        built.set(kind, b);
      }
      return b;
    };
    const root = new THREE.Group();
    root.name = "nests";
    for (const p of this.nests) {
      const { group, shape } = model(p.model);
      const g = built.get(p.model)!.group.parent ? group.clone() : group; // the first spot takes the built one
      placeNest(g, p, shape, ground(p.x, p.y));
      root.add(g);
      // its roof and overhangs fade over your hero inside (6517f251); a clone gets its own roof geometry copies
      const made: THREE.BufferGeometry[] = [];
      drapeFloors(g, ground, g !== group, made); // section 18: the cave floor follows the ground (no terrain steps through it)
      this.roofCut.addNest(roofPieces(g, g !== group, made), g.position.y);
      this.owned.push(...made);
    }
    // what casts (nestCasts: art 6.5's rock, walls and roof) casts from each model's hidden caster (mergeNest, FB4);
    // the drawn parts cast nothing
    this.keep(root, true); // clones share geometry and materials: kept once each by Set below
    root.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = !!m.userData.caster; m.receiveShadow = !m.userData.caster; } });
    // art 16: the nests are lit like the ground (pools, and the lift inside a nest whose roof is cut)
    const pools = this.groundMat?.userData.pools as GroundPools | undefined;
    if (pools) root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && !me.userData.caster) addPools(me.material as THREE.Material, pools); });
    this.owned = [...new Set(this.owned)];
  }

  /** Wood nodes (log pile, chopping block, a big readable axe), the quarry (chiselled blocks, broken edges, loose
   *  stone), berry bushes: the village's resource spots. */
  private buildResources() {
    const bark = photoMaterial(this.tex, "pine_bark_diff.jpg", "pine_bark_nor.jpg");
    const cut = photoMaterial(this.tex, "planks_diff.jpg", null, { tint: "#d9b98c" });
    const ash = photoMaterial(this.tex, "planks_diff.jpg", null, { tint: "#e0c49a" });
    const iron = new THREE.MeshStandardMaterial({ color: "#4a4c51", metalness: 0.75, roughness: 0.4 });
    const steel = new THREE.MeshStandardMaterial({ color: "#d4d7dc", metalness: 0.9, roughness: 0.2, emissive: "#3a3c40" });
    const quarry = triplanarMaterial(this.tex, "quarry_diff.jpg", "quarry_nor.jpg", 1.8, { key: "quarry" });
    const axe = axeParts();
    const logs: THREE.BufferGeometry[] = [], ends: THREE.BufferGeometry[] = [], hs: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = [], edges: THREE.BufferGeometry[] = [];
    const blocks: THREE.BufferGeometry[] = [];
    const rot = new THREE.Matrix4();
    for (const res of MAP.resources as any[]) {
      const c = at(res.x, res.y);
      if (res.kind === "wood") {
        for (const [row, n] of [[0, 3], [1, 2], [2, 1]] as const) for (let i = 0; i < n; i++) {
          const rr = 0.22, x = c.x - 2 + (i - (n - 1) / 2) * 0.46, y = c.y + rr + row * 0.4;
          logs.push(limb(v3(x, y, c.z - 1.8), v3(x, y, c.z + 1.8), rr, rr * 0.95, 8, 2.0));
          for (const s of [-1, 1]) ends.push(new THREE.CircleGeometry(rr, 8).rotateY(s < 0 ? Math.PI : 0).translate(x, y, c.z + s * 1.8));
        }
        const bx = c.x + 1.6, bz = c.z + 0.6, top = c.y + 0.7;
        logs.push(limb(v3(bx, c.y - 0.3, bz), v3(bx, top, bz), 0.45, 0.4, 10, 2.0));
        ends.push(new THREE.CircleGeometry(0.4, 10).rotateX(-Math.PI / 2).translate(bx, top, bz));
        rot.makeRotationZ(-0.55).premultiply(new THREE.Matrix4().makeTranslation(bx + 0.1, top - 0.05, bz));
        hs.push(axe.handle.clone().applyMatrix4(rot)); heads.push(axe.head.clone().applyMatrix4(rot)); edges.push(axe.edge.clone().applyMatrix4(rot));
      } else if (res.kind === "stone") {
        const r = rand(17);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + r(), d = 2 + r() * (res.r - 1);
          const w = 1.2 + r() * 1.4, h = 0.8 + r() * 1.6, dd = 1 + r() * 1.2;
          const p = at(res.x + Math.cos(a) * d, res.y + Math.sin(a) * d);
          blocks.push(chiselBlock(w, h, dd, 100 + i).rotateY(r() * 0.6).translate(p.x, p.y + h / 2 - 0.15, p.z));
        }
        for (let i = 0; i < 14; i++) {
          const a = r() * 6.28, d = r() * res.r, s = 0.15 + r() * 0.3;
          const p = at(res.x + Math.cos(a) * d, res.y + Math.sin(a) * d);
          blocks.push(rockGeometry(200 + i, 1, 0.35).scale(s * 1.3, s, s).translate(p.x, p.y + s * 0.3, p.z));
        }
      } // berry bushes: the artist's bush, instanced by the village (setNodes)
    }
    // SH7: resource props are not server casters, so they cast nothing here either (what looks shaded is shaded)
    const merged = (list: THREE.BufferGeometry[], m: THREE.Material, cast = false) => {
      if (!list.length) return;
      this.keep(new THREE.Mesh(mergeGeometries(list)!, m), cast);
      list.forEach((g) => g.dispose());
    };
    merged(logs, bark); merged(ends, cut); merged(hs, ash); merged(heads, iron); merged(edges, steel); merged(blocks, quarry);
    axe.handle.dispose(); axe.head.dispose(); axe.edge.dispose();
  }

  // --------------------------------------------------------------------------------------- static (lights, buildings)
  /** Flames at the static's lit lights ([x, y, r, lit]: r 10 a torch, 18 a brazier; an unpaid one is dark tonight);
   *  the pool lights the nearest lit ones. The posts and bowls are buildings (VillageView). */
  setLights(list: number[][]) {
    this.disposeGroup(this.torchGroup);
    const lit = list.filter((l) => l[3] !== 0);
    const up = (r: number) => (r > 12 ? BRAZIER_FLAME : TORCH.flame);
    this.lit = lit.map(([x, y, r]) => [x, y, r ?? 10, 1]); this.cutNews = true;
    this.torches = lit.map(([x, y, r]) => at(x, y, up(r ?? 10)));
    this.torchR = lit.map((l) => l[2] ?? 10);
    if (!lit.length) return;
    const parts = torchParts();
    const flames = lit.map(([x, y, r], i) => {
      const p = at(x, y), big = (r ?? 10) > 12;
      const g = parts.flame.clone().translate(0, -TORCH.post, 0).scale(big ? 1.6 : 1, big ? 1.3 : 1, big ? 1.6 : 1).translate(p.x, p.y + (big ? BRAZIER_FLAME - 0.1 : TORCH.post), p.z);
      g.setAttribute("aPhase", new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(poolPhase(i)), 1)); // its pool's flicker
      return g;
    });
    const mesh = new THREE.Mesh(mergeGeometries(flames)!, this.flame);
    flames.forEach((g) => g.dispose());
    mesh.castShadow = false;
    this.torchGroup.add(mesh);
    Object.values(parts).forEach((g) => g.dispose());
  }

  /** Buildings from the static rows ([bid, kind, x0, y0, x1, y1, stone, stage, hp%]): the artist's kit, instanced
   *  and updated incrementally (VillageView), casting the server's box (art 5.3, SH7). `inLight`: do they stand in the way of
   *  torchlight too? An older server judges without that, and then nothing is drawn of it (LS-R19). */
  setBuildings(list: number[][], inLight = true) {
    this.rows = buildingRows(list);
    this.cutRows = inLight ? this.rows : []; this.cutNews = true;
    this.rowsV++;
    this.village.setBuildings(this.rows);
    this.casters++;
  }

  /** Berry bushes from the static's nodes ("b" = berries, in the view's "bush" order). */
  setNodes(nodes: [string, number, number][]) {
    this.village.setBushes(nodes.filter((n) => n[0] === "b").map((n) => [n[1], n[2]]));
  }

  /** The client pixel (canvas-relative, of a w x h canvas) a map point `up` metres above the ground is drawn at: the
   *  inverse of pick (the pool bench measures the ground there). */
  screenOf(x: number, y: number, w: number, h: number, up = 0): [number, number] {
    const v = at(x, y, up).project(this.camera);
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  }

  /** Sounds (step 11 task 3): where a map point (1.2 m up: a body's middle) is on a w x h canvas, into out[0], out[1],
   *  without allocating; false when it is behind the camera or off the canvas (a sound never plays off screen). */
  onScreen(x: number, y: number, w: number, h: number, out: Float64Array): boolean {
    const v = SND.set(x, ground(x, y) + 1.2, -y).project(this.camera);
    out[0] = ((v.x + 1) / 2) * w; out[1] = ((1 - v.y) / 2) * h;
    return v.z < 1 && v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1;
  }

  /** A map point (x, y) under a client pixel (canvas-relative px), or null: the ray marched to the height field. */
  pick(px: number, py: number, w: number, h: number): [number, number] | null {
    RAY.setFromCamera(new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1), this.camera);
    const o = RAY.ray.origin, d = RAY.ray.direction;
    let prev = 0;
    for (let s = 1; s < 500; s += 1) {
      const x = o.x + d.x * s, y = -(o.z + d.z * s), above = o.y + d.y * s - ground(x, y);
      if (above < 0) {
        let lo = prev, hi = s; // bisect the crossing
        for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (o.y + d.y * m - ground(o.x + d.x * m, -(o.z + d.z * m)) < 0) hi = m; else lo = m; }
        return [o.x + d.x * hi, -(o.z + d.z * hi)];
      }
      prev = s;
    }
    return null;
  }

  private disposeGroup(g: THREE.Group) {
    for (const o of [...g.children]) {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (m.material !== this.flame) (m.material as THREE.Material)?.dispose?.();
      if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
      g.remove(o);
    }
  }

  // -------------------------------------------------------------------------------------------------- characters
  private shrinker = new Shrinker(); // ends with the scene (destroy)
  private loadModel(name: string) {
    if (this.models.has(name)) return;
    this.models.set(name, "loading");
    loadCharacter(modelUrl(name)).then((c) => {
      if (this.disposed) return;
      c.model.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const list = [...c.clips.values()]; // VS: the smith's way in and out, made of the repair's
      for (const k of smithWays(list)) c.clips.set(k.name, k);
      const skin = CROWD_MODELS.has(name) ? skinOf(c.model) : null, lists = skin && BodyLists.of(skin);
      this.models.set(name, { model: c.model, clips: c.clips, unit: c.unit, lists });
      if (lists) void this.shrinker.far(lists, name === MODEL[KIND.hero] ? FAR_HERO : FAR_BODY); // never rejects
      if (name === MODEL[KIND.vampire] || name === VAMPIRE_S3_MODEL) this.vampires.push({ model: c.model, seen: false, own: false });
    }, () => { this.models.set(name, "missing"); if (FALLBACK[name]) this.loadModel(FALLBACK[name]); }); // not landed yet: its stand-in
  }

  /** The model a unit wears now (modelName: workers mixed man / girl): its own (art 5.1, 5.7) once in, else down its
   *  FALLBACK chain while that is missing. */
  /** Step 8 (art hook): the creatures this view may show as enchanted (the view's "en", K2: up close or your side's).
   *  The artist's shared material swap (darker, greyer coat, dull eyeshine; never a glow or a ring) reads it. */
  enchanted: ReadonlySet<number> = new Set();
  /** Step 8: bear, boar and wolf (never .glb requests: their bakes are public/models/fang/fang-<kind>.animal). */
  readonly beasts = new FangBeastView(ground);
  /** LS-R13: does a building stand between point light i, where it burns now, and the map spot (x, y)? */
  private torchCut = (i: number, x: number, y: number) => { const l = this.rig.pool[i]; return l.intensity > 0 && this.cuts.cuts(l.position.x, -l.position.z, x, y); };

  private modelFor(kind: number, uid: number, code?: number): [string, Model | null] {
    let name = modelName(kind, uid, code);
    let m = this.models.get(name);
    for (let i = 0; m === "missing" && FALLBACK[name] && i < 4; i++) { name = FALLBACK[name]; m = this.models.get(name); }
    return [name, m && typeof m !== "string" ? m : null];
  }

  /** fx "arrow": the shooter's shoot clip starts over (a one-shot; two shots in a row both draw the bow). */
  drawBow(uid: number) { const a = this.actors.all.get(uid); if (a) a.clip = ""; }

  /** The hero model's state (the hook for `fang-hero`): the HUD status line shows it until it is in. */
  heroModel(): "loading" | "ready" | "missing" {
    const m = this.models.get(MODEL[0]);
    return m === "loading" || m === undefined ? "loading" : m === "missing" ? "missing" : "ready";
  }

  private actor(u: UnitRow): Actor | null {
    const had = this.actors.all.get(u.uid);
    if (had && u.kind === KIND.vampire && (u.code ?? u.kind) !== had.code) {
      // N15: level 7 seen: the vampire is re-made in its S3 look (preloaded by loadModels when the wings are on; never per frame)
      this.actors.drop(u.uid, (x) => this.forget(x));
    } else if (had && (u.code ?? u.kind) !== had.code) { // N17: a re-arm seen: the same actor shows the new prop (F2b, cto WC1)
      had.code = u.code ?? u.kind;
      had.w = u.w;
      setWeapon(had.props, u.w);
      had.clip = ""; // the next play() picks the new weapon's clip
    }
    return this.actors.get(u.uid, () => {
      const [name, m] = this.modelFor(u.kind, u.uid, u.code);
      if (!m) return null; // not in yet: nothing drawn (never a grey box)
      const root = SkeletonUtils.clone(m.model);
      root.scale.setScalar(heightFor(u.kind, name) / (m.unit || 1));
      this.scene.add(root);
      const dye = dyeFor(u.kind, name, this.dyes.get(u.uid));
      if (dye) this.dyeCache.apply(root, dye); // heroes: player colour; villagers: the village cloth (art 5.1)
      const pools = this.groundMat?.userData.pools as GroundPools | undefined;
      if (pools) root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) (Array.isArray(me.material) ? me.material : [me.material]).forEach((x) => addPools(x, pools)); }); // lit by the pools like the ground (art-director 6a)
      if (isTownsfolk(u.kind)) root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) (Array.isArray(me.material) ? me.material : [me.material]).forEach(addLeave); }); // UD1: before the drained copies are warmed
      const a: Actor = { root, mixer: new THREE.AnimationMixer(root), clips: m.clips, clip: "", kind: u.kind, code: u.code ?? u.kind, w: u.w, props: u.kind === KIND.soldier ? propBones(root) : null, atk: -Infinity, fsm: new AnimFsm(graphOf(u.kind)), gaps: viaGaps(graphOf(u.kind), (c) => m.clips.has(c)), gait: "walk", seen: 0, model: name, x: NaN, z: NaN, mats: [], hide: 0, uHide: null, dye, ox: 0, oy: 0, have: "", px: NaN, py: NaN, spd: 0 };
      const skin = m.lists && skinOf(root);
      if (skin) { a.dressed = { lists: m.lists!, mesh: skin, mask: -1 }; shadeFar(skin); }
      setWeapon(a.props, u.w); // F2b: only his weapon's prop bone at scale 1 (a no-op on a GLB without prop bones)
      if (u.kind !== KIND.vampire) this.warmDrain(`${name}|${dye ? 1 : 0}|${pools ? 1 : 0}`, root); // AS6: before any drain
      if (u.kind === KIND.vampire) { // its own material copies with the scorch uniform (made with the actor: compiled before any burn, R4)
        const anchors: THREE.Object3D[] = [], bu = this.vampireLook(root, a.mats);
        root.traverse((o) => { if (BURN_ANCHOR.test(o.name)) anchors.push(o); });
        const burn = m.clips.get("burn");
        a.burn = { u: bu, anchors, pts: anchors.map(() => new THREE.Vector3()), layer: burn ? a.mixer.clipAction(burn) : null, on: false };
      }
      return a;
    });
  }

  /** A vampire's own material copies: the sun's scorch and night vision's albedo floor (step 11) on what its model wears. */
  private vampireLook(root: THREE.Object3D, made: THREE.Material[]): ScorchU {
    const bu: ScorchU = { uScorch: { value: 0 } };
    wear(root, (x) => { // clone() drops the patches (pools, dye): carried over, then the scorch chained on
      const k = x.clone(); k.onBeforeCompile = x.onBeforeCompile; k.customProgramCacheKey = x.customProgramCacheKey;
      return addNvFloor(addScorch(k, bu), this.nvLift);
    }, made);
    return bu;
  }

  /** The first vampire of a match compiles nothing on the frame: 9 programs and its textures cost 54 to 60 ms on a Mac (cto,
   *  2026-12-27). Every page does this once per vampire model as soon as it is in, near a vampire or not. A vampire's page
   *  also draws its own one (floor, hidden) and all of them into night vision's target, each with programs of its own. The
   *  poses of dragged bodies (F6, 0.5 MB) load right after the trees, on every page too: they made the other 8 programs. */
  private vampires: { model: THREE.Object3D; seen: boolean; own: boolean }[] = [];
  private side = HUMANS;
  private readonly warmDraws = new Set<THREE.Object3D>(); // vampires far under the ground, in the scene until one frame has drawn them
  private warmVampires(side: number) {
    this.side = side;
    if (this.status === "ready") this.drag.start();
    for (const o of this.warmDraws) if (o.userData.drawn) { this.scene.remove(o); this.warmDraws.delete(o); }
    for (const v of this.vampires) {
      if (!v.seen) { v.seen = true; this.warmVampire(v.model, false); }
      if (side === VAMPIRES && !v.own) { v.own = true; this.warmVampire(v.model, true); }
    }
  }
  /** The nests' rock, crypt and soil: 6 programs that were built when the first cave came into the picture, 30 to 65 ms on
   *  the way through town. Built at the second frame instead (the first one sets the side and which sky light casts, and
   *  programs depend on both), and drawn in one picture once their textures are in, wherever they stand: that uploads
   *  their geometry and textures too. */
  private nestWarm: "no" | "building" | "built" | "drawing" | "done" = "no";
  private warmNests() {
    if (this.frameNo < 2 || this.nestWarm === "done" || this.nestWarm === "building") return;
    const parts: THREE.Mesh[] = [];
    this.scene.getObjectByName("nests")?.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.caster) parts.push(m); });
    if (this.nestWarm === "no") {
      this.nestWarm = "building";
      const probe = new THREE.Group(), one = new Set<unknown>(); // one mesh per material: the clones share theirs
      for (const m of parts) if (!one.has(m.material)) { one.add(m.material); const p = new THREE.Mesh(m.geometry, m.material); p.receiveShadow = m.receiveShadow; probe.add(p); }
      const built = () => { this.nestWarm = "built"; };
      this.prebuild(probe).then(built, built);
    } else if (this.nestWarm === "built") {
      if (this.status !== "ready" || this.tex.pending) return;
      this.nestWarm = "drawing"; // this frame draws them all
      for (const m of parts) m.frustumCulled = false;
    } else { this.nestWarm = "done"; for (const m of parts) m.frustumCulled = true; }
  }
  private warmVampire(model: THREE.Object3D, own: boolean) {
    const made: THREE.Material[] = [], probe = new THREE.Group(), base = SkeletonUtils.clone(model);
    wear(base, (x) => this.pooled(x), []);
    this.vampireLook(base, made);
    probe.add(base);
    if (own) {
      const lit = SkeletonUtils.clone(base); applyOwnFloor(lit, this.ownU, made);
      const hid = SkeletonUtils.clone(lit); wear(hid, (x) => hideMaterial(x, { uHide: { value: 0 }, uDark: { value: HIDE.lum }, uRim: { value: 0 } }), made);
      probe.add(lit, hid);
    } else for (const x of made) for (const t of Object.values(x)) if ((t as THREE.Texture | null)?.isTexture) this.renderer.initTexture(t as THREE.Texture);
    this.warmProbes.push(probe); this.owned.push(...made); // kept: their programs stay
    // Then drawn once, 50 m under the ground, in the picture and in the shadow pass: that one has a program of its own, which
    // compileAsync never builds, and the graphics driver finishes its part at a first draw.
    probe.traverse((o) => { o.frustumCulled = false; o.onAfterShadow = () => { probe.userData.drawn = true; }; });
    probe.position.set(this.look.x, -50, this.look.z);
    this.prebuild(probe).then(() => {
      if (this.disposed) return;
      this.scene.add(probe); this.warmDraws.add(probe);
      this.casters++; // a shadow pass this frame
    }).catch(() => {});
  }
  /** Builds o's programs off the frame, on a vampire's page also those for night vision's target: a program depends on where it draws. */
  private nightRT: THREE.WebGLRenderTarget | null = null;
  private prebuild(o: THREE.Object3D): Promise<unknown> {
    const day = this.renderer.compileAsync(o, this.camera, this.scene);
    if (this.side !== VAMPIRES) return day;
    if (!this.nightRT) this.owned.push(this.nightRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
    const was = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.nightRT);
    const night = this.renderer.compileAsync(o, this.camera, this.scene);
    this.renderer.setRenderTarget(was);
    return Promise.all([day, night]);
  }

  /** Player colours by seat (static.players: [uid, name, side, kind]): heroes wear their seat's colour. */
  setPlayers(players: [number, string, number, number][]) {
    let i = 0;
    for (const [uid, , , kind] of players) if (kind === KIND.hero) this.dyes.set(uid, color(i++));
    for (const [uid, a] of [...this.actors.all]) if (a.kind === KIND.hero && a.dye !== this.dyes.get(uid)) this.actors.drop(uid, (x) => this.forget(x)); // re-made in its colour next frame
  }

  private forget(a: Actor) { this.scene.remove(a.root); a.mixer.stopAllAction(); a.mats.forEach((m) => m.dispose()); bodyGeometries(a.body).forEach((g) => g.dispose()); this.casters++; }

  /** Own vampire's hidden look (art 1.4b), blended over HIDE.blendS. Materials are swapped in on first use. */
  private hideLook(a: Actor, hidden: boolean, dt: number, look: Look) {
    a.hide = hideStep(a.hide, hidden ? 1 : 0, dt);
    if (!a.uHide && a.hide > 0) {
      const u: HideU = { uHide: { value: 0 }, uDark: { value: HIDE.lum }, uRim: { value: 0 } };
      wear(a.root, (x) => hideMaterial(x, u), a.mats);
      a.uHide = u;
    }
    if (a.uHide) {
      a.uHide.uHide.value = a.hide;
      a.uHide.uDark.value = hideDarken(look.key);
      a.uHide.uRim.value = VAMP_FLOOR.rim / Math.max(0.5, look.key.exposure); // <= 0.08 on screen (pre tone map)
    }
  }

  /** Sun burn (art 6.2): the burn layer over whatever it plays, smoke and embers growing with t (seconds in the sun),
   *  the skin scorching; in shade (t null) the layer stops, the puffs fade and the skin recovers. */
  private sunBurn(a: Actor, uid: number, t: number | null, dt: number) {
    const b = a.burn!;
    b.u.uScorch.value = scorchStep(b.u.uScorch.value, t, dt);
    if (b.layer && (t !== null) !== b.on) { // over the run: its legs keep going; faded out in shade
      b.on = t !== null;
      if (b.on) b.layer.reset().setEffectiveWeight(BURN_LAYER).fadeIn(0.3).play();
      else b.layer.fadeOut(0.5);
    }
    if (t === null) { this.burnFx.emit(uid, b.pts, null, dt); return; }
    a.root.updateMatrixWorld(true);
    b.anchors.forEach((o, i) => o.getWorldPosition(b.pts[i]));
    this.burnFx.emit(uid, b.pts, t, dt);
  }

  /** AS6 re-review: the drained look's programs for each body kind (model, dyed or not, pool-lit or not), compiled off
   *  the frame when its first actor is made (match load), so the first drain compiles no shader on the frame. The
   *  warm copies are kept (their programs stay cached) and freed with the scene. */
  private warmed = new Set<string>();
  readonly warmProbes: THREE.Object3D[] = [];
  private warmDrain(key: string, root: THREE.Object3D) {
    if (this.warmed.has(key)) return;
    this.warmed.add(key);
    const u: DrainU = { uDrain: { value: 0 } }, done = new Map<THREE.Material, THREE.Material>();
    const probe = drainProbe(root, (x) => { let c = done.get(x); if (!c) { c = drainedMaterial(x, u); done.set(x, c); this.owned.push(c); } return c; });
    if (!this.warmProbes.length) { // the neck stain's, the bite strip's and the ground pool's programs too (once: one kind for every body)
      const st = neckStain(), bt = biteStain(Object.values(BITES)[0], this.biteTex()), gd = biteGround(this.biteGroundTex());
      this.pooled(st.material); this.pooled(bt.material);
      bt.visible = true; gd.visible = true; // compiled only when drawn (alpha test above 0: the program it keeps as it grows)
      probe.add(st, bt, gd); // the pool is unlit, its own program (cto, 4b449e7b: it compiled on its first frame)
      this.owned.push(st.geometry, st.material as THREE.Material, bt.geometry, bt.material as THREE.Material, gd.geometry, gd.material as THREE.Material);
    }
    this.warmProbes.push(probe);
    this.renderer.compileAsync(probe, this.camera, this.scene).catch(() => {});
  }

  /** Bodies (art 6.3): fed on = the drained look (desaturated, ashen) eased in plus the small neck stain; under a hide
   *  it sinks BODY.sink into the litter at BODY.sink / BODY.sinkS m/s. The drained copies are compiled off the frame
   *  (compileAsync) on a skinned copy before they are swapped in; their programs were built when the actor was made
   *  (warmDrain), so a drain never compiles on the frame (R4, AS6 re-review). */
  private bodyLook(a: Actor, state: number, dt: number, fed: boolean) {
    if (!a.body) {
      let neck: THREE.Object3D | undefined;
      a.root.traverse((o) => { if (/Neck$/.test(o.name)) neck = o; });
      const bite = makeBite(a.model, a.root, this.biteTex(), this.biteGroundTex()); // 12.7: the bite strip on its neck bone (the blob without one) and its ground stain
      if (bite) a.mats.push(this.pooled(bite.mesh.material as THREE.Material)); // its geometries: freed in forget (bodyGeometries)
      if (bite?.ground) a.mats.push(bite.ground.material as THREE.Material);
      const u: DrainU = { uDrain: { value: 0 } }, stain = neckStain(), b = { u, stain, neck: neck ?? a.root, sunk: 0, depth: 0, swapped: false, bite };
      a.body = b;
      const done = new Map<THREE.Material, THREE.Material>(), swaps: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
      const one = (x: THREE.Material) => { let c = done.get(x); if (!c) { c = drainedMaterial(x, u); done.set(x, c); a.mats.push(c); } return c; };
      a.root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) swaps.push([me, Array.isArray(me.material) ? me.material.map(one) : one(me.material)]); });
      const probe = drainProbe(a.root, one); // a skinned copy: the drawn body's exact programs (warmDrain built them)
      stain.visible = false;
      stain.scale.divideScalar(a.root.scale.x || 1); // a child of the body (hidden with it), at world size
      a.root.add(stain);
      a.mats.push(this.pooled(stain.material as THREE.Material));
      const swap = () => { if (!this.disposed && a.body === b) { swaps.forEach(([me, m]) => { me.material = m; }); b.swapped = true; } };
      this.renderer.compileAsync(probe, this.camera, this.scene).then(swap, swap);
    }
    const b = a.body;
    // only a body fed on pales (art-director round 2: a never-fed body under a hide keeps its own colours)
    if (isDrained(state)) b.u.uDrain.value = Math.min(1, b.u.uDrain.value + dt / 0.6);
    if (isSinking(state) && !b.depth) { // everything it wears and carries goes under: its whole height as it lies
      a.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(a.root, true);
      b.depth = Math.max(BODY.sink, box.max.y - a.root.position.y + 0.05);
    }
    b.sunk = isSinking(state) ? Math.min(b.depth, b.sunk + dt * b.depth / BODY.sinkS) : 0;
    a.root.position.y -= b.sunk;
    a.root.updateMatrixWorld(true);
    a.root.worldToLocal(b.neck.getWorldPosition(b.stain.position).add(STAIN_UP)); // on top of the neck: seen from the game camera
    b.stain.visible = !b.bite && b.swapped && b.u.uDrain.value > 0;
    if (b.bite) stepBite(b.bite, a.kind, state, fed, dt);
  }

  /** 12.7: the bite stain's texture, one for the scene (freed with it). */
  private biteMapTex: THREE.Texture | null = null;
  private biteTex(): THREE.Texture {
    if (!this.biteMapTex) { this.biteMapTex = biteMap(); this.owned.push(this.biteMapTex); }
    return this.biteMapTex;
  }
  /** 12.7: the ground stain's texture (bite_ground.png), one for the scene (freed with it). */
  private biteGroundMapTex: THREE.Texture | null = null;
  private biteGroundTex(): THREE.Texture {
    if (!this.biteGroundMapTex) { this.biteGroundMapTex = biteMap(undefined, BITE_GROUND.map); this.owned.push(this.biteGroundMapTex); }
    return this.biteGroundMapTex;
  }
  /** 12.7: this frame's feeding vampires (game x, y pairs), reused every frame */
  private feeders = new Float32Array(64);

  /** RP: the buildings as last sent (what a mending or tearing body stands at), and their version. */
  private rows: BuildingRow[] = [];
  private rowsV = 0;
  /** RP: whether it is night on the server (mending goes at REPAIR_NIGHT of the pace: so does its clip). */
  nightWork = false;
  /** RP: a mallet blow meets the building this frame: (uid, map x, y, struck on stone). */
  onBlow: ((uid: number, x: number, y: number, stone: boolean) => void) | null = null;
  /** VS: the smith's hammer meets the anvil this frame. */
  onAnvil: ((uid: number, x: number, y: number) => void) | null = null;
  /** VS step 20: the buildings between the camera and your own hero. */
  readonly buildingCut = new BuildingCut();
  private readonly ownFeet = new THREE.Vector3();
  private cutUnits: readonly UnitRow[] = [];
  /** A townsperson drawn on that tower's platform holds it whole (VS-R30). */
  private readonly manned = (b: CutBox): boolean => {
    for (let i = 0; i < this.cutUnits.length; i++) {
      const u = this.cutUnits[i], [x, z] = toScene(u.x, u.y, SCENE_XZ);
      if ((u.kind === KIND.soldier || u.kind === KIND.villager || u.kind === KIND.hero) && !isBody(u.state) && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
    }
    return false;
  };

  /** fx "sab": building `bid` gives way now, in front of whoever tears at it (they let go through tear-end). */
  sabotaged(bid: number, now: number) {
    this.village.sabotage(bid, now);
    for (const a of this.actors.all.values()) if (a.work?.b?.bid === bid) a.work.torn = now;
  }

  /** The stand of a mending, tearing or forging body into WORK_OUT: workStand's result. */
  private workAt(a: Actor, u: UnitRow, now: number): number {
    const tearing = u.state === STATE.tearing;
    const w = (a.work ??= { b: null, a: NaN, v: -1, at: 0, torn: -Infinity, clipT: 0, rest: newRest() });
    if (u.state === STATE.forging) return smithStand(this.rows, u.x, u.y, WORK_OUT) ? WORK_CONTACT : WORK_NONE;
    if (w.v !== this.rowsV || !(Math.abs(w.a - u.a) < 1)) { w.b = workBuilding(this.rows, u.x, u.y, u.a, tearing); w.v = this.rowsV; w.a = u.a; }
    w.at = now;
    if (tearing && w.b?.kind === "gate") this.village.hold(w.b.bid, now);
    if (tearing && TEAR_END >= 0) a.gaps[TEAR_END] = now - w.torn < 1500 && a.clips.has("tear-end") ? 0 : 1; // broken off: a plain fade
    return w.b ? workStand(u.x, u.y, a.model, w.b, tearing, WORK_OUT) : WORK_NONE;
  }

  /** RP: the mallet's blows, on the frames the playing clip passes them; none while he walks up. */
  private blows(a: Actor, uid: number) {
    const w = a.work!, clip = a.clips.get(a.have), act = clip ? a.mixer.existingAction(clip) : null;
    if (!blowStep(w, a.have, act ? act.time : 0)) return;
    if (a.have === "smith") this.onAnvil?.(uid, a.x, -a.z);
    else if (w.b) this.onBlow?.(uid, (w.b.x0 + w.b.x1) / 2, (w.b.y0 + w.b.y1) / 2, w.b.kind === "brazier" || (w.b.stone && w.b.kind !== "storehouse"));
  }

  /** The height a living unit stands at: a manned tower's platform, else the ground. */
  readonly floorAt = (x: number, y: number): number => {
    const p = toScene(x, y, FLOOR_XZ);
    return deckAt(this.village.cutBoxes(), p[0], p[1]) ?? ground(x, y);
  };

  /** How high over the ground a unit standing at x, y is drawn (0, or a manned tower's platform). */
  liftAt(x: number, y: number): number { return this.floorAt(x, y) - ground(x, y); }

  /** Where the cursor's ground point lies for a unit at x, y whose drawn body it is on, from where the unit stands. */
  readonly pickOffset = (u: UnitRow): { ox: number; oy: number } | null => {
    const o = this.drawnOffset(u.uid), up = this.liftAt(u.x, u.y);
    return up > 0 ? { ox: o?.ox ?? 0, oy: (o?.oy ?? 0) + pickShift(up, CAM) } : o;
  };

  /** F4: how far a unit is drawn from its server spot (a chopper at its trunk, <= CHOP_DRAW_MAX; a body at its repair or
   *  sabotage, <= WORK_DRAW_MAX), so a click picks
   *  it where it is seen (cto); null for a unit with no actor. */
  drawnOffset(uid: number): { ox: number; oy: number } | null {
    return this.actors.all.get(uid) ?? null;
  }

  /** Plays `name` (or its fallback) on a; `rate` is the fixed rate, `speed` the unit's drawn speed (m/s): a moving clip
   *  with a native speed plays at strideRate instead (feet planted, no stride on the spot). */
  private play(a: Actor, name: string, rate = 1, speed = -1, fade = 0.25, once = false, restart = false, atEnd = false) {
    if (a.clip !== name || restart) {
      const has = (n: string) => a.clips.has(n);
      const have = a.kind === KIND.soldier ? soldierClip(has, name, a.w) : clipOrFallback(has, name); // F2b: <clip>_<w> first
      const clip = have ? a.clips.get(have) : undefined;
      if (!clip) return;
      const prev = a.have ? a.mixer.existingAction(a.clips.get(a.have) ?? clip) : null;
      const act = a.mixer.clipAction(clip);
      act.reset();
      if (once) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; } // the graph's once states (attack, hit, die, get-up ...)
      else { act.setLoop(THREE.LoopRepeat, Infinity); act.clampWhenFinished = false; }
      act.play();
      if (atEnd) act.time = clip.duration; // K1: a body first seen lies in its end pose (no fall it never saw)
      else act.time = Math.min(clip.duration, CLIP_FROM[`${a.model}:${have}`] ?? 0); // AS6 round 3: the rise skips its kneel hold
      if (prev && prev !== act) { if (fade > 0) prev.crossFadeTo(act, fade, false); else prev.stop(); }
      a.clip = name;
      a.have = have!;
    }
    const cur = a.have ? a.mixer.existingAction(a.clips.get(a.have)!) : null;
    if (cur) cur.timeScale = speed >= 0 ? strideRate(a.model, a.have, speed) ?? rate : rate;
  }

  /** F6 G1: a dragging vampire's hand anchor (world) into `out`; false when it isn't drawn this frame (or has no
   *  hands): the body is then drawn at its row, the grip point. */
  private anchorOf = (v: number, out: THREE.Vector3, frame: THREE.Matrix4): boolean => {
    const a = this.actors.all.get(v);
    if (!a || a.seen !== this.frameNo || !a.root.visible) return false;
    if (a.hands === undefined) a.hands = handBones(a.root);
    if (!a.hands) return false;
    a.root.updateMatrixWorld(true);
    handAnchor(a.hands, out);
    frame.copy(a.root.matrixWorld); // DragView eases the grip in his frame (feedback 2026-12-20: no bounce)
    return true;
  };

  /** F6 G6: the let-go. The lying body (its die end pose) takes the dragged pose's place: its footprint centre on the
   *  pose's, its length (grip end to far end) along the pose's feet, so the swap moves it no more than the release
   *  frame. Once per let-go (not a frame cost). */
  private layWhereDragged(a: Actor, u: UnitRow, r: DragRec, clip: string) {
    const act = clip === "die" && a.have ? a.mixer.existingAction(a.clips.get(a.have)!) : null;
    if (act) { act.time = act.getClip().duration; a.mixer.update(0); } // its end pose now (a fresh actor, or one hidden mid-fall)
    a.root.updateMatrixWorld(true);
    const box = LIE_BOX.setFromObject(a.root, true), c = box.getCenter(LIE_C);
    const deer = u.kind === KIND.stag || u.kind === KIND.hind;
    let near: THREE.Object3D | undefined, far: THREE.Object3D | undefined; // grip end -> far end (humans head -> hips, deer hips -> head)
    a.root.traverse((o) => {
      if (!near && (deer ? /^RigPelvis_|Hips$/ : /Head$/).test(o.name)) near = o;
      if (!far && (deer ? /^RigHead_|Head$/ : /Hips$/).test(o.name)) far = o;
    });
    let yaw = NaN;
    if (near && far) {
      const p = near.getWorldPosition(LIE_P), q = far.getWorldPosition(LIE_Q);
      if (Math.hypot(q.x - p.x, q.z - p.z) > 0.05) yaw = yawOfDir(q.x - p.x, q.z - p.z);
    }
    const o = lieOffset(a.root.position.x, a.root.position.z, c.x, c.z, yaw, r.cx, r.cz, r.yaw, LIE_OUT);
    const was = a.lie; // already laid here once (a re-drag that never moved the row): the new turn and shift add on
    a.lie = { dyaw: (was?.dyaw ?? 0) + o.dyaw, ox: (was?.ox ?? 0) + o.ox, oy: (was?.oy ?? 0) - o.oz, x: u.x, y: u.y };
    a.root.rotation.y += o.dyaw;
    a.root.position.x += o.ox; a.root.position.z += o.oz;
    a.root.updateMatrixWorld(true);
    this.casters++;
  }

  // ---------------------------------------------------------------------------------------------------- frame
  resize(w: number, h: number, dpr: number) {
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    const c = this.renderer.domElement;
    if (c.width !== W || c.height !== H) {
      this.renderer.setSize(W, H, false);
      this.camera.aspect = W / H;
      this.camera.fov = fovAt(W / H);
      this.camera.updateProjectionMatrix();
      this.burnFx.setViewport(H, this.camera.fov);
    }
  }

  /** The camera looks at a map point from the south, high (the player stays centred: no clamping at edges). */
  follow(x: number, y: number, snap = false) {
    const t = at(x, y);
    this.look.lerp(t, snap ? 1 : 0.2);
    this.camera.position.set(this.look.x, this.look.y + CAM.up, this.look.z + CAM.back);
    this.camera.lookAt(this.look);
  }

  /** cto FB3 (SH8): CAST_HZ times a second, only the shown actors whose body or shadow is in the view + 5 m cast, at
   *  most CAST_MAX, nearest your hero first. A change bumps the shadow gate. */
  private pickCasters(now: number, look: Look) {
    if (!this.castPick.due(now)) return;
    const list = this.castList, pos = this.castPos, on = this.castOn;
    list.length = 0;
    for (const a of this.actors.all.values()) if (a.root.visible && Number.isFinite(a.x)) list.push(a);
    pos.length = list.length * 3;
    for (let i = 0; i < list.length; i++) { const a = list[i]; pos[i * 3] = a.x; pos[i * 3 + 1] = a.root.position.y; pos[i * 3 + 2] = a.z; on[i] = a.cast === true; }
    this.camera.updateMatrixWorld();
    this.castPick.pick(list.length, pos, this.camera, TO_SUN.set(...look.dir), this.look, on);
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.cast === on[i]) continue;
      if (!a.casters) { a.casters = []; a.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) a.casters!.push(o as THREE.Mesh); }); }
      for (const m of a.casters) m.castShadow = on[i];
      a.cast = on[i];
      this.casters++;
    }
  }

  private readonly crowd = new Crowd();

  /** The light for this frame (fangLogic.lookAt): the sun along the server's sun, its shadow box on the player. */
  private applyLook(look: Look) {
    const k = look.key, { sun, hemi } = this.rig;
    sun.color.set(k.sun.color);
    sun.intensity = k.sun.intensity * SUN_UNITS;
    const f = shadowFrame(look.dir, [this.look.x, this.look.y, this.look.z]); // SH9: fitted, snapped, reaching up-sun
    sun.target.position.set(...f.target);
    sun.position.set(...f.pos);
    sun.target.updateMatrixWorld();
    const cam = sun.shadow.camera;
    if (cam.near !== f.near || cam.far !== f.far) { cam.near = f.near; cam.far = f.far; cam.updateProjectionMatrix(); }
    if (this.gate.needs(f, look.dir, this.casters + this.village.casters)) this.renderer.shadowMap.needsUpdate = true;
    hemi.color.set(k.hemi.sky); hemi.groundColor.set(k.hemi.ground);
    hemi.intensity = k.hemi.intensity * HEMI_UNITS * k.ambient;
    this.fog.color.set(k.fog.color); this.fog.near = k.fog.near; this.fog.far = k.fog.far;
    this.scene.background = this.bg.set(k.fog.color);
    this.renderer.toneMappingExposure = k.exposure;
    const sf = this.groundMat?.userData.shadeFloor as { value: number } | undefined;
    if (sf) sf.value = shadeFloorAt(k.exposure); // art 20 call 1: the ground's shade floor, in screen terms
    setCrownFloor(k.exposure, look.night); // art 20 round 2 next step: moonlit crown tops at night (0 by day)
    this.flame.uniforms.fOn.value = look.torches ? 1 : 0;
    this.water.userData.glint.value = 1 - look.night * 0.7;
  }

  draw(now: number, dt: number, units: UnitRow[], look: Look, viewer: Viewer = { side: HUMANS }) {
    this.frameNo++;
    this.renderer.info.reset();
    this.camera.updateMatrixWorld(); // the pools' view and the beasts' frustum test (RV4) read this frame's camera
    aimPool(this.rig.pool, this.torches, look.torches, this.look, now, viewer.side);
    this.groundPools(look.torches, viewer.side, now);
    this.flame.uniforms.fTime.value = now / 1000;
    this.water.userData.time.value = now / 1000;
    this.beasts.update(units, dt, this.enchanted, this.camera, this.look, this.torchCut, this.rig.pool.length); // step 8: the creatures (procedural-animals bakes)
    this.warmVampires(viewer.side);
    this.warmNests();
    CHOP_CLAIMS.reset();
    this.drag.begin(units, this.drags, dt); // F6: drags from the view, let-goes timed
    const human = viewer.side === HUMANS; // the townspeople's way in and out: on a human's page only, never a vampire's figure
    if (human) this.arrivals.begin(units, isTownsfolk, now, this.look.x, this.look.z);
    let nFeed = 0; // 12.7: who feeds this frame (a body near one grows its bite)
    for (const u of units) if (u.kind === KIND.vampire && u.state === STATE.feeding && nFeed < 32) { this.feeders[2 * nFeed] = u.x; this.feeders[2 * nFeed + 1] = u.y; nFeed++; }
    for (const u of units) {
      if (beastOf(u.kind)) continue;
      if (this.drag.holds(u.uid)) { const h = this.actors.all.get(u.uid); if (h) leaveEnd(h); if (h?.work) { h.work.rest.on = false; h.ox = h.oy = 0; } continue; } // (VS-R27: the pose of its last work is over) F6: in a vampire's hands (drawn by DragView below), not lying
      const a = this.actor(u);
      if (!a) continue;
      enterStart(a, human && this.arrivals.has(u.uid)); // UD1: its row is back, or it comes into view
      a.lying = isBody(u.state);
      const back = a.seen !== this.frameNo - 1; // no row a frame ago
      if (this.actors.show(a, this.frameNo)) this.casters++;
      if (back) { a.ox = a.oy = 0; a.px = a.py = NaN; if (a.work) a.work.rest.on = false; } // it starts where it is: no glide from where it was last drawn
      // F4: a chopper is drawn at its stand by the nearest trunk, facing it, so the axe bit meets the bark (CA6)
      const chop = u.state === WORKING ? chopStand(u.x, u.y, a.model, this.chopAt, CHOP_OUT, CHOP_CLAIMS) : CHOP_NONE;
      // RP: a body mending or tearing stands where its blow or grip meets the building; done, it stays there till it moves (workPose)
      const onWork = u.state === STATE.repairing || u.state === STATE.tearing || u.state === STATE.forging, work = onWork ? this.workAt(a, u, now) : WORK_NONE;
      const posed = placeStep(a, a.work?.rest, u, work, WORK_OUT, chop ? CHOP_OUT : null, back ? 1e3 : dt);
      const step = posed && POSE.run, face = POSE.a; // on its last steps in
      if (a.lie && (Math.abs(u.x - a.lie.x) > 0.05 || Math.abs(u.y - a.lie.y) > 0.05)) a.lie = undefined; // moved again
      const ux = u.x + a.ox + (a.lie?.ox ?? 0), uy = u.y + a.oy + (a.lie?.oy ?? 0);
      const sp = toScene(ux, uy, SCENE_XZ), sx = sp[0], sz = sp[1]; // A1: the scratch pair, no [x, y] per actor
      if (!(Math.abs(sx - a.x) < 0.05 && Math.abs(sz - a.z) < 0.05)) { a.x = sx; a.z = sz; this.casters++; } // actors cast (SH8)
      a.root.position.set(sx, a.lying ? ground(ux, uy) : this.floorAt(ux, uy), sz);
      const tf = viewer.timeFactor ?? 1;
      const spd = trackSpeed(a, ux, uy, dt);
      let want = step ? "run" : u.state === STATE.repairing && a.work ? mendClip(a.work.b) : clipFor(u.kind, u.state);
      if ((u.kind === KIND.stag || u.kind === KIND.hind) && want === "walk") want = a.gait = deerGait(a.gait, spd / tf); // AS4: deer gait by speed
      if (u.kind === KIND.soldier) { // F2b: a sword soldier in a fight holds guard_sword between slashes
        if (u.state === STATE.attacking) a.atk = now;
        want = guardClip(want, u.w, (now - a.atk) / 1000, tf);
      }
      const dr = u.kind === KIND.vampire ? this.drag.vampire(u, dt) : null; // F6 G3: drag / hold / turn, or the let-go
      if (dr) want = dr.clip;
      // AS4: the row is the goal; the graph picks the legal way there (get up before running, a death at once, K1 snap)
      const cur = a.have ? a.mixer.existingAction(a.clips.get(a.have)!) : null;
      const g = a.fsm.g, dur = cur ? cur.getClip().duration : 0;
      const s = animStep(a.fsm, a.gaps, this.frameNo, wantOf(g, want), now / 1000, tf, isUrgent(want, spd), cur ? cur.time : 0, !cur || cur.time >= dur - 1e-3);
      const clip = g.clips[g.clip[s]], fsmRate = a.fsm.rate, changed = a.fsm.changed;
      const fade = changed ? a.fsm.fade : dr ? DRAG_FADE : 0.25;
      const lie = u.kind === KIND.vampire && (u.state === STATE.sleeping || clip === "get-up" || clip === "lie-down") ? sleepFacing(u.x, u.y, this.nests) : null;
      a.root.rotation.y = yawOf(lie ?? (chop ? CHOP_OUT.a : posed ? face : u.a)) + (a.lie?.dyaw ?? 0); // asleep at its nest: head to the back of the mouth (art 6.5)
      if (dr && clip === dr.clip) this.play(a, clip, dr.rate * fsmRate, -1, fade, playsOnce(g, s), changed, STEP.snapped && g.terminal[s] === 1);
      else this.play(a, clip, clipRate(a.model, clip) / clipTf(clip, tf) * fsmRate * (u.state === STATE.repairing && (clip === "repair" || clip === "build") && this.nightWork ? REPAIR_NIGHT : 1), spd, fade, playsOnce(g, s), changed, STEP.snapped && g.terminal[s] === 1); // stride follows the drawn speed
      if (u.uid === this.logUid) this.logFrame(a, now);
      if (u.uid === viewer.uid && !a.own) { applyOwnFloor(a.root, this.ownU, a.mats); a.own = true; } // art 17 B: your unit only
      if (u.uid === viewer.uid && viewer.side === VAMPIRES) this.hideLook(a, !!viewer.hidden, dt, look);
      if (a.burn) this.sunBurn(a, u.uid, viewer.burn?.get(u.uid) ?? null, dt);
      const fed = nFeed > 0 && isBody(u.state) && fedAt(this.feeders, nFeed, u.x, u.y);
      if (fed || isDrained(u.state) || isSinking(u.state) || a.body) this.bodyLook(a, u.state, dt, fed);
      a.mixer.update(dt);
      if ((u.state === STATE.repairing || u.state === STATE.forging) && a.work) this.blows(a, u.uid);
      const gone = this.drag.takeDone(u.uid);
      if (gone) this.layWhereDragged(a, u, gone, clip);
      enterStep(a, dt); // after everything that gives it materials
    }
    if (this.drag.draw(units, dt, this.anchorOf)) this.casters++; // F6 G1: the held bodies, after every mixer ran
    if (this.actors.sweep(this.frameNo, (uid, a) => human && isTownsfolk(a.kind) && !this.drag.holds(uid) && leaveStep(a, dt))) this.casters++; // out of sight: hidden, kept for its return (K2, R4)
    this.crowd.dress(this.actors.all.values(), now, this.look.x, this.look.z); // after every mixer and drag: the frame's own pose
    this.pickCasters(now, look);
    this.burnFx.light = Math.min(1, look.key.sun.intensity); // the smoke is lit like the scene (never brighter at dusk)
    this.burnFx.update(dt);
    this.village.update(now, dt, (x, y, r) => units.some((u) => (u.kind === KIND.hero || u.kind === KIND.villager || u.kind === KIND.soldier) && u.state !== 4 && Math.hypot(u.x - x, u.y - y) <= r),
      (uid) => { const u = units.find((w) => w.uid === uid); if (!u) return null; const d = this.actors.all.get(uid), x = u.x + (d?.ox ?? 0), y = u.y + (d?.oy ?? 0); return { x, y, z: ground(x, y) - (d?.body?.sunk ?? 0), a: u.a }; }); // DM7: arrows stay in the bodies they hit, where they are drawn (and sink with them)
    this.applyLook(look);
    const own = viewer.uid !== undefined && viewer.follows !== false ? this.actors.all.get(viewer.uid) : undefined;
    let me: UnitRow | undefined;
    if (own && own.seen === this.frameNo && own.root.visible) for (let i = 0; i < units.length; i++) if (units[i].uid === viewer.uid) { me = units[i]; break; }
    this.cutUnits = units;
    this.buildingCut.update(this.village.cutBoxes(), this.village.version, me && !isBody(me.state) ? this.ownFeet.copy(own!.root.position) : null,
      this.camera.position, now, dt, this.manned, this.village.setCut); // VS: buildings before your own hero
    this.forest?.update(this.camera, this.look); // crowns between the camera and your hero are cut (5-local #6)
    this.propCut.update(this.camera.position, this.look); // and tall rocks, ruins and props (art 13.10)
    this.roofCut.update(this.camera.position, this.look); // and nest roofs over your hero in a nest (6517f251)
    this.liftNest();
    this.nvLift.uNvLift.value = look.grade;
    this.ownU.uOwnFloor.value = ownFloor(look.key);
    if (look.grade <= 0.01) { this.renderer.render(this.scene, this.camera); return; }
    // night vision (art 1.4b): the frame into a linear target, then graded after tone mapping, onto the canvas
    const size = this.renderer.getDrawingBufferSize(SIZE); // A2: a module scratch, no allocation a frame
    if (!this.gradeRT || this.gradeRT.width !== size.x || this.gradeRT.height !== size.y) {
      this.gradeRT?.dispose();
      this.gradeRT = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    }
    this.renderer.setRenderTarget(this.gradeRT);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.gradeMat.uniforms.tFrame.value = this.gradeRT.texture;
    this.gradeMat.uniforms.uK.value = look.grade;
    this.renderer.render(this.gradeScene, this.gradeCam);
  }

  /** Both views (step 11 task 1): the torch pools drawn on the ground in the server's shape out to each light's R (the
   *  detection edge), every lit one that meets the ground in the picture, less what a building cuts off (LS: fangLight.ts,
   *  its tables two a frame), at the same places in the human view and in night vision; the
   *  point lights then skip the ground and the actors (gPointScale 0). Human view: the soft firelight pool (verifier
   *  6a). Night vision: the firmer edge (art 1.4b, poolBrightnessFirm), brighter, the only saturated warm colour.
   *  Before, night vision drew only the POOLED_LIGHTS point lights nearest the camera's focus: pools the humans had
   *  were missing from the vampire's view. */
  /** Art 16: inside a nest whose roof is cut, the sun's / moon's shadow is lifted (LIFT_K, easing out at the disc's
   *  rim), following the roof's fade, so the floor and your hero read. */
  private liftNest() {
    const u = this.groundMat?.userData.pools as GroundPools | undefined;
    if (!u) return;
    const l = this.roofCut.lift();
    if (l) u.gLift.value.set(l.x, l.z, l.r, LIFT_K * l.v); else u.gLift.value.w = 0;
  }

  groundPools(on: boolean, side: number, now: number) {
    const u = this.groundMat?.userData.pools as GroundPools | undefined;
    if (!u) return;
    const v = POOL_VIEW[side === VAMPIRES ? VAMPIRES : HUMANS];
    u.gPointScale.value = 0;
    u.gPoolFirm.value = v.firm; u.gPoolWhite.value = v.white;
    u.gPoolTime.value = now / 1000; // the flames' clock (same flicker, flameMaterial)
    u.gPoolScale.value = v.gain * (TORCH.intensity / (TORCH.flame * TORCH.flame)); // a torch's foot, brightness 1
    if (this.cutNews) { // a new static: most change no light and nothing in light's way
      const key = lightsKey(this.lit, this.cutRows);
      if (key !== this.cutKey) this.cuts.set(this.lit, this.cutRows, this.cutKey === null);
      this.cutKey = key; this.cutNews = false;
    }
    this.cuts.step();
    this.cuts.place(u, this.groundView(), (i, p, k) => {
      const t = this.torches[i], fh = t.y - ground(t.x, -t.z);
      p.set(t.x, t.y, t.z, on ? this.torchR[i] : 0);
      k.set((TORCH.flame * TORCH.flame) / Math.max(1, fh * fh), poolPhase(i)); // a brazier's flame is lower: its foot is 2.4 times as bright. Never faded: its squares would be written again every frame
    });
  }

  /** The ground the picture shows, as a map box with a margin, or null. Lights that don't meet it are left out: at the lower
   *  edge the box reaches 8 m further, for what stands below the picture and rises into it (a watchtower's roof). */
  private groundView(): Box | null {
    const c = this.renderer.domElement, w = c.width, h = c.height, p: [number, number][] = [];
    for (const [a, b] of CORNERS) { const q = this.pick(a * w, b * h, w, h); if (!q) return null; p.push(q); }
    return viewBox(p);
  }

  /** renderer.info of the last frame (B1: draw calls and triangles in the real frame, shadow pass included when it ran). */
  info() { const r = this.renderer.info.render; return { calls: r.calls, triangles: r.triangles, programs: this.renderer.info.programs?.length ?? 0, cut: this.buildingCut.cut }; }

  /** SH7 harness (scripts/fang-shade-mask.mjs): what the drawn shadow says at the centre of every cell of a grid (1 =
   *  shaded), for the sun [az, el]. The real light, shadow map, bias and fitted frame (shadowFrame) per tile of `tile`
   *  metres, which sits well inside the shadow box (± SHADOW_HALF); the ground alone seen from straight above with a
   *  ShadowMaterial on white, read at each cell centre (dark = shaded). Restores the scene after. */
  shadowMask(sunAzEl: [number, number], g: { x0: number; y0: number; w: number; h: number; c: number }, tile = 60): Uint8Array {
    const out = new Uint8Array(g.w * g.h), r = this.renderer, { sun } = this.rig;
    // px odd: one pixel's centre is each cell's centre (with 4 the centre fell on a pixel corner and the read was
    // 0.25 m off it, which flipped cells on thin shade the server counts at the centre: verifier 6a)
    const n = Math.round(tile / g.c), px = MASK_PX, size = n * px, half = (n * g.c) / 2;
    const rt = new THREE.WebGLRenderTarget(size, size);
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 2000);
    cam.layers.set(MASK_LAYER);
    const mat = new THREE.ShadowMaterial({ color: 0x000000, opacity: 1 });
    const was = { bg: this.scene.background, fog: this.scene.fog, ov: this.scene.overrideMaterial, tm: r.toneMapping,
      cc: r.getClearColor(new THREE.Color()), ca: r.getClearAlpha(), auto: r.shadowMap.autoUpdate };
    this.scene.background = null; this.scene.fog = null; this.scene.overrideMaterial = mat;
    r.toneMapping = THREE.NoToneMapping; r.setClearColor(0xffffff, 1); r.shadowMap.autoUpdate = false;
    sun.intensity = Math.max(sun.intensity, 1);
    sun.layers.enable(MASK_LAYER); // three only lights with lights on a layer the camera sees
    const dir = sunScene(...sunAzEl) as [number, number, number];
    const buf = new Uint8Array(size * size * 4), p = new THREE.Vector3();
    for (let tj = 0; tj < g.h; tj += n) for (let ti = 0; ti < g.w; ti += n) {
      const mx = g.x0 + (ti + n / 2) * g.c, my = g.y0 + (tj + n / 2) * g.c;
      const [sx, sz] = toScene(mx, my), sy = ground(mx, my);
      const f = shadowFrame(dir, [sx, sy, sz]);
      sun.target.position.set(...f.target); sun.position.set(...f.pos);
      sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
      const sc = sun.shadow.camera;
      sc.near = f.near; sc.far = f.far; sc.updateProjectionMatrix();
      cam.position.set(sx, sy + 500, sz); cam.up.set(0, 0, -1); cam.lookAt(sx, sy, sz); cam.updateMatrixWorld();
      r.setRenderTarget(rt);
      // three draws into the shadow map what the *viewing* camera's layers hold: first a pass on layer 0 (every
      // caster) that renders the shadow map, then the ground alone reusing it
      cam.layers.set(0);
      r.shadowMap.needsUpdate = true;
      r.render(this.scene, cam);
      cam.layers.set(MASK_LAYER);
      r.shadowMap.needsUpdate = false;
      r.render(this.scene, cam);
      r.readRenderTargetPixels(rt, 0, 0, size, size, buf);
      for (let j = tj; j < Math.min(g.h, tj + n); j++) for (let i = ti; i < Math.min(g.w, ti + n); i++) {
        const x = g.x0 + (i + 0.5) * g.c, y = g.y0 + (j + 0.5) * g.c;
        const [cx, cz] = toScene(x, y);
        p.set(cx, ground(x, y), cz).project(cam);
        const qx = Math.min(size - 1, Math.max(0, Math.floor(((p.x + 1) / 2) * size)));
        const qy = Math.min(size - 1, Math.max(0, Math.floor(((p.y + 1) / 2) * size)));
        out[j * g.w + i] = buf[(qy * size + qx) * 4] < 128 ? 1 : 0;
      }
    }
    r.setRenderTarget(null);
    sun.layers.disable(MASK_LAYER);
    this.scene.background = was.bg; this.scene.fog = was.fog; this.scene.overrideMaterial = was.ov;
    r.toneMapping = was.tm; r.setClearColor(was.cc, was.ca); r.shadowMap.autoUpdate = was.auto;
    r.shadowMap.needsUpdate = true; // the live frame re-renders its own shadow box next
    this.gate = new ShadowGate();
    rt.dispose(); mat.dispose();
    return out;
  }

  /** B1/SH9 (scripts/fang-bench.mjs): the shadow pass alone, from the last frame's light. Default "pairs": `n` pairs of
   *  frames with and without a shadow-map update, alternating (fangShadowProbe.pairOrder), gl.finish around each.
   *  ms is the processor's part only: Chrome's gl.finish doesn't wait for the graphics card (2026-12-27; reading one
   *  pixel back does). It is the median per-pair difference, with its IQR (load-proof on a busy Mac). "seq" (the old
   *  probe): `n` with, then `n` without, mean minus mean. */
  shadowProbe(n = 60, mode: "pairs" | "seq" = "pairs"): { calls: number; triangles: number; ms: number; iqr?: number; q1?: number; q3?: number; pairs?: number; mode: string; main: { calls: number; triangles: number } } {
    const r = this.renderer, gl = r.getContext(), info = r.info.render;
    const frame = (shadow: boolean) => {
      gl.finish();
      r.info.reset();
      r.shadowMap.needsUpdate = shadow;
      const t0 = performance.now();
      r.render(this.scene, this.camera);
      gl.finish();
      return { ms: performance.now() - t0, calls: info.calls, tris: info.triangles };
    };
    const run = (shadow: boolean) => {
      let calls = 0, tris = 0, ms = 0;
      for (let i = 0; i < n; i++) { const f = frame(shadow); ms += f.ms; calls += f.calls; tris += f.tris; }
      return { calls: calls / n, tris: tris / n, ms: ms / n };
    };
    for (let i = 0; i < 5; i++) frame(true); // warm
    if (mode === "seq") {
      const a = run(true), b = run(false);
      r.shadowMap.needsUpdate = true;
      return { calls: Math.round(a.calls - b.calls), triangles: Math.round(a.tris - b.tris), ms: Math.round((a.ms - b.ms) * 100) / 100, mode,
        main: { calls: Math.round(b.calls), triangles: Math.round(b.tris) } }; // FB5: the frame without the shadow pass
    }
    const on: number[] = [], off: number[] = [];
    let dCalls = 0, dTris = 0, mCalls = 0, mTris = 0;
    for (const shadow of pairOrder(n)) {
      const f = frame(shadow);
      (shadow ? on : off).push(f.ms);
      dCalls += shadow ? f.calls : -f.calls; dTris += shadow ? f.tris : -f.tris;
      if (!shadow) { mCalls += f.calls; mTris += f.tris; }
    }
    r.shadowMap.needsUpdate = true;
    const s = pairStats(on, off);
    return { calls: Math.round(dCalls / n), triangles: Math.round(dTris / n), ms: s.median, iqr: s.iqr, q1: s.q1, q3: s.q3, pairs: s.pairs, mode,
      main: { calls: Math.round(mCalls / n), triangles: Math.round(mTris / n) } }; // FB5: the frame without the shadow pass
  }

  destroy() {
    this.disposed = true;
    this.disposeGroup(this.torchGroup); this.disposeGroup(this.buildGroup); this.village.dispose(); this.kit.dispose();
    this.forest?.dispose();
    this.beasts.dispose();
    this.drag.dispose();
    this.proxies.dispose();
    this.gradeRT?.dispose(); this.gradeMat.dispose();
    for (const a of this.actors.all.values()) { a.mats.forEach((m) => m.dispose()); bodyGeometries(a.body).forEach((g) => g.dispose()); } // bodies still lying at the end: their own geometries (not in owned)
    this.shrinker.dispose();
    this.models.forEach((m) => typeof m !== "string" && m.lists?.dispose());
    this.dyeCache.dispose();
    this.trees.dispose();
    this.owned.forEach((o) => o.dispose());
    this.flame.dispose(); this.water.dispose();
    this.tex.dispose();
    this.renderer.dispose();
  }
}

function segDist(x: number, y: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}
