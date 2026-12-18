// Art 6.5: the three nest models at the map's nest spots, mouths due south toward the camera (ruling 2026-12-18),
// sleepers lying head to the back; their blocking boxes for the server (N12 round 3).
import { describe, expect, it } from "vitest";
import mapData from "./fangMap.json";
import { LIE_TURN, MODEL_OF, modelYaw, nestOccluders, nestPlaces, sleepFacing } from "./fangNests";

describe("nest models at the nest spots (art 6.5)", () => {
  const places = nestPlaces();
  it("one model per nest spot, the Hollow, Crypt and Deep Wood pieces all used", () => {
    const spots = (mapData as any).nest_areas.flatMap((a: any) => a.spots);
    expect(places.length).toBe(spots.length);
    expect(new Set(places.map((p) => p.model))).toEqual(new Set(["hollow", "crypt", "deepwood"]));
    for (const p of places) expect(MODEL_OF[p.kind]).toBe(p.model);
    expect(places.filter((p) => p.kind === "cave").every((p) => p.model === "hollow")).toBe(true);
  });
  it("every mouth opens within 45 deg of south, toward the camera (art-director ruling 2026-12-18)", () => {
    for (const p of places) expect(Math.abs(p.face + 90)).toBeLessThanOrEqual(45);
  });
  it("Hollow and Crypt boxes leave a way in >= 4.2 m wide from the mouth to the spot, the spot >= 1.5 m inside", () => {
    const boxes = nestOccluders(places);
    for (const p of places.filter((q) => q.model !== "deepwood")) {
      const own = boxes.filter((b) => b.nest === `${p.area}:${p.x},${p.y}`);
      expect(own.length).toBeGreaterThanOrEqual(3);
      // the 4.2 m lane from 8 m south of the spot up to it crosses none of its own boxes
      for (const b of own) expect(b.x1 <= p.x - 2.1 || b.x0 >= p.x + 2.1 || b.y0 >= p.y + 0.5 || b.y1 <= p.y - 8, JSON.stringify(b)).toBe(true);
      // walls / side rocks reach >= 1.5 m south of the spot on both sides of the lane (the spot is inside)
      const front = (side: number) => Math.min(...own.filter((b) => (side < 0 ? b.x1 <= p.x - 2.1 : b.x0 >= p.x + 2.1) && b.y1 > p.y).map((b) => b.y0));
      expect(p.y - front(-1)).toBeGreaterThanOrEqual(1.5);
      expect(p.y - front(1)).toBeGreaterThanOrEqual(1.5);
      // and something closes the back
      expect(own.some((b) => b.x0 < p.x - 2 && b.x1 > p.x + 2 && b.y0 > p.y)).toBe(true);
    }
  });
  it("a sleeper at its nest lies facing into it (head to the back); away from a nest it keeps its own facing", () => {
    const p = places[0];
    const f = sleepFacing(p.x + 1, p.y, places)!;
    expect(f + LIE_TURN).toBeCloseTo(p.face + 180); // the head (facing + LIE_TURN) points into the nest: north
    expect(sleepFacing(p.x + 30, p.y + 30, places)).toBeNull();
  });
  it("modelYaw points the model's own mouth along the map facing", () => {
    for (const [mouth, face] of [[{ x: 0, y: 1 }, 90], [{ x: 0, y: 1 }, 0], [{ x: -0.6, y: -0.8 }, 225]] as const) {
      const t = modelYaw(mouth, face), c = Math.cos(t), s = Math.sin(t);
      const sx = mouth.x * c + mouth.y * s, sz = -mouth.x * s + mouth.y * c; // three's rotation about y
      const a = (face * Math.PI) / 180;
      expect(sx).toBeCloseTo(Math.cos(a) * Math.hypot(mouth.x, mouth.y), 5);
      expect(sz).toBeCloseTo(-Math.sin(a) * Math.hypot(mouth.x, mouth.y), 5);
    }
  });
});
