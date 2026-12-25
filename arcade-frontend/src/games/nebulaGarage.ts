// Nexin Nebula's shop (docs/arcade/nexin-nebula.md step 8, docs/art/nexin-nebula.md "Shop popover"): the next step of every
// part and the better gun, in the shared popover. It exists only when the server sells something (`stat.parts`), opens only
// by B or a click on the hint, only while you may shop, and never without its pictures. It is gone as soon as you fly.
// With more than one finished hull there is a row of hulls too: a click buys one, or swaps to one you own. A
// hull or gun you can't pay whole yet takes what you carry (the server's `pay`): that gold is safe when you die.
import { nebulaShopAtlas } from "../art/nebulaHudArt";
import type { NebulaHud } from "./nebulaHud";
import { leftToPay, offered } from "./nebulaGuns";
import { Shop } from "./shop";
import { shopDefLayout, SHOPS, type ShopDef, type ShopItem } from "./shopLogic";

const GAME = "nexin-nebula", PARTS = ["engine", "shield", "repair"] as const;
const whole = (v: number) => String(Math.round(v)), tenth = (v: number) => String(Math.round(v * 10) / 10);

/** The tiles for the ship you fly: what you have now and what the next step gives, from the server's own numbers. Each
 *  comparison stays on one line of the popover, so the condition is said once, at its end. "When not hit": the server starts
 *  both only some seconds after the last hit (nebula.py _mend). */
export function garageItems(me: any, stat: any, hulls: readonly string[] = offered(stat)): ShopItem[] {
  const c = stat.classes[me.cls], [base, better] = c.guns as string[], P = stat.parts, out: ShopItem[] = hulls.map((k) => hullItem(k, me, stat));
  if (better) {
    const a = stat.weapons[base], b = stat.weapons[better], have = me.up.includes(me.cls), dps = b.dmg * b.rate, most = b.streak_max > 1 ? `, up to ${whole(dps * b.streak_max)} on one ship` : "";
    const how = usage(b);
    out.push({ ...(how ? { use: how } : {}), ...(hulls.length ? { key: "gun", frame: better } : { key: better }), label: b.name, level: have ? 1 : 0, max: 1, cost: hulls.length ? leftToPay(better, me, stat) : b.price, ...(hulls.length && !have ? part(better, me, stat) : {}), now: have ? `${whole(dps)} damage/s${most}` : `${whole(a.dmg * a.rate)} damage/s`, next: `${whole(dps)}${most}` });
  }
  const give: Record<(typeof PARTS)[number], [(n: number) => string, string]> = {
    engine: [(n) => `${whole(c.top * (1 + P.top[n]))} speed, ${whole(c.thrust * (1 + P.thrust[n]))} thrust`, ""],
    shield: [(n) => (n ? `${whole(c.hull * P.shield[n])} shield` : "no shield"), ", refills when not hit"],
    repair: [(n) => (n ? `${tenth(c.hull * P.repair[n])} hull/s` : "no repairs"), " when not hit"],
  };
  PARTS.forEach((k, i) => {
    const n: number = me.parts[i], max: number = P.prices.length, [what, when] = give[k];
    out.push({ key: k, label: P.names[k], level: n, max, cost: P.prices[n] ?? 0, now: what(n) + (n < max ? "" : when), next: n < max ? what(n + 1) + when : undefined, frame: `${k}${Math.min(max, n + 1)}` });
  });
  return out;
}

/** How to use a gun that wants more than a held button, in the server's own numbers. */
export function usage(w: any): string {
  if (w.full_only) return `Hold ${tenth(w.charge)} s until full, then let go: sooner, it won't fire`;
  if (w.charge) return `Hold up to ${tenth(w.charge)} s to charge, let go to fire`;
  if (w.remote) return "Click again while it flies to set it off";
  if (w.heat) return `Hold it on one target: up to ${tenth(w.heat_max)}x as strong after ${tenth((w.heat_max - 1) / w.heat)} s`;
  return "";
}

/** A ship as a whole: its hull with your parts on it and the gun you have for it. */
export function totals(cls: string, me: any, stat: any) {
  const c = stat.classes[cls], P = stat.parts, w = stat.weapons[c.guns[me.up.includes(cls) && c.guns[1] ? 1 : 0]];
  return { life: c.hull * (1 + (P.shield[me.parts[1]] ?? 0)), armor: c.armor * 100, speed: c.top * (1 + (P.top[me.parts[0]] ?? 0)), dps: w.dmg * w.rate };
}
/** A price paid in parts, in words: what is left, and what a click does while you can't pay it all. */
function part(id: string, me: any, stat: any): { head?: string; foot?: string } {
  const left = leftToPay(id, me, stat), gold = Math.floor(me.gold), some = left < (stat.classes[id] ?? stat.weapons[id]).price;
  if (gold >= left || gold < 1) return some ? { head: `Left to pay: ${left}g${gold < left ? ` (need ${left - gold} more)` : ""}` } : {};
  return { head: `Left to pay: ${left}g. Click to pay in your ${gold}g`, foot: "What you pay in is safe when you die, but stays with it" };
}
/** One tile of the hull row. The whole ship is compared with the one you fly, your parts on both, before you pay. */
function hullItem(k: string, me: any, stat: any): ShopItem {
  const c = stat.classes[k], here = k === me.cls, own = me.own.includes(k), a = totals(me.cls, me, stat), b = totals(k, me, stat);
  const say = (x: number, y: number, unit = "") => (here || whole(x) === whole(y) ? whole(y) : `${whole(x)} to ${whole(y)}`) + unit;
  return { key: k, label: c.name, level: 0, max: 1, cost: own ? 0 : leftToPay(k, me, stat), item: true, badge: "", ...(here ? { full: true, mark: "flying", head: "You fly this ship" } : own ? { mark: "yours", head: "Yours: click to swap to it" } : part(k, me, stat)),
    about: `Hull and shield ${say(a.life, b.life)}, armor ${say(a.armor, b.armor, "%")}, speed ${say(a.speed, b.speed)}, damage/s ${say(a.dps, b.dps)}` };
}
/** The popover: the hulls on offer first, if there are any, then the gun of the hull you fly and the parts. */
export function garageDef(stat: any, hulls: readonly string[] = offered(stat)): ShopDef {
  const d = SHOPS[GAME]; if (!hulls.length) return d;
  const guns = hulls.map((k) => stat.classes[k].guns[1] as string).filter(Boolean);
  return { ...d, hint: "Click to buy or pay in: that gold is safe when you die", groups: [{ title: "Ships", atlas: "shop", items: hulls.map((key) => ({ key, placeholder: "" })) },
    { title: "Weapon", atlas: "shop", items: [{ key: "gun", placeholder: "", frames: guns }] }, d.groups![1]] };
}
/** What a click on a tile asks the server for. A hull or gun you can't pay whole yet takes the gold you carry. */
export function order(key: string, me: any, stat: any): { act: string; item?: string; cls?: string } | null {
  const pay = (item: string) => (me.gold >= leftToPay(item, me, stat) ? { act: "buy", item } : me.gold >= 1 ? { act: "pay", item } : null);
  if (stat.classes[key]) return key === me.cls ? null : me.own.includes(key) ? { act: "swap", cls: key } : pay(key);
  return key === "gun" ? pay(stat.classes[me.cls].guns[1]) : { act: "buy", item: itemId(key, me) };
}
/** What the server calls the thing on a tile. */
export const itemId = (key: string, me: any) => { const i = PARTS.indexOf(key as (typeof PARTS)[number]); return i < 0 ? key : `${key}${me.parts[i] + 1}`; };

export class Garage {
  private shop: Shop | null = null; private me: any = null; private stat: any = null; private still = true; private hint = false; private team = -1; private def: ShopDef = SHOPS[GAME];
  constructor(private stage: HTMLElement, private hud: NebulaHud, private send: (m: any) => void, private letGo: () => void = () => {}, private opens: () => void = () => {}) { hud.shopHint.addEventListener("click", this.click); }
  private click = () => { if (this.hint) this.toggle(); };
  private get may() { return !!this.shop?.ready && !!this.me?.shop && this.still; }
  get isOpen() { return !!this.shop?.isOpen; }
  /** One view of the server. */
  view(me: any, stat: any) {
    this.me = me; this.stat = stat;
    if (stat.parts && me) {
      const team = Math.floor(me.id / stat.perTeam);
      if (team !== this.team) { this.shop?.destroy(); this.team = team; this.shop = this.stall(nebulaShopAtlas(team)); }
    }
    this.settle();
  }
  /** The popover with your team's own pictures. */
  private stall(sheet: string) {
    const shop = new Shop(this.stage, this.def = garageDef(this.stat), sheet, (k) => { const m = this.may ? order(k, this.me, this.stat) : null; if (m) this.send(m); });
    shop.el.classList.add("neb-shop"); return shop; // here the gold frame means the tile you are on, never MAX (nebulaHud.css)
  }
  /** `still`: you aren't thrusting. */
  steer(still: boolean) { this.still = still; this.settle(); }
  private settle() {
    if (!this.shop) return;
    if (this.isOpen && !this.may) this.shop.close();
    if (this.isOpen) this.shop.update(garageItems(this.me, this.stat), this.me.gold);
    if (this.may !== this.hint) { this.hint = this.may; this.hud.canShop(this.hint); }
  }
  /** B, or a click on the hint: never anything else. True when it opened. */
  toggle(): boolean {
    if (this.isOpen) { this.shop!.close(); return false; }
    if (!this.still && this.shop?.ready && this.me?.shop && this.me.st === "flying") this.letGo(); // flown home with a key still down: it rests until you press it again
    if (!this.may) return false;
    this.opens(); this.shop!.open(); this.settle(); return true;
  }
  close() { this.shop?.close(); }
  /** Is this click the popover's: on it, where it just was, or beside it to put it away? Then your guns stay quiet. */
  takes(x: number, y: number): boolean {
    if (!this.shop) return false;
    if (this.isOpen) { this.shop.close(); return true; }
    return this.shop.covers(x, y);
  }
  /** Every frame: in the middle of the play view (`w` x `h`), above the bottom panel. */
  frame(w: number, h: number) {
    if (!this.shop) return;
    this.shop.frame(); this.settle();
    if (this.isOpen) this.shop.fit(w, h, this.hud.shell.bottomH + Math.max(0, Math.round((h - shopDefLayout(this.def, w, h).height) / 2) - 8));
  }
  destroy() { this.hud.shopHint.removeEventListener("click", this.click); this.shop?.destroy(); }
}
