// What the lobby shows for this game: pitch, controls, and why it's fun (same text as docs/games/polar-pickup.md).
import type { GameInfo } from "@shared/info";

export const INFO: GameInfo = {
  slug: "polar-pickup", name: "Polar Pickup", accent: "#b8f2e6",
  tagline: "Escape the ice with your team and rescue stranded penguins. No boots, no steering.",
  controls: ["Click/hold or WASD to steer (only with BOOTS on ice)", "Touch a penguin: it follows you to the exit for bonus points",
    "Checkpoints bring fallen teammates back"],
  fun: "Bootless sections turn sliding into aiming puzzles, and dragging a conga line of penguins through seal patrols is ridiculous and tense. The team decides together: play safe or go for every penguin.",
};
