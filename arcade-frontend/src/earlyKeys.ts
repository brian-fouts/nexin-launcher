// Keys pressed before the game's page listens (its "Starting" and first loading moments): remembered, and played back once
// the game is there, so no press is lost (Nexin Nebula; docs/tech/nexin-nebula.md J11b).
type Target = Pick<Window, "addEventListener" | "removeEventListener" | "dispatchEvent">;

export class EarlyKeys {
  private down = new Set<string>(); private pressed = new Set<string>(); private over = false;
  constructor(private win: Target, private codes: RegExp, private make: (type: string, code: string) => Event = (type, code) => new KeyboardEvent(type, { code })) {
    win.addEventListener("keydown", this.kd as EventListener); win.addEventListener("keyup", this.ku as EventListener); win.addEventListener("blur", this.blur);
  }
  private kd = (e: KeyboardEvent) => { if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && this.codes.test(e.code)) { this.down.add(e.code); this.pressed.add(e.code); } };
  private ku = (e: KeyboardEvent) => { this.down.delete(e.code); };
  private blur = () => { this.down.clear(); };
  /** The game listens now: each key pressed so far goes down once, and up again if it is up by now. Only the first call does anything. */
  play() {
    if (this.over) return;
    this.over = true;
    this.win.removeEventListener("keydown", this.kd as EventListener); this.win.removeEventListener("keyup", this.ku as EventListener); this.win.removeEventListener("blur", this.blur);
    for (const code of this.pressed) { this.win.dispatchEvent(this.make("keydown", code)); if (!this.down.has(code)) this.win.dispatchEvent(this.make("keyup", code)); }
  }
}
