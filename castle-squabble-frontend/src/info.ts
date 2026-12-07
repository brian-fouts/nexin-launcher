// What the lobby shows for this game: pitch, controls, and why it's fun (same text as docs/games/castle-squabble.md).
import type { GameInfo } from "@shared/info";

export const INFO: GameInfo = {
  slug: "castle-squabble", name: "Castle Squabble", accent: "#d1495b",
  tagline: "Build, don't command. Your buildings spawn armies that march on their own. Out-build the other castle.",
  controls: ["Pick a building (1-9), click your build grid to place it", "R = Rescue Strike (once per game, near your castle)",
    "Shift-click your building to sell it (half back)"],
  fun: "You watch the armies clash and read the enemy's mix, then build the counter: goblin shamans' magic beats armored orcs, centaur javelins beat light goblins. Saving your Rescue Strike for the big push at your gate is clutch.",
};
