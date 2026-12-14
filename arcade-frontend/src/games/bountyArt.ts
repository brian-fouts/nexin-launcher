// Bounty Hunters' arena, polished (owner: "no dev graphics. nothing can be untextured. every game must feel polished"):
// a moonlit flagstone courtyard (irregular slabs, mortar, the CC0 rock grain), weathered stone walls, potion flasks for
// the health orbs.
import { hash } from "./castleGround";
import { drawRock } from "./chonkArt";

let rock: HTMLImageElement | null = null;
function rockImg(): HTMLImageElement | null {
  if (!rock) { rock = new Image(); rock.src = "/art-textures/ice/rock_color.jpg"; }
  return rock.complete && rock.naturalWidth ? rock : null;
}

let flags: HTMLCanvasElement | null = null;
/** A 320 px tile of irregular flagstones: offset rows of slabs, each its own shade, dark mortar, the rock grain over all. */
export function flagstoneTile(): HTMLCanvasElement | null {
  if (flags) return flags;
  const grain = rockImg();
  if (!grain) return null;
  const S = 320, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1c1d22"; g.fillRect(0, 0, S, S); // mortar
  const rows = 5, rh = S / rows;
  for (let r = 0; r < rows; r++) {
    let x = r % 2 ? -rh * 0.6 : 0, k = 0;
    while (x < S) {
      const w = rh * (0.9 + hash(r, k) * 0.9);
      const v = 70 + hash(k, r + 7) * 28;
      g.fillStyle = `rgb(${v},${v + 2},${v + 8})`;
      g.beginPath(); g.roundRect(x + 2, r * rh + 2, w - 4, rh - 4, 5); g.fill();
      if (x + w > S) { g.beginPath(); g.roundRect(x + 2 - S, r * rh + 2, w - 4, rh - 4, 5); g.fill(); } // wraps
      g.fillStyle = "rgba(255,255,255,.06)"; g.fillRect(x + 4, r * rh + 4, w - 8, 3); // worn top edge
      x += w; k++;
    }
  }
  g.globalCompositeOperation = "overlay"; g.globalAlpha = 0.8;
  g.drawImage(grain, 0, 0, S, S);
  g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  for (let i = 0; i < 40; i++) { // cracks and moss in the joints
    g.fillStyle = i % 3 ? "rgba(0,0,0,.25)" : "rgba(70,100,50,.35)";
    g.beginPath(); g.arc(hash(i, 31) * S, hash(i, 32) * S, 1 + hash(i, 33) * 3, 0, Math.PI * 2); g.fill();
  }
  return (flags = c);
}

/** The courtyard floor with a moonlit vignette. */
export function drawFloor(g2: CanvasRenderingContext2D, w: number, h: number) {
  const t = flagstoneTile();
  g2.fillStyle = (t && g2.createPattern(t, "repeat")) || "#3b3d46";
  g2.fillRect(0, 0, w, h);
  const v = g2.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
  v.addColorStop(0, "rgba(120,140,200,.06)"); v.addColorStop(1, "rgba(0,0,10,.45)");
  g2.fillStyle = v; g2.fillRect(0, 0, w, h);
}

/** The courtyard past the arena walls (unreachable scenery, so the view fills the screen: no pillarbox): the same
 *  flagstones, shaded, over the visible world rect `v` outside the 0..w x 0..h arena. */
export function drawSurround(g2: CanvasRenderingContext2D, v: { x: number; y: number; w: number; h: number }, w: number, h: number) {
  if (v.x >= 0 && v.y >= 0 && v.x + v.w <= w && v.y + v.h <= h) return; // the arena fills the view
  const t = flagstoneTile();
  g2.beginPath();
  g2.rect(v.x, v.y, v.w, v.h);
  g2.rect(w, 0, -w, h); // the arena, wound the other way: a hole (nonzero)
  g2.fillStyle = (t && g2.createPattern(t, "repeat")) || "#3b3d46";
  g2.fill("nonzero");
  g2.fillStyle = "rgba(4,6,12,.55)";
  g2.fill("nonzero");
}

/** A wall: weathered stone (the same rock as Chonk Sticks), a little taller-looking with a top cap. */
export function drawWall(g2: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  drawRock(g2, x, y, w, h);
  g2.fillStyle = "rgba(255,255,255,.08)"; g2.fillRect(x + 3, y + 3, w - 6, Math.min(8, h / 4));
}

/** A health potion: a round glass flask of glowing red, a cork, a soft glow on the floor; it bobs. */
export function drawPotion(g2: CanvasRenderingContext2D, x: number, y: number, now: number) {
  const bob = Math.sin(now / 300) * 2;
  const glow = g2.createRadialGradient(x, y + 6, 2, x, y + 6, 26);
  glow.addColorStop(0, "rgba(255,80,80,.45)"); glow.addColorStop(1, "rgba(255,80,80,0)");
  g2.fillStyle = glow; g2.beginPath(); g2.arc(x, y + 6, 26, 0, Math.PI * 2); g2.fill();
  const yy = y + bob;
  g2.fillStyle = "rgba(220,235,255,.35)"; g2.strokeStyle = "rgba(255,255,255,.7)"; g2.lineWidth = 1.5;
  g2.beginPath(); g2.arc(x, yy, 10, 0, Math.PI * 2); g2.fill(); g2.stroke(); // the glass
  g2.fillRect(x - 3.5, yy - 17, 7, 8); g2.strokeRect(x - 3.5, yy - 17, 7, 8); // the neck
  const liquid = g2.createLinearGradient(x, yy - 6, x, yy + 10);
  liquid.addColorStop(0, "#ff6b6b"); liquid.addColorStop(1, "#a51111");
  g2.fillStyle = liquid; g2.beginPath(); g2.arc(x, yy, 8, -0.2, Math.PI + 0.2); g2.fill();
  g2.fillStyle = "#8b5e34"; g2.fillRect(x - 3, yy - 21, 6, 5); // cork
  g2.fillStyle = "rgba(255,255,255,.8)"; g2.beginPath(); g2.arc(x - 3.5, yy - 3.5, 2, 0, Math.PI * 2); g2.fill(); // shine
}
