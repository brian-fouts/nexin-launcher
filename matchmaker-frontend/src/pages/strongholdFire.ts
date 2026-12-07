// What each tower does when the Stronghold's "Firing" is on (owner: the button didn't do anything): its real Tower
// Defense attack, aimed at a practice dummy walking a circle round it. Pure (tested); strongholdScene draws it.

export type FireMode = 'tracer' | 'beam' | 'jet' | 'projectile' | 'lightning' | 'ping' | 'oil' | 'aura' | 'arrow'
export type Fire = { mode: FireMode; every: number; kind?: string; speed?: number; splash?: number; color?: string }

/** Per tower type: how it attacks, how often (seconds), and for shots what flies (effects.ts projectile kinds). */
export const FIRE: Record<string, Fire> = {
  machine_gun: { mode: 'tracer', every: 0.09 },
  laser: { mode: 'beam', every: 0 },
  flamethrower: { mode: 'jet', every: 0 },
  cannon: { mode: 'projectile', every: 1.3, kind: 'shell', speed: 45, splash: 7, color: '#ffb347' },
  ice: { mode: 'projectile', every: 1.0, kind: 'ice', speed: 38, splash: 5, color: '#bff2ff' },
  rocket: { mode: 'projectile', every: 1.6, kind: 'rocket', speed: 30, splash: 8, color: '#ffb347' },
  slime: { mode: 'projectile', every: 1.1, kind: 'slime', speed: 32, splash: 3, color: '#7fe04a' },
  plague: { mode: 'projectile', every: 1.5, kind: 'plague', speed: 18, splash: 4, color: '#5fd02c' },
  tesla: { mode: 'lightning', every: 0.55 },
  marker: { mode: 'ping', every: 1.6 },
  oil: { mode: 'oil', every: 2.2 },
  beacon: { mode: 'aura', every: 0.12 },
  arrow: { mode: 'arrow', every: 0.8, speed: 60 },
}

/** How a tower fires (machine-gun tracers if unknown). */
export const fireOf = (type: string): Fire => FIRE[type] ?? FIRE.machine_gun

/** Shots due in a frame from `t - dt` to `t` at one per `every` seconds (0: continuous, never discrete shots). */
export function shotsDue(t: number, dt: number, every: number): number {
  if (every <= 0) return 0
  return Math.max(0, Math.floor(t / every) - Math.floor((t - dt) / every))
}

/** Where the practice dummy stands at time t: walking a circle of radius `r` round the tower; `aim` faces it. */
export function dummyAt(t: number, r: number): { x: number; z: number; aim: number } {
  const aim = t * 0.25
  return { x: Math.cos(aim) * r, z: Math.sin(aim) * r, aim }
}

/** Flight: fraction 0..1 of the way after `age` seconds at `speed` over `dist`; >= 1 means it has hit. */
export const flight = (age: number, speed: number, dist: number) => (age * speed) / Math.max(1e-3, dist)

/** An arrow's height along its flight (a lob: up and down again), from `y0` to `y1`, peaking `lift` above the line. */
export const arc = (k: number, y0: number, y1: number, lift: number) => y0 + (y1 - y0) * k + 4 * lift * k * (1 - k)
