// Step 8 verify round 1: creatures load only assets that exist in the build (no .glb 404s for bear, boar, wolf).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { bakeOf, beastUrl, resetBakes } from "../art/fangBeasts";
import { FAR_M, FangBeastView, VIEW_MARGIN, animateNow, beastCall, beastLook, beastOf } from "./fangBeastView";
import { KIND, MODELS, STATE } from "./fangLogic";

const pub = (url: string) => new URL("../../public" + url, import.meta.url);

describe("Of Fire and Fang creatures' assets", () => {
  it("every creature asset path is a file in the build (public/)", () => {
    for (const kind of [KIND.bear, KIND.boar, KIND.wolf]) {
      const b = beastOf(kind);
      expect(b, String(kind)).not.toBeNull();
      expect(existsSync(pub(beastUrl(b!))), beastUrl(b!)).toBe(true);
    }
  });

  it("no creature is requested as a private-art .glb", () => {
    for (const name of MODELS) expect(["fang-bear", "fang-boar", "fang-wolf"]).not.toContain(name);
    expect(beastOf(KIND.hero)).toBeNull();
    expect(beastOf(KIND.stag)).toBeNull();
  });

  it("a creature's look: drained carcass, enchanted (the view's en), else plain", () => {
    const u = { uid: 4, kind: KIND.bear, x: 0, y: 0, a: 0, state: 0, hp: 100 };
    expect(beastLook(u, new Set())).toBe("plain");
    expect(beastLook(u, new Set([4]))).toBe("enchanted");
    expect(beastLook({ ...u, state: STATE.drained }, new Set([4]))).toBe("drained");
  });
});

describe("Of Fire and Fang creatures' clips in the game (art 8.2, AS4 via the beast graph)", () => {
  it("a body plays die once (its end pose at once when it snapped there: first seen as a body), then nothing", () => {
    expect(beastCall("death", true, false, false, null)).toBe("die");
    expect(beastCall("death", true, true, false, null)).toBe("die-now");
    expect(beastCall("death", false, false, true, "death")).toBeNull();
    expect(beastCall("stand", true, true, false, null)).toBeNull(); // no stand call: the dead -> stand edge is gone (a new life is re-made)
  });

  it("an attacking creature attacks again each time the last attack ends (melee range, in place)", () => {
    expect(beastCall("attack", true, false, false, "attack")).toBe("attack");
    expect(beastCall("attack", false, false, false, null)).toBe("attack");
    expect(beastCall("attack", false, false, false, "attack")).toBeNull();
    expect(beastCall("walk", true, false, false, null)).toBeNull();
  });

  it("the view routes through the FSM and re-makes a creature alive after dead (source)", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const src: string = readFileSync(new URL("./fangBeastView.ts", import.meta.url), "utf8");
    expect(src).toContain("(o.dead && !isBody(u.state))");
    expect(src).not.toMatch(/play\("stand"\)/);
    expect(src).toContain("o.fsm.forget(); continue;");
  });
});

describe("Of Fire and Fang creatures' frame cost (cto RV4)", () => {
  afterEach(() => { vi.unstubAllGlobals(); resetBakes(); });

  it("animates in the frustum + 10% only, and at 15 Hz past 60 m", () => {
    const at = (x: number, y = 0, z = 0) => new THREE.Vector3(x, y, z);
    expect(animateNow(at(0), 0, 0.016)).toBe("go");
    expect(animateNow(at(1.05), 0, 0.016)).toBe("go"); // just outside the frame, inside the 10%
    expect(animateNow(at(VIEW_MARGIN + 0.01), 0, 0.016)).toBe("off");
    expect(animateNow(at(0, -1.2), 0, 0.016)).toBe("off");
    expect(animateNow(at(0, 0, 1.01), 0, 0.016)).toBe("off"); // behind the far plane / the camera
    const far2 = (FAR_M + 1) ** 2;
    expect(animateNow(at(0), far2, 0.033)).toBe("wait");
    expect(animateNow(at(0), far2, 1 / 15)).toBe("go");
    expect(animateNow(at(0), (FAR_M - 1) ** 2, 0.016)).toBe("go");
  });

  it("one bake fetch per kind per page; a failed one is retried", async () => {
    const get = vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }) as unknown as Response);
    const [a, b] = await Promise.all([bakeOf("wolf", get), bakeOf("wolf", get)]);
    expect(a).toBe(b);
    await bakeOf("bear", get);
    await bakeOf("wolf", get);
    expect(get).toHaveBeenCalledTimes(2);
    const bad = vi.fn(async () => ({ ok: false, status: 404 }) as unknown as Response);
    await expect(bakeOf("boar", bad)).rejects.toThrow("404");
    await Promise.resolve();
    await expect(bakeOf("boar", bad)).rejects.toThrow();
    expect(bad).toHaveBeenCalledTimes(2);
  });

  it("an off-screen creature is hidden and not animated; a far one updates at 15 Hz with the gathered dt", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const view = new FangBeastView(() => 0);
    const near = { uid: 1, kind: KIND.wolf, x: 100, y: 100, a: 0, state: 0, hp: 50 };
    const far = { ...near, uid: 2, x: 100, y: 100 + FAR_M + 5 }; // up the screen, past 60 m
    const off = { ...near, uid: 3, x: 100, y: 400 };
    const units = [near, far, off];
    view.update(units, 0.016, new Set());
    await new Promise((r) => setTimeout(r, 0)); // the (failed) loads settle: no beast, nothing drawn
    const fakes = new Map<number, { animal: { object: THREE.Object3D; follow: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>; state: { action: string | null } }; look: string; set: () => void; update: () => void; die: () => void }>();
    for (const u of units) {
      const fake = { animal: { object: new THREE.Object3D(), follow: vi.fn(), update: vi.fn(), play: vi.fn(), state: { action: null } }, look: "plain", set() {}, update() {}, die() {} };
      fakes.set(u.uid, fake);
      (view as unknown as { ones: Map<number, { beast: unknown }> }).ones.get(u.uid)!.beast = fake;
    }
    const focus = new THREE.Vector3(100, 0, -100);
    const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.5, 700);
    cam.position.set(100, 60, -100 + 40);
    cam.lookAt(focus);
    cam.updateMatrixWorld();
    for (let f = 0; f < 60; f++) view.update(units, 1 / 60, new Set(), cam, focus);
    const n = (uid: number) => fakes.get(uid)!.animal.update.mock.calls.length;
    expect(n(1)).toBe(60);
    expect(n(2)).toBeGreaterThanOrEqual(14);
    expect(n(2)).toBeLessThanOrEqual(16);
    expect(fakes.get(2)!.animal.update.mock.calls[3][0]).toBeCloseTo(4 / 60, 5); // the time it waited
    expect(n(3)).toBe(0);
    expect(fakes.get(3)!.animal.object.visible).toBe(false);
    expect(fakes.get(1)!.animal.object.visible).toBe(true);
  });

  it("LS-R13: a creature behind a building loses that light alone, at once on first sight", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const view = new FangBeastView(() => 0), units = [{ uid: 1, kind: KIND.wolf, x: 10, y: 20, a: 0, state: 0, hp: 50 }];
    view.update(units, 0.016, new Set());
    await new Promise((r) => setTimeout(r, 0));
    const shared = [2, 3].map((r) => ({ color: new THREE.Color(r, r, r), position: new THREE.Vector3(), distance: 10, decay: 2 }));
    const m = new THREE.ShaderMaterial({ uniforms: { pointLights: { value: shared } } }), base = new THREE.Mesh(new THREE.BufferGeometry(), m), object = new THREE.Object3D().add(base);
    base.name = "base";
    const fake = { animal: { object, follow() {}, update() {}, play() {}, state: { action: null } }, look: "plain", set() {}, update() {}, die() {} };
    (view as unknown as { ones: Map<number, { beast: unknown }> }).ones.get(1)!.beast = fake;
    const cut = vi.fn((i: number, x: number, y: number) => i === 1 && x === 10 && y === 20);
    view.update(units, 0.016, new Set(), undefined, undefined, cut, 2);
    (base.onBeforeRender as () => void)();
    expect((m.uniforms.pointLights.value as typeof shared).map((l) => l.color.r)).toEqual([2, 0]);
    expect(shared[1].color.r).toBe(3);
  });
});
