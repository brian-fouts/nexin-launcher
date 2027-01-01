// Nexin Tanks' HUD: the shared arcade bars. Top: your city, your kills, messages. Bottom: the message log and your tank's
// health, the minimap, and a column of players per city. Fixed size, nothing over the play view.
import { Hud } from "./hud";
import type { TanksArt } from "../art/tanksArt";
import { ITEM_DOES, ITEM_KEYS, ITEM_NAMES, noGun, type Own } from "./tanksCity";
import { columns, killLine, rowsOf, shortColumns, TEAM_HEX, TEAM_NAMES, type Row } from "./tanksLogic";
import { LAVA, ROCK, type Box, type TankMap } from "./tanksDrive";
import type { GameCtx } from "./types";

export const MINI = 146;
const TONES = { ground: [82, 78, 71], [LAVA]: [150, 62, 28], [ROCK]: [125, 122, 115] } as Record<string | number, number[]>;

/** The map as a small picture, each pixel the mix of the ground it covers. */
export function miniature(map: TankMap, px: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(px * px * 4), n = map.size;
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    const x0 = Math.floor((x * n) / px), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * n) / px)), y0 = Math.floor((y * n) / px), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * n) / px));
    let r = 0, g = 0, b = 0, k = 0;
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const c = TONES[map.tiles[v * n + u]] ?? TONES.ground; r += c[0]; g += c[1]; b += c[2]; k++; }
    out.set([r / k, g / k, b / k, 255], (y * px + x) * 4);
  }
  return out;
}

export interface MiniView { me: { x: number; y: number; a: number } | null; team: number; mates: readonly number[][]; site: Box | null; city: readonly { x: number; y: number }[] }

export class TanksHud {
  readonly shell: Hud;
  rows: Row[] = [];
  private mini = document.createElement("canvas"); private land: HTMLCanvasElement | null = null; private miniKey = "";
  private life = document.createElement("div"); private fill = document.createElement("div"); private num = document.createElement("span"); private lifeKey = ""; private wide = true;

  constructor(c: GameCtx, press: (key: string) => void) {
    this.shell = new Hud(c, { game: "nexin-tanks", log: true, grid: { cols: 7, rows: 2, tile: 70, narrow: { below: 1200, minLeft: 540 } } });
    this.shell.setTiles([{ key: "build", hot: "B", label: "Build", icon: "", desc: "What your city can build. Or right-click the ground. Only the mayor builds.", onClick: () => press("build") },
      ...ITEM_KEYS.map(([k, hot]) => ({ key: k, hot, label: ITEM_NAMES[k].replace(" turret", ""), icon: "", desc: ITEM_DOES[k], onClick: () => press(k) })),
      { key: "grab", hot: "F", label: "Take", icon: "", desc: "Takes what lies ready on the factory bay under your tank", onClick: () => press("grab") }, { key: "people", hot: "T", label: "City", icon: "", desc: "Who is in your city, and who asks to join", onClick: () => press("people") }]);
    const bar = this.shell.bar.el, k = Math.min(2, window.devicePixelRatio || 1);
    bar.classList.add("tk-bar", "items");
    this.life.className = "neb-meter tk-life"; this.fill.className = "neb-fill";
    const b = document.createElement("b"), well = document.createElement("div"); b.textContent = "Tank"; well.className = "neb-well"; well.append(this.fill); this.life.append(b, well, this.num);
    this.mini.className = "neb-map tk-map"; this.mini.width = this.mini.height = Math.round(MINI * k);
    this.shell.bar.status.parentElement!.append(this.life);
    bar.insertBefore(this.mini, this.shell.bar.board);
  }

  map(m: TankMap) {
    const c = this.land = document.createElement("canvas"); c.width = c.height = this.mini.width;
    const g = c.getContext("2d"); if (!g) return;
    const d = g.createImageData(c.width, c.height); d.data.set(miniature(m, c.width)); g.putImageData(d, 0, 0);
  }

  /** The tiles' pictures: the items themselves. */
  pictures(art: TanksArt) {
    for (const [k] of ITEM_KEYS) this.shell.bar.picture(k, art.portrait("factory", k, 0, 96));
    this.shell.bar.picture("build", art.portrait("house", null, -1, 96)); this.shell.bar.picture("people", art.portrait("centre", null, -1, 96)); this.shell.bar.picture("grab", art.portrait("factory", null, -1, 96));
  }

  view(g: any, stat: any, meN: number, own: Own | null, mayor: number, onBay: boolean, lasers = false) {
    const wide = (this.shell.bar.el.clientWidth || 1920) >= 1600, team = this.rows.find((r) => r.n === meN)?.team ?? -1;
    if (g.board || wide !== this.wide) {
      if (g.board) this.rows = rowsOf(g.board); this.wide = wide; const t = this.rows.find((r) => r.n === meN)?.team ?? team;
      this.shell.bar.el.classList.toggle("short", !wide); this.shell.teams(wide ? columns(this.rows, stat.sites.length, meN) : shortColumns(this.rows, stat.sites.length, meN, t));
    }
    const me = this.rows.find((r) => r.n === meN), home = me && me.team >= 0 && g.me ? me : null;
    this.shell.goal(home ? TEAM_NAMES[home.team] : "", home ? (mayor === meN ? "Mayor of" : "Your city:") : "");
    this.shell.resources(home ? [{ key: "coins", icon: "Coins", value: g.me.coins, title: "Your city's coins" }, ...(own ? [{ key: "inc", icon: "Income", value: `${own.inc > 0 ? "+" : ""}${own.inc} a second`, title: "Coins your city earns each second" }] : []), { key: "score", icon: "Score", value: home.score, title: "Your score in this game" }, { key: "kills", icon: "Kills", value: home.kills, title: "Rival tanks you destroyed" }] : []);
    const cell: number | undefined = g.me?.cell, hp = g.me ? Math.max(0, g.me.hp) : 0;
    this.shell.select(g.menu ? { title: "Main menu", text: "Choose a city" } : !g.me ? { title: "Watching" } : cell !== undefined ? { title: "Holding cell", text: `A new tank in ${Math.ceil(cell)} s` }
      : g.me.fz ? { title: "Held by a DFG", text: `Free in ${Math.ceil(g.me.fz)} s` } : g.me.bag?.orb ? { title: "Orb on board", text: "9 drops it on a rival's command centre" } : onBay ? { title: "In your tank", text: "F takes what lies on this bay" }
      : !g.me.bag?.laser && !g.me.bag?.rocket ? { title: "No gun yet", text: noGun(own, lasers, mayor === meN) }
      : { title: "In your tank", text: "WASD drive · Space fires · Q rocket · F take" });
    const key = g.me ? `${hp}/${stat.health}` : "";
    if (key !== this.lifeKey) { this.lifeKey = key; this.num.textContent = key.replace("/", " / "); this.fill.style.width = `${(hp / stat.health) * 100}%`; this.life.style.visibility = key ? "" : "hidden"; }
    const bag = g.me?.bag ?? {}, tank = !!g.me && cell === undefined;
    for (const [k] of ITEM_KEYS) this.shell.bar.update(k, { cost: bag[k] && k !== "laser" ? `${bag[k]}` : "", disabled: !tank || !bag[k] });
    this.shell.bar.update("build", { disabled: !g.me || mayor !== meN }); this.shell.bar.update("people", { disabled: !g.me, on: !!own?.asks.length && mayor === meN, cost: own?.asks.length ? `${own.asks.length} new` : "" }); this.shell.bar.update("grab", { disabled: !tank, on: onBay });
  }

  kill(e: { v: number; by: number; bt?: number }, meN: number) {
    const of = (n: number) => this.rows.find((r) => r.n === n), l = killLine(of(e.v), of(e.by), meN, e.bt);
    if (l) this.shell.log(l.text, l.kind);
  }

  /** You, your city and your teammates on the land; never a rival. Drawn only when something moved a pixel. */
  minimap(v: MiniView, size: number) {
    const g = this.mini.getContext("2d"); if (!g || !this.land) return;
    const W = this.mini.width, k = W / size, key = `${v.me ? `${Math.round(v.me.x * k)},${Math.round(v.me.y * k)},${Math.round(v.me.a * 8)}` : ""}|${v.team}|${v.city.length}|${v.mates.map((m) => `${Math.round(m[1] * k)},${Math.round(m[2] * k)}`)}`;
    if (key === this.miniKey) return; this.miniKey = key;
    const u = W / MINI, hex = TEAM_HEX[v.team] ?? "#eee";
    g.drawImage(this.land, 0, 0);
    g.lineWidth = u; g.strokeStyle = "#0b0b0c"; g.fillStyle = hex;
    for (const b of v.city) g.fillRect(b.x * k, b.y * k, Math.max(2, 6 * k), Math.max(2, 6 * k));
    if (v.site) { const s = 9 * u; g.lineWidth = 2 * u; g.strokeRect(v.site[0] * k - s / 2, v.site[1] * k - s / 2, s, s); g.strokeStyle = hex; g.lineWidth = 1.2 * u; g.strokeRect(v.site[0] * k - s / 2, v.site[1] * k - s / 2, s, s); g.strokeStyle = "#0b0b0c"; g.lineWidth = u; }
    for (const m of v.mates) { g.beginPath(); g.arc(m[1] * k, m[2] * k, 2.6 * u, 0, 7); g.fill(); g.stroke(); }
    if (v.me) {
      g.save(); g.translate(v.me.x * k, v.me.y * k); g.rotate(v.me.a); g.beginPath(); g.moveTo(6 * u, 0); g.lineTo(-4 * u, 4 * u); g.lineTo(-2 * u, 0); g.lineTo(-4 * u, -4 * u); g.closePath();
      g.fillStyle = "#f3ecd8"; g.fill(); g.stroke(); g.restore();
    }
  }
  destroy() { this.shell.destroy(); }
}
