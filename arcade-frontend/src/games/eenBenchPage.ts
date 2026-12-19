// /een?bench (no server): the real Een client (een.ts) on the page layout main.ts builds, fed eenBench.ts's script.
// &step=N holds step N (screenshots); otherwise the script loops, one step every &every= ms (default 1500): the deal,
// draws, plays, a stack, a Wild, a Catch (motion review, plan step 6). &small = 7-card hands. window.__eenBench and
// window.__eenPerf (een.ts) for scripts/een-bench.mjs (F6).
import een from "./een";
import { benchSteps } from "./eenBench";
import { watchCanvasSize } from "./types";

export function benchPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  document.title = "Een bench";
  const top = document.createElement("div");
  top.className = "top";
  top.innerHTML = `<div class="brand">Nexin <span>Arcade</span></div><div>Een (bench)</div>`;
  const stage = document.createElement("div"), canvas = document.createElement("canvas"), hud = document.createElement("div");
  stage.className = "stage"; hud.className = "hud";
  stage.append(canvas, hud);
  app.append(top, stage);
  watchCanvasSize(canvas);
  const g2 = canvas.getContext("2d")!;
  const sent: unknown[] = [];
  const client = een({ canvas, g2, hud, send: (m) => { sent.push(m); }, meId: "p1", role: "player", toast: () => {} });
  const steps = benchSteps(!q.has("small"));
  const hold = q.get("step"), every = Number(q.get("every") ?? 1500);
  const state = { step: 0, steps: steps.length, sent };
  (window as any).__eenBench = state;
  const feed = (i: number) => { state.step = i; client.state(steps[i].view, steps[i].fx, undefined, performance.now()); };
  if (hold !== null) {
    const n = Math.max(0, Math.min(steps.length - 1, Number(hold)));
    for (let i = 0; i <= n; i++) feed(i); // the same fx history as a live game up to there
  } else {
    feed(0);
    setInterval(() => feed((state.step + 1) % steps.length), every);
  }
  const frame = (now: number) => { client.frame(now); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
