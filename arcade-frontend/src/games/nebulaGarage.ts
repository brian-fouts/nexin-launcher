// Nexin Nebula's shop (docs/arcade/nexin-nebula.md step 8, docs/art/nexin-nebula.md "Shop popover"): the next step of every
// part and the better gun, in the shared popover. It exists only when the server sells something (`stat.parts`), opens only
// by B or a click on the hint, only while you may shop, and never without its pictures. It is gone as soon as you fly.
import { nebulaShopAtlas } from "../art/nebulaHudArt";
import type { NebulaHud } from "./nebulaHud";
import { Shop } from "./shop";
import { shopDefLayout, SHOPS, type ShopItem } from "./shopLogic";

const GAME = "nexin-nebula", PARTS = ["engine", "shield", "repair"] as const;
const whole = (v: number) => String(Math.round(v)), tenth = (v: number) => String(Math.round(v * 10) / 10);

/** The tiles for the ship you fly: what you have now and what the next step gives, from the server's own numbers. Each
 *  comparison stays on one line of the popover, so the condition is said once, at its end. "When not hit": the server starts
 *  both only some seconds after the last hit (nebula.py _mend). */
export function garageItems(me: any, stat: any): ShopItem[] {
  const c = stat.classes[me.cls], [base, better] = c.guns as string[], P = stat.parts, out: ShopItem[] = [];
  if (better) {
    const a = stat.weapons[base], b = stat.weapons[better], have = me.up.includes(me.cls), dps = b.dmg * b.rate, most = b.streak_max > 1 ? `, up to ${whole(dps * b.streak_max)} on one ship` : "";
    out.push({ key: better, label: b.name, level: have ? 1 : 0, max: 1, cost: b.price, now: have ? `${whole(dps)} damage/s${most}` : `${whole(a.dmg * a.rate)} damage/s`, next: `${whole(dps)}${most}` });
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

/** What the server calls the thing on a tile. */
export const itemId = (key: string, me: any) => { const i = PARTS.indexOf(key as (typeof PARTS)[number]); return i < 0 ? key : `${key}${me.parts[i] + 1}`; };

export class Garage {
  private shop: Shop | null = null; private me: any = null; private stat: any = null; private still = true; private hint = false; private team = -1;
  constructor(private stage: HTMLElement, private hud: NebulaHud, private send: (m: any) => void, private letGo: () => void = () => {}) { hud.shopHint.addEventListener("click", this.click); }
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
    const shop = new Shop(this.stage, SHOPS[GAME], sheet, (k) => { if (this.may) this.send({ act: "buy", item: itemId(k, this.me) }); });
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
    this.shop!.open(); this.settle(); return true;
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
    if (this.isOpen) this.shop.fit(w, h, this.hud.shell.bottomH + Math.max(0, Math.round((h - shopDefLayout(SHOPS[GAME], w, h).height) / 2) - 8));
  }
  destroy() { this.hud.shopHint.removeEventListener("click", this.click); this.shop?.destroy(); }
}
