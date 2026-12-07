// Tests of the shared frontend code alone (scripts/test-frontend.sh shared/web). The games' own tests run in each game.
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { environment: "node", include: ["src/**/*.test.ts"] } });
