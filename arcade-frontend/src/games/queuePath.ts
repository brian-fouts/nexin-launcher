// Your queued move orders on the ground (owner: "shift+click should queue up a movement action ... every game where you
// control a character, you must be able to queue commands"): a dotted line from you through every waypoint, numbered.

/** The legs to draw: from the character through each queued point, in order. */
export function queueLegs(x: number, y: number, q: number[][] | undefined): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  let px = x, py = y;
  for (const [qx, qy] of q ?? []) { out.push([px, py, qx, qy]); px = qx; py = qy; }
  return out;
}

export function drawQueue(g2: CanvasRenderingContext2D, x: number, y: number, q: number[][] | undefined, now: number, color = "#9be15d") {
  const legs = queueLegs(x, y, q);
  if (!legs.length) return;
  g2.save();
  g2.strokeStyle = color; g2.lineWidth = 2; g2.globalAlpha = 0.8;
  g2.setLineDash([5, 6]); g2.lineDashOffset = -now / 40;
  g2.beginPath();
  for (const [x0, y0, x1, y1] of legs) { g2.moveTo(x0, y0); g2.lineTo(x1, y1); }
  g2.stroke(); g2.setLineDash([]);
  legs.forEach(([, , x1, y1], i) => {
    g2.beginPath(); g2.arc(x1, y1, 6, 0, Math.PI * 2); g2.stroke();
    if (legs.length > 1) { g2.fillStyle = color; g2.font = "bold 10px system-ui"; g2.textAlign = "center"; g2.fillText(String(i + 1), x1, y1 - 9); }
  });
  g2.restore();
}
