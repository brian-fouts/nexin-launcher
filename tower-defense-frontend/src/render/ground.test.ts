import { describe, expect, it } from "vitest";
import { SURFACES, TILE_M, textureUrl } from "./ground";

describe("realistic ground", () => {
  it("every surface has a photo colour + normal texture, and all are credited CC0", async () => {
    // @ts-expect-error: no @types/node here; vitest runs in node
    const { readdirSync } = await import("node:fs");
    const files: string[] = readdirSync(new URL("../../public/textures", import.meta.url));
    for (const s of SURFACES) {
      expect(files).toContain(`${s}_color.jpg`);
      expect(files).toContain(`${s}_normal.jpg`);
      expect(textureUrl(s, "color")).toBe(`/textures/${s}_color.jpg`);
      expect(TILE_M[s]).toBeGreaterThan(2); // metres: real-world scale, not a cartoon repeat
    }
    expect(files).toContain("sky.hdr");
    const credits = (await import("../../public/textures/CREDITS.txt?raw")).default as string;
    for (const s of SURFACES) expect(credits).toMatch(new RegExp(`^${s}: .*CC0`, "m"));
  });

  it("the shader hooks still match three.js (a three upgrade must not silently drop the textures)", async () => {
    const chunk = (await import("three/src/renderers/shaders/ShaderChunk/normal_fragment_maps.glsl.js?raw")).default as string;
    expect(chunk).toContain("vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;");
    const src = (await import("./ground.ts?raw")).default as string;
    expect(src).toContain('"#include <map_fragment>"');
    // The helpers sample the mask (\`map\`), so they must come after three declares it, or the shader fails to compile
    // and the ground silently disappears (2026-12-03).
    expect(src).toContain('.replace("#include <map_pars_fragment>", \`#include <map_pars_fragment>');
    expect(src).not.toContain('.replace("#include <common>"');
  });
});
