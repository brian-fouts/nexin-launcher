// Loads each kind's VatHorde as the game does (bake included) under Node and prints its VAT bytes and load time; any
// error is printed. Usage (arcade-frontend container): npx vite-node tools/march-review/vat-check.ts [kinds]
import { serveArt } from "./node-art";
import { VatHorde } from "../../src/games/castleVat";
import { CASTLE_ROSTER } from "../../src/games/castleUnitsLogic";
import { modelUrl } from "../../src/td/render/horde";

serveArt(new URL("./.out/art", import.meta.url).pathname);
for (const kind of (process.argv[2] ?? Object.keys(CASTLE_ROSTER).filter((k) => k !== "catapult").join(",")).split(",")) {
  const h = new VatHorde(kind, 64, CASTLE_ROSTER);
  const t0 = performance.now();
  try {
    await h.load("http://x" + modelUrl(CASTLE_ROSTER[kind].model));
    console.log(`${kind}: VAT ${(h.bytes / 1048576).toFixed(2)} MB, march ${(h as any).hasMarch}, gaits ${JSON.stringify(h.gaits)}, ${(performance.now() - t0).toFixed(0)} ms`);
  } catch (e) { console.log(`${kind}: ERROR ${(e as Error).stack}`); }
}
