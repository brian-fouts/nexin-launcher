// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NGINX_VERSIONS, SPRITE_VER, nginxVersions, spriteJsonUrl } from "./spriteVersion";

const src = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8") as string;

describe("sprite atlas JSONs at versioned URLs (live check 2026-12-14: items.json stale for an hour)", () => {
  it("versions /sprites/....json once, with or without an origin", () => {
    expect(spriteJsonUrl("/sprites/chonk-sticks/items.json", "0123abcdef45")).toBe("/sprites/_v/0123abcdef45/chonk-sticks/items.json");
    expect(spriteJsonUrl("/sprites/castle/shop.json", "0123abcdef45")).toBe("/sprites/_v/0123abcdef45/castle/shop.json");
    expect(spriteJsonUrl("https://arcade.loki-console.com/sprites/a/b.json", "0123abcdef45")).toBe("https://arcade.loki-console.com/sprites/_v/0123abcdef45/a/b.json");
    const once = spriteJsonUrl("/sprites/chonk-sticks/items.json", "0123abcdef45");
    expect(spriteJsonUrl(once, "0123abcdef45")).toBe(once); // idempotent
  });
  it("leaves images, other paths, and everything without a version (dev server, tests) alone", () => {
    for (const u of ["/sprites/chonk-sticks/items-bd2dce37.png", "/sprites/chonk-sticks/mine.webp", "/art/x.json", "/foo/sprites/a.json", "data:application/json,{}"]) {
      expect(spriteJsonUrl(u, "0123abcdef45")).toBe(u);
    }
    expect(spriteJsonUrl("/sprites/chonk-sticks/items.json", "")).toBe("/sprites/chonk-sticks/items.json");
    expect(SPRITE_VER).toBe("");
  });
  it("every sprite JSON fetch goes through it; the atlas image stays relative to the plain path", () => {
    const shop = src("./games/shop.ts");
    expect(shop).toMatch(/fetch\(spriteJsonUrl\(url\)/);
    expect(shop.match(/await atlasFetch\(url\)/g)?.length).toBe(2);
    expect(shop).not.toMatch(/fetch\(url/);
    expect(shop.match(/atlasImageUrl\(url, a\.image\)/g)?.length).toBe(2); // the hashed PNG at its plain (preloaded) path
    expect(src("./games/chonkItemsPreview.ts")).toMatch(/fetch\(spriteJsonUrl\("\/sprites\/chonk-sticks\/items\.json"\)\)/);
  });
  it("the version is a content hash of the sprite JSONs, defined only in builds; preload.json lists versioned paths", () => {
    const v = src("../vite.config.ts");
    expect(v).toMatch(/walk\(resolve\(__dirname, "public\/sprites"\)\)/);
    expect(v).toMatch(/e\.name\.endsWith\("\.json"\)\) \{ h\.update\(relative\(__dirname, p\)\); h\.update\("\\0"\); h\.update\(readFileSync\(p\)\)/);
    expect(v).toMatch(/__SPRITE_VER__: JSON\.stringify\(spriteVersion\(\)\)/);
    expect(v).toMatch(/spriteJsonUrl\(artUrl\("\/" \+ f\.path, ver\), sv\)/);
  });
  it("nginx serves /sprites/_v/<hash>/x.json as the file with a year's cache, before the hour-cached sprites location", () => {
    const n = src("../nginx.conf");
    const v = n.indexOf("location ~ ^/sprites/_v/(?<sprite_hash>[0-9a-f]+)/(?<sprite_path>.*\\.json)$ {");
    expect(v).toBeGreaterThan(0);
    const block = n.slice(v, n.indexOf("\n    }\n", v));
    expect(block).toContain("try_files /sprites/$sprite_path =404;");
    expect(block).toContain("if ($sprite_hash != $sprite_ver) { return 404; }"); // only this build's hash
    expect(block).toContain('add_header Cache-Control "public, max-age=31536000, immutable";');
    expect(v).toBeLessThan(n.indexOf("location ~ ^/(models|sfx|textures|sprites|cards|chips|images|img)/ {"));
  });
  it("the build writes its real versions for nginx, the Dockerfile installs them where nginx.conf includes them", () => {
    expect(nginxVersions("0123abcdef45", "fedcba987654")).toBe('set $art_ver "0123abcdef45";\nset $sprite_ver "fedcba987654";\n');
    expect(() => nginxVersions('x"; return 200; #', "ab")).toThrow(); // only hex ever reaches nginx
    const n = src("../nginx.conf"), d = src("../Dockerfile");
    expect(n).toContain("include /etc/nginx/nexin-versions*.conf;");
    expect(n.indexOf('set $art_ver "";')).toBeLessThan(n.indexOf("include /etc/nginx/nexin-versions*.conf;"));
    expect(d).toContain(`mv dist/${NGINX_VERSIONS} /app/nginx-versions.conf`);
    expect(d).toContain("COPY --from=build /app/nginx-versions.conf /etc/nginx/nexin-versions.conf");
  });
});
