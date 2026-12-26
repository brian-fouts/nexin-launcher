// Bakes the three town plans' pictures (brief docs/art/of-fire-and-fang-plans.md 4): the game's own buildings and joins on
// its meadow, under its sky and light. One subject each: a stone corner by day, a brazier before a palisade by night, a
// lone watchtower at last light. They show no layout: made-up spots, seen from a person's height.
// Run: arcade-frontend dev server, then python3 tools/fang-plan-pictures/save.py <base url> <out dir>.
import * as THREE from "three";
import { FLAME_AT, FangBuildingKit, type FangBuild, type FangTier, type PartKey } from "../../src/art/fangBuildings";
import { findJoins, joinMatrix, joinParts, type JoinPiece } from "../../src/art/fangJoins";
import { HEMI_UNITS, LIGHT_KEYS, SUN_UNITS, TORCH, sunDirection, type LightKey } from "../../src/art/fangLogic";
import { TexCache, photoMaterial } from "../../src/art/fangMaterials";
import { Forest, treeKits, type TreeSpot } from "../../src/art/fangTrees";

const SIZE = 1024; // drawn big, saved at 256
type Shot = {
  key: LightKey; sun: [number, number]; // elevation, azimuth
  cam: [number, number, number]; look: [number, number, number]; fov: number;
  pieces: JoinPiece[]; also: [FangBuild, FangTier, number, number, number][]; trees?: number; // how far off the tree line stands
  fire?: number; glow?: number; // flame clock, how much of the game's firelight
};
const piece = (id: number, tier: FangTier, x: number, z: number, f: number): JoinPiece => ({ id, kind: "wall", tier, state: "built", x, z, f, solid: true });
const day = LIGHT_KEYS.day, dusk = LIGHT_KEYS.dusk, night = LIGHT_KEYS.night;
const SHOTS: Record<string, Shot> = {
  // the corner nearest the camera, its two sides running off left and right against a plain light sky
  "stone-ring": {
    key: { ...day, sky: { zenith: "#a9bccb", horizon: "#e2e6e3" }, exposure: 1.75 }, sun: [34, 172], cam: [4.3, 0.75, 5.6], look: [-0.75, 1.62, -0.6], fov: 44,
    pieces: [piece(1, "stone", -2, 0, 0), piece(2, "stone", -6, 0, 0), piece(3, "stone", -10, 0, 0), piece(4, "stone", 1, -1, 1), piece(5, "stone", 1, -5, 1), piece(6, "stone", 1, -9, 1)], also: [],
  },
  "firelight": {
    key: { ...night, sky: { zenith: "#05070d", horizon: "#0b0f18" } }, sun: [45, 340], cam: [0.75, 0.62, 3.1], look: [0.3, 1.42, 0], fov: 37, fire: 1.3, glow: 0.6,
    pieces: [-10, -6, -2, 2, 6, 10].map((x, i) => piece(i + 1, "wood", x, -5.2, 0)), also: [["brazier", "wood", 0, 0, 0]],
  },
  "watchposts": {
    key: { ...dusk, sky: { zenith: "#4f5f7c", horizon: "#9aa6b8" }, sun: { ...dusk.sun, intensity: 0.35 } }, sun: [9, 330], cam: [3.2, 0.9, 11.6], look: [0.25, 4.15, 0], fov: 46, trees: 62, fire: 2.1, glow: 0.3,
    pieces: [], also: [["watchtower", "wood", 0, 0, 0.35], ["torch", "wood", 2.75, 1.6, 0]],
  },
};

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(SIZE, SIZE);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.append(renderer.domElement);
const tex = new TexCache(), kit = new FangBuildingKit(tex), woods = treeKits(renderer, tex);
const meadow = photoMaterial(tex, "meadow_diff.jpg", "meadow_nor.jpg", { roughness: 0.95 });

async function shoot(s: Shot): Promise<string> {
  const scene = new THREE.Scene(), k = s.key, cam = new THREE.PerspectiveCamera(s.fov, 1, 0.1, 400);
  cam.position.set(...s.cam); cam.lookAt(...s.look); cam.updateMatrixWorld();
  scene.fog = new THREE.Fog(k.sky.horizon, k.fog.near, k.fog.far);
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { zen: { value: new THREE.Color(k.sky.zenith) }, hor: { value: new THREE.Color(k.sky.horizon) } },
    vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 zen, hor; varying vec3 d; void main(){ gl_FragColor = vec4(mix(hor, zen, pow(max(d.y, 0.0), 0.6)), 1.0);\n#include <colorspace_fragment>\n}",
  })));
  const g = new THREE.CircleGeometry(160, 64).rotateX(-Math.PI / 2), uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 2, p.getZ(i) / 2);
  const ground = new THREE.Mesh(g, meadow); ground.receiveShadow = true; scene.add(ground);
  const put = (kind: FangBuild, tier: FangTier, x: number, z: number, ry: number) => {
    const o = kit.make(kind, tier, "built").group; o.position.set(x, 0, z); o.rotation.y = ry;
    o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.receiveShadow = true; m.castShadow = (m as THREE.Mesh).material !== kit.mats.flame; } }); scene.add(o);
  };
  for (const w of s.pieces) put("wall", w.tier, w.x, w.z, (w.f * Math.PI) / 2);
  for (const j of findJoins(s.pieces)) for (const [part, geo] of Object.entries(joinParts(j.look, j.key)) as [PartKey, THREE.BufferGeometry][]) {
    const m = new THREE.Mesh(geo, kit.mats[part]); m.matrixAutoUpdate = false; joinMatrix(j, 0, m.matrix); m.castShadow = m.receiveShadow = true; scene.add(m);
  }
  for (const [kind, tier, x, z, ry] of s.also) {
    put(kind, tier, x, z, ry);
    const f = FLAME_AT[kind]; if (!f) continue;
    const l = new THREE.PointLight(TORCH.color, (s.glow ?? 1) * TORCH.intensity * (kind === "brazier" ? 2.2 : 1), kind === "brazier" ? 18 : TORCH.range, 2);
    l.position.set(x + f[0], f[1] + 0.35, z + f[2]); scene.add(l);
  }
  const [dx, dy, dz] = sunDirection(...s.sun), sun = new THREE.DirectionalLight(k.sun.color, k.sun.intensity * SUN_UNITS);
  sun.position.set(dx * 80, dy * 80, dz * 80); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 220 });
  scene.add(sun, sun.target, new THREE.HemisphereLight(k.hemi.sky, k.hemi.ground, k.hemi.intensity * HEMI_UNITS * k.ambient));
  if (s.trees) {
    const spots: TreeSpot[] = [];
    for (let i = 0; i < 90; i++) { const a = (-0.95 + (1.9 * i) / 89) - Math.PI / 2, r = s.trees + ((i * 37) % 11); spots.push({ kind: i % 3 ? "spruce" : "oak", x: Math.cos(a) * r, y: -0.3, z: Math.sin(a) * r, scale: 0.55 + ((i * 53) % 17) / 60, rot: i * 1.7 }); }
    const forest = new Forest(woods.kits, spots, 400); forest.update(cam, null, true); scene.add(forest.group);
  }
  kit.mats.flame.uniforms.fOn.value = s.fire ? 1 : 0; kit.mats.flame.uniforms.fTime.value = s.fire ?? 0;
  renderer.toneMappingExposure = k.exposure;
  await tex.ready();
  renderer.render(scene, cam); renderer.render(scene, cam);
  return renderer.domElement.toDataURL("image/png");
}

(async () => {
  await tex.ready(); await woods.baked;
  const out: Record<string, string> = {};
  for (const [name, s] of Object.entries(SHOTS)) out[name] = await shoot(s);
  (window as any).__bake = { out };
})().catch((e) => { console.error(e); (window as any).__bake = { error: String(e?.stack ?? e) }; });
