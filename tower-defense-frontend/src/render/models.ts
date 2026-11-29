// Low-poly models: the 12 towers, the player's character, monsters (instanced) and health bars (instanced).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildTier, tierScale, tierStyle, twinCount, twinLayout, type Tier } from "./tiers";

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
  /** One per weapon: two from level 5, four from level 10 (flames come out of each). */
  muzzles: THREE.Object3D[];
  setLevel(level: number): void;
  /** Turn each weapon to its own aim (world angles); null = all face the turret's aim. */
  aimWeapons(aims: number[] | null, headAim: number): void;
  animate(t: number, firing: boolean): void;
};

const plinthMat = std("#9a958b", { roughness: 0.9 });
const plinthTop = std("#b7b0a3", { roughness: 0.85 });
const metal = std("#59606b", { roughness: 0.35, metalness: 0.6 });
const darkMetal = std("#2e3238", { roughness: 0.4, metalness: 0.7 });
const brass = std("#c9a24a", { roughness: 0.3, metalness: 0.8 });
const copper = std("#c67a3c", { roughness: 0.3, metalness: 0.85 });
const pipMat = glow("#ffd76a", 1.6);
const ironPlinth = std("#2a2d33", { roughness: 0.35, metalness: 0.8 });

export function buildTower(type: string, color: string): TowerModel {
  const root = new THREE.Group();
  const inner = new THREE.Group(); // grows with level
  root.add(inner);
  const head = new THREE.Group();
  const muzzle = new THREE.Object3D();
  const c = new THREE.Color(color);
  const body = std(c);
  const plinth = mesh(new THREE.CylinderGeometry(4.3, 4.8, 1.6, 8), plinthMat, 0, 0.8, 0);
  inner.add(plinth);
  inner.add(mesh(new THREE.CylinderGeometry(3.8, 4.1, 0.5, 8), plinthTop, 0, 1.85, 0));
  head.position.y = 2.1;
  head.scale.setScalar(1.3);
  inner.add(head);
  const pips = new THREE.Group();
  inner.add(pips);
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
  // Everything on the turret is one weapon; levels 5 and 10 put two and four of it side by side.
  if (spin) spin.name = "spin";
  if (bob) bob.name = "bob";
  const weapon = new THREE.Group();
  for (const ch of [...head.children]) if (ch !== muzzle) weapon.add(ch);
  const nozzle = new THREE.Object3D();
  nozzle.position.copy(muzzle.position);
  weapon.add(nozzle);
  head.add(weapon);
  const width = new THREE.Box3().setFromObject(weapon).getSize(new THREE.Vector3()).z / head.scale.z;
  let copies: THREE.Group[] = [weapon];
  const muzzles: THREE.Object3D[] = [nozzle];

  let tier: Tier | null = null;
  return {
    root, head, muzzle, pips, muzzles,
    setLevel(level: number) {
      if (tier) inner.remove(tier.group);
      tier = buildTier(level, color, head.position.y, tierStyle(type));
      inner.add(tier.group);
      plinth.material = tier.plinthSwap ? ironPlinth : plinthMat;
      inner.scale.setScalar(tierScale(level));
      const n = type === "laser" ? 1 : twinCount(level); // the laser pierces instead of doubling
      if (n !== copies.length) {
        for (const c of copies) if (c !== weapon) head.remove(c);
        copies = [weapon];
        for (let i = 1; i < n; i++) {
          const c = weapon.clone();
          head.add(c);
          copies.push(c);
        }
        const layout = twinLayout(n, width);
        copies.forEach((c, i) => { c.position.z = layout.offsets[i]; c.scale.setScalar(layout.scale); });
        muzzles.length = 0;
        for (const c of copies) muzzles.push(c.children[c.children.length - 1]);
      }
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
    aimWeapons(aims: number[] | null, headAim: number) {
      copies.forEach((c, i) => { c.rotation.y = aims && aims[i] !== undefined ? -(aims[i] - headAim) : 0; });
    },
    animate(t: number, firing: boolean) {
      tier?.animate(t, firing);
      for (const c of copies) {
        if (c === weapon) continue;
        const s = c.getObjectByName("spin");
        const b = c.getObjectByName("bob");
        if (s && spin) s.rotation.copy(spin.rotation);
        if (b && bob) b.position.copy(bob.position);
      }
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
export type MonsterDraw = {
  x: number; y: number; z: number; heading: number; scale: number; phase: number; color: THREE.Color; frozen: boolean;
  /** Dead: 0 = just died .. 1 = squashed flat on the ground (no walking). */
  flat?: number;
};

type Local = (x: number, y: number, z: number, sx?: number, sy?: number, sz?: number, rx?: number, rz?: number, ry?: number) => THREE.Matrix4;
type AddPart = (geo: THREE.BufferGeometry, mat: THREE.Material, local: THREE.Matrix4[], tint: boolean, shadow?: boolean,
  legs?: Hip[]) => void;
/** A leg's hip: where it pivots (x, y, z) and its step phase (0 or PI: legs alternate). */
export type Hip = [number, number, number, number];
/** Body plan of a monster kind (faces +x, feet at y = 0, about 4 units tall at scale 1) and how it moves.
 *  legSwing: how far legs swing (radians) as it walks. */
type Design = { build(add: AddPart, L: Local): void; stride: number; hop: number; lean: number; sway: number; legSwing: number };

/** A leg hanging from its hip (origin) down to the ground: thigh tapering to a round foot pointing forward (+x). */
export function legGeometry(len: number, thick: number, foot = 1.4): THREE.BufferGeometry {
  const shin = new THREE.CylinderGeometry(thick, thick * 0.75, len, 7).translate(0, -len / 2, 0);
  const paw = new THREE.SphereGeometry(thick * foot, 8, 6).scale(1.5, 0.7, 1).translate(thick * 0.5, -len + thick * 0.3, 0);
  return mergeGeometries([shin.toNonIndexed(), paw.toNonIndexed()]) as THREE.BufferGeometry;
}

/** Leg angle (radians, + = forward) and foot lift at a point in the walk: legs swing, and lift while swinging forward. */
export function legPose(walk: number, phase: number, swing: number): { angle: number; lift: number } {
  const a = walk + phase;
  return { angle: Math.sin(a) * swing, lift: Math.max(0, Math.cos(a)) * swing * 0.5 };
}

const DESIGNS: Record<string, Design> = {
  // Round purple blob with horns: the plain monster.
  grunt: {
    stride: 11, hop: 0.3, lean: 0, sway: 0.06, legSwing: 0.65,
    build(add, L) {
      add(new THREE.IcosahedronGeometry(1, 2), std("#ffffff", { roughness: 0.55 }), [L(0, 1.9, 0, 1.9, 1.65, 1.75)], true);
      add(new THREE.IcosahedronGeometry(1, 1), std("#d9c7f2", { roughness: 0.7 }), [L(0.9, 1.5, 0, 0.9, 1, 1.2)], false, false);
      add(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: "#fffdf5", roughness: 0.3 }),
        [L(1.45, 2.55, -0.62, 0.48, 0.55, 0.48), L(1.45, 2.55, 0.62, 0.48, 0.55, 0.48)], false, false);
      add(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: "#140a1c" }),
        [L(1.85, 2.55, -0.6, 0.2, 0.28, 0.2), L(1.85, 2.55, 0.6, 0.2, 0.28, 0.2)], false, false);
      add(new THREE.ConeGeometry(0.38, 1.3, 7), std("#f2e6c8", { roughness: 0.5 }),
        [L(0.2, 3.55, -0.8, 1, 1, 1, -0.45, 0.2), L(0.2, 3.55, 0.8, 1, 1, 1, 0.45, 0.2)], false, false);
      add(legGeometry(1.05, 0.32), std("#3b2550", { roughness: 0.8 }), [], false, true,
        [[0.1, 1.05, -0.85, 0], [0.1, 1.05, 0.85, Math.PI]]);
    },
  },
  // Sleek blue sprinter with green fins and stripes, leaning into its run.
  runner: {
    stride: 24, hop: 0.18, lean: 0.28, sway: 0.04, legSwing: 0.85,
    build(add, L) {
      add(new THREE.IcosahedronGeometry(1, 2), std("#ffffff", { roughness: 0.35, metalness: 0.1 }), [L(0, 1.9, 0, 2.2, 1.05, 1.05)], true);
      add(new THREE.ConeGeometry(0.75, 1.9, 8), std("#ffffff", { roughness: 0.35 }), [L(-2.3, 2.1, 0, 1, 1, 1, 0, Math.PI / 2 + 0.25)], true);
      const green = std("#3fcf7a", { roughness: 0.45 });
      add(new THREE.ConeGeometry(0.5, 1.8, 4), green,
        [L(0.3, 2.9, 0, 0.5, 1, 1.2, 0, 0.9), L(-0.8, 2.75, 0, 0.45, 0.9, 1.1, 0, 1.0), L(-1.8, 2.5, 0, 0.4, 0.8, 1, 0, 1.1)], false, false);
      add(new THREE.BoxGeometry(0.3, 0.9, 2.18), green, [L(0.5, 1.95, 0, 1, 1, 1), L(-0.5, 1.95, 0, 1, 1, 0.98)], false, false);
      add(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: "#eaffef", roughness: 0.3 }),
        [L(1.75, 2.25, -0.45, 0.36, 0.3, 0.3), L(1.75, 2.25, 0.45, 0.36, 0.3, 0.3)], false, false);
      add(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: "#062a1a" }),
        [L(2.02, 2.25, -0.43, 0.14, 0.18, 0.14), L(2.02, 2.25, 0.43, 0.14, 0.18, 0.14)], false, false);
      add(legGeometry(1.45, 0.17, 1.2), std("#1b4f8f", { roughness: 0.6 }), [], false, true, // trot: diagonal pairs together
        [[0.8, 1.4, -0.55, 0], [0.8, 1.4, 0.55, Math.PI], [-0.9, 1.4, -0.55, Math.PI], [-0.9, 1.4, 0.55, 0]]);
    },
  },
  // Tiny magenta imp with yellow wings: comes in hundreds.
  swarm: {
    stride: 30, hop: 0.5, lean: 0.15, sway: 0.14, legSwing: 0.9,
    build(add, L) {
      add(new THREE.IcosahedronGeometry(1, 1), std("#ffffff", { roughness: 0.45 }), [L(0, 2.0, 0, 1.5, 1.4, 1.4)], true);
      const wing = std("#ffd34d", { roughness: 0.4, side: THREE.DoubleSide });
      add(new THREE.ConeGeometry(1.1, 2.2, 3), wing,
        [L(-0.4, 2.6, -1.4, 0.25, 1, 1, -1.1, 0.4), L(-0.4, 2.6, 1.4, 0.25, 1, 1, 1.1, 0.4)], false, false);
      add(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: "#fffbe0", roughness: 0.3 }),
        [L(1.15, 2.35, -0.5, 0.45, 0.5, 0.45), L(1.15, 2.35, 0.5, 0.45, 0.5, 0.45)], false, false);
      add(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: "#2a0618" }),
        [L(1.5, 2.35, -0.48, 0.2, 0.26, 0.2), L(1.5, 2.35, 0.48, 0.2, 0.26, 0.2)], false, false);
      add(new THREE.ConeGeometry(0.22, 1.2, 5), std("#ffd34d", { roughness: 0.5 }), [L(-1.7, 1.9, 0, 1, 1, 1, 0, Math.PI / 2)], false, false);
      add(legGeometry(0.9, 0.16, 1.5), std("#7a1650", { roughness: 0.6 }), [], false, false,
        [[0.1, 0.95, -0.5, 0], [0.1, 0.95, 0.5, Math.PI]]);
    },
  },
  // Hulking brown brute with red armor plates, red horns and tusks.
  brute: {
    stride: 5, hop: 0.1, lean: 0.06, sway: 0.1, legSwing: 0.4,
    build(add, L) {
      add(new THREE.IcosahedronGeometry(1, 1), std("#ffffff", { roughness: 0.85 }), [L(0, 2.0, 0, 1.9, 1.75, 1.9)], true);
      add(new THREE.IcosahedronGeometry(1, 1), std("#ffffff", { roughness: 0.85 }), [L(1.55, 2.25, 0, 0.95, 0.85, 1.0)], true);
      const red = std("#c23a2a", { roughness: 0.4, metalness: 0.35 });
      add(new THREE.DodecahedronGeometry(1, 0), red,
        [L(-0.2, 3.35, 0, 1.3, 0.55, 1.45), L(0.2, 2.2, -1.65, 0.9, 0.9, 0.45), L(0.2, 2.2, 1.65, 0.9, 0.9, 0.45)], false);
      add(new THREE.ConeGeometry(0.42, 1.6, 7), red,
        [L(1.3, 3.25, -0.85, 1, 1, 1, -0.8, -0.3), L(1.3, 3.25, 0.85, 1, 1, 1, 0.8, -0.3)], false, false);
      add(new THREE.ConeGeometry(0.17, 0.7, 6), std("#f2e6c8", { roughness: 0.5 }),
        [L(2.35, 1.95, -0.42, 1, 1, 1, 0, -2.6), L(2.35, 1.95, 0.42, 1, 1, 1, 0, -2.6)], false, false);
      add(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: "#ff5a2a" }),
        [L(2.28, 2.6, -0.38, 0.14, 0.12, 0.14), L(2.28, 2.6, 0.38, 0.14, 0.12, 0.14)], false, false);
      add(legGeometry(1.25, 0.55, 1.15), std("#4a2c18", { roughness: 0.9 }), [], false, true,
        [[0.5, 1.25, -1.0, 0], [0.5, 1.25, 1.0, Math.PI], [-0.7, 1.25, -1.0, Math.PI], [-0.7, 1.25, 1.0, 0]]);
    },
  },
};

/** All monsters of one kind in a few instanced meshes. */
export class MonsterRenderer {
  readonly group = new THREE.Group();
  private parts: { mesh: THREE.InstancedMesh; local: THREE.Matrix4[]; tint: boolean; legs?: Hip[] }[] = [];
  private leg = new THREE.Matrix4();
  private legRot = new THREE.Matrix4();
  private readonly cap: number;
  private readonly design: Design;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private e = new THREE.Euler();
  private out = new THREE.Matrix4();
  private white = new THREE.Color("#ffffff");

  constructor(kind = "grunt", capacity = 700, corpse = false) {
    this.cap = capacity;
    this.design = DESIGNS[kind] ?? DESIGNS.grunt;
    const L: Local = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0, ry = 0) =>
      new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
        new THREE.Vector3(sx, sy, sz));
    const add: AddPart = (geo, mat, local, tint, shadow = true, legs) => {
      if (legs) local = legs.map(() => new THREE.Matrix4());
      if (corpse) { // dead bodies: a little see-through, no shadows
        mat = mat.clone();
        mat.transparent = true;
        mat.opacity = 0.85;
      }
      const im = new THREE.InstancedMesh(geo, mat, capacity * local.length);
      im.count = 0;
      im.castShadow = shadow && !corpse;
      im.frustumCulled = false;
      if (tint) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * local.length * 3), 3);
      this.parts.push({ mesh: im, local, tint, legs });
      this.group.add(im);
    };
    this.design.build(add, L);
  }

  update(list: MonsterDraw[], t: number) {
    const d0 = this.design;
    const n = Math.min(list.length, this.cap);
    for (const part of this.parts) part.mesh.count = n * part.local.length;
    for (let i = 0; i < n; i++) {
      const d = list[i];
      const still = d.frozen || d.flat !== undefined;
      const walk = still ? 0 : t * d0.stride + d.phase;
      const hop = still ? 0 : Math.abs(Math.sin(walk)) * d0.hop;
      const squash = still ? 1 : 1 + Math.sin(walk * 2) * 0.04;
      const flat = d.flat ?? 0;
      this.e.set(0, -d.heading, still ? 0 : Math.sin(walk) * d0.sway - d0.lean);
      this.q.setFromEuler(this.e);
      const spread = 1 + 0.35 * flat; // squashed: wider and very low
      this.m.compose(this.p.set(d.x, d.y + hop * d.scale, d.z), this.q,
        this.s.set(d.scale * spread, d.scale * squash * (1 - 0.85 * flat), d.scale * spread));
      for (const part of this.parts) {
        for (let k = 0; k < part.local.length; k++) {
          const idx = i * part.local.length + k;
          if (part.legs) { // swing from the hip; the foot lifts on the way forward
            const [hx, hy, hz, ph] = part.legs[k];
            const pose = still ? { angle: 0, lift: 0 } : legPose(walk, ph, d0.legSwing);
            this.leg.makeTranslation(hx, hy + pose.lift, hz).multiply(this.legRot.makeRotationZ(pose.angle));
            this.out.multiplyMatrices(this.m, this.leg);
          } else this.out.multiplyMatrices(this.m, part.local[k]);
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
