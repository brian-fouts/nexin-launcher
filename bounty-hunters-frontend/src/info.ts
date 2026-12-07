// What the lobby shows for this game: pitch, controls, and why it's fun (same text as docs/games/bounty-hunters.md).
import type { GameInfo } from "@shared/info";

export const INFO: GameInfo = {
  slug: "bounty-hunters", name: "Bounty Hunters", accent: "#e8b04a",
  tagline: "Stealth arena deathmatch. Daggers in the back hit double. Hunt whoever wears the crown.",
  controls: ["WASD move · mouse aim · click throw dagger", "Space dash · Q cloak · E decoy",
    "A 3-kill streak puts a BOUNTY on you: claiming it is worth 3 points"],
  fun: "Every fight is a mind game: was that a decoy? Is the cloaked guy behind me? The bounty crown turns the leader into everyone's target, so nobody stays on top for long.",
};
