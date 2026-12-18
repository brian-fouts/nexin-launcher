import { describe, expect, it } from "vitest";
import { COMPASS_DIRS, MARKER_EMBLEM, MARKER_STYLE, compassGlyph, markerEmblemSvg } from "./fangIcons";

describe("step 7 marker emblems and compass (art 7.1, 7.2)", () => {
  it("live vs last known differ by fill and tint; brief colours; nothing neon", () => {
    expect(MARKER_STYLE.vampireLive).toMatchObject({ emblem: "fangs", fill: true, tint: "#a8443a", iron: "#3d3f42" });
    expect(MARKER_STYLE.vampireLast).toMatchObject({ emblem: "fangs", fill: false, tint: "#8a857b", alpha: 0.7, iron: "#2e2f31" });
    expect(MARKER_STYLE.humanLast).toMatchObject({ emblem: "hood", fill: false, tint: "#8a857b", iron: "#2e2f31" });
  });
  it("step 8.5: evidence is a bone mound outline on iron, the enchanted creature a filled moss paw", () => {
    expect(MARKER_STYLE.evidence).toMatchObject({ emblem: "mound", fill: false, tint: "#8a857b", iron: "#3d3f42" });
    expect(MARKER_STYLE.creature).toMatchObject({ emblem: "paw", fill: true, tint: "#6f8a4a", iron: "#3d3f42" });
    expect(MARKER_EMBLEM.paw.match(/M/g)).toHaveLength(5);
  });
  it("emblem paths stay inside their 14 x 14 box", () => {
    for (const d of Object.values(MARKER_EMBLEM)) {
      const n = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
      expect(n.length).toBeGreaterThan(6);
      for (const v of n) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(14); }
    }
  });
  it("outline emblems stroke 1.5 px, filled ones fill; no glow or filters", () => {
    expect(markerEmblemSvg("vampireLast")).toContain('stroke-width="1.5"');
    expect(markerEmblemSvg("vampireLive")).toContain('fill="#a8443a"');
    for (const k of ["vampireLive", "vampireLast", "humanLast", "evidence", "creature"] as const) expect(markerEmblemSvg(k)).not.toMatch(/filter|blur|glow/);
  });
  it("the compass is 16 px, its needle turned to each of 8 directions", () => {
    const all = COMPASS_DIRS.map((d) => compassGlyph(d));
    expect(new Set(all).size).toBe(8);
    for (const [i, g] of all.entries()) { expect(g).toContain('width="16" height="16"'); expect(g).toContain(`rotate(${i * 45} 8 8)`); expect(g).not.toMatch(/filter|blur/); }
  });
});
