// The monster spawn (owner: "is it a cave? a hole in the ground? its unfamiliar"): a mossy rock hill with a dark cave
// mouth facing the road. Photo-scanned rock (public/textures/rock_*, Poly Haven mossy_rock, CC0).
import * as THREE from "three";

/** Size of the hill and its mouth, metres. The mouth faces +z (towards the road and the camera). */
export const CAVE = { hillR: 19, hillH: 13, mouthW: 15, mouthH: 9.5, back: 13, lean: 0.35 };

/** z of the cliff face at height y (the face leans back as it rises). */
export const faceZ = (y: number) => -y * CAVE.lean;

function hash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
/** Smooth 3D value noise in 0..1 (deterministic: the cave looks the same for everyone). */
export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(fx), v = s(fy), w = s(fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(ix + dx, iy + dy, iz + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}

/** Pushes vertices in or out along their normal by layered noise: smooth shapes become lumpy rock. */
export function roughen(geo: THREE.BufferGeometry, amount: number, scale: number, seed = 0): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  geo.computeVertexNormals();
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = noise3(x * scale + seed, y * scale, z * scale) * 0.65 + noise3(x * scale * 2.7, y * scale * 2.7 + seed, z * scale * 2.7) * 0.35;
    const d = (n - 0.5) * 2 * amount * Math.min(1, y / 1.5 + 0.2); // keep the base on the ground
    pos.setXYZ(i, x + nor.getX(i) * d, y + nor.getY(i) * d, z + nor.getZ(i) * d);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

export function rockMaterial(maxAnisotropy: number, repeat = 3): THREE.MeshStandardMaterial {
  const base = (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");
  const loader = new THREE.TextureLoader();
  const load = (k: string) => {
    const t = loader.load(`${base}textures/rock_${k}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = maxAnisotropy;
    if (k === "color") t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return new THREE.MeshStandardMaterial({ map: load("color"), normalMap: load("normal"), roughness: 0.95, envMapIntensity: 0.3 });
}

/** Darkness inside the mouth: black in the middle, fading to the rock's shadow at the rim. */
function mouthTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 128, 4, 64, 128, 120);
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(0.7, "rgba(8,6,5,1)");
  grad.addColorStop(1, "rgba(30,24,18,0.0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Arch outline of the mouth (flat bottom on the ground). */
export function mouthShape(w = CAVE.mouthW, h = CAVE.mouthH): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.bezierCurveTo(-w / 2, h * 0.75, -w * 0.3, h, 0, h);
  s.bezierCurveTo(w * 0.3, h, w / 2, h * 0.75, w / 2, 0);
  s.lineTo(-w / 2, 0);
  return s;
}

export function buildCave(maxAnisotropy: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "cave";
  const rock = rockMaterial(maxAnisotropy, 1.2);

  // The hill: a lumpy dome cut off in front by a steep cliff face that holds the mouth. Built from an evenly divided
  // sphere (no pole pinch) and textured from above, as the game camera sees it.
  const hillGeo = new THREE.IcosahedronGeometry(CAVE.hillR, 24);
  const p = hillGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 1.25;
    const y = Math.max(0, p.getY(i)) * (CAVE.hillH / CAVE.hillR);
    const z = Math.min(p.getZ(i) * 0.85 - CAVE.back, faceZ(y)); // the cliff face
    p.setXYZ(i, x, y, z);
  }
  const uv = hillGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 12, (p.getZ(i) - p.getY(i) * 0.8) / 12);
  roughen(hillGeo, 1.6, 0.13, 3);
  const hill = new THREE.Mesh(hillGeo, rockMaterial(maxAnisotropy, 1));
  hill.castShadow = hill.receiveShadow = true;
  g.add(hill);

  // The mouth: a dark arch on the hill's face, plus a short dark tunnel so it reads as depth from above.
  const tunnelGeo = new THREE.ExtrudeGeometry(mouthShape(CAVE.mouthW * 0.92, CAVE.mouthH * 0.92), { depth: 10, bevelEnabled: false, curveSegments: 16 });
  tunnelGeo.translate(0, 0, -10);
  const dark = new THREE.MeshBasicMaterial({ color: "#050403" });
  const lean = Math.atan(CAVE.lean);
  const tunnel = new THREE.Mesh(tunnelGeo, dark);
  tunnel.position.z = 0.4;
  tunnel.rotation.x = -lean;
  g.add(tunnel);
  const mouth = new THREE.Mesh(new THREE.ShapeGeometry(mouthShape(), 24),
    new THREE.MeshBasicMaterial({ map: mouthTexture(), transparent: true, depthWrite: false }));
  mouth.position.z = 0.7;
  mouth.rotation.x = -lean;
  g.add(mouth);

  // Rim: boulders framing the arch, and a few tumbled ones in front.
  const rimGeo = new THREE.IcosahedronGeometry(1, 3);
  roughen(rimGeo, 0.25, 1.6, 7);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (i / (n - 1));
    const r = 2.6 + 0.9 * hash(i, 1, 2);
    const b = new THREE.Mesh(rimGeo, rock);
    const y = Math.sin(a) * (CAVE.mouthH + 0.4) * 0.98;
    b.position.set(Math.cos(a) * (CAVE.mouthW / 2 + 0.6), y, faceZ(y) + 0.6);
    b.scale.set(r * 1.5, r * 1.05, r * 0.55); // flat slabs set into the cliff, not balls
    b.rotation.set(-Math.atan(CAVE.lean), 0, a - Math.PI / 2 + (hash(i, 3, 1) - 0.5) * 0.5);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
  }
  for (const [x, z, r] of [[-11, 3, 2.4], [10.5, 2.5, 1.9], [-8.5, 6, 1.3], [12.5, 5.5, 1.1]]) {
    const b = new THREE.Mesh(rimGeo, rock);
    b.position.set(x, r * 0.45, z);
    b.scale.set(r * 1.3, r * 0.9, r);
    b.rotation.y = x;
    b.castShadow = b.receiveShadow = true;
    g.add(b);
  }
  return g;
}
