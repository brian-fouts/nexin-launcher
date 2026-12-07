// What the lobby shows for this game: pitch, controls, and why it's fun (same text as docs/games/bling-my-grunt.md).
import type { GameInfo } from "@shared/info";

export const INFO: GameInfo = {
  slug: "bling-my-grunt", name: "Bling My Grunt", accent: "#f2c14e",
  tagline: "Your garage pumps out grunts. Bling them up (swords, helmets, wings, gold chains) and send them at the neighbors.",
  controls: ["Click (or right-click) the map to set your rally point", "Buy bling in the shop (1-8): every grunt shows it",
    "Smash enemy garages. Last garage standing wins"],
  fun: "Watching your scrappy grunts turn into a winged, gold-chained army in real time. Kills pay for more bling, and blinged grunts are worth more when they die, so the rich player is everyone's piñata.",
};
