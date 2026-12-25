// Nexin Nebula's options (docs/arcade/nexin-nebula.md "Options"): what each player sets for themselves, kept in this browser,
// and the popover to set it: O or the button in the bottom panel's lowest row. The match goes on meanwhile. Nothing of it is in
// the page while it is closed. One more option is one more entry in OPTIONS. The look: the shop's, and nebulaHud.css.
import { ClosedGuard } from "./shopLogic";

export const OPTIONS = [
  { key: "steering", title: "Steering", choices: [ // the first is what everybody starts with
    { id: "ship", name: "Follow the ship", line: "W flies towards your crosshair, S brakes and backs up, A and D slide sideways." },
    { id: "screen", name: "Follow the screen", line: "W always flies up, S down, A left and D right." },
  ] },
] as const;
type Option = (typeof OPTIONS)[number];
export type Settings = { [O in Option as O["key"]]: O["choices"][number]["id"] };
export type Steering = Settings["steering"];

export const STORE_KEY = "nexin-nebula-options";
/** What this browser remembers; anything missing, broken or unknown is the first choice. */
export function loadSettings(): Settings {
  let kept: any = null;
  try { kept = JSON.parse(window.localStorage.getItem(STORE_KEY) ?? "null"); } catch { /* blocked or broken */ }
  return Object.fromEntries(OPTIONS.map((o) => [o.key, (o.choices.find((c) => c.id === kept?.[o.key]) ?? o.choices[0]).id])) as Settings;
}
const save = (s: Settings) => { try { window.localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* blocked or full: it holds until the page goes */ } };

/** The thrust on the map. `keys`: the held keys' direction (x: D, y: S; nebulaLogic thrustOf). On the screen's axes as it is,
 *  or turned with the ship's nose: W along `aim`, D to its right. */
export function thrustFor(mode: Steering, keys: { x: number; y: number }, aim: number, out: { x: number; y: number }) {
  if (mode === "screen") { out.x = keys.x; out.y = keys.y; return out; }
  const c = Math.cos(aim), s = Math.sin(aim), short = (v: number) => Math.round(v * 1000) / 1000 + 0; // + 0: never -0
  out.x = short(-keys.y * c - keys.x * s); out.y = short(-keys.y * s + keys.x * c);
  return out;
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const STEP: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

export class Options {
  readonly settings = loadSettings();
  readonly button = make("button", "hud-btn neb-options-btn");
  readonly el = make("div", "shop neb-options");
  private guard = new ClosedGuard();
  private radios: { key: string; id: string; el: HTMLButtonElement }[] = [];
  private back = false; // opened by the button from the keyboard: that is where the keyboard goes again
  isOpen = false;

  /** `opens`: it is about to open. `changes`: a setting is about to change. */
  constructor(private hud: HTMLElement, bar: HTMLElement, private opens: () => void, private changes: () => void) {
    const b = this.button; b.type = "button"; b.title = "Options (O)"; b.append(make("span", "", "Options"), make("span", "neb-key", "O"));
    b.setAttribute("aria-haspopup", "dialog"); b.setAttribute("aria-keyshortcuts", "O"); b.setAttribute("aria-label", "Options"); b.setAttribute("aria-expanded", "false");
    b.addEventListener("click", this.click); bar.append(b);
    const head = make("div", "shop-head"), close = make("button", "shop-close", "×"); close.type = "button"; close.title = "Close (Esc)"; close.setAttribute("aria-label", "Close"); close.addEventListener("click", this.close);
    head.append(make("span", "", "Options (O)"), close); this.el.append(head); this.el.setAttribute("role", "dialog"); this.el.setAttribute("aria-label", "Options");
    for (const o of OPTIONS) {
      const group = make("div", "neb-option"); group.setAttribute("role", "radiogroup"); group.setAttribute("aria-label", o.title); group.append(make("div", "shop-group", o.title));
      o.choices.forEach((c, i) => {
        const r = make("button", "neb-choice"); r.type = "button"; r.setAttribute("role", "radio"); r.append(make("b", "", c.name), make("span", "", c.line));
        r.addEventListener("click", () => this.pick(o.key, c.id));
        r.addEventListener("keydown", (e) => { const d = STEP[e.key]; if (!d) return; e.preventDefault(); const to = o.choices[(i + d + o.choices.length) % o.choices.length].id; this.pick(o.key, to); this.focus(o.key); });
        group.append(r); this.radios.push({ key: o.key, id: c.id, el: r });
      });
      this.el.append(group);
    }
    this.el.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("pointerdown", this.outside); this.paint();
  }
  private paint() { for (const { key, id, el } of this.radios) { const on = this.settings[key as Option["key"]] === id; el.setAttribute("aria-checked", String(on)); el.tabIndex = on ? 0 : -1; } }
  private focus(key: string) { this.radios.find((r) => r.key === key && r.el.tabIndex === 0)?.el.focus?.(); }
  private pick<K extends Option["key"]>(key: K, id: Settings[K]) {
    if (this.settings[key] === id) return;
    this.changes(); this.settings[key] = id; save(this.settings); this.paint();
  }
  private click = (e: MouseEvent) => { const keyboard = e.detail === 0; this.toggle(); this.back = this.isOpen && keyboard; if (!keyboard && !this.isOpen) this.button.blur?.(); };
  /** A press anywhere else in the page puts it away; one on the play view goes through takes(). */
  private outside = (e: Event) => {
    if (!this.isOpen) return;
    for (let n = e.target as HTMLElement | null; n; n = n.parentElement) if (n === this.el || n === this.button) return;
    this.close();
  };
  toggle() {
    if (this.isOpen) { this.close(); return; }
    this.opens(); this.isOpen = true; this.back = false; this.hud.append(this.el); this.button.setAttribute("aria-expanded", "true"); this.focus(OPTIONS[0].key);
  }
  close = () => {
    if (!this.isOpen) return;
    this.guard.closed(this.el.getBoundingClientRect(), performance.now()); this.isOpen = false; this.el.remove(); this.button.setAttribute("aria-expanded", "false");
    if (this.back) this.button.focus?.();
  };
  /** Is this click on the play view the popover's: beside it to put it away, or where it just was? Then your guns stay quiet. */
  takes(x: number, y: number): boolean {
    if (this.isOpen) { this.close(); return true; }
    return this.guard.swallows(x, y, performance.now());
  }
  /** Every frame: just above the bottom panel (`bottom` px high). */
  frame(bottom: number) { this.guard.frame(); if (this.isOpen && this.at !== bottom) { this.at = bottom; this.el.style.bottom = `${bottom + 8}px`; } }
  private at = -1;
  destroy() { window.removeEventListener("pointerdown", this.outside); this.el.remove(); this.button.remove(); }
}
