// Low-poly models: the 12 towers, the player's character, monsters (instanced) and health bars (instanced).
import * as THREE from "three";

const std = (color: THREE.ColorRepresentation, o: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.6, flatShading: true, ...o });
const glow = (color: THREE.ColorRepresentation, intensity = 2.2) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.3, toneMapped: false });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function flat(m: THREE.Mesh) {
  m.rotation.x = Math.PI / 2;
  return m;
}

function turn(m: THREE.Mesh, x: number, y: number) {
  m.rotation.set(x, y, 0);
  return m;
}

export type TowerModel = {
  root: THREE.Group;
  head: THREE.Group; // rotates to aim (faces +x)
  muzzle: THREE.Object3D; // where shots come from
  pips: THREE.Group;
  setLevel(level: number): void;
  animate(t: number, firing: boolean): void;
};

const plinthMat = std("#9a958b", { roughness: 0.9 });
const plinthTop = std("#b7b0a3", { roughness: 0.85 });
const metal = std("#59606b", { roughness: 0.35, metalness: 0.6 });
const darkMetal = std("#2e3238", { roughness: 0.4, metalness: 0.7 });
const brass = std("#c9a24a", { roughness: 0.3, metalness: 0.8 });
const copper = std("#c67a3c", { roughness: 0.3, metalness: 0.85 });
const pipMat = glow("#ffd76a", 1.6);

export function buildTower(type: string, color: string): TowerModel {
  const root = new THREE.Group();
  const head = new THREE.Group();
  const muzzle = new THREE.Object3D();
  const c = new THREE.Color(color);
  const body = std(c);
  root.add(mesh(new THREE.CylinderGeometry(4.3, 4.8, 1.6, 8), plinthMat, 0, 0.8, 0));
  root.add(mesh(new THREE.CylinderGeometry(3.8, 4.1, 0.5, 8), plinthTop, 0, 1.85, 0));
  head.position.y = 2.1;
  head.scale.setScalar(1.3);
  root.add(head);
  const pips = new THREE.Group();
  root.add(pips);
  let spin: THREE.Object3D | null = null;
  let bob: THREE.Object3D | null = null;
  let pulse: THREE.MeshStandardMaterial | null = null;

  switch (type) {
    case "machine_gun": {
      head.add(mesh(new THREE.CylinderGeometry(1.8, 2.2, 1.6, 10), metal, 0, 0.8, 0));
      head.add(mesh(new THREE.BoxGeometry(3, 1.6, 2.6), body, 0.4, 2.2, 0));
      for (const z of [-0.6, 0.6]) {
        const barrel = mesh(new THREE.CylinderGeometry(0.22, 0.26, 3.4, 8), darkMetal, 3.2, 2.3, z);
        barrel.rotation.z = Math.PI / 2;
        head.add(barrel);
      }
      head.add(mesh(new THREE.BoxGeometry(1.2, 0.8, 1.4), darkMetal, -1.4, 2.6, 0));
      muzzle.position.set(5, 2.3, 0);
      break;
    }
    case "laser": {
      head.add(mesh(new THREE.CylinderGeometry(0.9, 1.6, 5.5, 6), body, 0, 2.75, 0));
      head.add(flat(mesh(new THREE.TorusGeometry(1.3, 0.25, 6, 16), brass, 0, 5.4, 0)));
      const crystalMat = glow("#3fd8ff", 2.6);
      pulse = crystalMat;
      const crystal = mesh(new THREE.OctahedronGeometry(1.3), crystalMat, 0, 7.1, 0);
      crystal.scale.y = 1.6;
      head.add(crystal);
      spin = crystal;
      muzzle.position.set(0, 7.1, 0);
      break;
    }
    case "flamethrower": {
      head.add(mesh(new THREE.CylinderGeometry(1.9, 2.1, 3.2, 12), body, -0.4, 1.6, 0));
      head.add(mesh(new THREE.SphereGeometry(1.9, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), body, -0.4, 3.2, 0));
      const nozzle = mesh(new THREE.CylinderGeometry(0.45, 0.8, 3.4, 10), darkMetal, 2.4, 2.2, 0);
      nozzle.rotation.z = Math.PI / 2;
      head.add(nozzle);
      head.add(turn(mesh(new THREE.TorusGeometry(0.55, 0.15, 6, 12), brass, 4.1, 2.2, 0), 0, Math.PI / 2));
      for (const z of [-1.3, 1.3]) head.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.8, 10), std("#d9d2c4"), -1.8, 1.6, z));
      muzzle.position.set(4.3, 2.2, 0);
      break;
    }
    case "cannon": {
      head.add(mesh(new THREE.CylinderGeometry(2.2, 2.6, 1.2, 12), wood(), 0, 0.6, 0));
      for (const z of [-1.4, 1.4]) head.add(mesh(new THREE.BoxGeometry(2.4, 2.2, 0.4), wood(), 0, 1.9, z));
      const barrel = mesh(new THREE.CylinderGeometry(0.75, 1.1, 4.6, 14), body, 1.2, 2.9, 0);
      barrel.rotation.z = Math.PI / 2 - 0.3;
      head.add(barrel);
      head.add(mesh(new THREE.SphereGeometry(1.15, 12, 10), body, -0.8, 2.3, 0));
      muzzle.position.set(3.4, 3.6, 0);
      break;
    }
    case "rocket": {
      head.add(mesh(new THREE.CylinderGeometry(1.4, 1.8, 1.4, 10), metal, 0, 0.7, 0));
      const pod = new THREE.Group();
      pod.position.set(0, 2.8, 0);
      pod.rotation.z = 0.35;
      pod.add(mesh(new THREE.BoxGeometry(3.6, 2.6, 2.8), body));
      for (const [y, z] of [[-0.6, -0.65], [-0.6, 0.65], [0.6, -0.65], [0.6, 0.65]]) {
        const tube = mesh(new THREE.CylinderGeometry(0.48, 0.48, 3.8, 10), darkMetal, 0.3, y, z);
        tube.rotation.z = Math.PI / 2;
        pod.add(tube);
        const tip = mesh(new THREE.ConeGeometry(0.42, 0.8, 10), std("#d23b30"), 2.4, y, z);
        tip.rotation.z = -Math.PI / 2;
        pod.add(tip);
      }
      pod.add(mesh(new THREE.BoxGeometry(3.7, 0.4, 2.9), std("#d23b30"), 0, 0, 0));
      head.add(pod);
      muzzle.position.set(2.8, 3.7, 0);
      break;
    }
    case "slime": {
      head.add(mesh(new THREE.CylinderGeometry(2.4, 2, 3.6, 14), std("#6b5b4a"), 0, 1.8, 0));
      for (const y of [0.8, 2.8]) head.add(flat(mesh(new THREE.TorusGeometry(2.3, 0.2, 6, 20), brass, 0, y, 0)));
      const gooMat = glow("#74d13a", 1.3);
      pulse = gooMat;
      const goo = mesh(new THREE.SphereGeometry(2.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), gooMat, 0, 3.6, 0);
      goo.scale.y = 0.45;
      head.add(goo);
      const spout = mesh(new THREE.CylinderGeometry(0.4, 0.6, 2.6, 10), metal, 2.3, 4.2, 0);
      spout.rotation.z = Math.PI / 2 - 0.5;
      head.add(spout);
      muzzle.position.set(3.4, 5, 0);
      break;
    }
    case "plague": {
      const cauldron = mesh(new THREE.SphereGeometry(2.6, 16, 12, 0, Math.PI * 2, Math.PI / 3, (Math.PI * 2) / 3), darkMetal, 0, 3.2, 0);
      head.add(cauldron);
      for (let i = 0; i < 3; i++) {
        const leg = mesh(new THREE.CylinderGeometry(0.25, 0.35, 2), darkMetal, Math.cos(i * 2.1) * 1.8, 0.9, Math.sin(i * 2.1) * 1.8);
        head.add(leg);
      }
      const brewMat = glow("#9be04a", 1.4);
      pulse = brewMat;
      const brew = mesh(new THREE.CircleGeometry(2.15, 20), brewMat, 0, 4.4, 0);
      brew.rotation.x = -Math.PI / 2;
      head.add(brew);
      const skull = mesh(new THREE.SphereGeometry(0.9, 10, 8), std("#e9e1cf"), 0, 5.2, 0);
      head.add(skull);
      bob = skull;
      head.add(flat(mesh(new THREE.TorusGeometry(2.6, 0.25, 6, 20), std(c), 0, 4.4, 0)));
      muzzle.position.set(0, 5.2, 0);
      break;
    }
    case "tesla": {
      head.add(mesh(new THREE.CylinderGeometry(1.2, 1.8, 2, 10), darkMetal, 0, 1, 0));
      head.add(mesh(new THREE.CylinderGeometry(0.55, 0.7, 6, 10), metal, 0, 4, 0));
      for (let i = 0; i < 6; i++) head.add(flat(mesh(new THREE.TorusGeometry(1.4 - i * 0.12, 0.22, 6, 18), copper, 0, 2.4 + i * 0.75, 0)));
      const orbMat = glow("#a6e3ff", 2.4);
      pulse = orbMat;
      head.add(mesh(new THREE.SphereGeometry(1.25, 16, 12), orbMat, 0, 7.6, 0));
      muzzle.position.set(0, 7.6, 0);
      break;
    }
    case "ice": {
      const iceMat = new THREE.MeshStandardMaterial({ color: "#bfefff", emissive: "#5fc8ff", emissiveIntensity: 0.6,
        roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.92, flatShading: true });
      head.add(mesh(new THREE.CylinderGeometry(1.8, 2.2, 1.4, 6), std("#d9e8f0"), 0, 0.7, 0));
      const main = mesh(new THREE.OctahedronGeometry(1.5), iceMat, 0, 4.2, 0);
      main.scale.set(1, 2.4, 1);
      head.add(main);
      for (let i = 0; i < 5; i++) {
        const shard = mesh(new THREE.OctahedronGeometry(0.7), iceMat, Math.cos(i * 1.26) * 1.7, 2.2, Math.sin(i * 1.26) * 1.7);
        shard.scale.set(1, 2.2, 1);
        shard.rotation.set(Math.sin(i) * 0.4, i, Math.cos(i) * 0.4);
        head.add(shard);
      }
      spin = main;
      muzzle.position.set(0, 5.5, 0);
      break;
    }
    case "marker": {
      head.add(mesh(new THREE.CylinderGeometry(0.4, 0.6, 5, 8), darkMetal, 0, 2.5, 0));
      const eye = new THREE.Group();
      eye.position.set(0, 6.2, 0);
      eye.add(mesh(new THREE.SphereGeometry(1.7, 18, 14), std("#f3ece0", { roughness: 0.3 })));
      const iris = mesh(new THREE.SphereGeometry(0.95, 16, 12), glow("#ff3b4e", 2), 1.05, 0, 0);
      iris.scale.x = 0.5;
      eye.add(iris);
      { const pupil = mesh(new THREE.SphereGeometry(0.45, 10, 8), std("#120a0a"), 1.5, 0, 0); pupil.scale.x = 0.4; eye.add(pupil); }
      for (const s of [-1, 1]) {
        const lid = mesh(new THREE.TorusGeometry(1.75, 0.18, 6, 20, Math.PI), darkMetal);
        lid.rotation.set(Math.PI / 2, 0, s > 0 ? 0 : Math.PI);
        eye.add(lid);
      }
      head.add(eye);
      muzzle.position.set(1.8, 6.2, 0);
      break;
    }
    case "oil": {
      head.add(mesh(new THREE.CylinderGeometry(1.7, 1.7, 3.6, 14), std("#2b2622", { roughness: 0.3, metalness: 0.5 }), 0, 1.8, 0));
      for (const y of [0.6, 1.8, 3]) head.add(flat(mesh(new THREE.TorusGeometry(1.72, 0.12, 6, 20), std("#8c2f25"), 0, y, 0)));
      const rig = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = mesh(new THREE.CylinderGeometry(0.14, 0.14, 6.4), metal, Math.cos(a) * 1.6, 5.8, Math.sin(a) * 1.6);
        leg.rotation.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28);
        rig.add(leg);
      }
      head.add(rig);
      const arm = mesh(new THREE.BoxGeometry(5, 0.4, 0.4), std(c.clone().offsetHSL(0, 0, 0.3)), 1, 8.4, 0);
      head.add(arm);
      bob = arm;
      muzzle.position.set(3.4, 8.4, 0);
      break;
    }
    case "beacon": {
      const obelisk = mesh(new THREE.CylinderGeometry(0.6, 1.6, 7.5, 4), std("#e9dcc0", { roughness: 0.4 }), 0, 3.75, 0);
      obelisk.rotation.y = Math.PI / 4;
      head.add(obelisk);
      for (const y of [1.5, 4]) head.add(flat(mesh(new THREE.TorusGeometry(1.45 - y * 0.12, 0.16, 6, 4), brass, 0, y, 0)));
      const gemMat = glow("#ffd25a", 2.8);
      pulse = gemMat;
      const gem = mesh(new THREE.OctahedronGeometry(1.1), gemMat, 0, 8.6, 0);
      head.add(gem);
      spin = gem;
      muzzle.position.set(0, 8.6, 0);
      break;
    }
    default:
      head.add(mesh(new THREE.BoxGeometry(3, 3, 3), body, 0, 1.5, 0));
  }
  head.add(muzzle);

  return {
    root, head, muzzle, pips,
    setLevel(level: number) {
      pips.clear();
      const shown = Math.min(level - 1, 12);
      for (let i = 0; i < shown; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const pip = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), pipMat);
        pip.position.set(Math.cos(a) * 4.45, 1.75, Math.sin(a) * 4.45);
        pips.add(pip);
      }
      const s = 1.3 + Math.min(0.35, (level - 1) * 0.04);
      head.scale.setScalar(s);
    },
    animate(t: number, firing: boolean) {
      if (spin) spin.rotation.y = t * (firing ? 3 : 0.8);
      if (bob) bob.position.y += (Math.sin(t * 2.4) * 0.004);
      if (pulse) pulse.emissiveIntensity = (firing ? 3 : 1.6) + Math.sin(t * 5) * 0.4;
    },
  };
}

function wood() {
  return std("#6b4426", { roughness: 0.85 });
}

// ------------------------------------------------------------------------------------- character
export type Character = { root: THREE.Group; animate(t: number, moving: boolean, heading: number): void };

export function buildCharacter(color: string): Character {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const cloth = std(color, { roughness: 0.7 });
  const skin = std("#f1c9a5", { roughness: 0.7 });
  const leather = std("#5b3a22", { roughness: 0.8 });
  const torso = mesh(new THREE.CapsuleGeometry(1.05, 1.3, 4, 10), cloth, 0, 2.6, 0);
  body.add(torso);
  body.add(mesh(new THREE.SphereGeometry(0.85, 14, 12), skin, 0, 4.3, 0));
  const hood = mesh(new THREE.ConeGeometry(1.05, 1.6, 12), cloth, 0, 5.15, 0);
  body.add(hood);
  body.add(mesh(new THREE.BoxGeometry(1, 1.3, 0.7), leather, -0.95, 2.8, 0)); // backpack (faces +x)
  body.add(flat(mesh(new THREE.TorusGeometry(1.08, 0.14, 6, 16), leather, 0, 2.2, 0)));
  for (const z of [-0.18, 0.18]) body.add(mesh(new THREE.SphereGeometry(0.12, 6, 6), std("#1a1a1a"), 0.72, 4.42, z));
  const legs: THREE.Mesh[] = [];
  for (const z of [-0.45, 0.45]) {
    const leg = mesh(new THREE.CapsuleGeometry(0.32, 0.8, 3, 6), leather, 0, 0.75, z);
    body.add(leg);
    legs.push(leg);
  }
  const hammer = new THREE.Group();
  hammer.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.2), leather, 0, 0, 0));
  hammer.add(mesh(new THREE.BoxGeometry(0.8, 0.5, 0.5), metal, 0, 1.1, 0));
  hammer.position.set(0, 2.6, 1.15);
  hammer.rotation.x = 0.4;
  body.add(hammer);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.7, 40), new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.55, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  root.add(ring);
  return {
    root,
    animate(t: number, moving: boolean, heading: number) {
      body.rotation.y = -heading;
      const k = moving ? 1 : 0;
      legs[0].position.x = Math.sin(t * 14) * 0.45 * k;
      legs[1].position.x = -Math.sin(t * 14) * 0.45 * k;
      body.position.y = moving ? Math.abs(Math.sin(t * 14)) * 0.25 : Math.sin(t * 2) * 0.05;
      ring.scale.setScalar(1 + Math.sin(t * 3) * 0.04);
    },
  };
}

// --------------------------------------------------------------------------------------- monsters
export type MonsterDraw = { x: number; y: number; z: number; heading: number; scale: number; phase: number; color: THREE.Color; frozen: boolean };

/** All monsters in a few instanced meshes (body, belly, eyes, pupils, horns, feet). */
export class MonsterRenderer {
  readonly group = new THREE.Group();
  private parts: { mesh: THREE.InstancedMesh; local: THREE.Matrix4[]; tint: boolean }[] = [];
  private readonly cap: number;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private e = new THREE.Euler();
  private out = new THREE.Matrix4();
  private white = new THREE.Color("#ffffff");

  constructor(capacity = 700) {
    this.cap = capacity;
    const L = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) =>
      new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)),
        new THREE.Vector3(sx, sy, sz));
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, local: THREE.Matrix4[], tint: boolean, shadow = true) => {
      const im = new THREE.InstancedMesh(geo, mat, capacity * local.length);
      im.count = 0;
      im.castShadow = shadow;
      im.frustumCulled = false;
      if (tint) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * local.length * 3), 3);
      this.parts.push({ mesh: im, local, tint });
      this.group.add(im);
    };
    const skin = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.55, flatShading: true });
    add(new THREE.IcosahedronGeometry(1, 2), skin, [L(0, 1.9, 0, 1.9, 1.65, 1.75)], true);
    add(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: "#d9c7f2", roughness: 0.7, flatShading: true }),
      [L(0.9, 1.5, 0, 0.9, 1, 1.2)], false, false);
    add(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: "#fffdf5", roughness: 0.3 }),
      [L(1.45, 2.55, -0.62, 0.48, 0.55, 0.48), L(1.45, 2.55, 0.62, 0.48, 0.55, 0.48)], false, false);
    add(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: "#140a1c" }),
      [L(1.85, 2.55, -0.6, 0.2, 0.28, 0.2), L(1.85, 2.55, 0.6, 0.2, 0.28, 0.2)], false, false);
    add(new THREE.ConeGeometry(0.38, 1.3, 7), new THREE.MeshStandardMaterial({ color: "#f2e6c8", roughness: 0.5, flatShading: true }),
      [L(0.2, 3.55, -0.8, 1, 1, 1, -0.45, 0.2), L(0.2, 3.55, 0.8, 1, 1, 1, 0.45, 0.2)], false, false);
    add(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: "#3b2550", roughness: 0.8, flatShading: true }),
      [L(0.2, 0.35, -0.85, 0.65, 0.4, 0.55), L(0.2, 0.35, 0.85, 0.65, 0.4, 0.55)], false, false);
  }

  update(list: MonsterDraw[], t: number) {
    const n = Math.min(list.length, this.cap);
    for (const part of this.parts) part.mesh.count = n * part.local.length;
    for (let i = 0; i < n; i++) {
      const d = list[i];
      const walk = d.frozen ? 0 : t * 11 + d.phase;
      const hop = d.frozen ? 0 : Math.abs(Math.sin(walk)) * 0.45;
      const squash = d.frozen ? 1 : 1 + Math.sin(walk * 2) * 0.04;
      this.e.set(0, -d.heading, d.frozen ? 0 : Math.sin(walk) * 0.08);
      this.q.setFromEuler(this.e);
      this.m.compose(this.p.set(d.x, d.y + hop * d.scale, d.z), this.q, this.s.set(d.scale, d.scale * squash, d.scale));
      for (const part of this.parts) {
        for (let k = 0; k < part.local.length; k++) {
          const idx = i * part.local.length + k;
          this.out.multiplyMatrices(this.m, part.local[k]);
          part.mesh.setMatrixAt(idx, this.out);
          if (part.tint) part.mesh.setColorAt(idx, d.color ?? this.white);
        }
      }
    }
    for (const part of this.parts) {
      part.mesh.instanceMatrix.needsUpdate = true;
      if (part.tint && part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
    }
  }
}

// ------------------------------------------------------------------------------------- health bars
export class HealthBars {
  readonly group = new THREE.Group();
  private bg: THREE.InstancedMesh;
  private fill: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(capacity = 700) {
    const geo = new THREE.PlaneGeometry(1, 1);
    this.bg = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: "#0c0f14", transparent: true, opacity: 0.75, depthWrite: false }), capacity);
    const fillGeo = new THREE.PlaneGeometry(1, 1);
    fillGeo.translate(0.5, 0, 0);
    this.fill = new THREE.InstancedMesh(fillGeo, new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }), capacity);
    this.fill.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    for (const im of [this.bg, this.fill]) {
      im.count = 0;
      im.frustumCulled = false;
      im.renderOrder = 5;
      this.group.add(im);
    }
  }

  /** bars: [x, y, z, fraction, width]; faces the camera. */
  update(bars: [number, number, number, number, number][], camera: THREE.Camera) {
    const q = camera.quaternion;
    let n = 0;
    for (const [x, y, z, f, w] of bars) {
      this.m.compose(this.p.set(x, y, z), q, this.s.set(w + 0.3, 0.75, 1));
      this.bg.setMatrixAt(n, this.m);
      const left = new THREE.Vector3(-w / 2, 0, 0.01).applyQuaternion(q);
      this.m.compose(this.p.set(x + left.x, y + left.y, z + left.z), q, this.s.set(Math.max(0.001, w * f), 0.45, 1));
      this.fill.setMatrixAt(n, this.m);
      this.fill.setColorAt(n, this.c.setHSL(0.33 * f, 0.85, 0.5));
      n++;
    }
    this.bg.count = this.fill.count = n;
    this.bg.instanceMatrix.needsUpdate = this.fill.instanceMatrix.needsUpdate = true;
    if (this.fill.instanceColor) this.fill.instanceColor.needsUpdate = true;
  }
}
