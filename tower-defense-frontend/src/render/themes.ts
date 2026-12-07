// Upgrade looks per tower type (owner: "a lot of the towers are getting the same upgraded look ... everything needs to
// look different"). Each type grows its own surroundings, one new piece per level from 2 to 10, that fit what it is:
// a machine-gun bunker, a fuel depot, a rocket launch site, a snail garden, a plague farm, a lab, a Victorian power
// station, frozen ground, a lookout post, an oil yard. The cannon keeps its stone fort and the beacon its glowing
// temple (tiers.ts), which now belong to them alone.
import * as THREE from "three";

const std = (color: THREE.ColorRepresentation, o: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.7, flatShading: true, ...o });
const glowMat = (color: THREE.ColorRepresentation, intensity = 2) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.4, toneMapped: false });

const M = {
  sand: std("#b89a64", { roughness: 0.95 }),
  wood: std("#7a5532"),
  darkWood: std("#4a3420"),
  rotWood: std("#5d5442"),
  concrete: std("#a9a59c", { roughness: 0.95 }),
  darkConcrete: std("#6f6c66", { roughness: 0.95 }),
  steel: std("#5a6068", { roughness: 0.35, metalness: 0.7 }),
  darkSteel: std("#2e3238", { roughness: 0.4, metalness: 0.7 }),
  olive: std("#5b6b3a"),
  camo: std("#4f5b34", { side: THREE.DoubleSide }),
  red: std("#c8382c"),
  yellow: std("#e8c22a"),
  black: std("#1d1d1f"),
  white: std("#eeeeea", { roughness: 0.4 }),
  labWhite: std("#e7ecef", { roughness: 0.3, metalness: 0.2 }),
  copper: std("#c67a3c", { roughness: 0.3, metalness: 0.85 }),
  brass: std("#d4a94a", { roughness: 0.25, metalness: 0.85 }),
  brick: std("#8e4a36", { roughness: 0.9 }),
  ceramic: std("#e9e2d0", { roughness: 0.2 }),
  moss: std("#4f7a33"),
  mossRock: std("#6f7768", { roughness: 0.95 }),
  mushroom: std("#e6d9bf"),
  toadRed: std("#c0362c"),
  reed: std("#6f8a3a"),
  cattail: std("#5a3a22"),
  lily: std("#3f8a3a", { side: THREE.DoubleSide }),
  pond: std("#3d6f7a", { roughness: 0.05, metalness: 0.3 }),
  slime: glowMat("#7fe04a", 0.6),
  bone: std("#e3dcc6"),
  hay: std("#a08a4a", { roughness: 1 }),
  grave: std("#8a8a86", { roughness: 0.95 }),
  crow: std("#18181c"),
  snow: std("#f4f8fb", { roughness: 0.9 }),
  ice: new THREE.MeshStandardMaterial({ color: "#bfefff", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85, flatShading: true }),
  frozen: std("#cdeefa", { roughness: 0.05, metalness: 0.2 }),
  coal: std("#202020"),
  carrot: std("#ef7a1e"),
  glass: new THREE.MeshStandardMaterial({ color: "#9fd8ff", roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.6 }),
  tarp: std("#6b5a3a", { side: THREE.DoubleSide }),
  map: std("#e8dcb8"),
  crude: std("#1c1916", { roughness: 0.2, metalness: 0.5 }),
  hazard: std("#e8c22a"),
};

/** One level's addition: a name (shown in tests) and how to build it. */
type Stage = { name: string; build(c: Ctx): void };

type Ctx = {
  group: THREE.Group;
  color: THREE.Color;
  headY: number;
  add(...o: THREE.Object3D[]): THREE.Object3D;
  spin(o: THREE.Object3D, speed: number): void;
  sway(o: THREE.Object3D, amount: number, speed?: number): void;
  bob(o: THREE.Object3D, amount: number): void;
  blink(mat: THREE.MeshStandardMaterial, speed: number): void;
  flicker(o: THREE.Object3D): void;
  orbit(o: THREE.Object3D, speed: number): void;
};

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, mat);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}
const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const cyl = (rt: number, rb: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 10) =>
  mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);
const sphere = (r: number, mat: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.SphereGeometry(r, 10, 8), mat, x, y, z);
const cone = (r: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 8) => mesh(new THREE.ConeGeometry(r, h, seg), mat, x, y, z);
/** A group at angle a (radians) on a circle of radius r, facing outwards. */
function at(a: number, r: number, ...kids: THREE.Object3D[]) {
  const g = new THREE.Group();
  g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  g.rotation.y = -a;
  g.add(...kids);
  return g;
}
const TAU = Math.PI * 2;
const around = (n: number, off = 0) => Array.from({ length: n }, (_, i) => (i / n) * TAU + off);

/** A pole with a light on top that blinks. */
function mast(c: Ctx, x: number, z: number, h: number, lamp: THREE.ColorRepresentation, mat = M.steel) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.add(cyl(0.12, 0.18, h, mat, 0, h / 2, 0, 6));
  const light = glowMat(lamp, 2.5);
  g.add(sphere(0.3, light, 0, h + 0.2, 0));
  c.blink(light, 2.5);
  return c.add(g);
}

function barrel(mat: THREE.Material, x: number, z: number, y = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.add(cyl(0.55, 0.55, 1.5, mat, 0, 0.75, 0, 12));
  for (const yy of [0.35, 1.15]) g.add(cyl(0.58, 0.58, 0.08, M.darkSteel, 0, yy, 0, 12));
  return g;
}

function crate(x: number, z: number, y = 0, s = 1, mat: THREE.Material = M.wood) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.add(box(1.4 * s, 1.0 * s, 1.0 * s, mat, 0, 0.5 * s, 0));
  g.add(box(1.45 * s, 0.14 * s, 1.05 * s, M.darkWood, 0, 0.5 * s, 0));
  return g;
}

function sign(c: Ctx, x: number, z: number, face: THREE.Material, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  g.add(cyl(0.08, 0.08, 2.2, M.steel, 0, 1.1, 0, 5));
  const d = box(1.2, 1.2, 0.08, face, 0, 2.4, 0);
  d.rotation.z = Math.PI / 4;
  g.add(d, box(0.75, 0.75, 0.1, M.black, 0, 2.4, 0.01));
  return c.add(g);
}

function fencePosts(c: Ctx, r: number, n: number, mat: THREE.Material, h = 1.8, broken = false) {
  const g = new THREE.Group();
  around(n).forEach((a, i) => {
    if (broken && i % 5 === 3) return;
    const p = box(0.25, h, 0.25, mat, Math.cos(a) * r, h / 2, Math.sin(a) * r);
    if (broken) p.rotation.z = ((i * 37) % 7 - 3) * 0.05;
    g.add(p);
    const a2 = a + TAU / n;
    if (broken && i % 4 === 1) return;
    for (const y of [h * 0.35, h * 0.8]) {
      const len = 2 * r * Math.sin(Math.PI / n);
      const rail = box(len, 0.12, 0.08, mat, Math.cos((a + a2) / 2) * r * Math.cos(Math.PI / n), y, Math.sin((a + a2) / 2) * r * Math.cos(Math.PI / n));
      rail.rotation.y = -(a + a2) / 2 + Math.PI / 2;
      g.add(rail);
    }
  });
  return c.add(g);
}

// ----------------------------------------------------------------------------------------------- the themes
const THEMES: Record<string, Stage[]> = {
  machine_gun: [ // a bunker
    { name: "sandbag ring", build(c) {
      for (const a of around(16)) {
        const bag = mesh(new THREE.CapsuleGeometry(0.42, 0.8, 2, 6), M.sand, Math.cos(a) * 5.8, 0.45, Math.sin(a) * 5.8);
        bag.rotation.set(Math.PI / 2, 0, a);
        c.add(bag);
      }
    } },
    { name: "ammo crates", build(c) { c.add(crate(-5.6, 3.6, 0, 1, M.olive)); c.add(crate(-5.4, 3.5, 1.0, 0.8, M.olive)); c.add(crate(-4.2, 4.8, 0, 0.9, M.olive)); } },
    { name: "concrete slab", build(c) { c.add(box(13, 0.5, 13, M.darkConcrete, 0, 0.25, 0)); } },
    { name: "barbed wire", build(c) {
      const wire = mesh(new THREE.TorusGeometry(7.6, 0.06, 3, 80), M.darkSteel, 0, 0.6, 0);
      wire.rotation.x = Math.PI / 2;
      c.add(wire);
      for (const a of around(40)) { const loop = mesh(new THREE.TorusGeometry(0.5, 0.04, 3, 8), M.darkSteel, Math.cos(a) * 7.6, 0.55, Math.sin(a) * 7.6); loop.rotation.y = -a; c.add(loop); }
      for (const a of around(8, 0.2)) c.add(box(0.12, 1.4, 0.12, M.wood, Math.cos(a) * 7.6, 0.7, Math.sin(a) * 7.6));
    } },
    { name: "camo net", build(c) {
      for (const [x, z] of [[4.5, -5.5], [6.2, -2.0]]) c.add(cyl(0.1, 0.1, 4.2, M.wood, x, 2.1, z, 5));
      const net = mesh(new THREE.PlaneGeometry(5.5, 3.2, 6, 3), M.camo, 5.4, 4.0, -3.8);
      net.rotation.set(-Math.PI / 2 + 0.25, 0, -0.9);
      c.add(net);
    } },
    { name: "searchlight", build(c) {
      const g = new THREE.Group();
      g.position.set(-5.5, 0, -4.5);
      g.add(cyl(0.15, 0.2, 5, M.darkSteel, 0, 2.5, 0, 6));
      const head = new THREE.Group();
      head.position.y = 5.2;
      const lampMat = glowMat("#fff6c8", 2.4);
      const lamp = cyl(0.6, 0.45, 0.9, M.darkSteel, 0, 0, 0, 10);
      lamp.rotation.z = Math.PI / 2 - 0.4;
      const lens = cyl(0.5, 0.5, 0.05, lampMat, 0.47, -0.18, 0, 12);
      lens.rotation.z = Math.PI / 2 - 0.4;
      head.add(lamp, lens);
      g.add(head);
      c.sway(head, 1.0, 0.6);
      c.add(g);
    } },
    { name: "oil drums", build(c) { c.add(barrel(M.olive, 5.8, 3.2)); c.add(barrel(M.olive, 6.6, 2.0)); const d = barrel(M.olive, 6.3, 4.4); d.rotation.x = Math.PI / 2; d.position.y = 0.55; c.add(d); } },
    { name: "radio mast", build(c) {
      const g = mast(c, -6.2, 0.5, 11, "#ff2a2a", M.darkSteel);
      for (const y of [4, 7, 10]) { const x = box(1.4, 0.06, 0.06, M.darkSteel, 0, y, 0); g.add(x); }
    } },
    { name: "army flag", build(c) {
      c.add(cyl(0.1, 0.1, 8, M.steel, 0, 4, 6.2, 6));
      const f = box(0.06, 1.4, 2.2, std(c.color), 0, 7.2, 7.3);
      c.add(f);
      c.sway(f, 0.3, 2.2);
    } },
  ],
  flamethrower: [ // a fuel depot
    { name: "fuel barrels", build(c) { for (const [x, z] of [[-5.4, 3.0], [-6.0, 1.8], [-4.6, 4.1]]) c.add(barrel(M.red, x, z)); } },
    { name: "hazard pad", build(c) {
      c.add(box(12.5, 0.35, 12.5, M.darkConcrete, 0, 0.17, 0));
      for (let i = -5; i <= 5; i++) { const s = box(0.6, 0.04, 12.6, i % 2 ? M.hazard : M.black, i * 0.62 + 2.8, 0.37, 0); s.scale.z = 0.08; s.position.z = 6.0; c.add(s); }
    } },
    { name: "gas cylinders", build(c) {
      c.add(box(3.2, 0.2, 1.0, M.steel, 4.8, 2.6, 4.2));
      for (let i = 0; i < 4; i++) { c.add(cyl(0.3, 0.3, 2.4, M.yellow, 3.6 + i * 0.8, 1.2, 4.2, 10)); c.add(sphere(0.3, M.yellow, 3.6 + i * 0.8, 2.4, 4.2)); }
    } },
    { name: "fuel pipes", build(c) {
      const pipe = mesh(new THREE.TorusGeometry(5.2, 0.16, 6, 40, Math.PI * 0.8), M.red, 0, 0.6, 0);
      pipe.rotation.x = Math.PI / 2;
      c.add(pipe);
      for (const a of [0.3, 1.2, 2.2]) c.add(mesh(new THREE.TorusGeometry(0.35, 0.08, 5, 10), M.darkSteel, Math.cos(a) * 5.2, 0.6, Math.sin(a) * 5.2));
    } },
    { name: "flammable sign", build(c) { sign(c, 6.4, -2.4, glowMat("#ff5a1a", 0.4), 0.6); } },
    { name: "fuel tank", build(c) {
      const t = mesh(new THREE.CapsuleGeometry(1.1, 3.6, 4, 12), M.white, -4.8, 1.6, -4.4);
      t.rotation.set(0, 0.7, Math.PI / 2);
      c.add(t);
      for (const dx of [-1.2, 1.2]) c.add(box(0.3, 0.6, 1.6, M.darkSteel, -4.8 + dx * Math.cos(0.7), 0.3, -4.4 + dx * Math.sin(-0.7)));
      const band = mesh(new THREE.TorusGeometry(1.12, 0.1, 5, 16), M.red, -4.8, 1.6, -4.4);
      band.rotation.y = 0.7 + Math.PI / 2;
      c.add(band);
    } },
    { name: "chain-link fence", build(c) { fencePosts(c, 7.6, 14, M.steel, 2.2); } },
    { name: "flare vent", build(c) {
      c.add(cyl(0.3, 0.4, 7, M.darkSteel, 6.0, 3.5, -5.0, 8));
      const f = cone(0.5, 1.6, glowMat("#ff8a2a", 2.8), 6.0, 7.9, -5.0);
      f.castShadow = false;
      c.add(f);
      c.flicker(f);
    } },
    { name: "scorch marks", build(c) {
      for (const a of around(6, 0.4)) { const s = mesh(new THREE.CircleGeometry(1.3, 9), M.coal, Math.cos(a) * 7.4, 0.06, Math.sin(a) * 7.4); s.rotation.x = -Math.PI / 2; s.receiveShadow = true; s.castShadow = false; c.add(s); }
    } },
  ],
  rocket: [ // a launch site
    { name: "rocket crates", build(c) { c.add(crate(-5.5, 3.5, 0, 1.2, M.olive)); c.add(crate(-5.3, 3.5, 1.2, 1.0, M.olive)); } },
    { name: "launch pad", build(c) {
      c.add(box(14, 0.4, 14, M.concrete, 0, 0.2, 0));
      for (const s of [-1, 1]) { c.add(box(14, 0.03, 0.3, M.yellow, 0, 0.42, s * 6.6)); c.add(box(0.3, 0.03, 14, M.yellow, s * 6.6, 0.42, 0)); }
    } },
    { name: "blast walls", build(c) {
      for (const a of [Math.PI * 0.75, Math.PI * 1.25]) { const w = at(a, 6.6, box(1.0, 3.2, 5.5, M.darkConcrete, 0, 1.6, 0)); w.children[0].rotation.z = -0.15; c.add(w); }
    } },
    { name: "radar dish", build(c) {
      const g = new THREE.Group();
      g.position.set(5.6, 0, -5.0);
      g.add(cyl(0.2, 0.3, 4, M.steel, 0, 2, 0, 6));
      const head = new THREE.Group();
      head.position.y = 4.2;
      const dish = mesh(new THREE.SphereGeometry(1.6, 14, 6, 0, TAU, 0, Math.PI / 3.2), M.labWhite, 0, 0, 0);
      (dish.material as THREE.Material).side = THREE.DoubleSide;
      dish.rotation.z = Math.PI / 2 + 0.5;
      head.add(dish, cyl(0.05, 0.05, 1.3, M.steel, 0.7, 0.3, 0, 4));
      g.add(head);
      c.spin(head, 1.2);
      c.add(g);
    } },
    { name: "spare rockets", build(c) {
      c.add(box(0.3, 1.6, 4.2, M.steel, 6.2, 0.8, 3.2));
      for (let i = 0; i < 4; i++) {
        const r = cyl(0.3, 0.3, 3.2, M.white, 6.0, 1.9, 1.6 + i * 1.05, 8);
        r.rotation.z = Math.PI / 2;
        const n = cone(0.3, 0.7, M.red, 7.95, 1.9, 1.6 + i * 1.05);
        n.rotation.z = -Math.PI / 2;
        c.add(r, n);
      }
    } },
    { name: "control hut", build(c) {
      const g = at(Math.PI * 1.55, 7.2, box(3.2, 2.4, 2.6, M.olive, 0, 1.2, 0), box(3.5, 0.3, 2.9, M.darkSteel, 0, 2.55, 0),
        box(0.06, 0.6, 1.6, glowMat("#9fe8ff", 1.2), -1.62, 1.6, 0));
      c.add(g);
    } },
    { name: "antenna", build(c) { mast(c, 7.0, -1.8, 10, "#ff2a2a", M.darkSteel); } },
    { name: "floodlights", build(c) {
      for (const [x, z] of [[-5.6, -5.2], [5.6, 5.2]]) {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.add(cyl(0.18, 0.25, 7, M.darkSteel, 0, 3.5, 0, 6), box(1.8, 0.9, 0.3, M.darkSteel, 0, 7.2, 0), box(1.6, 0.7, 0.05, glowMat("#fff6d8", 2), 0, 7.2, 0.18 * Math.sign(-z)));
        g.lookAt(0, 0, 0);
        c.add(g);
      }
    } },
    { name: "missile on stand", build(c) {
      const g = new THREE.Group();
      g.position.set(-6.8, 0, -3.0);
      g.add(box(1.2, 0.4, 1.2, M.darkSteel, 0, 0.2, 0), cyl(0.5, 0.5, 6.5, M.white, 0, 3.6, 0, 12), cone(0.5, 1.4, M.red, 0, 7.55, 0, 12));
      for (const a of around(4)) { const fin = box(0.08, 1.2, 0.9, M.red, Math.cos(a) * 0.6, 1.2, Math.sin(a) * 0.6); fin.rotation.y = -a; g.add(fin); }
      c.add(g);
    } },
  ],
  slime: [ // the snail's garden
    { name: "mossy rocks", build(c) {
      for (const [x, z, r] of [[-5.6, 3.4, 1.1], [5.2, 4.6, 0.8], [4.6, -5.4, 1.2]]) {
        c.add(mesh(new THREE.DodecahedronGeometry(r, 0), M.mossRock, x, r * 0.6, z));
        const cap = mesh(new THREE.SphereGeometry(r * 0.85, 8, 4, 0, TAU, 0, Math.PI / 2.4), M.moss, x, r * 0.75, z);
        c.add(cap);
      }
    } },
    { name: "mushrooms", build(c) {
      for (const [x, z, s] of [[-4.6, -4.6, 1], [-5.4, -3.6, 0.7], [-3.8, -5.6, 0.6], [5.8, 1.0, 0.8]]) {
        c.add(cyl(0.15 * s, 0.2 * s, 0.9 * s, M.mushroom, x, 0.45 * s, z, 6));
        c.add(mesh(new THREE.SphereGeometry(0.55 * s, 10, 5, 0, TAU, 0, Math.PI / 2), M.mushroom, x, 0.85 * s, z));
      }
    } },
    { name: "slime trails", build(c) {
      for (const a of around(5, 0.3)) {
        const t = mesh(new THREE.CircleGeometry(1, 10), M.slime, Math.cos(a) * 6.4, 0.05, Math.sin(a) * 6.4);
        t.rotation.x = -Math.PI / 2;
        t.scale.set(2.2, 0.7, 1);
        t.rotation.z = a;
        t.castShadow = false;
        c.add(t);
      }
    } },
    { name: "cattails", build(c) {
      for (let i = 0; i < 9; i++) {
        const a = 2.4 + i * 0.13, r = 6.2 + (i % 3) * 0.5, h = 2.4 + (i % 4) * 0.5;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        c.add(cyl(0.05, 0.07, h, M.reed, x, h / 2, z, 4));
        if (i % 2 === 0) c.add(cyl(0.16, 0.16, 0.7, M.cattail, x, h - 0.2, z, 6));
      }
    } },
    { name: "lily pond", build(c) {
      const p = mesh(new THREE.CircleGeometry(2.6, 18), M.pond, 5.4, 0.08, 4.2);
      p.rotation.x = -Math.PI / 2;
      p.castShadow = false;
      c.add(p);
      for (const [dx, dz] of [[-0.9, 0.4], [0.8, -0.6], [0.3, 1.2]]) {
        const l = mesh(new THREE.CircleGeometry(0.55, 10, 0.3, TAU - 0.6), M.lily, 5.4 + dx, 0.12, 4.2 + dz);
        l.rotation.x = -Math.PI / 2;
        l.castShadow = false;
        c.add(l);
      }
    } },
    { name: "toadstools", build(c) {
      for (const [x, z, s] of [[6.4, -2.4, 1.4], [-6.8, 0.2, 1.7]]) {
        c.add(cyl(0.3 * s, 0.4 * s, 1.6 * s, M.mushroom, x, 0.8 * s, z, 8));
        c.add(mesh(new THREE.SphereGeometry(1.0 * s, 12, 6, 0, TAU, 0, Math.PI / 2), M.toadRed, x, 1.5 * s, z));
        for (const a of around(5)) c.add(sphere(0.14 * s, M.white, x + Math.cos(a) * 0.6 * s, 1.5 * s + 0.75 * s, z + Math.sin(a) * 0.6 * s));
      }
    } },
    { name: "baby snails", build(c) {
      const ring = new THREE.Group();
      for (const a of around(3, 0.5)) {
        const g = at(a, 6.0);
        const shell = mesh(new THREE.TorusGeometry(0.35, 0.22, 6, 10), std(c.color), 0, 0.5, 0);
        g.add(shell, box(0.25, 0.25, 1.0, M.mushroom, 0, 0.15, 0.2));
        ring.add(g);
      }
      c.add(ring);
      c.spin(ring, 0.08);
    } },
    { name: "ferns", build(c) {
      for (const [x, z] of [[-6.6, 4.6], [2.0, -7.0], [-2.4, 6.8]]) {
        for (const a of around(6)) { const f = cone(0.35, 2.4, M.moss, x + Math.cos(a) * 0.7, 0.9, z + Math.sin(a) * 0.7, 4); f.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); c.add(f); }
      }
    } },
    { name: "mossy arch", build(c) {
      const arch = mesh(new THREE.TorusGeometry(2.4, 0.5, 6, 14, Math.PI), M.mossRock, -6.0, 0, -5.2);
      arch.rotation.y = 0.8;
      c.add(arch);
      const moss = mesh(new THREE.TorusGeometry(2.4, 0.56, 6, 14, Math.PI * 0.5), M.moss, -6.0, 0.05, -5.2);
      moss.rotation.set(0, 0.8, Math.PI * 0.25);
      c.add(moss);
    } },
  ],
  plague: [ // a rotten farm
    { name: "broken fence", build(c) { fencePosts(c, 7.0, 12, M.rotWood, 1.6, true); } },
    { name: "bone pile", build(c) {
      for (let i = 0; i < 7; i++) { const b = cyl(0.1, 0.1, 1.2, M.bone, -5.4 + (i % 3) * 0.4, 0.15 + Math.floor(i / 3) * 0.15, 3.8 + (i % 2) * 0.4, 5); b.rotation.set(Math.PI / 2, i * 0.9, 0); c.add(b); }
      c.add(sphere(0.35, M.bone, -5.0, 0.55, 4.2));
    } },
    { name: "crows", build(c) {
      for (const [x, z] of [[5.6, -4.2], [-6.2, -2.6]]) {
        c.add(box(0.2, 2.2, 0.2, M.rotWood, x, 1.1, z));
        const crow = new THREE.Group();
        crow.position.set(x, 2.5, z);
        crow.add(mesh(new THREE.SphereGeometry(0.32, 6, 5), M.crow, 0, 0, 0), cone(0.1, 0.35, M.yellow, 0.36, 0.05, 0, 4));
        (crow.children[1] as THREE.Mesh).rotation.z = -Math.PI / 2;
        crow.add(box(0.5, 0.06, 0.6, M.crow, -0.2, 0.05, 0));
        c.add(crow);
        c.sway(crow, 0.6, 1.3);
      }
    } },
    { name: "rotten hay", build(c) {
      for (const [x, z] of [[5.8, 3.2], [6.6, 1.8]]) { const h = cyl(0.8, 0.8, 1.4, M.hay, x, 0.8, z, 10); h.rotation.x = Math.PI / 2; c.add(h); }
    } },
    { name: "gravestones", build(c) {
      for (const [x, z, t] of [[-6.4, 1.0, 0.1], [-6.0, -0.8, -0.15], [-5.6, 5.4, 0.05]]) {
        const g = box(1.0, 1.4, 0.3, M.grave, x, 0.7, z);
        g.rotation.set(0, 1.2, t);
        c.add(g, mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 10, 1, false, 0, Math.PI), M.grave, x, 1.4, z));
      }
    } },
    { name: "skull pike", build(c) {
      c.add(cyl(0.08, 0.1, 4.6, M.rotWood, 4.4, 2.3, -6.4, 5));
      c.add(sphere(0.5, M.bone, 4.4, 4.9, -6.4), box(0.5, 0.25, 0.45, M.bone, 4.55, 4.5, -6.4));
    } },
    { name: "fly swarm", build(c) {
      const swarm = new THREE.Group();
      swarm.position.y = c.headY + 1;
      for (let i = 0; i < 14; i++) { const a = i * 2.39; swarm.add(mesh(new THREE.SphereGeometry(0.1, 4, 3), M.crow, Math.cos(a) * (2 + (i % 3)), Math.sin(i * 1.7) * 1.2, Math.sin(a) * (2 + (i % 3)))); }
      c.add(swarm);
      c.spin(swarm, 2.6);
      c.bob(swarm, 0.4);
    } },
    { name: "sick lantern", build(c) {
      c.add(cyl(0.08, 0.1, 3.2, M.rotWood, -3.4, 1.6, -6.4, 5));
      const l = box(0.5, 0.7, 0.5, glowMat("#9be04a", 1.6), -3.4, 3.4, -6.4);
      c.add(l);
      c.flicker(l);
    } },
    { name: "dead tree", build(c) {
      const g = new THREE.Group();
      g.position.set(-6.8, 0, -4.8);
      g.add(cyl(0.3, 0.55, 6, M.darkWood, 0, 3, 0, 6));
      for (const [y, a, l] of [[3.5, 0.6, 2.4], [4.6, -1.2, 2.0], [5.6, 2.4, 1.6]] as const) {
        const b = cyl(0.08, 0.18, l, M.darkWood, Math.cos(a) * l * 0.4, y + 0.6, Math.sin(a) * l * 0.4, 5);
        b.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
        g.add(b);
      }
      c.add(g);
    } },
  ],
  laser: [ // a lab
    { name: "cable bundles", build(c) {
      for (const a of around(3, 0.5)) { const cb = mesh(new THREE.TorusGeometry(2.5, 0.14, 5, 12, Math.PI * 0.6), M.black, Math.cos(a) * 3.2, 0.1, Math.sin(a) * 3.2); cb.rotation.set(Math.PI / 2, 0, a); c.add(cb); }
    } },
    { name: "clean-room floor", build(c) {
      c.add(mesh(new THREE.CylinderGeometry(7.4, 7.6, 0.3, 6), M.labWhite, 0, 0.15, 0));
      const edge = mesh(new THREE.TorusGeometry(7.45, 0.07, 4, 6), glowMat(c.color, 1.0), 0, 0.32, 0);
      edge.rotation.x = Math.PI / 2;
      edge.castShadow = false;
      c.add(edge);
    } },
    { name: "server racks", build(c) {
      for (const [x, z] of [[-5.6, 3.6], [-4.4, 4.6]]) {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = 0.7;
        g.add(box(1.0, 3.0, 1.0, M.darkSteel, 0, 1.5, 0));
        for (let i = 0; i < 5; i++) { const led = glowMat(i % 2 ? "#5cff7a" : c.color, 2); g.add(box(0.6, 0.08, 0.04, led, 0, 0.6 + i * 0.5, 0.52)); c.blink(led, 1 + i * 0.7); }
        c.add(g);
      }
    } },
    { name: "coolant tanks", build(c) {
      for (const [x, z] of [[5.4, 3.8], [6.2, 2.4]]) { c.add(cyl(0.7, 0.7, 2.8, M.labWhite, x, 1.4, z, 14)); c.add(cyl(0.72, 0.72, 0.3, std("#4fa8ff"), x, 2.1, z, 14)); c.add(sphere(0.7, M.labWhite, x, 2.8, z)); }
    } },
    { name: "capacitor bank", build(c) {
      for (let i = 0; i < 4; i++) { c.add(cyl(0.35, 0.35, 1.6, std("#2f5fa8"), -5.8 + i * 0.85, 0.8, -4.6, 10)); c.add(cyl(0.12, 0.12, 0.3, M.steel, -5.8 + i * 0.85, 1.75, -4.6, 6)); }
    } },
    { name: "radiation signs", build(c) { sign(c, 6.6, -3.4, M.yellow, 0.9); sign(c, -6.8, 0.6, M.yellow, -1.4); } },
    { name: "satellite dish", build(c) {
      const g = new THREE.Group();
      g.position.set(5.4, 0, -5.6);
      g.add(cyl(0.25, 0.35, 3.0, M.labWhite, 0, 1.5, 0, 8));
      const dish = mesh(new THREE.SphereGeometry(2.0, 16, 6, 0, TAU, 0, Math.PI / 3.2), M.labWhite, 0, 3.4, 0);
      (dish.material as THREE.Material).side = THREE.DoubleSide;
      dish.rotation.set(-0.9, 0.4, 0);
      g.add(dish);
      c.add(g);
    } },
    { name: "control console", build(c) {
      const g = at(Math.PI * 0.5, 7.0, box(3.0, 1.2, 1.2, M.labWhite, 0, 0.6, 0));
      const screen = box(2.6, 1.3, 0.1, glowMat(c.color, 1.3), 0, 1.9, 0.1);
      screen.rotation.x = -0.35;
      g.add(screen);
      c.blink(screen.material as THREE.MeshStandardMaterial, 0.6);
      c.add(g);
    } },
    { name: "safety railing", build(c) { fencePosts(c, 7.9, 18, M.yellow, 1.2); } },
  ],
  tesla: [ // a Victorian power station
    { name: "insulator posts", build(c) {
      for (const a of around(4, Math.PI / 4)) {
        const x = Math.cos(a) * 6, z = Math.sin(a) * 6;
        c.add(cyl(0.18, 0.22, 2.0, M.darkWood, x, 1, z, 6));
        for (let k = 0; k < 3; k++) c.add(cyl(0.38 - k * 0.06, 0.3, 0.25, M.ceramic, x, 2.1 + k * 0.28, z, 10));
      }
    } },
    { name: "brick base", build(c) { c.add(mesh(new THREE.CylinderGeometry(6.8, 7.1, 0.9, 16), M.brick, 0, 0.45, 0)); } },
    { name: "transformers", build(c) {
      for (const [x, z] of [[-5.2, 4.0], [5.4, -4.0]]) {
        c.add(box(1.6, 2.0, 1.2, std("#4a5a4a"), x, 1.0, z));
        for (let k = 0; k < 5; k++) c.add(box(0.06, 1.6, 1.25, M.darkSteel, x - 0.6 + k * 0.3, 1.0, z));
        for (const dz of [-0.35, 0.35]) c.add(cyl(0.12, 0.16, 0.7, M.ceramic, x, 2.35, z + dz, 8));
      }
    } },
    { name: "spark gap", build(c) {
      const g = new THREE.Group();
      g.position.set(6.2, 0, 3.0);
      for (const dz of [-0.7, 0.7]) { g.add(cyl(0.08, 0.1, 3.4, M.copper, 0, 1.7, dz, 6)); g.add(cone(0.12, 0.4, M.copper, 0, 3.5, dz * 0.4, 6)); }
      const arc = box(0.06, 0.06, 0.55, glowMat("#bfe8ff", 4), 0, 3.6, 0);
      arc.castShadow = false;
      g.add(arc);
      c.flicker(arc);
      c.add(g);
    } },
    { name: "telegraph poles", build(c) {
      for (const [x, z] of [[-7.4, -3.2], [-3.0, -7.4]]) { c.add(cyl(0.16, 0.22, 7, M.darkWood, x, 3.5, z, 6)); c.add(box(2.0, 0.15, 0.15, M.darkWood, x, 6.6, z)); }
      const wire = mesh(new THREE.CylinderGeometry(0.03, 0.03, Math.hypot(4.4, 4.2), 3), M.black, -5.2, 6.55, -5.3);
      wire.rotation.set(Math.PI / 2, 0, -Math.atan2(4.2, 4.4) + Math.PI / 2);
      wire.rotation.order = "YXZ";
      wire.lookAt(-3.0, 6.55, -7.4);
      wire.rotateX(Math.PI / 2);
      c.add(wire);
    } },
    { name: "gauges", build(c) {
      const g = at(Math.PI * 0.6, 6.6, box(2.2, 1.6, 0.4, M.darkWood, 0, 1.4, 0));
      for (const dx of [-0.55, 0.55]) {
        const face = cyl(0.42, 0.42, 0.06, M.ceramic, dx, 1.45, 0.24, 14);
        face.rotation.x = Math.PI / 2;
        const needle = box(0.04, 0.34, 0.02, M.red, dx, 1.55, 0.29);
        g.add(face, mesh(new THREE.TorusGeometry(0.44, 0.05, 4, 16), M.brass, dx, 1.45, 0.24), needle);
        c.sway(needle, 0.5, 3 + dx);
      }
      c.add(g);
    } },
    { name: "faraday cage", build(c) {
      const g = new THREE.Group();
      g.position.set(-6.0, 0, 3.6);
      for (const a of around(8)) g.add(cyl(0.04, 0.04, 3.0, M.copper, Math.cos(a) * 1.2, 1.5, Math.sin(a) * 1.2, 3));
      for (const y of [0.1, 1.5, 3.0]) { const r = mesh(new THREE.TorusGeometry(1.2, 0.05, 3, 16), M.copper, 0, y, 0); r.rotation.x = Math.PI / 2; g.add(r); }
      g.add(mesh(new THREE.SphereGeometry(1.2, 10, 4, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#c67a3c", wireframe: true }), 0, 3.0, 0));
      c.add(g);
    } },
    { name: "lightning rods", build(c) {
      for (const a of around(3, 0.2)) { const x = Math.cos(a) * 7.2, z = Math.sin(a) * 7.2; c.add(cyl(0.06, 0.1, 6.5, M.copper, x, 3.25, z, 5)); c.add(cone(0.14, 0.6, M.copper, x, 6.8, z, 5)); }
    } },
    { name: "warning lamp", build(c) { mast(c, 0, 7.6, 5.5, "#ffb12a", M.brass); } },
  ],
  ice: [ // frozen ground
    { name: "snow drifts", build(c) {
      for (const [x, z, r] of [[-5.4, 3.6, 1.6], [5.6, 4.0, 1.3], [4.8, -5.0, 1.8], [-5.8, -4.0, 1.2]]) {
        const d = mesh(new THREE.SphereGeometry(r, 10, 6, 0, TAU, 0, Math.PI / 2), M.snow, x, 0, z);
        d.scale.set(1.6, 0.55, 1);
        d.rotation.y = x;
        c.add(d);
      }
    } },
    { name: "frozen pond", build(c) {
      const p = mesh(new THREE.CircleGeometry(7.4, 24), M.frozen, 0, 0.07, 0);
      p.rotation.x = -Math.PI / 2;
      p.castShadow = false;
      c.add(p);
    } },
    { name: "ice spikes", build(c) {
      for (const a of around(7, 0.3)) { const s = cone(0.45, 2.6, M.ice, Math.cos(a) * 6.4, 1.1, Math.sin(a) * 6.4, 5); s.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); c.add(s); }
    } },
    { name: "icicles", build(c) {
      for (const a of around(14)) { const i = cone(0.16, 1.0 + ((a * 7) % 0.6), M.ice, Math.cos(a) * 4.65, 1.25, Math.sin(a) * 4.65, 4); i.rotation.x = Math.PI; c.add(i); }
    } },
    { name: "snowman", build(c) {
      const g = new THREE.Group();
      g.position.set(6.2, 0, -1.6);
      g.add(sphere(1.0, M.snow, 0, 0.9, 0), sphere(0.7, M.snow, 0, 2.3, 0), sphere(0.5, M.snow, 0, 3.3, 0));
      const nose = cone(0.1, 0.6, M.carrot, 0, 3.3, 0.6, 5);
      nose.rotation.x = Math.PI / 2;
      g.add(nose, sphere(0.07, M.coal, -0.18, 3.45, 0.43), sphere(0.07, M.coal, 0.18, 3.45, 0.43));
      g.add(cyl(0.45, 0.45, 0.08, M.black, 0, 3.7, 0, 10), cyl(0.3, 0.3, 0.6, M.black, 0, 4.0, 0, 10));
      g.rotation.y = -1.2;
      c.add(g);
    } },
    { name: "frost pillars", build(c) {
      for (const [x, z, h] of [[-6.4, 0.8, 5], [-5.2, -5.8, 6.5]]) { const p = mesh(new THREE.OctahedronGeometry(1, 0), M.ice, x, h / 2, z); p.scale.set(0.8, h / 2, 0.8); c.add(p); }
    } },
    { name: "snowfall", build(c) {
      const flakes = new THREE.Group();
      for (let i = 0; i < 30; i++) { const a = i * 2.39, r = 2 + (i % 5) * 1.2; flakes.add(mesh(new THREE.OctahedronGeometry(0.12, 0), M.snow, Math.cos(a) * r, 2 + ((i * 13) % 10) * 1.0, Math.sin(a) * r)); }
      c.add(flakes);
      c.spin(flakes, 0.3);
      c.bob(flakes, 0.6);
    } },
    { name: "ice arch", build(c) {
      const arch = mesh(new THREE.TorusGeometry(2.6, 0.45, 5, 12, Math.PI), M.ice, 0, 0, 7.2);
      c.add(arch);
    } },
    { name: "frozen banner", build(c) {
      c.add(cyl(0.1, 0.1, 8, M.ice, -7.0, 4, 4.0, 6));
      c.add(box(0.06, 2.0, 1.6, std(c.color), -7.0, 6.8, 4.85));
      for (let k = 0; k < 4; k++) { const i = cone(0.08, 0.5, M.ice, -7.0, 5.6, 4.2 + k * 0.4, 4); i.rotation.x = Math.PI; c.add(i); }
    } },
  ],
  marker: [ // a lookout post
    { name: "telescope", build(c) {
      const g = new THREE.Group();
      g.position.set(-5.4, 0, 3.6);
      for (const a of around(3)) { const l = cyl(0.05, 0.05, 2.4, M.darkWood, Math.cos(a) * 0.4, 1.1, Math.sin(a) * 0.4, 4); l.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3); g.add(l); }
      const scope = cyl(0.15, 0.28, 2.2, M.brass, 0.3, 2.5, 0, 10);
      scope.rotation.z = Math.PI / 2 - 0.4;
      g.add(scope);
      c.sway(g, 0.6, 0.4);
      c.add(g);
    } },
    { name: "plank deck", build(c) {
      for (let i = -6; i <= 6; i++) c.add(box(1.0, 0.25, 14, i % 2 ? M.wood : M.darkWood, i * 1.05, 0.13, 0));
    } },
    { name: "map table", build(c) {
      const g = at(Math.PI * 1.3, 6.2, box(2.4, 0.15, 1.6, M.darkWood, 0, 1.2, 0), box(2.1, 0.03, 1.3, M.map, 0, 1.29, 0));
      for (const [dx, dz] of [[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]]) g.add(box(0.12, 1.2, 0.12, M.darkWood, dx, 0.6, dz));
      c.add(g);
    } },
    { name: "spotlight", build(c) {
      const g = new THREE.Group();
      g.position.set(5.8, 0, -4.4);
      g.add(cyl(0.15, 0.2, 3.6, M.darkSteel, 0, 1.8, 0, 6));
      const head = new THREE.Group();
      head.position.y = 3.8;
      const can = cyl(0.55, 0.4, 0.9, M.darkSteel, 0, 0, 0, 10);
      can.rotation.z = Math.PI / 2 - 0.3;
      const lens = cyl(0.48, 0.48, 0.05, glowMat("#fff6c8", 2.4), 0.46, -0.14, 0, 12);
      lens.rotation.z = Math.PI / 2 - 0.3;
      head.add(can, lens);
      g.add(head);
      c.spin(head, 0.7);
      c.add(g);
    } },
    { name: "radome", build(c) { // a radar station's white dome
      c.add(cyl(1.6, 1.8, 1.2, M.darkConcrete, -5.8, 0.6, 4.8, 10));
      c.add(mesh(new THREE.IcosahedronGeometry(1.9, 1), M.labWhite, -5.8, 2.4, 4.8));
    } },
    { name: "antenna array", build(c) {
      for (let i = 0; i < 3; i++) mast(c, -6.8 + i * 0.9, -3.4 - i * 0.6, 5 + i * 1.5, "#ff3a3a", M.darkSteel);
    } },
    { name: "periscope", build(c) {
      const g = new THREE.Group();
      g.position.set(3.0, 0, 6.6);
      g.add(cyl(0.25, 0.25, 4.5, M.darkSteel, 0, 2.25, 0, 8), box(0.6, 0.6, 1.1, M.darkSteel, 0, 4.6, 0.3), box(0.45, 0.4, 0.05, M.glass, 0, 4.6, 0.86));
      c.spin(g, 0.25);
      c.add(g);
    } },
    { name: "crow's nest", build(c) {
      c.add(cyl(0.22, 0.3, 11, M.darkWood, -7.4, 5.5, 1.6, 6));
      const nest = mesh(new THREE.CylinderGeometry(1.1, 0.9, 1.0, 10, 1, true), M.wood, -7.4, 11, 1.6);
      (nest.material as THREE.Material).side = THREE.DoubleSide;
      c.add(nest, cyl(1.0, 1.0, 0.1, M.darkWood, -7.4, 10.55, 1.6, 10));
    } },
    { name: "second spotlight", build(c) {
      const head = new THREE.Group();
      head.position.set(-3.4, 11.5, 1.6);
      const can = cyl(0.4, 0.3, 0.7, M.darkSteel, 0, 0, 0, 10);
      can.rotation.z = Math.PI / 2 - 0.3;
      head.add(can, cyl(0.35, 0.35, 0.05, glowMat("#fff6c8", 2.4), 0.36, -0.1, 0, 12));
      head.children[1].rotation.z = Math.PI / 2 - 0.3;
      const pivot = new THREE.Group();
      pivot.position.set(-7.4, 0, 1.6);
      head.position.set(0, 11.6, 0);
      pivot.add(head);
      c.spin(head, -0.9);
      c.add(pivot);
    } },
  ],
  arrow: [ // an archers' yard (the arrow tower: built and themed, not in the game yet)
    { name: "archery butts", build(c) { // straw targets on trestles
      for (const [a, r] of [[0.6, 6.2], [1.1, 6.4]]) {
        const g = at(a, r, cyl(0.9, 0.9, 0.5, M.hay, 0, 1.4, 0, 14), cyl(0.55, 0.55, 0.52, M.white, 0, 1.4, 0, 14), cyl(0.25, 0.25, 0.54, M.red, 0, 1.4, 0, 12));
        for (const ch of g.children) ch.rotation.z = Math.PI / 2;
        g.add(box(0.12, 1.2, 0.12, M.darkWood, -0.3, 0.6, -0.6), box(0.12, 1.2, 0.12, M.darkWood, -0.3, 0.6, 0.6));
        c.add(g);
      }
    } },
    { name: "fletcher's bench", build(c) {
      const g = at(Math.PI * 1.25, 6.0, box(2.2, 0.15, 0.9, M.wood, 0, 1.0, 0));
      for (const [dx, dz] of [[-0.9, -0.35], [0.9, -0.35], [-0.9, 0.35], [0.9, 0.35]]) g.add(box(0.12, 1.0, 0.12, M.darkWood, dx, 0.5, dz));
      for (let i = 0; i < 6; i++) g.add(box(0.9, 0.04, 0.04, M.wood, -0.3 + (i % 3) * 0.1, 1.1, -0.3 + i * 0.12)); // shafts
      g.add(box(0.3, 0.05, 0.3, M.white, 0.7, 1.1, 0)); // a bundle of feathers
      c.add(g);
    } },
    { name: "arrow sheaves", build(c) { // bundles of arrows standing in barrels
      for (const [x, z] of [[-5.6, -4.6], [-6.5, -3.6]]) {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.add(cyl(0.45, 0.4, 1.0, M.darkWood, 0, 0.5, 0, 10));
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4, r = 0.25 * Math.sqrt(i / 9);
          const sh = cyl(0.03, 0.03, 1.4, M.wood, Math.cos(a) * r, 1.4, Math.sin(a) * r, 4);
          sh.rotation.set(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12);
          g.add(sh, box(0.02, 0.25, 0.14, M.white, Math.cos(a) * r, 2.05, Math.sin(a) * r));
        }
        c.add(g);
      }
    } },
    { name: "stake palisade", build(c) { // sharpened stakes round the edge
      for (const a of around(22)) {
        if (Math.abs(Math.sin(a)) < 0.2 && Math.cos(a) > 0) continue; // open toward the front
        const st = cyl(0.01, 0.18, 2.4, M.wood, Math.cos(a) * 7.4, 1.0, Math.sin(a) * 7.4, 5);
        st.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
        c.add(st);
      }
    } },
    { name: "pennant pole", build(c) {
      const g = new THREE.Group();
      g.position.set(-4.2, 0, 5.6);
      g.add(cyl(0.1, 0.14, 6.5, M.darkWood, 0, 3.25, 0, 6));
      const flag = box(1.8, 0.9, 0.04, std(c.color), 0.95, 5.9, 0);
      g.add(flag);
      c.sway(g, 0.05, 1.2);
      c.add(g);
    } },
    { name: "bolt rack", build(c) { // spare ballista bolts on a wall rack
      const g = at(Math.PI * 0.75, 6.3, box(0.15, 2.0, 0.15, M.darkWood, 0, 1.0, -1.0), box(0.15, 2.0, 0.15, M.darkWood, 0, 1.0, 1.0));
      for (let i = 0; i < 4; i++) {
        const b = cyl(0.06, 0.06, 2.4, M.wood, 0.1, 0.6 + i * 0.4, 0, 5);
        b.rotation.x = Math.PI / 2;
        const tip = cyl(0.0, 0.13, 0.35, M.darkSteel, 0.1, 0.6 + i * 0.4, 1.35, 6);
        tip.rotation.x = Math.PI / 2;
        g.add(b, tip);
      }
      c.add(g);
    } },
    { name: "bowyer's shed", build(c) { // a lean-to with bows hanging under it
      const g = at(Math.PI * 1.6, 6.4, box(2.6, 2.2, 0.15, M.darkWood, 0, 1.1, 0.8));
      const roof = box(2.9, 0.12, 1.9, M.rotWood, 0, 2.3, 0);
      roof.rotation.x = 0.25;
      g.add(roof, box(0.12, 2.0, 0.12, M.darkWood, -1.25, 1.0, -0.8), box(0.12, 2.0, 0.12, M.darkWood, 1.25, 1.0, -0.8));
      for (const x of [-0.7, 0, 0.7]) {
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.04, 4, 12, Math.PI * 0.8), M.wood);
        bow.position.set(x, 1.3, 0.65);
        bow.rotation.z = Math.PI / 2 + Math.PI * 0.1;
        g.add(bow);
      }
      c.add(g);
    } },
    { name: "torch stands", build(c) {
      for (const [x, z] of [[5.2, -5.2], [5.2, 5.2]]) {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.add(cyl(0.08, 0.1, 2.6, M.darkWood, 0, 1.3, 0, 5), cyl(0.28, 0.18, 0.35, M.darkSteel, 0, 2.7, 0, 8));
        const flame = glowMat("#ffb347", 2.2);
        g.add(mesh(new THREE.ConeGeometry(0.22, 0.6, 7), flame, 0, 3.1, 0));
        c.blink(flame, 2.2);
        c.add(g);
      }
    } },
    { name: "timber hoarding", build(c) { // a covered wooden gallery round the top of the turntable
      for (const a of around(8)) {
        const p = box(0.22, 3.4, 0.22, M.darkWood, Math.cos(a) * 4.6, 1.7, Math.sin(a) * 4.6);
        c.add(p);
      }
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 4.9, 0.35, 8, 1, true), M.wood);
      (ring.material as THREE.Material).side = THREE.DoubleSide;
      ring.position.y = 3.2;
      c.add(ring);
    } },
  ],
  oil: [ // the oil yard (the rig itself grows in models.ts)
    { name: "oil barrels", build(c) { for (const [x, z] of [[-6.4, 5.0], [-7.0, 3.9]]) c.add(barrel(M.crude, x, z)); } },
    { name: "valve wheel", build(c) {
      c.add(cyl(0.2, 0.2, 1.4, M.red, 6.8, 0.7, 5.4, 8));
      const w = mesh(new THREE.TorusGeometry(0.5, 0.08, 5, 14), M.red, 6.8, 1.5, 5.4);
      w.rotation.x = Math.PI / 2;
      c.add(w);
      c.spin(w, 0.2);
    } },
    { name: "hazard stripes", build(c) {
      for (let i = 0; i < 10; i++) { const s = box(0.7, 0.04, 1.6, i % 2 ? M.hazard : M.black, -3.1 + i * 0.7, 0.05, 7.4); c.add(s); }
    } },
    { name: "pipe rack", build(c) {
      for (const x of [-7.6, -4.6]) c.add(box(0.2, 2.6, 0.2, M.darkSteel, x, 1.3, -6.8));
      c.add(box(3.4, 0.15, 0.6, M.darkSteel, -6.1, 2.6, -6.8));
      for (const dz of [-0.15, 0.15]) { const p = cyl(0.12, 0.12, 3.6, M.crude, -6.1, 2.8, -6.8 + dz, 6); p.rotation.z = Math.PI / 2; c.add(p); }
    } },
    { name: "worker shed", build(c) {
      c.add(at(Math.PI * 0.25, 7.2, box(2.4, 2.0, 2.0, std("#8a6a3a"), 0, 1.0, 0), box(2.7, 0.2, 2.3, M.darkSteel, 0, 2.1, 0)));
    } },
    { name: "light pole", build(c) { mast(c, 7.0, -3.2, 7, "#fff1b0", M.darkSteel); } },
    { name: "fence", build(c) { fencePosts(c, 8.0, 18, M.steel, 1.6); } },
    { name: "oil sign", build(c) { sign(c, -7.6, -1.0, M.hazard, -1.4); } },
    { name: "tanker truck", build(c) {
      const g = at(Math.PI * 0.95, 7.4);
      g.rotation.y += Math.PI / 2;
      const tank = mesh(new THREE.CapsuleGeometry(0.8, 2.6, 4, 12), M.labWhite, 0, 1.6, -0.6);
      tank.rotation.x = Math.PI / 2;
      g.add(tank, box(1.7, 1.6, 1.3, M.red, 0, 1.3, 2.0), box(1.4, 0.6, 0.06, M.glass, 0, 1.7, 2.66));
      for (const [x, z] of [[-0.8, -1.6], [0.8, -1.6], [-0.8, 1.9], [0.8, 1.9]]) { const w = cyl(0.4, 0.4, 0.3, M.black, x, 0.4, z, 10); w.rotation.z = Math.PI / 2; g.add(w); }
      c.add(g);
    } },
  ],
};

/** Tower types that have their own upgrade theme here. */
export const THEMED = new Set(Object.keys(THEMES));

/** The pieces a themed tower has at `level` (levels 2..10 each add one). */
export function themeParts(type: string, level: number): string[] {
  const stages = THEMES[type] ?? [];
  return stages.slice(0, Math.max(0, Math.min(stages.length, level - 1))).map((s) => s.name);
}

export type Themed = { group: THREE.Group; animate(t: number, firing: boolean): void };

export function buildTheme(type: string, level: number, color: string, headY: number): Themed {
  const group = new THREE.Group();
  const spins: [THREE.Object3D, number][] = [];
  const sways: [THREE.Object3D, number, number, number][] = [];
  const bobs: [THREE.Object3D, number, number][] = [];
  const blinks: [THREE.MeshStandardMaterial, number, number][] = [];
  const flickers: THREE.Object3D[] = [];
  const c: Ctx = {
    group, color: new THREE.Color(color), headY,
    add(...o) { group.add(...o); return o[0]; },
    spin(o, speed) { spins.push([o, speed]); },
    sway(o, amount, speed = 1) { sways.push([o, amount, speed, o.rotation.y]); },
    bob(o, amount) { bobs.push([o, amount, o.position.y]); },
    blink(mat, speed) { blinks.push([mat, speed, mat.emissiveIntensity]); },
    flicker(o) { flickers.push(o); },
    orbit(o, speed) { spins.push([o, speed]); },
  };
  const stages = THEMES[type] ?? [];
  stages.slice(0, Math.max(0, level - 1)).forEach((s) => {
    const before = group.children.length;
    s.build(c);
    for (const o of group.children.slice(before)) if (!o.name) o.name = s.name;
  });
  return {
    group,
    animate(t: number, firing: boolean) {
      for (const [o, sp] of spins) o.rotation.y = t * sp * (firing ? 1.6 : 1);
      sways.forEach(([o, a, sp, base], i) => { o.rotation.y = base + Math.sin(t * sp + i) * a; });
      bobs.forEach(([o, a, y], i) => { o.position.y = y + Math.sin(t * 1.7 + i) * a; });
      blinks.forEach(([mat, sp, base], i) => { mat.emissiveIntensity = Math.sin(t * sp * 3 + i * 1.3) > 0 ? base : base * 0.15; });
      flickers.forEach((o, i) => { const k = 0.85 + 0.2 * Math.sin(t * 17 + i * 3) + 0.1 * Math.sin(t * 31 + i); o.scale.set(k, 0.8 + 0.3 * Math.sin(t * 13 + i), k); });
    },
  };
}
