// Sounds: CC0/CC BY recordings in public/sfx (credits in public/sfx/CREDITS.txt). Emotes and teases are sounds
// (owner); at most 4 reaction sounds overlap, and everyone has their own mute.
import type { GameEvent } from "../net/protocol";

export const TEASE_ICONS: Record<string, string> = {
  clock: "⏰", crickets: "🦗", snore: "😴", drumroll: "🥁", foghorn: "📯", rooster: "🐓", kazoo: "🎺", yawn: "🥱",
  musicbox: "🎶", oogah: "🚗",
};
export const EMOTE_ICONS: Record<string, string> = {
  cheer: "🙌", clap: "👏", trombone: "📉", laugh: "😂", gasp: "😱", boing: "🤪", kiss: "😘",
  burp: "🤢", fart: "💨", gg: "🔔",
  // owner 2026-12-20: rimshot and moneyrain rejected; with no icon here their tiles are gone and they play nothing
};

/** The table sounds for a batch of game events. */
export function soundsFor(events: GameEvent[]): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e.e === "hand_start") out.push("shuffle");
    else if (e.e === "street") out.push("flip");
    else if (e.e === "win") out.push("chipsbig");
    else if (e.e === "level") out.push("blinds_up"); // a chip rack set down on the felt
    else if (e.e === "action") {
      if (e.all_in) out.push("chipsbig");
      else if (e.action === "fold") out.push("fold");
      else if (e.action === "check") out.push("check");
      else if (e.action === "call") out.push("chips1");
      else out.push("chips2");
    }
  }
  return [...new Set(out)];
}

const MAX_REACTIONS = 4;
let muted = typeof localStorage !== "undefined" && localStorage.getItem("holdem.muted") === "1";
const playing = new Set<HTMLAudioElement>();

export function isMuted() {
  return muted;
}
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem("holdem.muted", m ? "1" : "0"); } catch { /* private mode */ }
  if (m) for (const a of playing) a.pause();
}

/** Owner 2026-12-20: "i categorically reject everything for holdem". Every Hold'em sound is to be replaced, so the
 *  table plays nothing until new recordings are picked and OK'd. Set back to true with the new set. */
export const SOUNDS_ON = false;

export function play(name: string, opts: { reaction?: boolean; volume?: number } = {}) {
  if (!SOUNDS_ON) return;
  if (muted || typeof Audio === "undefined") return;
  if (opts.reaction && playing.size >= MAX_REACTIONS) return;
  const a = new Audio(`/sfx/${name}.mp3`);
  a.volume = opts.volume ?? (opts.reaction ? 0.8 : 0.6);
  if (opts.reaction) {
    playing.add(a);
    a.addEventListener("ended", () => playing.delete(a));
    a.addEventListener("error", () => playing.delete(a));
  }
  a.play().catch(() => playing.delete(a));
}
