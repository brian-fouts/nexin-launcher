// CC0 sound clips (public/sfx, see CREDITS.txt), played with Web Audio. Rate-limited per sound so a big
// fight doesn't turn into noise. Browsers block audio until the first click; mute is remembered.
export const FILES = ["whoosh1", "whoosh2", "whoosh3", "thud1", "thud2", "groan1", "groan2", "splash1", "splash2", "anvil",
  "bubbles", "beam", "boom1", "boom2", "boom3", "lowboom1", "lowboom2", "wrench", "zap1", "zap2", "roar", "glass",
  "ice1", "slime1", "gong", "ratchet", "e_boing", "e_cheer", "e_gasp", "e_moneyrain", "e_trombone", "e_kiss",
  "chips1", "chips2", "level", "turn", "e_rimshot", "headshot",
  // Skimmer Skirmish: soft harmonic clips in D minor pentatonic (docs/art/arcade-sounds.md, CC0 VCSL)
  "sk2_laser1", "sk2_laser2", "sk2_laser3", "sk2_ric", "sk2_seeker", "sk2_seeker_hit", "sk2_toss", "sk2_burst", "sk2_hit1",
  "sk2_hit2", "sk2_kill", "sk2_capture", "sk2_taken", "sk2_return", "sk2_portal", "sk2_pen", "sk2_belt", "sk2_obelisk",
  // Ice Shenanigans only: wood and glass in C major pentatonic (same brief)
  "ice_die", "ice_revive", "ice_checkpoint", "ice_milestone", "ice_teleport", "ice_boost", "ice_pickup", "ice_finish",
  "ice_level", "ice_out", "ice_gameover",
  // Castle Squabble's Harpy shriek (CC0 barn owl screech, art step 11)
  "harpy_shriek"];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
const lastPlayed = new Map<string, number>();
/** CTO A2 (docs/tech/feedback-2026-12-17.md): the same clip (or "a|b" group) never twice within MIN_GAP s, and at most
 *  MAX_VOICES sounds at once (a big fight drops the extra ones instead of piling up). */
export const MIN_GAP = 0.06;
export const MAX_VOICES = 8;
let voices = 0;
/** Sounds playing now (tests). */
export const playing = () => voices;
let muted = localStorage.getItem("arcade-muted") === "1";

export function isMuted() { return muted; }
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem("arcade-muted", m ? "1" : "0");
  if (master) master.gain.value = m ? 0 : 0.6;
}

export function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
    for (const f of FILES) {
      fetch(`/sfx/${f}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx!.decodeAudioData(b))
        .then((buf) => buffers.set(f, buf)).catch(() => {});
    }
  }
  if (ctx.state === "suspended") ctx.resume();
}

/** Play a clip; `name` may be "a|b|c" to pick one at random. `delay` (s) starts it later (one decoded buffer, no fetch);
 *  `exact` plays it at `rate` without the random +-6% (a creature voice is never pitched up; a tonal clip stays on its
 *  game's scale). `gap` (s, at least MIN_GAP) is the least time between two plays of `name`. */
export function play(name: string, opts: { vol?: number; rate?: number; gap?: number; delay?: number; exact?: boolean } = {}) {
  if (!ctx || !master || muted) return;
  const pick = name.split("|");
  const n = pick[Math.floor(Math.random() * pick.length)];
  const buf = buffers.get(n);
  if (!buf) return;
  const now = ctx.currentTime;
  const gap = Math.max(MIN_GAP, opts.gap ?? MIN_GAP);
  if ((lastPlayed.get(name) ?? -1) > now - gap || (lastPlayed.get(n) ?? -1) > now - MIN_GAP) return;
  if (voices >= MAX_VOICES) return;
  lastPlayed.set(name, now); lastPlayed.set(n, now);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = (opts.rate ?? 1) * (opts.exact ? 1 : 0.94 + Math.random() * 0.12);
  const g = ctx.createGain();
  g.gain.value = opts.vol ?? 0.7;
  src.connect(g).connect(master);
  voices++;
  src.onended = () => { voices = Math.max(0, voices - 1); };
  src.start(now + Math.max(0, opts.delay ?? 0));
}
