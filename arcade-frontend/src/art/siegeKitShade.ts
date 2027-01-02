// Nexin Siege: a plain body for the shadow. The sun's shadow is a picture of 5 cm squares, so a strap or a finger never
// shows in it; the corners of a body are drawn together square by square, and only the shadow is drawn from what is left.
// For anything that moves by bones: the men (siegeCrowd.ts) and, the same way, the creatures of the second map.
import * as THREE from "three";

/** m: corners of one bone that lie in one square this big become one */
export const SHADE_CELL = 0.12;

/** What is left of a body whose every corner hangs on bones (skinIndex, skinWeight): the attributes a shadow needs, and its
 *  triangles. Corners are never drawn together across two bones, so it bends as the body does. Plates
 *  of armour (uv1.x over 0) lie 3 cm off him and are left out. */
export function plainBody(g: THREE.BufferGeometry, cell = SHADE_CELL): { from: number[]; at: number[]; index: number[] } {
  const pos = g.getAttribute("position"), si = g.getAttribute("skinIndex"), sw = g.getAttribute("skinWeight"), worn = g.getAttribute("uv1"), n = pos.count;
  const of = new Map<string, number>(), to = new Int32Array(n), sum: number[][] = [], seen = new Set<string>();
  for (let i = 0; i < n; i++) {
    if (worn && worn.getX(i) > 0) { to[i] = -1; continue; }
    let b = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, b)) b = k;
    const key = [si.getComponent(i, b), Math.floor(pos.getX(i) / cell + 0.5), Math.floor(pos.getY(i) / cell + 0.5), Math.floor(pos.getZ(i) / cell + 0.5)].join();
    let c = of.get(key); if (c === undefined) { c = of.size; of.set(key, c); sum.push([0, 0, 0, 0]); }
    to[i] = c; const p = `${c},${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    if (seen.has(p)) continue; // a corner that is there twice for its paint counts once
    seen.add(p); const s = sum[c]; s[0] += pos.getX(i); s[1] += pos.getY(i); s[2] += pos.getZ(i); s[3]++;
  }
  const at = sum.flatMap((s) => [s[0] / s[3], s[1] / s[3], s[2] / s[3]]), from = sum.map(() => -1), near = sum.map(() => Infinity);
  for (let i = 0; i < n; i++) { const c = to[i]; if (c < 0) continue; const d = (pos.getX(i) - at[c * 3]) ** 2 + (pos.getY(i) - at[c * 3 + 1]) ** 2 + (pos.getZ(i) - at[c * 3 + 2]) ** 2; if (d < near[c]) { near[c] = d; from[c] = i; } }
  const index: number[] = [], had = new Set<string>(), many = g.index ? g.index.count : n, corner = (i: number) => to[g.index ? g.index.getX(i) : i];
  for (let i = 0; i < many; i += 3) {
    const a = corner(i), b = corner(i + 1), c = corner(i + 2); if (a < 0 || a === b || b === c || a === c) continue;
    const k = a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b], key = k.join(); // the same one again adds nothing
    if (!had.has(key)) { had.add(key); index.push(...k); }
  }
  return { from, at, index };
}

/** The body with its plain one behind it in the same lists: no extra thing to draw. Give the mesh it is for to castPlain(). */
export function withPlain(g: THREE.BufferGeometry, out: THREE.BufferGeometry, names: readonly string[], plain: ReturnType<typeof plainBody>, source = g): number {
  const n = g.getAttribute("position").count, body = g.index ? g.index.count : n, add = plain.from.length;
  for (const k of names) {
    const a = g.getAttribute(k) as THREE.BufferAttribute | undefined, s = source.getAttribute(k); if (!a || !s) continue;
    const Kind = (a.array as Float32Array).constructor as new (n: number) => Float32Array, b = new THREE.BufferAttribute(new Kind((n + add) * a.itemSize), a.itemSize, a.normalized);
    for (let i = 0; i < n; i++) for (let c = 0; c < a.itemSize; c++) b.setComponent(i, c, a.getComponent(i, c));
    for (let i = 0; i < add; i++) for (let c = 0; c < a.itemSize; c++) b.setComponent(n + i, c, k === "position" ? plain.at[i * 3 + c] : s.getComponent(plain.from[i], c));
    out.setAttribute(k, b);
  }
  const index = new (n + add > 65535 ? Uint32Array : Uint16Array)(body + plain.index.length);
  for (let i = 0; i < body; i++) index[i] = g.index ? g.index.getX(i) : i;
  plain.index.forEach((c, i) => { index[body + i] = n + c; });
  out.setIndex(new THREE.BufferAttribute(index, 1)); return body;
}
/** the eye is shown the first `body` of its corners, the sun the rest */
export function castPlain(m: THREE.Mesh, body: number): void {
  const g = m.geometry; g.setDrawRange(0, body);
  m.onBeforeShadow = () => { g.setDrawRange(body, Infinity); }; m.onAfterShadow = () => { g.setDrawRange(0, body); };
}
