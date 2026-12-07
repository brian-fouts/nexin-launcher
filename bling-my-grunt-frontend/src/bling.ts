import { play } from "@shared/audio";
import { blendRows, color, fit, fmtTime, Snapshots, toWorld, type Fit } from "@shared/util";
import { bar, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "@shared/types";

const SLOTS = ["weapon", "helm", "shield", "boots", "wings", "bling", "food", "rate"];
const ICON: Record<string, string> = { weapon: "🗡", helm: "⛑", shield: "🛡", boots: "👢", wings: "🪽", bling: "📿", food: "🍖", rate: "⏩" };
const METAL = ["#8d6e63", "#b08d57", "#c0c0c0", "#e0e0e0", "#ffd700", "#fff1a8"];

export default function bling(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(130);
  let f: Fit | null = null;
  let stat: any = null;
  const fx: Fx[] = [];
  const panel = document.createElement("div");
  panel.className = "panel shop";
  panel.style.cssText = "left:10px;top:10px;width:250px";
  if (c.role === "player") c.hud.append(panel);
  const buttons = new Map<string, HTMLButtonElement>();
  const head = document.createElement("div");
  panel.append(head);

  function buildPanel() {
    if (!stat || buttons.size) return;
    SLOTS.forEach((k, i) => {
      const btn = document.createElement("button");
      btn.onclick = () => c.send({ act: "buy", slot: k });
      panel.append(btn);
      buttons.set(k, btn);
      void i;
    });
  }
  function refresh(g: any) {
    if (!stat || !g.me) return;
    head.innerHTML = `<b style="color:#ffd166">💰 ${g.me.gold}</b> &nbsp; grunts ${g.me.units}/${g.me.food}`;
    SLOTS.forEach((k, i) => {
      const btn = buttons.get(k)!;
      const lv = g.me.lv[k], cost = g.me.costs[k];
      btn.innerHTML = `<span><span class="k">${i + 1}</span>${ICON[k]} ${stat.gear[k].label} <b>${"●".repeat(lv)}${"○".repeat(stat.max - lv)}</b><small>${stat.gear[k].does}</small></span><span class="c">${cost == null ? "MAX" : cost + "g"}</span>`;
      btn.disabled = cost == null || g.me.gold < cost || !g.me.alive;
    });
  }
  const kd = (e: KeyboardEvent) => {
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= SLOTS.length) c.send({ act: "buy", slot: SLOTS[n - 1] });
  };
  const md = (e: PointerEvent) => {
    if (!f) return;
    const r = c.canvas.getBoundingClientRect();
    const p = toWorld(f, e.clientX - r.left, e.clientY - r.top);
    c.send({ act: "rally", x: Math.round(p.x), y: Math.round(p.y) });
    fx.push({ kind: "ring", x: p.x, y: p.y, r: 30, t0: performance.now(), life: 500, color: "#fff" });
  };
  const cm = (e: Event) => e.preventDefault();
  if (c.role === "player") {
    window.addEventListener("keydown", kd);
    c.canvas.addEventListener("pointerdown", md);
  }
  c.canvas.addEventListener("contextmenu", cm);

  return {
    state(g, events, s, now) {
      if (s) { stat = s; buildPanel(); }
      snaps.push(g, now);
      refresh(g);
      for (const e of events) {
        if (e.k === "shot") { fx.push({ kind: "line", x: e.x, y: e.y, x2: e.x2, y2: e.y2, t0: now, life: 150, color: "#ffe066" }); play("zap1|zap2", { vol: 0.08, gap: 0.2 }); }
        else if (e.k === "die") { fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 350, color: "#c9ada7" }); play("splash1|splash2|thud1", { vol: 0.1, gap: 0.12 }); }
        else if (e.k === "crit") fx.push({ kind: "text", text: "CRIT", x: e.x, y: e.y, t0: now, life: 500, color: "#ffd43b" });
        else if (e.k === "bling") {
          if (e.who && g.me && e.c === g.bases.find((b: any) => b.id === g.me.id)?.c) play("chips1|chips2", { vol: 0.6 });
          if (e.lv === 5) c.toast(`${e.who} maxed ${e.slot}!`, color(e.c));
        } else if (e.k === "garage_down") { play("boom3", { vol: 0.9 }); c.toast(`💥 ${e.who}'s garage fell${e.by ? " to " + e.by : ""}`, "#ff8787"); fx.push({ kind: "ring", x: e.x, y: e.y, r: 120, t0: now, life: 900, color: "#ff922b" }); }
        else if (e.k === "slam") { play("lowboom1|lowboom2", { vol: 0.25, gap: 0.5 }); fx.push({ kind: "ring", x: 900, y: 900, r: 90, t0: now, life: 400, color: "#d0bfff" }); }
        else if (e.k === "boss_down") { play("roar", { vol: 0.8 }); c.toast(`🏆 ${e.who} dropped the Bouncer! +300 gold`, "#ffd43b"); }
        else if (e.k === "boss_up") c.toast("The Bouncer is back in the middle", "#d0bfff");
      }
    },
    frame(now) {
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const g2 = c.g2;
      g2.fillStyle = "#101418"; g2.fillRect(0, 0, w, h);
      const pair = snaps.pair(now);
      if (!pair) return;
      const [a, b, t] = pair;
      const g = b;
      const left = c.role === "player" ? 270 : 0;
      f = fit(w - left, h, g.size, g.size);
      f.ox += left;
      g2.save();
      g2.translate(f.ox, f.oy); g2.scale(f.s, f.s);
      const C = g.size / 2;
      g2.fillStyle = "#5c4d3c";
      g2.beginPath(); g2.arc(C, C, C - 10, 0, Math.PI * 2); g2.fill();
      g2.fillStyle = "#6b5a46";
      g2.beginPath(); g2.arc(C, C, C - 140, 0, Math.PI * 2); g2.fill();
      g2.fillStyle = "#7a6a52";
      g2.beginPath(); g2.arc(C, C, 160, 0, Math.PI * 2); g2.fill();
      // garages
      for (const base of g.bases) {
        if (!base.alive) {
          g2.fillStyle = "#3b3b3b"; g2.fillRect(base.x - 40, base.y - 25, 80, 50);
          label(g2, `☠ ${base.n}`, base.x, base.y + 50, 24, "#888");
          continue;
        }
        const col = color(base.c);
        g2.save(); g2.translate(base.x, base.y); g2.scale(1.5, 1.5); g2.translate(-base.x, -base.y);
        g2.fillStyle = "rgba(0,0,0,.35)"; g2.fillRect(base.x - 46, base.y - 34, 100, 76);
        g2.fillStyle = "#cfc6b8"; g2.fillRect(base.x - 50, base.y - 38, 100, 76);
        g2.fillStyle = col; g2.fillRect(base.x - 54, base.y - 46, 108, 14);
        g2.fillStyle = "#6c757d"; g2.fillRect(base.x - 28, base.y - 8, 56, 46);
        g2.strokeStyle = "#495057";
        for (let i = 0; i < 4; i++) { g2.beginPath(); g2.moveTo(base.x - 28, base.y + i * 11); g2.lineTo(base.x + 28, base.y + i * 11); g2.stroke(); }
        if (base.lv.bling > 0) { label(g2, "$", base.x + 38, base.y - 14, 22, "#ffd700"); }
        g2.restore();
        bar(g2, base.x, base.y + 66, 140, 10, base.hp, col);
        label(g2, `${base.n}  ${base.k}⚔`, base.x, base.y - 78, 26, col);
      }
      // the Bouncer
      const bo = g.boss;
      if (bo.alive) {
        const wob = Math.sin(now / 300) * 3;
        g2.fillStyle = "#7048e8";
        g2.beginPath(); g2.arc(bo.x, bo.y + wob, 34, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = "#000"; g2.fillRect(bo.x - 20, bo.y - 12 + wob, 40, 9); // shades
        g2.fillStyle = "#ffd700"; g2.beginPath(); g2.arc(bo.x, bo.y + 20 + wob, 6, 0, Math.PI * 2); g2.fill();
        bar(g2, bo.x, bo.y - 50, 110, 9, bo.hp, "#b197fc");
        label(g2, "THE BOUNCER", bo.x, bo.y - 60, 24, "#d0bfff");
      } else label(g2, `Bouncer back in ${bo.respawn}s`, bo.x, bo.y, 24, "#888");
      // rally
      if (g.me?.rally && g.me.alive) {
        const [rx, ry] = g.me.rally;
        g2.strokeStyle = "rgba(255,255,255,.35)"; g2.setLineDash([6, 8]);
        g2.beginPath(); g2.moveTo(g.me.x, g.me.y); g2.lineTo(rx, ry); g2.stroke(); g2.setLineDash([]);
        g2.fillStyle = "#fff"; g2.fillRect(rx - 1, ry - 22, 3, 22);
        g2.fillStyle = color(g.bases.find((x: any) => x.id === g.me.id)?.c ?? 0); g2.fillRect(rx + 2, ry - 22, 14, 9);
      }
      const gear = new Map(g.bases.map((x: any) => [x.c, x.lv]));
      for (const u of blendRows(a.u, b.u, t, 2, 3)) drawGrunt(g2, u, gear.get(u[1]) as any);
      drawFx(g2, fx, now, f.s);
      g2.restore();
      label(g2, `⏱ ${fmtTime(g.tl - g.t)} · last garage standing wins (or most kills at the end)`, left + (w - left) / 2, 22, 13, "#ced4da");
      if (g.me && !g.me.alive) label(g2, "Your garage fell. Watching the rest…", left + (w - left) / 2, h - 20, 18, "#ff8787");
      if (g.me?.alive) label(g2, "Click the map to send your grunts there", left + (w - left) / 2, h - 12, 13, "#adb5bd");
    },
    destroy() {
      window.removeEventListener("keydown", kd);
      c.canvas.removeEventListener("pointerdown", md);
      c.canvas.removeEventListener("contextmenu", cm);
      panel.remove();
    },
  };
}

/** A grunt wears its owner's bling: sword, helmet, shield, boots, wings, gold chain. */
function drawGrunt(g2: CanvasRenderingContext2D, u: any[], lv: Record<string, number> | undefined) {
  const [, c, x, y, face, hp] = u;
  const L = lv || {};
  const worth = (L.weapon || 0) + (L.helm || 0) + (L.shield || 0) + (L.boots || 0) + (L.wings || 0) + (L.bling || 0);
  const r = 7 + worth * 0.15;
  g2.save();
  g2.translate(x, y);
  g2.scale(1.9, 1.9);
  g2.fillStyle = "rgba(0,0,0,.25)";
  g2.beginPath(); g2.ellipse(1, r * 0.9, r, r * 0.4, 0, 0, Math.PI * 2); g2.fill();
  if (L.wings) {
    g2.fillStyle = METAL[Math.min(5, L.wings)];
    const s = 6 + L.wings * 2.5;
    g2.beginPath(); g2.moveTo(-2, -2); g2.lineTo(-s - 4, -s); g2.lineTo(-s, 2); g2.closePath(); g2.fill();
    g2.beginPath(); g2.moveTo(2, -2); g2.lineTo(s + 4, -s); g2.lineTo(s, 2); g2.closePath(); g2.fill();
  }
  if (L.boots) { g2.fillStyle = METAL[Math.min(5, L.boots)]; g2.fillRect(-r * 0.8, r * 0.6, r * 0.6, 3); g2.fillRect(r * 0.2, r * 0.6, r * 0.6, 3); }
  g2.fillStyle = color(c);
  g2.beginPath(); g2.arc(0, 0, r, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = "#8bc34a"; // green grunt face
  g2.beginPath(); g2.arc(0, -r * 0.35, r * 0.55, 0, Math.PI * 2); g2.fill();
  if (L.helm) {
    g2.fillStyle = METAL[Math.min(5, L.helm)];
    g2.beginPath(); g2.arc(0, -r * 0.45, r * 0.62, Math.PI, 0); g2.fill();
    if (L.helm >= 4) { g2.fillStyle = "#e03131"; g2.fillRect(-1, -r * 1.35, 2, r * 0.5); }
  }
  if (L.bling) {
    g2.strokeStyle = "#ffd700"; g2.lineWidth = 1 + L.bling * 0.4;
    g2.beginPath(); g2.arc(0, 0, r * 0.55, 0.2, Math.PI - 0.2); g2.stroke();
  }
  const fx = Math.cos(face), fy = Math.sin(face);
  if (L.shield) {
    g2.fillStyle = METAL[Math.min(5, L.shield)];
    g2.beginPath(); g2.arc(-fy * r * 0.9, fx * r * 0.9, 2.5 + L.shield * 0.8, 0, Math.PI * 2); g2.fill();
  }
  const sl = 6 + (L.weapon || 0) * 2;
  g2.strokeStyle = METAL[Math.min(5, L.weapon || 0)]; g2.lineWidth = 1.5 + (L.weapon || 0) * 0.3;
  g2.beginPath(); g2.moveTo(fy * r * 0.8, -fx * r * 0.8); g2.lineTo(fy * r * 0.8 + fx * sl, -fx * r * 0.8 + fy * sl); g2.stroke();
  g2.restore();
  if (hp < 1) bar(g2, x, y - r * 1.9 - 8, 24, 4, hp, "#51cf66");
}
