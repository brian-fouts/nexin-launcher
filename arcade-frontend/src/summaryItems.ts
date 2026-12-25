// The game-over table's Items cell as pictures (Chonk Sticks, feedback 69ff784b: "the game over screen should not
// scroll ... a lot of these things are too tall"): what a chonk bought was a sentence that wrapped over many lines, so
// each row is now one line of the shop's item pictures with counts, the names in the tooltip. And the last step that
// makes a dense card fit: the tables shrink a little on a very low window instead of scrolling.
import type { Atlas } from "./games/shopLogic";
import { spriteCss } from "./games/shopLogic";
import type { Doc } from "./summaryUpgrades";

/** The picture's size in the table (px): a row stays one text line high. */
export const ITEM_PX = 18;
/** The tables never shrink below this. */
export const MIN_ZOOM = 0.6;

/** [item key, how many bought], dropping anything malformed. */
export function boughtItems(it: unknown): [string, number][] {
  return Array.isArray(it) ? it.filter((r): r is [string, number] =>
    Array.isArray(r) && typeof r[0] === "string" && Number.isInteger(r[1]) && r[1] > 0) : [];
}

/** The cell: a picture an item, "x3" after it when more than one was bought; `names` (the server's text) is the tooltip
 *  and what shows if the pictures don't load. "-" when nothing was bought. */
export function itemsCell(doc: Doc, it: unknown, names: string, atlas: Promise<Atlas>) {
  const td = doc.createElement("td"), rows = boughtItems(it);
  td.className = "items";
  td.setAttribute("title", names);
  td.textContent = names;
  if (rows.length) atlas.then((a) => {
    if (!rows.every(([k]) => a.frames[k])) return;
    td.textContent = "";
    for (const [k, n] of rows) {
      const s = spriteCss(a, a.frames[k], ITEM_PX), pic = doc.createElement("i");
      pic.className = "item";
      pic.setAttribute("style", `width:${s.w}px;height:${s.h}px;background-image:url("${a.image}");background-size:${s.size};background-position:${s.pos}`);
      td.append(pic);
      if (n > 1) td.append(doc.createTextNode(`x${n}`));
    }
    const card = td.closest?.(".card.dense");
    if (card) fitCard(card); // (narrower than the names it was measured with)
  }).catch(() => { /* the names stay */ });
  return td;
}

/** How much the tables (`table` px high, or wide) must shrink for a card whose content is `over` px too big: 1 = it fits. */
export function fitZoom(over: number, table: number): number {
  if (!(over > 0) || !(table > 0)) return 1;
  return Math.max(MIN_ZOOM, Math.floor(((table - over) / table) * 100) / 100);
}

/** Fits a dense card in its window: its tables at full size, or shrunk just enough that nothing scrolls. */
export function fitCard(card: HTMLElement): void {
  const table = card.querySelector<HTMLElement>(".summary.dense");
  if (!table) return;
  table.style.setProperty("zoom", "1");
  const z = Math.min(fitZoom(card.scrollHeight - card.clientHeight, table.offsetHeight),
    fitZoom(table.scrollWidth - table.clientWidth, table.scrollWidth));
  if (z < 1) table.style.setProperty("zoom", String(z));
}
