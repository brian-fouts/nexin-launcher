// Castle Squabble's ground (owner's reference shots: green grass build fields, a cobblestone battlefield between the
// castles). Seamless tiles made once in code; drawn as canvas patterns.

/** A tiny repeatable hash, 0..1. */
export const hash = (a: number, b: number) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };

let grass: HTMLCanvasElement | null = null, cobble: HTMLCanvasElement | null = null;

/** Grass: a mottled green with short blades. */
export function grassTile(size = 128): HTMLCanvasElement {
  if (grass) return grass;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#4a7a2c"; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const x = hash(i, 1) * size, y = hash(i, 2) * size, l = 34 + hash(i, 3) * 22;
    g.strokeStyle = `hsl(${88 + hash(i, 4) * 22}, 48%, ${l}%)`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (hash(i, 5) - 0.5) * 3, y - 2 - hash(i, 6) * 4); g.stroke();
  }
  grass = c;
  return c;
}

/** Cobblestones: rounded grey-brown stones in dark mortar. */
/** Paving (owner: "i dont like the circle bricks. i want them to be rectangular"): rectangular stone blocks laid in a
 *  running bond, each its own shade with a lit top edge and a shadowed bottom edge, dark joints; seamless. */
export function cobbleTile(size = 128): HTMLCanvasElement {
  if (cobble) return cobble;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#2f2a22"; g.fillRect(0, 0, size, size); // joints
  const rows = 6, rh = size / rows, bw = size / 3; // three blocks a row, each row offset by half a block
  for (let j = 0; j < rows; j++) for (let i = -1; i < 4; i++) {
    const x = i * bw + (j % 2) * bw / 2, y = j * rh;
    const l = 34 + hash(i + 7, j) * 14, hue = 32 + hash(i, j + 5) * 8;
    for (const ox of [-size, 0, size]) {
      const gx = x + ox + 1.5, gy = y + 1.5, gw = bw - 3, gh = rh - 3;
      if (gx > size || gx + gw < 0) continue;
      const gr = g.createLinearGradient(0, gy, 0, gy + gh);
      gr.addColorStop(0, `hsl(${hue}, 12%, ${l + 9}%)`); gr.addColorStop(0.5, `hsl(${hue}, 11%, ${l}%)`); gr.addColorStop(1, `hsl(${hue}, 12%, ${l - 9}%)`);
      g.fillStyle = gr; g.beginPath(); g.roundRect(gx, gy, gw, gh, 2); g.fill();
      g.fillStyle = "rgba(0,0,0,.12)"; // wear
      for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(gx + hash(i * 5 + k, j) * gw, gy + hash(i, j * 5 + k) * gh, 0.8 + hash(k, i + j) * 1.4, 0, Math.PI * 2); g.fill(); }
    }
  }
  cobble = c;
  return c;
}
