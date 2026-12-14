// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// L4 (step 5 review: first frame with 12 Gunners 52.6 ms): the Gunner programs are compiled and their geometry uploaded
// inside the load gate. FlintScene needs WebGL, so this checks the wiring in its source.
const src = readFileSync(new URL("./flintlockScene.ts", import.meta.url), "utf8") as string;

describe("Gunner warm-up inside the load gate", () => {
  it("the art only counts as ready after warmGunners (compile + one hidden draw, warm-up Gunners disposed)", () => {
    expect(src).toContain("loadGunnerArt().then((art) => this.warmGunners(art)).then(() => { if (!this.dead) this.artState = \"ready\"; })");
    const body = src.slice(src.indexOf("private async warmGunners"), src.indexOf("private async warmGunners") + 1500);
    expect(body).toMatch(/compileAsync\(this\.scene, this\.camera\)/);
    expect(body).toMatch(/r\.render\(this\.scene, this\.camera\)/);
    expect(body).toMatch(/art\.mats\[t\]\[1\]/); // the shield-sheen programs too
    expect(body).toMatch(/ws\.forEach\(\(w\) => w\.dispose\(\)\)/);
  });
  it("the arena's buffers are uploaded with one hidden draw before the gate opens", () => {
    expect(src).toMatch(/this\.renderer\.render\(this\.scene, this\.camera\); \/\/ L4: uploads the arena's buffers[^\n]*\n\s*this\.props\.warm\(false\);\n\s*this\.grace\.begin\(\); this\.grace\.end\(\);[^\n]*\n\s*this\.arenaState = "ready";/);
  });
});
