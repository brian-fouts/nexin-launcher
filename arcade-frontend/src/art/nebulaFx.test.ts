import { Texture } from "three";
import { describe, expect, it } from "vitest";
import { smokeLeft, BLAST_FRONT, BLAST_GONE, BLAST_S, blastFront } from "./nebulaBig";
import { MAX_QUADS, NebulaFx, srgb } from "./nebulaFx";

const count = (draw: (fx: NebulaFx) => void) => { const fx = new NebulaFx(new Texture()); fx.begin(); draw(fx); return fx.over.count + fx.under.count; };

describe("Nexin Nebula effects", () => {
  it("twelve Scouts firing, every shot landing on the station, stay under 600 quads (tech F)", () => {
    const n = count((fx) => {
      for (let i = 0; i < 12 * 8 * 0.68; i++) fx.slug(i, 0, 0, "#3d86ff");
      for (let i = 0; i < 12 * 8 * 0.35; i++) fx.impact(i, 0, 0, "#3d86ff", 19, (i % 34) / 34, i);
      for (let i = 0; i < 12; i++) { fx.muzzle(i, 0, 0, "#3d86ff", 14, 0.2); fx.shipShadow(i, 0, 0, 60, 9); fx.jet(i, 0, 0, 24, 9, 1, 0); }
      for (let i = 0; i < 8; i++) { fx.shell(i, 0, 0, "#3d86ff"); fx.burn(i, 0, 19, 1, i); }
    });
    expect(n).toBeLessThan(600); expect(n).toBeLessThan(MAX_QUADS);
  });
  const c = "#3d86ff";
  it("twelve full Scouts with needle guns at a burning station, one ship going down and two launching: no more than bare ones", () => {
    const n = count((fx) => {
      for (let i = 0; i < 12 * 8 * (460 / 900); i++) fx.needle(i, 0, 0, c);
      for (let i = 0; i < 12 * 8 * 0.4; i++) fx.stuck(i, 0, 0, c, (i % 38) / 38, 4, i); // every needle in a hull, the streaks long
      for (let i = 0; i < 12; i++) { fx.muzzle(i, 0, 0, c, 14, 0.2); fx.shipShadow(i, 0, 0, 60, 9); fx.jet(i, 0, 0, 24, 9, 1, 0); fx.burn(i, 0, 9, 1, i); }
      for (let i = 0; i < 4; i++) { fx.shell(i, 0, 0, c); fx.shell(i, 9, 0, c); fx.burn(i, 0, 19, 1, i); fx.burn(i, 0, 14, 1, i); }
      for (let i = 0; i < 2; i++) { fx.jet(i, 0, 0, 80, 20, 1, 0); fx.backwash(i, 0, 0, 92, 0.3); }
      fx.blast(0, 0, 46, 0.2, 1); fx.shards(0, 0, 34, 0.2, 1, null);
    });
    expect(n).toBeLessThan(600);
  });
  it("twelve full Dreadnoughts firing at a burning station: shells, muzzles, blasts, wave, plumes, fires and shadows stay under 600 quads", () => {
    const fx = new NebulaFx(new Texture()); let most = 0;
    for (let f = 0; f < 50; f++) { // a whole reload, each gun at its own moment
      const t = f * 0.05; fx.begin();
      for (let i = 0; i < 12; i++) {
        const age = (t + i * 0.21) % 2.5, kind = i % 2 ? "siege" : "shock"; if (age < 0.34) fx.big.muzzle(i, 0, 0, c, age / 0.34, i); if (age < 0.8) fx.big.shell(kind, i, 0, 0, c, t); else fx.big.burst(kind, i, 0, 125, age - 0.8, i);
        fx.big.shadow("dreadnought", i, 0, 0, 13); fx.big.blown(i, 0, 1, 32, (age - 0.9) / 0.45, i); for (let k = 0; k < 4; k++) fx.jet(i, 0, 0, 55, 14, 1, t); fx.burn(i, 0, 11, t, i); fx.burn(i, 9, 8, t, i);
      }
      for (let i = 0; i < 4; i++) { fx.shell(i, 0, 0, c); fx.shell(i, 9, 0, c); fx.burn(i, 0, 19, t, i); fx.burn(i, 0, 14, t, i); }
      fx.end(); most = Math.max(most, fx.quads);
    }
    expect(most).toBeGreaterThan(200); expect(most).toBeLessThan(600);
  });
  it("twelve big ships with beams, plasma, charges and splashes at a burning station stay under 600 quads", () => {
    const fx = new NebulaFx(new Texture()); let most = 0;
    for (let f = 0; f < 40; f++) { // six Interceptors burning on, six Gunships of both guns, each at its own moment
      const t = f * 0.05; fx.begin();
      for (let i = 0; i < 12; i++) {
        for (let k = 0; k < 3; k++) fx.jet(i, 0, 0, 26, 9, 1, t); fx.burn(i, 0, 9, t, i); fx.burn(i, 9, 7, t, i); fx.big.shadow(i % 2 ? "gunship" : "interceptor", i, 0, 0, 13);
        if (i % 2 === 0) { fx.big.beam(i % 4 > 0, 0, i, 260, i, c, i % 4 ? 1 : 0, t, true, i); continue; }
        const up = i % 4 === 1, every = up ? 2 : 0.8, age = (t + i * 0.13) % every; if (up && age > 0.8) fx.big.charging(i, 0, 0, c, (age - 0.8) / 1.2, t);
        if (age < 0.2) fx.big.spit(i, 0, 0, c, age / 0.2, i); fx.big.plasma(i, 0, 0, up ? 16 : 8, c, t, age, up);
        fx.big.burst(up ? "charged" : "plasma", i, 0, up ? 95 : 50, age, i, c);
      }
      for (let i = 0; i < 4; i++) { fx.shell(i, 0, 0, c); fx.shell(i, 9, 0, c); fx.burn(i, 0, 19, t, i); fx.burn(i, 0, 14, t, i); }
      fx.end(); most = Math.max(most, fx.quads);
    }
    expect(most).toBeGreaterThan(80); expect(most).toBeLessThan(600);
  });
  it("six Fighters and six Missile frigates with every gun, their smoke, streaks, holes and blasts at a burning station stay under 600 quads", () => {
    const fx = new NebulaFx(new Texture()); let most = 0;
    for (let f = 0; f < 40; f++) {
      const t = f * 0.05; fx.begin();
      for (let i = 0; i < 12; i++) {
        for (let k = 0; k < 2; k++) fx.jet(i, 0, 0, 26, 9, 1, t); fx.burn(i, 0, 9, t, i); fx.burn(i, 9, 7, t, i); fx.big.shadow(i % 2 ? "frigate" : "fighter", i, 0, 0, 13); const big = i % 4 > 1;
        if (i % 4 === 2) fx.big.heating(i, 0, 0, c, 1, t); if (i % 2) { const age = (t + i * 0.13) % 1.67; if (age < 0.4) fx.big.launch(i, 0, 0, c, age / 0.4, i); if (age < 1) { fx.big.missile(big, i, 0, 0, c, t, age, i); fx.big.trail(i, 0, 0, 300, age, c, big, i); } else fx.big.burst(big ? "remote" : "missile", i, 0, big ? 115 : 75, age - 1, i, c); continue; }
        const age = (t + i * 0.13) % (big ? 1.5 : 0.62); if (age < 0.16) fx.big[big ? "snap" : "bark"](i, 0, 0, c, age / 0.16, i);
        if (big) { if (age < 0.25) { fx.big.rail(i, 0, 0, 600, age, c, false, i); for (let k = 0; k < 3; k++) fx.big.pierced(i, k, 0, 40, c, age / 0.25, i); } } else { fx.big.slug(i, 0, 0, c, t); fx.big.chips(i, 0, 0, c, Math.min(1, age / 0.5), i); }
      }
      for (let i = 0; i < 4; i++) { fx.shell(i, 0, 0, c); fx.shell(i, 9, 0, c); fx.burn(i, 0, 19, t, i); fx.burn(i, 0, 14, t, i); }
      fx.end(); most = Math.max(most, fx.quads);
    }
    expect(most).toBeGreaterThan(80); expect(most).toBeLessThan(600);
  });
  it("a railgun's charge shows from a third on, grows to white, and stands on the gun: nothing ahead of the ship", () => {
    const quads = (k: number) => { const fx = new NebulaFx(new Texture()); fx.begin(); fx.big.heating(100, 0, 0, c, k, 0); const a = (fx.over as unknown as { a: Float32Array }).a; return Array.from({ length: fx.quads }, (_, i) => ({ x: a[i * 4], half: a[i * 4 + 2] })); };
    expect(quads(0)).toHaveLength(0); expect(quads(0.3).length).toBeGreaterThanOrEqual(4); expect(quads(1).length).toBeGreaterThan(quads(0.3).length); expect(quads(1).length).toBeLessThanOrEqual(7);
    for (const k of [0.3, 0.6, 1]) for (const q of quads(k)) { expect(q.x).toBeLessThan(100 - 8); expect(q.x + q.half).toBeLessThanOrEqual(100 + 12); } // a glow is dark long before its quad ends
  });
  it("a blast blows the smoke of its own missile away as far as its front has come", () => {
    expect(smokeLeft(300, 310, 75, 0)).toBe(300); expect(smokeLeft(300, 310, 75, 0.12)).toBe(235); expect(smokeLeft(300, 310, 75, 0.4)).toBe(235); expect(smokeLeft(60, 70, 115, 0.2)).toBe(0);
  });
  it("a heavy shell leaves as wide as the bore, about half, and is full size after 0.12 s", () => {
    const wide = (out?: number) => { const fx = new NebulaFx(new Texture()); fx.begin(); fx.big.shell("siege", 0, 0, 0, c, 0, out); return (fx.big.over as unknown as { a: Float32Array }).a[2] * 2; };
    expect(wide(0) / wide()).toBeLessThan(0.5); expect(wide(0.06)).toBeGreaterThan(wide(0)); expect(wide(0.12)).toBeCloseTo(wide()); expect(wide(3)).toBeCloseTo(wide());
  });
  it("a blast's front reaches the radius it is given in 0.12 s, stays there, never past it, and leaves nothing behind", () => {
    expect(blastFront(0)).toBe(0); expect(blastFront(BLAST_FRONT)).toBe(1); expect(blastFront(0.4)).toBe(1); expect(BLAST_FRONT).toBeCloseTo(0.12); expect(BLAST_GONE).toBeCloseTo(0.45);
    for (let a = 0; a < 0.2; a += 0.01) expect(blastFront(a + 0.01)).toBeGreaterThanOrEqual(blastFront(a));
    expect(count((fx) => fx.big.burst("siege", 0, 0, 110, BLAST_S, 1))).toBe(0);
  });
  it("a repair bot needs twelve quiet seconds, so it never welds while its ship fights: twelve at once stay far under the limit", () => {
    expect(count((fx) => { for (let i = 0; i < 12; i++) fx.weld(i, 0, 1, i); })).toBeLessThan(80);
  });
  it("a colour's parts are worked out once, not anew every frame", () => {
    expect(srgb("#3d86ff")).toBe(srgb("#3d86ff")); expect(srgb("#ff0080")).toEqual([1, 0, 128 / 255]);
  });
  it("a hit has gone when its life ends", () => {
    expect(count((fx) => fx.impact(0, 0, 0, "#3d86ff", 19, 1, 3))).toBe(0);
  });
});
