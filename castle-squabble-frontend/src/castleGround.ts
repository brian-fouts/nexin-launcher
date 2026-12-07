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
export function cobbleTile(size = 128): HTMLCanvasElement {
  if (cobble) return cobble;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#4b4437"; g.fillRect(0, 0, size, size);
  const n = 8, s = size / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = (i + 0.5 + (j % 2) * 0.5) * s, cy = (j + 0.5) * s;
    const l = 38 + hash(i, j) * 16, rx = s * (0.4 + hash(i + 9, j) * 0.08), ry = s * (0.36 + hash(i, j + 9) * 0.08);
    for (const ox of [-size, 0, size]) { // wrap round the edge: seamless
      const gr = g.createRadialGradient(cx + ox - rx * 0.3, cy - ry * 0.4, 1, cx + ox, cy, rx * 1.1);
      gr.addColorStop(0, `hsl(35, 14%, ${l + 12}%)`); gr.addColorStop(1, `hsl(35, 12%, ${l - 8}%)`);
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(cx + ox, cy, rx, ry, hash(i, j + 3) - 0.5, 0, Math.PI * 2); g.fill();
    }
  }
  cobble = c;
  return c;
}
