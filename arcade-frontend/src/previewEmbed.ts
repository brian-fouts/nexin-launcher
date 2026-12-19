// Previews shown inside the Menagerie's Terrain page (?embed=1, framed): nothing is drawn over the view (owner rule,
// verifier 2026-12-19). The caption, the preview's own buttons and the framerate go to the page around the frame,
// which shows them above and below its view; the page presses the buttons back by id. On their own (a game page, the
// recorders) the previews keep their caption, buttons and framerate badge as before.
import { FpsCounter } from "./fpsMeter";

/** Messages to the page: what to show; from the page: a button pressed. */
export const TO_PAGE = "nexin-preview", FROM_PAGE = "nexin-terrain";
export type PreviewButton = { id: string; label: string };
export type PreviewState = { caption?: string; buttons?: PreviewButton[]; on?: string; fps?: number };

/** Embedded: asked for (?embed=1) and actually inside a frame. */
export function embedMode(search: string, framed: boolean): boolean {
  return framed && new URLSearchParams(search).get("embed") === "1";
}
export const embedded = (): boolean => embedMode(location.search, window.parent !== window);

function post(s: PreviewState) { window.parent.postMessage({ source: TO_PAGE, ...s }, "*"); } // nothing private in it

/** The page's button presses (only from the page that frames this one), as button ids. */
export function pressedFrom(e: { source: unknown; data: unknown }, parent: unknown): string | null {
  if (e.source !== parent) return null;
  const d = e.data as { source?: unknown; press?: unknown } | null;
  return d && d.source === FROM_PAGE && typeof d.press === "string" && d.press.length <= 64 ? d.press : null;
}

/** The caption: a fixed line over the canvas on its own, sent to the page when embedded (only when it changes). */
export function previewCaption(app: HTMLElement): { set(text: string): void } {
  if (embedded()) {
    let last: string | null = null;
    return { set(text) { if (text !== last) { last = text; post({ caption: text }); } } };
  }
  const cap = document.createElement("div");
  Object.assign(cap.style, { position: "fixed", left: "12px", top: "10px", color: "#fff", font: "14px system-ui, sans-serif",
    textShadow: "0 1px 3px #000", pointerEvents: "none" });
  app.append(cap);
  return { set(text) { cap.textContent = text; } };
}

/** The preview's buttons: a bar along the bottom on its own (class `cls`), the page's buttons when embedded. */
export function previewButtons(app: HTMLElement, items: PreviewButton[], pick: (id: string) => void, cls: string): { on(id: string): void } {
  if (embedded()) {
    post({ buttons: items });
    addEventListener("message", (e) => { const id = pressedFrom(e, window.parent); if (id !== null && items.some((b) => b.id === id)) pick(id); });
    return { on(id) { post({ on: id }); } };
  }
  const bar = document.createElement("div");
  bar.className = cls;
  Object.assign(bar.style, { position: "fixed", left: "0", right: "0", bottom: "8px", display: "flex", flexWrap: "wrap", gap: "6px",
    justifyContent: "center", font: "13px system-ui, sans-serif" });
  for (const b of items) {
    const el = document.createElement("button");
    el.textContent = b.label;
    el.dataset.move = b.id;
    el.onclick = () => pick(b.id);
    bar.append(el);
  }
  app.append(bar);
  return { on() {} };
}

/** Embedded: the framerate goes to the page (twice a second) instead of the badge over the view. */
export function postFps(): void {
  const counter = new FpsCounter();
  let shown = 0;
  const loop = (now: number) => {
    counter.tick(now);
    if (now - shown > 500) { shown = now; post({ fps: Math.round(counter.fps) }); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
