// Battle LOD merge (docs/art/castle-squabble.md "Step 10 brief", docs/art/README.md "Battle LODs"): one Castle Squabble
// character as loadCharacter makes it (gear hidden, weapon in the fist, code clips, tail pinned) turned into ONE skinned
// primitive with ONE material: every visible mesh (the weapon too, skinned 100 % to the bone that holds it) in rest-pose
// space, every member's colour (its map times its colour, or a flat swatch) packed into one atlas, and what the members'
// materials used to say per vertex in `_MASK` (x armour = castleUnitTier armourMask, y owner paint, z metalness,
// w roughness). Runs in the browser (tools/battle-lod/build.ts), never in the game.
import * as THREE from "three";

export type Member = { mat: THREE.MeshStandardMaterial; paint: boolean };
export type MergeOut = { mesh: THREE.SkinnedMesh; atlas: HTMLCanvasElement; emissive: HTMLCanvasElement | null;
  stats: { pad, members: string[]; atlasPx: [number, number]; vertsIn: number; vertsOut: number; trisIn: number; trisOut: number } };

const lin2s = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const s2lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** A texture's pixels (RGBA 0..255) at its own size (at most `max`). */
function pixels(t: THREE.Texture, max = 1024): ImageData {
  const im = t.image as CanvasImageSource & { width: number; height: number };
  const w = Math.min(max, im.width), h = Math.min(max, im.height);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(im, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}

/** Sample `img` at uv (glTF: v down, no flip), wrapping; RGBA 0..1. */
function sample(img: ImageData, u: number, v: number): [number, number, number, number] {
  const x = Math.min(img.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * img.width)));
  const y = Math.min(img.height - 1, Math.max(0, Math.floor((v - Math.floor(v)) * img.height)));
  const i = (y * img.width + x) * 4, d = img.data;
  return [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, d[i + 3] / 255];
}

type Rect = { x: number; y: number; w: number; h: number };
/** Shelf-packs rects (sizes multiples of 8) with `pad` px of gutter into the smallest power-of-two square-ish atlas. */
function pack(sizes: [number, number][], pad: number, max = 1024): { rects: Rect[]; W: number; H: number } {
  const order = sizes.map((s, i) => i).sort((a, b) => sizes[b][1] - sizes[a][1] || sizes[b][0] - sizes[a][0]);
  for (let W = 64; W <= max; W *= 2) for (const H of [W / 2, W]) {
    if (H < 32) continue;
    const rects: Rect[] = new Array(sizes.length);
    let x = 0, y = 0, row = 0, ok = true;
    for (const i of order) {
      const [w, h] = sizes[i], cw = w + 2 * pad, ch = h + 2 * pad;
      if (cw > W) { ok = false; break; }
      if (x + cw > W) { x = 0; y += row; row = 0; }
      if (y + ch > H) { ok = false; break; }
      rects[i] = { x: x + pad, y: y + pad, w, h };
      x += cw; row = Math.max(row, ch);
    }
    if (ok) return { rects, W, H };
  }
  throw new Error("battle-lod: the members do not fit a 1024² atlas");
}

/** Writes `src` (w x h RGBA floats, sRGB 0..1) into `dst` at r, extending its edge pixels `pad` px all round (dilated
 *  gutter: no seam at the 1/4 mip). */
function blit(dst: ImageData, r: Rect, src: Float32Array, pad: number) {
  for (let y = -pad; y < r.h + pad; y++) for (let x = -pad; x < r.w + pad; x++) {
    const sx = Math.min(r.w - 1, Math.max(0, x)), sy = Math.min(r.h - 1, Math.max(0, y));
    const X = r.x + x, Y = r.y + y;
    if (X < 0 || Y < 0 || X >= dst.width || Y >= dst.height) continue;
    const s = (sy * r.w + sx) * 4, d = (Y * dst.width + X) * 4;
    for (let k = 0; k < 4; k++) dst.data[d + k] = Math.round(Math.min(1, Math.max(0, src[s + k])) * 255);
  }
}

const SWATCH = 8;
/** How much of a member's AO map goes into the atlas colour (three applies AO to the ambient light only; tuned on the A/B). */
export const AO = { share: 0.5 };
/** `orm`: roughness and metalness per texel in their own atlas (same layout; G roughness, B metalness: glTF's
 *  metallicRoughness texture), the normal atlas then keeps its real z. For kinds whose metal and roughness maps are
 *  both the detail (Minotaur: metal map bimodal, 0 or ~0.7; per vertex or with only one per texel, A/B 1.2-3 % off).
 *  Otherwise the normal atlas' blue carries the roughness per texel. */
export const ORM = { on: false };
const PAD = 4;

/**
 * Merges the visible meshes of `model` (loadCharacter's, at rest) into one skinned primitive. `armour`: armourMask's
 * output over the same meshes in traverse order. `member(m)`: the material of a mesh's group and whether it takes the
 * owner's paint. `drop(v)`: leave a vertex's triangles out (the archer's spare arrow). `bindTo`: the bone a rigid
 * (unskinned) mesh is skinned to (its nearest ancestor bone). Returns the mesh, parented nowhere, its skeleton bound at
 * the rest pose, plus the atlas canvases.
 */
export function mergeCharacter(model: THREE.Object3D, meshes: THREE.Mesh[], armour: Float32Array,
  isPaint: (m: THREE.Material) => boolean, dropBone: RegExp | null, root: THREE.Object3D): MergeOut {
  model.updateMatrixWorld(true);
  // ---- members: every distinct material ----
  const mats: THREE.MeshStandardMaterial[] = [];
  const matOf = (m: THREE.Mesh, gi: number) => { const list = Array.isArray(m.material) ? m.material : [m.material]; return (list[gi] ?? list[0]) as THREE.MeshStandardMaterial; };
  for (const m of meshes) {
    const groups = m.geometry.groups.length ? m.geometry.groups : [{ materialIndex: 0 }];
    for (const g of groups) { const mt = matOf(m, g.materialIndex ?? 0); if (!mats.includes(mt)) mats.push(mt); }
  }
  // ---- the atlas: a member's map (times its colour, its AO a little) or a flat swatch ----
  const imgs = mats.map((mt) => (mt.map ? pixels(mt.map) : null));
  const ems = mats.map((mt) => (mt.emissiveMap ? pixels(mt.emissiveMap) : null));
  const aos = mats.map((mt) => (mt.aoMap ? pixels(mt.aoMap) : null));
  const mrs = mats.map((mt) => (mt.roughnessMap ?? mt.metalnessMap ? pixels((mt.roughnessMap ?? mt.metalnessMap)!) : null));
  const nrms = mats.map((mt) => (mt.normalMap ? pixels(mt.normalMap) : null));
  // a member's rect: its map's size (or its normal map's), else a flat swatch
  const sizes = mats.map((mt, i): [number, number] => { const im = imgs[i] ?? nrms[i]; return im ? [Math.ceil(im.width / 8) * 8, Math.ceil(im.height / 8) * 8] : [SWATCH, SWATCH]; });
  const textured = (i: number) => !!(imgs[i] ?? nrms[i]);
  // texel share by what the player sees: if the members do not fit 1024², the small ones (by surface) shrink first
  // (teeth, eyes), down to 64 px, then everything halves
  const area = mats.map(() => 0);
  for (const m of meshes) {
    const g = m.geometry, p = g.attributes.position, idx = g.index, cnt = idx ? idx.count : p.count;
    const groups = g.groups.length ? g.groups : [{ start: 0, count: cnt, materialIndex: 0 }];
    const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3();
    for (const gr of groups) {
      const mi = mats.indexOf(matOf(m, gr.materialIndex ?? 0));
      for (let k = gr.start; k + 2 < Math.min(cnt, gr.start + gr.count); k += 3) {
        A.fromBufferAttribute(p, idx ? idx.getX(k) : k); B.fromBufferAttribute(p, idx ? idx.getX(k + 1) : k + 1); Cc.fromBufferAttribute(p, idx ? idx.getX(k + 2) : k + 2);
        area[mi] += B.sub(A).cross(Cc.sub(A)).length() / 2;
      }
    }
  }
  const main = area.indexOf(Math.max(...area));
  let packed: ReturnType<typeof pack> | null = null;
  for (const cap of [Infinity, 256, 128, 64]) {
    const sz = sizes.map((s, i): [number, number] => i === main ? s : [Math.min(s[0], cap), Math.min(s[1], cap)]);
    try { packed = pack(sz, PAD); sizes.splice(0, sizes.length, ...sz); break; } catch { /* smaller */ }
  }
  while (!packed) { for (const s of sizes) { s[0] = Math.max(SWATCH, s[0] / 2); s[1] = Math.max(SWATCH, s[1] / 2); } try { packed = pack(sizes, PAD); } catch { /* halve again */ } }
  // the widest gutter the same atlas size allows (map zoom samples deep mips: a 4 px gutter is gone by mip 3 and the
  // neighbour member bleeds in; Fire Dragon at map zoom: 2.3 % off)
  let pad = PAD;
  for (const p of [32, 16, 8]) { try { const t = pack(sizes, p); if (t.W <= packed.W && t.H <= packed.H) { packed = t; pad = p; break; } } catch { /* narrower */ } }
  const { rects, W, H } = packed;
  // a shrunk member's maps, filtered down to its rect (not point-sampled)
  const fit = (im: ImageData | null, w: number, h: number) => {
    if (!im || (im.width === w && im.height === h)) return im;
    const a = document.createElement("canvas"); a.width = im.width; a.height = im.height; a.getContext("2d")!.putImageData(im, 0, 0);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true })!; g.imageSmoothingQuality = "high"; g.drawImage(a, 0, 0, w, h);
    return g.getImageData(0, 0, w, h);
  };
  mats.forEach((_, i) => { const r = rects[i]; imgs[i] = fit(imgs[i], r.w, r.h); nrms[i] = fit(nrms[i], r.w, r.h); ems[i] = fit(ems[i], r.w, r.h); aos[i] = fit(aos[i], r.w, r.h); });
  const atlasC = document.createElement("canvas"); atlasC.width = W; atlasC.height = H;
  const ag = atlasC.getContext("2d")!;
  const atlas = ag.createImageData(W, H);
  const anyEm = mats.some((mt) => mt.emissiveMap || mt.emissive.getHex() !== 0);
  const emC = anyEm ? document.createElement("canvas") : null;
  if (emC) { emC.width = W; emC.height = H; }
  const emI = emC ? emC.getContext("2d")!.createImageData(W, H) : null;
  // the normal atlas, same layout (measured: dropping the normal maps changed 6 % of the Orc's lit pixels by > 24/255 at
  // game zoom; kept, the A/B is 0 %): members without one get the flat normal; a normalScale other than +-1 is baked in
  // its blue channel carries the roughness per texel (the shader rebuilds the normal's z from x, y): a member's
  // roughness map (Minotaur, Fire Dragon) is detail a per-vertex value loses (A/B: 2-3 % of pixels off)
  const anyN = nrms.some(Boolean) || mrs.some(Boolean);
  const nC = anyN ? document.createElement("canvas") : null;
  if (nC) { nC.width = W; nC.height = H; }
  const nI = nC ? nC.getContext("2d")!.createImageData(W, H) : null;
  const ns = mats.find((m) => m.normalMap)?.normalScale.clone() ?? new THREE.Vector2(1, 1);
  const oC = ORM.on && mrs.some(Boolean) ? document.createElement("canvas") : null;
  if (oC) { oC.width = W; oC.height = H; }
  const oI = oC ? oC.getContext("2d")!.createImageData(W, H) : null;
  mats.forEach((mt, i) => {
    const r = rects[i], src = new Float32Array(r.w * r.h * 4), esrc = new Float32Array(r.w * r.h * 4), nsrc = new Float32Array(r.w * r.h * 4), osrc = new Float32Array(r.w * r.h * 4);
    const kx = mt.normalScale.x / ns.x, ky = mt.normalScale.y / ns.y;
    const paint = isPaint(mt);
    const c = paint ? new THREE.Color(1, 1, 1) : mt.color; // a paint member's colour is the side's (castleVat: diffuse = vPaint)
    const e = mt.emissive.clone().multiplyScalar(mt.emissiveIntensity);
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const u = (x + 0.5) / r.w, v = (y + 0.5) / r.h, o = (y * r.w + x) * 4;
      const t = imgs[i] ? sample(imgs[i]!, u, v) : [1, 1, 1, 1];
      const aoT = aos[i] ? 1 + (sample(aos[i]!, u, v)[0] - 1) * mt.aoMapIntensity : 1, ao = oI ? 1 : 1 + (aoT - 1) * AO.share; // (ORM: the occlusion stays an aoMap, R)
      src[o] = lin2s(s2lin(t[0]) * c.r * ao); src[o + 1] = lin2s(s2lin(t[1]) * c.g * ao); src[o + 2] = lin2s(s2lin(t[2]) * c.b * ao);
      src[o + 3] = t[3] * mt.opacity;
      if (nI) {
        const nt = nrms[i] ? sample(nrms[i]!, u, v) : [0.5, 0.5, 1, 1];
        nsrc[o] = 0.5 + (nt[0] - 0.5) * kx; nsrc[o + 1] = 0.5 + (nt[1] - 0.5) * ky; nsrc[o + 2] = ORM.on ? nt[2] : mt.roughness * (mrs[i] && mt.roughnessMap ? sample(mrs[i]!, u, v)[1] : 1);
        if (oI) { const s = mrs[i] ? sample(mrs[i]!, u, v) : [1, 1, 1, 1]; osrc[o] = aoT; osrc[o + 1] = mt.roughness * (mt.roughnessMap ? s[1] : 1); osrc[o + 2] = mt.metalness * (mt.metalnessMap ? s[2] : 1); osrc[o + 3] = 1; } nsrc[o + 3] = 1;
      }
      if (emI) {
        const et = ems[i] ? sample(ems[i]!, u, v) : [1, 1, 1, 1];
        esrc[o] = lin2s(Math.min(1, s2lin(et[0]) * e.r)); esrc[o + 1] = lin2s(Math.min(1, s2lin(et[1]) * e.g)); esrc[o + 2] = lin2s(Math.min(1, s2lin(et[2]) * e.b)); esrc[o + 3] = 1;
      }
    }
    blit(atlas, r, src, pad);
    if (emI) blit(emI, r, esrc, pad);
    if (nI) blit(nI, r, nsrc, pad);
    if (oI) blit(oI, r, osrc, pad);
  });
  ag.putImageData(atlas, 0, 0);
  if (emC && emI) emC.getContext("2d")!.putImageData(emI, 0, 0);
  if (nC && nI) nC.getContext("2d")!.putImageData(nI, 0, 0);
  if (oC && oI) oC.getContext("2d")!.putImageData(oI, 0, 0);

  // ---- the skeleton: every bone any mesh uses, plus each rigid mesh's holding bone ----
  const bones: THREE.Bone[] = [];
  const boneIx = (b: THREE.Bone) => { let i = bones.indexOf(b); if (i < 0) { i = bones.length; bones.push(b); } return i; };
  // each bone's inverse: the ORIGINAL bind inverse where a skin has one (the positions below stay in bind space, so a
  // vertex blended over bones moves exactly as before; skinning a rest pose that is not the bind pose and re-binding
  // there bends blended vertices differently: the Fire Dragon's wing membrane fell 6 % short, A/B 3 % off). A bone
  // only a prop hangs from: its rest inverse.
  const invOf = new Map<THREE.Bone, THREE.Matrix4>();
  const holder = (o: THREE.Object3D): THREE.Bone => { let p = o.parent; while (p && !(p as THREE.Bone).isBone) p = p.parent; if (!p) throw new Error(`battle-lod: ${o.name} has no bone`); return p as THREE.Bone; };

  // ---- vertices at rest (skinned on the CPU), one list ----
  const mixedSides = mats.some((m) => m.side === THREE.DoubleSide) && mats.some((m) => m.side !== THREE.DoubleSide);
  const R: number[] = [], P: number[] = [], N: number[] = [], UV: number[] = [], C: number[] = [], J: number[] = [], Wt: number[] = [], M: number[] = [], I: number[] = [];
  let anyColor = false, vertsIn = 0, trisIn = 0;
  for (const m of meshes) if (m.geometry.attributes.color) anyColor = true;
  const rootInv = root.matrixWorld.clone().invert();
  // first the skins (a prop's bone may be skinned too): each skin's inverses against those already taken (same bones,
  // one offset C per skin, or the merge cannot keep its bind)
  const skinC = new Map<THREE.SkinnedMesh, THREE.Matrix4 | null>();
  for (const m of meshes) {
    const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
    if (!sk) continue;
    let C: THREE.Matrix4 | null = null;
    sk.skeleton.bones.forEach((b, k) => {
      const own = sk.skeleton.boneInverses[k], have = invOf.get(b);
      if (!have) return;
      const c = new THREE.Matrix4().copy(have).invert().multiply(own);
      if (!C) C = c;
      else if (c.elements.some((e, j) => Math.abs(e - C!.elements[j]) > 1e-4)) throw new Error(`battle-lod: ${m.name}'s bind differs per bone`);
    });
    sk.skeleton.bones.forEach((b, k) => { if (!invOf.has(b)) invOf.set(b, C ? new THREE.Matrix4().copy(sk.skeleton.boneInverses[k]).multiply(new THREE.Matrix4().copy(C).invert()) : sk.skeleton.boneInverses[k].clone()); });
    skinC.set(sk, C);
  }
  let off = 0; // offset into `armour`
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const m of meshes) {
    const g = m.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, col = g.attributes.color;
    const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    if (sk) sk.skeleton.update();
    const rigid = sk ? null : holder(m);
    const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, m.matrixWorld);
    let bindTo: THREE.Matrix4 | null = null, rigidTo: THREE.Matrix4 | null = null;
    if (sk) {
      const C = skinC.get(sk) ?? null;
      // world = m.matrixWorld * bindMatrixInverse * sum(w B inv) * bindMatrix * v; the merged mesh: sum(w B inv') * root * v'
      const Q = new THREE.Matrix4().multiplyMatrices(m.matrixWorld, sk.bindMatrixInverse);
      if (Q.elements.some((e, j) => Math.abs(e - (j % 5 === 0 ? 1 : 0)) > 1e-4)) throw new Error(`battle-lod: ${m.name} moved off its bind`);
      bindTo = new THREE.Matrix4().multiplyMatrices(rootInv, C ?? new THREE.Matrix4()).multiply(sk.bindMatrix);
    } else {
      // a prop: v' = rootInv * inv'^-1 * (bone rest)^-1 * world (rest); at rest = rootInv * world when inv' is the rest inverse
      const b = holder(m);
      if (!invOf.has(b)) invOf.set(b, b.matrixWorld.clone().invert());
      rigidTo = new THREE.Matrix4().multiplyMatrices(rootInv, invOf.get(b)!.clone().invert()).multiply(b.matrixWorld.clone().invert()).multiply(m.matrixWorld);
    }
    const vm = new Int32Array(pos.count);
    const idx = g.index;
    const groups = g.groups.length ? g.groups : [{ start: 0, count: idx ? idx.count : pos.count, materialIndex: 0 }];
    for (const gr of groups) for (let k = gr.start; k < Math.min(gr.start + gr.count, idx ? idx.count : pos.count); k++) vm[idx ? idx.getX(k) : k] = gr.materialIndex ?? 0;
    const base = P.length / 3, keep = new Uint8Array(pos.count).fill(1);
    vertsIn += pos.count;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i);
      const js: number[] = [], ws: number[] = [];
      if (sk && si && sw) {
        // bind space: v' = rootInv * C * bindMatrix * v, the bones' original inverses (C: this skin's offset to the first
        // skin's inverses, identity for one skin)
        let top = -1, topW = 0;
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k); if (!w) continue;
          const b = sk.skeleton.bones[si.getComponent(i, k)];
          js.push(boneIx(b)); ws.push(w);
          if (w > topW) { topW = w; top = si.getComponent(i, k); }
        }
        if (dropBone && top >= 0 && dropBone.test(sk.skeleton.bones[top].name)) keep[i] = 0;
        v.applyMatrix4(bindTo!); n.applyMatrix3(nm.getNormalMatrix(bindTo!)).normalize();
      } else {
        v.applyMatrix4(rigidTo!); n.applyMatrix3(nm.getNormalMatrix(rigidTo!)).normalize();
        js.push(boneIx(rigid!)); ws.push(1); R[P.length / 3] = 1; // (a prop: never simplified)
      }
      while (js.length < 4) { js.push(0); ws.push(0); }
      const sum = ws.reduce((a, b) => a + b, 0) || 1;
      P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z);
      J.push(...js); Wt.push(...ws.map((w) => w / sum));
      const mt = matOf(m, vm[i]), mi = mats.indexOf(mt), r = rects[mi];
      let tu = 0.5, tv = 0.5;
      if (textured(mi) && uv) { tu = uv.getX(i); tv = uv.getY(i); if (tu < 0 || tu > 1) tu -= Math.floor(tu); if (tv < 0 || tv > 1) tv -= Math.floor(tv); } // (1.0 is the far edge, not 0)
      // the member's rect (its texels, not its gutter); a swatch: its centre
      UV.push((r.x + tu * r.w) / W, (r.y + tv * r.h) / H);
      if (anyColor) C.push(col ? col.getX(i) : 1, col ? col.getY(i) : 1, col ? col.getZ(i) : 1);
      // metalness / roughness: the member's values (times its map under this vertex)
      let metal = mt.metalness, rough = mt.roughness;
      if (mrs[mi] && uv) { const s = sample(mrs[mi]!, uv.getX(i), uv.getY(i)); if (mt.roughnessMap) rough *= s[1]; if (mt.metalnessMap) metal *= s[2]; }
      // a one-sided member in a two-sided merge: its roughness negative (castleVat battleMaterial culls its back faces;
      // the Fire Dragon's body showed its inside through the wing roots: A/B 3 % off)
      M.push(armour[off + i], isPaint(mt) ? 1 : 0, metal, mixedSides && mt.side !== THREE.DoubleSide ? -Math.max(rough, 1e-3) : rough);
    }
    const tri = idx ? idx.count : pos.count;
    trisIn += tri / 3;
    for (let k = 0; k < tri; k += 3) {
      const a = idx ? idx.getX(k) : k, b = idx ? idx.getX(k + 1) : k + 1, c = idx ? idx.getX(k + 2) : k + 2;
      if (!keep[a] && !keep[b] && !keep[c]) continue;
      I.push(base + a, base + b, base + c);
    }
    off += pos.count;
  }
  // ---- weld vertices whose every attribute matches (seams that the atlas closes) and drop unused ones ----
  const key = (i: number) => [P.slice(i * 3, i * 3 + 3), N.slice(i * 3, i * 3 + 3), UV.slice(i * 2, i * 2 + 2), anyColor ? C.slice(i * 3, i * 3 + 3) : [],
    J.slice(i * 4, i * 4 + 4), Wt.slice(i * 4, i * 4 + 4), M.slice(i * 4, i * 4 + 4)].map((a) => a.map((x) => Math.round(x * 1e5)).join(",")).join("|");
  const remap = new Map<string, number>(), newOf = new Int32Array(P.length / 3).fill(-1), order: number[] = [];
  for (const i of I) {
    if (newOf[i] >= 0) continue;
    const k = key(i);
    let ni = remap.get(k);
    if (ni == null) { ni = order.length; order.push(i); remap.set(k, ni); }
    newOf[i] = ni;
  }
  const take = (src: number[], k: number) => { const out = new Float32Array(order.length * k); order.forEach((o, j) => { for (let e = 0; e < k; e++) out[j * k + e] = src[o * k + e]; }); return out; };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(take(P, 3), 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(take(N, 3), 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(take(UV, 2), 2));
  if (anyColor) geo.setAttribute("color", new THREE.BufferAttribute(take(C, 3), 3));
  geo.setAttribute("skinIndex", new THREE.BufferAttribute(Uint16Array.from(take(J, 4)), 4));
  geo.setAttribute("skinWeight", new THREE.BufferAttribute(take(Wt, 4), 4));
  geo.setAttribute("_mask", new THREE.BufferAttribute(take(M, 4), 4));
  geo.setIndex(I.map((i) => newOf[i]));
  geo.userData.rigid = Uint8Array.from(order.map((o) => R[o] ?? 0));
  // ---- the one material ----
  const tex = new THREE.CanvasTexture(atlasC);
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.userData.mimeType = "image/webp";
  const anyMap = mats.some((m) => m.map);
  const mat = new THREE.MeshStandardMaterial({ name: "battle", map: tex, roughness: 1, metalness: 1, vertexColors: anyColor,
    side: mats.some((m) => m.side === THREE.DoubleSide) ? THREE.DoubleSide : THREE.FrontSide,
    alphaTest: Math.max(0, ...mats.map((m) => m.alphaTest)), transparent: false });
  void anyMap;
  if (nC) {
    const nt = new THREE.CanvasTexture(nC); nt.colorSpace = THREE.NoColorSpace; nt.flipY = false; nt.userData.mimeType = "image/webp";
    mat.normalMap = nt; mat.normalScale.copy(ns);
    if (!oC) mat.userData.battleRough = 1; // (castleVat battleMaterial: roughness = the normal atlas' blue)
  }
  if (oC) {
    const ot = new THREE.CanvasTexture(oC); ot.colorSpace = THREE.NoColorSpace; ot.flipY = false; ot.userData.mimeType = "image/webp";
    mat.roughnessMap = ot; mat.metalnessMap = ot; // (one texture: glTF metallicRoughness, its R the occlusion)
    if (aos.some(Boolean)) { mat.aoMap = ot; mat.aoMapIntensity = 1; }
  }
  if (emC) {
    const et = new THREE.CanvasTexture(emC); et.colorSpace = THREE.SRGBColorSpace; et.flipY = false; et.userData.mimeType = "image/webp";
    mat.emissiveMap = et; mat.emissive.set(1, 1, 1);
  }
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = "battle";
  // bone inverses: the skins' own (positions above in bind space), a prop's bone its rest inverse; bound with
  // bindMatrix = the root's world matrix: world = sum w * bone * inverse * root * p
  const inv = bones.map((b) => invOf.get(b) ?? b.matrixWorld.clone().invert());
  mesh.userData.bindBones = bones; mesh.userData.bindInverses = inv;
  return { mesh, atlas: atlasC, emissive: emC,
    stats: { members: mats.map((m) => m.name), look: mats.map((m) => `${m.side}/${m.alphaTest}/${m.transparent ? 1 : 0}/${m.opacity}/${m.normalMap ? 'n' : ''}${m.roughnessMap ? 'r' : ''}${m.metalnessMap ? 'm' : ''}${m.aoMap ? 'a' : ''}`), srcPx: imgs.map((im) => im ? `${im.width}x${im.height}` : null), rectPx: rects.map((r) => `${r.w}x${r.h}`), atlasPx: [W, H], vertsIn, vertsOut: order.length, trisIn: Math.round(trisIn), trisOut: I.length / 3 } };
}

/** Vertices the VAT gives a column (castleVat shareColumns: same position, normal and skin = one column). */
export function vatColumns(geo: THREE.BufferGeometry): number {
  const p = geo.attributes.position, n = geo.attributes.normal, j = geo.attributes.skinIndex, w = geo.attributes.skinWeight;
  const seen = new Set<string>(), used = new Uint8Array(p.count);
  const idx = geo.index!;
  for (let k = 0; k < idx.count; k++) used[idx.getX(k)] = 1;
  for (let i = 0; i < p.count; i++) if (used[i]) seen.add([p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), j.getX(i), j.getY(i), j.getZ(i), j.getW(i), w.getX(i), w.getY(i), w.getZ(i), w.getW(i)].map((x) => x.toFixed(5)).join(","));
  return seen.size;
}

/** Simplifies `geo` (meshoptimizer, seams kept as seams) to `ratio` of its triangles; props (rigid vertices) are locked,
 *  and with `lockBorder` every open edge too (the Harpy's feather and wing outline). Unused vertices are dropped. */
export function simplifyGeo(geo: THREE.BufferGeometry, simp: any, ratio: number, lockBorder: boolean, maxError = 0.05): THREE.BufferGeometry {
  const p = geo.attributes.position, idx = Uint32Array.from(geo.index!.array as ArrayLike<number>);
  const pos = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); }
  const target = Math.max(3, Math.floor((idx.length / 3) * ratio) * 3);
  const flags = lockBorder ? ["LockBorder"] : [];
  const rigid: Uint8Array = geo.userData.rigid ?? new Uint8Array(p.count);
  let out: Uint32Array;
  if (simp.simplifyWithAttributes) {
    const n = geo.attributes.normal, attr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { attr[i * 3] = n.getX(i); attr[i * 3 + 1] = n.getY(i); attr[i * 3 + 2] = n.getZ(i); }
    [out] = simp.simplifyWithAttributes(idx, pos, 3, attr, 3, [0.5, 0.5, 0.5], rigid, target, maxError, flags);
  } else [out] = simp.simplify(idx, pos, 3, target, maxError, flags);
  // compact: keep only the vertices still used
  const map = new Int32Array(p.count).fill(-1), keep: number[] = [];
  for (const v of out) if (map[v] < 0) { map[v] = keep.length; keep.push(v); }
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    const k = a.itemSize, src = a.array as ArrayLike<number>, Ctor = (a.array as any).constructor;
    const dst = new Ctor(keep.length * k);
    keep.forEach((v, i) => { for (let e = 0; e < k; e++) dst[i * k + e] = src[v * k + e]; });
    g.setAttribute(name, new THREE.BufferAttribute(dst, k, a.normalized));
  }
  g.setIndex(Array.from(out, (v) => map[v]));
  g.userData.rigid = Uint8Array.from(keep, (v) => rigid[v]);
  return g;
}
