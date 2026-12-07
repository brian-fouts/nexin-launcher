// What the lobby shows for this game: pitch, controls, and why it's fun (same text as docs/games/sugar-rush.md).
import type { GameInfo } from "@shared/info";

export const INFO: GameInfo = {
  slug: "sugar-rush", name: "Shroom World", accent: "#b46cff",
  tagline: "A co-op trip through a psychedelic maze. Magic mushrooms are points... and speed. Eat too many and you have a BAD TRIP.",
  controls: ["Click/hold or WASD to walk · leaving the path is death", "Shrooms: +10 points, +trip (faster but twitchier). 100 trip = bad trip",
    "Walk over fallen friends to revive. A golden shroom gives +1 continue"],
  fun: "Greed versus control: every shroom makes you faster, the world breathes harder and the paths feel narrower. Grinning jesters, whirling spirals and your own runaway shadow keep the team scrambling.",
};
