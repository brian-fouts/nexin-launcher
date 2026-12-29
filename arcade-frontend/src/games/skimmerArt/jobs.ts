// Skimmer Skirmish art: the generation jobs, pure (no DOM), run in a worker at load (worker.ts) so the main thread
// never stalls (artist step 9 fix 1: generation was 300-430 ms per set on the main thread). Each job returns named
// RGBA8 images ready for putImageData, plus their anchors. Tests and worker-less hosts run the same jobs in place.
import { type Img, toRGBA8 } from "./px";
import { shipLayers } from "./ships";
import { fxLayers } from "./fx";
import { powerLayers } from "./power";
import {
  PORTAL_HUES, conveyorBelt, deckDetails, flagToken, grainTexture, grimeTexture, softGlow, standPedestal, standRing,
  switchBase, teleporterPad, vortex,
} from "./platform";
import { GALAXY, paintGalaxyLayer } from "./galaxy";
import { NEUTRAL, TEAMS } from "./ships";

export interface Pic { w: number; h: number; px: Uint8ClampedArray; ax: number; ay: number; s?: number; hx?: number; hy?: number }
export type Pics = Record<string, Pic>;
export type Job = { kind: "ships"; teams: number[] } | { kind: "fx"; teams: number[] } | { kind: "power"; teams: number[] } | { kind: "platform" } | { kind: "galaxy" };

export const TOKEN_FRAMES = 12;
/** Colour index of the platform's team-coloured pieces: 0..3 teams, 4 = neutral (5 = the switch's idle cyan). */
export const COLS = [...TEAMS.map((t) => t.body), NEUTRAL.body];

const pic = (im: Img, ax = 0, ay = 0, extra: Partial<Pic> = {}): Pic => ({ w: im.w, h: im.h, px: toRGBA8(im), ax, ay, ...extra });

export function runJob(job: Job): Pics {
  const out: Pics = {};
  if (job.kind === "ships") for (const [k, l] of shipLayers(job.teams)) out[k] = pic(l.im, l.ax, l.ay, { hx: l.hx, hy: l.hy });
  else if (job.kind === "fx") for (const [k, l] of fxLayers(job.teams)) out[k] = pic(l.im, l.ax, l.ay, { s: l.s });
  else if (job.kind === "power") for (const [k, l] of powerLayers(job.teams)) out[k] = pic(l.im, l.ax, l.ay, { s: l.s });
  else if (job.kind === "galaxy") GALAXY.forEach((l, i) => { out["layer" + i] = pic(paintGalaxyLayer(l.kind, l.px, l.seed)); });
  else {
    const ds = deckDetails();
    for (const k in ds) out["detail." + k] = pic(ds[k].im, ds[k].ox, ds[k].oy);
    out.grain = pic(grainTexture()); out.grime = pic(grimeTexture()); out.belt = pic(conveyorBelt());
    PORTAL_HUES.forEach((h, i) => { out["vortex" + i] = pic(vortex(h)); out["pad" + i] = pic(teleporterPad(h).im); });
    out.pedestal = pic(standPedestal()); out.switchBase = pic(switchBase());
    COLS.forEach((c, i) => {
      out["standRing" + i] = pic(standRing(c)); out["tokenGlow" + i] = pic(softGlow(c, 11));
      for (let f = 0; f < TOKEN_FRAMES; f++) out[`token${i}.${f}`] = pic(flagToken(c, f, TOKEN_FRAMES));
    });
    [...COLS, "#bff3ff"].forEach((c, i) => { out["switchGlow" + i] = pic(softGlow(c, 7, 0.9)); });
  }
  return out;
}
/** The transferable buffers of a job's result (the worker hands them over without copying). */
export const buffers = (p: Pics) => Object.values(p).map((x) => x.px.buffer as ArrayBuffer);
