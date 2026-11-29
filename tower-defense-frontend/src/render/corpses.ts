// Dead monsters: squash flat on the ground at once, then darken and sink out of sight over CORPSE_SECONDS.
import * as THREE from "three";
import type { MonsterDraw } from "./models";

export const CORPSE_SECONDS = 5;
const SQUASH_SECONDS = 0.3;
const MAX_CORPSES = 400;
const EARTH = new THREE.Color("#3b3426");

export type Corpse = { kind: string; x: number; y: number; z: number; heading: number; scale: number; color: THREE.Color; born: number };

/** How a corpse looks `age` seconds after death, or null once it's gone. */
export function corpseLook(c: Corpse, age: number): MonsterDraw | null {
  if (age >= CORPSE_SECONDS) return null;
  const flat = Math.min(1, age / SQUASH_SECONDS);
  const fade = age / CORPSE_SECONDS;
  const sink = Math.max(0, (fade - 0.4) / 0.6); // the last 3 s it sinks into the ground
  return {
    x: c.x, y: c.y - sink * 2.5 * c.scale, z: c.z, heading: c.heading, scale: c.scale * (1 - 0.3 * sink), phase: 0,
    color: c.color.clone().lerp(EARTH, Math.min(1, fade * 1.2)), frozen: false, flat,
  };
}

export class Corpses {
  private list: Corpse[] = [];

  add(c: Corpse) {
    this.list.push(c);
    if (this.list.length > MAX_CORPSES) this.list.shift();
  }

  /** Corpse draws by kind at time t; drops the finished ones. */
  draws(t: number): Map<string, MonsterDraw[]> {
    const out = new Map<string, MonsterDraw[]>();
    this.list = this.list.filter((c) => {
      const d = corpseLook(c, t - c.born);
      if (!d) return false;
      const l = out.get(c.kind) ?? [];
      l.push(d);
      out.set(c.kind, l);
      return true;
    });
    return out;
  }

  get size() {
    return this.list.length;
  }
}
