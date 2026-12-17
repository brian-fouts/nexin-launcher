// Art 6.5: the three nest models at the map's nest spots, mouths out of the rock / ruin they are cut into, sleepers
// lying head to the back; the models never cast (SH7: the server's shade there is unchanged).
import { describe, expect, it } from "vitest";
import mapData from "./fangMap.json";
import { MODEL_OF, modelYaw, mouthFacing, nestPlaces, sleepFacing } from "./fangNests";

describe("nest models at the nest spots (art 6.5)", () => {
  const places = nestPlaces();
  it("one model per nest spot, the Hollow, Crypt and Deep Wood pieces all used", () => {
    const spots = (mapData as any).nest_areas.flatMap((a: any) => a.spots);
    expect(places.length).toBe(spots.length);
    expect(new Set(places.map((p) => p.model))).toEqual(new Set(["hollow", "crypt", "deepwood"]));
    for (const p of places) expect(MODEL_OF[p.kind]).toBe(p.model);
    expect(places.filter((p) => p.kind === "cave").every((p) => p.model === "hollow")).toBe(true);
  });
  it("the Hollow's and Crypt's mouths face out of the rock and ruin behind them (north, away from the box)", () => {
    for (const p of places.filter((q) => q.area !== "C" && q.kind !== "hollow-tree")) expect(p.face).toBeCloseTo(90, 5);
  });
  it("with nothing behind, the mouth faces the village", () => {
    const m = { village: { x: 0, y: 0 }, occluders: [], nest_areas: [] };
    expect(mouthFacing(10, 0, m)).toBeCloseTo(180);
    expect(mouthFacing(0, -10, m)).toBeCloseTo(90);
  });
  it("a sleeper at its nest lies facing into it (head to the back); away from a nest it keeps its own facing", () => {
    const p = places[0];
    expect(sleepFacing(p.x + 1, p.y, places)).toBeCloseTo(p.face + 180);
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
