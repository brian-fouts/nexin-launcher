// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ActorPool, DyeCache, type Pooled } from "./fangActors";
import { color } from "../util";

/** A stand-in for the fang-hero template: one mesh whose material carries the dye rect's name. */
function template() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: "fang-hero" })));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: "boots" })));
  return g;
}

describe("fang actors (cto R4 / A1 / A2)", () => {
  it("over 300 frames a vampire going in and out of sight makes no new actors or materials after its first entry", () => {
    const tpl = template();
    const pool = new ActorPool<Pooled & { dye: string }>();
    const dyes = new DyeCache();
    let clones = 0;
    const make = (dye: string) => () => {
      clones++;
      const root = tpl.clone();
      if (dye) dyes.apply(root, dye);
      return { root, seen: 0, dye };
    };
    const heroes = [1, 2, 3, 4], villagers = [10, 11, 12], vampire = 20;
    let afterFirst = { clones: -1, mats: -1 };
    let casterChanges = 0;
    for (let f = 1; f <= 300; f++) {
      const units = [...heroes, ...villagers];
      const inSight = Math.floor(f / 17) % 2 === 1; // in and out every 17 frames
      if (inSight) units.push(vampire);
      for (const uid of units) {
        const dye = uid < 10 ? color(uid - 1) : uid < 20 ? "#7d6a4a" : "";
        const a = pool.get(uid, make(dye))!;
        if (pool.show(a, f)) casterChanges++;
        if (uid === vampire) expect(a.root.visible).toBe(true);
      }
      if (pool.sweep(f)) casterChanges++;
      if (!inSight && pool.all.has(vampire)) expect(pool.all.get(vampire)!.root.visible).toBe(false);
      if (inSight && afterFirst.clones < 0) afterFirst = { clones, mats: dyes.materials().length };
    }
    expect(clones).toBe(8);
    expect(pool.made).toBe(8);
    expect(clones).toBe(afterFirst.clones);
    expect(dyes.materials().length).toBe(afterFirst.mats);
    expect(dyes.materials().length).toBe(5); // 4 seat colours + the villagers' dye, one dyed material each
    expect(casterChanges).toBeGreaterThan(10); // each exit / return is a shadow caster change
  });

  it("actors of one colour share one dyed material", () => {
    const tpl = template(), dyes = new DyeCache();
    const a = tpl.clone(), b = tpl.clone();
    dyes.apply(a, "#7d6a4a");
    dyes.apply(b, "#7d6a4a");
    const mat = (r: THREE.Object3D) => (r.children[0] as THREE.Mesh).material;
    expect(mat(a)).toBe(mat(b));
    expect(mat(a)).not.toBe(mat(tpl));
    expect((a.children[1] as THREE.Mesh).material).toBe((tpl.children[1] as THREE.Mesh).material); // undyed parts untouched
  });

  it("the scene's frame loop allocates no three objects and never re-clones (source check)", () => {
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string;
    const draw = src.slice(src.indexOf("  draw(now: number"), src.indexOf("  /** renderer.info of the last frame"));
    expect(draw.length).toBeGreaterThan(200);
    expect(draw).not.toMatch(/new THREE\.(Vector[234]|Color|Matrix4|Quaternion)\(/);
    expect(draw).not.toMatch(/SkeletonUtils\.clone|\.dispose\(\)\s*;\s*this\.actors\.delete/);
  });

  it("the creatures' and the wall shake's frame paths allocate no three objects (source check, cto RV4)", () => {
    const beasts = readFileSync(new URL("./fangBeastView.ts", import.meta.url), "utf8") as string;
    const update = beasts.slice(beasts.indexOf("  update(units"), beasts.indexOf("  private make("));
    expect(update.length).toBeGreaterThan(200);
    expect(update).not.toMatch(/new THREE\.|\.clone\(\)/);
    const bld = readFileSync(new URL("./fangBuildings.ts", import.meta.url), "utf8") as string;
    const shake = bld.slice(bld.indexOf("for (const [bid, at] of this.shaking)"), bld.indexOf("for (const bid of this.ringing)"));
    expect(shake.length).toBeGreaterThan(100);
    expect(shake).not.toMatch(/new THREE\./);
  });
});
