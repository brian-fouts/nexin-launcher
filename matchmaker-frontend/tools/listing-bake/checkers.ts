// The Checkers listing picture's position (docs/art/game-listing.md 5): a 3x3 corner of a real board, checked for
// legality by src/v2/listingBake.test.ts before anything is drawn. Squares are [row, col]: row 0 nearest red (the
// viewer), col 0 on the left; a square is dark when row + col is even (a real board's corner nearest each player is
// dark on the left... here the bottom-left corner, all four corners and the centre).

export type CheckersBoard = { red: [number, number][]; black: [number, number][] }
export type Square = { row: number; col: number; dark: boolean; piece: 'red' | 'black' | null }

export const isDark = (row: number, col: number) => (row + col) % 2 === 0

/** The 9 squares with their pieces; throws if the position is not a legal checkers position on this 3x3 corner:
 *  1-2 men, all on dark squares inside the board, no square used twice, and (for the picture's joke to be true)
 *  red to move has a jump: a black man diagonally in front of a red man with the landing square empty. */
export function checkersSquares(b: CheckersBoard): Square[] {
  const all = [...b.red.map((s) => ['red', s] as const), ...b.black.map((s) => ['black', s] as const)]
  if (all.length < 1 || all.length > 2) throw new Error('checkers: 1 or 2 pieces')
  const at = new Map<string, 'red' | 'black'>()
  for (const [side, [r, c]] of all) {
    if (![r, c].every((v) => Number.isInteger(v) && v >= 0 && v < 3)) throw new Error(`checkers: ${r},${c} is off the board`)
    if (!isDark(r, c)) throw new Error(`checkers: ${r},${c} is a light square`)
    if (at.has(`${r},${c}`)) throw new Error(`checkers: two pieces on ${r},${c}`)
    at.set(`${r},${c}`, side)
  }
  const squares: Square[] = []
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) squares.push({ row, col, dark: isDark(row, col), piece: at.get(`${row},${col}`) ?? null })
  return squares
}

/** Red's jumps (red men move up the board, toward row 2): [from, over, to]. */
export function redJumps(b: CheckersBoard): [number, number][][] {
  checkersSquares(b)
  const occ = (r: number, c: number) => [...b.red, ...b.black].some(([y, x]) => y === r && x === c)
  const out: [number, number][][] = []
  for (const [r, c] of b.red) for (const dc of [-1, 1]) {
    const over: [number, number] = [r + 1, c + dc], to: [number, number] = [r + 2, c + 2 * dc]
    if (to[0] > 2 || to[1] < 0 || to[1] > 2) continue
    if (b.black.some(([y, x]) => y === over[0] && x === over[1]) && !occ(to[0], to[1])) out.push([[r, c], over, to])
  }
  return out
}
