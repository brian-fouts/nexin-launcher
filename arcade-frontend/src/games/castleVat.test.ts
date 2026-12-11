import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SHRIEK, bakeVat } from "./castleVat";
import { VAT_FPS } from "./castleVatLogic";

// The Harpy's shriek (docs/art/castle-squabble.md step 9) is a fourth clip in her VAT: row SHRIEK, after move, attack, die.
describe("the VAT bakes a flier's shriek at row SHRIEK", () => {
  const model = () => {
    const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    m.name = "body"; g.add(m);
    return g;
  };
  const rise = (name: string, d: number, y: number) => new THREE.AnimationClip(name, d, [new THREE.VectorKeyframeTrack("body.position", [0, d], [0, 0, 0, 0, y, 0])]);
  it("four clips: the shriek's rows follow the death's, 1.2 s at VAT_FPS, and carry its own poses", () => {
    const clips = [rise("fly", 2.63, 0), rise("attack", 1.2, 0), rise("die", 2, 0), rise("shriek", 1.2, 1)];
    const b = bakeVat(model(), clips, 1, [true, true, false, true], 4096);
    expect(SHRIEK).toBe(3);
    expect(b.clips).toHaveLength(4);
    const s = b.clips[SHRIEK];
    expect(s.duration).toBeCloseTo(1.2);
    expect(s.frames).toBe(Math.round(1.2 * VAT_FPS));
    expect(s.start).toBe(b.clips[2].start + b.clips[2].frames + 1);
    // halfway through the shriek the box has risen 0.5 (half floats): its rows are the shriek's, not a stand-in's
    const data = b.pos.image.data as Uint16Array;
    const y = (row: number, v = 0) => THREE.DataUtils.fromHalfFloat(data[((row * b.rowsPerFrame + Math.floor(v / b.width)) * b.width + (v % b.width)) * 4 + 1]);
    expect(y(s.start + Math.round(s.frames / 2)) - y(b.clips[2].start), "risen halfway (its own poses, not a stand-in)").toBeCloseTo(0.5, 2);
  });
});
