// The shop building every arcade game with a walk-up shop uses (owner 2026-12-10: "art for the shop buildings ... a
// shop from a nomadic traveler or maybe a renaissance bazaar"; docs/art/shop-stall.md). A travelling merchant's bazaar
// stall: four turned poles with brass finials, a striped madder-and-cream canopy with a scalloped, tasselled valance, an
// indigo back curtain, a trestle counter under a draped kilim, and the goods (spice bowls, clay jugs, a brass ewer, a
// small chest, sacks, amphorae, rolled rugs) plus two pierced brass lanterns, lit while you can shop.
// Built in code (no asset files) so any game can bake it (tools/stall-bake) or show it live (the Menagerie's copy:
// matchmaker-frontend/src/castle/merchantStall.ts, identical: scripts/tests/test_shared_art.sh).
//
// Units: world px of the arcade arenas (an orc is ~90 tall). y is up; the footprint is x 0..w, z 0..d, the counter on
// the +x side (the buyer stands at x > w). No team colours: the same stall on every side, mirrored.
import * as THREE from "three";

export type StallOptions = { w?: number; d?: number; lit?: boolean };
/** Heights (world px): counter top at an orc's waist, the eaves below its head, the ridge a little above it. */
export const STALL_H = { counter: 40, eave: 66, ridge: 82, finial: 90 } as const;

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** A canvas-painted texture, or null where there is no DOM (the unit tests build the geometry only). */
function tex(w: number, h: number, seed: number, paint: (g: CanvasRenderingContext2D, r: () => number) => void, srgb = true): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  paint(c.getContext("2d")!, rng(seed));
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Weathered warm timber with long grain. */
const woodTex = () => tex(256, 256, 3, (g, r) => {
  g.fillStyle = "#6a4a2c"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 120; i++) {
    const y = r() * 256, v = r();
    g.strokeStyle = `rgba(${v < 0.5 ? "40,26,14" : "140,104,66"},${0.2 + r() * 0.3})`;
    g.lineWidth = 0.6 + r() * 2;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x / 40 + v * 6) * 2 + (r() - 0.5) * 1.5);
    g.stroke();
  }
});
/** Canopy canvas: broad madder-red and cream stripes running front to back, sun-faded, with a weave and a few stains. */
const canopyTex = () => tex(256, 256, 7, (g, r) => {
  const n = 8;
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? "#d2bf96" : "#8c2e23"; g.fillRect(0, (i * 256) / n, 256, 256 / n); }
  g.fillStyle = "rgba(200,148,52,.9)"; // a thin saffron pinstripe on each red band's edges
  for (let i = 0; i < n; i += 2) { g.fillRect(0, (i * 256) / n + 2, 256, 2); g.fillRect(0, ((i + 1) * 256) / n - 4, 256, 2); }
  for (let i = 0; i < 3500; i++) { g.fillStyle = r() < 0.5 ? "rgba(40,20,10,.08)" : "rgba(255,245,220,.08)"; g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1); } // weave
  for (let k = 0; k < 5; k++) { const x = r() * 256, y = r() * 256; const gr = g.createRadialGradient(x, y, 0, x, y, 14 + r() * 20); gr.addColorStop(0, "rgba(70,45,20,.12)"); gr.addColorStop(1, "rgba(70,45,20,0)"); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
});
/** A kilim: rows of stepped diamonds in madder, indigo, saffron and cream, with a border. */
const kilimTex = (seed: number, ground: string) => tex(256, 256, seed, (g, r) => {
  g.fillStyle = ground; g.fillRect(0, 0, 256, 256);
  const cols = ["#2c3a6b", "#d6a33a", "#e6dcc2", "#7b2a20", "#3f6b5a"];
  g.fillStyle = "#e6dcc2"; g.fillRect(0, 0, 256, 14); g.fillRect(0, 242, 256, 14);
  g.fillStyle = "#2c3a6b"; for (let x = 0; x < 256; x += 16) { g.fillRect(x, 3, 8, 8); g.fillRect(x + 8, 245, 8, 8); }
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
    const cx = 32 + col * 64, cy = 46 + row * 54, c = cols[(row + col * 2) % cols.length];
    for (let s = 3; s >= 1; s--) {
      g.fillStyle = s === 2 ? "#e6dcc2" : c;
      g.beginPath(); g.moveTo(cx, cy - s * 8); g.lineTo(cx + s * 9, cy); g.lineTo(cx, cy + s * 8); g.lineTo(cx - s * 9, cy); g.closePath(); g.fill();
    }
  }
  for (let i = 0; i < 2500; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.06)"; g.fillRect(r() * 256, r() * 256, 2, 1); } // weave
});
/** Indigo back curtain with a faded block-printed motif. */
const curtainTex = () => tex(128, 128, 9, (g, r) => {
  g.fillStyle = "#28345e"; g.fillRect(0, 0, 128, 128);
  g.fillStyle = "rgba(214,190,140,.35)";
  for (let y = 8; y < 128; y += 20) for (let x = (y / 20) % 2 ? 14 : 4; x < 128; x += 20) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); }
  for (let i = 0; i < 1200; i++) { g.fillStyle = "rgba(255,255,255,.04)"; g.fillRect(r() * 128, r() * 128, 1, 2); }
});
/** Burlap for the sacks. */
const burlapTex = () => tex(64, 64, 13, (g, r) => {
  g.fillStyle = "#9b8159"; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 64; i += 2) { g.fillStyle = "rgba(60,44,24,.25)"; g.fillRect(i, 0, 1, 64); g.fillRect(0, i, 64, 1); }
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "50,36,20" : "190,165,120"},.25)`; g.fillRect(r() * 64, r() * 64, 1, 1); }
});

type Mats = ReturnType<typeof materials>;
function materials() {
  const wood = woodTex();
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  return {
    wood: std({ map: wood, color: wood ? "#ffffff" : "#6a4a2c", roughness: 0.85 }),
    canopy: std({ map: canopyTex(), color: "#ffffff", roughness: 0.9, side: THREE.DoubleSide }),
    valance: std({ color: "#8c2e23", roughness: 0.9, side: THREE.DoubleSide }),
    gable: std({ color: "#cdb991", roughness: 0.95, side: THREE.DoubleSide }),
    kilim: std({ map: kilimTex(17, "#7b2a20"), roughness: 0.95, side: THREE.DoubleSide }),
    rug2: std({ map: kilimTex(23, "#2c3a6b"), roughness: 0.95 }),
    rug3: std({ map: kilimTex(29, "#3f6b5a"), roughness: 0.95 }),
    curtain: std({ map: curtainTex(), color: "#ffffff", roughness: 0.95, side: THREE.DoubleSide }),
    brass: std({ color: "#b8893a", roughness: 0.38, metalness: 0.85 }),
    copper: std({ color: "#a65a34", roughness: 0.45, metalness: 0.8 }),
    clay: std({ color: "#a9583a", roughness: 0.8 }),
    clayPale: std({ color: "#c9a27a", roughness: 0.8 }),
    burlap: std({ map: burlapTex(), color: "#ffffff", roughness: 1 }),
    tassel: std({ color: "#d6a33a", roughness: 0.8 }),
    spice: ["#d9a21b", "#b8361f", "#6f7d2a"].map((c) => std({ color: c, roughness: 1 })),
    iron: std({ color: "#34302c", roughness: 0.7, metalness: 0.6 }),
  };
}

function shade<T extends THREE.Object3D>(o: T): T { o.traverse((m) => { if ((m as THREE.Mesh).isMesh) m.castShadow = m.receiveShadow = true; }); return o; }
function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return shade(o); }
const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);

/** A turned pole with a brass ball finial. */
function pole(M: Mats, x: number, z: number, h: number): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(1.4, 1.8, h, 8), M.wood, 0, h / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.4, 2.4, 2, 8), M.wood, 0, 1, 0)); // foot
  g.add(mesh(new THREE.SphereGeometry(2.1, 10, 8), M.brass, 0, h + 2, 0));
  g.add(mesh(new THREE.ConeGeometry(0.9, 3.5, 8), M.brass, 0, h + 5.2, 0));
  g.position.set(x, 0, z);
  return g;
}
/** A clay jug / amphora by its profile (radius at heights). */
function vessel(m: THREE.Material, h: number, r: number, neck = 0.35, seg = 14): THREE.Mesh {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const body = Math.sin(Math.PI * Math.min(1, t / 0.8)) * (1 - neck) + neck;
    const rr = t > 0.8 ? neck * r + (t > 0.95 ? 0.15 * r : 0) : Math.max(0.25, body) * r;
    pts.push(new THREE.Vector2(Math.max(0.2, rr), t * h));
  }
  return mesh(new THREE.LatheGeometry(pts, seg), m);
}
/** A burlap sack with its top rolled down and a mound of spice (or grain) showing. */
function sack(M: Mats, spice: THREE.Material, x: number, z: number, s: number): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(s * (0.78 + Math.sin(t * Math.PI) * 0.25 - (t > 0.9 ? 0.06 : 0)), t * s * 1.5)); }
  g.add(mesh(new THREE.LatheGeometry(pts, 12), M.burlap));
  g.add(mesh(new THREE.TorusGeometry(s * 0.86, s * 0.14, 6, 14).rotateX(Math.PI / 2), M.burlap, 0, s * 1.5, 0)); // rolled lip
  const mound = mesh(new THREE.SphereGeometry(s * 0.82, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), spice, 0, s * 1.45, 0);
  mound.scale.y = 0.45;
  g.add(mound);
  g.position.set(x, 0, z);
  return g;
}
/** A shallow brass bowl heaped with spice. */
function spiceBowl(M: Mats, spice: THREE.Material, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(4.2, 2.6, 2.2, 14, 1, true), M.brass, 0, 1.1, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.4, 14), M.brass, 0, 0.2, 0));
  const heap = mesh(new THREE.ConeGeometry(3.9, 3.6, 14), spice, 0, 3.6, 0);
  g.add(heap);
  g.position.set(x, y, z);
  return g;
}
/** A pierced brass lantern (onion dome, finial) on a short chain; glows when lit. */
function lantern(M: Mats, lit: boolean): THREE.Group {
  const g = new THREE.Group();
  const glow = new THREE.MeshStandardMaterial({ color: lit ? "#ffe0a0" : "#4a3b28", emissive: new THREE.Color(lit ? "#ffae42" : "#000000"), emissiveIntensity: lit ? 3 : 0, roughness: 0.4 });
  g.add(mesh(new THREE.CylinderGeometry(2.1, 2.1, 5, 8), glow, 0, -6.5, 0));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.add(mesh(new THREE.BoxGeometry(0.35, 5.2, 0.35), M.brass, Math.cos(a) * 2.2, -6.5, Math.sin(a) * 2.2)); }
  const dome = mesh(new THREE.SphereGeometry(2.6, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.brass, 0, -4, 0); dome.scale.y = 1.2; g.add(dome);
  g.add(mesh(new THREE.ConeGeometry(0.8, 2.6, 8), M.brass, 0, -0.6, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.4, 1.4, 1.4, 8), M.brass, 0, -9.6, 0));
  g.add(mesh(new THREE.ConeGeometry(0.6, 2, 6).rotateX(Math.PI), M.brass, 0, -11.2, 0));
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.TorusGeometry(0.6, 0.2, 4, 8).rotateY(i % 2 ? Math.PI / 2 : 0), M.brass, 0, 1 + i * 1.1, 0));
  g.userData.lantern = true;
  return g;
}
/** A cloth sheet from the edge (xa, ya) to the edge (xb, yb), along z 0..d, sagging a little between its edges. */
function canopy(M: Mats, xa: number, ya: number, xb: number, yb: number, d: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1, 1, 16, 24);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5;
    const sag = Math.sin(u * Math.PI) * 1.8 * (0.5 + 0.5 * Math.sin(v * Math.PI)) + Math.sin(v * Math.PI * 8) * 0.3;
    p.setXYZ(i, xa + (xb - xa) * u, ya + (yb - ya) * u - sag, v * d);
  }
  geo.computeVertexNormals();
  return mesh(geo, M.canopy);
}
/** A scalloped valance hanging from a line of length `len` along its local x: a band with tongues, a saffron trim
 *  and a tassel at each point. The caller places and turns it. */
function valance(M: Mats, len: number, depth: number): THREE.Group {
  const g = new THREE.Group();
  const n = Math.max(2, Math.round(len / 8.5)), seg = len / n;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  for (let i = 0; i < n; i++) {
    const a = i * seg;
    shape.lineTo(a, -depth * 0.55);
    shape.quadraticCurveTo(a + seg / 2, -depth * 1.35, a + seg, -depth * 0.55);
  }
  shape.lineTo(len, 0); shape.lineTo(0, 0);
  g.add(mesh(new THREE.ShapeGeometry(shape, 6), M.valance));
  g.add(box(len, 1.4, 0.6, M.tassel, len / 2, -1.2, 0.1));
  for (let i = 0; i < n; i++) {
    const x = i * seg + seg / 2, ty = -depth * 1.2;
    g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.6, 4), M.tassel, x, ty - 0.6, 0.2));
    g.add(mesh(new THREE.ConeGeometry(0.7, 2.4, 6), M.tassel, x, ty - 2.2, 0.2));
  }
  return g;
}

/** The whole stall. `lit`: the lanterns burn (the in-reach tell: you can shop). */
export function buildMerchantStall(opts: StallOptions = {}): THREE.Group {
  const W = opts.w ?? 36, D = opts.d ?? 60, lit = !!opts.lit;
  const M = materials();
  const s = new THREE.Group();
  s.name = "merchant-stall";
  const CX = W - 5, CT = STALL_H.counter; // the counter's centre line and top: out in front, under the open sky, so the goods show
  const PF = W - 11, PB = 2.5; // front / back pole lines: the pavilion covers the back two-thirds
  // --- poles: four at the eaves, two taller ones carrying the ridge at the ends
  const XL = -1, XR = PF + 2, XM = (PB + PF) / 2; // eave lines and the ridge (a little toward the back)
  for (const z of [2.5, D - 2.5]) s.add(pole(M, PF, z, STALL_H.eave), pole(M, PB, z, STALL_H.eave), pole(M, XM, z, STALL_H.ridge));
  const beam = (x: number, y: number) => { const b = mesh(new THREE.CylinderGeometry(1.1, 1.1, D - 2, 7), M.wood, x, y, D / 2); b.rotation.x = Math.PI / 2; return b; };
  s.add(beam(PF, STALL_H.eave - 1), beam(PB, STALL_H.eave - 1), beam(XM, STALL_H.ridge - 1));
  // --- the pavilion roof: two striped slopes off the ridge, a cloth gable at each end, valances all round
  const RY = STALL_H.ridge + 0.6, EY = STALL_H.eave - 1.5, D2 = D + 2;
  const roof = new THREE.Group();
  roof.add(canopy(M, XM, RY, XL, EY, D2), canopy(M, XM, RY, XR, EY, D2));
  const gable = new THREE.Shape(); gable.moveTo(XL, EY); gable.lineTo(XM, RY); gable.lineTo(XR, EY); gable.lineTo(XL, EY);
  for (const z of [0, D2]) roof.add(mesh(new THREE.ShapeGeometry(gable), M.gable, 0, 0, z));
  for (const x of [XL, XR]) { const v = valance(M, D2, 6); v.rotation.y = -Math.PI / 2; v.position.set(x, EY + 0.2, 0); roof.add(v); }
  for (const z of [0, D2]) { const v = valance(M, XR - XL, 6); v.position.set(XL, EY + 0.2, z); roof.add(v); }
  roof.position.z = -1;
  s.add(roof);
  // --- indigo curtain hung across the back, gathered in folds
  const CH = STALL_H.eave - 6;
  const cg = new THREE.PlaneGeometry(D - 4, CH, 40, 4);
  const cp = cg.attributes.position;
  for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin((cp.getX(i) / (D - 4)) * Math.PI * 14) * 1.1);
  cg.computeVertexNormals();
  const curtain = mesh(cg, M.curtain, PB + 0.6, CH / 2 + 2, D / 2);
  curtain.rotation.y = Math.PI / 2;
  s.add(curtain);
  // --- the trestle counter, a kilim draped over it and down its front
  s.add(box(9, 2, D - 10, M.wood, CX, CT - 1, D / 2)); // top board
  for (const z of [8, D - 8]) { // trestles: two splayed legs each
    for (const sx of [-1, 1]) { const l = box(1.6, CT - 1, 1.6, M.wood, CX + sx * 2.6, (CT - 1) / 2, z); l.rotation.z = sx * 0.09; s.add(l); }
    s.add(box(1.4, 1.4, 1.4, M.wood, CX, 10, z));
  }
  s.add(box(1.2, 1.4, D - 16, M.wood, CX, 10, D / 2)); // stretcher
  const drape = mesh(new THREE.PlaneGeometry(D - 8, 30, 30, 6), M.kilim);
  const dp = drape.geometry.attributes.position;
  for (let i = 0; i < dp.count; i++) dp.setZ(i, Math.max(0, Math.sin((dp.getX(i) / (D - 8)) * Math.PI * 9)) * 0.9 * (0.5 - dp.getY(i) / 30));
  drape.geometry.computeVertexNormals();
  drape.rotation.y = Math.PI / 2;
  drape.position.set(CX + 4.7, CT - 15, D / 2);
  s.add(drape);
  s.add(mesh(new THREE.PlaneGeometry(9.4, D - 8).rotateX(-Math.PI / 2), M.kilim, CX, CT + 0.06, D / 2)); // on the top
  for (let i = 0; i < 26; i++) s.add(box(0.25, 2.2, 0.25, M.tassel, CX + 4.8, CT - 31.1, 5 + (i * (D - 10)) / 25)); // fringe
  // --- goods on the counter: three spice bowls, two jugs, a brass ewer, a small chest
  s.add(spiceBowl(M, M.spice[0], CX + 0.5, CT, D * 0.22), spiceBowl(M, M.spice[1], CX + 0.5, CT, D * 0.37), spiceBowl(M, M.spice[2], CX + 0.5, CT, D * 0.52));
  const jug = vessel(M.clay, 11, 3.2); jug.position.set(CX - 0.5, CT, D * 0.67); s.add(jug);
  const jug2 = vessel(M.clayPale, 8, 2.6); jug2.position.set(CX + 1, CT, D * 0.77); s.add(jug2);
  const ewer = vessel(M.brass, 9, 2.4, 0.3); ewer.position.set(CX + 0.5, CT, D * 0.87); s.add(ewer);
  const spout = mesh(new THREE.CylinderGeometry(0.3, 0.6, 5, 6), M.brass, CX + 2.6, CT + 6.5, D * 0.87); spout.rotation.z = -0.9; s.add(spout);
  const chest = new THREE.Group();
  chest.add(box(7, 4, 5, M.wood, 0, 2, 0));
  const lid = mesh(new THREE.CylinderGeometry(2.5, 2.5, 7, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), M.wood, 0, 4, 0); lid.rotation.y = Math.PI / 2; chest.add(lid);
  for (const dz of [-2.4, 2.4]) chest.add(box(7.2, 0.5, 0.4, M.brass, 0, 4, dz));
  chest.add(box(7.3, 4.2, 0.5, M.brass, 0, 2, 0)); // the middle band
  chest.rotation.y = Math.PI / 2;
  chest.position.set(CX - 1, CT, D * 0.1);
  s.add(chest);
  // --- behind the counter: sacks, amphorae, rolled rugs against the back
  s.add(sack(M, M.spice[0], 13, 10, 4.2), sack(M, M.spice[1], 19, 15, 3.6), sack(M, M.spice[2], 12, 20, 3.4));
  const amph = vessel(M.clay, 20, 5.2, 0.3); amph.position.set(9, 0, D - 12); s.add(amph);
  const amph2 = vessel(M.clayPale, 15, 4.2, 0.3); amph2.position.set(17, 0, D - 9); s.add(amph2);
  for (const [i, m] of [M.rug3, M.kilim, M.rug2].entries()) { // rolled rugs leaning on the back curtain
    const roll = mesh(new THREE.CylinderGeometry(2.6, 2.6, 34, 12), m, 6.5 + i * 0.6, 17, D * 0.5 + i * 6);
    roll.rotation.z = 0.28 - i * 0.04;
    roll.rotation.x = (i - 1) * 0.08;
    s.add(roll);
  }
  // --- hanging from the front beam: two lanterns at the ends and a copper pot in the middle
  const lanterns: THREE.Group[] = [];
  for (const z of [2.5, D - 2.5]) {
    const l = lantern(M, lit);
    l.position.set(PF + 6, STALL_H.eave - 6, z); // on a bracket out over the counter
    s.add(l); lanterns.push(l);
    s.add(box(8, 0.8, 0.8, M.iron, PF + 3, STALL_H.eave - 4.6, z), box(0.5, 1.6, 0.5, M.iron, PF + 6, STALL_H.eave - 5.2, z));
  }
  const pot = vessel(M.copper, 5, 3.2, 0.8); pot.rotation.x = Math.PI; pot.position.set(PF, STALL_H.eave - 6, D / 2); s.add(pot);
  s.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 3.5, 4), M.iron, PF, STALL_H.eave - 3, D / 2));
  // --- a saffron pennant streaming off the far ridge pole's finial (the stall's silhouette tell at small sizes)
  const flag = new THREE.Shape(); flag.moveTo(0, 0); flag.lineTo(14, -2.5); flag.lineTo(0, -5); flag.lineTo(0, 0);
  const pennant = mesh(new THREE.ShapeGeometry(flag), new THREE.MeshStandardMaterial({ color: "#d6a33a", roughness: 0.9, side: THREE.DoubleSide }), XM, STALL_H.finial + 1, 2.5);
  pennant.rotation.y = -0.5;
  s.add(pennant);
  if (lit) {
    for (const l of lanterns) { const pl = new THREE.PointLight("#ffa848", 500, 90, 1.2); pl.position.copy(l.position).add(new THREE.Vector3(0, -6.5, 0)); s.add(pl); }
  }
  s.userData.lit = lit;
  return s;
}
