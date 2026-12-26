import { describe, expect, it } from "vitest";
import { BEST_CLASS, cellClass, teamHeading } from "./summaryLogic";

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
  it("team headings: winners, defeated, and both teams drawn when the time limit ran out", () => {
    expect(teamHeading({ name: "West", won: true, castle: 3000 })).toEqual({ text: "🏆 Winners: West (castle 3000)", cls: "won" });
    expect(teamHeading({ name: "East", won: false, castle: 0 })).toEqual({ text: "Defeated: East (castle 0)", cls: "lost" });
    for (const name of ["West", "East"]) {
      expect(teamHeading({ name, won: false, draw: true, castle: 4000 })).toEqual({ text: `🤝 Draw: ${name} (castle 4000)`, cls: "draw" });
    }
  });
  it("a team without a note or castle gets no empty brackets (Een: 'Defeated: The rest')", () => {
    expect(teamHeading({ name: "The rest", won: false, note: "" })).toEqual({ text: "Defeated: The rest", cls: "lost" });
    expect(teamHeading({ name: "Nobody", won: false, note: "", heading: "Nobody won: no card was played for 5 minutes" })).toEqual({ text: "Nobody won: no card was played for 5 minutes", cls: "lost" });
    const nobody = "Nobody won: no card was played for 5 minutes"; // said once: the result line above the table has it
    expect(teamHeading({ name: "Nobody", won: false, note: "", heading: nobody }, nobody)).toBeNull();
    expect(teamHeading({ name: "Ann", won: true, note: "emptied their hand" }, "Ann wins!")).toEqual({ text: "🏆 Winners: Ann (emptied their hand)", cls: "won" });
    expect(teamHeading({ name: "Nobody", won: false })).toEqual({ text: "Defeated: Nobody", cls: "lost" });
    expect(teamHeading({ name: "Ann", won: true, note: "emptied their hand" })).toEqual({ text: "🏆 Winners: Ann (emptied their hand)", cls: "won" });
  });
});
