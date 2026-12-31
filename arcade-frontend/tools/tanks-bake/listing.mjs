#!/usr/bin/env node
// The launcher's picture of Nexin Tanks: two tanks beside lava, seen through the game's camera, drawn by the game's own code.
// node arcade-frontend/tools/tanks-bake/listing.mjs OUT.png   (then to 256 x 256 WebP with Pillow: see listing/CREDITS.txt)
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: nothing outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "3m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import fs from "node:fs";
import { chrome, devServer } from "../../../scripts/skimmer-hitch.mjs";
const dev = await devServer(), c = chrome(); let code = 0;
try {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" }), { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => c.send(m, p, sessionId); await s("Page.enable"); await s("Emulation.setDeviceMetricsOverride", { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
  await s("Page.navigate", { url: `${dev.url}/src/games/tanksMap.json` }); await new Promise((r) => setTimeout(r, 2500));
  const r = await s("Runtime.evaluate", { awaitPromise: true, expression: `(async () => {
    const G = await import("/src/art/tanksGround.ts"), A = await import("/src/art/tanksArt.ts"), D = await import("/src/games/tanksDrive.ts"), M = await import("/src/games/tanksMap.json");
    document.documentElement.innerHTML = '<body style="margin:0"><canvas id=c width=512 height=512></canvas>';
    const ground = await G.TanksGround.load(new D.TankMap(M.default)), data = await A.loadJson("tanks.json"), pics = new Map();
    for (const [n, d] of Object.entries(data)) { pics.set(n, await A.loadImage(d.file)); if (d.paint) pics.set(n + "-paint", await A.loadImage(d.paint)); }
    const art = new A.TanksArt(data, pics), g = c.getContext("2d"), z = 64, x0 = 481, y0 = 159, ox = Math.round(x0 * z), oy = Math.round(y0 * z);
    while (!ground.draw(g, ox, oy, 512, 512, z, 1)) await new Promise((r) => setTimeout(r, 4));
    g.setTransform(z, 0, 0, z, -ox, -oy); const tank = (x, y, a, team, gun) => art.tank(g, { x: x0 + x, y: y0 + y, a, turret: a, team, left: 0, right: 0, speed: 0, gun, lean: 0 });
    const a = -0.72; tank(2.3, 5.6, a, 1, 0.06); tank(6.0, 2.1, 2.2, 0, 0); art.put(g, "fx-muzzle", 0, x0 + 2.3 + Math.cos(a) * 1.3, y0 + 5.6 + Math.sin(a) * 1.3, a); art.put(g, "fx-hit", 2, x0 + 5.35, y0 + 2.85, 0);
  })()` });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
  fs.writeFileSync(process.argv[2], Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64"));
} catch (e) { console.error(e); code = 1; } finally { await c.close(); dev.close(); }
process.exit(code);
