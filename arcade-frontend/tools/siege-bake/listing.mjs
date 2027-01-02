#!/usr/bin/env node
// The launcher's picture of Nexin Siege: a soldier runs off with the flag under fire, drawn by the game's own scene, closer than in a match.
// node arcade-frontend/tools/siege-bake/listing.mjs OUT.png   (then cwebp -resize 256 256: see matchmaker-frontend listing/CREDITS.txt)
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
  await s("Page.navigate", { url: `${dev.url}/siege/cinder-basin.json` }); await new Promise((r) => setTimeout(r, 2500));
  const r = await s("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `(async () => {
    const { SiegeScene, loadSiegeArt } = await import("/src/art/siegeScene.ts"), T = await import("/@id/three");
    const map = await (await fetch("/siege/cinder-basin.json")).json(), S = new SiegeScene(map, await loadSiegeArt()), r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.setSize(1024, 1024, false); S.warm(r);
    const [x, y] = AT, me = { a: 2.5, v: 5.5 }, foe = { a: 0.35, x: -2.85, y: -1.35 };
    for (let i = 0; i < 64; i++) {
      const t = (i - 63) / 60;
      S.soldier("me", { x: x + 0.15 + Math.cos(me.a) * me.v * t, y: y + 0.9 + Math.sin(me.a) * me.v * t, vx: Math.cos(me.a) * me.v, vy: Math.sin(me.a) * me.v, a: me.a + 0.75, enemy: false, firing: true, carries: 1 });
      S.soldier("foe", { x: x + foe.x + 1.1, y: y + foe.y + 0.2, vx: 0, vy: 0, a: foe.a, enemy: true, firing: true });
      S.flag(1, { state: "carried", x, y, by: "me" }); S.look(x + 0.1, y - 0.25, 1024, 1024, PX);
      if (i === 62) { S.fired("foe"); S.fired("me"); }
      if (i === 63) { S.bullet(x - 0.7, y - 0.55, Math.cos(foe.a), Math.sin(foe.a), 2); S.bullet(x - 0.75, y + 0.35, Math.cos(me.a + 0.75), Math.sin(me.a + 0.75), 2); }
      S.update(1 / 60);
    }
    S.render(r); return r.domElement.toDataURL("image/png");
  })()`.replace("AT", process.argv[3] ?? "[50, 57]").replace("PX", process.argv[4] ?? "190") });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
  fs.writeFileSync(process.argv[2], Buffer.from(r.result.value.split(",")[1], "base64"));
} catch (e) { console.error(e); code = 1; } finally { await c.close(); dev.close(); }
process.exit(code);
