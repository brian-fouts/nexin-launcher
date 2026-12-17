// AD7 (feedback 2026-12-17 step 8): at the game camera a snow bank reads clearly apart from rock by shape and colour,
// mirror ice reads as a different surface and the ice looks cold. The numbers behind it (the shared ice art,
// src/art/iceLand.ts + terrainLogic.ts): seen from above, a boulder is mostly bare grey rock with snow on its flattest
// top only; the bank's foot is shaded cold blue; rock is far darker than the bank's snow.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BANK_FOOT, BANK_FOOT_MIX, ROCK_COLOR, ROCK_FILL, boulderShapes } from "../art/iceLand";
import { ROCK_SNOW, ROCK_SNOW_WOBBLE, rockSnow } from "../art/terrainLogic";
import iceLandSrc from "../art/iceLand.ts?raw";

const lum = (hex: string) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };

describe("snow bank vs rock (AD7)", () => {
  it("a boulder seen from above is mostly bare rock: one snow cap on top, at most 35% of its upward faces", () => {
    expect(ROCK_SNOW[0]).toBeGreaterThanOrEqual(0.9); // only the top of the rock holds snow
    for (const { rock, cap } of boulderShapes()) {
      const rp = rock.attributes.position as THREE.BufferAttribute, cp = cap.attributes.position as THREE.BufferAttribute;
      const n = rock.attributes.normal as THREE.BufferAttribute;
      let up = 0, snowed = 0;
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      for (let i = 0; i < rp.count; i++) {
        if (n.getY(i) <= 0.2) continue; // seen from above
        up++;
        a.fromBufferAttribute(rp, i); b.fromBufferAttribute(cp, i);
        if (b.length() > a.length()) snowed++; // the cap is pushed out over the rock here
      }
      expect(up).toBeGreaterThan(0);
      expect(snowed / up).toBeLessThanOrEqual(0.35);
      expect(snowed).toBeGreaterThan(0); // still a little snow on top: it's a cold place
    }
  });

  it("no snow down a rock's sides or low on it, at any noise (no white flecks)", () => {
    for (const wob of [0, 0.5, 1]) for (let y = 0; y <= 1; y += 0.05) expect(rockSnow(0.4, y, wob)).toBe(0); // a side
    for (const wob of [0, 0.5, 1]) expect(rockSnow(1, ROCK_SNOW[0] - ROCK_SNOW_WOBBLE / 2 - 0.01, wob)).toBe(0); // low on top
    expect(rockSnow(1, 1, 0.5)).toBe(1);
  });

  it("rock is mid-grey granite, never black ink: a grey tint and a fill that lifts its shadow side", () => {
    expect(lum(ROCK_COLOR)).toBeGreaterThan(0.5);
    const c = new THREE.Color(ROCK_COLOR);
    expect(Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)).toBeLessThan(0.08); // grey, not tinted
    expect(lum(ROCK_FILL)).toBeGreaterThanOrEqual(0.08);
    expect(lum(ROCK_FILL)).toBeLessThanOrEqual(0.2); // lifts the shade, doesn't glow
  });

  it("the bank's foot is a cold blue shade (blue > red), not grey", () => {
    const foot = new THREE.Color(BANK_FOOT);
    expect(foot.b).toBeGreaterThan(foot.r + 0.15);
    expect(BANK_FOOT_MIX).toBeGreaterThanOrEqual(0.5);
  });

  it("mirror ice is a different colour from plain and fast ice; ice is blue (cold)", () => {
    const tint = (after: string) => new THREE.Color(iceLandSrc.split(after)[1].match(/lakeIce\('(#[0-9a-f]{6})'/)![1]);
    const lake = tint("if (any(ICE_KINDS)) layer("), mirror = tint("if (any(['mirror'])) layer("), fast = tint("layer(['fast']");
    expect(mirror.r).toBeGreaterThan(lake.r + 0.15); // purple, not blue
    for (const c of [lake, fast]) expect(c.b).toBeGreaterThan(c.r + 0.3);
  });
});
