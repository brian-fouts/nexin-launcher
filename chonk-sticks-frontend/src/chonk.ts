import { play } from "@shared/audio";
import { blendById, color, fit, Snapshots, type Fit } from "@shared/util";
import { arenaInput } from "@shared/input";
import { FOG, drawFog, enemyBank } from "./chonkFog";
import { ChonkOrcs } from "./chonkOrcs";
import { PAD, headAbove } from "./chonkOrcsLogic";
import { bar, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "@shared/types";

const TEAM = ["#ff7b54", "#4cc9f0"];
const SNACK: Record<string, [string, string]> = { speed: ["⚡", "#ffe066"], double: ["✖2", "#ff6b6b"], big: ["◎", "#b197fc"], heal: ["✚", "#69db7c"] };

export default function chonk(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(100);
  let f: Fit | null = null;
  const fx: Fx[] = [];
  const orcs = new ChonkOrcs(); // owner: real monsters (the orc); the old blobs only until the art has loaded
  let lastFrame = performance.now();
  const input = c.role === "player" ? arenaInput(c.canvas, () => f, c.send, { " ": "hook" }, "hook") : null;

  return {
    state(g, events, _s, now) {
      snaps.push(g, now);
      const myId = g.me?.id;
      for (const e of events) {
        if (e.k === "throw") {
          play("whoosh1|whoosh2", { vol: 0.4 });
          const by = (g.chonks as any[]).reduce((best: any, ch: any) =>
            !best || Math.hypot(ch.x - e.x, ch.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? ch : best, null);
          if (by) orcs.thrown(by.id);
        }
        else if (e.k === "hit") { play("thud1|thud2", { vol: 0.7 }); fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 400, color: "#ff6b6b" }); }
        else if (e.k === "chomp") { play("slime1", { vol: 0.8 }); fx.push({ kind: "text", text: "CHOMP", x: e.x, y: e.y, t0: now, life: 800, color: "#ffa94d" }); }
        else if (e.k === "bullseye") {
          play("e_cheer", { vol: 0.6 });
          fx.push({ kind: "text", text: "🎯 BULLSEYE!", x: e.x, y: e.y, t0: now, life: 1400, color: "#ffd43b" });
          c.toast(`🎯 ${e.by} BULLSEYED ${e.v}!`, "#ffd43b");
        } else if (e.k === "kill") {
          orcs.died(e.vid);
          play("groan1|groan2", { vol: 0.6 });
          fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 700, color: "#fff3bf" });
          if (e.kid === myId) c.toast(`You chomped ${e.v}! Chonk level up`, "#ffd43b");
          else if (e.vid === myId) c.toast(`${e.by} got you`, "#ff8787");
        } else if (e.k === "clang") { play("anvil", { vol: 0.7 }); fx.push({ kind: "text", text: "CLANG", x: e.x, y: e.y, t0: now, life: 700, color: "#dee2e6" }); }
        else if (e.k === "boing") play("e_boing", { vol: 0.35, gap: 0.2 });
        else if (e.k === "save") { play("e_gasp", { vol: 0.4 }); fx.push({ kind: "text", text: "SAVED", x: e.x, y: e.y, t0: now, life: 800, color: "#69db7c" }); }
        else if (e.k === "snack") { play("chips2", { vol: 0.6 }); c.toast(`${e.who} grabbed ${e.kind}`, SNACK[e.kind]?.[1]); }
        else if (e.k === "snag") play("ratchet", { vol: 0.4 });
        else if (e.k === "thunk") play("thud2", { vol: 0.2, gap: 0.15 });
        else if (e.k === "block") fx.push({ kind: "text", text: "shield", x: e.x, y: e.y, t0: now, life: 600, color: "#8fd3f4" });
      }
    },
    frame(now) {
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const g2 = c.g2;
      g2.fillStyle = "#10151c";
      g2.fillRect(0, 0, w, h);
      const pair = snaps.pair(now);
      if (!pair) return;
      const [a, b, t] = pair;
      const g = b;
      f = fit(w, h, g.w, g.h);
      g2.save();
      g2.translate(f.ox, f.oy);
      g2.scale(f.s, f.s);
      // banks + river
      g2.fillStyle = "#3d5a2a"; g2.fillRect(0, 0, g.river[0], g.h);
      g2.fillStyle = "#2f4f3a"; g2.fillRect(g.river[1], 0, g.w - g.river[1], g.h);
      const rw = g.river[1] - g.river[0];
      const grd = g2.createLinearGradient(g.river[0], 0, g.river[1], 0);
      grd.addColorStop(0, "#1c6ea4"); grd.addColorStop(0.5, "#2b8cc4"); grd.addColorStop(1, "#1c6ea4");
      g2.fillStyle = grd; g2.fillRect(g.river[0], 0, rw, g.h);
      g2.strokeStyle = "rgba(255,255,255,.18)";
      for (let i = 0; i < 9; i++) {
        const y = ((now / 25 + i * 110) % (g.h + 40)) - 20;
        g2.beginPath(); g2.moveTo(g.river[0] + 20 + (i % 3) * 25, y); g2.lineTo(g.river[0] + 40 + (i % 3) * 25, y + 18); g2.stroke();
      }
      g2.fillStyle = "rgba(255,123,84,.08)"; g2.fillRect(0, 0, 8, g.h);
      g2.fillStyle = "rgba(76,201,240,.08)"; g2.fillRect(g.w - 8, 0, 8, g.h);
      for (const [x, y, ww, hh] of g.rocks) {
        g2.fillStyle = "#1e2420"; g2.fillRect(x + 5, y + 6, ww, hh);
        g2.fillStyle = "#6c757d"; g2.fillRect(x, y, ww, hh);
        g2.fillStyle = "#868e96"; g2.fillRect(x + 4, y + 4, ww - 8, 8);
      }
      if (g.me) { // fog of war (owner: a very slight fuzzy shadow): only the enemy's bank; my own is always in full view
        const [x0, x1] = enemyBank(g.me.tm, g.river, g.w);
        g2.save(); g2.beginPath(); g2.rect(x0, 0, x1 - x0, g.h); g2.clip();
        const meNow: any = g.me.alive ? blendById(a.chonks, b.chonks, t, (e: any) => e.id).find((e: any) => e.id === g.me.id) : null;
        if (meNow) { g2.filter = `blur(${Math.max(4, 14 * f.s)}px)`; drawFog(g2, [meNow.x, meNow.y], g.rocks, FOG); }
        else { g2.fillStyle = FOG; g2.fillRect(x0, 0, x1 - x0, g.h); } // dead: no sight of their bank at all
        g2.restore();
      }
      if (g.snack) {
        const [ic, col] = SNACK[g.snack.k] || ["?", "#fff"];
        g2.fillStyle = col;
        g2.beginPath(); g2.arc(g.snack.x, g.snack.y, 16 + Math.sin(now / 150) * 2, 0, Math.PI * 2); g2.fill();
        label(g2, ic, g.snack.x, g.snack.y + 6, 16, "#222");
      }
      const chonks = blendById(a.chonks, b.chonks, t, (e: any) => e.id, (e: any) => e.a, (e: any, v) => (e.a = v));
      const pos = new Map(chonks.map((ch: any) => [ch.id, ch]));
      // hook chains
      for (const hk of g.hooks) {
        const o: any = pos.get(hk.o);
        if (o) { // (an unseen thrower's hook comes out of the fog without its chain)
          g2.strokeStyle = "#ced4da"; g2.lineWidth = 3; g2.setLineDash([6, 4]);
          g2.beginPath(); g2.moveTo(o.x, o.y); g2.lineTo(hk.x, hk.y); g2.stroke();
          g2.setLineDash([]);
        }
        g2.fillStyle = "#adb5bd"; g2.strokeStyle = "#343a40"; g2.lineWidth = 2;
        g2.beginPath(); g2.arc(hk.x, hk.y, hk.r, 0, Math.PI * 2); g2.fill(); g2.stroke();
      }
      const me = g.me;
      const dt = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      if (orcs.ready) {
        for (const ch of chonks as any[]) { // the team's colour on the ground under each orc, and its shadow
          g2.fillStyle = "rgba(0,0,0,.3)";
          g2.beginPath(); g2.ellipse(ch.x, ch.y, ch.r * 0.9, ch.r * 0.55, 0, 0, Math.PI * 2); g2.fill();
          g2.strokeStyle = TEAM[ch.tm]; g2.lineWidth = 4;
          g2.beginPath(); g2.ellipse(ch.x, ch.y, ch.r, ch.r * 0.6, 0, 0, Math.PI * 2); g2.stroke();
          g2.strokeStyle = color(ch.c); g2.lineWidth = 2;
          g2.beginPath(); g2.ellipse(ch.x, ch.y, ch.r + 4, ch.r * 0.6 + 3, 0, 0, Math.PI * 2); g2.stroke();
        }
        const img = orcs.render((chonks as any[]).map((ch) => ({ id: ch.id, x: ch.x, y: ch.y, a: ch.a, r: ch.r, dragged: ch.dr })),
          [g.w, g.h], (g.w + 2 * PAD) * f.s, (g.h + 2 * PAD) * f.s, dt);
        if (img) g2.drawImage(img, -PAD, -PAD, g.w + 2 * PAD, g.h + 2 * PAD);
      }
      for (const ch of chonks as any[]) {
        const mine = ch.id === me?.id;
        const r = ch.r;
        if (orcs.ready) { // the orc is drawn; the shield, my ring, health and name go over it
          if (ch.sh) { g2.strokeStyle = "#8fd3f4"; g2.lineWidth = 2; g2.beginPath(); g2.arc(ch.x, ch.y - r, r * 1.6, 0, Math.PI * 2); g2.stroke(); }
          if (mine) { g2.strokeStyle = "#fff"; g2.lineWidth = 2; g2.setLineDash([4, 4]); g2.beginPath(); g2.ellipse(ch.x, ch.y, r + 9, r * 0.6 + 7, 0, 0, Math.PI * 2); g2.stroke(); g2.setLineDash([]); }
          const top = ch.y - headAbove(r); // over the orc's head
          bar(g2, ch.x, top - 12, 40, 5, ch.hp / 100, ch.hp > 40 ? "#51cf66" : "#ff6b6b");
          label(g2, `${ch.n}${ch.lv ? " ·" + "★".repeat(ch.lv) : ""}`, ch.x, top - 17, 12, TEAM[ch.tm]);
          if (ch.bf?.length) label(g2, ch.bf.map((k: string) => SNACK[k]?.[0] || k).join(" "), ch.x, ch.y + r + 16, 12, "#ffe066");
          continue;
        }
        g2.fillStyle = "rgba(0,0,0,.3)";
        g2.beginPath(); g2.ellipse(ch.x + 4, ch.y + r * 0.7, r, r * 0.45, 0, 0, Math.PI * 2); g2.fill();
        g2.save();
        g2.translate(ch.x, ch.y);
        g2.fillStyle = TEAM[ch.tm];
        g2.beginPath(); g2.arc(0, 0, r, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = "rgba(255,255,255,.25)"; // belly
        g2.beginPath(); g2.arc(0, r * 0.25, r * 0.6, 0, Math.PI * 2); g2.fill();
        g2.strokeStyle = color(ch.c); g2.lineWidth = 3;
        g2.beginPath(); g2.arc(0, 0, r, 0, Math.PI * 2); g2.stroke();
        g2.rotate(ch.a);
        g2.fillStyle = "#fff"; // eyes
        g2.beginPath(); g2.arc(r * 0.45, -r * 0.3, r * 0.2, 0, Math.PI * 2); g2.arc(r * 0.45, r * 0.3, r * 0.2, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = "#111";
        g2.beginPath(); g2.arc(r * 0.55, -r * 0.3, r * 0.1, 0, Math.PI * 2); g2.arc(r * 0.55, r * 0.3, r * 0.1, 0, Math.PI * 2); g2.fill();
        g2.strokeStyle = "#8d5524"; g2.lineWidth = 4; // the stick
        g2.beginPath(); g2.moveTo(r * 0.2, r * 0.8); g2.lineTo(r + 14, r * 0.8); g2.stroke();
        g2.restore();
        if (ch.sh) { g2.strokeStyle = "#8fd3f4"; g2.lineWidth = 2; g2.beginPath(); g2.arc(ch.x, ch.y, r + 6, 0, Math.PI * 2); g2.stroke(); }
        if (mine) { g2.strokeStyle = "#fff"; g2.lineWidth = 2; g2.setLineDash([4, 4]); g2.beginPath(); g2.arc(ch.x, ch.y, r + 9, 0, Math.PI * 2); g2.stroke(); g2.setLineDash([]); }
        bar(g2, ch.x, ch.y - r - 12, 40, 5, ch.hp / 100, ch.hp > 40 ? "#51cf66" : "#ff6b6b");
        label(g2, `${ch.n}${ch.lv ? " ·" + "★".repeat(ch.lv) : ""}`, ch.x, ch.y - r - 17, 12);
        if (ch.bf?.length) label(g2, ch.bf.map((k: string) => SNACK[k]?.[0] || k).join(" "), ch.x, ch.y + r + 16, 12, "#ffe066");
      }
      // aim line
      if (me?.alive && input) {
        const m: any = pos.get(me.id);
        if (m) {
          const ax = (input.mouse.x - f.ox) / f.s, ay = (input.mouse.y - f.oy) / f.s;
          const d = Math.hypot(ax - m.x, ay - m.y) || 1;
          const L = Math.min(d, me.range);
          g2.strokeStyle = me.cd > 0 ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.35)";
          g2.lineWidth = 1.5; g2.setLineDash([3, 6]);
          g2.beginPath(); g2.moveTo(m.x, m.y); g2.lineTo(m.x + (ax - m.x) / d * L, m.y + (ay - m.y) / d * L); g2.stroke();
          g2.setLineDash([]);
        }
      }
      drawFx(g2, fx, now, f.s);
      g2.restore();
      // HUD
      label(g2, `Left bank ${g.score[0]}`, w / 2 - 20, 28, 20, TEAM[0], "right");
      label(g2, `${g.score[1]} Right bank`, w / 2 + 20, 28, 20, TEAM[1], "left");
      label(g2, `first to ${g.limit}`, w / 2, 48, 12, "#adb5bd");
      [0, 1].forEach((tm) => {
        g.board.filter((r: any) => r.tm === tm).forEach((r: any, i: number) => {
          label(g2, `${r.n}  ${r.k}/${r.d}${r.lv ? " ★" + r.lv : ""}`, tm === 0 ? 14 : w - 14, 24 + i * 18, 12,
            r.id === me?.id ? "#fff" : TEAM[tm], tm === 0 ? "left" : "right");
        });
      });
      if (me && !me.alive) label(g2, `Respawning in ${me.respawn.toFixed(1)}…`, w / 2, h / 2, 26, "#ffd43b");
      if (me) {
        g2.fillStyle = me.cd > 0 ? "rgba(40,44,60,.85)" : "rgba(255,212,59,.9)";
        g2.fillRect(w / 2 - 60, h - 46, 120, 34);
        label(g2, me.cd > 0 ? `Hook ${me.cd.toFixed(1)}` : "HOOK READY", w / 2, h - 24, 14, me.cd > 0 ? "#9aa0b8" : "#1a1a1a", "center", false);
      }
    },
    destroy() { input?.destroy(); orcs.dispose(); },
  };
}
