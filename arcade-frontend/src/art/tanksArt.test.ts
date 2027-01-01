// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CITY_PLAIN, ORB_PLAIN, PAINTED, PLAIN } from "./tanksArt";

const dir = "public/art-textures/tanks/", json = (f: string) => JSON.parse(readFileSync(dir + f, "utf8"));
const sheets = { ...json("city.json"), ...json("tanks.json") };

describe("Nexin Tanks: its pictures", () => {
  it("has every sheet the page draws, and its file", () => {
    for (const n of [...PAINTED, ...PLAIN, ...CITY_PLAIN, ...ORB_PLAIN]) {
      expect(sheets[n] ?? json("orbs.json")[n], n).toBeTruthy(); const s = sheets[n] ?? json("orbs.json")[n];
      expect(existsSync(dir + s.file), s.file).toBe(true); if (s.paint) expect(existsSync(dir + s.paint), s.paint).toBe(true);
    }
  });
  it("turns the mayor's own tank as finely as every other, each part in team colour", () => {
    for (const part of ["hull", "turret", "barrel"]) {
      const m = sheets[`mayor-${part}`], t = sheets[`tank-${part}`];
      expect(m.frames, part).toBe(t.frames); expect(m.paint, part).toBeTruthy(); expect(m.file).not.toBe(t.file);
    }
    expect(sheets["mayor-shadow"].frames).toBe(sheets["tank-shadow"].frames);
  });
});
