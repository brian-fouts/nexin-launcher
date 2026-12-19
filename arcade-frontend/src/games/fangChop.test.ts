// Of Fire and Fang F4 (CA6): the villager felling cut meets the trunk. The F4 clip contact (0.50 s; the man 1.35 m ahead
// 0.75 m up on his F11 body, girl 0.90 m / 0.84 m) and the chopper's draw stand at the nearest map tree, for both bodies.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildBirch, buildOak, buildSpruce } from "../art/fangTrees";
import { KINDS } from "./fangCrowns";
import mapData from "./fangMap.json";
import {
  CHOP_CONTACT, CHOP_CONTACT_S, CHOP_DRAW_MAX, CHOP_EASE, CHOP_FACE, CHOP_NONE, CHOP_REACH, CHOP_SEP, ChopClaims, TREE_SINK, TRUNK, chopEase, chopStand, chopTrees, trunkRadius, type ChopTree,
} from "./fangLogic";

const MAP = mapData as any;
const BODIES = ["fang-worker", "fang-worker-girl"] as const;

/** A built trunk's radius at height y (kit units): its two lowest vertex rings (the foot and the first segment's
 *  top, an open cylinder; vertices within 0.25 m in height are one ring), each measured from its own centre (a lean
 *  or fork tilts the axis a few cm), interpolated linearly as the cylinder is. */
function builtRadius(trunk: THREE.BufferGeometry, y: number): number {
  const p = trunk.attributes.position;
  const ids = Array.from({ length: p.count }, (_, i) => i).sort((i, j) => p.getY(i) - p.getY(j));
  const rings: number[][] = [];
  for (const i of ids) {
    const last = rings[rings.length - 1];
    if (last && p.getY(i) - p.getY(last[last.length - 1]) < 0.25) last.push(i); else rings.push([i]);
  }
  const ring = (all: number[]) => {
    const seen = new Set<string>(); // the seam vertex is doubled (UVs): count each position once for the centre
    const r = all.filter((i) => { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4) || 0).join(); return !seen.has(k) && !!seen.add(k); });
    let cx = 0, cy = 0, cz = 0, m = 0;
    for (const i of r) { cx += p.getX(i); cy += p.getY(i); cz += p.getZ(i); }
    cx /= r.length; cy /= r.length; cz /= r.length;
    for (const i of r) m = Math.max(m, Math.hypot(p.getX(i) - cx, p.getZ(i) - cz));
    return { y: cy, r: m };
  };
  const a = ring(rings[0]), b = ring(rings[1]);
  expect(a.y).toBeLessThan(y);
  expect(b.y).toBeGreaterThan(y);
  return a.r + ((b.r - a.r) * (y - a.y)) / (b.y - a.y);
}

describe("F4 chop contact (CA6)", () => {
  it("the F4 clip's numbers: contact 0.50 s for both, man 1.35 / 0.75 m (F11 body), girl 0.90 / 0.84 m", () => {
    expect(CHOP_CONTACT_S).toBe(0.5);
    expect(CHOP_REACH["fang-worker"]).toEqual({ ahead: 1.35, up: 0.75 });
    expect(CHOP_REACH["fang-worker-girl"]).toEqual({ ahead: 0.9, up: 0.84 });
  });

  it("TRUNK follows the trees fangTrees builds (radius at the contact height within 2 cm)", () => {
    const kits = { spruce: buildSpruce(7, 17), oak: buildOak(11, 14), birch: buildBirch(5, 12) };
    for (const kind of KINDS) {
      const trunk = kits[kind].trunk;
      for (const h of [0.75, 0.84]) {
        const built = builtRadius(trunk, h + TREE_SINK);
        expect(Math.abs(trunkRadius(kind, 1, h) - built), `${kind} at ${h} m`).toBeLessThan(0.02);
      }
    }
    expect(TRUNK.oak.r0).toBeGreaterThan(TRUNK.birch.r0);
  });

  it("a trunk scaled with its tree: radius x scale at the same height above the ground", () => {
    expect(trunkRadius("birch", 1.2, 0.87)).toBeGreaterThan(trunkRadius("birch", 1, 0.87));
    expect(trunkRadius("oak", 1, 0.87)).toBeCloseTo(0.5 + (0.36 - 0.5) * ((0.87 + 0.2 + 0.3) / 4.3), 6);
  });

  it("both bodies stand so the axe bit lands on the bark, facing the trunk", () => {
    const tree: ChopTree = { x: 100, y: 50, kind: "oak", scale: 1.1 };
    for (const body of BODIES) {
      const out = { x: 0, y: 0, a: 0 };
      expect(chopStand(102.5, 51, body, [tree], out)).toBe(CHOP_CONTACT);
      const { ahead, up } = CHOP_REACH[body];
      const r = (out.a * Math.PI) / 180;
      const bitX = out.x + Math.cos(r) * ahead, bitY = out.y + Math.sin(r) * ahead; // contact on the facing line
      expect(Math.hypot(bitX - tree.x, bitY - tree.y), body).toBeCloseTo(trunkRadius("oak", 1.1, up), 3);
      // the stand stays on the side the worker came from (the line tree -> server spot)
      expect(Math.sign(out.x - tree.x)).toBe(1);
      expect(Math.abs(Math.atan2(out.y - tree.y, out.x - tree.x) - Math.atan2(1, 2.5))).toBeLessThan(1e-9);
    }
  });

  it("the man stands farther out than the girl (longer reach)", () => {
    const tree: ChopTree = { x: 0, y: 0, kind: "spruce", scale: 1 };
    const m = { x: 0, y: 0, a: 0 }, g = { x: 0, y: 0, a: 0 };
    chopStand(2, 0, "fang-worker", [tree], m);
    chopStand(2, 0, "fang-worker-girl", [tree], g);
    expect(m.x - g.x).toBeCloseTo(1.35 - 0.9 + trunkRadius("spruce", 1, 0.75) - trunkRadius("spruce", 1, 0.84), 6);
  });

  it("the nearest tree wins; a worker inside a trunk is stepped out; no tree or no reach: no stand", () => {
    const near: ChopTree = { x: 1, y: 0, kind: "birch", scale: 1 }, far: ChopTree = { x: -3, y: 0, kind: "oak", scale: 1 };
    const out = { x: 9, y: 9, a: 9 };
    expect(chopStand(0, 0, "fang-worker", [far, near], out)).toBe(CHOP_CONTACT);
    expect(out.a).toBeCloseTo(0, 9); // faces east, the birch
    expect(chopStand(1.2, 0, "fang-worker", [near], out)).toBe(CHOP_CONTACT); // 0.2 m off the trunk centre: stepped out within CHOP_DRAW_MAX
    expect(Math.hypot(out.x - 1, out.y)).toBeGreaterThan(1.35);
    const keep = { x: 9, y: 9, a: 9 };
    expect(chopStand(0, 0, "fang-worker", [], keep)).toBe(CHOP_NONE);
    expect(chopStand(0, 0, "fang-hero", [near], keep)).toBe(CHOP_NONE);
    expect(keep).toEqual({ x: 9, y: 9, a: 9 });
  });

  it("a stand farther than CHOP_DRAW_MAX: the chopper stays on its server spot, facing the nearest tree (cto)", () => {
    const out = { x: 0, y: 0, a: 0 }, claims = new ChopClaims();
    expect(chopStand(0, 9.5, "fang-worker", [{ x: 0, y: 0, kind: "oak", scale: 1 }, { x: 30, y: 0, kind: "oak", scale: 1 }], out, claims)).toBe(CHOP_FACE);
    expect(out).toEqual({ x: 0, y: 9.5, a: -90 }); // its own spot, facing south at the oak
    expect(claims.n).toBe(0); // no side taken
  });

  it("two choppers on one side of a trunk: the second turns round it, CHOP_SEP apart, bit still on the bark", () => {
    const tree: ChopTree = { x: 0, y: 0, kind: "spruce", scale: 1 }, claims = new ChopClaims();
    const a = { x: 0, y: 0, a: 0 }, b = { x: 0, y: 0, a: 0 };
    expect(chopStand(2, 0, "fang-worker", [tree], a, claims)).toBe(CHOP_CONTACT);
    expect(chopStand(1.6, 0, "fang-worker-girl", [tree], b, claims)).toBe(CHOP_CONTACT); // the same line from the tree
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(CHOP_SEP);
    const r = (b.a * Math.PI) / 180;
    expect(Math.hypot(b.x + Math.cos(r) * 0.9, b.y + Math.sin(r) * 0.9)).toBeCloseTo(trunkRadius("spruce", 1, 0.84), 6);
    claims.reset();
    const c = { x: 0, y: 0, a: 0 };
    chopStand(1.6, 0, "fang-worker-girl", [tree], c, claims);
    expect(Math.atan2(c.y, c.x)).toBeCloseTo(0, 9); // a fresh frame: the straight side again
  });

  it("Fang Vale, every gather slot (rings 0-4, 61 spots) at every wood node, all chopping at once: never drawn more than CHOP_DRAW_MAX from its server spot; a contact stand's bit on the bark, stands CHOP_SEP apart", () => {
    const trees = chopTrees(MAP.trees, (MAP.crowns as number[][]).map((c) => KINDS[c[0]]), MAP.resources);
    const woods = MAP.resources.filter((r: any) => r.kind === "wood");
    expect(woods.length).toBeGreaterThan(0);
    expect(trees.length).toBeLessThan(MAP.trees.length / 2); // only the felling stands' trees (step 5: a wood node at every tree group, ~30% of the small map's trees)
    let contact = 0, all = 0;
    for (const w of woods) {
      const claims = new ChopClaims(), stands: number[][] = [];
      for (let k = 0; k <= 4; k++) for (let j = 0; j < Math.max(1, 6 * k); j++) {
        const a = (2 * Math.PI * (j + 0.5 * (k % 2))) / Math.max(1, 6 * k);
        const x = w.x + 2 * k * Math.cos(a), y = w.y + 2 * k * Math.sin(a), body = BODIES[(k + j) % 2];
        const out = { x: 0, y: 0, a: 0 };
        const res = chopStand(x, y, body, trees, out, claims);
        expect(res, `${w.x},${w.y} ring ${k} #${j}`).not.toBe(CHOP_NONE);
        expect(Math.hypot(out.x - x, out.y - y)).toBeLessThanOrEqual(CHOP_DRAW_MAX + 1e-9);
        all++;
        if (res !== CHOP_CONTACT) continue;
        contact++;
        const r = (out.a * Math.PI) / 180, bx = out.x + Math.cos(r) * CHOP_REACH[body].ahead, by = out.y + Math.sin(r) * CHOP_REACH[body].ahead;
        expect(trees.some((t) => Math.abs(Math.hypot(bx - t.x, by - t.y) - trunkRadius(t.kind, t.scale, CHOP_REACH[body].up)) < 1e-6)).toBe(true);
        stands.push([out.x, out.y]);
      }
      for (let i = 0; i < stands.length; i++) for (let j = i + 1; j < stands.length; j++)
        expect(Math.hypot(stands[i][0] - stands[j][0], stands[i][1] - stands[j][1])).toBeGreaterThanOrEqual(CHOP_SEP);
    }
    expect(all).toBe(61 * woods.length);
    console.log(`F4 chop: ${contact}/${all} slots reach bark within ${CHOP_DRAW_MAX} m`);
  });

  it("the draw offset eases in and out at CHOP_EASE m/s (no jump when the chop starts or ends)", () => {
    const o = { ox: 0, oy: 0 };
    chopEase(o, 3, 4, 0.1);
    expect(Math.hypot(o.ox, o.oy)).toBeCloseTo(CHOP_EASE * 0.1, 9);
    for (let i = 0; i < 40; i++) chopEase(o, 3, 4, 0.1);
    expect(o).toEqual({ ox: 3, oy: 4 });
    chopEase(o, 0, 0, 10);
    expect(o).toEqual({ ox: 0, oy: 0 });
  });
});
