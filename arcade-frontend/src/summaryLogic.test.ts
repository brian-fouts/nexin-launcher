import { describe, expect, it } from "vitest";
import { BEST_CLASS, cellClass } from "./summaryLogic";

describe("game-over summary table (Castle Squabble, Chonk Sticks)", () => {
  const best = { k: 5, gold: 900, lost: 7 };
  it("marks each column's best value, never 'lost'", () => {
    expect(cellClass("k", { k: 5 }, best)).toBe(BEST_CLASS);
    expect(cellClass("k", { k: 4 }, best)).toBe("");
    expect(cellClass("lost", { lost: 7 }, best)).toBe("");
    expect(cellClass("d", { d: 0 }, { d: 0 })).toBe("");
  });
  it("the best-value class isn't styled anywhere outside the summary (the old 'top' hit the header's flex rule)", async () => {
    const fs: any = await import(/* @vite-ignore */ ["node", "fs"].join(":"));
    const css: string = fs.readFileSync(new URL("./style.css", import.meta.url), "utf8");
    expect(BEST_CLASS).not.toBe("top");
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.split("{")[0]).join(",").split(",").map((x) => x.trim());
    const hits = selectors.filter((sel) => new RegExp(`\\.${BEST_CLASS}\\b`).test(sel));
    expect(hits.length).toBeGreaterThan(0);
    for (const sel of hits) expect(sel.startsWith(".summary ")).toBe(true);
  });
});
