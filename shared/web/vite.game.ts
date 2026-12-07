// The Vite config every game frontend uses (its vite.config.ts calls gameConfig). Each game is its own app; this only
// wires in the shared code and files (shared/README.md):
//   - `@shared/...` imports resolve to shared/web/src (also in tsconfig "paths")
//   - three / procedural-animals always come from the game's own node_modules, also when a shared file imports them
//   - only the shared public folders the game names are served (dev) and copied into dist (build)
//   - dist/preload.json lists the built files (src/preloadManifest.ts) so the matchmaker can preload them
// No runtime package imports here (only `import type`): this file sits outside the game's folder, so a bare import
// would be resolved from shared/web, which has no node_modules in a game's Docker build. The game's vite.config.ts
// wraps the result in its own defineConfig.
import type { Plugin } from "vite";
import { cpSync, createReadStream, existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";
import { manifest, type BuiltFile } from "./src/preloadManifest";
import { polarCoat } from "./src/build/polarCoat";

export const SHARED_WEB = __dirname;
const PUBLIC = join(SHARED_WEB, "public");

export interface GameConfig {
  slug: string;
  port: number; // dev server port (5301-5307 for the seven games)
  assets: string[]; // folders under shared/web/public this game uses, e.g. ["sfx", "art-textures/ice"]
  polarCoat?: boolean; // the ice monsters' polar bear coat (procedural-animals build plugin)
}

const MIME: Record<string, string> = { ".mp3": "audio/mpeg", ".glb": "model/gltf-binary", ".png": "image/png",
  ".jpg": "image/jpeg", ".txt": "text/plain", ".md": "text/markdown" };

/** The shared folders under / in dev; in the build, copy them into dist and then write dist/preload.json. */
export function sharedFiles(assets: string[]): Plugin {
  let out = "dist";
  let build = false;
  return {
    name: "shared-files",
    // (vitest runs vite as a dev server and still calls closeBundle when it stops: copy only in a real build)
    configResolved(c) { out = resolve(c.root, c.build.outDir); build = c.command === "build"; },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url || "").split("?")[0]);
        if (!assets.some((a) => path.startsWith(`/${a}/`))) return next();
        const file = join(PUBLIC, path);
        if (!file.startsWith(PUBLIC + sep) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader("Content-Type", MIME[extname(file)] || "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      if (!build) return;
      for (const a of assets) cpSync(join(PUBLIC, a), join(out, a), { recursive: true });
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

export function gameConfig(root: string, g: GameConfig) {
  const backend = process.env.BACKEND_URL || "http://localhost:8030";
  const coat = g.polarCoat ? [polarCoat()] : [];
  return {
    root,
    plugins: [sharedFiles(g.assets), ...coat],
    // the ice games' monsters come from procedural-animals, which builds in module workers it creates itself
    worker: { format: "es", plugins: () => (g.polarCoat ? [polarCoat()] : []) },
    resolve: {
      alias: { "@shared": join(SHARED_WEB, "src") },
      dedupe: ["three", "procedural-animals"],
    },
    build: { target: "es2022" },
    optimizeDeps: { exclude: ["procedural-animals"] },
    server: {
      host: "0.0.0.0",
      port: g.port,
      allowedHosts: true,
      fs: { allow: [root, SHARED_WEB] },
      proxy: {
        "/api": { target: backend, changeOrigin: true },
        "/ws": { target: backend, ws: true },
      },
    },
    test: { environment: "node" as const, include: ["src/**/*.test.ts"] },
  };
}
