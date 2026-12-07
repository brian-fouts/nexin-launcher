// What the lobby shows for this game: pitch, controls, and why it's fun (same text as docs/games/chonk-sticks.md).
import type { GameInfo } from "@shared/info";

export const INFO: GameInfo = {
  slug: "chonk-sticks", name: "Chonk Sticks", accent: "#5bc0eb",
  tagline: "Two banks, one river, hooks on sticks. Drag enemies over and chomp them. Kills make you chonkier.",
  controls: ["WASD move · mouse aim · click (or Space) throw hook", "Center hit = BULLSEYE (instant kill)",
    "Hook a teammate to rescue them · hook river snacks for power-ups · hooks bounce off the top and bottom walls"],
  fun: "Pure skill shots with huge payoffs: a bank-shot bullseye across the river is the best feeling in the arcade. Getting chonkier makes you deadlier but slower, so the leader is always the juiciest target.",
};
