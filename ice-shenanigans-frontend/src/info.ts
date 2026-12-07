// What the lobby shows for this game: pitch, controls, and why it's fun (same text as docs/games/ice-shenanigans.md).
import type { GameInfo } from "@shared/info";

export const INFO: GameInfo = {
  slug: "ice-shenanigans", name: "Ice Shenanigans", accent: "#8fd3f4",
  tagline: "Co-op ice maze. You never stop sliding: you only choose where you face. Snow is death.",
  controls: ["Click (or hold the mouse) to steer · or WASD", "Purple = mirror ice (steering reversed) · blue streaks = fast ice",
    "Slide over a fallen teammate to revive them. All down = lose a continue"],
  fun: "Panicky, hilarious teamwork: one person threading a gap to revive the whole squad, a mirror-ice section that makes everyone steer into a wall. Short levels mean 'one more try' is always right there.",
};
