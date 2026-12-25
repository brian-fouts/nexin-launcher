// Nexin Nebula's background (docs/art/nexin-nebula.md "The wrapping background"): far stars, a nebula tile and near
// stars, each at its own speed. A layer that moves at factor f and repeats every T world px lines up again after
// crossing the wrap line only when 6,000 x f is a whole number of tiles: nebulaSpace.test.ts holds that.
import { artUrl } from "../artVersion";
import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, Mesh, Points, PlaneGeometry, RepeatWrapping, ShaderMaterial, TextureLoader, Vector2, type Texture } from "three";

export const NEBULA_MAP = 6000;
export const SPACE_LAYERS = {
  far: { f: 1 / 4, tile: 1500, stars: 5200, seed: 41 },
  nebula: { f: 1 / 3, tile: 2000 },
  near: { f: 1 / 2, tile: 3000, stars: 230, seed: 97 },
} as const;
/** How much brighter the nebula file is than the sky (tools/nebula/space.py GAIN). */
export const NEBULA_GAIN = 2.5;

/** A layer's offset inside its tile for a camera position: the same on both sides of the wrap line. */
export const layerShift = (cam: number, f: number, tile: number) => { const s = (cam * f) % tile; return s < 0 ? s + tile : s; };

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export interface Star { x: number; y: number; size: number; bright: number; tint: number; flare: number }
/** A layer's stars: the same every time (fixed seed). Far: thousands of faint points, none that stands out. */
export function starField(layer: "far" | "near"): Star[] {
  const L = SPACE_LAYERS[layer], r = rng(L.seed), out: Star[] = [];
  for (let i = 0; i < L.stars; i++) {
    const x = r() * L.tile, y = r() * L.tile, b = r(), c = r();
    if (layer === "far") out.push({ x, y, size: 1.15 + 0.5 * b, bright: 0.16 + 0.55 * b ** 4, tint: c, flare: 0 });
    else { const big = b > 0.93; out.push({ x, y, size: big ? 7 + 4 * r() : 1.6 + 1.1 * b, bright: big ? 0.85 : 0.35 + 0.5 * b * b, tint: c, flare: big ? 1 : 0 }); }
  }
  return out;
}

const STAR_VS = `
  attribute vec4 aStar; attribute vec2 aKind;
  uniform vec2 uShift, uHalf; uniform float uTile, uPx;
  varying vec4 vS; varying float vT;
  void main() {
    vec2 p = mod(position.xy - uShift + uTile * 0.5, uTile) - uTile * 0.5;
    p -= aKind.x * sign(p) * uTile * vec2(1.0, 0.0);   // the second copy: a tile narrower than the view repeats at its edge
    gl_Position = vec4(p.x / uHalf.x, -p.y / uHalf.y, 0.9999, 1.0);   // behind everything
    gl_PointSize = aStar.x * uPx; vS = aStar; vT = aKind.y;
  }`;
const STAR_FS = `
  varying vec4 vS; varying float vT;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q);
    float a = vS.w > 0.5
      ? exp(-d * 26.0) + 0.42 * (exp(-abs(q.y) * 26.0) * exp(-abs(q.x) * 4.2) + exp(-abs(q.x) * 26.0) * exp(-abs(q.y) * 4.2)) * smoothstep(1.0, 0.4, d) + 0.10 * exp(-d * 5.0)
      : exp(-d * 1.9) * smoothstep(1.0, 0.55, d);
    vec3 c = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.95, 0.88), smoothstep(0.35, 0.95, vT));
    gl_FragColor = vec4(c * vS.y * a, 1.0);
  }`;

function starPoints(layer: "far" | "near"): Points<BufferGeometry, ShaderMaterial> {
  const L = SPACE_LAYERS[layer], stars = starField(layer), copies = L.tile < 1700 ? 2 : 1, n = stars.length * copies;
  const pos = new Float32Array(n * 3), a = new Float32Array(n * 4), k = new Float32Array(n * 2);
  stars.forEach((s, i) => { for (let c = 0; c < copies; c++) { const j = i + c * stars.length;
    pos[j * 3] = s.x; pos[j * 3 + 1] = s.y; a.set([s.size, s.bright, 0, s.flare], j * 4); k.set([c, s.tint], j * 2); } });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3)); g.setAttribute("aStar", new BufferAttribute(a, 4)); g.setAttribute("aKind", new BufferAttribute(k, 2));
  const m = new ShaderMaterial({ vertexShader: STAR_VS, fragmentShader: STAR_FS, depthTest: true, depthWrite: false, transparent: true, blending: AdditiveBlending,
    uniforms: { uShift: { value: new Vector2() }, uHalf: { value: new Vector2(1, 1) }, uTile: { value: L.tile }, uPx: { value: 1 } } });
  const p = new Points(g, m); p.frustumCulled = false; return p;
}

export class NebulaSpace {
  readonly group = new Group();
  private sky: Mesh<PlaneGeometry, ShaderMaterial>;
  private far = starPoints("far");
  private near = starPoints("near");
  private constructor(tex: Texture) {
    tex.wrapS = tex.wrapT = RepeatWrapping;
    this.sky = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ depthTest: false, depthWrite: false,
      uniforms: { t: { value: tex }, uShift: { value: new Vector2() }, uHalf: { value: new Vector2(1, 1) } },
      vertexShader: `uniform vec2 uShift, uHalf; varying vec2 vUv;
        void main() { vUv = (uShift + vec2(position.x, -position.y) * uHalf) / ${SPACE_LAYERS.nebula.tile.toFixed(1)}; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      // a little noise under one brightness step hides the bands dark skies get on 8-bit screens
      fragmentShader: `uniform sampler2D t; varying vec2 vUv;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() { gl_FragColor = vec4(texture2D(t, vUv).rgb / ${NEBULA_GAIN.toFixed(1)} + (h(gl_FragCoord.xy) + h(gl_FragCoord.xy + 7.7) - 1.0) / 255.0, 1.0); }` }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -30; this.far.renderOrder = -29; this.near.renderOrder = -28;
    this.group.add(this.sky, this.far, this.near);
  }
  static async load(): Promise<NebulaSpace> { return new NebulaSpace(await new TextureLoader().loadAsync(artUrl("/art-textures/nebula/space_nebula.webp"))); }
  /** Camera at (x, y) on the map, the view's half size in world px, and drawing-buffer px per CSS px. */
  update(x: number, y: number, halfW: number, halfH: number, dpr: number) {
    const L = SPACE_LAYERS, s = this.sky.material.uniforms;
    s.uShift.value.set(layerShift(x, L.nebula.f, L.nebula.tile), layerShift(y, L.nebula.f, L.nebula.tile)); s.uHalf.value.set(halfW, halfH);
    for (const [p, l] of [[this.far, L.far], [this.near, L.near]] as const) {
      const u = p.material.uniforms;
      u.uShift.value.set(layerShift(x, l.f, l.tile), layerShift(y, l.f, l.tile)); u.uHalf.value.set(halfW, halfH); u.uPx.value = dpr;
    }
  }
}
