// Starts the dev server, opens each scenario in headless Chrome (muted) at the given sizes, saves a PNG and the
// HUD measurements (bar heights, scrollWidth vs clientWidth). Usage: node tools/hud-shots/shoot.mjs [outDir]
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const out = process.argv[2] ?? "/tmp/holdem-hud-shots";
mkdirSync(out, { recursive: true });
const port = 5199;
const vite = spawn("npx", ["vite", "--port", String(port), "--strictPort"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 4000));
const shots = (process.env.SHOTS ?? "myturn,offturn,queuedRaise,clearedWithEmote,nine").split(",");
const sizes = (process.env.SIZES ?? "1280x720,1200x720,1024x720").split(",").map((x) => x.split("x").map(Number));
const results = []; // each entry reports its real viewport (vw x vh): check it is the asked size
try {
  for (const [w, h] of sizes) for (const s of shots) {
    const url = `http://localhost:${port}/tools/hud-shots/index.html?ticket=x&shot=${s}`;
    const base = ["--headless=new", "--mute-audio", "--hide-scrollbars", `--window-size=${w},${h}`, "--virtual-time-budget=2500",
      "--disable-gpu", `--user-data-dir=${out}/profile`];
    // Chrome may exit non-zero on teardown after writing its output: only the output counts
    spawnSync(CHROME, [...base, `--screenshot=${out}/${s}-${w}x${h}.png`, url], { stdio: "ignore" });
    // --dump-dom's window includes 87 px of frame, --screenshot's doesn't: both get a w x h viewport
    const dom = spawnSync(CHROME, [...base.map((a) => (a.startsWith("--window-size") ? `--window-size=${w},${h + 87}` : a)), "--dump-dom", url], { encoding: "utf8" }).stdout ?? "";
    const m = dom.match(/<title>MEASURE (.*?)<\/title>/s);
    results.push(m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")) : { shot: s, w, error: "no measure" });
  }
} finally { vite.kill(); }
writeFileSync(`${out}/measure.json`, JSON.stringify(results, null, 1));
for (const r of results) console.log(r.shot, `${r.vw}x${r.vh}`, "top", r["header.top"]?.h, "bottom", r["footer.bottom"]?.h,
  "overflow", JSON.stringify(r.overflow), "me", JSON.stringify(r[".me"]), "msg", JSON.stringify(r.msg), "page", JSON.stringify(r.page),
  r.page && r.page.sendRight <= r.vw && r.page.scrollWidth <= r.vw && !r.overflow.filter((s) => s !== ".me").length && r[".me"]?.h <= 20 && r["header.top"]?.h === 52 ? "OK" : "FAIL");
