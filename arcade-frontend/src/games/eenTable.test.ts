// The card shader of the table (eenTable.ts; the gallery keeps its own copy, tested in eenAtlas.test.ts): a GLSL directive mid-line fails
// to compile and no card draws (verifier 2026-12-19, gallery). Every #include starts its own line.
import { describe, expect, it } from "vitest";

describe("Een card shader", () => {
  it("every #include directive starts its own line", async () => {
    // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
    const fs: any = await import("node:fs");
    const src = (f: string) => fs.readFileSync(new URL(f, import.meta.url), "utf8") as string;
    const table = src("./eenTable.ts");
    for (const line of table.split("\n").filter((l) => l.includes("#include"))) expect(line.trimStart().startsWith("#include"), line).toBe(true);
  });

  it("the game table keeps no drawing buffer (F5: the gallery may, the game must not)", async () => {
    // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
    const fs: any = await import("node:fs");
    const src = fs.readFileSync(new URL("./eenTable.ts", import.meta.url), "utf8") as string;
    expect(src).not.toMatch(/preserveDrawingBuffer:\s*true/);
  });
});
