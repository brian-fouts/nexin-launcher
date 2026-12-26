// Of Fire and Fang villager titles (art brief "skills" 13): the atlas every label is drawn from, the size and place of a
// label in screen pixels, and the pure rule that picks which ones a huddle shows. The game and the Menagerie hold the same
// file (arcade-frontend/src/art, matchmaker-frontend/src/pages).

const TRADES = ['Lumberjack', 'Mason', 'Hunter', 'Carpenter', 'Blacksmith', 'Archer', 'Swordfighter', 'Axe fighter', 'Pike fighter']
/** The 18 texts in atlas order: the left column the titles, the right one the same with "Master " in front. */
export const TITLES: readonly string[] = [...TRADES, ...TRADES.map((t) => 'Master ' + t)]
export const TITLE_ATLAS = { w: 512, h: 256, cols: 2, rows: 9, cellW: 256, cellH: 28, font: 24, edge: 2 } as const
/** The HUD's serif (hud.css --hud-serif), bold. */
export const TITLE_SERIF = 'Georgia, "Palatino Linotype", "Book Antiqua", serif'
export const TITLE_BONE = '#e4dac4', TITLE_EDGE = '#0c0c0c'
/** CSS px of the text on screen, px above the drawn head (selected: above the top of the brass marker, which grows with the view), opacity, fade seconds. */
export const TITLE_LOOK = { px: 12, phonePx: 11, above: 8, aboveMark: 3, day: 0.9, night: 0.75, fade: 0.2, pad: 4, max: 12, phoneMax: 6 } as const

/** A text's cell in the atlas, px from the top left. */
export function titleCell(i: number): { x: number; y: number; w: number; h: number } {
  return { x: Math.floor(i / TITLE_ATLAS.rows) * TITLE_ATLAS.cellW, y: (i % TITLE_ATLAS.rows) * TITLE_ATLAS.cellH, w: TITLE_ATLAS.cellW, h: TITLE_ATLAS.cellH }
}

type Ctx = Pick<CanvasRenderingContext2D, 'clearRect' | 'measureText' | 'strokeText' | 'fillText' | 'font' | 'textAlign' | 'textBaseline' | 'lineJoin' | 'lineWidth' | 'strokeStyle' | 'fillStyle'>
/** Draws the whole atlas (a 512 x 256 canvas; call it once, after the font is ready) and gives each text's drawn width in
 *  atlas px, its dark edge included. A text too wide for its cell is narrowed to fit, never cut. */
export function drawTitleAtlas(g: Ctx): number[] {
  const { w, h, cellW, cellH, font, edge } = TITLE_ATLAS, room = cellW - 2 * edge - 2
  g.clearRect(0, 0, w, h)
  g.font = `bold ${font}px ${TITLE_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'
  g.lineWidth = 2 * edge; g.strokeStyle = TITLE_EDGE; g.fillStyle = TITLE_BONE
  return TITLES.map((t, i) => {
    const c = titleCell(i), x = c.x + cellW / 2, y = c.y + cellH / 2, tw = Math.min(room, g.measureText(t).width)
    g.strokeText(t, x, y, room); g.fillText(t, x, y, room)
    return Math.ceil(tw) + 2 * edge
  })
}

/** Is this play view a phone's (CSS px)? */
export const titlePhone = (w: number, h: number) => w < 600 || h < 320
/** CSS px per atlas px. */
export const titleScale = (phone: boolean) => (phone ? TITLE_LOOK.phonePx : TITLE_LOOK.px) / TITLE_ATLAS.font

export interface Box { x0: number; y0: number; x1: number; y1: number }
/** A label's box in CSS px: centred over the head's top (selected: over the brass marker's top), `atlasW` its text's width in the atlas. */
export function titleBox(headX: number, headTopY: number, atlasW: number, selected: boolean, phone: boolean): Box {
  const k = titleScale(phone), hw = atlasW * k / 2, y1 = headTopY - (selected ? TITLE_LOOK.aboveMark : TITLE_LOOK.above)
  return { x0: headX - hw, y0: y1 - TITLE_ATLAS.cellH * k, x1: headX + hw, y1 }
}

/** One titled villager this player sees now: `head` his drawn head on screen, `d2` his distance to the hero (any unit, squared). */
export interface Titled { id: number; box: Box; head: Box; selected: boolean; d2: number }
const touch = (a: Box, b: Box, by: number) => a.x0 - by <= b.x1 && a.x1 + by >= b.x0 && a.y0 - by <= b.y1 && a.y1 + by >= b.y0
/** Which labels show (brief 13): selected first, then those already shown, then the nearest to the hero; one shows only
 *  inside the view, at least 4 px clear of every label already picked, and unselected ones never over a selected head. */
export function pickTitles(all: readonly Titled[], shown: ReadonlySet<number>, view: { w: number; h: number }): number[] {
  const rank = (t: Titled) => (t.selected ? 0 : shown.has(t.id) ? 1 : 2)
  const max = titlePhone(view.w, view.h) ? TITLE_LOOK.phoneMax : TITLE_LOOK.max, heads = all.filter((t) => t.selected).map((t) => t.head)
  const out: Titled[] = []
  for (const t of all.slice().sort((a, b) => rank(a) - rank(b) || a.d2 - b.d2 || a.id - b.id)) {
    if (out.length >= max) break
    const b = t.box
    if (b.x0 < 0 || b.y0 < 0 || b.x1 > view.w || b.y1 > view.h) continue
    if (!t.selected && heads.some((h) => touch(b, h, 0))) continue
    if (out.every((o) => !touch(b, o.box, TITLE_LOOK.pad))) out.push(t)
  }
  return out.map((t) => t.id)
}
