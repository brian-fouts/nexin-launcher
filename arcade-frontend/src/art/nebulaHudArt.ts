// Nexin Nebula's HUD pictures (docs/art/nexin-nebula.md "HUD, minimap and shop"): the team emblems, the gun tile, the
// station plaque, the minimap and the crosshair. The sheets come from tools/nebula/hud.py, which holds the same places.
import { artUrl } from "../artVersion";
import { spriteJsonUrl } from "../spriteVersion";
import { NEBULA_TEAMS } from "./nebulaMaterial";
import "./nebulaHud.css";

const DIR = "/art-textures/nebula/", TAU = Math.PI * 2;
let marks: HTMLImageElement | null = null, pics: HTMLImageElement | null = null, plate: HTMLImageElement | null = null, k = 1;
let going: Promise<void> | null = null;
const image = async (name: string) => { const i = new Image(); i.src = artUrl(DIR + name); await i.decode(); return i; };
/** Loads every HUD picture (once; again after a failure). The game stays on its loading screen until this is done. */
export function loadHudArt(): Promise<void> {
  k = (typeof devicePixelRatio === "number" ? devicePixelRatio : 1) > 1 ? 2 : 1;
  return going ??= Promise.all([image(k === 2 ? "hud_marks2.webp" : "hud_marks.webp"), image("hud_pics.webp"), image("hud_map.webp")])
    .then(([a, b, c]) => { marks = a; pics = b; plate = c; }).catch((e) => { going = null; throw e; });
}
export const hudArtReady = () => !!plate;

/** Emblem sizes: the box in CSS px. `score` in the top bar, `row` beside a name, `big` on the loading and results screens. */
const EMBLEM = { score: [24, 0, 0, 24], row: [16, 96, 0, 16], big: [48, 0, 128, 48] } as const;
export type EmblemSize = keyof typeof EMBLEM;
export function emblemStyle(team: number, size: EmblemSize): string {
  const [w, x, y, step] = EMBLEM[size], u = (n: string, d: number) => `url('${artUrl(DIR + n)}') ${d}x`;
  return `display:inline-block;flex:none;width:${w}px;height:${w}px;background:image-set(${u("hud_marks.webp", 1)}, ${u("hud_marks2.webp", 2)}) ${-(x + step * team)}px ${-y}px / 512px 208px no-repeat`;
}
/** The team's emblem as a page element: disc, triangle, square, diamond. Always next to the team's name. */
export function emblem(team: number, size: EmblemSize): HTMLElement {
  const e = document.createElement("i"); e.className = `neb-emblem neb-${size}`; e.style.cssText = emblemStyle(team, size);
  e.setAttribute("role", "img"); e.setAttribute("aria-label", NEBULA_TEAMS[team].emblem); return e;
}
/** Gold: three small bars, `top` in the top bar, `row` beside a sum. */
export function goldStyle(size: "top" | "row"): string {
  const w = size === "top" ? 24 : 16, u = (n: string, d: number) => `url('${artUrl(DIR + n)}') ${d}x`;
  return `display:inline-block;flex:none;width:${w}px;height:${w}px;background:image-set(${u("hud_marks.webp", 1)}, ${u("hud_marks2.webp", 2)}) ${size === "top" ? -216 : -240}px 0 / 512px 208px no-repeat`;
}
/** The shop's pictures: public/sprites/nexin-nebula-<team>/shop.json holds these keys (tools/nebula/shop.py), one sheet a team;
 *  a page loads only its own team's (shopLogic.ts atlas name). The keys are what the server sells (Nexin Nebula's `buy`). */
export const NEBULA_SHOP_KEYS = ["needle", "engine1", "engine2", "engine3", "shield1", "shield2", "shield3", "repair1", "repair2", "repair3", "scout", "dreadnought", "shock", "interceptor", "gunship", "focus", "charged", "fighter", "frigate", "rail", "remote"] as const;
/** The hatches of slots with nothing in them, after the shop's pictures on the same sheet: engine, shield, repair bot. */
export const NEBULA_COVERS = ["cover_engine", "cover_shield", "cover_repair"] as const;
/** Every picture on the sheet, in its order: the garage's ten, the hatches, then hulls (all at one scale, each with its first
 *  gun) and the big guns by the server's own names. */
export const NEBULA_SHEET = [...NEBULA_SHOP_KEYS.slice(0, 10), ...NEBULA_COVERS, "scout", "dreadnought", "siege", "shock",
  "interceptor", "gunship", "laser", "focus", "plasma", "charged",
  "fighter", "frigate", "cannon", "rail", "missile", "remote", "burst"] as readonly string[];
/** The guns the HUD has a picture for: the Scout's two and the big hulls'; `burst` while a remote warhead is in flight and can be set off. */
export const HUD_GUNS: ReadonlySet<string> = new Set(["base", "needle", "siege", "shock", "laser", "focus", "plasma", "charged", "cannon", "rail", "missile", "remote", "burst"]);
const COLS = 5, ROWS = Math.ceil(NEBULA_SHEET.length / COLS);
/** Where picture number `at` is on a sheet shown with `cell` px a picture. */
const cut = (sheet: string, at: number, cell: number) => `url('${sheet}') ${-cell * (at % COLS)}px ${-cell * Math.floor(at / COLS)}px / ${cell * COLS}px ${cell * ROWS}px no-repeat`;
const sheets = new Map<number, Promise<string>>();
/** The team's sheet: its name changes with its pictures, so shop.json says it (as the shop itself reads it). */
function sheetOf(team: number): Promise<string> {
  const url = `/sprites/${nebulaShopAtlas(team)}/`;
  let p = sheets.get(team); if (!p) sheets.set(team, p = fetch(spriteJsonUrl(`${url}shop.json`)).then((r) => r.json()).then((a: { image: string }) => url + a.image).catch((e) => { sheets.delete(team); throw e; }));
  return p;
}
export const nebulaShopAtlas = (team: number) => `nexin-nebula-${team}`;
/** The three parts your ship carries, 50 px each, beside the message box: the shop's picture of the step you have, or a
 *  blank steel cover where nothing is fitted. */
const PARTS = [["engine", "Engine"], ["shield", "Shield"], ["repair", "Repair bot"]] as const;
export class PartsRack {
  readonly el = document.createElement("div");
  private pics = PARTS.map(() => document.createElement("i"));
  private slots = PARTS.map(([, name], i) => { const d = document.createElement("div"); d.className = "neb-part"; d.title = `${name}: none yet`; d.append(this.pics[i]); this.el.append(d); return d; });
  private key = ""; private sheet = ""; private of = -1;
  constructor() { this.el.className = "neb-rack"; }
  private async load(team: number, has: readonly number[]) {
    this.of = team; try { this.sheet = await sheetOf(team); } catch { this.of = -1; return; }
    if (this.of === team) { this.key = ""; this.draw(team, has); }
  }
  /** `has` = the steps of engine, shield and repair bot, 0-3. Returns whether it had to write to the page. */
  draw(team: number, has: readonly number[]): boolean {
    const key = `${team}|${has.join()}`; if (key === this.key) return false;
    this.key = key; if (team !== this.of) { this.sheet = ""; void this.load(team, has); }
    PARTS.forEach(([part, name], i) => {
      const n = has[i] ?? 0, at = NEBULA_SHEET.indexOf(n ? `${part}${n}` : NEBULA_COVERS[i]), pic = this.pics[i];
      this.slots[i].className = n && this.sheet ? "neb-part on" : "neb-part"; this.slots[i].title = n ? `${name}: step ${n} of 3` : `${name}: none yet`;
      pic.style.background = this.sheet ? cut(this.sheet, at, 46) : "";
    });
    return true;
  }
}
/** The gun tile's picture (84 x 84) in your team's paint: the Scout's two barrels ("base") or its needle gun, or a big hull's
 *  gun by its own name ("siege", "laser"), which comes from the team's shop sheet. */
export function gunPicture(el: HTMLElement, team: number, gun = "base") {
  const big = gun !== "base" && gun !== "needle"; el.dataset.gun = `${team}|${gun}`;
  if (!big || !HUD_GUNS.has(gun)) { el.style.background = ""; el.style.backgroundImage = `url('${artUrl(DIR + "hud_pics.webp")}')`; el.style.backgroundSize = "416px 392px"; el.style.backgroundPosition = `${-84 * team - 2}px ${gun === "needle" ? -310 : -226}px`; return; }
  void sheetOf(team).then((sheet) => { if (el.dataset.gun === `${team}|${gun}`) el.style.background = cut(sheet, NEBULA_SHEET.indexOf(gun), 84); }).catch(() => {});
}

function sized(c: HTMLCanvasElement, w: number, h: number) {
  if (c.width !== w * k || c.height !== h * k) { c.width = w * k; c.height = h * k; }
  const g = c.getContext("2d"); g?.setTransform(k, 0, 0, k, 0, 0); return g;
}

export interface PlaqueLook {
  team: number;                                                // who holds it, -1 = nobody
  arms: readonly ("whole" | "worn" | "hurt" | "gone" | "none")[];       // four, clockwise from the lower right, as in StationLook
  open: boolean; orbHurt: boolean; burnt: boolean;
  seen: boolean;                                               // on your screen now; false: dim, as you last saw it
}
/** The station's picture on its plaque: four arms and the orb, each whole, damaged or gone, lit in the holder's colour. */
export class StationPicture {
  static readonly W = 104; static readonly H = 56;
  readonly canvas = document.createElement("canvas");
  /** Times it was drawn (only when something changed). */
  draws = 0;
  private key = "";
  constructor() { this.canvas.className = "neb-picture"; }
  draw(s: PlaqueLook) {
    if (!pics) return;
    const key = `${s.team}|${s.arms.join()}|${+s.open}${+s.orbHurt}${+s.burnt}${+s.seen}`;
    if (key === this.key) return;
    const W = StationPicture.W, H = StationPicture.H, g = sized(this.canvas, W, H); if (!g) return;
    this.key = key; this.draws++;
    const put = (col: number, row: number) => g.drawImage(pics!, col * 208, row * 112, 208, 112, 0, 0, W, H);
    g.clearRect(0, 0, W, H); g.globalAlpha = 1;
    if (s.team < 0) put(3, s.burnt ? 1 : 0);
    else {
      for (let i = 0; i < 4; i++) { // the four corners of the picture each hold one arm
        const a = s.arms[i]; g.save(); g.beginPath(); g.rect(i === 1 || i === 2 ? 0 : W / 2, i < 2 ? H / 2 : 0, W / 2, H / 2); g.clip();
        put(a === "whole" ? 0 : a === "gone" ? 2 : 1, s.team); g.restore();
      }
      g.save(); g.beginPath(); g.ellipse(W / 2, H / 2 - 3, 27, 15.5, 0, 0, TAU); g.clip(); put(s.open ? (s.orbHurt ? 2 : 1) : 0, s.team); g.restore();
    }
    if (!s.seen) { g.globalCompositeOperation = "source-atop"; g.globalAlpha = 0.55; g.fillStyle = "#17181a"; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; }
  }
}

export interface MapMark { x: number; y: number; team: number }
export interface MapView {
  size: number;                                         // the map's side, which wraps round
  x: number; y: number;                                 // you: always the middle
  me: number | null;                                    // where your nose points, null = no ship (a watcher, or dead)
  ships: readonly MapMark[];                            // only what you may know, without yourself
  docks: readonly MapMark[];
  station: { x: number; y: number; team: number; arms: readonly ("whole" | "worn" | "hurt" | "gone" | "none")[]; burnt: boolean } | null;
}
/** The minimap: an engraved plate with a faint print of the nebula and small enamel marks. You are always in the middle,
 *  and marks go round the map's edge the short way, so nothing jumps at the seam. */
export class MiniMap {
  static readonly SIZE = 146; static readonly EDGE = 8;
  /** World px from side to side: a dock and the one across from it both fit. */
  static readonly SPAN = 4600;
  readonly canvas = document.createElement("canvas");
  constructor() { this.canvas.className = "neb-map"; }
  /** Where a place on the map falls on the plate, in CSS px; what lies further off waits at the edge on its side. */
  static at(v: { size: number; x: number; y: number }, x: number, y: number): [number, number] {
    const S = MiniMap.SIZE, s = (S - 2 * MiniMap.EDGE) / MiniMap.SPAN, d = (a: number) => a - v.size * Math.round(a / v.size);
    let dx = d(x - v.x) * s, dy = d(y - v.y) * s; const far = Math.max(Math.abs(dx), Math.abs(dy)) / (S / 2 - MiniMap.EDGE - 6);
    if (far > 1) { dx /= far; dy /= far; }
    return [S / 2 + dx, S / 2 + dy];
  }
  draw(v: MapView) {
    if (!marks || !plate) return;
    const S = MiniMap.SIZE, E = MiniMap.EDGE, g = sized(this.canvas, S, S); if (!g) return;
    const cell = (sx: number, sy: number, n: number, x: number, y: number) => {
      const px = Math.round((x - n / 2) * k) / k, py = Math.round((y - n / 2) * k) / k; // on whole screen px, so a 7 px mark stays crisp
      g.drawImage(marks!, sx * k, sy * k, n * k, n * k, px, py, n, n);
    };
    g.drawImage(plate, 0, 0, S, S);
    g.save(); g.beginPath(); g.rect(E, E, S - 2 * E, S - 2 * E); g.clip();
    for (const o of v.docks) {
      const [x, y] = MiniMap.at(v, o.x, o.y), t = v.station, d = (a: number) => a - v.size * Math.round(a / v.size);
      const a = t ? Math.atan2(d(t.y - o.y), d(t.x - o.x)) : 0; // the open side faces the station
      cell(((Math.round((a / TAU) * 24) % 24) + 24) % 24 * 16, 40 + o.team * 16, 16, x, y);
    }
    if (v.station) {
      const t = v.station, [x, y] = MiniMap.at(v, t.x, t.y), c = t.team < 0 ? 4 : t.team;
      cell(c * 32, 176, 32, x, y); // wide enough to stand round the ships over it, so who holds it always shows
      for (let i = 0; i < 4; i++) if (t.arms[i] !== "gone" && t.arms[i] !== "none") { const a = Math.PI / 4 + i * Math.PI / 2; cell(160 + (c * 4 + i) * 12, 176, 12, x + Math.cos(a) * 14, y + Math.sin(a) * 14); }
      cell(t.team < 0 ? 292 : 192 + c * 20, 128, 20, x, y);
    }
    for (const o of v.ships) { const [x, y] = MiniMap.at(v, o.x, o.y); cell(160 + o.team * 12, 0, 12, x, y); }
    if (v.me !== null) cell(((Math.round((v.me / TAU) * 32) % 32) + 32) % 32 * 16, 24, 16, S / 2, S / 2);
    g.restore();
  }
}

/** The crosshair: four enamel wedges and a dot on a dark rim. Over an enemy it turns red and closes in; nothing else. */
export const NEBULA_CROSSHAIR = { idle: "#e9eef5", enemy: "#ff3b30" } as const;
export function nebulaCrosshair(overEnemy: boolean): string {
  const c = overEnemy ? NEBULA_CROSSHAIR.enemy : NEBULA_CROSSHAIR.idle, i = overEnemy ? 4.2 : 6.2, o = i + 7.6;
  const wedge = (a: number) => `<path transform='rotate(${a} 16 16)' d='M${16 + i} 16L${16 + o - 1.6} ${16 - 2.1}L${16 + o} 16L${16 + o - 1.6} ${16 + 2.1}Z'/>`, all = [0, 90, 180, 270].map(wedge).join("");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#fff'/><stop offset='.45' stop-color='${c}'/><stop offset='1' stop-color='${c}' stop-opacity='.72'/></linearGradient></defs>` +
    `<g fill='#06070a' stroke='#06070a' stroke-width='2.6' stroke-linejoin='round' opacity='.8'>${all}<circle cx='16' cy='16' r='1.5'/></g><g fill='url(#g)'>${all}</g><circle cx='16' cy='16' r='1.5' fill='${c}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 16 16, crosshair`;
}
