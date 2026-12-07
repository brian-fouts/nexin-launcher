// Polar Pickup: its own Vite app; shared/web/vite.game.ts wires in the shared code and files.
import { defineConfig } from "vitest/config";
import { gameConfig } from "../shared/web/vite.game";

export default defineConfig(gameConfig(__dirname, {
  slug: "polar-pickup",
  port: 5306,
  assets: ["sfx", "art-textures"],
  polarCoat: true,
}));
