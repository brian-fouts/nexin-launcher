// Een's card gallery (/een?cards; docs/art/een.md "Card gallery", plan step 2): the baked cards on the real table
// texture with the vignette, at in-game size, drawn the way the game will (one instanced atlas mesh, a contact-shadow
// mesh, the tiled table, a screen-space vignette). No server, nothing animates. Views (&view=): table (7-card hand,
// discard with a Wild as jade on top, draw pile, three opponent fans with placards), hand25, sheet (all 58 at 1:1),
// colours (the 7s and Skips, then the same row in greyscale, the Wilds and the back).
import * as THREE from "three";
import { spriteJsonUrl } from "../spriteVersion";
import { ALL_KEYS, ATLAS_JSON, CARD_H, CARD_W, COLOURS, DISCARD_TURNS, FRAME_H, FRAME_W, cardUv, fanLayout, frameCells, type Atlas, type Placed } from "./eenAtlas";

const VIEWS = ["table", "hand25", "sheet", "colours"] as const;
type View = (typeof VIEWS)[number];

/** Card height in CSS px for a viewport height: hand cards >= 96 px at 1080 (brief "Sizes on screen"). */
export const handHeight = (vh: number) => Math.max(96, Math.round(vh * 0.13));

/** The cards a gallery view places, in CSS px with y down. Pure (tested). */
export function galleryScene(view: View, w: number, h: number): { cards: Placed[]; placards: { x: number; y: number; rot: number; name: string; n: number }[] } {
  const H = handHeight(h), cards: Placed[] = [], placards: { x: number; y: number; rot: number; name: string; n: number }[] = [];
  if (view === "sheet") {
    ALL_KEYS.forEach((key) => {
      const [, col, row] = cellOf(key);
      cards.push({ key, x: 24 + col * FRAME_W + FRAME_W / 2, y: 24 + row * FRAME_H + FRAME_H / 2, rot: 0, h: CARD_H, dim: 1 });
    });
    return { cards, placards };
  }
  if (view === "colours") {
    COLOURS.forEach((c, i) => {
      for (const [row, grey] of [[0, 0], [1, 1]] as const) {
        cards.push({ key: `${c}7`, x: 100 + i * 150, y: 130 + row * 230, rot: 0, h: CARD_H, dim: 1, grey });
        cards.push({ key: `${c}S`, x: 720 + i * 150, y: 130 + row * 230, rot: 0, h: CARD_H, dim: 1, grey });
      }
      cards.push({ key: `w_${c}`, x: 100 + i * 150, y: 590, rot: 0, h: CARD_H, dim: 1 });
    });
    cards.push({ key: "w", x: 720, y: 590, rot: 0, h: CARD_H, dim: 1 }, { key: "back", x: 870, y: 590, rot: 0, h: CARD_H, dim: 1 });
    ["back", "g6", "m9", "jR", "aD2"].forEach((key, i) => cards.push({ key, x: 1040 + i * 80, y: 590, rot: 0, h: i ? 96 : 56, dim: 1 }));
    return { cards, placards };
  }
  const cx = w / 2, cy = h * 0.45, pile = H * 1.1;
  const hand = view === "hand25"
    ? Array.from({ length: 25 }, (_, i) => ALL_KEYS.filter((k) => k !== "back" && !k.startsWith("w_"))[(i * 7) % 53])
    : ["g7", "aS", "j2", "mR", "w", "aD2", "g9"];
  cards.push(...fanLayout(hand, cx, h - 12, H, Math.min(w * 0.8, 1500), (i) => view === "hand25" ? i % 3 === 0 : [0, 1, 4, 6].includes(i)));
  for (let i = 3; i >= 0; i--) cards.push({ key: "back", x: cx - pile * 0.6 - i, y: cy - i, rot: 0, h: pile, dim: 1 }); // draw pile
  ["a3", "aR", "j3", "w_j"].forEach((key, i) => cards.push({ key, x: cx + pile * 0.6, y: cy, rot: DISCARD_TURNS[i], h: pile, dim: 1 }));
  const opp = Math.max(56, Math.round(H * 0.62)); // opponent backs >= 56 px
  const half = Math.min(w, h) * 0.25 + opp * 0.4; // a fan's half length, its placard just past it on the table
  const fans: [number, number, number, number, string, number, number][] = [
    [cx, opp * 0.75, Math.PI, view === "hand25" ? 25 : 7, "Rusty", cx + half + 100, opp * 0.75],
    [opp * 0.75, cy, Math.PI / 2, 12, "Mira", opp * 0.75 + 50, cy + half + 50],
    [w - opp * 0.75, cy, -Math.PI / 2, 4, "Bram", w - opp * 0.75 - 50, cy + half + 50]];
  for (const [x, y, rot, n, name, px, py] of fans) {
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const p of fanLayout(Array(n).fill("back"), 0, opp / 2, opp, Math.min(w, h) * 0.5)) {
      cards.push({ ...p, x: x + p.x * c - p.y * s, y: y + p.x * s + p.y * c, rot: p.rot + rot, dim: 1 });
    }
    placards.push({ x: px, y: py, rot: 0, name, n });
  }
  return { cards, placards };
}
const CELLS = new Map(frameCells().map((c) => [c[0], c]));
const cellOf = (key: string) => CELLS.get(key)!;

const VERT = `
attribute vec4 iUv; attribute vec2 iFx; varying vec2 vUv; varying vec2 vFx;
void main() { vUv = mix(iUv.xy, iUv.zw, uv); vFx = iFx; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
const FRAG = `
uniform sampler2D map; varying vec2 vUv; varying vec2 vFx;
void main() { vec4 c = texture2D(map, vUv); vec3 rgb = c.rgb * vFx.x;
  if (vFx.y > 0.5) rgb = vec3(dot(rgb, vec3(0.2126, 0.7152, 0.0722)));
  gl_FragColor = vec4(rgb, c.a); if (c.a < 0.01) discard; #include <colorspace_fragment> }`;

export async function cardsPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const view: View = (VIEWS as readonly string[]).includes(q.get("view") ?? "") ? (q.get("view") as View) : "table";
  document.title = "Een cards";
  const nav = document.createElement("div");
  nav.style.cssText = "position:fixed;top:6px;left:8px;z-index:2;font:13px Georgia,serif;color:#efe4cc";
  for (const v of VIEWS) {
    const a = document.createElement("a"); a.href = `?cards&view=${v}`; a.textContent = v;
    a.style.cssText = `margin-right:12px;color:${v === view ? "#e0b553" : "#efe4cc"}`; nav.append(a);
  }
  const canvas = document.createElement("canvas");
  const big = view === "sheet" || view === "colours";
  const w = big ? Math.max(innerWidth, 2100) : innerWidth, h = big ? Math.max(innerHeight, view === "sheet" ? 1080 : 740) : innerHeight;
  canvas.style.cssText = `display:block;width:${w}px;height:${h}px`;
  document.body.style.margin = "0"; document.body.style.background = "#120e0b";
  app.append(nav, canvas);

  const atlas: Atlas = await (await fetch(spriteJsonUrl(ATLAS_JSON))).json();
  const loader = new THREE.TextureLoader();
  const [cardsTex, tableTex] = await Promise.all([`/sprites/een/${atlas.image}`, `/sprites/een/${atlas.table.image}`].map((u) => loader.loadAsync(u)));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(w, h, false);
  cardsTex.colorSpace = tableTex.colorSpace = THREE.SRGBColorSpace;
  cardsTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tableTex.wrapS = tableTex.wrapT = THREE.RepeatWrapping;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(0, w, h, 0, -10, 10); // y up; the layout's y-down coords are flipped below

  // the table: tiled, never stretched; one plank about 1.5 card widths (a plank is about 113 px of the 1024 tile)
  const H = handHeight(innerHeight), tile = 1024 * ((1.5 * (H * CARD_W) / CARD_H) / 113);
  tableTex.repeat.set(w / tile, h / tile);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tableTex }));
  table.position.set(w / 2, h / 2, -5); scene.add(table);

  const { cards, placards } = galleryScene(view, w, h);
  const geo = new THREE.PlaneGeometry(1, 1);
  const uvs = new Float32Array(cards.length * 4), fx = new Float32Array(cards.length * 2), tmp = [0, 0, 0, 0];
  cards.forEach((c, i) => { uvs.set(cardUv(atlas, c.key, tmp), i * 4); fx[i * 2] = c.dim; fx[i * 2 + 1] = c.grey ?? 0; });
  const ig = geo.clone();
  ig.setAttribute("iUv", new THREE.InstancedBufferAttribute(uvs, 4)); ig.setAttribute("iFx", new THREE.InstancedBufferAttribute(fx, 2));
  const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: cardsTex } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true });
  const mesh = new THREE.InstancedMesh(ig, mat, cards.length);
  // one soft contact shadow per card (2-3 px down-right, ~30%), one instanced mesh
  const shadow = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, opacity: 0.3, depthWrite: false }), cards.length);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), r = new THREE.Quaternion(), s = new THREE.Vector3(), z = new THREE.Vector3(0, 0, 1);
  cards.forEach((c, i) => {
    const cw = (c.h * CARD_W) / CARD_H;
    r.setFromAxisAngle(z, -c.rot);
    m.compose(p.set(c.x, h - c.y, i * 0.001), r, s.set(cw, c.h, 1)); mesh.setMatrixAt(i, m);
    const sp = Math.max(2, c.h * 0.0125);
    m.compose(p.set(c.x + sp, h - c.y - sp, i * 0.001 - 0.0005), r, s.set(cw * 1.08, c.h * 1.06, 1)); shadow.setMatrixAt(i, m);
  });
  scene.add(shadow, mesh);
  for (const pl of placards) scene.add(placard(pl.name, pl.n, pl.x, h - pl.y, H));

  // screen-space warm vignette: centre 100%, corners about 60%, slightly warm centre (the lantern)
  const vig = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
    transparent: true, depthTest: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vUv; void main(){ vec2 d = (vUv - 0.5) * vec2(${(w / Math.hypot(w, h)).toFixed(4)}, ${(h / Math.hypot(w, h)).toFixed(4)}) * 2.0;
      float k = smoothstep(0.15, 1.0, length(d)); gl_FragColor = vec4(mix(vec3(0.08, 0.04, 0.0), vec3(0.0), k), mix(0.05, 0.4, k)); }`,
  }));
  vig.position.set(w / 2, h / 2, 5); vig.renderOrder = 10; scene.add(vig);
  renderer.render(scene, cam); // drawn once: nothing animates
  (window as any).__eenGallery = { view, cards: cards.length, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
}

function shadowTexture() {
  const c = document.createElement("canvas"); c.width = 72; c.height = 104;
  const g = c.getContext("2d")!; g.filter = "blur(3px)"; g.fillStyle = "#000"; g.beginPath(); g.roundRect(6, 6, 60, 92, 6); g.fill();
  return new THREE.CanvasTexture(c);
}
/** A small dark slate tile with a 2 px brass rim lying on the table: name + card count in bone system serif. */
function placard(name: string, n: number, x: number, y: number, cardH: number) {
  const W = 168, H = 48, k = 2, c = document.createElement("canvas"); c.width = W * k; c.height = H * k;
  const g = c.getContext("2d")!; g.scale(k, k);
  g.fillStyle = "#26221f"; g.beginPath(); g.roundRect(1, 1, W - 2, H - 2, 6); g.fill();
  g.strokeStyle = "#b08a4a"; g.lineWidth = 2; g.stroke();
  g.fillStyle = "#efe4cc"; g.font = "600 17px Georgia, 'Times New Roman', serif"; g.textBaseline = "middle";
  g.fillText(name, 12, H / 2); g.textAlign = "right"; g.fillText(`${n} cards`, W - 12, H / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sc = Math.max(0.7, cardH / 140);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W * sc, H * sc), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
  mesh.position.set(x, y, 1); return mesh;
}
