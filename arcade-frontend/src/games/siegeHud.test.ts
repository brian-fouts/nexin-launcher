// Nexin Siege's HUD on a tiny DOM: every word has its place in the bars, and nothing stands over the play view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import type { Match, Person, Self } from "./siegeHudLogic";
import { stock } from "./siegeStock.fixture";

const people: Person[] = [{ n: 1, name: "Ann", team: 0, bot: false, kills: 2, deaths: 1 }, { n: 2, name: "Turbo (bot)", team: 1, bot: true, kills: 3, deaths: 0 }];
const self: Self = { player: true, alive: true, back: 0, pad: -1, haven: false, carries: 0, health: 100, ammo: 30, reload: 0, cls: "Rifleman", most: 100, kg: 16, limit: 35, money: 400, set: 400, heal: 0 };
const match: Match = { flags: [[50, 50, 1, 2]], holder: 1, count: 3, need: 33 };
const words = (e: MiniEl): string => [e.textContent, e.innerHTML, ...e.children.map(words)].join(" ");

describe("Nexin Siege's HUD", () => {
  let dom: MiniDom, h: any; const picked: number[] = [], sent: any[] = [], keys: string[] = []; let pack = stock();
  const show = (s: Partial<Self> = {}) => { h.view({ people, teams: new Map([[0, "Ann"], [1, "Turbo"]]), match, me: 1, mine: 0, t: 60, time: 1200, unlock: 20, self: { ...self, ...s }, energy: 40, tired: false, need: 33, pack, other: 1, thrown: 0, kitting: 0 }); h.shell.fit(); };
  beforeEach(async () => {
    dom = miniDom(); picked.length = sent.length = keys.length = 0; pack = stock();
    (dom.document as any).querySelector = () => null; (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document); vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    const { SiegeHud } = await import("./siegeHud");
    h = new SiegeHud({ canvas: dom.canvas, g2: {}, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any, (p) => picked.push(p), (k: string) => keys.push(k), (o: any) => sent.push(o));
    h.safe = [[0, 0, 10, 10], [90, 0, 10, 10], [0, 90, 10, 10], [90, 90, 10, 10]]; h.size = 100;
    h.bases = [{ name: "Keystone", x: 33, y: 36, w: 34, h: 28 }];
  });
  afterEach(() => { h.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("has the count-down in the top bar, kills in the log and the respawn time in the status box: nothing over the play view", () => {
    show(); h.kill(people[1], people[0], 1, 0); show({ alive: false, back: 7, health: 0 });
    const [top, bar] = dom.hud.children; expect(dom.hud.children.filter((c) => !c.hidden).map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]);
    expect(words(top)).toMatch(/Turbo wins in 30 s/); expect(words(top)).toMatch(/19:00/); expect(words(bar)).toMatch(/Turbo shot you/); expect(words(bar)).toMatch(/Back in 7 s/);
    h.shell.notice("Connection lost"); show(); expect(dom.hud.children.filter((c) => !c.hidden).length).toBe(2);
  });
  it("shows health, energy and ammo, and a click on the map's corner picks that safe area", () => {
    show({ health: 20, ammo: 12 });
    const [hp, en, kg] = dom.hud.all("sg-meter"); expect([hp.children[1].textContent, en.children[1].textContent]).toEqual(["20", "40"]); expect(kg.children[1].textContent).toBe("16 / 35 kg"); expect(kg.classList.contains("low")).toBe(false); expect(hp.classList.contains("low")).toBe(true);
    expect(words(dom.hud)).toMatch(/12 \/ 120/);
    const tiles = dom.hud.all("cmdtile"); expect(tiles.length).toBe(6); dom.dispatch(tiles[1], "click"); expect(keys).toEqual(["KeyQ"]); h.mini.getBoundingClientRect = () => ({ left: 0, top: 0, width: 146, height: 146 }); dom.dispatch(h.mini, "click", { clientX: 130, clientY: 12 }); expect(picked).toEqual([1]);
    expect(words(dom.hud)).not.toMatch(/share|invite/i);
  });
  it("says in the HUD that you are too heavy", () => {
    pack = stock("rifleman", { armour: "plate", guns: ["battle", "shotgun", "pistol"] }); pack.kg = 42; show({ kg: 42 });
    expect(dom.hud.all("kg")[0].children[1].textContent).toBe("42 / 35 kg"); expect(dom.hud.all("kg")[0].classList.contains("low")).toBe(true); expect(words(dom.hud.children[1])).toMatch(/Too heavy: 30% speed/);
  });
  it("tells what a deed paid in the log", () => { h.paid("assist", 50); show(); expect(words(dom.hud.children[1])).toMatch(/Helped with a kill: \+50/); });
  it("tells of bounties in the log, the tables and the status box: nothing over the play view", () => {
    const boxes = () => dom.hud.children.filter((c) => !c.hidden).map((c) => c.className.split(" ")[0]); show(); const before = boxes();
    people[1].price = 400; h.streak(people[1], 5, 400, 1, 0); show({ wanted: { name: "Turbo", price: 400 } }); const bar = words(dom.hud.children[1]);
    expect(bar).toMatch(/Turbo: 5 kills, bounty 400/); expect(bar).toMatch(/Turbo: bounty 400.*killing blow gets all/); expect(bar).toMatch(/Bounty {2}F/); expect(boxes()).toEqual(before);
    h.kill(people[0], people[1], 1, 0, false, 100, false, false, false, 400); delete people[1].price; show(); expect(words(dom.hud.children[1])).toMatch(/You shot Turbo: \+100, bounty \+400/); expect(words(dom.hud.children[1])).not.toMatch(/Bounty {2}F/);
  });
  it("never opens the shop or the classes by itself, only where you may shop, and closes them when you walk out", () => {
    for (const s of [{ haven: true }, { alive: false, back: 9, health: 0 }, {}]) { show(s); expect([h.shop.isOpen, h.classes.isOpen]).toEqual([false, false]); }
    h.toggle("shop"); expect(h.shop.isOpen).toBe(false); show(); expect(words(dom.hud.children[1])).toMatch(/No shop here/); // in the field
    show({ haven: true }); h.toggle("shop"); expect(h.shop.isOpen).toBe(true); h.toggle("classes"); expect([h.shop.isOpen, h.classes.isOpen]).toEqual([false, true]);
    h.toggle("shop"); show(); expect([h.shop.isOpen, h.classes.isOpen]).toEqual([false, false]);
    show({ alive: false, back: 9, health: 0 }); h.toggle("shop"); expect(h.shop.isOpen).toBe(true); expect(h.close()).toBe(true); expect(h.close()).toBe(false);
  });
  it("sells the ready-made set with one click, one thing with another, and never shoots through", () => {
    show({ haven: true }); h.toggle("shop"); const set = dom.hud.all("sg-set")[0], outside: string[] = []; (dom.window as any).addEventListener("pointerdown", () => outside.push("shot"));
    expect(words(set)).toMatch(/Ready to go.*Combat armour, 2 grenades, medkit.*Buy for 400/); dom.dispatch(set, "pointerdown");
    expect(sent).toEqual([{ act: "buy", what: ["combat", "grenade", "grenade", "medkit"] }]);
    const cell = (n: RegExp) => dom.hud.all("sg-card").find((c) => n.test(words(c)))!;
    dom.dispatch(cell(/Light gun|Submachine/), "pointerdown"); expect(sent[1]).toEqual({ act: "buy", what: ["smg"] });
    dom.dispatch(cell(/Battle rifle/), "pointerdown"); expect(sent.length).toBe(2); // 500, and he has 400
    dom.dispatch(cell(/Combat/), "pointerdown", { button: 2 }); expect(sent.length).toBe(2);
    dom.dispatch(cell(/Combat/), "pointerenter"); expect(words(dom.hud.all("sg-pop-kg")[0])).toMatch(/16 \+ 6 = 22 of 35 kg. Full speed/); // the effect, before you buy
    (dom.hud.all("sg-put").filter((e) => !e.classList.contains("sg-sell"))[5] as any).onpointerenter(); expect(words(dom.hud.all("sg-pop-kg")[0])).toMatch(/16 - 6 = 10 of 35 kg/); // the vest left behind
    expect(outside).toEqual([]); pack = stock("rifleman", { money: 0, bought: ["combat"], armour: "vest" }); show({ haven: true }); dom.dispatch(cell(/Combat/), "pointerdown"); expect(sent[2]).toEqual({ act: "take", what: "combat" });
  });
  it("fills up your ammo with one click, says what it costs, and lets you switch buying by itself off", () => {
    show({ haven: true }); h.toggle("shop"); const load = dom.hud.all("sg-load")[0], auto = dom.hud.all("sg-auto")[0]; expect(words(load)).toMatch(/Ammo is full/); dom.dispatch(load, "pointerdown"); expect(sent).toEqual([]);
    pack.guns[0] = [1, 7, 103]; show({ haven: true }); expect(words(dom.hud.all("sg-card")[1])).toMatch(/\+0\.8 kg/);
    pack.guns[0] = [1, 0, 30]; pack.money = 15; show({ haven: true }); expect(words(load)).toMatch(/Fill up ammo: 10 of 40/); pack.money = 400; show({ haven: true }); expect(words(load)).toMatch(/Fill up ammo for 40/); expect(words(dom.hud.all("sg-set")[0])).toMatch(/4 magazines/); dom.dispatch(load, "pointerdown"); expect(sent).toEqual([{ act: "fill" }]);
    expect(words(auto)).toMatch(/Buy ammo when I come back/); expect(auto.classList.contains("on")).toBe(true); dom.dispatch(auto, "pointerdown"); expect(sent[1]).toEqual({ act: "auto", what: false });
    pack = stock("infiltrator", { guns: ["plasma", "blade", "pistol"] }); show({ haven: true }); expect(words(load)).toMatch(/You need no ammo/);
    pack = stock("rifleman", { old: true }); show({ haven: true }); expect((dom.hud.all("sg-ammo")[0] as any).hidden).toBe(true); // the server of the release before knows neither
  });
  it("says in the HUD that the ammo is out, what it cost, and that an energy gun recharges", () => {
    show({ dry: 10 }); expect(words(dom.hud.children[1])).toMatch(/Out of ammo.*pistol never runs out/); show({ dry: 10, haven: true, money: 50 }); expect(words(dom.hud.children[1])).toMatch(/fill up your ammo/); show({ dry: 10, haven: true, money: 2 }); expect(words(dom.hud.children[1])).toMatch(/You earn money all the time/);
    h.paid("ammo", -40); show(); expect(words(dom.hud.children[1])).toMatch(/Ammo: -40/);
    pack = stock("infiltrator", { guns: ["plasma", "blade", "pistol"] }); show({ cls: "Infiltrator", reload: 60, charges: true }); expect(words(dom.hud.children[1])).toMatch(/Recharging/); expect(words(dom.hud.all("cmdtile")[0])).toMatch(/charging/); show({ ammo: 4 }); expect(words(dom.hud.all("cmdtile")[0])).not.toMatch(/\d \/ /);
    expect(dom.hud.children.filter((c) => !c.hidden).length).toBe(2); // in the bars, not over the play view
  });
  describe("with a dropship", () => {
    const up = { aboard: true, gate: 0, falls: false, rises: 0, wait: 0 }, down = { ...up, aboard: false }, bar = () => words(dom.hud.children[1]), boxes = () => dom.hud.children.filter((c) => !c.hidden).length;
    beforeEach(() => { h.dropship(); pack = stock("rifleman", { bought: ["combat"], armour: "combat", grenades: 4, sold: { combat: 1, grenade: 2 } }); });
    it("says in the status box how you leave it, and when", () => {
      show({ haven: true, ship: up }); expect(bar()).toMatch(/Dropship: Rifleman.*B: shop\. Then walk into the light/); show({ haven: true, ship: { ...up, gate: 8.2 } }); expect(bar()).toMatch(/The light opens in 9 s.*B: shop\. Then walk into the light/);
      show({ ship: { ...up, falls: true } }); expect(bar()).toMatch(/Into the light/); show({ alive: false, back: 1, health: 0, ship: down }); expect(bar()).toMatch(/You are down.*dropship/); expect(bar()).not.toMatch(/camp/); expect(boxes()).toBe(2);
    });
    it("says in the status box how you get back to it, and why you can't now: nothing over the play view", () => {
      show({ ship: { ...down, rises: 4.1 } }); expect(bar()).toMatch(/Dropship in 5 s.*Stand still/); show({ dry: 10, ship: down }); expect(bar()).toMatch(/Out of ammo.*U: to the dropship/);
      h.paid("no", "ship_fight"); show({ ship: { ...down, wait: 10.4 } }); expect(bar()).toMatch(/Dropship in 11 s.*Not within 15 s/); h.paid("no", "ship_flag"); show({ carries: 1, ship: down }); expect(bar()).toMatch(/Not with a flag/); h.paid("no", "ship_seat"); show({ ship: down }); expect(bar()).toMatch(/Not from a seat/); expect(boxes()).toBe(2);
    });
    it("has the shop aboard only, until the light has you", () => {
      show({ ship: down }); h.toggle("shop"); show({ ship: down }); expect(h.shop.isOpen).toBe(false); expect(bar()).toMatch(/No shop here.*Only on the dropship\. U takes you up/); show({ alive: false, back: 1, ship: down }); h.toggle("shop"); expect(h.shop.isOpen).toBe(false);
      show({ haven: true, ship: up }); h.toggle("shop"); expect(h.shop.isOpen).toBe(true); show({ ship: { ...up, falls: true } }); expect(h.shop.isOpen).toBe(false); dom.dispatch(h.mini, "click", { clientX: 130, clientY: 12 });
    });
    it("buys back what you paid for, at half its price, and never what was free", () => {
      show({ haven: true, ship: up }); h.toggle("shop"); const cell = (n: RegExp) => dom.hud.all("sg-card").find((c) => n.test(words(c)))!, sell = (n: RegExp) => cell(n).all("sg-sell")[0] as any;
      expect(words(sell(/Combat/))).toMatch(/Sell: 150/); expect(words(sell(/Grenade/))).toMatch(/Sell: 15/); expect([sell(/Combat/).hidden, sell(/Medkit/).hidden, sell(/Assault|Rifle/).hidden]).toEqual([false, true, true]); expect((cell(/Grenade/).all("sg-put")[0] as any).hidden).toBe(true); // one of many is sold, not left
      dom.dispatch(sell(/Combat/), "pointerdown"); expect(sent).toEqual([{ act: "sell", what: "combat" }]); expect(words(dom.hud.all("sg-auto")[0])).toMatch(/go into the light/);
    });
    it("marks who of your team is up there", () => { people.push({ n: 3, name: "Bob", team: 0, bot: false, kills: 0, deaths: 0, away: true }); show({ ship: down }); expect(bar()).toMatch(/Bob \(ship\)/); people.pop(); });
  });
  it("lets you choose one of five classes", () => {
    show({ haven: true }); h.toggle("classes"); const jobs = dom.hud.all("sg-job"); expect(jobs.length).toBe(5); expect(jobs[0].classList.contains("max")).toBe(true); expect(words(jobs[1])).toMatch(/Heavy.*130 health.*50 kg/);
    dom.dispatch(jobs[2], "pointerdown"); expect(sent).toEqual([{ act: "job", what: "medic" }]); expect(h.classes.isOpen).toBe(false);
  });
  it("shows the medic the key he heals with", () => { pack = stock("medic"); show(); expect(words(dom.hud.all("cmdtile")[4])).toMatch(/Heal/); });
  it("gives an engineer his tool and, away from the shop, what T puts down; why not is said in the status box", () => {
    pack = stock("engineer", { builds: [1, 0, 2] }); const see = (o: object, s: Partial<Self> = {}) => { show(s); h.view({ ...last, ...o }); }; const last = { people, teams: new Map([[0, "Ann"]]), match, me: 1, mine: 0, t: 60, time: 1200, unlock: 20, self, energy: 40, tired: false, need: 33, pack, other: 1, thrown: 0, kitting: 0 };
    see({ lays: "turret-gun" }); const tiles = dom.hud.all("cmdtile"); expect(words(tiles[4])).toMatch(/Build/); expect(words(tiles[5])).toMatch(/Gun turret/); dom.dispatch(tiles[5], "click"); expect(keys).toEqual(["KeyT"]);
    see({ lays: "turret-rocket" }); expect(words(tiles[5])).toMatch(/Rockets/); expect(words(tiles[5])).not.toMatch(/Rocket turret</); // the whole name is too long for a tile
    h.paid("no", "way"); see({ lays: "turret-gun" }); expect(words(dom.hud.children[1])).toMatch(/would close the only way/); expect(dom.hud.children.filter((c) => !c.hidden).length).toBe(2); // in the bar, not over the play view
    see({ lays: "turret-gun", self: { ...self, haven: true } }); expect(words(tiles[5])).toMatch(/Shop/); dom.dispatch(tiles[5], "click"); expect(h.shop.isOpen).toBe(true);
  });
  it("gives an infiltrator invisibility on E, and his scope on T with the plasma sniper in his hands; what they do is said in the status box", () => {
    pack = stock("infiltrator"); const arts = { wants: true, veil: 1, shown: 0, scope: false, far: false, aims: false }; show({ cls: "Infiltrator", arts }); const tiles = dom.hud.all("cmdtile");
    expect(words(tiles[4])).toMatch(/Invisible/); expect(words(tiles[1])).toMatch(/Blade/); expect(words(tiles[5])).toMatch(/Shop/); dom.dispatch(tiles[4], "click"); expect(keys).toEqual(["KeyE"]); expect(words(dom.hud.children[1])).toMatch(/Within 6 m they may notice a shimmer/);
    pack = stock("infiltrator", { guns: ["plasma", "blade", "pistol"] }); show({ cls: "Infiltrator", arts: { ...arts, veil: 0, scope: true, far: true } }); expect(words(tiles[5])).toMatch(/Scope/); dom.dispatch(tiles[5], "click"); expect(keys).toEqual(["KeyE", "KeyT"]);
    expect(words(dom.hud.children[1])).toMatch(/Looking through your scope/); expect(dom.hud.children.filter((c) => !c.hidden).length).toBe(2); // in the bar, not over the play view
  });
  it("has no command on the keys you walk with", () => { expect(words(dom.hud)).not.toMatch(/class="k">[WASD]</); });
});
