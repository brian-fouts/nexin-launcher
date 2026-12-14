// CC0 sound clips (public/sfx, see CREDITS.txt), played with Web Audio. Rate-limited per sound so a big
// fight doesn't turn into noise. Browsers block audio until the first click; mute is remembered.
const FILES = ["whoosh1", "whoosh2", "whoosh3", "thud1", "thud2", "groan1", "groan2", "splash1", "splash2", "anvil",
  "bubbles", "beam", "boom1", "boom2", "boom3", "lowboom1", "lowboom2", "wrench", "zap1", "zap2", "roar", "glass",
  "ice1", "slime1", "gong", "ratchet", "e_boing", "e_cheer", "e_gasp", "e_moneyrain", "e_trombone", "e_kiss",
  "chips1", "chips2", "level", "turn", "e_rimshot", "headshot",
  // Skimmer Skirmish space sounds (Kenney Sci-Fi Sounds, CC0)
  "sk_laser1", "sk_laser2", "sk_ric", "sk_missile", "sk_toss", "sk_blast", "sk_burst", "sk_kill", "sk_hit1", "sk_hit2",
  "sk_portal", "sk_pen", "sk_taken", "sk_return", "sk_capture", "sk_belt",
  // Castle Squabble's Harpy shriek (CC0 barn owl screech, art step 11)
  "harpy_shriek"];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
const lastPlayed = new Map<string, number>();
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
 *  `exact` plays it at `rate` without the random +-6% (a creature voice is never pitched up). */
export function play(name: string, opts: { vol?: number; rate?: number; gap?: number; delay?: number; exact?: boolean } = {}) {
  if (!ctx || !master || muted) return;
  const pick = name.split("|");
  const n = pick[Math.floor(Math.random() * pick.length)];
  const buf = buffers.get(n);
  if (!buf) return;
  const now = ctx.currentTime;
  const gap = opts.gap ?? 0.06;
  if ((lastPlayed.get(name) ?? -1) > now - gap) return;
  lastPlayed.set(name, now);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = (opts.rate ?? 1) * (opts.exact ? 1 : 0.94 + Math.random() * 0.12);
  const g = ctx.createGain();
  g.gain.value = opts.vol ?? 0.7;
  src.connect(g).connect(master);
  src.start(now + Math.max(0, opts.delay ?? 0));
}
