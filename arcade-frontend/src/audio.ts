// CC0 sound clips (public/sfx, see CREDITS.txt), played with Web Audio. Rate-limited per sound so a big
// fight doesn't turn into noise. Browsers block audio until the first click; mute is remembered.
import { stored } from "./storage";
export const FILES = ["whoosh1", "whoosh2", "whoosh3", "groan1", "groan2", "splash1", "anvil",
  "bubbles", "beam", "boom1", "boom2", "boom3", "lowboom1", "lowboom2", "roar",
  "slime1", "ratchet", "e_boing", "e_cheer", "e_trombone",
  "chips1", "chips2", "heal", "flag_return", "turn",
  // pass B (docs/art/sounds-game-start.md): ratchet, chips, wrench, slime1, splash, bubbles, turn, e_boing, headshot,
  // e_moneyrain, e_cheer, beam, the sk2_* set and ff_stone/ff_wall_break are Epidemic files (private-sfx/arcade)
  // owner 2026-12-20: wrench, start_drum and e_moneyrain rejected, no longer loaded or played; headshot rejected for
  // Chonk; of approved takes only one is kept (splash1, chonk_bounce1, chonk_catch2), the others are not loaded
  // owner 2026-12-19: the gong and zap1 are gone for good (start, flag taken, shots, teleport, power-up)
  // owner 9826b80d: the two old death thuds are gone for good, deleted from every game (bannedSounds.test.ts)
  // 2026-12-19 pass A (docs/art/sounds-game-start.md): a war drum starts the round, a powder flare for CtF power-ups
  "flag", "powder_flare", "turret", "magic", "teleport",
  // Skimmer Skirmish: Epidemic laser shots in the ricochet's family (pass B; private-sfx/arcade)
  "sk2_laser1", "sk2_laser2", "sk2_laser3", "sk2_ric1", "sk2_ric2", "sk2_seeker", "sk2_seeker_hit", "sk2_toss", "sk2_burst", "sk2_hit",
  "sk2_kill", "sk2_capture", "sk2_taken", "sk2_return", "sk2_portal", "sk2_pen", "sk2_belt", "sk2_obelisk",
  // ... and the owner's own recordings (2026-12-25): special picks and the low-hull warning
  "skimmer_bouncy", "skimmer_missile", "skimmer_grenade", "skimmer_armor_critical",
  // Ice Shenanigans only: wood and glass in C major pentatonic (same brief)
  "ice_die", "ice_revive", "ice_checkpoint", "ice_milestone", "ice_teleport", "ice_boost", "ice_pickup", "ice_finish",
  "ice_level", "ice_out", "ice_gameover",
  // Castle Squabble's Harpy shriek (CC0 barn owl screech, art step 11)
  "harpy_shriek",
  // Chonk Sticks: the owner's Epidemic picks (2026-12-19; tools/sfx/chonk_set.py, files in private-sfx/arcade)
  "chonk_throw", "chonk_hooked", "chonk_death", "chonk_bounce1", "chonk_revive",
  // Chonk step 10 (docs/art/chonk-sounds.md): the layered catch, save, snag, snack, buy, bite
  "chonk_catch2", "chonk_save", "chonk_snag", "chonk_snack", "chonk_buy", "chonk_bite",
  // the HEADSHOT announcer (the owner's own recording, 2026-12-25)
  "chonk_headshot"];

/** Skimmer Skirmish's power-up sounds (docs/art/skimmer-skirmish.md "Power-ups" 9): not in FILES, so no other game and no
 *  match without power-ups loads them. The game calls loadClips(SKIMMER_POWER_CLIPS) once its room has the option on. */
export const SKIMMER_POWER_CLIPS = ["sk2_power", "sk2_emp", "sk2_emp_hit", "sk2_gas", "sk2_well"] as const;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
const lastPlayed = new Map<string, number>();
/** CTO A2 (docs/tech/feedback-2026-12-17.md): the same clip (or "a|b" group) never twice within MIN_GAP s, and at most
 *  MAX_VOICES sounds at once: when full, the oldest sound is stopped so the newest is heard (CTO G10, 2026-12-20). */
export const MIN_GAP = 0.06;
export const MAX_VOICES = 8;
const groups = new Map<string, AudioBufferSourceNode>(); // the last sound of each `group`
const volumes = new WeakMap<AudioBufferSourceNode, GainNode>(); // of those, to let one die away
const live: AudioBufferSourceNode[] = []; // one-shots sounding (or scheduled) now, oldest first
/** Loops sounding now (Fang's ambience, torches, burn, fire): together they take one voice slot (A2 "loops count once"). */
let loopsOn = 0;
/** Loops audible now, each counted (tests: together they hold one voice slot). */
export const loopSlots = () => loopsOn;
/** Sounds playing now (tests). */
export const playing = () => live.length;
/** The audio context once a click or key unlocked it (null before): a game's own loader waits for it. */
export const audioCtx = () => ctx;
const loading = new Set<string>();
let muted = stored.getItem("arcade-muted") === "1";

export function isMuted() { return muted; }
export function setMuted(m: boolean) {
  muted = m;
  stored.setItem("arcade-muted", m ? "1" : "0");
  if (master) master.gain.value = m ? 0 : 0.6;
}

export function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
    void loadClips(FILES);
  }
  if (ctx.state === "suspended") ctx.resume();
}

/** Fetches and decodes clips not yet in (each once per page, even when asked again while in flight). FILES load at
 *  unlock for every game; a game's own set (Of Fire and Fang's ff_*) loads only when that game asks, after unlock. */
export function loadClips(names: readonly string[]): Promise<void> {
  if (!ctx) return Promise.resolve();
  const c = ctx;
  return Promise.all(names.filter((f) => !buffers.has(f) && !loading.has(f)).map((f) => {
    loading.add(f);
    return fetch(`/sfx/${f}.mp3`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b))
      .then((buf) => { buffers.set(f, buf); }).catch(() => {}).finally(() => loading.delete(f));
  })).then(() => {});
}

/** Whether a clip is decoded and ready. */
export const hasClip = (name: string) => buffers.has(name);

/** Play a clip; `name` may be "a|b|c" to pick one at random. `delay` (s) starts it later (one decoded buffer, no fetch);
 *  `exact` plays it at `rate` without the random +-6% (a creature voice is never pitched up; a tonal clip stays on its
 *  game's scale). `gap` (s, at least MIN_GAP) is the least time between two plays of `name`.
 *  `group`: a new sound of a group stops the one still playing (quick weapon switches never talk over each other). */
export function play(name: string, opts: { vol?: number; rate?: number; gap?: number; delay?: number; exact?: boolean; pan?: number; group?: string } = {}) {
  if (!ctx || !master || muted) return;
  const pick = name.split("|");
  const n = pick[Math.floor(Math.random() * pick.length)];
  const buf = buffers.get(n);
  if (!buf) return;
  const now = ctx.currentTime;
  const gap = Math.max(MIN_GAP, opts.gap ?? MIN_GAP);
  if ((lastPlayed.get(name) ?? -1) > now - gap || (lastPlayed.get(n) ?? -1) > now - MIN_GAP) return;
  lastPlayed.set(name, now); lastPlayed.set(n, now);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = (opts.rate ?? 1) * (opts.exact ? 1 : 0.94 + Math.random() * 0.12);
  const g = ctx.createGain();
  g.gain.value = opts.vol ?? 0.7;
  const pan = opts.pan && ctx.createStereoPanner ? ctx.createStereoPanner() : null; // stereo position (Fang: screen x)
  if (pan) { pan.pan.value = Math.max(-1, Math.min(1, opts.pan!)); src.connect(g).connect(pan).connect(master); }
  else src.connect(g).connect(master);
  if (opts.group) {
    const old = groups.get(opts.group), i = old ? live.indexOf(old) : -1;
    if (i >= 0) {
      live.splice(i, 1);
      old!.onended = null;
      try { old!.stop(); } catch { /* already ended */ }
    }
    groups.set(opts.group, src); volumes.set(src, g);
  }
  while (live.length && live.length + (loopsOn > 0 ? 1 : 0) >= MAX_VOICES) { // full: the oldest makes room
    const old = live.shift()!;
    old.onended = null;
    try { old.stop(); } catch { /* already ended */ }
  }
  if (live.length + (loopsOn > 0 ? 1 : 0) >= MAX_VOICES) return; // only loops left (MAX_VOICES 1)
  live.push(src);
  src.onended = () => { const i = live.indexOf(src); if (i >= 0) live.splice(i, 1); };
  src.start(now + Math.max(0, opts.delay ?? 0));
}

/** A seamless loop (the whole buffer, its seam cross-faded by the artist) at volume 0 until `set`: made once, then
 *  only its gain and pan move (no allocation a frame). Every loop goes through the master gain, so mute silences it.
 *  All loops that are audible together take one voice slot of MAX_VOICES. null until the clip is decoded. */
/** Lets a group's sound die away at once (in `s` seconds, so it doesn't click), when what it belongs to is over early. */
export function stopGroup(group: string, s = 0.08) {
  const src = groups.get(group);
  if (!ctx || !src || !live.includes(src)) return;
  groups.delete(group);
  volumes.get(src)!.gain.setTargetAtTime(0, ctx.currentTime, s / 4);
  try { src.stop(ctx.currentTime + s); } catch { /* already ended */ }
}

export interface LoopVoice { set(vol: number, pan?: number): void; stop(): void; readonly vol: number }
export function loopVoice(name: string): LoopVoice | null {
  const buf = buffers.get(name);
  if (!ctx || !master || !buf) return null;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const g = ctx.createGain();
  g.gain.value = 0;
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (p) src.connect(g).connect(p).connect(master); else src.connect(g).connect(master);
  src.start(ctx.currentTime, Math.random() * buf.duration); // loops of one clip never run in step
  let on = false, stopped = false;
  return {
    get vol() { return g.gain.value; },
    set(vol: number, pan = 0) {
      if (stopped) return;
      g.gain.value = vol;
      if (p) p.pan.value = pan;
      const now = vol > 0.0005;
      if (now !== on) { on = now; loopsOn += on ? 1 : -1; }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      if (on) { on = false; loopsOn--; }
      try { src.stop(); } catch { /* never started */ }
      src.disconnect();
    },
  };
}
