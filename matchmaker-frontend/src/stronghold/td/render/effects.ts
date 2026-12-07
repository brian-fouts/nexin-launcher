// Transient visuals driven by snapshot events: tracers, beams, lightning, projectiles, blasts, puddles, popups.
import { splatGeometry } from "./splat";
import * as THREE from "three";
import type { ProjectileRow, PuddleRow } from "../game/protocol";
import type { FX } from "./particles";
import { buildRat } from "./rat";

const PROJECTILE_LOOK: Record<string, { color: string; size: number; glow: boolean; y: number; trail?: string }> = {
  shell: { color: "#2a2a2a", size: 1.2, glow: false, y: 6, trail: "#8a8580" },
  rocket: { color: "#f0ece4", size: 3.2, glow: false, y: 8, trail: "#cfcac2" }, // a proper rocket (owner: much bigger)
  slime: { color: "#7fe04a", size: 1.2, glow: true, y: 5.5 },
  ice: { color: "#bff2ff", size: 1.6, glow: true, y: 6, trail: "#e6fbff" }, // frost ball; grows a lot with level
  plague: { color: "#5fd02c", size: 1.0, glow: false, y: 0.2, trail: "#4f9e22" }, // a plague rat running along the ground (owner)
};

/** How a projectile kind looks (colour, size, glow, trail). */
export function projectileLook(kind: string) {
  return PROJECTILE_LOOK[kind] ?? PROJECTILE_LOOK.shell;
}

/** Visual-only rocket flight (owner: a volley leaves the launcher straight ahead, climbs, then each rocket veers off
 *  on its own before it homes in). Offset from the true (server) position: a sideways swing and a climb that both
 *  start and end at zero, so launch point and impact are exact. */
export const ROCKET_VEER_SECONDS = 1.1;
export function rocketVeer(age: number, seed: number): { side: number; up: number } {
  const f = Math.min(1, Math.max(0, age / ROCKET_VEER_SECONDS));
  const env = Math.sin(Math.PI * f) * (1 - f * 0.35);
  const s = Math.sin(seed * 12.9898) * 43758.5453;
  const r = s - Math.floor(s); // 0..1, stable per rocket
  const side = (r < 0.5 ? -1 : 1) * (3 + 7 * Math.abs(r - 0.5) * 2);
  return { side: side * env, up: (4 + 6 * r) * Math.sin(Math.PI * Math.min(1, f * 1.3)) };
}

/** Laser beam thickness: grows 20% per tower level (owner), up to 4x. */
export function beamWidth(level: number): number {
  return 0.22 * Math.min(4, 1 + 0.2 * Math.max(0, level - 1));
}

/** Projectile size: bigger towers fire bigger shots (owner). Ice balls grow 15% per level, the rest 8% (up to 1.8x). */
export function projectileSize(kind: string, level: number): number {
  const base = (PROJECTILE_LOOK[kind] ?? PROJECTILE_LOOK.shell).size;
  const up = Math.max(0, level - 1);
  return kind === "ice" ? base * (1 + 0.15 * up) : base * Math.min(1.8, 1 + 0.08 * up);
}

const rocketBody = new THREE.MeshStandardMaterial({ color: "#eeeae2", roughness: 0.45, metalness: 0.3, flatShading: true });
const rocketNose = new THREE.MeshStandardMaterial({ color: "#d4362a", roughness: 0.4, metalness: 0.2, flatShading: true });
const rocketFlame = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb347").multiplyScalar(2), toneMapped: false });

/** A rocket pointing along +x, about 3.4 long at scale 1: body, red nose, four fins, glowing nozzle. */
export function buildRocket(): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.x = x;
    m.castShadow = true;
    g.add(m);
    return m;
  };
  add(new THREE.CylinderGeometry(0.32, 0.32, 2, 10).rotateZ(Math.PI / 2), rocketBody, 0);
  add(new THREE.ConeGeometry(0.32, 0.9, 10).rotateZ(-Math.PI / 2), rocketNose, 1.45);
  add(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 10).rotateZ(Math.PI / 2), rocketNose, 0.55); // red band
  for (let i = 0; i < 4; i++) {
    const fin = add(new THREE.BoxGeometry(0.6, 0.06, 0.5), rocketNose, -0.8);
    fin.rotation.x = (i * Math.PI) / 2;
    fin.geometry.translate(0, 0, 0.45);
  }
  add(new THREE.ConeGeometry(0.22, 0.5, 8).rotateZ(Math.PI / 2), rocketFlame, -1.2);
  return g;
}

type Line = { obj: THREE.Line; until: number; duration: number };
type Popup = { el: HTMLDivElement; x: number; y: number; z: number; born: number };

export class Effects {
  readonly group = new THREE.Group();
  private projectiles = new Map<number, THREE.Object3D>();
  private projMats = new Map<string, THREE.Material>();
  private projGeo = new THREE.SphereGeometry(1, 10, 8);
  private puddles = new Map<number, THREE.Mesh>();
  private puddleMat = new THREE.MeshStandardMaterial({ color: "#0d0b0a", roughness: 0.05, metalness: 0.7, transparent: true, opacity: 0.85 });
  private burningMat = new THREE.MeshStandardMaterial({ color: "#2a0e04", emissive: "#ff5a10", emissiveIntensity: 0.45, roughness: 0.4, transparent: true, opacity: 0.9 });
  private puddleBorn = new Map<number, number>();
  private lines: Line[] = [];
  private beams = new Map<number, THREE.Mesh>();
  private beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
  private beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.4, 3.2), transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private blasts: { mesh: THREE.Mesh; born: number; r: number }[] = [];
  private pings: { mesh: THREE.Mesh; born: number; r: number }[] = [];
  private pingGeo = new THREE.RingGeometry(0.92, 1, 64).rotateX(-Math.PI / 2);
  private blastGeo = new THREE.SphereGeometry(1, 20, 14);
  private popups: Popup[] = [];
  private now = 0;
  /** Ground height (set by the world): rats run on it. */
  ground: (x: number, z: number) => number = () => 0;

  constructor(private readonly fx: FX, private readonly overlay: HTMLElement) {}

  private projMat(kind: string) {
    let m = this.projMats.get(kind);
    if (!m) {
      const look = PROJECTILE_LOOK[kind] ?? PROJECTILE_LOOK.shell;
      const c = new THREE.Color(look.color);
      m = look.glow
        ? new THREE.MeshBasicMaterial({ color: c.multiplyScalar(2.2), toneMapped: false })
        : new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.4 });
      this.projMats.set(kind, m);
    }
    return m;
  }

  /** Projectiles from the blended snapshot: create, move, retire. */
  setProjectiles(rows: Map<number, { row: ProjectileRow; x: number; z: number }>, dt: number) {
    for (const [id, m] of this.projectiles) {
      if (!rows.has(id)) {
        this.group.remove(m);
        this.projectiles.delete(id);
      }
    }
    for (const [id, { row, x, z }] of rows) {
      const kind = row[1];
      const look = PROJECTILE_LOOK[kind] ?? PROJECTILE_LOOK.shell;
      let m = this.projectiles.get(id);
      const size = projectileSize(kind, row[4] ?? 1);
      if (!m) {
        m = kind === "rocket" ? buildRocket() : kind === "plague" ? buildRat() : new THREE.Mesh(this.projGeo, this.projMat(kind));
        m.scale.setScalar(size);
        m.castShadow = true;
        m.position.set(x, look.y, z);
        this.projectiles.set(id, m);
        this.group.add(m);
      }
      let px = x, py = look.y, pz = z;
      if (kind === "rocket") {
        const u = m.userData as { born?: number; lx?: number; lz?: number; hx?: number; hz?: number };
        if (u.born === undefined) { u.born = this.now; u.lx = x; u.lz = z; }
        const mx = x - u.lx!, mz = z - u.lz!;
        const ml = Math.hypot(mx, mz);
        if (ml > 0.01) { u.hx = mx / ml; u.hz = mz / ml; } // true heading (perpendicular gives the swing's side)
        u.lx = x; u.lz = z;
        const v = rocketVeer(this.now - u.born, id);
        px += -(u.hz ?? 0) * v.side;
        pz += (u.hx ?? 0) * v.side;
        py += v.up;
      }
      if (kind === "plague") py = this.ground(x, z) + look.y + Math.abs(Math.sin(this.now * 22 + id)) * 0.35; // scurrying
      const dx = px - m.position.x;
      const dz = pz - m.position.z;
      const dy = py - m.position.y;
      if (Math.abs(dx) + Math.abs(dz) > 0.001) {
        m.rotation.order = "YZX";
        m.rotation.y = -Math.atan2(dz, dx);
        if (kind === "rocket") m.rotation.z = Math.atan2(dy, Math.hypot(dx, dz)); // nose follows the climb and dive
      }
      m.position.set(px, py, pz);
      if (look.trail && Math.random() < dt * 40) {
        this.fx.smoke.emit({ x: px, y: py, z: pz, life: 0.9, size: 1.2, endSize: 3, color: look.trail, alpha: 0.5, vy: 1, spread: 0.3 });
      }
      if (kind === "rocket") { // exhaust flame out of the tail
        const tx = px - Math.cos(-m.rotation.y) * size * 1.6;
        const tz = pz - Math.sin(-m.rotation.y) * size * 1.6;
        this.fx.glow.emit({ x: tx, y: py, z: tz, life: 0.25, size: size * 0.9, endSize: 0.2, color: "#fff1a8", endColor: "#ff5a10",
          alpha: 0.95, spread: 0.3, count: 2 });
      }
      if (kind === "ice") { // a trail of frost: sparkling crystals and a wisp of cold mist
        const n = Math.random() < dt * 60 ? 2 : 1;
        this.fx.glow.emit({ x, y: look.y, z, life: 0.6, size: size * 0.6, endSize: 0.1, color: "#ffffff", endColor: "#6fd6ff",
          alpha: 0.9, spread: size * 0.5, count: n, gravity: 6 });
        if (Math.random() < dt * 25) {
          this.fx.smoke.emit({ x, y: look.y, z, life: 0.7, size: size * 0.8, endSize: size * 1.8, color: "#e6fbff", endColor: "#ffffff",
            alpha: 0.35, spread: size * 0.3, vy: 0.5 });
        }
      } else if (look.glow && Math.random() < dt * 30) {
        this.fx.glow.emit({ x, y: look.y, z, life: 0.35, size: 1.4, endSize: 0.2, color: look.color, alpha: 0.8, spread: 0.4 });
      }
    }
  }

  /** Oil slicks; burning ones glow and throw flames (returns the burning ones for the caller's particles). */
  setPuddles(rows: PuddleRow[], now = performance.now() / 1000) {
    const seen = new Set<number>();
    for (const [id, x, z, r, ttl, burning] of rows) {
      seen.add(id);
      let m = this.puddles.get(id);
      if (!m) {
        m = new THREE.Mesh(splatGeometry(id), this.puddleMat);
        m.rotation.y = ((id * 2.399) % (Math.PI * 2)); // each slick lies differently
        m.position.set(x, 0.18, z);
        m.receiveShadow = true;
        this.puddles.set(id, m);
        this.group.add(m);
      }
      if (!this.puddleBorn.has(id)) this.puddleBorn.set(id, now);
      m.material = burning ? this.burningMat : this.puddleMat;
      if (burning) this.burningMat.emissiveIntensity = 0.4 + 0.15 * Math.sin(now * 9) + 0.08 * Math.sin(now * 23);
      const grow = Math.min(1, (now - this.puddleBorn.get(id)!) * 3);
      const fade = Math.min(1, ttl / 1.2);
      m.scale.set(r * grow * (0.9 + 0.1 * Math.sin(id)), 1, r * grow);
      m.visible = fade > 0.02;
      m.scale.multiplyScalar(0.6 + 0.4 * fade);
    }
    for (const [id, m] of this.puddles) {
      if (!seen.has(id)) {
        this.group.remove(m);
        this.puddles.delete(id);
        this.puddleBorn.delete(id);
      }
    }
  }

  /** Laser beams: from each tower's crystal to its target (both world positions). */
  setBeams(beams: { id: number; from: THREE.Vector3; to: THREE.Vector3; hits?: THREE.Vector3[]; level?: number }[], t: number) {
    const seen = new Set<number>();
    for (const b of beams) {
      seen.add(b.id);
      let m = this.beams.get(b.id);
      if (!m) {
        m = new THREE.Mesh(this.beamGeo, this.beamMat);
        this.beams.set(b.id, m);
        this.group.add(m);
      }
      const len = b.from.distanceTo(b.to);
      m.position.copy(b.from);
      m.lookAt(b.to);
      const w = beamWidth(b.level ?? 1) * (1 + Math.sin(t * 40 + b.id) * 0.2);
      m.scale.set(w, w, len);
      for (const h of b.hits ?? [b.to]) {
        if (Math.random() < 0.5) {
          this.fx.glow.emit({ x: h.x, y: h.y, z: h.z, life: 0.25, size: 2.2, endSize: 0.3, color: "#9ff0ff", spread: 3 });
        }
      }
    }
    for (const [id, m] of this.beams) {
      if (!seen.has(id)) {
        this.group.remove(m);
        this.beams.delete(id);
      }
    }
  }

  private addLine(points: THREE.Vector3[], color: THREE.Color, duration: number, opacity = 1) {
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false });
    const obj = new THREE.Line(geo, mat);
    obj.renderOrder = 4;
    this.group.add(obj);
    this.lines.push({ obj, until: this.now + duration, duration });
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3) {
    this.addLine([from, to], new THREE.Color(3, 2.4, 1.2), 0.07, 0.9);
    this.fx.glow.emit({ x: from.x, y: from.y, z: from.z, life: 0.08, size: 2.2, endSize: 0.6, color: "#ffd68a" });
    this.fx.glow.emit({ x: to.x, y: to.y, z: to.z, life: 0.15, size: 0.8, color: "#fff0c0", spread: 6, count: 2 });
  }

  lightning(points: THREE.Vector3[]) {
    for (let pass = 0; pass < 2; pass++) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        const steps = Math.max(3, Math.round(a.distanceTo(b) / 2));
        for (let k = 0; k < steps; k++) {
          const p = a.clone().lerp(b, k / steps);
          if (k > 0) p.add(new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6));
          pts.push(p);
        }
      }
      pts.push(points[points.length - 1]);
      this.addLine(pts, pass === 0 ? new THREE.Color(1.6, 2.6, 4) : new THREE.Color(3, 3, 3), 0.16, pass === 0 ? 0.9 : 0.6);
    }
    for (const p of points.slice(1)) {
      this.fx.glow.emit({ x: p.x, y: p.y, z: p.z, life: 0.3, size: 2.5, endSize: 0.4, color: "#bfe8ff", spread: 5, count: 3 });
    }
  }

  blast(x: number, z: number, r: number, color = "#ffb347") {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.5), transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const m = new THREE.Mesh(this.blastGeo, mat);
    m.position.set(x, 1, z);
    this.group.add(m);
    this.blasts.push({ mesh: m, born: this.now, r });
    this.fx.glow.emit({ x, y: 2, z, life: 0.5, size: 3, endSize: 0.5, color: "#ffd27a", endColor: "#ff4a1a", spread: r * 1.6, count: 26, gravity: 6 });
    this.fx.smoke.emit({ x, y: 2, z, life: 1.6, size: 4, endSize: 10, color: "#4a4440", endColor: "#9a948c", alpha: 0.6, spread: r * 0.5, vy: 3, count: 10, drag: 1 });
  }

  /** A radar ping (owner: the marker shows when it did something): a ring sweeping out to its range and a red
   *  lock-on line to each monster it marked. */
  ping(x: number, y: number, z: number, range: number, marked: THREE.Vector3[]) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.5, 0.6), transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(this.pingGeo, mat);
    m.position.set(x, y + 0.4, z);
    this.group.add(m);
    this.pings.push({ mesh: m, born: this.now, r: range });
    const top = new THREE.Vector3(x, y + 10, z);
    for (const p of marked) {
      this.addLine([top, p], new THREE.Color(3, 0.6, 0.7), 0.35, 0.9);
      this.fx.glow.emit({ x: p.x, y: p.y + 1, z: p.z, life: 0.4, size: 2.6, endSize: 0.5, color: "#ff5a6a", count: 1 });
    }
  }

  popup(text: string, x: number, y: number, z: number, cls: string) {
    const el = document.createElement("div");
    el.className = `popup ${cls}`;
    el.textContent = text;
    this.overlay.appendChild(el);
    this.popups.push({ el, x, y, z, born: this.now });
  }

  update(t: number, camera: THREE.Camera, width: number, height: number) {
    this.now = t;
    this.lines = this.lines.filter((l) => {
      const left = l.until - t;
      if (left <= 0) {
        this.group.remove(l.obj);
        l.obj.geometry.dispose();
        (l.obj.material as THREE.Material).dispose();
        return false;
      }
      (l.obj.material as THREE.LineBasicMaterial).opacity = Math.min(1, left / l.duration);
      return true;
    });
    this.blasts = this.blasts.filter((b) => {
      const k = (t - b.born) / 0.35;
      if (k >= 1) {
        this.group.remove(b.mesh);
        (b.mesh.material as THREE.Material).dispose();
        return false;
      }
      b.mesh.scale.setScalar(b.r * (0.3 + 0.9 * k));
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
      return true;
    });
    this.pings = this.pings.filter((p) => {
      const k = (t - p.born) / 0.7;
      if (k >= 1) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        return false;
      }
      p.mesh.scale.setScalar(Math.max(0.01, p.r * k));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
      return true;
    });
    const v = new THREE.Vector3();
    this.popups = this.popups.filter((p) => {
      const k = (t - p.born) / 1.1;
      if (k >= 1) {
        p.el.remove();
        return false;
      }
      v.set(p.x, p.y + k * 5, p.z).project(camera);
      p.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * width}px, ${(-v.y * 0.5 + 0.5) * height}px) translate(-50%, -50%)`;
      p.el.style.opacity = String(k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3);
      return true;
    });
  }
}

export const OIL_GRAVITY = 45;
/** Launch velocity for oil shot up high from `from` so it lands on (x, y, z): it rises well above the tower first. */
export function oilArc(from: THREE.Vector3, x: number, y: number, z: number) {
  const vy = 30;
  const drop = from.y - y; // positive when landing lower than the nozzle
  const time = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * OIL_GRAVITY * drop))) / OIL_GRAVITY;
  return { vx: (x - from.x) / time, vz: (z - from.z) / time, vy, time };
}
