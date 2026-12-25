// Chonk Sticks' game-over card (feedback 69ff784b): "the game over screen should not scroll".
import { describe, expect, it } from "vitest";
import { MIN_ZOOM, boughtItems, fitCard, fitZoom, itemsCell } from "./summaryItems";

const mk = (tag: string): any => ({ tag, kids: [] as any[], attrs: {} as any, className: "", text: "",
  set textContent(t: string) { this.text = t; this.kids = []; }, get textContent() { return this.text + this.kids.map((k: any) => k.textContent).join(""); },
  setAttribute(k: string, v: string) { this.attrs[k] = v; }, append(...k: any[]) { this.kids.push(...k); } });
const doc = { createElement: mk, createTextNode: (t: string) => ({ tag: "#text", textContent: t }) };
const atlas = { image: "i.png", width: 480, height: 480, frames: { flare: { x: 0, y: 0, w: 160, h: 160 }, wall: { x: 160, y: 0, w: 160, h: 160 } } };

describe("the Items cell: one line of pictures", () => {
  it("a picture an item, the count when more than one, the names in the tooltip", async () => {
    const td = itemsCell(doc, [["flare", 3], ["wall", 1]], "Flare x3, Wall", Promise.resolve(atlas));
    expect(td.textContent).toBe("Flare x3, Wall"); // until the pictures are here
    await Promise.resolve(); await Promise.resolve();
    expect(td.kids.map((k: any) => k.tag)).toEqual(["i", "#text", "i"]);
    expect(td.textContent).toBe("x3");
    expect(td.attrs.title).toBe("Flare x3, Wall");
  });
  it("nothing bought, an unknown item, or no pictures: the text stays", async () => {
    const none = itemsCell(doc, [], "-", Promise.resolve(atlas)), odd = itemsCell(doc, [["rope", 1]], "Rope", Promise.resolve(atlas));
    const lost = itemsCell(doc, [["wall", 1]], "Wall", Promise.reject(new Error("offline")));
    await new Promise((r) => setTimeout(r));
    expect([none, odd, lost].map((t) => t.textContent)).toEqual(["-", "Rope", "Wall"]);
  });
  it("drops malformed rows", () => expect(boughtItems([["wall", 1], ["x", 0], 3, ["y"], [1, 1]])).toEqual([["wall", 1]]));
});

describe("the card fits its window", () => {
  it("shrinks the tables by just what is too tall, never below the floor; 1 when it fits", () => {
    expect(fitZoom(0, 400)).toBe(1);
    expect(fitZoom(-20, 400)).toBe(1);
    expect(400 * fitZoom(37, 400)).toBeLessThanOrEqual(400 - 37);
    expect(fitZoom(390, 400)).toBe(MIN_ZOOM);
  });
  it("a refit starts from full size", () => {
    const set: string[] = [], table = { offsetHeight: 400, scrollWidth: 1000, clientWidth: 1000, style: { setProperty: (_: string, v: string) => set.push(v) } };
    const card: any = { scrollHeight: 500, clientHeight: 460, querySelector: () => table };
    fitCard(card); card.clientHeight = 500; fitCard(card);
    expect(set).toEqual(["1", "0.9", "1"]);
    table.scrollWidth = 1250; fitCard(card); // too wide: the tables shrink sideways too
    expect(set.at(-1)).toBe("0.8");
  });
});
