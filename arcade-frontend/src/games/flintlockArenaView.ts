// Flintlock Flags arena, drawn (level art plan 2026-12-11 step 3; tech L1-L8): the layout's mesh data
// (flintlockArena.ts) as a few static meshes: one textured floor per level, the cliff faces, and the temporary box
// walls, box ramps, railings and base rings (gone in steps 4-6). Built once at match start, never touched per frame
// (matrixAutoUpdate off), no lights of its own (the scene's sun + hemisphere are set from ARENA_LOOK), no shadows.
// Textures come in through the load gate (flintlockScene.ts) and are uploaded + compiled before the first frame.
import * as THREE from "three";
import { ARENA_LOOK, BASE_SEGMENTS, arenaMeshes, sunPosition, type Layout, type MeshData } from "./flintlockArena";
import { ARENA_TEXTURES, type TexSet } from "./flintlockArenaTextures";
import { TEAM } from "./flintlockLogic";

export const MAX_ANISOTROPY = 4;

/** Sets a loaded texture up for the arena: repeat wrap, sRGB on diffuse only, anisotropy ≤ 4 (L3). */
export function setupTexture(t: THREE.Texture, diffuse: boolean, maxAniso: number): THREE.Texture {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = diffuse ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = Math.max(1, Math.min(MAX_ANISOTROPY, maxAniso));
  t.needsUpdate = true;
  return t;
}

function geometry(d: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(d.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(d.nrm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(d.uv, 2));
  g.setIndex(d.idx);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** The renderer calls the load gate needs (a WebGLRenderer, or a stub in tests). */
export type GateRenderer = { initTexture(t: THREE.Texture): void; compile(s: THREE.Object3D, c: THREE.Camera): unknown };

export class ArenaView {
  readonly group = new THREE.Group();
  readonly floors: THREE.Mesh[] = [];
  readonly materials: THREE.Material[] = [];
  readonly textures: THREE.Texture[];
  private geos: THREE.BufferGeometry[] = [];

  /** `tex`: the loaded textures by URL (arenaTextureUrls of this arena). */
  constructor(readonly layout: Layout, tex: Map<string, THREE.Texture>, maxAniso: number) {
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
      this.floors[lv] = mesh;
    });
    const stone = std(stoneSet, look.stoneShade, stoneSet.roughness as number);
    this.add(M.cliffs, stone, "cliffs");
    this.add(M.walls, stone, "walls"); // temporary (steps 4/5)
    this.add(M.ramps, stone, "ramps"); // temporary (steps 4/5)
    this.add(M.rails, this.mat(new THREE.MeshStandardMaterial({ color: "#9aa3ab", metalness: 0.6, roughness: 0.4 })), "rails"); // temporary
    // temporary until step 6: the flag rooms' team ring and glow disc
    layout.bases.forEach((b, t) => {
      const ringG = this.geo(new THREE.RingGeometry(b.r - 10, b.r, BASE_SEGMENTS));
      const discG = this.geo(new THREE.CircleGeometry(b.r, BASE_SEGMENTS));
      const ring = new THREE.Mesh(ringG, this.mat(new THREE.MeshBasicMaterial({ color: TEAM[t], transparent: true, opacity: 0.9, side: THREE.DoubleSide })));
      const glow = new THREE.Mesh(discG, this.mat(new THREE.MeshBasicMaterial({ color: TEAM[t], transparent: true, opacity: 0.18, depthWrite: false })));
      ring.rotation.x = glow.rotation.x = -Math.PI / 2;
      ring.position.set(b.x, b.y + 1.5, b.z);
      glow.position.set(b.x, b.y + 1, b.z);
      for (const o of [ring, glow]) { o.name = `base${t}`; o.updateMatrix(); o.matrixAutoUpdate = false; this.group.add(o); }
    });
    this.group.matrixAutoUpdate = false;
  }

  private mat<T extends THREE.Material>(m: T): T { this.materials.push(m); return m; }
  private geo(g: THREE.BufferGeometry) { g.computeBoundingSphere(); this.geos.push(g); return g; }

  private add(d: MeshData, m: THREE.Material, name: string): THREE.Mesh {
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
  prepare(r: GateRenderer, scene: THREE.Object3D, camera: THREE.Camera) {
    for (const t of this.textures) r.initTexture(t);
    r.compile(scene, camera);
  }

  dispose() {
    this.group.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
