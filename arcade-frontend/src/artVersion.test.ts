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
    expect(v).toMatch(/command === "build" \? \{ __ART_VER__: JSON\.stringify\(artVersion\(\)\)[,} ]/);
    expect(v).toMatch(/artUrl\("\/" \+ f\.path, ver\)/);
    expect(src("./main.ts")).toMatch(/DefaultLoadingManager\.setURLModifier\(\(u\) => artUrl\(u\)\)/);
  });
  it("nginx serves /art/_v/<hash>/ and /art-textures/_v/<hash>/ as the files, a year's cache, before the art location", () => {
    const n = src("../nginx.conf");
    const v = n.indexOf("location ~ ^/(?<art_dir>art|art-textures)/_v/(?<art_hash>[0-9a-f]+)/(?<art_path>.*)$ {");
    expect(v).toBeGreaterThan(0);
    expect(n.indexOf("try_files /$art_dir/$art_path =404;", v)).toBeGreaterThan(v);
    expect(n.indexOf("if ($art_hash != $art_ver) { return 404; }", v)).toBeGreaterThan(v); // only this build's hash
    expect(n.indexOf('add_header Cache-Control "public, max-age=31536000, immutable";', v)).toBeGreaterThan(v);
    expect(v).toBeLessThan(n.indexOf("location ~ ^/(art|art-textures)/ {"));
  });

  it("unversioned art revalidates every time (live check 90d32450: an hour's cache served the old model after a lock bump)", () => {
    const n = src("../nginx.conf");
    const a = n.indexOf("location ~ ^/(art|art-textures)/ {");
    expect(n.slice(a, n.indexOf("}", a))).toContain('add_header Cache-Control "no-cache";');
    expect(n).not.toMatch(/location ~ \^\/\([^)]*\|art\|[^)]*\)\/ \{\s*add_header Cache-Control "public, max-age=3600"/);
  });
});
