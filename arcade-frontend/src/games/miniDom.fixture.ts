// A tiny DOM for vitest (the app's tests run in Node, no jsdom): elements with a parent chain, classList, style,
// listeners and `on<type>` handlers, and `dispatch()` that bubbles target -> ancestors -> document -> window and honours
// stopPropagation / preventDefault. Enough for the shared shop popover (shop.ts) and a game's input listeners.
type Fn = (e: any) => void;

export class MiniEl {
  [k: string]: any;
  parent: MiniEl | null = null;
  children: MiniEl[] = [];
  className = "";
  hidden = false;
  textContent = "";
  title = "";
  innerHTML = "";
  offsetHeight = 0;
  width = 0;
  height = 0;
  clientWidth = 1280;
  clientHeight = 720;
  style: Record<string, string> & { setProperty(k: string, v: string): void } =
    Object.assign(Object.create(null), { setProperty(this: any, k: string, v: string) { this[k] = v; } });
  attrs: Record<string, string> = {};
  listeners: Record<string, Fn[]> = {};
  classList = {
    contains: (c: string) => this.classes().includes(c),
    toggle: (c: string, on?: boolean) => {
      const has = this.classes().includes(c), want = on ?? !has;
      const rest = this.classes().filter((x) => x !== c);
      this.className = (want ? [...rest, c] : rest).join(" ");
      return want;
    },
    add: (c: string) => { this.classList.toggle(c, true); },
    remove: (c: string) => { this.classList.toggle(c, false); },
  };
  constructor(readonly tagName: string) {}
  private classes() { return this.className.split(/\s+/).filter(Boolean); }
  append(...els: MiniEl[]) { for (const e of els) { if (typeof e !== "object") continue; e.parent = this; this.children.push(e); } }
  replaceChildren(...els: MiniEl[]) { this.children = []; this.append(...els); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(k: string, f: Fn) { (this.listeners[k] ??= []).push(f); }
  removeEventListener(k: string, f: Fn) { this.listeners[k] = (this.listeners[k] ?? []).filter((x) => x !== f); }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  getContext() { return null; }
  toDataURL() { return "data:,"; }
  /** `.class` only: the first descendant with it, else a child made for a `class="..."` span in innerHTML (CommandBar
   *  builds its tiles from an HTML string), else null. */
  querySelector(sel: string): MiniEl | null {
    if (!sel.startsWith(".")) return null;
    const cls = sel.slice(1), found = this.all(cls)[0];
    if (found) return found;
    if (!this.innerHTML.includes(`class="${cls}"`)) return null;
    const e = new MiniEl("span");
    e.className = cls;
    this.append(e);
    return e;
  }
  /** Every descendant (depth first) whose class list has `cls`. */
  all(cls: string): MiniEl[] {
    const out: MiniEl[] = [];
    const walk = (e: MiniEl) => { for (const c of e.children) { if (c.classList.contains(cls)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
}

export interface MiniDom {
  document: MiniEl & { createElement(tag: string): MiniEl; body: MiniEl };
  window: MiniEl & { devicePixelRatio: number };
  /** A page like main.ts builds: a stage with the canvas and the HUD layer as siblings. */
  stage: MiniEl;
  canvas: MiniEl;
  hud: MiniEl;
  /** Fires `type` at `target`, bubbling up to document and window; returns the event (check `defaultPrevented`). */
  dispatch(target: MiniEl, type: string, init?: Record<string, unknown>): any;
}

export function miniDom(): MiniDom {
  const win = Object.assign(new MiniEl("#window"), { devicePixelRatio: 1 });
  const doc = Object.assign(new MiniEl("#document"), { createElement: (tag: string) => new MiniEl(tag.toUpperCase()) }) as MiniDom["document"];
  doc.body = new MiniEl("BODY");
  doc.append(doc.body);
  const stage = new MiniEl("DIV"), canvas = new MiniEl("CANVAS"), hud = new MiniEl("DIV");
  stage.className = "stage"; hud.className = "hud";
  stage.append(canvas, hud);
  doc.body.append(stage);
  const dispatch = (target: MiniEl, type: string, init: Record<string, unknown> = {}) => {
    let stopped = false;
    const e: any = {
      type, target, button: 0, pointerType: "mouse", clientX: 0, clientY: 0, shiftKey: false, defaultPrevented: false, ...init,
      preventDefault() { e.defaultPrevented = true; },
      stopPropagation() { stopped = true; },
      stopImmediatePropagation() { stopped = true; },
    };
    const path: MiniEl[] = [];
    for (let n: MiniEl | null = target; n; n = n.parent) path.push(n);
    if (path[path.length - 1] === doc) path.push(win);
    for (const n of path) {
      e.currentTarget = n;
      if (typeof n[`on${type}`] === "function") n[`on${type}`](e);
      for (const f of [...(n.listeners[type] ?? [])]) f(e);
      if (stopped) break;
    }
    return e;
  };
  return { document: doc, window: win, stage, canvas, hud, dispatch };
}
