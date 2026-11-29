// What upgrades look like: every level adds something, so you can tell each level from the last, and by level 5
// a tower looks properly bad-ass. Works for every tower type (it builds around the plinth and turret).
import * as THREE from "three";

const std = (color: THREE.ColorRepresentation, o: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.5, flatShading: true, ...o });
const glow = (color: THREE.ColorRepresentation, intensity = 2) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.3, toneMapped: false });

const brass = std("#d4a94a", { roughness: 0.25, metalness: 0.85 });
const gold = std("#ffcf4a", { roughness: 0.2, metalness: 0.95, emissive: "#6b4a00", emissiveIntensity: 0.4 });
const stone = std("#8a857c", { roughness: 0.9 });
const lightStone = std("#d8d0bf", { roughness: 0.85 });
const iron = std("#2a2d33", { roughness: 0.35, metalness: 0.8 });

function m(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, mat);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

/** How much a tower grows with level (1 at level 1, up to 1.6). */
export function tierScale(level: number): number {
  return 1 + Math.min(0.6, (level - 1) * 0.06);
}

/** Weapons on a tower: 1, then 2 from level 5, 4 from level 10 (same rule as the server's sim.twins). */
export function twinCount(level: number, doubleAt: number[] = [5, 10]): number {
  return 2 ** doubleAt.filter((at) => level >= at).length;
}

/** Where `n` copies of a weapon `width` wide sit side by side (across the aim), and how much they shrink to fit. */
export function twinLayout(n: number, width: number): { offsets: number[]; scale: number } {
  if (n <= 1) return { offsets: [0], scale: 1 };
  const scale = n === 2 ? 0.85 : 0.68;
  const gap = Math.max(1.2, width * scale * 0.95);
  return { offsets: Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * gap), scale };
}

/** Energy towers glow as they level; weapons of fire, poison and metal get fortified instead (owner). */
export type TierStyle = "arcane" | "fortified";
const ARCANE = new Set(["laser", "ice", "tesla", "beacon", "marker"]);
export function tierStyle(type: string): TierStyle {
  return ARCANE.has(type) ? "arcane" : "fortified";
}

/** Fortified pieces per level: a gun emplacement turning into a small keep. No glow anywhere. */
export function fortParts(level: number): string[] {
  const p: string[] = [];
  if (level >= 2) p.push("iron band");
  if (level >= 3) p.push("stone base", "sandbags");
  if (level >= 4) p.push("armor plates");
  if (level >= 5) p.push("battlements");
  if (level >= 6) p.push("spikes");
  if (level >= 7) p.push("dark steel");
  if (level >= 8) p.push("keep", "banners");
  if (level >= 9) p.push("brass trim", "war banner");
  return p;
}

/** The pieces a level adds, by name (for tests and so each level is visibly different). */
export function tierParts(level: number, style: TierStyle = "arcane"): string[] {
  if (style === "fortified") return fortParts(level);
  const p: string[] = [];
  if (level >= 2) p.push("brass band");
  if (level >= 3) p.push("stepped base");
  if (level >= 4) p.push("pillars");
  if (level >= 5) p.push("crown", "energy ring");
  if (level >= 6) p.push("crystals");
  if (level >= 7) p.push("iron base", "glowing seams");
  if (level >= 8) p.push("tall pillars");
  if (level >= 9) p.push("halo", "light beam");
  return p;
}

export type Tier = { group: THREE.Group; animate(t: number, firing: boolean): void; plinthSwap: boolean };

/** Build the decorations for `level` around a tower of `color` whose turret sits at height `headY`. */
export function buildTier(level: number, color: string, headY: number, style: TierStyle = "arcane"): Tier {
  if (style === "fortified") return buildFort(level, color, headY);
  const group = new THREE.Group();
  const parts = new Set(tierParts(level));
  const c = new THREE.Color(color);
  const accent = glow(c, 2.4);
  const spinners: THREE.Object3D[] = [];
  const floaters: THREE.Object3D[] = [];
  let ring: THREE.Mesh | null = null;

  if (parts.has("brass band")) {
    const band = m(new THREE.TorusGeometry(4.6, 0.32, 6, 32), brass, 0, 1.6, 0);
    band.rotation.x = Math.PI / 2;
    group.add(band);
    const lip = m(new THREE.TorusGeometry(3.9, 0.18, 6, 32), accent, 0, 2.15, 0); // a glow in the tower's color
    lip.rotation.x = Math.PI / 2;
    lip.castShadow = false;
    group.add(lip);
  }
  if (parts.has("stepped base")) {
    group.add(m(new THREE.CylinderGeometry(6.0, 6.6, 0.9, 8), parts.has("iron base") ? iron : lightStone, 0, 0.45, 0));
    for (let i = 0; i < 8; i++) { // brass studs on the step
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      group.add(m(new THREE.SphereGeometry(0.35, 6, 4), brass, Math.cos(a) * 5.5, 0.95, Math.sin(a) * 5.5));
    }
  }
  if (parts.has("pillars")) {
    const h = parts.has("tall pillars") ? 8 : 5;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const x = Math.cos(a) * 5.1;
      const z = Math.sin(a) * 5.1;
      group.add(m(new THREE.BoxGeometry(0.9, h, 0.9), parts.has("iron base") ? iron : stone, x, h / 2, z));
      const cap = m(new THREE.OctahedronGeometry(0.9), accent, x, h + 0.8, z);
      floaters.push(cap);
      group.add(cap);
    }
  }
  if (parts.has("crown")) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = m(new THREE.ConeGeometry(0.35, 1.8, 5), gold, Math.cos(a) * 3.4, headY + 0.4, Math.sin(a) * 3.4);
      spike.rotation.z = -Math.cos(a) * 0.35;
      spike.rotation.x = Math.sin(a) * 0.35;
      group.add(spike);
    }
    const circlet = m(new THREE.TorusGeometry(3.4, 0.25, 6, 24), gold, 0, headY - 0.3, 0);
    circlet.rotation.x = Math.PI / 2;
    group.add(circlet);
  }
  if (parts.has("energy ring")) {
    ring = m(new THREE.TorusGeometry(5.4, 0.16, 6, 48), accent, 0, headY - 0.8, 0);
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = false;
    group.add(ring);
  }
  if (parts.has("crystals")) {
    const n = parts.has("tall pillars") ? 5 : 3;
    const orbit = new THREE.Group();
    orbit.position.y = headY + 3.5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const cr = m(new THREE.OctahedronGeometry(0.7), accent, Math.cos(a) * 4.2, 0, Math.sin(a) * 4.2);
      cr.scale.set(0.7, 1.4, 0.7);
      cr.castShadow = false;
      orbit.add(cr);
    }
    spinners.push(orbit);
    group.add(orbit);
  }
  if (parts.has("glowing seams")) {
    for (const y of [0.55, 1.2]) {
      const seam = m(new THREE.TorusGeometry(4.75, 0.08, 4, 32), accent, 0, y, 0);
      seam.rotation.x = Math.PI / 2;
      seam.castShadow = false;
      group.add(seam);
    }
  }
  if (parts.has("halo")) {
    const halo = m(new THREE.TorusGeometry(2.6, 0.18, 6, 32), glow("#fff2b0", 3), 0, headY + 7, 0);
    halo.rotation.x = Math.PI / 2;
    halo.castShadow = false;
    floaters.push(halo);
    group.add(halo);
  }
  if (parts.has("light beam")) {
    const beamMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.12, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 3.2, 40, 16, 1, true), beamMat);
    beam.position.y = 20;
    group.add(beam);
  }
  return {
    group,
    plinthSwap: parts.has("iron base"),
    animate(t: number, firing: boolean) {
      for (const s of spinners) s.rotation.y = t * (firing ? 2.2 : 0.7);
      floaters.forEach((f, i) => { f.position.y += Math.sin(t * 2 + i) * 0.006; f.rotation.y = t * 1.5; });
      if (ring) {
        ring.rotation.z = t * (firing ? 3 : 1);
        ring.scale.setScalar(1 + Math.sin(t * 3) * 0.03);
      }
      accent.emissiveIntensity = (firing ? 3.2 : 2.2) + Math.sin(t * 4) * 0.5;
    },
  };
}

const sand = std("#b89a64", { roughness: 0.95 });
const rough = std("#7d776d", { roughness: 0.95 });
const darkSteel = std("#3a3e45", { roughness: 0.45, metalness: 0.75 });
const plain = (c: THREE.ColorRepresentation) => std(c, { roughness: 0.75 });

function buildFort(level: number, color: string, headY: number): Tier {
  const group = new THREE.Group();
  const parts = new Set(fortParts(level));
  const metal = parts.has("dark steel") ? darkSteel : iron;
  const trim = parts.has("brass trim") ? brass : metal;
  const banners: THREE.Object3D[] = [];
  if (parts.has("iron band")) {
    const band = m(new THREE.TorusGeometry(4.6, 0.35, 6, 32), trim, 0, 1.55, 0);
    band.rotation.x = Math.PI / 2;
    group.add(band);
    for (let i = 0; i < 12; i++) { // rivets
      const a = (i / 12) * Math.PI * 2;
      group.add(m(new THREE.SphereGeometry(0.22, 5, 4), metal, Math.cos(a) * 4.95, 1.55, Math.sin(a) * 4.95));
    }
  }
  if (parts.has("stone base")) {
    group.add(m(new THREE.CylinderGeometry(6.2, 6.8, 1.0, 8), rough, 0, 0.5, 0));
  }
  if (parts.has("sandbags")) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const bag = m(new THREE.CapsuleGeometry(0.45, 0.9, 2, 6), sand, Math.cos(a) * 6.0, 1.25, Math.sin(a) * 6.0);
      bag.rotation.set(Math.PI / 2, 0, a);
      bag.scale.set(1, 1, 0.7);
      group.add(bag);
    }
  }
  if (parts.has("armor plates")) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const plate = m(new THREE.BoxGeometry(0.35, 1.9, 2.9), metal, Math.cos(a) * 4.75, 1.1, Math.sin(a) * 4.75);
      plate.rotation.y = -a;
      plate.rotation.z = 0.12;
      group.add(plate);
    }
  }
  if (parts.has("battlements")) {
    const h = parts.has("keep") ? 4.2 : 2.6;
    const wall = m(new THREE.CylinderGeometry(6.6, 6.9, h, 12, 1, true), rough, 0, h / 2, 0);
    (wall.material as THREE.Material).side = THREE.DoubleSide;
    group.add(wall);
    for (let i = 0; i < 12; i++) { // merlons
      const a = (i / 12) * Math.PI * 2;
      const mer = m(new THREE.BoxGeometry(1.4, 1.1, 0.9), rough, Math.cos(a) * 6.7, h + 0.55, Math.sin(a) * 6.7);
      mer.rotation.y = -a + Math.PI / 2;
      group.add(mer);
    }
    const lip = m(new THREE.TorusGeometry(6.75, 0.22, 4, 24), trim, 0, h, 0);
    lip.rotation.x = Math.PI / 2;
    group.add(lip);
  }
  if (parts.has("spikes")) {
    const r = parts.has("battlements") ? 7.3 : 6.2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const sp = m(new THREE.ConeGeometry(0.28, 1.9, 5), metal, Math.cos(a) * r, 1.2, Math.sin(a) * r);
      sp.rotation.z = -Math.cos(a) * 1.1;
      sp.rotation.x = Math.sin(a) * 1.1;
      group.add(sp);
    }
  }
  if (parts.has("banners")) {
    const cloth = plain(color);
    for (const a of [Math.PI / 4, (5 * Math.PI) / 4]) {
      const x = Math.cos(a) * 6.7;
      const z = Math.sin(a) * 6.7;
      group.add(m(new THREE.CylinderGeometry(0.12, 0.12, 9, 5), metal, x, 4.5, z));
      const flag = m(new THREE.BoxGeometry(0.08, 1.8, 2.6), cloth, x, 8.0, z + 1.3);
      banners.push(flag);
      group.add(flag);
    }
  }
  if (parts.has("war banner")) {
    group.add(m(new THREE.CylinderGeometry(0.16, 0.16, 14, 6), trim, -6.7, 7, 0));
    const big = m(new THREE.BoxGeometry(0.1, 3.4, 4.2), plain(color), -6.7, 12, 2.1);
    banners.push(big);
    group.add(big);
    group.add(m(new THREE.ConeGeometry(0.35, 0.9, 6), brass, -6.7, 14.4, 0));
  }
  void headY;
  return {
    group,
    plinthSwap: parts.has("dark steel"),
    animate(t: number) {
      banners.forEach((b, i) => { b.rotation.y = Math.sin(t * 2.2 + i) * 0.25; });
    },
  };
}
