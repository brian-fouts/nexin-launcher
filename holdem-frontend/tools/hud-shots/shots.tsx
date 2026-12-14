import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import App from "../../src/App";
import "../../src/index.css";
import { setMuted } from "../../src/audio/sounds";
import { FakeSocket } from "../../src/testkit/fakeSocket";
import { COLORS, hello, LEGAL_CALL, NAMES, state, table } from "../../src/testkit/fixtures";

setMuted(true);
(globalThis as { WebSocket: unknown }).WebSocket = FakeSocket;
const shot = new URLSearchParams(location.search).get("shot") ?? "myturn";
const now = Date.now() / 1000;
createRoot(document.getElementById("root")!).render(<App />);
const ws = () => FakeSocket.last!;
const emit = (...m: Parameters<FakeSocket["emit"]>[0][]) => { for (const x of m) flushSync(() => ws().emit(x)); };
const click = (sel: string) => flushSync(() => (document.querySelector(sel) as HTMLElement).click());
const emote = (seat: number, id: string) => emit({ type: "emote", from: NAMES[seat], seat, id, color: COLORS[seat] });
// a long name with a space and a slash: it must stay on one line in the top bar (art review: "QA / Ann" wrapped at 1024)
const longName = (v: ReturnType<typeof table>) => ({ ...v, you: { ...v.you, name: "QA / Ann Marie-Longname" } });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const scenarios: Record<string, () => Promise<void>> = {
  async myturn() { emit(hello(now), state(1, longName(table({ now, toAct: 0, legal: LEGAL_CALL, bets: { 1: 10, 2: 20 } })))); },
  async offturn() { emit(hello(now), state(1, table({ now, toAct: 2, bets: { 1: 10, 2: 20 } }))); },
  async nine() {
    emit(hello(now), state(1, table({ now, players: 9, toAct: 4, bets: { 1: 10, 2: 20, 3: 60 } })));
    emote(3, "laugh"); emote(5, "clap"); emote(7, "moneyrain"); emote(8, "gg");
    emit({ type: "tease", from: NAMES[6], color: COLORS[6], target_seat: 4, sound: "kazoo" });
  },
  async queuedRaise() {
    emit(hello(now), state(1, table({ now, toAct: 2, bets: { 1: 10, 2: 20 } })));
    click('.presets .chip-btn:nth-child(4)');
    click(".act-raise .raise-btn");
  },
  async clearedWithEmote() {
    emit(hello(now), state(1, table({ now, toAct: 2, bets: { 1: 10, 2: 20 } })));
    click(".act-btns .btn.call");
    emit(state(2, table({ now, toAct: 3, seq: 6, bets: { 1: 10, 2: 80 } })));
    emote(1, "laugh");
  },
};

(async () => {
  await wait(50);
  await scenarios[shot]?.();
  await wait(300);
  const box = (sel: string) => { const e = document.querySelector(sel) as HTMLElement | null; if (!e) return null;
    const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), sw: e.scrollWidth, cw: e.clientWidth }; };
  const sels = ["header.top", "footer.bottom", ".actions", ".act-left", ".act-raise", ".emotes", ".tease", ".act-btns", ".raise-row", ".presets", ".msg-line", ".blinds", ".me"];
  const out: Record<string, unknown> = { shot, vw: innerWidth, vh: innerHeight };
  for (const s of sels) out[s] = box(s);
  out.overflow = sels.filter((s) => { const b = box(s); return b && b.sw > b.cw; });
  const send = document.querySelector(".chat-input button")?.getBoundingClientRect();
  out.page = { sendRight: send ? Math.round(send.right) : null, scrollWidth: document.documentElement.scrollWidth, innerWidth };
  out.msg = document.querySelector(".msg-line")?.textContent;
  out.sent = ws().sent;
  document.title = "MEASURE " + JSON.stringify(out);
})();
