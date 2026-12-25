// Bottom-panel message log review shots (docs/art/arcade-hud.md "Bottom-panel message log + CTF layout", plan
// docs/feedback-2026-12-17.md step 2): the real shared Hud (hud.ts + hud.css) with Chonk's and Ice's tile sets, board,
// status and log lines, at a 1280x720 or 1920x1080 window under the site header. log=0: the before shot (no log).
// hover=1: a tile hovered (its details over the left column). The play area is a plain field: this reviews the HUD.
// Run: node save.mjs <out dir> (starts the dev server and a muted headless Chrome under scripts/harness.sh).
import { Hud } from "../../src/games/hud";
import { SITE_HEADER_H } from "../../src/games/chonkFitLogic";
import { CHONK_GRID, CHONK_STOP_AT, tileLabel } from "../../src/games/chonkInventoryLogic";

const q = new URLSearchParams(location.search);
const scene = q.get("scene") ?? "chonk", size = Number(q.get("size") ?? 720), log = q.get("log") !== "0", hover = q.get("hover") === "1";
const winW = size === 1080 ? 1920 : 1280, winH = size === 1080 ? 1080 : 720;
const wrap = document.getElementById("wrap")!;
wrap.style.width = `${winW}px`; wrap.style.height = `${winH - SITE_HEADER_H}px`;
const canvas = document.getElementById("game") as HTMLCanvasElement;
const c: any = { canvas, g2: canvas.getContext("2d"), hud: document.getElementById("hud")!, send: () => {}, meId: "me", role: "player", toast: () => {} };
const names = ["Ann", "Bartholomew12", "Cy", "Dorotheaxxxx", "Ed", "Flo", "Gus", "Hildegardexx", "Ivo", "Jo"];

if (scene === "chonk") {
  const hud = new Hud(c, { game: "review-chonk", log, onStop: () => {}, stopKey: "r", ...(log ? { grid: CHONK_GRID, stopAt: CHONK_STOP_AT } : {}) });
  const T = (key: string, hot: string, label: string, icon: string) => ({ key, hot, label, icon, desc: `${label || "Empty slot"}: what it does, in a sentence or two.`, onClick: () => {} });
  const slots = [T("s1", "Q", "Bouncy hook", "🏀"), T("s2", "E", "Wall", "🧱"), T("s3", "R", "Healing totem", "🗿"),
    T("s4", "F", "Land mines", "💣"), T("s5", "G", tileLabel("Grappling hook"), "🪝"), T("s6", "C", "Empty", "C")];
  const shopT = T("shop", "U", "Shop", "⚒");
  hud.setTiles(log ? [T("hook", "Space", "Hook", "🪝"), ...slots.slice(0, 3), shopT, ...slots.slice(3), { ...T("blank", "", "", ""), blank: true }]
    : [T("hook", "Space", "Hook", "🪝"), ...slots, shopT]);
  hud.bar.tileEl("s6")?.classList.add("empty");
  hud.resources([{ key: "score", icon: "🏆", value: "7 : 5" }, { key: "kd", icon: "⚔", value: "3/1" }, { key: "level", icon: "★", value: 4 }]);
  hud.goal("15", "First to");
  hud.board(names.map((n, i) => ({ name: n, color: i % 2 ? "#4dabf7" : "#ff6b6b", score: `${9 - i}/${i}`, me: i === 0 })));
  hud.select({ title: "Ann (down)", respawn: "4.0 s", banner: "U: shop while you wait", rows: [["Bank", "Left"], ["Kills / deaths", "3/1"]],
    hint: "right-click: walk · shift queues · R stops · U shop at your stall" });
  if (log) {
    hud.log("Ann BULLSEYED Bartholomew1…!", "good");
    hud.log("Cy grabbed speed");
    hud.log("Dorotheaxxxx HEADSHOT Ed");
    hud.log("You chomped Flo! Chonk level up", "good");
  }
  setTimeout(() => {
    if (log) hud.log("Bartholomew1… killed Ann with hook", "warn");
    if (hover) (hud.bar.tileEl("s2") as any).onpointerenter();
    hud.fit();
  }, 1100);
} else {
  const hud = new Hud(c, { game: "review-ice", log, camera: "follow", onStop: () => {} });
  hud.setTiles([{ key: "boost", hot: "Space", label: "Boost", icon: "»", desc: "a burst of speed on ice", onClick: () => {} }]);
  hud.resources([{ key: "level", icon: "🗺", value: "3/9 Mirror Lake" }, { key: "continues", icon: "❤", value: "3" },
    { key: "score", icon: "★", value: 240 }, { key: "time", icon: "⏱", value: "12s" }]);
  hud.board(names.slice(0, 8).map((n, i) => ({ name: n, color: ["#ff6b6b", "#4dabf7", "#69db7c", "#ffd43b"][i % 4], score: `✖${i} · 🤝${8 - i}`, me: i === 0 })));
  hud.select({ title: "Ann", rows: [["Falls", "1"], ["Saves", "2"]], hint: "click to walk · shift+click queues" });
  hud.hint("Grab the ⛸️ skates: you can't steer on mirror or fast ice without them");
  if (log) {
    hud.log("Level 3: Mirror Lake");
    hud.log("Mirror ice: left and right swap", "teach");
    hud.log("until you leave the purple ice", "teach");
    hud.log("Cy put on skates", "good");
  }
  setTimeout(() => {
    if (log) hud.log("Ann slid into the water", "warn");
    if (hover) (hud.bar.tileEl("boost") as any).onpointerenter();
    hud.fit();
  }, 1100);
}
setTimeout(() => { (window as any).__review = { ok: true, panelH: 194 }; }, 1500);
