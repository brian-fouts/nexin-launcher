import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5200,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: process.env.HOLDEM_BACKEND_URL || "http://localhost:8020",
        changeOrigin: true,
      },
      "/ws": {
        target: process.env.HOLDEM_BACKEND_URL || "http://localhost:8020",
        ws: true,
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
