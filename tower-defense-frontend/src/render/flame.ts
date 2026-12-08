// Flamethrower jets: a soft channel of fire drawn with a shader (blue at the nozzle, yellow-white core, orange body,
// red edges and tip, smooth gradients, flickering noise scrolling outward). Wisps and smoke come from the caller's particles.
import * as THREE from "three";

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uPower;
uniform float uFrost;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  float u = vUv.x;               // 0 at the nozzle .. 1 at the end of the range
  float v = vUv.y * 2.0 - 1.0;   // -1 .. 1 across
  // Turbulence scrolling away from the nozzle; stronger further out.
  float n = fbm(vec2(u * 5.0 - uTime * 4.2, v * 1.7 + uSeed));
  float n2 = fbm(vec2(u * 11.0 - uTime * 7.0, v * 3.1 - uSeed));
  float d = abs(v) + (n - 0.5) * (0.35 + 0.9 * u) + (n2 - 0.5) * 0.25 * u;  // distance from the core, ragged edges
  float body = pow(1.0 - smoothstep(0.15, 1.0, d), 0.45);
  float start = smoothstep(0.0, 0.06, u);
  float tip = 1.0 - smoothstep(0.55 + 0.25 * n, 1.0, u);
  float alpha = body * start * tip * uPower;
  // Colour: a blue-white flicker only at the nozzle, then a yellow-white core, orange body, deep red edges and tip.
  float heat = clamp(d * 1.15 + u * 0.55 - 0.05, 0.0, 1.0);
  vec3 white = vec3(1.0, 0.95, 0.75);
  vec3 yellow = vec3(1.0, 0.78, 0.22);
  vec3 orange = vec3(1.0, 0.42, 0.06);
  vec3 red = vec3(0.7, 0.12, 0.02);
  vec3 col = mix(white, yellow, smoothstep(0.1, 0.35, heat));
  col = mix(col, orange, smoothstep(0.3, 0.6, heat));
  col = mix(col, red, smoothstep(0.62, 0.95, heat));
  float nozzle = (1.0 - smoothstep(0.0, 0.14, u)) * (1.0 - smoothstep(0.0, 0.35, abs(v)));
  col = mix(col, vec3(0.45, 0.62, 1.0), nozzle * 0.8);
  // frost breath (Castle Squabble's ice dragon): the same jet in white, ice blue and deep blue
  vec3 frost = mix(vec3(0.95, 0.98, 1.0), vec3(0.55, 0.82, 1.0), smoothstep(0.1, 0.45, heat));
  frost = mix(frost, vec3(0.18, 0.42, 0.95), smoothstep(0.5, 0.95, heat));
  col = mix(col, frost, uFrost);
  // Brighter where it's hot (for the bloom); the outer flames thin out into see-through tongues.
  float glowAmt = 0.9 + 0.5 * (1.0 - smoothstep(0.0, 0.45, heat));
  float tongues = mix(1.0, smoothstep(0.25, 0.65, n2 + 0.25 * (1.0 - heat)), smoothstep(0.45, 0.9, heat));
  gl_FragColor = vec4(col * glowAmt, clamp(alpha * 1.15 * tongues, 0.0, 1.0));
}`;

type Jet = { group: THREE.Group; mat: THREE.ShaderMaterial; power: number; on: boolean };

export type JetInput = { id: number; x: number; y: number; z: number; aim: number; range: number; coneDegrees: number; frost?: boolean };

export class FlameJets {
  readonly group = new THREE.Group();
  private jets = new Map<number, Jet>();

  /** Firing jets for this frame; others fade out and are removed. */
  update(firing: JetInput[], t: number, dt: number) {
    const seen = new Set<number>();
    for (const f of firing) {
      seen.add(f.id);
      let jet = this.jets.get(f.id);
      if (!jet) {
        jet = this.make(f.id);
        this.jets.set(f.id, jet);
        this.group.add(jet.group);
      }
      jet.on = true;
      jet.mat.uniforms.uFrost.value = f.frost ? 1 : 0;
      const half = Math.tan(((f.coneDegrees || 40) * Math.PI) / 360) * f.range;
      jet.group.position.set(f.x, f.y + 1.2, f.z);
      jet.group.rotation.set(0, -f.aim, 0);
      jet.group.scale.set(f.range * 1.05, 1, half * 1.25); // a channel: narrower than the damage cone
    }
    for (const [id, jet] of this.jets) {
      if (!seen.has(id)) jet.on = false;
      jet.power += ((jet.on ? 1 : 0) - jet.power) * Math.min(1, dt * (jet.on ? 14 : 8));
      jet.mat.uniforms.uTime.value = t;
      jet.mat.uniforms.uPower.value = jet.power;
      jet.group.visible = jet.power > 0.01;
      if (!jet.on && jet.power < 0.01) {
        this.group.remove(jet.group);
        jet.mat.dispose();
        this.jets.delete(id);
      }
    }
  }

  private make(id: number): Jet {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.NormalBlending, toneMapped: false,
      uniforms: { uTime: { value: 0 }, uSeed: { value: (id * 7.31) % 10 }, uPower: { value: 0 }, uFrost: { value: 0 } },
    });
    const group = new THREE.Group();
    // A tapered ribbon (narrow at the nozzle, wide at the end). Local x: 0..1 along the jet; z: -0.5..0.5 across.
    const geo = new THREE.BufferGeometry();
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const L = 24;
    for (let i = 0; i <= L; i++) {
      const u = i / L;
      const w = 0.04 + 0.96 * Math.pow(u, 0.75);
      pos.push(u, 0, -0.5 * w, u, 0, 0.5 * w);
      uv.push(u, 0, u, 1);
      if (i < L) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    // Only the flat ribbon: the game camera looks down at 54 degrees, where an upright copy showed edge-on as a
    // streaky band of core colours down the middle of the jet (owner: "the interior just looks awful").
    const flat = new THREE.Mesh(geo, mat);
    flat.renderOrder = 3;
    flat.frustumCulled = false;
    group.add(flat);
    return { group, mat, power: 0, on: false };
  }
}

// ------------------------------------------------------------------------------------ burning oil
// Owner: burning oil looked "sparkly" (sparks flying up), not on fire. Now: tongues of flame standing all over the
// slick, each an upright billboard (turns to face the camera) with a flickering fire shader.

const TONGUE_VERT = /* glsl */ `
attribute float aSeed;
varying vec2 vUv;
varying float vSeed;
void main() {
  vUv = uv;
  vSeed = aSeed;
  vec3 center = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float w = length(instanceMatrix[0].xyz);
  float h = length(instanceMatrix[1].xyz);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 p = center + right * position.x * w + vec3(0.0, 1.0, 0.0) * position.y * h;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const TONGUE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying float vSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
void main() {
  float x = vUv.x * 2.0 - 1.0;
  float y = vUv.y;
  float n = fbm(vec2(x * 1.6 + vSeed * 3.1, y * 2.6 - uTime * 3.2 - vSeed));
  float n2 = fbm(vec2(x * 3.5 - vSeed, y * 5.0 - uTime * 5.0));
  float sway = (n - 0.5) * 1.1 * y;               // licks bend more toward the top
  float base = smoothstep(0.0, 0.18, y);          // rounded at the bottom
  float width = (0.35 + 0.65 * base) * pow(1.0 - y, 0.6) * (0.5 + 0.7 * n) + (n2 - 0.5) * 0.25 * y;
  float d = abs(x + sway) / max(width, 0.001);
  float shape = 1.0 - smoothstep(0.55, 1.0, d);
  float fade = smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.45 + 0.35 * n, 1.0, y));
  float a = shape * fade;
  if (a < 0.01) discard;
  float heat = clamp(d * 0.8 + y * 0.95 + 0.08, 0.0, 1.0);
  vec3 col = mix(vec3(1.0, 0.95, 0.72), vec3(1.0, 0.78, 0.22), smoothstep(0.1, 0.35, heat));
  col = mix(col, vec3(1.0, 0.42, 0.06), smoothstep(0.3, 0.6, heat));
  col = mix(col, vec3(0.7, 0.12, 0.02), smoothstep(0.62, 0.95, heat));
  gl_FragColor = vec4(col * (0.9 + 0.35 * (1.0 - heat)), clamp(a * 0.95 * uOpacity, 0.0, 1.0));
}`;

/** Where the flame tongues stand on a burning slick of radius r (same every frame for one slick). */
export function tongueSpots(id: number, r: number, count?: number): { x: number; z: number; size: number; seed: number }[] {
  let s = (id * 2654435761) % 2147483647 || 1;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const n = count ?? Math.max(3, Math.min(10, Math.round(r * r * 0.07) + 2));
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + rnd() * 1.2;
    const d = (i === 0 ? 0 : Math.sqrt(rnd())) * r * 0.75;
    return { x: Math.cos(a) * d, z: Math.sin(a) * d, size: 0.75 + rnd() * 0.5, seed: rnd() * 10 };
  });
}

/** A patch of fire: tongues spread over radius r. `tall` and `tongues` override the slick sizes (burning monsters
 *  use 2 small ones). */
export type BurningSlick = { id: number; x: number; y: number; z: number; r: number; tall?: number; tongues?: number };

export class PuddleFires {
  readonly mesh: THREE.InstancedMesh;
  private mat: THREE.ShaderMaterial;
  private seeds: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private readonly cap: number;

  constructor(capacity = 600, opacity = 1) {
    this.cap = capacity;
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.seeds = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    geo.setAttribute("aSeed", this.seeds);
    this.mat = new THREE.ShaderMaterial({ vertexShader: TONGUE_VERT, fragmentShader: TONGUE_FRAG, transparent: true,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: opacity } } });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  /** Draw the flames of every burning slick this frame. */
  update(slicks: BurningSlick[], t: number) {
    this.mat.uniforms.uTime.value = t;
    let k = 0;
    for (const sl of slicks) {
      const tall = sl.tall ?? 5 + sl.r * 0.7;
      for (const f of tongueSpots(sl.id, sl.r, sl.tongues)) {
        if (k >= this.cap) break;
        const flick = 0.85 + 0.2 * Math.sin(t * 9 + f.seed * 5) + 0.1 * Math.sin(t * 23 + f.seed);
        this.m.compose(this.p.set(sl.x + f.x, sl.y + 0.1, sl.z + f.z), this.q,
          this.sc.set(tall * 0.9 * f.size, tall * f.size * flick, 1));
        this.mesh.setMatrixAt(k, this.m);
        this.seeds.setX(k, f.seed);
        k++;
      }
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.seeds.needsUpdate = true;
  }
}

