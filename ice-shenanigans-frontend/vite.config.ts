// Ice Shenanigans: its own Vite app; shared/web/vite.game.ts wires in the shared code and files.
import { defineConfig } from "vitest/config";
import { gameConfig } from "../shared/web/vite.game";

export default defineConfig(gameConfig(__dirname, {
  slug: "ice-shenanigans",
  port: 5305,
  assets: ["sfx", "art-textures"],
  polarCoat: true,
}));
