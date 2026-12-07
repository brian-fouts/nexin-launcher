// Low-poly models: the 12 towers, the player's character, monsters (instanced) and health bars (instanced).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildTier, tierScale, tierStyle, twinCount, type Tier } from "./tiers";
import { buildTheme, THEMED } from "./themes";
import { buildRat } from "./rat";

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
  muzzle: THREE.Object3D; // where shots come from (the middle of the weapons)
  pips: THREE.Group;
  /** One per weapon: two from level 5, four from level 10 (flames come out of each). */
  muzzles: THREE.Object3D[];
  /** False for towers that stand still (the oil pump and refinery): don't turn the head to aim. */
  turns: boolean;
  /** What it is built as now: its body and how many weapons sit on it (owner: one body, more nozzles). */
  look(): { body: string; bodies: number; weapons: number };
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
const crude = std("#1d1916", { roughness: 0.25, metalness: 0.4 });
const steelWhite = std("#d8d6d0", { roughness: 0.5, metalness: 0.3 });
const concrete = std("#8d8b86", { roughness: 0.95 });
const oilRed = std("#8c2f25");

const Cyl = (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
const Box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

function group(...kids: THREE.Object3D[]) {
  const g = new THREE.Group();
  for (const k of kids) g.add(k);
  return g;
}

/** Where shots leave a weapon. */
function nozzle(g: THREE.Object3D, x: number, y: number, z: number) {
  const n = new THREE.Object3D();
  n.name = "nozzle";
  n.position.set(x, y, z);
  g.add(n);
}

function named<T extends THREE.Object3D>(o: T, name: string): T {
  o.name = name;
  return o;
}

/** A cylinder from a to b (for pipes and struts). */
function strut(geoR: number, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3) {
  const d = b.clone().sub(a);
  const m = mesh(Cyl(geoR, geoR, d.length(), 6), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Where one weapon sits on the body (head space): pivot, size and resting turn. */
type Mount = { x: number; y: number; z: number; s?: number; ry?: number; rx?: number; rz?: number };
/** How a tower type is built. Doubling (levels 5 and 10) adds weapons to the one body, never a second turret (owner:
 *  "a fire hydrant with 2 holes, not a pair of fire hydrants"). */
type Kit = {
  /** Everything that isn't a weapon; one of it whatever the weapon count (it may grow with the count). */
  body(n: number): THREE.Object3D;
  /** Weapon i of n (a barrel, nozzle, spout, crystal...), pointing +x from its pivot; holds a "nozzle" object. */
  weapon(n: number, i: number): THREE.Object3D;
  mounts(n: number): Mount[];
  /** Weapons turn to their own targets around their pivot. */
  swivel: boolean;
  /** The whole head turns to aim (false: it stands still, like a pump). */
  turns?: boolean;
  pulse?: THREE.MeshStandardMaterial;
  /** Pieces this level adds on top of the body (rebuilt on every level change). */
  extras?(level: number): THREE.Object3D | null;
};

const row = (n: number, gap: number) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * gap);
/** Resting turns that fan n weapons out a little (they turn to their own targets once firing). */
const fan = (n: number, spread: number) => row(n, n > 1 ? spread / (n - 1) : 0);
const around = (n: number, r: number) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2 + Math.PI / 4) * r,
  Math.sin((i / n) * Math.PI * 2 + Math.PI / 4) * r] as const);

function kitFor(type: string, c: THREE.Color): Kit {
  const body = std(c);
  switch (type) {
    case "machine_gun": return { // owner: one gun, then a twin mount, then a quad mount (like the M45 Quadmount);
      // the whole mount turns, so every barrel fires at the same target
      swivel: false,
      body(n) {
        const g = named(group(mesh(Cyl(1.6, 2.1, 1.4, 10), metal, 0, 0.7, 0), mesh(Cyl(0.5, 0.6, 1.2, 8), darkMetal, 0, 1.9, 0)), "machine_gun");
        const w = n === 1 ? 1.0 : 1.9;
        const h = n === 4 ? 2.4 : 1.4;
        g.add(named(mesh(Box(1.6, h, w), body, 0.2, 2.5 + h / 2 - 0.4, 0), "cradle")); // the cradle the guns sit in
        for (const z of n === 1 ? [] : [-(w / 2 + 0.45), w / 2 + 0.45]) g.add(mesh(Box(1.2, h * 0.8, 0.5), std("#5b6b3a"), -0.2, 2.5 + h / 2 - 0.4, z)); // ammo cans
        const shield = mesh(Box(0.18, h + 1.0, w + 1.8), body, 1.3, 2.5 + h / 2 - 0.3, 0); // gunner's shield
        g.add(shield);
        return g;
      },
      weapon() { // one gun: receiver, a barrel in a cooling jacket, a flash hider
        const g = new THREE.Group();
        g.add(mesh(Box(1.5, 0.55, 0.45), darkMetal, 0.2, 0, 0));
        const jacket = mesh(Cyl(0.27, 0.27, 2.2, 10), darkMetal, 2.0, 0, 0);
        jacket.rotation.z = Math.PI / 2;
        const barrel = mesh(Cyl(0.09, 0.09, 1.3, 6), darkMetal, 3.7, 0, 0);
        barrel.rotation.z = Math.PI / 2;
        const hider = mesh(Cyl(0.16, 0.13, 0.35, 8), darkMetal, 4.45, 0, 0);
        hider.rotation.z = Math.PI / 2;
        g.add(named(jacket, "barrel"), barrel, hider);
        nozzle(g, 4.65, 0, 0);
        return g;
      },
      mounts(n) {
        if (n === 1) return [{ x: 0.4, y: 2.9, z: 0 }];
        if (n === 2) return [-0.5, 0.5].map((z) => ({ x: 0.4, y: 2.9, z }));
        return [2.6, 3.6].flatMap((y) => [-0.5, 0.5].map((z) => ({ x: 0.4, y, z })));
      },
    };
    case "laser": { // a particle accelerator (owner: looked too much like the Tesla coil): a storage ring of magnets
      // with a particle racing round it, and a beam line with focusing magnets that aims at the target
      const beamMat = glow("#3fd8ff", 2.6);
      return {
        swivel: true, pulse: beamMat,
        body: () => {
          const g = named(group(mesh(Cyl(1.5, 2.2, 1.2, 8), darkMetal, 0, 0.6, 0), mesh(Cyl(0.7, 0.9, 3.4, 8), body, 0, 2.6, 0)), "laser");
          for (let k = 0; k < 4; k++) { // struts holding the ring
            const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
            g.add(strut(0.14, metal, V(Math.cos(a) * 1.4, 1.1, Math.sin(a) * 1.4), V(Math.cos(a) * 2.6, 4.3, Math.sin(a) * 2.6)));
          }
          return g;
        },
        weapon() {
          const g = new THREE.Group();
          g.add(named(flat(mesh(new THREE.TorusGeometry(2.6, 0.32, 8, 32), steelWhite)), "storage ring")); // the vacuum ring
          for (let k = 0; k < 8; k++) { // bending magnets round it
            const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
            const m = mesh(Box(0.9, 0.85, 1.05), body, Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6);
            m.rotation.y = -a;
            g.add(m);
          }
          const orbit = named(new THREE.Group(), "spin"); // the particle racing round the ring
          orbit.add(mesh(new THREE.SphereGeometry(0.34, 10, 8), beamMat, 2.6, 0, 0));
          g.add(orbit);
          const line = mesh(Cyl(0.24, 0.24, 4.2, 10), steelWhite, 4.0, 0, -2.6); // beam line off the ring, tangent to it
          line.rotation.z = Math.PI / 2;
          g.add(line);
          for (const x of [3.2, 4.6]) g.add(mesh(Box(0.7, 0.9, 0.9), copper, x, 0, -2.6)); // focusing magnets
          const tip = mesh(Cyl(0.5, 0.3, 0.6, 10), darkMetal, 6.3, 0, -2.6);
          tip.rotation.z = Math.PI / 2;
          g.add(tip, mesh(new THREE.SphereGeometry(0.3, 10, 8), beamMat, 6.65, 0, -2.6));
          nozzle(g, 6.8, 0, -2.6);
          return g;
        },
        mounts: () => [{ x: 0, y: 4.6, z: 0 }],
      };
    }
    case "flamethrower": return {
      swivel: true,
      body(n) { // one fuel tank; the nozzles come out of it
        const h = n === 4 ? 4 : 3.2;
        const g = named(group(
          named(mesh(Cyl(1.9, 2.1, h, 12), body, 0, h / 2, 0), "tank"),
          mesh(new THREE.SphereGeometry(1.9, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), body, 0, h, 0),
        ), "flamethrower");
        for (const z of [-1.3, 1.3]) g.add(mesh(Cyl(0.5, 0.5, 2.8), std("#d9d2c4"), -1.6, 1.6, z));
        if (n > 1) for (const y of n === 2 ? [1.5, 2.7] : [0.9, 1.9, 2.9, 3.9]) {
          g.add(flat(mesh(new THREE.TorusGeometry(2.05, 0.12, 6, 24), darkMetal, 0, y, 0))); // the ring each nozzle runs on
        }
        return g;
      },
      weapon(n) {
        const g = new THREE.Group();
        const pipe = mesh(Cyl(0.45, 0.8, 3.4), darkMetal, 2.8, 0, 0);
        pipe.rotation.z = Math.PI / 2;
        g.add(pipe);
        g.add(turn(mesh(new THREE.TorusGeometry(0.55, 0.15, 6, 12), brass, 4.5, 0, 0), 0, Math.PI / 2));
        if (n > 1) g.add(turn(mesh(new THREE.TorusGeometry(0.7, 0.18, 6, 12), brass, 2.0, 0, 0), 0, Math.PI / 2));
        nozzle(g, 4.7, 0, 0);
        return g;
      },
      mounts(n) {
        if (n === 1) return [{ x: 0, y: 2.2, z: 0 }];
        const ys = n === 2 ? [1.5, 2.7] : [0.9, 1.9, 2.9, 3.9];
        const ry = fan(n, 0.9);
        return ys.map((y, i) => ({ x: 0, y, z: 0, ry: ry[i], s: n === 2 ? 0.9 : 0.75 }));
      },
    };
    case "arrow": { // owner: an arrow tower (not in the game yet; ready to drop in): a wooden ballista on a turntable,
      // one bow, then two side by side (level 5), then two pairs stacked (level 10)
      const iron = std("#3a3d42", { roughness: 0.5, metalness: 0.6 });
      const cord = std("#d9cfb8", { roughness: 0.9 });
      const fletch = std("#e8e2d6", { roughness: 0.9 });
      return {
        swivel: false,
        body(n) {
          const timber = wood();
          const h = n === 4 ? 3.6 : 2.4, w = n === 1 ? 1.1 : 2.1;
          const g = named(group(mesh(Cyl(2.3, 2.6, 0.8, 12), timber, 0, 0.4, 0)), "arrow");
          for (const z of [-w, w]) { // the frame the bows sit in: two posts and braces
            g.add(mesh(Box(0.5, h, 0.5), timber, -0.6, 0.8 + h / 2, z));
            g.add(strut(0.14, timber, V(-1.8, 0.8, z), V(-0.6, 0.8 + h * 0.75, z)));
          }
          g.add(mesh(Box(0.4, 0.4, 2 * w + 0.6), timber, -0.6, 0.8 + h, 0)); // crossbeam
          // a quiver of spare bolts at the back
          const quiver = group(mesh(Cyl(0.45, 0.4, 1.6, 8), std("#5a3a22"), 0, 0.8, 0));
          for (let i = 0; i < 5; i++) {
            const b = mesh(Cyl(0.04, 0.04, 1.2, 4), timber, Math.cos(i * 1.3) * 0.22, 1.9, Math.sin(i * 1.3) * 0.22);
            quiver.add(b, mesh(Box(0.02, 0.3, 0.16), fletch, b.position.x, 2.4, b.position.z));
          }
          quiver.position.set(-1.9, 0.8, 0);
          g.add(quiver);
          return g;
        },
        weapon() {
          const timber = wood();
          const g = group(mesh(Box(4.2, 0.36, 0.5), timber, 0.6, 0, 0)); // the stock, along +x
          const front = V(2.2, 0.1, 0);
          for (const z of [-1, 1]) { // recurved bow limbs out to the sides, swept back
            const mid = V(1.9, 0.12, z * 1.1), tip = V(1.4, 0.15, z * 2.0);
            g.add(strut(0.13, timber, front.clone().setZ(z * 0.2), mid), strut(0.09, timber, mid, tip));
            g.add(strut(0.03, cord, tip, V(-0.7, 0.2, 0))); // the drawn string
            g.add(mesh(new THREE.SphereGeometry(0.12, 6, 4), iron, tip.x, tip.y, tip.z)); // iron limb caps
          }
          g.add(mesh(Box(0.5, 0.5, 0.7), iron, 2.15, 0.05, 0)); // the iron bow seat
          // the loaded bolt: shaft, iron head, three fletches
          g.add(strut(0.06, timber, V(-0.7, 0.28, 0), V(2.8, 0.28, 0)));
          const head = mesh(new THREE.ConeGeometry(0.16, 0.5, 6), iron, 3.0, 0.28, 0);
          head.rotation.z = -Math.PI / 2;
          g.add(head);
          for (let i = 0; i < 3; i++) {
            const f = mesh(Box(0.5, 0.22, 0.02), fletch, -0.35, 0.28, 0);
            f.rotation.x = (i / 3) * Math.PI;
            g.add(f);
          }
          nozzle(g, 3.2, 0.28, 0);
          return g;
        },
        mounts(n) {
          if (n === 1) return [{ x: -0.4, y: 2.7, z: 0 }];
          if (n === 2) return row(2, 2.0).map((z) => ({ x: -0.4, y: 2.7, z, s: 0.8 }));
          return [2.2, 3.9].flatMap((y) => row(2, 2.0).map((z) => ({ x: -0.4, y, z, s: 0.7 })));
        },
      };
    }
    case "cannon": return {
      swivel: false,
      body(n) { // one carriage; more barrels side by side (and stacked at level 10)
        const w = n === 1 ? 1.4 : 2.0;
        const h = n === 4 ? 3.4 : 2.2;
        const g = named(group(mesh(Cyl(2.2, 2.6, 1.2, 12), wood(), 0, 0.6, 0)), "cannon");
        for (const z of [-w, w]) g.add(mesh(Box(2.4, h, 0.4), wood(), 0, 0.8 + h / 2, z));
        if (n > 1) g.add(mesh(Box(1.2, 0.3, 2 * w), darkMetal, -1.0, 1.4, 0)); // axle bar
        return g;
      },
      weapon() {
        const barrel = mesh(Cyl(0.75, 1.1, 4.6, 14), body, 2.0, 0.6, 0);
        barrel.rotation.z = Math.PI / 2 - 0.3;
        const g = group(barrel, mesh(new THREE.SphereGeometry(1.15, 12, 10), body));
        nozzle(g, 4.2, 1.3, 0);
        return g;
      },
      mounts(n) {
        if (n === 1) return [{ x: -0.8, y: 2.3, z: 0 }];
        if (n === 2) return row(2, 1.6).map((z) => ({ x: -0.8, y: 2.3, z, s: 0.8 }));
        return [2.0, 3.4].flatMap((y) => row(2, 1.5).map((z) => ({ x: -0.8, y, z, s: 0.65 })));
      },
    };
    case "rocket": { // owner: a real launcher: one box of tubes that turns to face its target and fires volleys
      const tilt = 0.35;
      const grid: Record<number, [number, number]> = { 1: [2, 2], 2: [3, 2], 4: [3, 3] }; // columns x rows of tubes
      return {
        swivel: true,
        body() {
          return named(group(mesh(Cyl(1.4, 1.8, 1.4), metal, 0, 0.7, 0), mesh(Box(2.2, 1.2, 2.6), darkMetal, 0, 1.9, 0)), "rocket");
        },
        weapon(n, i) { // the first weapon is the launcher box; all weapons fire out of its tubes
          const g = new THREE.Group();
          if (i === 0) {
            const [cols, rows] = grid[n] ?? grid[1];
            const pitch = 0.95;
            const w = cols * pitch + 0.35;
            const h = rows * pitch + 0.35;
            const box = mesh(Box(3.6, h, w), body, 0.7, 0, 0);
            g.add(named(box, "launcher"), mesh(Box(0.25, h + 0.1, w + 0.1), std("#d23b30"), 2.45, 0, 0)); // red front frame
            for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
              const y = (r - (rows - 1) / 2) * pitch;
              const z = (c - (cols - 1) / 2) * pitch;
              const tube = mesh(Cyl(0.38, 0.38, 0.3, 10), darkMetal, 2.6, y, z); // tube mouth
              tube.rotation.z = Math.PI / 2;
              const nose = mesh(new THREE.ConeGeometry(0.27, 0.5, 8), std("#f0ece4"), 2.65, y, z); // a rocket waiting in it
              nose.rotation.z = -Math.PI / 2;
              g.add(named(tube, "tube"), nose);
            }
            for (const zz of [-w / 2 - 0.15, w / 2 + 0.15]) g.add(mesh(Box(1.2, 1.0, 0.25), metal, -0.8, -h / 2 + 0.3, zz)); // trunnions
          }
          nozzle(g, 2.8, 0, 0);
          return g;
        },
        mounts(n) {
          return Array.from({ length: n }, () => ({ x: 0, y: 3.4, z: 0, rz: tilt }));
        },
      };
    }
    case "slime": { // owner: slime should come from something relatable: a giant snail that spits it. Doubling
      // puts baby snails on its shell that spit too (one body, more mouths). The whole snail turns to its target.
      const skin = std("#c9b48a", { roughness: 0.25, metalness: 0.05 });
      const shellMat = std(c, { roughness: 0.4 });
      const stripe = std("#3a2a1a");
      const gooMat = glow("#74d13a", 1.3);
      const snail = (mouth: boolean) => { // foot along +x, shell on its back, head + eye stalks at the front
        const g = new THREE.Group();
        const foot = mesh(new THREE.CapsuleGeometry(0.9, 4.2, 4, 12), skin, 0.2, 0.75, 0);
        foot.rotation.z = Math.PI / 2;
        foot.scale.set(1, 1, 0.9);
        g.add(foot);
        const shell = mesh(new THREE.SphereGeometry(2.0, 18, 14), shellMat, -0.6, 2.6, 0);
        shell.scale.set(1, 1, 0.78);
        g.add(shell);
        const spiral = new THREE.CatmullRomCurve3(Array.from({ length: 28 }, (_, k) => {
          const a = k * 0.42, r = 1.75 * (1 - k / 32);
          return new THREE.Vector3(-0.6 + Math.cos(a) * r, 2.6 + Math.sin(a) * r, 1.45 * (1 - k / 40) + 0.12);
        }));
        for (const side of [1, -1]) {
          const t = mesh(new THREE.TubeGeometry(spiral, 60, 0.16, 5), stripe);
          t.scale.z = side;
          g.add(t);
        }
        if (mouth) { // slime dripping off its lip
          g.add(mesh(new THREE.SphereGeometry(0.35, 8, 6), gooMat, 3.2, 0.55, 0));
        }
        return g;
      };
      const head = () => {
        const g = new THREE.Group();
        const neck = mesh(new THREE.CapsuleGeometry(0.7, 1.4, 4, 10), skin, 0, 0.4, 0);
        neck.rotation.z = -0.6;
        g.add(neck);
        for (const z of [-0.35, 0.35]) {
          const stalk = mesh(Cyl(0.08, 0.12, 1.6, 6), skin, 0.4 + 0.1, 1.9, z * 1.4);
          stalk.rotation.set(z * 0.5, 0, -0.25);
          g.add(stalk, named(mesh(new THREE.SphereGeometry(0.24, 8, 6), std("#1d1d1f"), 0.7, 2.7, z * 1.9), "bob"));
        }
        g.add(mesh(new THREE.SphereGeometry(0.3, 8, 6), gooMat, 0.95, 0.2, 0)); // its mouth, full of slime
        return g;
      };
      return {
        swivel: false, pulse: gooMat,
        body() {
          const g = named(new THREE.Group(), "slime");
          const mound = mesh(new THREE.SphereGeometry(3.2, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), std("#4f7a33"), 0, -0.2, 0);
          mound.scale.y = 0.35;
          g.add(mound, snail(true));
          const trail = mesh(new THREE.CircleGeometry(1, 12), gooMat, -3.4, 0.9, 0); // its slime trail
          trail.rotation.x = -Math.PI / 2;
          trail.scale.set(1.6, 0.6, 1);
          g.add(trail);
          return g;
        },
        weapon(_n, i) {
          const g = new THREE.Group();
          if (i === 0) {
            g.add(head());
            nozzle(g, 1.1, 0.25, 0);
          } else { // a baby snail riding the shell
            const baby = snail(false);
            const h = head();
            h.position.set(2.7, 0.8, 0);
            baby.add(h);
            baby.scale.setScalar(0.32);
            g.add(baby);
            nozzle(g, 1.25, 0.35, 0);
          }
          return g;
        },
        mounts(n) {
          const at: { x: number; y: number; z: number }[] = [{ x: 2.9, y: 1.1, z: 0 }];
          if (n >= 2) at.push({ x: -0.6, y: 4.3, z: 0 });
          if (n >= 4) at.push({ x: -1.1, y: 3.5, z: 1.25 }, { x: -1.1, y: 3.5, z: -1.25 });
          return at;
        },
      };
    }
    case "plague": { // owner: "some kind of building that rats run out of": a rotten barn glowing sick green inside;
      // its shots are rats running out of the doors (effects.ts). Doubling opens more doors and rat holes.
      const boards = std("#6b5a44", { roughness: 0.95 });
      const darkBoards = std("#4a3d2e", { roughness: 0.95 });
      const roof = std("#5a4a3a", { roughness: 0.9 });
      const sick = glow("#9be04a", 1.5);
      const hole = std("#0d0b09");
      return {
        swivel: false, turns: false, pulse: sick,
        body(n) {
          const g = named(new THREE.Group(), "plague");
          g.add(mesh(Box(5.4, 3.4, 4.4), boards, 0, 1.7, 0)); // the barn
          for (let k = -2; k <= 2; k++) g.add(mesh(Box(0.12, 3.4, 4.5), darkBoards, k * 1.2, 1.7, 0)); // battens
          for (const side of [-1, 1]) { // a sagging gable roof, a plank missing
            const r = mesh(Box(5.8, 0.25, 2.9), roof, 0, 4.1, side * 1.15);
            r.rotation.x = side * 0.62;
            r.rotation.z = side * 0.04;
            g.add(r);
          }
          for (const x of [-2.71, 2.71]) { // the triangle ends
            const tri = mesh(new THREE.BufferGeometry().setFromPoints([V(0, 0, -2.2), V(0, 0, 2.2), V(0, 1.6, 0)]), boards, x, 3.4, 0);
            (tri.material as THREE.Material).side = THREE.DoubleSide;
            tri.geometry.computeVertexNormals();
            g.add(tri);
          }
          g.add(mesh(Box(0.06, 0.8, 0.9), sick, 2.73, 4.0, 0)); // hay-loft window, glowing
          g.add(mesh(Box(0.9, 0.3, 0.06), sick, -0.8, 4.7, 1.15)); // light through the roof gap
          if (n >= 2) { // a rusty silo
            g.add(mesh(Cyl(1.1, 1.1, 5.4, 14), std("#7a5a40", { roughness: 0.6, metalness: 0.4 }), -2.6, 2.7, -2.6));
            g.add(mesh(new THREE.SphereGeometry(1.1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), std("#6a6a66"), -2.6, 5.4, -2.6));
          }
          if (n >= 4) { // a lean-to shed against the side
            const shed = mesh(Box(3.4, 0.2, 2.2), roof, 0.4, 2.6, 3.2);
            shed.rotation.x = 0.35;
            g.add(shed, mesh(Box(3.2, 2.2, 0.15), darkBoards, 0.4, 1.1, 4.2));
          }
          return g;
        },
        weapon(_n, i) { // a door or rat hole with a rat peeking out of it
          const g = new THREE.Group();
          const w = i === 0 ? 1.6 : 0.7, h = i === 0 ? 2.2 : 0.6;
          g.add(mesh(Box(0.1, h, w), hole, 0, h / 2, 0));
          if (i === 0) g.add(mesh(Box(0.08, h * 0.9, w * 0.3), sick, -0.04, h * 0.45, 0)); // sick light inside
          const rat = buildRat();
          rat.scale.setScalar(i === 0 ? 0.7 : 0.45);
          rat.position.set(0.2, 0, i === 0 ? 0.4 : 0);
          g.add(named(group(rat), "bob"));
          nozzle(g, 0.6, 0.3, 0);
          return g;
        },
        mounts(n) { // front door, then rat holes round the walls
          const at = [{ x: 2.72, y: 0, z: 0.9, ry: 0 }];
          if (n >= 2) at.push({ x: -2.72, y: 0, z: 1.0, ry: Math.PI });
          if (n >= 4) at.push({ x: 1.6, y: 0, z: 2.22, ry: -Math.PI / 2 }, { x: -0.6, y: 0, z: -2.22, ry: Math.PI / 2 });
          return at;
        },
      };
    }
    case "tesla": {
      const orbMat = glow("#a6e3ff", 2.4);
      return {
        swivel: false, pulse: orbMat,
        body() { // one coil with one ball on top at every level (owner); doubling adds toroid rings under the ball
          const g = named(group(mesh(Cyl(1.2, 1.8, 2), darkMetal, 0, 1, 0), mesh(Cyl(0.55, 0.7, 6), metal, 0, 4, 0)), "tesla");
          for (let i = 0; i < 6; i++) g.add(flat(mesh(new THREE.TorusGeometry(1.4 - i * 0.12, 0.22, 6, 18), copper, 0, 2.4 + i * 0.75, 0)));
          return g;
        },
        weapon(n, i) { // every weapon fires from the one ball; only the first carries it
          const g = new THREE.Group();
          if (i === 0) {
            const r = n === 1 ? 1.25 : n === 2 ? 1.4 : 1.55;
            g.add(named(mesh(new THREE.SphereGeometry(r, 16, 12), orbMat), "orb"));
            if (n >= 2) g.add(flat(mesh(new THREE.TorusGeometry(2.0, 0.34, 8, 24), metal, 0, -1.2, 0)));
            if (n >= 4) g.add(flat(mesh(new THREE.TorusGeometry(2.6, 0.3, 8, 28), metal, 0, -2.0, 0)));
          }
          nozzle(g, 0, 0, 0);
          return g;
        },
        mounts(n) {
          return Array.from({ length: n }, () => ({ x: 0, y: n === 1 ? 7.6 : 7.9, z: 0 }));
        },
      };
    }
    case "ice": {
      const iceMat = new THREE.MeshStandardMaterial({ color: "#bfefff", emissive: "#5fc8ff", emissiveIntensity: 0.6,
        roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.92, flatShading: true });
      return {
        swivel: false,
        body() {
          const g = named(group(mesh(Cyl(1.8, 2.2, 1.4, 6), std("#d9e8f0"), 0, 0.7, 0)), "ice");
          for (let i = 0; i < 5; i++) {
            const shard = mesh(new THREE.OctahedronGeometry(0.7), iceMat, Math.cos(i * 1.26) * 1.7, 2.2, Math.sin(i * 1.26) * 1.7);
            shard.scale.set(1, 2.2, 1);
            shard.rotation.set(Math.sin(i) * 0.4, i, Math.cos(i) * 0.4);
            g.add(shard);
          }
          return g;
        },
        weapon() { // a big crystal growing out of the base
          const main = named(mesh(new THREE.OctahedronGeometry(1.5), iceMat), "spin");
          main.scale.set(1, 2.4, 1);
          const g = group(main);
          nozzle(g, 0, 1.3, 0);
          return g;
        },
        mounts(n) {
          if (n === 1) return [{ x: 0, y: 4.2, z: 0 }];
          if (n === 2) return [-1, 1].map((s) => ({ x: 0, y: 3.9, z: s * 0.9, s: 0.8, rx: s * 0.22 }));
          return around(4, 1.0).map(([x, z]) => ({ x, y: 3.6, z, s: 0.62, rx: z * 0.25, rz: -x * 0.25 }));
        },
      };
    }
    case "marker": { // a radar tower (owner): a lattice mast with a spinning radar antenna; doubling stacks more
      // antennas on the same mast. Each mark it makes shows as a radar ping (world.ts, "mark" event).
      const scanMat = glow("#ff3b4e", 1.6);
      return {
        swivel: false, pulse: scanMat,
        body(n) {
          const h = n === 4 ? 8.5 : n === 2 ? 7.2 : 6;
          const g = named(new THREE.Group(), "marker");
          const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
          for (const [x, z] of legs) g.add(strut(0.16, darkMetal, V(x * 1.6, 0, z * 1.6), V(x * 0.55, h, z * 0.55)));
          for (let y = 1.2; y < h - 0.4; y += 1.5) { // cross braces
            const k = 1.6 - (1.05 * y) / h;
            for (let i = 0; i < 4; i++) {
              const [x1, z1] = legs[i], [x2, z2] = legs[(i + 1) % 4];
              g.add(strut(0.06, metal, V(x1 * k, y, z1 * k), V(x2 * k, y + 0.75, z2 * k)));
            }
          }
          g.add(mesh(Box(1.6, 0.3, 1.6), darkMetal, 0, h, 0), mesh(Box(1.2, 0.9, 1.0), std("#d8d6d0"), 0.9, 0.45, 0.6)); // deck, equipment hut
          return g;
        },
        weapon(_n, i) { // a radar antenna: a long slotted bar on a rotor, spinning
          const g = new THREE.Group();
          const rot = named(new THREE.Group(), "spin");
          const len = i === 0 ? 5.2 : 3.6;
          rot.add(mesh(Cyl(0.3, 0.4, 0.6, 8), darkMetal, 0, 0, 0));
          const bar = mesh(Box(0.5, 0.9, len), std("#e7ecef", { roughness: 0.3 }), 0.3, 0.55, 0);
          bar.rotation.z = -0.25;
          rot.add(bar, mesh(Box(0.06, 0.6, len * 0.92), scanMat, 0.56, 0.55, 0));
          g.add(rot);
          nozzle(g, 0, 0.6, 0);
          return g;
        },
        mounts(n) {
          const h = n === 4 ? 8.5 : n === 2 ? 7.2 : 6;
          const ys = n === 1 ? [h + 0.5] : n === 2 ? [h + 0.5, h - 2.4] : [h + 0.5, h - 1.9, h - 4.1, h - 6.0];
          return ys.map((y) => ({ x: 0, y, z: 0 }));
        },
      };
    }
    case "oil": return oilKit();
    case "beacon": {
      const gemMat = glow("#ffd25a", 2.8);
      return {
        swivel: false, pulse: gemMat,
        body() {
          const obelisk = mesh(Cyl(0.6, 1.6, 7.5, 4), std("#e9dcc0", { roughness: 0.4 }), 0, 3.75, 0);
          obelisk.rotation.y = Math.PI / 4;
          const g = named(group(obelisk), "beacon");
          for (const y of [1.5, 4]) g.add(flat(mesh(new THREE.TorusGeometry(1.45 - y * 0.12, 0.16, 6, 4), brass, 0, y, 0)));
          return g;
        },
        weapon() {
          const g = group(named(mesh(new THREE.OctahedronGeometry(1.1), gemMat), "spin"));
          nozzle(g, 0, 0, 0);
          return g;
        },
        mounts(n) {
          if (n === 1) return [{ x: 0, y: 8.6, z: 0 }];
          return around(n, n === 2 ? 1.0 : 1.2).map(([x, z]) => ({ x, y: 8.6, z, s: n === 2 ? 0.8 : 0.6 }));
        },
      };
    }
    default: return {
      swivel: false,
      body: () => named(group(mesh(Box(3, 3, 3), body, 0, 1.5, 0)), type),
      weapon() { const g = new THREE.Group(); nozzle(g, 1.5, 0, 0); return g; },
      mounts: (n) => row(n, 1).map((z) => ({ x: 0, y: 1.5, z })),
    };
  }
}

/** Oil (owner): a pump coming out of the ground that shoots oil up into the air; upgraded, a refinery whose columns
 *  spray it (not two pumps). It stands still: the oil arcs to where it lands. */
const PUMP = 1.25; // the pumpjack's size on the plinth
function oilKit(): Kit {
  const pumpjack = () => { // skid, A-frame, nodding beam with a horse head over the well, gearbox + counterweight
    const g = named(group(mesh(Box(6.2, 0.4, 1.8), crude, -0.4, 0.2, 0)), "pumpjack");
        g.scale.setScalar(PUMP);
        for (const z of [-0.65, 0.65]) g.add(strut(0.16, metal, V(-0.9, 0.4, z * 1.4), V(-0.3, 4.6, 0)), strut(0.16, metal, V(0.4, 0.4, z * 1.4), V(-0.3, 4.6, 0)));
        const nod = named(new THREE.Group(), "nod");
        nod.position.set(-0.3, 4.8, 0);
        nod.add(mesh(Box(5.6, 0.45, 0.45), oilRed, 0.4, 0, 0));
        const horse = mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.6, 12, 1, false, 0, Math.PI), oilRed, 2.9, -0.35, 0);
        horse.rotation.x = Math.PI / 2;
        nod.add(horse, mesh(Box(1.3, 1.1, 0.9), crude, -2.3, -0.3, 0)); // counterweight on the back end
        g.add(nod);
        g.add(mesh(Box(1.3, 1.1, 1.1), metal, -2.6, 0.95, 0)); // gearbox
        for (const z of [-0.7, 0.7]) g.add(turn(mesh(Cyl(0.85, 0.85, 0.25, 12), crude, -2.6, 1.2, z), Math.PI / 2, 0));
        g.add(mesh(Cyl(0.06, 0.06, 1.6, 5), metal, 3.95, 3.3, 0)); // polished rod down into the well
            return g;
  };
  const refineryCols = (n: number) => (n === 2 ? row(2, 2.4) : row(4, 1.55));
  const heights: Record<number, number[]> = { 2: [6.0, 7.4], 4: [6.4, 8.0, 5.6, 7.2] };
  return {
    swivel: false, turns: false,
    body(n) {
      if (n === 1) return pumpjack();
      if (n === 2) { // owner: the rig turns into a refinery gradually: the pumpjack still works while the first
        // columns rise beside it on a new pad (more refinery arrives level by level in extras; level 10 is all refinery)
        const g = named(group(mesh(Box(4.4, 0.3, 3.0), concrete, -1.4, 0.15, 2.6)), "rig to refinery");
        const pj = pumpjack();
        pj.position.x = 0.8;
        g.add(pj);
        g.add(mesh(Cyl(0.32, 0.38, 2.0, 8), crude, 3.95 * PUMP + 0.8, 1.0, 0)); // the wellhead (no longer the weapon)
        return g;
      }
      // refinery: concrete pad, storage tank(s), a furnace, pipe racks to the columns, and a flare stack
      const g = named(group(mesh(Box(7.0, 0.3, 6.4), concrete, 0, 0.15, 0)), "refinery");
      const tanks = n === 2 ? [-1.5] : [-1.6, 1.6];
      for (const z of tanks) {
        g.add(mesh(Cyl(1.35, 1.35, 1.9, 16), steelWhite, 2.0, 1.25, z));
        g.add(mesh(new THREE.ConeGeometry(1.4, 0.5, 16), steelWhite, 2.0, 2.45, z));
        g.add(flat(mesh(new THREE.TorusGeometry(1.37, 0.07, 4, 20), oilRed, 2.0, 1.6, z)));
      }
      if (n === 2) {
        g.add(mesh(Box(1.8, 1.4, 1.6), oilRed, 2.0, 1.0, 1.5)); // furnace
        g.add(mesh(Cyl(0.2, 0.25, 2.6, 6), darkMetal, 2.4, 2.7, 1.8));
      }
      for (const z of refineryCols(n)) { // pipe rack from each column to the tanks
        g.add(strut(0.14, darkMetal, V(-0.9, 1.0, z), V(1.0, 1.0, z)));
        g.add(strut(0.1, darkMetal, V(1.0, 1.0, z), V(1.0, 0.3, z)));
      }
      g.add(strut(0.14, darkMetal, V(1.0, 1.0, refineryCols(n)[0]), V(1.0, 1.0, refineryCols(n)[n - 1])));
      g.add(mesh(Cyl(0.16, 0.24, 8.5, 6), metal, -2.9, 4.4, n === 2 ? 0 : -2.6)); // flare stack
      const flare = named(mesh(new THREE.ConeGeometry(0.4, 1.4, 8), glow("#ff8a2a", 2.6), -2.9, 9.3, n === 2 ? 0 : -2.6), "flare");
      flare.castShadow = false;
      g.add(flare);
      return g;
    },
    extras(level) { // owner: more interesting every level, and a gradual change from rig to refinery (no jump at 5)
      if (level >= 10) return null; // the full refinery body has it all
      const g = named(new THREE.Group(), "oil extras");
      const tank = (x: number, z: number, r: number, h: number, mat: THREE.Material) => {
        g.add(mesh(Cyl(r, r, h, 14), mat, x, h / 2, z));
        g.add(flat(mesh(new THREE.TorusGeometry(r + 0.02, 0.07, 4, 18), oilRed, x, h * 0.7, z)));
        g.add(mesh(new THREE.ConeGeometry(r * 1.02, 0.35, 14), mat, x, h + 0.17, z));
      };
      const flareStack = (x: number, z: number, h: number) => {
        g.add(mesh(Cyl(0.13, 0.2, h, 6), metal, x, h / 2, z));
        const f = named(mesh(new THREE.ConeGeometry(0.35, 1.2, 8), glow("#ff8a2a", 2.6), x, h + 0.6, z), "flare");
        f.castShadow = false;
        g.add(f);
      };
      const wellX = level >= 5 ? 3.95 * PUMP + 0.8 : 4.9;
      if (level >= 2) { // 2: a storage tank fed by a flowline from the well
        tank(-2.4, -2.6, 1.0, 2.2, steelWhite);
        g.add(strut(0.09, darkMetal, V(wellX, 0.5, 0), V(wellX, 0.5, -1.4)), strut(0.09, darkMetal, V(wellX, 0.5, -1.4), V(-1.4, 0.5, -2.6)));
      }
      if (level >= 3) { // 3: a separator on saddles
        const sep = mesh(new THREE.CapsuleGeometry(0.6, 2.0, 4, 10), oilRed, 1.4, 1.1, -2.6);
        sep.rotation.z = Math.PI / 2;
        g.add(sep);
        for (const x of [0.7, 2.1]) g.add(mesh(Box(0.25, 0.5, 0.8), darkMetal, x, 0.25, -2.6));
      }
      if (level >= 4) flareStack(-4.4, 0, level >= 9 ? 7.5 : 5.5); // 4: a flare stack (taller at 9)
      if (level === 4) { // 4: scaffolding where the first refinery column will stand
        for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]]) g.add(mesh(Box(0.12, 4.5, 0.12), wood(), -2.4 + dx, 2.25, 2.6 + dz));
        for (const y of [1.5, 3.0, 4.4]) g.add(mesh(Box(1.8, 0.1, 1.8), wood(), -2.4, y, 2.6));
        g.add(mesh(Cyl(0.7, 0.8, 1.6, 12), steelWhite, -2.4, 0.8, 2.6)); // the column's first section
      }
      if (level >= 6) { // 6: a gas sphere on legs
        g.add(mesh(new THREE.SphereGeometry(1.0, 14, 10), steelWhite, 2.8, 1.6, 3.2));
        for (const [dx, dz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) g.add(mesh(Cyl(0.08, 0.08, 1.2, 5), darkMetal, 2.8 + dx, 0.6, 3.2 + dz));
      }
      if (level >= 7) { // 7: a cooling tower
        const pts = [0, 0.4, 0.8, 1.2, 1.6, 2.0].map((y) => new THREE.Vector2(1.3 - 0.45 * Math.sin((y / 2.0) * Math.PI * 0.8), y * 2.2));
        const tower = mesh(new THREE.LatheGeometry(pts, 18), steelWhite, 4.4, 0.3, -3.0);
        (tower.material as THREE.Material).side = THREE.DoubleSide;
        g.add(tower, flat(mesh(new THREE.TorusGeometry(1.05, 0.08, 4, 18), oilRed, 4.4, 4.7, -3.0)));
      }
      if (level >= 8) { // 8: a furnace with its chimney
        g.add(mesh(Box(1.2, 1.4, 1.2), oilRed, 1.2, 0.7, 4.2), mesh(Cyl(0.18, 0.24, 2.4, 6), darkMetal, 1.4, 2.6, 4.4));
      }
      if (level >= 9) { // 9: a pipe rack tying the columns to the tanks
        g.add(strut(0.12, darkMetal, V(-0.4, 1.0, 2.6), V(2.8, 1.0, 3.2)), strut(0.12, darkMetal, V(-2.4, 1.0, 2.6), V(-2.4, 1.0, -1.6)),
          strut(0.12, darkMetal, V(-0.4, 1.0, 2.6), V(1.2, 1.0, 4.2)));
      }
      return g;
    },
    weapon(n, i) {
      const g = new THREE.Group();
      if (n === 1) { // wellhead: a pipe out of the ground with valves; the oil shoots out of its top
        g.add(mesh(Cyl(0.32, 0.38, 2.6, 8), crude, 0, 1.3, 0));
        g.add(mesh(Box(1.2, 0.3, 0.3), metal, 0, 1.4, 0));
        g.add(flat(mesh(new THREE.TorusGeometry(0.35, 0.08, 5, 12), oilRed, 0, 2.0, 0)));
        g.add(mesh(Cyl(0.45, 0.3, 0.35, 8), metal, 0, 2.7, 0));
        nozzle(g, 0, 2.9, 0);
        return g;
      }
      const h = heights[n][i] ?? 6; // a distillation column: tall, banded, a platform near the top, spraying from it
      g.add(mesh(Cyl(0.7, 0.8, h, 12), steelWhite, 0, h / 2, 0));
      for (let y = 1.2; y < h - 0.5; y += 1.3) g.add(flat(mesh(new THREE.TorusGeometry(0.78, 0.08, 4, 16), darkMetal, 0, y, 0)));
      g.add(mesh(Cyl(1.05, 1.05, 0.12, 12), darkMetal, 0, h - 0.9, 0));
      g.add(mesh(new THREE.SphereGeometry(0.7, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), steelWhite, 0, h, 0));
      g.add(mesh(Cyl(0.18, 0.18, 0.7, 6), crude, 0, h + 0.85, 0));
      nozzle(g, 0, h + 1.2, 0);
      return g;
    },
    mounts(n) {
      if (n === 1) return [{ x: 3.95 * PUMP, y: 0, z: 0, s: PUMP }];
      if (n === 2) return [-2.4, -0.4].map((x) => ({ x, y: 0.3, z: 2.6, s: 0.85 })); // beside the pumpjack
      return refineryCols(n).map((z) => ({ x: -0.9, y: 0, z, s: 0.85 }));
    },
  };
}

/** Position of `o` in `top`'s space. */
function inSpace(o: THREE.Object3D, top: THREE.Object3D): THREE.Vector3 {
  const v = new THREE.Vector3();
  for (let p: THREE.Object3D | null = o; p && p !== top; p = p.parent) {
    p.updateMatrix();
    v.applyMatrix4(p.matrix);
  }
  return v;
}

export function buildTower(type: string, color: string): TowerModel {
  const root = new THREE.Group();
  const inner = new THREE.Group(); // grows with level
  root.add(inner);
  const head = new THREE.Group();
  const muzzle = new THREE.Object3D();
  const kit = kitFor(type, new THREE.Color(color));
  const plinth = mesh(new THREE.CylinderGeometry(4.3, 4.8, 1.6, 8), plinthMat, 0, 0.8, 0);
  inner.add(plinth);
  inner.add(mesh(new THREE.CylinderGeometry(3.8, 4.1, 0.5, 8), plinthTop, 0, 1.85, 0));
  head.position.y = 2.1;
  head.scale.setScalar(1.3);
  head.add(muzzle);
  inner.add(head);
  const pips = new THREE.Group();
  inner.add(pips);

  let bodyObj: THREE.Object3D | null = null;
  let extrasObj: THREE.Object3D | null = null;
  let weapons: THREE.Object3D[] = [];
  let mounts: Mount[] = [];
  const muzzles: THREE.Object3D[] = [];
  let spins: THREE.Object3D[] = [];
  let bobs: THREE.Object3D[] = [];
  let nods: THREE.Object3D[] = [];
  let flares: THREE.Object3D[] = [];

  /** One body with n weapons on it (rebuilt only when the weapon count changes). */
  function build(n: number) {
    if (bodyObj) head.remove(bodyObj);
    for (const w of weapons) head.remove(w);
    bodyObj = kit.body(n);
    head.add(bodyObj);
    mounts = kit.mounts(n);
    weapons = mounts.map((m, i) => {
      const w = kit.weapon(n, i);
      w.position.set(m.x, m.y, m.z);
      w.rotation.set(m.rx ?? 0, m.ry ?? 0, m.rz ?? 0);
      w.scale.setScalar(m.s ?? 1);
      head.add(w);
      return w;
    });
    muzzles.length = 0;
    for (const w of weapons) muzzles.push(w.getObjectByName("nozzle") ?? w);
    const mid = new THREE.Vector3();
    for (const mz of muzzles) mid.add(inSpace(mz, head));
    muzzle.position.copy(mid.divideScalar(Math.max(1, muzzles.length)));
    collectMoving();
  }

  /** Find the parts that move (spin, bob, nod, flicker) after the model changed. */
  function collectMoving() {
    spins = []; bobs = []; nods = []; flares = [];
    head.traverse((o) => {
      if (o.name === "spin") spins.push(o);
      else if (o.name === "bob") { bobs.push(o); if (o.userData.y === undefined) o.userData.y = o.position.y; }
      else if (o.name === "nod") nods.push(o);
      else if (o.name === "flare") { flares.push(o); }
    });
  }

  let tier: Tier | null = null;
  return {
    root, head, muzzle, pips, muzzles,
    turns: kit.turns !== false,
    look: () => ({
      body: bodyObj?.name ?? "",
      bodies: head.children.filter((ch) => ch === bodyObj).length,
      weapons: weapons.length,
    }),
    setLevel(level: number) {
      if (tier) inner.remove(tier.group);
      tier = THEMED.has(type) // owner: every type looks different when upgraded
        ? { ...buildTheme(type, level, color, head.position.y), plinthSwap: false }
        : buildTier(level, color, head.position.y, tierStyle(type));
      inner.add(tier.group);
      plinth.material = tier.plinthSwap ? ironPlinth : plinthMat;
      inner.scale.setScalar(tierScale(level));
      const n = type === "laser" ? 1 : twinCount(level); // the laser pierces instead of doubling
      if (n !== weapons.length) build(n);
      if (extrasObj) head.remove(extrasObj);
      extrasObj = kit.extras?.(level) ?? null;
      if (extrasObj) head.add(extrasObj);
      collectMoving();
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
      if (!kit.swivel) return;
      weapons.forEach((w, i) => {
        w.rotation.y = aims && aims[i] !== undefined ? -(aims[i] - (kit.turns === false ? 0 : headAim)) : mounts[i]?.ry ?? 0;
      });
    },
    animate(t: number, firing: boolean) {
      tier?.animate(t, firing);
      for (const s of spins) s.rotation.y = t * (firing ? 3 : 0.8);
      bobs.forEach((b, i) => { b.position.y = (b.userData.y as number) + Math.sin(t * 2.4 + i * 1.7) * 0.2; });
      for (const nd of nods) nd.rotation.z = Math.sin(t * (firing ? 3.2 : 1.6)) * 0.22;
      flares.forEach((f, i) => { f.scale.set(1, 1 + Math.sin(t * 13 + i) * 0.2 + Math.sin(t * 7.3) * 0.15, 1); });
      if (kit.pulse) kit.pulse.emissiveIntensity = (firing ? 3 : 1.6) + Math.sin(t * 5) * 0.4;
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
