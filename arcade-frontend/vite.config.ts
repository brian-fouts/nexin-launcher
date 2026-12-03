import { defineConfig } from "vitest/config";

export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5300,
    allowedHosts: true,
    proxy: {
      "/api": { target: process.env.ARCADE_BACKEND_URL || "http://localhost:8030", changeOrigin: true },
      "/ws": { target: process.env.ARCADE_BACKEND_URL || "http://localhost:8030", ws: true },
    },
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
