// VS-R23: the titles over heads, one mesh, one draw call, the brief's huddle rule, nothing for anybody but a human player.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { TITLE_LOOK } from "../art/fangTitles";
import { KIND, STATE, type UnitRow } from "./fangLogic";
import { LABEL_MAX, TitleLabels, type LabelView } from "./fangTitleLabels";

const cam = new THREE.PerspectiveCamera(40, 1280 / 720, 0.5, 700);
cam.position.set(300, 22, -200 + 20); cam.lookAt(300, 0, -200); cam.updateMatrixWorld();
const view = (now: number, o: Partial<LabelView> = {}): LabelView => ({ camera: cam, ground: () => 0, drawn: () => null, w: 1280, h: 720, night: 0, dt: 0.1, now, ...o });
const unit = (uid: number, x: number, y: number, o: Partial<UnitRow> = {}) => ({ uid, kind: KIND.villager, x, y, a: 0, state: STATE.idle, hp: 100, code: 2, ...o }) as unknown as UnitRow;
const look = (l: TitleLabels) => l.mesh.geometry.attributes.aLook.array as Float32Array;

describe("title labels", () => {
  it("a huddle of 60 shows at most 12, on a phone 6; one mesh, no shadow; the same ones stay", () => {
    const us = Array.from({ length: 60 }, (_, i) => unit(i + 1, 296 + (i % 10) * 0.9, 196 + Math.floor(i / 10) * 1.2)), t = new Map(us.map((u) => [u.uid, 1 + (u.uid % 9)]));
    const l = new TitleLabels(null);
    l.update(us, t, new Set(), { x: 300, y: 199 }, view(0));
    const first = l.shown().sort();
    expect(first.length).toBeGreaterThan(2); expect(first.length).toBeLessThanOrEqual(TITLE_LOOK.max);
    for (let i = 1; i < 60; i++) l.update(us, t, new Set(), { x: 300 + 0.05 * (i % 2), y: 199 }, view(i * 100));
    expect(l.shown().sort()).toEqual(first);
    expect(l.mesh.count).toBeLessThanOrEqual(LABEL_MAX); expect(l.mesh.castShadow).toBe(false); expect((l.mesh.material as THREE.ShaderMaterial).depthTest).toBe(false);
    const p = new TitleLabels(null); p.update(us, t, new Set(), null, view(0, { w: 390, h: 500 }));
    expect(p.shown().length).toBeLessThanOrEqual(TITLE_LOOK.phoneMax);
  });
  it("the picked one always shows, higher over his head", () => {
    const us = Array.from({ length: 20 }, (_, i) => unit(i + 1, 299 + (i % 5) * 0.4, 199 + Math.floor(i / 5) * 0.4)), t = new Map(us.map((u) => [u.uid, 4])), l = new TitleLabels(null);
    l.update(us, t, new Set([20]), { x: 299, y: 199 }, view(0));
    expect(l.shown()).toContain(20);
    expect([...look(l)].filter((_, i) => i % 4 === 3)).toContain(TITLE_LOOK.aboveSelected);
  });
  it("fades in and out over 0.2 s, 0.9 by day and 0.75 at night; the dead, the dragged-off and heroes wear none", () => {
    const u = unit(1, 300, 200), t = new Map([[1, 1], [2, 1], [3, 1]]), l = new TitleLabels(null);
    l.update([u, unit(2, 303, 200, { state: STATE.dead }), unit(3, 306, 200, { kind: KIND.hero })], t, new Set(), null, view(0));
    expect(l.shown()).toEqual([1]); expect(look(l)[2]).toBeCloseTo(0.45, 5);
    l.update([u], t, new Set(), null, view(100)); expect(look(l)[2]).toBeCloseTo(0.9, 5);
    l.update([u], t, new Set(), null, view(200, { night: 1 })); expect(look(l)[2]).toBeCloseTo(0.75, 5);
    l.update([], t, new Set(), null, view(300)); expect(look(l)[2]).toBeCloseTo(0.45, 5);
    l.update([], t, new Set(), null, view(400)); expect(l.mesh.visible).toBe(false);
  });
  it("stands over the drawn body, not the server's spot", () => {
    const l = new TitleLabels(null);
    l.update([unit(1, 300, 200)], new Map([[1, 1]]), new Set(), null, view(0, { drawn: () => ({ ox: 0.5, oy: -0.25 }) }));
    const h = l.mesh.geometry.attributes.aHead.array; expect(h[0]).toBeCloseTo(300.5, 4); expect(h[2]).toBeCloseTo(-199.75, 4);
  });
  it("nobody but a human player: null draws nothing and clears at once", () => {
    const l = new TitleLabels(null), t = new Map([[1, 1]]), u = [unit(1, 300, 200)];
    l.update(u, t, new Set(), null, view(0)); expect(l.mesh.visible).toBe(true);
    l.update(u, null, new Set(), null, view(16)); expect([l.mesh.visible, l.mesh.count, l.shown()]).toEqual([false, 0, []]);
  });
});
