// Flamethrower jets: a soft channel of fire drawn with a shader (bluish-white core, yellow, then orange edges and
// tip, smooth gradients, flickering noise scrolling outward). Wisps and smoke come from the caller's particles.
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
  // Colour: bluish-white core -> warm white -> yellow -> orange -> deep red at the edges and tip, all blended.
  float heat = clamp(d * 1.05 + u * 0.3 - 0.05, 0.0, 1.0);
  vec3 blue = vec3(0.22, 0.42, 1.0);
  vec3 pale = vec3(0.55, 0.7, 1.0);
  vec3 yellow = vec3(1.0, 0.85, 0.3);
  vec3 orange = vec3(1.0, 0.48, 0.08);
  vec3 red = vec3(0.8, 0.16, 0.03);
  vec3 col = mix(blue, pale, smoothstep(0.05, 0.25, heat));
  col = mix(col, yellow, smoothstep(0.2, 0.45, heat));
  col = mix(col, orange, smoothstep(0.42, 0.7, heat));
  col = mix(col, red, smoothstep(0.7, 1.0, heat));
  float core = 1.0 - smoothstep(0.0, 0.4, heat);
  gl_FragColor = vec4(col * (1.0 + 0.15 * (1.0 - core)), clamp(alpha * 1.15, 0.0, 1.0));
}`;

type Jet = { group: THREE.Group; mat: THREE.ShaderMaterial; power: number; on: boolean };

export type JetInput = { id: number; x: number; y: number; z: number; aim: number; range: number; coneDegrees: number };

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
      uniforms: { uTime: { value: 0 }, uSeed: { value: (id * 7.31) % 10 }, uPower: { value: 0 } },
    });
    const group = new THREE.Group();
    // A tapered ribbon (narrow at the nozzle, wide at the end), flat and a crossed upright copy so it reads from
    // any camera angle. Local x: 0..1 along the jet; z: -0.5..0.5 across.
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
    const flat = new THREE.Mesh(geo, mat);
    const upright = new THREE.Mesh(geo, mat);
    upright.rotation.x = Math.PI / 2;
    upright.scale.set(1, 1, 5);
    flat.renderOrder = upright.renderOrder = 3;
    flat.frustumCulled = upright.frustumCulled = false;
    group.add(flat, upright);
    return { group, mat, power: 0, on: false };
  }
}
