// Players of other games never download Nexin Siege's art (coordinator, plan step 3).
import { beforeAll, describe, expect, it } from "vitest";
import { FILES } from "../audio";
import { manifest } from "../preloadManifest";
import { isSiegeFile } from "./siegeFiles";

let fs: any;
beforeAll(async () => {
  // @ts-ignore: a Node builtin (vitest runs in Node)
  fs = await import("node:fs");
});
const root = new URL("../../", import.meta.url);
const walk = (dir: string): string[] => (fs.readdirSync(new URL(dir, root), { withFileTypes: true }) as { name: string; isDirectory(): boolean }[]).flatMap((e) => (e.isDirectory() ? walk(`${dir}${e.name}/`) : [dir + e.name]));

describe("Nexin Siege's files", () => {
  it("are told from every other game's, with and without the art version", () => {
    for (const p of ["art/siege/soldier.glb", "/art/_v/abc123/siege/soldier-mask.png", "art-textures/siege/floor.webp", "art-textures/_v/abc/siege/steel-n.webp", "models/siege/arms.glb", "siege/cinder-basin.json", "sfx/ns_rifle1.mp3", "assets/siege-BxY_12.js", "assets/siegeDig-Ab_1.js"]) expect(isSiegeFile(p), p).toBe(true);
    for (const p of ["models/castle/siege-catapult.glb", "sfx/neb_siege.mp3", "art/characters/game/gunner.glb", "art-textures/ice/a.webp", "assets/index-abc.js", "art-textures/flintlock/siege/a.png"]) expect(isSiegeFile(p), p).toBe(false);
  });
  it("are out of the list every player downloads ahead: that list holds all else in public/", () => {
    const all = walk("public/").map((p) => ({ path: p.slice("public/".length), bytes: 1 })), mine = all.filter((f) => isSiegeFile(f.path)), listed = manifest(all.filter((f) => !isSiegeFile(f.path))).files;
    expect(mine.length).toBeGreaterThan(7); expect(listed.length).toBeGreaterThan(50);
    expect(listed.filter((f) => /\/siege\//.test(f.url))).toEqual([]);
    const config = fs.readFileSync(new URL("vite.config.ts", root), "utf8") as string;
    expect(config).toMatch(/files\.filter\(\(f\) => !isSiegeFile\(f\.path\)\)\.map/); // what writes preload.json
    expect(FILES.filter((n) => n.startsWith("ns_"))).toEqual([]); // the clips every game loads at the first click
  });
  it("are asked for only by Nexin Siege's own modules, and those come in only when a match opens", () => {
    for (const p of walk("src/")) {
      const name = p.split("/").pop()!;
      if (!/\.ts$/.test(name) || /^siege/.test(name) || /\.test\.ts$/.test(name)) continue;
      const t = fs.readFileSync(new URL(p, root), "utf8") as string;
      expect(/["'`]\/(art|art-textures|models)\/siege\//.test(t), `${p} names a siege file`).toBe(false);
      expect(/^\s*import\s+(?!type\b)[^;]*?from\s+["'][^"']*\/siege(Scene|Dig|HuntSounds|Crowd|Soldier|Kit|KitFlag|MapArt|ArtShots|Sounds)\b/m.test(t), `${p} must use await import() for siege art`).toBe(false);
    }
  });
});
