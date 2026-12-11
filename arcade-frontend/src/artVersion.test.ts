// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ART_VER, artUrl } from "./artVersion";
import { arenaFetchUrls, arenaTextureUrls } from "./games/flintlockArenaTextures";

const src = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8") as string;

describe("art-versioned URLs (stale CloudFront art, 2026-12-11)", () => {
  it("puts the version after /art/ and /art-textures/, once", () => {
    expect(artUrl("/art/textures/flintlock/quarry/x.jpg", "abc123")).toBe("/art/_v/abc123/textures/flintlock/quarry/x.jpg");
    expect(artUrl("/art-textures/paving/c.jpg", "abc123")).toBe("/art-textures/_v/abc123/paving/c.jpg");
    expect(artUrl("https://arcade.loki-console.com/art/a.glb", "abc123")).toBe("https://arcade.loki-console.com/art/_v/abc123/a.glb");
    expect(artUrl(artUrl("/art/a.glb", "abc123"), "abc123")).toBe("/art/_v/abc123/a.glb"); // idempotent
  });
  it("leaves every other URL alone, and everything when there is no version (dev server)", () => {
    for (const u of ["/models/castle/wall.glb", "/sfx/x.mp3", "data:image/png;base64,xx", "blob:http://a/b", "/foo/art/x.jpg", "/artwork/x"]) {
      expect(artUrl(u, "abc123")).toBe(u);
    }
    expect(artUrl("/art/a.glb", "")).toBe("/art/a.glb");
    expect(ART_VER).toBe(""); // vitest is not a build
  });
  it("Flintlock arena textures are fetched at versioned URLs", () => {
    for (const a of ["Old Fort", "Quarry"] as const) {
      const plain = arenaTextureUrls(a), got = arenaFetchUrls(a, "0123abcdef45");
      expect(got.length).toBe(plain.length);
      for (const u of got) expect(u).toMatch(/^\/(art|art-textures)\/_v\/0123abcdef45\//);
    }
    expect(src("./games/flintlockScene.ts")).toMatch(/arenaFetchUrls\(layout\.arena\)/);
    expect(src("./games/flintlockGunner.ts")).toMatch(/GUNNER_URL = \(\) => artUrl\(/);
    expect(src("./games/flintlockGunner.ts")).toMatch(/MASK_URL = \(\) => artUrl\(/);
    expect(src("./games/flintlockAssets.ts")).toMatch(/loadAsync\(artUrl\(/);
  });
  it("the version is a content hash of the art, defined only in builds; preload.json lists versioned paths", () => {
    const v = src("../vite.config.ts");
    expect(v).toMatch(/walk\(resolve\(__dirname, "public\/art"\)\)/);
    expect(v).toMatch(/walk\(resolve\(__dirname, "public\/art-textures"\)\)/);
    expect(v).toMatch(/command === "build" \? \{ __ART_VER__: JSON\.stringify\(artVersion\(\)\) \}/);
    expect(v).toMatch(/artUrl\("\/" \+ f\.path, ver\)/);
    expect(src("./main.ts")).toMatch(/DefaultLoadingManager\.setURLModifier\(\(u\) => artUrl\(u\)\)/);
  });
  it("nginx maps /art/_v/<hash>/ and /art-textures/_v/<hash>/ back to the files, before the art location", () => {
    const n = src("../nginx.conf");
    const rw = n.indexOf("rewrite ^/(art|art-textures)/_v/[0-9a-f]+/(.*)$ /$1/$2 last;");
    expect(rw).toBeGreaterThan(0);
    expect(rw).toBeLessThan(n.indexOf("location ~ ^/(models|sfx|textures|art|art-textures"));
  });
});
