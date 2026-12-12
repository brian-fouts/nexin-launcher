// Skimmer Skirmish's Loadout popover (step 7, owner rule: a popover on C, never in the ability bar): one row per
// special with its strength and its weakness, a click takes it. It opens only by C (or the HUD readout's click) while
// the server says you may (me.shop: at your base or while dead), closes on Esc, on a second C, or by itself when you
// leave the base; it never opens by itself (shopLogic C5). A click on it is its own: never a shot (ClosedGuard covers
// the frames after it closes). The look is the shared shop frame (hud.css .shop).
import { ClosedGuard, onRect } from "./shopLogic";
import { LOADOUT_KEY, type LoadoutRow } from "./skimmerLogic";

export class Loadout {
  readonly el = document.createElement("div");
  private list = document.createElement("div");
  private rows = new Map<string, { b: HTMLButtonElement; cd: HTMLSpanElement }>();
  private key = "";
  private guard = new ClosedGuard();

  constructor(hud: HTMLElement, private readonly onPick: (id: string) => void) {
    this.el.className = "shop sk-loadout";
    this.el.hidden = true;
    this.el.style.width = "min(520px, calc(100% - 32px))";
    const head = document.createElement("div");
    head.className = "shop-head";
    const title = document.createElement("span");
    title.textContent = `Loadout (${LOADOUT_KEY.toUpperCase()}): right click casts your spell`;
    const close = document.createElement("button");
    close.className = "shop-close"; close.textContent = "✕"; close.title = "Close (Esc)";
    close.onclick = () => this.close();
    head.append(title, close);
    this.list.style.cssText = "display:flex;flex-direction:column;gap:6px";
    this.el.append(head, this.list);
    this.el.addEventListener("contextmenu", (e) => e.preventDefault());
    // nothing inside reaches the game under it (a click here is never a shot)
    this.el.addEventListener("pointerdown", (e) => e.stopPropagation());
    hud.append(this.el);
  }

  get isOpen() { return !this.el.hidden; }
  open() { this.el.hidden = false; }
  close() {
    if (this.isOpen) this.guard.closed(this.el.getBoundingClientRect(), performance.now());
    this.el.hidden = true;
  }
  toggle() { if (this.isOpen) this.close(); else this.open(); }
  frame() { this.guard.frame(); }
  /** Does a click at (clientX, clientY) belong to the popover (open there, or closed there a moment ago)? */
  covers(x: number, y: number): boolean {
    if (this.isOpen) return onRect(this.el.getBoundingClientRect(), x, y);
    return this.guard.swallows(x, y, performance.now());
  }

  /** The rows (built once; afterwards only the held mark changes). */
  update(rows: LoadoutRow[]) {
    const key = rows.map((r) => r.id + (r.held ? "*" : "")).join(",");
    if (key === this.key) return;
    this.key = key;
    for (const r of rows) {
      let row = this.rows.get(r.id);
      if (!row) {
        const b = document.createElement("button");
        b.className = "shop-cell sk-special";
        b.setAttribute("data-id", r.id);
        b.style.cssText = "width:100%;height:auto;display:grid;grid-template-columns:34px 1fr auto;gap:2px 8px;" +
          "align-items:center;justify-items:start;text-align:left;padding:6px 10px;font-size:12px;line-height:1.35";
        const icon = document.createElement("span");
        icon.textContent = r.icon;
        icon.style.cssText = "grid-row:span 3;font-size:24px;justify-self:center";
        const name = document.createElement("span");
        name.className = "sk-name";
        name.style.cssText = "font-family:var(--hud-serif);font-weight:700;font-size:14px";
        const cd = document.createElement("span");
        cd.className = "sk-cd";
        cd.style.cssText = "color:var(--hud-dim);font-size:11px";
        const good = document.createElement("span");
        good.className = "sk-strength";
        good.style.cssText = "grid-column:2 / span 2;color:#bfe6a8";
        const bad = document.createElement("span");
        bad.className = "sk-weak";
        bad.style.cssText = "grid-column:2 / span 2;color:#ffb0a0";
        name.textContent = r.name;
        good.textContent = `+ ${r.strength}`;
        bad.textContent = `- ${r.weak}`;
        b.append(icon, name, cd, good, bad);
        b.onpointerdown = (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.button === 0 || e.button === 2) this.onPick(r.id);
        };
        row = { b, cd };
        this.rows.set(r.id, row);
        this.list.append(b);
      }
      row.cd.textContent = r.held ? `equipped · cooldown ${r.cd}` : `cooldown ${r.cd}`;
      row.b.classList.toggle("max", r.held);
      row.b.setAttribute("aria-pressed", String(r.held));
    }
  }

  destroy() { this.el.remove(); }
}
