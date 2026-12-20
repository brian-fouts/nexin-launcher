import { describe, expect, it } from "vitest";
import { catchTexts } from "./chonkCatchLogic";

describe("step 12: one number at the catch", () => {
  it("draws CHOMP and the catch total once", () => {
    const t = catchTexts({ n: 95.4 });
    expect(t.map((x) => x.text)).toEqual(["CHOMP", "-95"]);
    expect(t.filter((x) => x.text.startsWith("-")).length).toBe(1);
  });
  it("draws no number when nothing was taken (older servers send no n)", () => {
    expect(catchTexts({}).map((x) => x.text)).toEqual(["CHOMP"]);
    expect(catchTexts({ n: 0 }).map((x) => x.text)).toEqual(["CHOMP"]);
  });
});
