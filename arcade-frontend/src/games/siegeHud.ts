// Nexin Siege's HUD: the shared arcade bars, fixed in size, with nothing over the play view (docs/art/nexin-siege.md "HUD"). Top: time
// left, your flags and money, and what happens with the flag. Bottom, left to right: six tiles, your health, energy and weight, who shot whom and what you
// can do, the teams, and the map.
import { Hud } from "./hud";
import { BUILDS, CAR_GUN, JOBS, WEAPONS, gunOf, slowWord, weaponOf, type BuildKey, type JobName, type Pack } from "./siegeGear";
import { SiegeClasses, SiegeShop, pictureOf, type Order } from "./siegeShop";
import { FOE, OWN, clock, flagLine, killLine, payLine, plain, noTitle, ranking, squad, statusOf, streakLine, whyNot, type Base, type Line, type Match, type Person, type Self } from "./siegeHudLogic";
import type { TeamCol } from "./hudLogic";
import { KERB, LOW, WALL, type SiegeMap } from "./siegeMapLogic";
import type { GameCtx } from "./types";

export const MINI = 146;
const BONE = "#f3ecd8";
const img = (k: string): string => `<img class="sg-tile" src="${pictureOf(k)}" alt="">`;
const short = (name: string): string => name.replace("Assault rifle", "Rifle").replace("Submachine gun", "Light gun").replace("Rocket launcher", "Launcher").replace("Plasma sniper", "Plasma").replace("Plasma carbine", "Carbine").replace("Rocket turret", "Rockets"); // what fits a tile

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

export interface Dots { me: { x: number; y: number; a: number } | null; mates: readonly { x: number; y: number }[]; foes: readonly { x: number; y: number }[]; match: Match; mine: number; pad: number;
  /** Bug Hunt: your generator, and the mouths, the core and the holes that matter now */ marks?: readonly { kind: string; x: number; y: number }[] }
/** What the bars say of a Bug Hunt instead of flags: the stage, what the generator has left (0 to 1), what to do, and everybody's kills. */
export interface HuntWords { line: Line; generator: number; hint: { title: string; text: string; camp?: boolean }; crew: TeamCol[] }

class Meter {
  readonly el = document.createElement("div"); private fill = document.createElement("div"); private num = document.createElement("span"); private key = "";
  constructor(name: string, kind: string) {
    const b = document.createElement("b"), well = document.createElement("div");
    this.el.className = `sg-meter ${kind}`; b.textContent = name; well.className = "sg-well"; this.fill.className = "sg-fill"; well.append(this.fill); this.el.append(b, this.num, well);
  }
  show(v: number, most: number, low: boolean, text = `${Math.ceil(v)}`): void {
    const key = `${text}|${low}|${most}`; if (key === this.key) return; this.key = key;
    this.num.textContent = text; this.fill.style.transform = `scaleX(${Math.max(0, Math.min(1, v / most))})`; this.el.classList.toggle("low", low);
  }
}

export class SiegeHud {
  readonly shell: Hud;
  private mini = document.createElement("canvas"); private land: HTMLCanvasElement | null = null; private miniKey = "";
  private health = new Meter("Health", "hp"); private energy = new Meter("Energy", "en"); private weight = new Meter("Weight", "kg"); private runs = ""; private tiles = ""; private safe: readonly number[][] = []; private size = 1;
  readonly shop: SiegeShop; readonly classes: SiegeClasses; private may = false; private pack: Pack | null = null; private asked = 0; private lays: BuildKey | null = null; private lens = false; private last = ""; private crate = false; private hunts = false; private cant = { title: "", text: "", till: 0 };
  bases: readonly Base[] = [];

  /** `hand`: a key's work by a click on its tile. */
  constructor(c: GameCtx, pick: (pad: number) => void, hand: (code: string) => void, private order: (o: Order) => void) {
    this.shell = new Hud(c, { game: "nexin-siege", log: true, grid: { cols: 1, rows: 2, tile: 70 }, split: { lead: { cols: 3, rows: 2, tile: 70 } } });
    this.shell.setTiles([
      { key: "gun", hot: "R", label: "Rifle", icon: "", desc: "", onClick: () => hand("KeyR") },
      { key: "other", hot: "Q", label: "Pistol", icon: "", desc: "", onClick: () => hand("KeyQ") },
      { key: "grenade", hot: "G", label: "Grenade", icon: img("grenade"), desc: "G throws one to your cursor, 8 m at most. It goes off after a second and a half. Walls stop the blast", onClick: () => hand("KeyG") },
      { key: "medkit", hot: "F", label: "Medkit", icon: img("medkit"), desc: "F gives you back 40 health in 4 seconds. A hit ends it", onClick: () => hand("KeyF") },
      { key: "legs", hot: "Shift", label: "Sprint", icon: "", desc: "", onClick: () => { if (this.pack?.j.cloak) hand("KeyE"); } },
      { key: "shop", hot: "B", label: "Shop", icon: img("combat"), desc: "Guns, armour and supplies. Open in a safe area, and while you wait to come back", onClick: () => (this.lays || this.lens ? hand("KeyT") : this.toggle("shop")) },
    ]);
    const bar = this.shell.bar.el, k = Math.min(2, window.devicePixelRatio || 1);
    bar.classList.add("sg-bar"); this.shell.top.classList.add("sg-top");
    const meters = document.createElement("div"); meters.className = "sg-meters"; meters.append(this.health.el, this.energy.el, this.weight.el);
    this.mini.className = "sg-map"; this.mini.width = this.mini.height = Math.round(MINI * k); this.mini.title = "Click a corner to come back there. Keys 1 to 4 do the same";
    this.mini.onclick = (e) => { // the corner nearest to the click
      if (this.safe.length < 2) return;
      const b = this.mini.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * this.size, y = ((e.clientY - b.top) / b.height) * this.size;
      const far = this.safe.map(([u, v, w, h]) => Math.hypot(u + w / 2 - x, v + h / 2 - y)), i = far.indexOf(Math.min(...far)); if (i >= 0) pick(i);
    };
    bar.append(meters, this.mini); // hud.css puts them in their places
    this.shop = new SiegeShop(c.hud, order, () => this.toggle("classes")); this.classes = new SiegeClasses(c.hud, order, () => this.toggle("shop"));
  }

  /** Opens or closes one of the two, never by itself: only for a key or a click. */
  toggle(which: "shop" | "classes"): void {
    const p = which === "shop" ? this.shop : this.classes, other = which === "shop" ? this.classes : this.shop;
    if (p.isOpen) { p.close(); return; }
    if (!this.pack) return;
    if (!this.may && this.crate && which === "shop") { this.order({ act: "fill" }); return; } // all there is to buy at a crate
    if (!this.may) { this.asked = performance.now() + 2500; return; } // the status box says where
    other.close(); p.open(this.pack, this.shell.bar.fit());
  }
  close(): boolean { const was = this.shop.isOpen || this.classes.isOpen; this.shop.close(); this.classes.close(); return was; }

  map(m: SiegeMap, floor: (x: number, y: number) => boolean, safe: readonly number[][], bases: readonly Base[]): void {
    this.bases = bases;
    const c = this.land = document.createElement("canvas"); c.width = c.height = this.mini.width;
    const g = c.getContext("2d"); if (!g) return;
    const d = g.createImageData(c.width, c.height); d.data.set(miniature(m, floor, c.width)); g.putImageData(d, 0, 0);
    this.safe = safe; this.size = m.size; if (safe.length < 2) this.mini.title = "You come back at the camp";
  }
  /** Pictures made from the models: somebody at a run, and one of each class. */
  pictures(run: string, men: Record<JobName, string>): void { this.runs = run; this.tiles = ""; this.classes.pictures(men); }

  paid(kind: string, n: number | string): void { if (typeof n === "string") { this.cant = { title: noTitle(n), text: whyNot(n, this.hunts), till: performance.now() + 2500 }; return; } this.shell.log(payLine(kind, n), n < 0 ? "info" : "good"); }
  kill(by: Person | undefined, who: Person | undefined, me: number, mine: number, blast = false, paid = 0, turret = false, blade = false, ran = false, bounty = 0): void { const l = killLine(by, who, me, mine, blast, paid, turret, blade, ran, bounty); if (l) this.shell.log(l.text, l.kind); }
  streak(p: Person | undefined, kills: number, price: number, me: number, mine: number): void { if (p) { const l = streakLine(p, kills, price, me, mine); this.shell.log(l.text, l.kind); } }

  /** a line of the match's own for the log */
  note(l: Line): void { this.shell.log(l.text, l.kind); }

  view(v: { people: readonly Person[]; teams: ReadonlyMap<number, string>; match: Match; me: number; mine: number; t: number; time: number; unlock: number; self: Self; energy: number; tired: boolean; need: number; pack: Pack; other: number; thrown: number; kitting: number; lays?: BuildKey | null; cloak?: boolean; scope?: boolean; hunt?: HuntWords }): void {
    const s = this.shell, { match: m, self } = v, h = v.hunt, line = h ? h.line : flagLine(m, v.me, v.mine, v.teams, this.bases, v.t, v.unlock); this.hunts = !!h; this.crate = !!self.crate && self.alive;
    s.goal(clock(v.time - v.t), "Time left");
    const held = m.flags.filter((f) => f[2] === v.mine && f[3]).length;
    s.resources(self.player ? [h ? { key: "generator", icon: "Generator", value: `${Math.ceil(h.generator * 100)}%`, title: "When it breaks, the match is lost" } : { key: "flags", icon: "Your flags", value: `${held} / ${m.flags.length}`, title: "Flags your team has now" }, { key: "money", icon: "Money", value: Math.floor(v.pack.money), title: "For kills, flags, healing and time" }] : []);
    s.message(line.text, line.kind, "flag", true);
    const p = this.pack = v.pack, j = JOBS[p.job], on = self.player; this.may = on && (!self.alive || self.haven);
    if (this.may) { if (this.shop.isOpen) this.shop.show(p); if (this.classes.isOpen) this.classes.show(p); } else this.close();
    const now = performance.now(); this.lays = this.may ? null : (v.lays ?? null);
    const st = now < this.cant.till && self.alive ? this.cant : !this.may && performance.now() < this.asked ? { title: "No shop here", text: "Only in a safe area, or while you wait to come back" } : statusOf(self, v.need, m.flags.length, held, h?.hint);
    s.select({ title: st.title, text: st.text });
    if (self.ride) this.health.show(self.ride.health, 1, self.ride.health <= 0.35, `Car ${Math.ceil(self.ride.health * 100)}%`); else this.health.show(self.alive ? Math.max(1, self.health) : 0, j.health, self.health <= j.health * 0.35); this.energy.show(v.energy, 100, v.tired);
    const over = p.over; this.weight.show(p.kg, j.limit, over > 1e-6, `${Math.round(p.kg * 10) / 10} / ${j.limit} kg`); this.weight.el.title = slowWord(over) || "Full speed";
    this.look(p, v.other, self.ride ? self.ride.seat : -1);
    const g = p.guns[p.hold], w = weaponOf(g?.[0] ?? WEAPONS.rifle.n), o = p.guns[v.other], ow = o && weaponOf(o[0]); this.lens = !this.may && w.far > 0;
    s.bar.update("gun", { cost: w.melee ? "" : self.reload > 0 ? (w.energy && p.auto !== null ? "charging" : "loading") : g && g[2] < 0 ? `${self.ammo}` : `${self.ammo} / ${g?.[2] ?? 0}`, disabled: !on, cool: w.reload ? self.reload / (w.reload * 30) : 0 });
    s.bar.update("other", { cost: o && !ow.melee ? (o[2] < 0 ? `${o[1]}` : `${o[1]} / ${o[2]}`) : "", disabled: !on || !o });
    if (self.ride) { s.bar.update("gun", { cost: "", disabled: !on, cool: 0 }); s.bar.update("other", { cost: "", disabled: !self.ride.free }); }
    s.bar.update("grenade", { cost: `${p.grenades}`, disabled: !on || !p.grenades || !!self.ride, cool: v.thrown / 21 });
    s.bar.update("medkit", { cost: `${p.kits}`, disabled: !on || !!self.ride || !p.kits && !v.kitting, on: v.kitting > 0, cool: v.kitting / 120 });
    s.bar.update("legs", { disabled: !on || !!self.ride, on: (p.j.tool > 0 && self.heal > 0) || !!v.cloak, dim: (v.tired && !p.j.builds) || (p.j.builds > 0 && !self.job) || (!p.j.tool && (self.carries > 0 || over > 1e-6)), cool: v.tired ? 1 - v.energy / 20 : 0 });
    this.sixth(p); s.bar.update("shop", self.ride ? { cost: "", on: false, dim: true, disabled: true } : { cost: this.lays ? `${p.count(this.lays)}` : "", on: this.shop.isOpen || (this.lens && !!v.scope), dim: !this.may && !this.lays && !this.lens, disabled: !on });
    const wide = (s.bar.width || 1280) >= 1100;
    s.teams(h ? h.crew.slice(0, wide ? 2 : 1) : [ranking(v.people, m, v.teams, v.mine, 6), ...(wide && v.mine >= 0 ? [squad(v.people, v.mine, v.me)] : [])]);
  }

  /** The last tile: the shop where you may shop; elsewhere what an engineer puts down with T, or an infiltrator's scope. */
  private sixth(p: Pack): void {
    const k = this.lays, more = k ? (Object.keys(BUILDS) as BuildKey[]).filter((q) => q !== k && p.count(q)) : [], key = `${k}|${more.join()}|${this.lens}`; if (key === this.last) return; this.last = key;
    const bar = this.shell.bar, hot = bar.tileEl("shop")?.querySelector(".hot"); if (hot) hot.textContent = k || this.lens ? "T" : "B";
    bar.relabel("shop", k ? { icon: img(k), svg: true, label: short(BUILDS[k].name), desc: `${BUILDS[k].name}. T puts it down at your cursor, 2 m away at most. Then hold E beside it${more.length ? `. X changes to ${BUILDS[more[0]].name.toLowerCase()}` : ""}` }
      : this.lens ? { icon: img("plasma"), svg: true, label: "Scope", desc: "T or the right mouse button looks 25 m further, where nothing is in the way. You can't move, and don't see who is near you" }
      : { icon: img("combat"), svg: true, label: "Shop", desc: "Guns, armour and supplies. Open in a safe area, and while you wait to come back" });
  }
  /** The tiles show what you have: the gun in hand, the next one, and the medic's tool where the others sprint. */
  private look(p: Pack, other: number, ride = -1): void {
    const g = gunOf(p.guns[p.hold]?.[0] ?? 1), o = p.guns[other], key = `${g}|${o?.[0]}|${p.job}|${this.runs.length}|${ride}`; if (key === this.tiles) return; this.tiles = key;
    const bar = this.shell.bar, w = WEAPONS[g], k = o ? gunOf(o[0]) : null;
    bar.relabel("gun", { icon: img(g), svg: true, label: short(w.name!), desc: w.melee ? `${w.behind} damage from behind, ${w.damage} from the front. Left mouse button stabs` : `${w.line}. Left mouse button shoots, ${w.energy ? `Needs no ammo: R recharges it in ${w.reload} seconds` : `R loads ${w.magazine} in ${w.reload} seconds`}` });
    bar.relabel("other", { icon: k ? img(k) : "", svg: true, label: k ? short(WEAPONS[k].name!) : "No other gun", desc: k ? `Q or the mouse wheel changes to your ${WEAPONS[k].name!.toLowerCase()}` : "The shop sells a second gun" });
    if (ride >= 0) { // in a vehicle: what your seat does, and the other seat
      bar.relabel("gun", { icon: img("car"), svg: true, label: ride ? "Car gun" : "You drive", desc: ride ? `${CAR_GUN.damage} damage, ${CAR_GUN.rate} a second, ${CAR_GUN.reach} m. Left mouse button shoots. It never runs out` : "W and S: on and back. A and D turn. V: get out" });
      bar.relabel("other", { icon: img("car"), svg: true, label: ride ? "Drive" : "To the gun", desc: "Q changes to the other seat when nobody sits there" });
    }
    const builds = p.j.builds > 0, medic = p.j.tool > 0 && !builds, hot = bar.tileEl("legs")?.querySelector(".hot"); if (hot) hot.textContent = medic || builds || p.j.cloak ? "E" : "Shift";
    bar.relabel("legs", builds ? { icon: img("welder"), svg: true, label: "Build", desc: "Hold E beside what your team builds: it finishes and repairs. Two are twice as fast. Shift sprints" }
      : medic ? { icon: img("injector"), svg: true, label: "Heal", desc: "Hold E beside a teammate, or alone to heal yourself. It uses energy. Shift sprints" }
      : p.j.cloak ? { icon: this.runs ? `<img class="sg-tile sg-ghost" src="${this.runs}" alt="">` : "", svg: true, label: "Invisible", desc: "E: nobody sees you, but within 6 m they may notice a shimmer. It uses energy. Attacks show you for 2 seconds. Shift sprints" }
      : { icon: this.runs ? `<img class="sg-tile" src="${this.runs}" alt="">` : "", svg: true, label: "Sprint", desc: "Hold Shift and W to run faster while you have energy. You can't shoot while you sprint" });
  }

  /** You, your team, the enemies you see and every flag. Drawn only when something moved a pixel. */
  minimap(d: Dots, size: number): void {
    const g = this.mini.getContext("2d"); if (!g || !this.land) return;
    const W = this.mini.width, k = W / size, u = W / MINI, at = (p: { x: number; y: number }) => `${Math.round(p.x * k)},${Math.round(p.y * k)}`;
    const key = `${d.me ? `${at(d.me)},${Math.round(d.me.a * 8)}` : ""}|${d.mates.map(at).join(" ")}|${d.foes.map(at).join(" ")}|${d.match.flags.join(" ")}|${d.mine}|${d.pad}|${(d.marks ?? []).map((q) => q.kind + at(q)).join(" ")}`;
    if (key === this.miniKey) return; this.miniKey = key;
    g.drawImage(this.land, 0, 0);
    const home = this.safe[d.pad]; if (home) { g.lineWidth = 2 * u; g.strokeStyle = "#d2ad5a"; g.strokeRect(home[0] * k, home[1] * k, home[2] * k, home[3] * k); } // where you come back
    g.lineWidth = u; g.strokeStyle = "#0b0b0c";
    for (const q of d.marks ?? []) { // a square for your generator, rings for holes, a full one for an open core
      const x = q.x * k, y = q.y * k; g.beginPath(); if (q.kind === "generator") g.rect(x - 4 * u, y - 3 * u, 8 * u, 6 * u); else g.arc(x, y, (q.kind === "mouth" ? 3.4 : 4.6) * u, 0, 7);
      if (q.kind === "generator" || q.kind === "core") { g.fillStyle = q.kind === "core" ? FOE : OWN; g.fill(); g.stroke(); } else { g.lineWidth = 3.4 * u; g.stroke(); g.lineWidth = 1.8 * u; g.strokeStyle = FOE; g.stroke(); g.lineWidth = u; g.strokeStyle = "#0b0b0c"; }
    }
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
  destroy(): void { this.shop.destroy(); this.classes.destroy(); this.shell.destroy(); }
}
