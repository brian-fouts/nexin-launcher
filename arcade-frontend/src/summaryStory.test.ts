import { describe, expect, it } from "vitest";
import { STORY_MAX, storyBlock, storyLines } from "./summaryStory";

/** A tiny DOM stand-in (vitest runs in Node). */
function fakeDoc() {
  const make = (tag: string): any => {
    const n: any = { tag, className: "", textContent: "", children: [] as any[], append(...c: any[]) { n.children.push(...c); } };
    return n;
  };
  return { createElement: make } as any;
}

describe("the results story (step 9)", () => {
  it("keeps strings only, trimmed, at most 6", () => {
    const sum = { story: ["Ada was caught outside at night near the Hollow", 3, "", " A wall broke to a bear ", ...Array(10).fill("x")] };
    const l = storyLines(sum);
    expect(l[0]).toBe("Ada was caught outside at night near the Hollow");
    expect(l[1]).toBe("A wall broke to a bear");
    expect(l.length).toBe(STORY_MAX);
    expect(storyLines({})).toEqual([]);
    expect(storyLines({ story: "<b>x</b>" })).toEqual([]);
  });
  it("renders a heading and one list item per line as text", () => {
    const b: any = storyBlock(fakeDoc(), { story: ["<img src=x onerror=alert(1)>", "Hal found Vlad's nest near the Hollow"] });
    expect(b.className).toBe("summary-story");
    const [h, ul] = b.children;
    expect(h.textContent).toBe("How it went");
    expect(ul.children.map((li: any) => li.textContent)).toEqual(["<img src=x onerror=alert(1)>", "Hal found Vlad's nest near the Hollow"]);
    expect(storyBlock(fakeDoc(), { story: [] })).toBeNull();
  });
});
