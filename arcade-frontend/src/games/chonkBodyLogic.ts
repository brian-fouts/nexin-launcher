// Where each chonk's body is drawn this frame (AD step 7 pass 2 round 2): a Giant's Arm flight (held in the hand, then
// lobbed) or a grapple pull moves the body off its server spot and/or off the ground. Everything that rides on the body
// follows the drawn body, not the server row: the name and HP bar over its head, and the ford: a body in the air (held,
// thrown or pulled along the rope) has no water line and leaves no wake.
import { TAN } from "./chonkFountainLogic";
import { headAbove } from "./chonkOrcsLogic";

export type Flight = { x: number; y: number; z: number; spin: number } | null | undefined;
export type Pull = { a: number; z: number; lean: number } | null | undefined;
export type Row = { id: string; x: number; y: number; a: number; r: number; dr?: boolean };

/** One drawn body (reused per id by `Bodies`). `air`: off the ground (in a flight or on the rope). */
export type Body = { id: string; x: number; y: number; z: number; a: number; r: number; spin: number; pulled: number; air: boolean; dr?: boolean };

export function drawnBody(ch: Row, fl: Flight, gp: Pull, out?: Body): Body {
  const b = out ?? ({} as Body);
  b.id = ch.id; b.r = ch.r; b.dr = ch.dr;
  b.x = fl ? fl.x : ch.x; b.y = fl ? fl.y : ch.y;
  b.z = fl ? fl.z : gp ? gp.z : 0;
  b.a = gp ? gp.a : ch.a;
  b.spin = fl ? fl.spin : 0;
  b.pulled = gp ? gp.lean : 0;
  b.air = !!fl || !!gp;
  return b;
}

/** The screen point (map units) over the drawn body's head: the HP bar and the name stack sit above it. */
export function headTop(b: Body): { x: number; y: number } {
  return { x: b.x, y: b.y - b.z * TAN - headAbove(b.r) };
}

/** Per frame: one Body per chonk, reused (no per-frame allocation past the first sight of an id). */
export class Bodies {
  private m = new Map<string, Body>();
  list: Body[] = [];
  update(rows: readonly Row[], flight: (id: string) => Flight, pull: (id: string) => Pull): Body[] {
    this.list.length = 0;
    for (const ch of rows) {
      let b = this.m.get(ch.id);
      if (!b) { b = {} as Body; this.m.set(ch.id, b); }
      this.list.push(drawnBody(ch, flight(ch.id), pull(ch.id), b));
    }
    if (this.m.size > this.list.length * 2 + 16) { const keep = new Set(this.list.map((b) => b.id)); for (const id of this.m.keys()) if (!keep.has(id)) this.m.delete(id); }
    return this.list;
  }
  get(id: string): Body | undefined { return this.m.get(id); }
}
