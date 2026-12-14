// Flintlock Flags arena, drawn (level art plan 2026-12-11 step 3; tech L1-L8): the layout's mesh data
// (flintlockArena.ts) as a few static meshes: one textured floor per level, the cliff faces, the Old Fort kit pieces
// (instanced) or the Quarry rock pieces (flintlockRock.ts: merged blocks, steps and lips, instanced scatter), and the
// flag rooms' stone (step 6, flintlockRooms.ts: braziers and banner poles in the arena's stone set; no ring, no disc;
// the flags and banners in team dye are flintlockProps.ts). Built once at match start, never touched per frame
// (matrixAutoUpdate off), no lights of its own (the scene's sun + hemisphere are set from ARENA_LOOK), no shadows.
// Textures come in through the load gate (flintlockScene.ts) and are uploaded + compiled before the first frame.
import * as THREE from "three";
import { ARENA_LOOK, arenaMeshes, kitMeshes, sunPosition, type KitDraw, type Layout, type MeshData } from "./flintlockArena";
import type { Kit } from "./flintlockKit";
import { paintAttr, stone } from "./stoneShader";
import { ARENA_TEXTURES, type TexSet } from "./flintlockArenaTextures";
import { rockMeshes, type ScatterAt } from "./flintlockRock";
import { roomLayout, roomStoneMesh, type Rooms } from "./flintlockRooms";
import type { KitMesh } from "./flintlockKit";

export const MAX_ANISOTROPY = 4;

/** Sets a loaded texture up for the arena: repeat wrap, sRGB on diffuse only, anisotropy ≤ 4 (L3). */
export function setupTexture(t: THREE.Texture, diffuse: boolean, maxAniso: number): THREE.Texture {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = diffuse ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = Math.max(1, Math.min(MAX_ANISOTROPY, maxAniso));
  t.needsUpdate = true;
  return t;
}

function geometry(d: MeshData & { col?: number[] }): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(d.pos, 3));
  if (d.col) g.setAttribute("color", new THREE.Float32BufferAttribute(d.col, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(d.nrm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(d.uv, 2));
  g.setIndex(d.idx);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** The stoneShader's world-space grain, made instance-aware: its patch reads the model matrix only, so on an
 *  InstancedMesh every instance would sample the same local grain. Same look, per-instance world position. */
export const STONE_GRAIN_VS = "vGPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vGNorm = normalize(mat3(modelMatrix) * objectNormal);";
export const STONE_GRAIN_VS_INSTANCED = `
#ifdef USE_INSTANCING
vGPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vGNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
${STONE_GRAIN_VS}
#endif`;

/** A kit piece material: a neutral grey (no map: the kit's colormap is never loaded, so no Kenney colour) under
 *  stoneShader, its grain the arena's dressed stone in world space at the set's repeat. */
export function kitMaterial(shade: number, grain: THREE.Texture, repeat: number): THREE.MeshStandardMaterial {
  const m = stone(new THREE.MeshStandardMaterial({ color: new THREE.Color(shade, shade, shade) }), grain, 1 / repeat) as THREE.MeshStandardMaterial;
  const inner = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    inner.call(m, sh, r);
    if (!sh.vertexShader.includes(STONE_GRAIN_VS)) throw new Error("stoneShader grain patch changed");
    sh.vertexShader = sh.vertexShader.replace(STONE_GRAIN_VS, STONE_GRAIN_VS_INSTANCED);
  };
  m.customProgramCacheKey = () => "stone-paint-instanced";
  return m;
}

/** The skirt's large-scale break-up (CTF Quarry edge review: no repeat grid at 32:9): the diffuse is multiplied by a
 *  blurred (mip-biased) sample of itself at SKIRT_MACRO.scale, turned 37 deg, so broad light and dark patches several
 *  repeats wide drift across the tiling. Same texture, no extra fetch or file; one extra lookup per pixel. */
export const SKIRT_MACRO = { scale: 0.23, bias: 6, gain: 0.6 };
export function skirtMacro(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
#ifdef USE_MAP
  {
    vec2 muv = mat2(0.7986, -0.6018, 0.6018, 0.7986) * vMapUv * ${SKIRT_MACRO.scale.toFixed(3)} + vec2(0.37, 0.11);
    vec3 macroC = texture2D(map, muv, ${SKIRT_MACRO.bias.toFixed(1)}).rgb;
    vec3 meanC = texture2D(map, vMapUv, 16.0).rgb; // the top mip: the texture's mean colour
    float k = dot(macroC, vec3(0.2126, 0.7152, 0.0722)) / max(1e-3, dot(meanC, vec3(0.2126, 0.7152, 0.0722)));
    diffuseColor.rgb *= clamp(1.0 + (k - 1.0) * ${SKIRT_MACRO.gain.toFixed(2)}, 0.55, 1.45);
  }
#endif`);
  };
  m.customProgramCacheKey = () => "skirt-macro";
  return m;
}

/** The renderer calls the load gate needs (a WebGLRenderer, or a stub in tests). */
export type GateRenderer = { initTexture(t: THREE.Texture): void; compile(s: THREE.Object3D, c: THREE.Camera): unknown;
  compileAsync?(s: THREE.Object3D, c: THREE.Camera): Promise<unknown> };

export class ArenaView {
  readonly group = new THREE.Group();
  readonly floors: THREE.Mesh[] = [];
  readonly materials: THREE.Material[] = [];
  readonly textures: THREE.Texture[];
  private geos: THREE.BufferGeometry[] = [];

  readonly kit: THREE.InstancedMesh[] = [];
  /** Where the flag rooms' pieces stand (flintlockProps.ts draws the flags, banners and the braziers' fire there). */
  readonly rooms: Rooms;

  /** `tex`: the loaded textures by URL (arenaTextureUrls of this arena); `kit`: the castle kit pieces (kit arenas);
   *  `brazier`: the geometry-only stone fire pit (flintlockRooms.ts BRAZIER_PATH). */
  constructor(readonly layout: Layout, tex: Map<string, THREE.Texture>, maxAniso: number, kit: Kit | null = null,
    brazier: KitMesh | null = null) {
    const arena = layout.arena, look = ARENA_LOOK[arena], sets = ARENA_TEXTURES[arena];
    this.group.name = `arena:${arena}`;
    this.textures = [...tex.values()];
    const get = (u: string | undefined, diffuse: boolean) => {
      if (!u) return null;
      const t = tex.get(u);
      if (!t) throw new Error(`arena texture missing: ${u}`);
      return setupTexture(t, diffuse, maxAniso);
    };
    for (const s of [...sets.sets, sets.skirt]) { get(s.diffuse, true); get(s.normal, false); }
    const std = (s: TexSet, shade: number, rough: number) => this.mat(new THREE.MeshStandardMaterial({
      map: get(s.diffuse, true), normalMap: get(s.normal, false), color: new THREE.Color(shade, shade, shade), roughness: rough, metalness: 0,
      normalScale: new THREE.Vector2(look.normalScale, look.normalScale) }));
    const [floorSet, stoneSet] = sets.sets;
    const M = arenaMeshes(layout);
    M.floors.forEach((d, lv) => {
      if (!d.idx.length) return;
      const r = Array.isArray(floorSet.roughness) ? floorSet.roughness[lv] : floorSet.roughness;
      const mesh = this.add(d, std(floorSet, look.floorShade[lv], r), `floor${lv}`);
      if (mesh) this.floors[lv] = mesh;
    });
    // step 7: the ground beyond the walls (no void at the edge), diffuse only, 4 pieces culled on their own; big
    // vertex-colour patches (skirtColour) on top of the macro blend
    const skirtMat = skirtMacro(std(sets.skirt, look.skirtShade, 1));
    skirtMat.vertexColors = true;
    M.skirt.forEach((d, i) => this.add(d, skirtMat, `skirt${i}`));
    const stoneMat = std(stoneSet, look.stoneShade, stoneSet.roughness as number);
    this.add(M.cliffs, stoneMat, "cliffs");
    this.add(M.shelf, stoneMat, "shelf"); // Quarry: the rim shelf's rock face down to the wall tops
    if (!layout.kit) { // Quarry: rock blocks, steps, lips and scatter in the rock set
      const R = rockMeshes(layout);
      this.add(R.blocks, stoneMat, "rock:blocks");
      this.add(R.steps, stoneMat, "rock:steps");
      this.add(R.lips, std(stoneSet, look.lipShade ?? look.stoneShade, stoneSet.roughness as number), "rock:lips");
      if (R.scatter.at.length) this.addScatter(R.scatter.mesh, R.scatter.at, stoneMat);
    }
    if (layout.kit) {
      if (!kit) throw new Error("arena kit missing");
      const grain = get(stoneSet.diffuse, true)!;
      for (const d of kitMeshes(layout, kit)) this.addKit(d, this.mat(kitMaterial(look.kitShade![d.kind], grain, stoneSet.repeat)));
    }
    // the flag rooms: braziers and banner poles in the arena's stone set (no texture set added), the ash bed dark
    this.rooms = roomLayout(layout);
    if (layout.bases.length) {
      if (!brazier) throw new Error("brazier missing");
      const m = std(stoneSet, look.stoneShade, stoneSet.roughness as number);
      m.vertexColors = true;
      this.add(roomStoneMesh(this.rooms, brazier, stoneSet), m, "rooms:stone");
    }
    this.group.matrixAutoUpdate = false;
  }

  private mat<T extends THREE.Material>(m: T): T { this.materials.push(m); return m; }
  private geo(g: THREE.BufferGeometry) { g.computeBoundingSphere(); this.geos.push(g); return g; }

  /** One InstancedMesh per kit piece kind (one draw call), static. */
  private addKit(d: KitDraw, m: THREE.Material) {
    const g = this.geo(geometry(d.mesh));
    paintAttr(g, false); // all stone: nothing takes a player colour
    const im = new THREE.InstancedMesh(g, m, d.at.length);
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), mx = new THREE.Matrix4();
    d.at.forEach((a, i) => im.setMatrixAt(i, mx.compose(new THREE.Vector3(a.x, a.y, a.z), q.setFromAxisAngle(up, a.rotY), one)));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.name = `kit:${d.kind}`;
    im.matrixAutoUpdate = false;
    im.updateMatrix();
    this.kit.push(im);
    this.group.add(im);
  }

  /** The scatter rocks: one InstancedMesh (one draw call), static. */
  private addScatter(d: MeshData, at: ScatterAt[], m: THREE.Material) {
    const im = new THREE.InstancedMesh(this.geo(geometry(d)), m, at.length);
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), mx = new THREE.Matrix4();
    at.forEach((a, i) => im.setMatrixAt(i, mx.compose(new THREE.Vector3(a.x, a.y, a.z), q.setFromAxisAngle(up, a.rotY), new THREE.Vector3(a.sx, a.sy, a.sz))));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.name = "rock:scatter";
    im.matrixAutoUpdate = false;
    im.updateMatrix();
    this.group.add(im);
  }

  private add(d: MeshData, m: THREE.Material, name: string): THREE.Mesh | null {
    if (!d.idx.length) return null;
    const mesh = new THREE.Mesh(this.geo(geometry(d)), m);
    mesh.name = name;
    mesh.matrixAutoUpdate = false; // static (L6)
    mesh.updateMatrix();
    this.group.add(mesh);
    return mesh;
  }

  /** Sets the scene's two lights, sky (clear colour = fog colour) and exposure to this arena's look. */
  applyLook(sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, fog: THREE.Fog | null,
    renderer: { setClearColor(c: THREE.ColorRepresentation): void; toneMappingExposure: number }) {
    const look = ARENA_LOOK[this.layout.arena];
    sun.color.set(look.sun.color);
    sun.intensity = look.sun.intensity;
    const T = this.layout.heights.tile, cx = (this.layout.heights.cols * T) / 2, cz = (this.layout.heights.rows * T) / 2;
    const [x, y, z] = sunPosition(look.sun.elevDeg, look.sun.azDeg);
    sun.position.set(cx + x, y, cz + z);
    sun.target.position.set(cx, 0, cz);
    sun.target.updateMatrixWorld();
    hemi.color.set(look.hemi.sky);
    hemi.groundColor.set(look.hemi.ground);
    hemi.intensity = look.hemi.intensity;
    fog?.color.set(look.sky);
    renderer.setClearColor(look.sky);
    renderer.toneMappingExposure = look.exposure;
  }

  /** L4: upload every texture and compile every material now (inside the gate), so the first frame has no stall. */
  prepare(r: GateRenderer, scene: THREE.Object3D, camera: THREE.Camera): Promise<void> {
    for (const t of this.textures) r.initTexture(t);
    // compileAsync waits for the driver to finish linking (parallel shader compile): the kit's stone program took
    // ~290 ms on the first frame with a plain compile() (step 4 harness)
    return Promise.resolve(r.compileAsync ? r.compileAsync(scene, camera) : r.compile(scene, camera)).then(() => undefined);
  }


  dispose() {
    this.group.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
