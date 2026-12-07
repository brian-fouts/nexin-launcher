// The castle at the end of the path. It gets busted up in stages as lives drop (docs/tower-defense-design.md).
import * as THREE from "three";
import { rng } from "../game/geometry";
import type { FX } from "./particles";
import { PuddleFires, type BurningSlick } from "./flame";
import { place, type CastlePiece, type Model } from "./art";

type Part = { obj: THREE.Object3D; hideAt: number };

export type Castle = {
  group: THREE.Group;
  setStage(stage: number): void;
  hit(): void;
  /** On fire (owner: below 5 lives): flames on the towers, keep and walls. */
  setBurning(on: boolean): void;
  readonly burning: boolean;
  readonly stage: number;
  update(t: number, dt: number, fx: FX): void;
};

/** Castle Kit layout (owner: a more polished castle): tiles of S units; walls run along their local z with the outer
 *  face (+x) turned outwards; hexagon towers on the corners, a square keep. Same footprint as the hand-built castle
 *  (corner towers at ±11.5), so fire spots, damage stages and the gate direction are unchanged. */
export const KIT_TILE = 5.75;

export function buildCastle(x: number, z: number, r: number, gateAngle: number, kit?: Record<CastlePiece, Model>): Castle {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = gateAngle;
  const rand = rng(4242);
  const stone = new THREE.MeshStandardMaterial({ color: "#b3aa98", roughness: 0.92, flatShading: true });
  const darkStone = new THREE.MeshStandardMaterial({ color: "#8a8273", roughness: 0.95, flatShading: true });
  const roofBlue = new THREE.MeshStandardMaterial({ color: "#2f5597", roughness: 0.6, flatShading: true });
  const roofRed = new THREE.MeshStandardMaterial({ color: "#b4433d", roughness: 0.6, flatShading: true });
  const wood = new THREE.MeshStandardMaterial({ color: "#5a3a20", roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: "#1d1a17", roughness: 1 });
  const flagMat = new THREE.MeshStandardMaterial({ color: "#e8b83a", roughness: 0.7, side: THREE.DoubleSide });
  const parts: Part[] = [];
  const slump: { obj: THREE.Object3D; stage: number; scaleY: number; tilt: number }[] = [];
  const flags: THREE.Mesh[] = [];
  const add = (m: THREE.Object3D, hideAt = 99) => {
    m.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
    });
    group.add(m);
    if (hideAt < 99) parts.push({ obj: m, hideAt });
    return m;
  };
  const box = (w: number, h: number, d: number, mat: THREE.Material, px: number, py: number, pz: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(px, py, pz);
    return m;
  };

  const H = 6.5;
  const half = 11.5;
  const kitMats = new Map<THREE.Material, THREE.MeshStandardMaterial>(); // per-castle copies so the hit flash is ours
  const kitMat = (m: THREE.Material) => {
    let c = kitMats.get(m);
    if (!c) { c = (m as THREE.MeshStandardMaterial).clone(); kitMats.set(m, c); }
    return c;
  };
  const swayFlags: THREE.Object3D[] = [];
  let wallFace = -11.5 - 1.12; // where cracks show on the gate wall
  if (kit) {
    const S = KIT_TILE;
    const T = 7; // tower scale
    const piece = (name: CastlePiece, px: number, py: number, pz: number, ry = 0, sx = S, sy = S, sz = S) => {
      const g = place(kit[name], kitMat);
      g.position.set(px, py, pz);
      g.rotation.y = ry;
      g.scale.set(sx, sy, sz);
      return g;
    };
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 1.04, 1.2, 8), darkStone);
    plinth.position.y = 0.6;
    add(plinth);
    const base = 1.2;
    // Walls: three tiles a side between the corner towers; the middle of the gate side is the gate.
    const sides: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]]; // outward normals; gate side is -z
    for (const [nx, nz] of sides) {
      const ry = Math.atan2(-nz, nx);
      for (let k = -1; k <= 1; k++) {
        const px = nx * 2 * S + (nx === 0 ? k * S : 0);
        const pz = nz * 2 * S + (nz === 0 ? k * S : 0);
        const gate = nz === -1 && k === 0;
        const w = add(piece(gate ? "wall-narrow-gate" : "wall", px, base, pz, ry));
        if (gate) {
          add(piece("gate", px, base, pz + 0.2 * S * nz, ry, S, S, S));
          continue;
        }
        const broken = (nz === 1 && k === 1) || (nx === 1 && k === -1);
        if (broken) slump.push({ obj: w, stage: 3, scaleY: 0.4, tilt: 0 });
      }
    }
    wallFace = -2.5 * S - 0.05;
    // Corner towers: a hexagon tower each, roofs come off and the towers crumble in stages.
    const corners: [number, number, number][] = [[-1, -1, 2], [1, -1, 3], [-1, 1, 3], [1, 1, 2]];
    for (const [cx, cz, breakStage] of corners) {
      const px = cx * 2 * S, pz = cz * 2 * S;
      const stack = new THREE.Group();
      stack.position.set(px, base, pz);
      const tb = piece("tower-hexagon-base", 0, 0, 0, 0, T, T, T);
      const tm = piece("tower-hexagon-mid", 0, 1.31 * T, 0, 0, T, T, T);
      stack.add(tb, tm);
      add(stack);
      slump.push({ obj: stack, stage: breakStage + 1, scaleY: 0.55, tilt: 0.12 * cx });
      const topY = base + (1.31 + 0.46) * T;
      add(piece("tower-hexagon-top", px, topY, pz, 0, T, T, T), breakStage + 1);
      add(piece("tower-hexagon-roof", px, topY + 0.13 * T, pz, 0, T, T, T), breakStage);
      const flag = piece("flag", px, topY + (0.13 + 0.8) * T, pz, cx * 0.7, T * 0.9, T * 0.9, T * 0.9);
      add(flag, breakStage);
      swayFlags.push(flag);
    }
    // Keep: a square tower with windows and a high roof.
    const K = 6;
    const keep = new THREE.Group();
    keep.position.set(0, base, 3);
    keep.add(piece("tower-square-base", 0, 0, 0, 0, K * 1.5, K, K * 1.4), piece("tower-square-mid-windows", 0, 1.01 * K, 0, Math.PI, K * 1.5, K, K * 1.4));
    add(keep);
    slump.push({ obj: keep, stage: 4, scaleY: 0.5, tilt: 0.05 });
    add(piece("tower-square-top-roof-high", 0, base + 2.02 * K, 3, 0, K * 1.5, K, K * 1.4), 3);
    const kflag = piece("flag", 0, base + (2.02 + 1.3) * K, 3, 0.4, T, T, T);
    add(kflag, 3);
    swayFlags.push(kflag);
    // Banners either side of the gate.
    for (const side of [-1, 1]) add(piece("flag-banner-long", side * 0.75 * S, base + 0.15 * S, -2.5 * S - 0.1, Math.PI / 2, S * 0.9, S * 0.9, S * 0.9), 2);
  } else {
    // Plinth.
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 1.04, 1.2, 8), darkStone);
    plinth.position.y = 0.6;
    add(plinth);

    // Curtain walls in segments (some break later). Gate side faces local -z (towards the road).
    const segs = 3;
    for (const [ax, az, horizontal] of [[0, -half, true], [0, half, true], [-half, 0, false], [half, 0, false]] as const) {
      for (let k = 0; k < segs; k++) {
        const len = (half * 2) / segs;
        const off = -half + len * (k + 0.5);
        const isGate = az === -half && k === 1;
        if (isGate) continue;
        const wall = box(horizontal ? len : 2.2, H, horizontal ? 2.2 : len, stone,
          horizontal ? off : ax, 1.2 + H / 2, horizontal ? az : off);
        add(wall);
        const broken = !isGate && ((az === half && k === 2) || (ax === half && k === 0));
        if (broken) slump.push({ obj: wall, stage: 3, scaleY: 0.35, tilt: 0 });
        // Merlons.
        for (let m = 0; m < 3; m++) {
          const mo = off - len / 2 + len * ((m + 0.5) / 3);
          const merlon = box(1.3, 1.2, 1.3, stone, horizontal ? mo : ax, 1.2 + H + 0.6, horizontal ? az : mo);
          add(merlon, rand() < 0.4 ? 1 : rand() < 0.6 ? 2 : 3);
        }
      }
    }
    // Gatehouse.
    for (const side of [-1, 1]) {
      const gt = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, H + 2.5, 10), stone);
      gt.position.set(side * 4.6, 1.2 + (H + 2.5) / 2, -half);
      add(gt);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.7, 3.2, 10), roofRed);
      cap.position.set(side * 4.6, 1.2 + H + 2.5 + 1.6, -half);
      add(cap, side < 0 ? 3 : 4);
    }
    add(box(7, 2.2, 2.6, stone, 0, 1.2 + H - 1.1, -half));
    const door = box(5, H - 2.2, 0.5, wood, 0, 1.2 + (H - 2.2) / 2, -half - 0.6);
    add(door);
    add(box(5.6, H - 1.6, 0.3, dark, 0, 1.2 + (H - 1.6) / 2, -half - 0.3));

    // Corner towers with conical roofs and flags.
    const corners: [number, number, THREE.Material, number][] = [
      [-half, -half, roofBlue, 2], [half, -half, roofBlue, 3], [-half, half, roofRed, 3], [half, half, roofRed, 2],
    ];
    for (const [cx, cz, roof, breakStage] of corners) {
      const th = H + 5;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, th, 12), stone);
      tower.position.set(cx, 1.2 + th / 2, cz);
      add(tower);
      slump.push({ obj: tower, stage: breakStage + 1, scaleY: 0.55, tilt: 0.12 * (cx > 0 ? 1 : -1) });
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 0.8, 12), darkStone);
      ring.position.set(cx, 1.2 + th, cz);
      add(ring, breakStage + 1);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(4.3, 6, 12), roof);
      cone.position.set(cx, 1.2 + th + 3.4, cz);
      add(cone, breakStage);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2), wood);
      pole.position.set(cx, 1.2 + th + 7.8, cz);
      add(pole, breakStage);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5, 10, 4), flagMat);
      flag.geometry.translate(1.3, 0, 0);
      flag.position.set(cx, 1.2 + th + 8.6, cz);
      add(flag, breakStage);
      flags.push(flag);
    }

    // Keep.
    const keep = box(10, 12, 9, stone, 0, 1.2 + 6, 3);
    add(keep);
    slump.push({ obj: keep, stage: 4, scaleY: 0.5, tilt: 0.05 });
    const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(7.8, 6.5, 4), roofRed);
    keepRoof.rotation.y = Math.PI / 4;
    keepRoof.position.set(0, 1.2 + 12 + 3.25, 3);
    add(keepRoof, 3);
    for (let i = 0; i < 4; i++) {
      const w = box(1.1, 1.8, 0.2, dark, -3 + i * 2, 1.2 + 8.5, 3 - 4.6);
      add(w);
    }
    const keepFlagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4), wood);
    keepFlagPole.position.set(0, 1.2 + 12 + 8, 3);
    add(keepFlagPole, 3);
    const keepFlag = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2, 12, 5), flagMat);
    keepFlag.geometry.translate(1.7, 0, 0);
    keepFlag.position.set(0, 1.2 + 12 + 9, 3);
    add(keepFlag, 3);
    flags.push(keepFlag);

    // Banners on the gate wall.
    const bannerMat = new THREE.MeshStandardMaterial({ color: "#2f5597", roughness: 0.8, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.4), bannerMat);
      b.position.set(side * 8, 1.2 + H - 2, -half - 1.15);
      b.rotation.y = Math.PI;
      add(b, 2);
    }

  }

  // Cracks and rubble that appear as it falls apart.
  const crackMat = new THREE.MeshBasicMaterial({ color: "#2a2520" });
  const cracks: THREE.Object3D[] = [];
  for (let i = 0; i < 9; i++) {
    const c = box(0.25, 2.5 + rand() * 2, 0.1, crackMat, -9 + rand() * 18, 3 + rand() * 3, wallFace);
    c.rotation.z = (rand() - 0.5) * 1.2;
    c.visible = false;
    group.add(c);
    cracks.push(c);
  }
  const rubble = new THREE.Group();
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5 + rand() * 0.9, 0), i % 3 ? stone : darkStone);
    const a = rand() * Math.PI * 2;
    const d = 9 + rand() * 7;
    m.position.set(Math.cos(a) * d, 0.4, Math.sin(a) * d);
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    m.castShadow = true;
    m.userData.stage = 2 + Math.floor(rand() * 3);
    rubble.add(m);
  }
  group.add(rubble);

  const base = slump.map((s) => ({ y: s.obj.position.y, sy: s.obj.scale.y }));
  let stage = 0;
  let flash = 0;
  let emitAcc = 0;
  const hotspots = [new THREE.Vector3(half, 12, half), new THREE.Vector3(0, 15, 3), new THREE.Vector3(-half, 12, -half),
    new THREE.Vector3(half, 9, -half), new THREE.Vector3(-half, 10, half)];

  // Flames (the same flickering tongues as burning oil), in the castle's own space: towers, keep, walls.
  const fire = new PuddleFires(80);
  fire.mesh.visible = false;
  group.add(fire.mesh);
  const blazes: BurningSlick[] = [...hotspots.map((h, i) => ({ id: 900 + i, x: h.x, y: h.y - 3, z: h.z, r: 5 })),
    { id: 910, x: -half, y: 7.7, z: 0, r: 4.2 }, { id: 911, x: half * 0.5, y: 7.7, z: half, r: 4.2 },
    { id: 912, x: -half * 0.5, y: 7.7, z: -half, r: 4.2 }, { id: 913, x: half, y: 7.7, z: 0, r: 4.2 },
    { id: 914, x: 0, y: 7.7, z: -half, r: 3.6 }];
  const fireLight = new THREE.PointLight("#ff7a2a", 0, 60, 1.6); // the stone glows orange in the firelight
  fireLight.position.set(0, 22, 4);
  group.add(fireLight);
  let burning = false;

  return {
    group,
    get burning() { return burning; },
    get stage() { return stage; },
    setBurning(on: boolean) {
      burning = on;
      fire.mesh.visible = on;
      fireLight.intensity = 0;
    },
    setStage(s: number) {
      if (s === stage) return;
      stage = s;
      for (const p of parts) p.obj.visible = stage < p.hideAt;
      cracks.forEach((c, i) => (c.visible = stage >= 1 + (i % 3)));
      rubble.children.forEach((m) => (m.visible = stage >= (m.userData.stage as number)));
      slump.forEach((sl, i) => {
        const broken = stage >= sl.stage;
        const sy = broken ? base[i].sy * sl.scaleY : base[i].sy;
        sl.obj.scale.y = sy;
        // Keep the base on the ground when it shrinks.
        const h0 = base[i].y - 1.2;
        sl.obj.position.y = 1.2 + h0 * (sy / base[i].sy);
        sl.obj.rotation.z = broken ? sl.tilt : 0;
      });
    },
    hit() {
      flash = 1;
    },
    update(t: number, dt: number, fx: FX) {
      for (const f of flags) {
        const p = f.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const px = p.getX(i);
          p.setZ(i, Math.sin(t * 6 + px * 1.8) * 0.18 * px);
        }
        p.needsUpdate = true;
      }
      if (flash > 0) {
        flash = Math.max(0, flash - dt * 3);
        stone.emissive.setRGB(flash * 0.6, 0, 0);
        for (const m of kitMats.values()) m.emissive.setRGB(flash * 0.6, 0, 0);
      } else {
        stone.emissive.setRGB(0, 0, 0);
        for (const m of kitMats.values()) m.emissive.setRGB(0, 0, 0);
      }
      swayFlags.forEach((f, i) => { f.rotation.y += Math.sin(t * 2.2 + i) * 0.004; });
      if (burning) {
        fire.update(blazes, t);
        fireLight.intensity = 260 * (0.85 + 0.15 * Math.sin(t * 11) + 0.08 * Math.sin(t * 27));
      }
      if (stage < 2 && !burning) return;
      emitAcc += dt;
      const rate = burning ? 0.03 : stage >= 3 ? 0.06 : 0.14;
      while (emitAcc > rate) {
        emitAcc -= rate;
        const hs = hotspots[Math.floor(Math.random() * (stage >= 3 ? hotspots.length : 2))];
        const wp = hs.clone().applyMatrix4(group.matrixWorld);
        fx.smoke.emit({ x: wp.x, y: wp.y + (burning ? 4 : 0), z: wp.z, vy: burning ? 6 : 4, spread: 1.2, life: 3.5,
          size: burning ? 4 : 3, endSize: burning ? 13 : 9, color: burning ? "#2a2522" : "#3a3633", endColor: "#8a8580",
          alpha: burning ? 0.65 : 0.55, drag: 0.3 });
        if (burning && Math.random() < 0.3) { // a few embers drifting up out of the flames
          fx.glow.emit({ x: wp.x, y: wp.y + 2, z: wp.z, vy: 9, spread: 2.5, life: 1.0, size: 0.7, endSize: 0.2,
            color: "#ffb347", endColor: "#ff3a10" });
        }
      }
    },
  };
}
