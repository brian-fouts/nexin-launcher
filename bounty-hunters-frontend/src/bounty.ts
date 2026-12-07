import { play } from "@shared/audio";
import { blendById, color, fit, fmtTime, Snapshots, type Fit } from "@shared/util";
import { arenaInput } from "@shared/input";
import { bar, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "@shared/types";

export default function bounty(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(100);
  let f: Fit | null = null;
  const fx: Fx[] = [];
  const input = c.role === "player" ? arenaInput(c.canvas, () => f, c.send, { " ": "dash", q: "cloak", e: "decoy" }, "fire") : null;

  return {
    state(g, events, _s, now) {
      snaps.push(g, now);
      const myId = g.me?.id;
      for (const e of events) {
        if (e.k === "throw") play("whoosh1|whoosh2|whoosh3", { vol: 0.35, gap: 0.05 });
        else if (e.k === "hit") {
          play("thud1|thud2", { vol: 0.6 });
          if (e.back) fx.push({ kind: "text", text: "BACKSTAB!", x: e.x, y: e.y, t0: now, life: 900, color: "#ff5a5a" });
          fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 350, color: "#ff6b6b" });
        } else if (e.k === "kill") {
          play("groan1|groan2", { vol: 0.7 });
          fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 700, color: "#ffd166" });
          const msg = e.bounty ? `💰 ${e.by} claimed the BOUNTY on ${e.v}!` : `${e.by} got ${e.v}`;
          if (e.bounty || e.kid === myId || e.vid === myId || e.streak >= 3) c.toast(msg, e.bounty ? "#ffd166" : undefined);
          if (e.bounty) play("chips1", { vol: 0.8 });
        } else if (e.k === "dash") {
          play("whoosh3", { vol: 0.4 });
          fx.push({ kind: "line", x: e.x, y: e.y, x2: e.x2, y2: e.y2, t0: now, life: 250, color: "rgba(255,255,255,.6)" });
        } else if (e.k === "cloak") { play("beam", { vol: 0.25 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 40, t0: now, life: 400, color: "#9b8cff" }); }
        else if (e.k === "decoy" || e.k === "poof") { play("bubbles", { vol: 0.35 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 30, t0: now, life: 400, color: "#ccc" }); }
        else if (e.k === "heal") { play("level", { vol: 0.4 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 35, t0: now, life: 500, color: "#3ddc84" }); }
        else if (e.k === "clink") play("anvil", { vol: 0.12, gap: 0.12 });
        else if (e.k === "block") fx.push({ kind: "text", text: "shield", x: e.x, y: e.y, t0: now, life: 600, color: "#8fd3f4" });
      }
    },
    frame(now) {
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const g2 = c.g2;
      const pair = snaps.pair(now);
      g2.fillStyle = "#151821";
      g2.fillRect(0, 0, w, h);
      if (!pair) return;
      const [a, b, t] = pair;
      const g = b;
      f = fit(w, h, g.w, g.h);
      g2.save();
      g2.translate(f.ox, f.oy);
      g2.scale(f.s, f.s);
      // floor
      g2.fillStyle = "#2b2f3d";
      g2.fillRect(0, 0, g.w, g.h);
      g2.strokeStyle = "rgba(255,255,255,.035)";
      g2.lineWidth = 1;
      for (let x = 0; x <= g.w; x += 50) { g2.beginPath(); g2.moveTo(x, 0); g2.lineTo(x, g.h); g2.stroke(); }
      for (let y = 0; y <= g.h; y += 50) { g2.beginPath(); g2.moveTo(0, y); g2.lineTo(g.w, y); g2.stroke(); }
      for (const [x, y, ww, hh] of g.walls) {
        g2.fillStyle = "#0d0f15";
        g2.fillRect(x + 6, y + 6, ww, hh);
        g2.fillStyle = "#4a4f63";
        g2.fillRect(x, y, ww, hh);
        g2.strokeStyle = "#5d6380";
        g2.strokeRect(x + 1, y + 1, ww - 2, hh - 2);
      }
      for (const [x, y] of g.orbs) {
        const p = 1 + Math.sin(now / 200) * 0.15;
        g2.fillStyle = "#3ddc84";
        g2.beginPath(); g2.arc(x, y, 11 * p, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = "#fff"; g2.fillRect(x - 2, y - 7, 4, 14); g2.fillRect(x - 7, y - 2, 14, 4);
      }
      g2.strokeStyle = "#e0e6f0";
      g2.lineWidth = 3;
      for (const [x, y] of g.daggers) { g2.beginPath(); g2.arc(x, y, 4, 0, Math.PI * 2); g2.stroke(); }
      const hunters = blendById(a.hunters, b.hunters, t, (e: any) => e.id, (e: any) => e.a, (e: any, v) => (e.a = v));
      const me = g.me;
      for (const hu of hunters) {
        const mine = hu.id === me?.id;
        g2.save();
        g2.globalAlpha = hu.cl ? (mine ? 0.45 : 0.25) : 1;
        g2.translate(hu.x, hu.y);
        g2.fillStyle = "rgba(0,0,0,.35)";
        g2.beginPath(); g2.ellipse(4, 6, 17, 12, 0, 0, Math.PI * 2); g2.fill();
        // cloak (body) + hood facing
        g2.rotate(hu.a);
        g2.fillStyle = color(hu.c);
        g2.beginPath(); g2.arc(0, 0, 16, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = "#1b1d26";
        g2.beginPath(); g2.arc(4, 0, 9, -1.2, 1.2); g2.fill();
        g2.fillStyle = "#d8dde8"; // dagger hand
        g2.fillRect(12, 6, 12, 3);
        g2.restore();
        if (hu.sh) { g2.strokeStyle = "#8fd3f4"; g2.lineWidth = 2; g2.beginPath(); g2.arc(hu.x, hu.y, 22, 0, Math.PI * 2); g2.stroke(); }
        if (mine) { g2.strokeStyle = "#fff"; g2.lineWidth = 2; g2.beginPath(); g2.arc(hu.x, hu.y, 20, 0, Math.PI * 2); g2.stroke(); }
        if (!hu.cl || mine) {
          bar(g2, hu.x, hu.y - 30, 34, 4, hu.hp / 100, hu.hp > 40 ? "#3ddc84" : "#ff5a5a");
          label(g2, hu.n, hu.x, hu.y - 36, 12, mine ? "#fff" : "#dde");
          if (hu.b) label(g2, "👑 BOUNTY", hu.x, hu.y - 50, 12, "#ffd166");
        }
      }
      drawFx(g2, fx, now, f.s);
      g2.restore();
      hud(g2, g, w, h);
    },
    destroy() { input?.destroy(); },
  };

  function hud(g2: CanvasRenderingContext2D, g: any, w: number, h: number) {
    label(g2, `First to ${g.limit} · ${fmtTime(g.tl - g.t)}`, w / 2, 24, 16);
    g.board.forEach((r: any, i: number) => {
      label(g2, `${r.b ? "👑 " : ""}${r.n}  ${r.s}  (${r.k}/${r.d})${r.st >= 2 ? "  🔥" + r.st : ""}`, w - 14, 24 + i * 19, 13,
        r.id === g.me?.id ? "#fff" : color(r.c), "right");
    });
    const me = g.me;
    if (!me) { label(g2, "Watching", 14, h - 16, 14, "#9aa0b8", "left"); return; }
    if (!me.alive) label(g2, `Respawning in ${me.respawn.toFixed(1)}…`, w / 2, h / 2, 26, "#ffd166");
    const items: [string, string, number][] = [["Click", "Dagger", me.cd.fire], ["Space", "Dash", me.cd.dash], ["Q", "Cloak", me.cd.cloak], ["E", "Decoy", me.cd.decoy]];
    items.forEach(([key, name, cd], i) => {
      const x = 20 + i * 110, y = h - 50;
      g2.fillStyle = cd > 0 ? "rgba(40,44,60,.85)" : "rgba(232,176,74,.9)";
      g2.fillRect(x, y, 100, 36);
      label(g2, cd > 0 ? `${name} ${cd.toFixed(1)}` : name, x + 50, y + 16, 13, cd > 0 ? "#9aa0b8" : "#1a1a1a", "center", false);
      label(g2, key, x + 50, y + 31, 10, cd > 0 ? "#777" : "#3b2a00", "center", false);
    });
  }
}
