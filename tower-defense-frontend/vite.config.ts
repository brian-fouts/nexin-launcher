import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { manifest, type BuiltFile } from "./src/preloadManifest";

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
      writeFileSync(join(out, "preload.json"), JSON.stringify(manifest(files)));
    },
  };
}

export default defineConfig({
  plugins: [preloadManifestPlugin(), react()],
  server: {
    host: "0.0.0.0",
    port: 5180,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: process.env.TOWER_DEFENSE_BACKEND_URL || "http://localhost:8010",
        changeOrigin: true,
      },
      "/ws": {
        target: process.env.TOWER_DEFENSE_BACKEND_URL || "http://localhost:8010",
        ws: true,
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
