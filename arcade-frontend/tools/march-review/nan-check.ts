// Scans one kind's baked VAT (positions) per clip row block for NaN / Inf / huge values. Usage: vite-node nan-check.ts kind
import { serveArt } from "./node-art";
import { VatHorde } from "../../src/games/castleVat";
import { CASTLE_ROSTER } from "../../src/games/castleUnitsLogic";
import { modelUrl } from "../../src/td/render/horde";
import { DataUtils } from "three";

serveArt(new URL("./.out/art", import.meta.url).pathname);
const kind = process.argv[2] ?? "archer";
const h = new VatHorde(kind, 8, CASTLE_ROSTER);
await h.load("http://x" + modelUrl(CASTLE_ROSTER[kind].model));
const b = (h as any).baked;
const img = b.pos.image, data = img.data as Uint16Array, W = img.width, H = img.height;
console.log("tex", W, H, "clips", JSON.stringify(b.clips ?? b.layout));
const rows = H, bad: Record<number, number> = {}, max: Record<number, number> = {};
for (let y = 0; y < rows; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
  const v = DataUtils.fromHalfFloat(data[(y * W + x) * 4 + c]);
  if (!Number.isFinite(v)) bad[y] = (bad[y] ?? 0) + 1; else max[y] = Math.max(max[y] ?? 0, Math.abs(v));
}
console.log("bad rows", JSON.stringify(bad).slice(0, 300));
const mx = Object.values(max); console.log("max abs", Math.max(...mx), "rows", rows);
for (const k of Object.keys(b)) if (typeof b[k] === "number" || Array.isArray(b[k])) console.log(k, JSON.stringify(b[k]).slice(0, 200));
