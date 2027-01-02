// Nexin Siege's HUD: the shared arcade bars, fixed in size, with nothing over the play view (docs/art/nexin-siege.md "HUD"). Top: time
// left, your flags, and what happens with the flag. Bottom, left to right: six tiles, your health and energy, who shot whom and what you
// can do, the teams, and the map.
import { Hud } from "./hud";
import { FOE, OWN, PADS, clock, flagLine, killLine, plain, ranking, squad, statusOf, type Base, type Match, type Person, type Self } from "./siegeHudLogic";
import { KERB, LOW, WALL, type SiegeMap } from "./siegeMapLogic";
import type { GameCtx } from "./types";

export const MINI = 146;
const BONE = "#f3ecd8";

/** The map as a small picture: walls light, floors dark, open ground between. */
export function miniature(m: SiegeMap, floor: (x: number, y: number) => boolean, px: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(px * px * 4), n = m.size;
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    let r = 0, g = 0, b = 0;
    for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const cx = Math.floor(((x + u) * n) / px), cy = Math.floor(((y + v) * n) / px), c = m.at(cx, cy);
      const t = m.isHaven(cx, cy) ? [70, 84, 74] : c === WALL || c === KERB ? (floor(cx, cy) ? [176, 172, 160] : [122, 110, 96]) : c === LOW ? [104, 97, 86] : floor(cx, cy) ? [34, 35, 37] : [66, 57, 48];
      r += t[0]; g += t[1]; b += t[2];
    }
    out.set([r / 4, g / 4, b / 4, 255], (y * px + x) * 4);
  }
  return out;
}

export interface Dots { me: { x: number; y: number; a: number } | null; mates: readonly { x: number; y: number }[]; foes: readonly { x: number; y: number }[]; match: Match; mine: number; pad: number }

class Meter {
  readonly el = document.createElement("div"); private fill = document.createElement("div"); private num = document.createElement("span"); private key = "";
  constructor(name: string, kind: string) {
    const b = document.createElement("b"), well = document.createElement("div");
    this.el.className = `sg-meter ${kind}`; b.textContent = name; well.className = "sg-well"; this.fill.className = "sg-fill"; well.append(this.fill); this.el.append(b, this.num, well);
  }
  show(v: number, most: number, low: boolean): void {
    const key = `${Math.ceil(v)}|${low}`; if (key === this.key) return; this.key = key;
    this.num.textContent = `${Math.ceil(v)}`; this.fill.style.transform = `scaleX(${Math.max(0, Math.min(1, v / most))})`; this.el.classList.toggle("low", low);
  }
}

export class SiegeHud {
  readonly shell: Hud;
  private mini = document.createElement("canvas"); private land: HTMLCanvasElement | null = null; private miniKey = "";
  private health = new Meter("Health", "hp"); private energy = new Meter("Energy", "en"); private pictured = false;
  bases: readonly Base[] = [];

  constructor(c: GameCtx, pick: (pad: number) => void, reload: () => void) {
    this.shell = new Hud(c, { game: "nexin-siege", log: true, grid: { cols: 1, rows: 2, tile: 70 }, split: { lead: { cols: 3, rows: 2, tile: 70 } } });
    this.shell.setTiles([
      { key: "rifle", hot: "R", label: "Rifle", icon: "", desc: "Left mouse button shoots. Shots bounce off a wall once. R loads a full magazine in 2 seconds", onClick: reload },
      { key: "sprint", hot: "Shift", label: "Sprint", icon: "", desc: "Hold Shift and W to run faster while you have energy. You can't shoot while you sprint", onClick: () => {} },
      ...PADS.map((p, i) => ({ key: `pad${i}`, hot: `${i + 1}`, label: p.split(" ").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ").replace("North ", "N ").replace("South ", "S "), icon: "", desc: `Come back in the ${p} safe area the next time you die`, onClick: () => pick(i) })),
    ]);
    const bar = this.shell.bar.el, k = Math.min(2, window.devicePixelRatio || 1);
    bar.classList.add("sg-bar"); this.shell.top.classList.add("sg-top");
    const meters = document.createElement("div"); meters.className = "sg-meters"; meters.append(this.health.el, this.energy.el);
    bar.insertBefore(meters, this.shell.bar.status.closest(".cmdbar-left"));
    this.mini.className = "sg-map"; this.mini.width = this.mini.height = Math.round(MINI * k);
    bar.append(this.mini);
  }

  map(m: SiegeMap, floor: (x: number, y: number) => boolean, safe: readonly number[][], bases: readonly Base[]): void {
    this.bases = bases;
    const c = this.land = document.createElement("canvas"); c.width = c.height = this.mini.width;
    const g = c.getContext("2d"); if (!g) return;
    const d = g.createImageData(c.width, c.height); d.data.set(miniature(m, floor, c.width)); g.putImageData(d, 0, 0);
    safe.forEach(([x, y, w, h], i) => { // each tile shows the map with its own corner lit
      const t = document.createElement("canvas"), q = t.getContext("2d")!, u = 96 / m.size; t.width = t.height = 96;
      q.drawImage(c, 0, 0, 96, 96); q.fillStyle = "#0a0a0b8c"; q.fillRect(0, 0, 96, 96);
      q.drawImage(c, (x * c.width) / m.size, (y * c.width) / m.size, (w * c.width) / m.size, (h * c.width) / m.size, x * u, y * u, w * u, h * u);
      q.fillStyle = "#d2ad5a"; q.fillRect(x * u, y * u, w * u, h * u);
      this.shell.bar.picture(`pad${i}`, t);
    });
  }
  pictures(rifle: HTMLCanvasElement, sprint: HTMLCanvasElement): void { if (this.pictured) return; this.pictured = true; this.shell.bar.picture("rifle", rifle); this.shell.bar.picture("sprint", sprint); }

  kill(by: Person | undefined, who: Person | undefined, me: number, mine: number): void { const l = killLine(by, who, me, mine); if (l) this.shell.log(l.text, l.kind); }

  view(v: { people: readonly Person[]; teams: ReadonlyMap<number, string>; match: Match; me: number; mine: number; t: number; time: number; unlock: number; self: Self; energy: number; tired: boolean; need: number }): void {
    const s = this.shell, { match: m, self } = v, line = flagLine(m, v.me, v.mine, v.teams, this.bases, v.t, v.unlock);
    s.goal(clock(v.time - v.t), "Time left");
    const held = m.flags.filter((f) => f[2] === v.mine && f[3]).length;
    s.resources(self.player ? [{ key: "flags", icon: "Your flags", value: `${held} / ${m.flags.length}`, title: "Flags your team has now" }] : []);
    s.message(line.text, line.kind, "flag", true);
    const st = statusOf(self, v.need); s.select({ title: st.title, text: st.text });
    this.health.show(self.alive ? Math.max(1, self.health) : 0, 100, self.health <= 35); this.energy.show(v.energy, 100, v.tired);
    const on = self.player;
    s.bar.update("rifle", { cost: self.reload > 0 ? "loading" : `${self.ammo} / 30`, disabled: !on, cool: self.reload / 60 });
    s.bar.update("sprint", { disabled: !on, dim: v.tired || self.carries, cool: v.tired ? 1 - v.energy / 20 : 0 });
    for (let i = 0; i < 4; i++) s.bar.update(`pad${i}`, { on: self.pad === i, disabled: !on });
    const wide = (s.bar.width || 1280) >= 1100;
    s.teams([ranking(v.people, m, v.teams, v.mine, 6), ...(wide && v.mine >= 0 ? [squad(v.people, v.mine, v.me)] : [])]);
  }

  /** You, your team, the enemies you see and every flag. Drawn only when something moved a pixel. */
  minimap(d: Dots, size: number): void {
    const g = this.mini.getContext("2d"); if (!g || !this.land) return;
    const W = this.mini.width, k = W / size, u = W / MINI, at = (p: { x: number; y: number }) => `${Math.round(p.x * k)},${Math.round(p.y * k)}`;
    const key = `${d.me ? `${at(d.me)},${Math.round(d.me.a * 8)}` : ""}|${d.mates.map(at).join(" ")}|${d.foes.map(at).join(" ")}|${d.match.flags.join(" ")}|${d.mine}|${d.pad}`;
    if (key === this.miniKey) return; this.miniKey = key;
    g.drawImage(this.land, 0, 0); g.lineWidth = u; g.strokeStyle = "#0b0b0c";
    g.fillStyle = FOE; for (const p of d.foes) { const x = p.x * k, y = p.y * k; g.beginPath(); g.moveTo(x, y - 4 * u); g.lineTo(x + 3.6 * u, y + 2.8 * u); g.lineTo(x - 3.6 * u, y + 2.8 * u); g.closePath(); g.fill(); g.stroke(); }
    g.fillStyle = OWN; for (const p of d.mates) { g.beginPath(); g.arc(p.x * k, p.y * k, 2.7 * u, 0, 7); g.fill(); g.stroke(); }
    if (d.me) {
      g.save(); g.translate(d.me.x * k, d.me.y * k); g.rotate(d.me.a); g.beginPath(); g.moveTo(6 * u, 0); g.lineTo(-4 * u, 4 * u); g.lineTo(-2 * u, 0); g.lineTo(-4 * u, -4 * u); g.closePath(); g.fillStyle = BONE; g.fill(); g.stroke(); g.restore();
    }
    d.match.flags.forEach((f, i) => { // a white flag on its pole, standing clear of who carries it, with its number when there are more
      const x = Math.min(W - 12 * u, f[0] * k), y = Math.max(13 * u, f[1] * k), w = 9 * u;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 12 * u); g.lineWidth = 3 * u; g.strokeStyle = "#0b0b0c"; g.stroke(); g.lineWidth = 1.2 * u; g.strokeStyle = "#ffffff"; g.stroke();
      g.fillStyle = "#ffffff"; g.strokeStyle = "#0b0b0c"; g.lineWidth = u; g.fillRect(x, y - 12 * u, w, 7 * u); g.strokeRect(x, y - 12 * u, w, 7 * u);
      if (d.match.flags.length > 1) { g.fillStyle = "#111"; g.font = `800 ${7 * u}px system-ui, sans-serif`; g.textAlign = "center"; g.fillText(`${i + 1}`, x + w / 2, y - 6 * u); }
    });
  }
  names(p: Person | undefined): string { return p ? plain(p.name) : ""; }
  destroy(): void { this.shell.destroy(); }
}
