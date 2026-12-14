// Step 6 (A1, L6): the braziers' fire on the shared pool (td/render/particles.ts) allocates nothing at steady state.
// three's value classes are swapped for counting subclasses, so every `new` on the per-frame path is seen.
import { describe, expect, it, vi } from "vitest";

const made = { n: 0 };
vi.mock("three", async (orig) => {
  const T = await orig<typeof import("three")>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const count = <C extends new (...a: any[]) => object>(Base: C) => class extends Base { constructor(...a: any[]) { super(...a); made.n++; } };
  return { ...T, Vector3: count(T.Vector3), Quaternion: count(T.Quaternion), Matrix4: count(T.Matrix4), Color: count(T.Color), Euler: count(T.Euler) };
});

describe("brazier fire allocations (A1)", () => {
  it("1000 frames of 4 burning braziers on the real pools: 0 new three objects, the same emit record, pool cap held", async () => {
    const THREE = await import("three");
    const { Particles } = await import("../td/render/particles");
    const { BrazierFire, fireLive } = await import("./flintlockRooms");
    const glow = new Particles(1400, new THREE.Texture(), true), smoke = new Particles(900, new THREE.Texture(), false);
    const seen = new Set<object>();
    const wrap = (p: InstanceType<typeof Particles>) => ({ emit(e: Parameters<typeof p.emit>[0]) { seen.add(e); p.emit(e); } });
    const fire = new BrazierFire([[0, 0, 0], [100, 0, 0], [0, 0, 100], [100, 0, 100]], wrap(glow), wrap(smoke));
    for (let i = 0; i < 240; i++) { fire.update(1 / 60); glow.update(1 / 60); smoke.update(1 / 60); } // warm
    made.n = 0;
    for (let i = 0; i < 1000; i++) { fire.update(1 / 60); glow.update(1 / 60); smoke.update(1 / 60); }
    expect(made.n).toBe(0);
    expect(seen.size).toBe(1);
    // live particles (alpha > 0 or size > 0 after an update) stay within the cap
    const live = (p: InstanceType<typeof Particles>) => {
      const a = p.points.geometry.getAttribute("aSize").array as Float32Array;
      let n = 0; for (const v of a) if (v > 0) n++; return n;
    };
    expect(live(glow)).toBeLessThanOrEqual(fireLive(4, ["flame", "bed", "ember"]));
    expect(live(smoke)).toBeLessThanOrEqual(fireLive(4, ["smoke"]));
    expect(live(glow)).toBeGreaterThan(50); // it burns
    new THREE.Color();
    expect(made.n).toBe(1); // the counter does see allocations
  });
});
