// What each game sound is made of: recorded CC0 clips (public/sfx, cut by tools/sfx/cut.py), layered, pitched and
// filtered (owner: real sounds, not synthesized; layers and filters on top are welcome).
import CLIPS from "../../public/sfx/clips.json";

export type Layer = {
  clips: string[]; // one is picked at random each time
  gain: number;
  rate: [number, number]; // playback rate range: < 1 lower and slower, > 1 higher and faster
  delay?: number; // seconds after the first layer
  lowpass?: number; // Hz
  highpass?: number; // Hz
};

export const CLIP_LENGTHS: Record<string, number> = CLIPS;

/**
 * Where a looping clip ends. An mp3 carries a few ms of encoder padding at its end; some decoders keep it, and a loop
 * that plays it gets a gap every turn. When the buffer is longer than the clip's real length by no more than padding,
 * loop at the real length (clips.json); otherwise loop the whole buffer.
 */
export function loopEndFor(clip: string, bufferSeconds: number): number {
  const len = CLIP_LENGTHS[clip];
  return len && len < bufferSeconds && bufferSeconds - len < 0.06 ? len : bufferSeconds;
}

export const RECIPES: Record<string, Layer[]> = {
  gun: [{ clips: ["gun1", "gun2", "gun3"], gain: 0.55, rate: [0.92, 1.08] }],
  cannon: [
    { clips: ["cannon1"], gain: 0.8, rate: [0.9, 1.05] }, // a recorded low cannon (pass B; owner OK 2026-12-20, one take)
    { clips: ["lowboom1"], gain: 0.9, rate: [0.9, 1.1] },
  ],
  boom: [
    { clips: ["boom1", "boom2", "boom3"], gain: 0.8, rate: [0.85, 1.1] },
    { clips: ["lowboom2"], gain: 0.7, rate: [0.9, 1.1] },
  ],
  rocket: [
    { clips: ["whoosh2"], gain: 0.6, rate: [0.6, 0.75] },
    { clips: ["torch"], gain: 0.5, rate: [0.9, 1.0] }, // the motor: a rocket launch whoosh (pass B)
  ],
  ice: [{ clips: ["whoosh1", "whoosh3"], gain: 0.5, rate: [0.85, 1.1] }],
  frost: [{ clips: ["ice1"], gain: 0.55, rate: [0.9, 1.05] }], // deep lake-ice cracks (pass B; owner OK 2026-12-20, one take)
  shatter: [
    { clips: ["glass"], gain: 0.7, rate: [0.9, 1.05] }, // a large ice chunk breaking over deep cracks (pass B)
    { clips: ["ice2"], gain: 0.5, rate: [0.8, 1.0] },
    { clips: ["lowboom1"], gain: 0.6, rate: [1.0, 1.2] },
  ],
  slime: [{ clips: ["slime1", "slime2"], gain: 0.55, rate: [0.9, 1.05] }],
  plague: [
    { clips: ["bubbles"], gain: 0.45, rate: [0.9, 1.0] }, // thick bubbling (pass B)
    { clips: ["slime2"], gain: 0.3, rate: [0.85, 0.95] },
  ],
  oil: [
    { clips: ["splash1"], gain: 0.55, rate: [0.85, 1.0] }, // a deep splosh (pass B; owner OK 2026-12-20, one take)
    { clips: ["slime1"], gain: 0.4, rate: [0.8, 0.9] },
  ],
  zap: [
    // the owner's arc laser (Epidemic Sound, docs/art/sounds-game-start.md A8): shot 1 only (owner 2026-12-20: arc4
    // rejected; of the approved shots, one is kept)
    { clips: ["arc1"], gain: 0.4, rate: [0.95, 1.05] },
  ],
  die: [
    // a last gasp: a dying groan or an exhale, alone (owner 9826b80d: the body thud under it is gone for good; the
    // voice is 0.8 dB up so a death is as loud as before)
    { clips: ["groan1", "groan2", "sigh"], gain: 0.55, rate: [0.85, 1.15] },
  ],
  build: [
    // owner 2026-12-20: the wrench is rejected; ratchet + anvil carry the build
    { clips: ["ratchet"], gain: 0.35, rate: [0.9, 1.1] },
    { clips: ["anvil"], gain: 0.4, rate: [0.7, 0.8], delay: 0.6 }, // deeper anvil file (ring 1.68 kHz): heard ~1.18-1.35 kHz, ~3 semitones below the last ~1.4-1.6 (owner: still too high)
  ],
  blaze: [{ clips: ["whoomp"], gain: 0.8, rate: [0.85, 1.0] }],
  scream: [{ clips: ["scream"], gain: 1.0, rate: [0.9, 1.3] }],
  tick: [{ clips: ["tick"], gain: 0.7, rate: [1, 1] }],
  trumpet: [
    // a wave starts: one war drum hit (a recorded bass tom, a little slowed for weight). Owner: the bugle call was
    // too busy; the gong is gone for good (2026-12-19).
    { clips: ["wardrum"], gain: 0.9, rate: [0.8, 0.8] },
  ],
};

/** Continuous sounds while towers fire: layers that loop, faded by how many towers are at it. */
export const LOOPS: Record<"laser" | "flame", Layer[]> = {
  laser: [
    // pass B (owner: replace anything high-pitched): a rushing, gritty plasma beam texture (no steady note, no hum),
    // two different stretches of it, the second a little lower, instead of the saucer warble and the thin beam
    // shimmer. Not an electric hum (owner: no transformer buzz); the 60 Hz high-pass keeps out low rumble, and
    // loopEndFor skips the mp3 end padding so the loop has no gap at its seam.
    { clips: ["saucer"], gain: 0.5, rate: [1, 1], highpass: 60 },
    { clips: ["beam"], gain: 0.25, rate: [1, 1], highpass: 60 },
  ],
  flame: [
    { clips: ["roar"], gain: 0.6, rate: [0.8, 0.8] },
    { clips: ["fire"], gain: 0.5, rate: [1, 1] },
  ],
};

export type Voice = { clip: string; gain: number; rate: number; delay: number; lowpass?: number; highpass?: number };

/** The concrete clips to play for one sound: a clip and a rate picked within each layer's choices. */
export function voicesFor(kind: string, rand: () => number = Math.random): Voice[] {
  return (RECIPES[kind] ?? []).map((l) => ({
    clip: l.clips[Math.floor(rand() * l.clips.length)],
    gain: l.gain,
    rate: l.rate[0] + (l.rate[1] - l.rate[0]) * rand(),
    delay: l.delay ?? 0,
    lowpass: l.lowpass,
    highpass: l.highpass,
  }));
}

/** How long a sound lasts (for the per-sound voice limits). */
export function soundLength(voices: Voice[]): number {
  return Math.max(0.05, ...voices.map((v) => v.delay + (CLIP_LENGTHS[v.clip] ?? 0.5) / v.rate));
}
