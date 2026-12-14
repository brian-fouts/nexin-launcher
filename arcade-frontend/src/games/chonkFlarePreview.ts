// The Chonk flare preview (/chonk-sticks?preview=flare; the Menagerie's "Chonk flare"): the real Chonk Sticks client
// fed a made-up scene, no server, so the owner can review the Flare (inventory plan step 5, docs/art/chonk-sticks.md
// "Inventory plan step 5: the Flare"): two left-bank chonks throw one onto the enemy bank's grass and one onto the
// river; each burns its full 10 s with the fog cleared round it, gutters out, then 2 s dark, looping. Game camera,
// viewed as team 0 (fog on the enemy bank). Options: &enemy=1 views it as the other team (the same flare, no fog over
// it: it is their own bank); &zoom=1 a 2x close-up following one flare (&follow=river or 1: the river one; else the grass one); &t=<s> holds the scene;
// &slow=<k> runs everything k times slower (the review tool's frame strips).
import chonk from "./chonk";
import { BankFog } from "./chonkBank";
import { BANK_SWITCH } from "./chonkBankLogic";
import { FlareFx } from "./chonkFlare";
import { flareScene, FLARE_PERIOD, FLARE_SPOTS } from "./chonkFlareScene";
import { chonkFit } from "./chonkFitLogic";

const W = 1628, H = 612, RIVER: [number, number] = [540, 1088];
const SHOPS: [number, number, number, number][] = [[0, H / 2 - 30, 52, 60], [W - 52, H / 2 - 30, 52, 60]];

export function flarePreviewPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const enemy = q.get("enemy") === "1", zoom = q.get("zoom") === "1", follow = q.get("follow") === "river" || q.get("follow") === "1" ? 1 : 0;
  let hold: number | null = q.has("t") ? Number(q.get("t")) : null;
  BANK_SWITCH.rockless = true;
  const slow = Math.max(1, Number(q.get("slow")) || 1);
  if (slow > 1) { const real = performance.now.bind(performance); performance.now = () => real() / slow; } // the whole page's clock
  document.title = "Chonk flare preview";
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  if (zoom) { document.documentElement.style.overflow = "hidden"; Object.assign(app.style, { width: "200vw", height: "200vh" }); }
  const g2 = canvas.getContext("2d")!;
  const viewer = enemy ? "foe" : "me";
  const client = chonk({ canvas, g2, hud, send: () => {}, meId: viewer, role: "player", toast: () => {} });
  const roster = [["me", "You", 0, 1], ["a1", "Ally", 0, 2], ["foe", "Foe", 1, 3]];
  const row = (id: string, tm: number, x: number, y: number, a = 0) => ({ id, tm, x, y, a, r: 22, hp: 100, mhp: 100 });
  const t0 = performance.now();
  const scene = (t: number) => {
    const [s0, s1] = FLARE_SPOTS, foe = [1480, 420];
    const chonks = [row("me", 0, s0.ox, s0.oy), row("a1", 0, s1.ox, s1.oy), row("foe", 1, foe[0], foe[1], Math.PI)];
    const mine = enemy ? { id: "foe", tm: 1, x: foe[0], y: foe[1] } : { id: "me", tm: 0, x: s0.ox, y: s0.oy };
    return {
      w: W, h: H, river: RIVER, rocks: [], limit: 10, roster, rows: roster.map(([id]) => [id, 0, 0, 0, 0]),
      score: [0, 0], chonks: enemy ? chonks.filter((c) => c.tm === 1) : chonks.filter((c) => c.tm === 0), hooks: [], snack: null,
      fx_on: flareScene(t).map((r) => (enemy && r.length > 6 ? r.slice(0, 6) : r)), // the enemy doesn't see the hidden throwers
      me: { ...mine, alive: true, respawn: 0, cd: 0, range: 818, gold: 0, up: {}, shop: false, inv: [] },
    };
  };
  const stat = { shops: SHOPS, price: 100, max: 20, stats: {}, slots: 6, items_v: 0 };
  let first = true;
  const sceneT = () => hold ?? (performance.now() - t0) / 1000;
  const push = () => { client.state(scene(sceneT()), [], first ? stat : undefined, performance.now()); first = false; };
  push();
  setInterval(push, 1000 / 30);
  const fit = () => chonkFit(canvas.clientWidth, canvas.clientHeight, W, H);
  const frame = () => {
    client.frame(performance.now());
    if (zoom) {
      const f = fit(), r = canvas.getBoundingClientRect(), s = FLARE_SPOTS[follow];
      window.scrollTo(r.left + window.scrollX + f.ox + s.x * f.s - innerWidth / 2, r.top + window.scrollY + f.oy + (s.y - 20) * f.s - innerHeight / 2);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // for the review tool (tools/flare-review): the scene clock, the world-to-page mapping, the costs
  (window as any).__flarePreview = { fit, canvas, setT: (t: number | null) => { hold = t; }, W, H, RIVER, spots: FLARE_SPOTS, period: FLARE_PERIOD,
    sceneT, cost: () => ({ flare: FlareFx.lastMs, fog: BankFog.lastMs }) };
}
