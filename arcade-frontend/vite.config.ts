import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { manifest, type BuiltFile } from "./src/preloadManifest";
import { polarCoat } from "./src/build/polarCoat";
import { artUrl } from "./src/artVersion";
import { isSiegeFile } from "./src/art/siegeFiles";
import { NGINX_VERSIONS, nginxVersions, spriteJsonUrl } from "./src/spriteVersion";

/** The art version (src/artVersion.ts): a hash of every file under public/art (the private art image, copied in by
 *  the Dockerfile before the build) and public/art-textures, paths and contents. Changes whenever any art changes. */
let artVer: string | null = null;
function artVersion(): string {
  if (artVer !== null) return artVer;
  const h = createHash("sha256");
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else { h.update(relative(__dirname, p)); h.update("\0"); h.update(readFileSync(p)); }
    }
  };
  walk(resolve(__dirname, "public/art"));
  walk(resolve(__dirname, "public/art-textures"));
  return (artVer = h.digest("hex").slice(0, 12));
}

/** The sprite JSON version (src/spriteVersion.ts): a hash of every .json under public/sprites, paths and contents. An
 *  atlas JSON names its content-hashed image, so a re-baked atlas changes it. */
let spriteVer: string | null = null;
function spriteVersion(): string {
  if (spriteVer !== null) return spriteVer;
  const h = createHash("sha256");
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".json")) { h.update(relative(__dirname, p)); h.update("\0"); h.update(readFileSync(p)); }
    }
  };
  walk(resolve(__dirname, "public/sprites"));
  return (spriteVer = h.digest("hex").slice(0, 12));
}

// Writes dist/preload.json (src/preloadManifest.ts) so the matchmaker can preload this game's files.
function preloadManifestPlugin(): Plugin {
  let out = "dist";
  return {
    name: "preload-manifest",
    apply: "build",
    configResolved(c) { out = resolve(c.root, c.build.outDir); },
    closeBundle() {
      const files: BuiltFile[] = [];
      const walk = (dir: string) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const p = join(dir, e.name);
          if (e.isDirectory()) walk(p);
          else files.push({ path: relative(out, p).split(sep).join("/"), bytes: statSync(p).size });
        }
      };
      walk(out);
      // art files are requested at their versioned URL (src/artVersion.ts), so that's what the matchmaker preloads
      const ver = artVersion();
      const sv = spriteVersion();
      const versioned = files.filter((f) => !isSiegeFile(f.path)).map((f) => ({ ...f, path: spriteJsonUrl(artUrl("/" + f.path, ver), sv).slice(1) }));
      writeFileSync(join(out, "preload.json"), JSON.stringify(manifest(versioned)));
      // nginx accepts only this build's versions under /art/_v/ and /sprites/_v/ (any other hash: 404 no-store), so an
      // old or made-up hash is never cached for a year as the current file. The Dockerfile moves it out of the site.
      writeFileSync(join(out, NGINX_VERSIONS), nginxVersions(ver, sv));
    },
  };
}

export default defineConfig(({ command }) => ({
  // the art version only in builds; the dev server serves /art/ unversioned (src/artVersion.ts)
  define: command === "build" ? { __ART_VER__: JSON.stringify(artVersion()), __SPRITE_VER__: JSON.stringify(spriteVersion()) } : {},
  plugins: [preloadManifestPlugin(), polarCoat()],
  // the ice games' monsters come from procedural-animals, which builds in module workers it creates itself
  worker: { format: "es", plugins: () => [polarCoat()] },
  build: { target: "es2022" },
  optimizeDeps: { exclude: ["procedural-animals"] },
  server: {
    host: "0.0.0.0",
    port: 5300,
    allowedHosts: true,
    proxy: {
      "/api": { target: process.env.ARCADE_BACKEND_URL || "http://localhost:8030", changeOrigin: true },
      "/ws": { target: process.env.ARCADE_BACKEND_URL || "http://localhost:8030", ws: true },
    },
  },
  // css: hud.css is processed (not blanked) so its tests can read it with ?raw
  test: { environment: "node", include: ["src/**/*.test.ts"], setupFiles: ["src/perfScale.ts", "src/simTests.ts"], css: { include: [/hud\.css/] } },
}));
