// Een's table in three.js (docs/een-design.md "Screen", tech F2-F5): an orthographic top-down view, the oak table tiled
// (never stretched), every card one instance of ONE InstancedMesh on the card atlas (one material), one instanced
// contact-shadow mesh, a placard tile per opponent lying on the table, and one screen-space vignette. About 7 draw
// calls whatever the hand sizes. The card gallery (/een?cards, eenCardsPage.ts) draws the same way with its own copy.
import * as THREE from "three";
import { spriteJsonUrl } from "../spriteVersion";
import { ATLAS_JSON, CARD_H, CARD_W, cardUv, type Atlas } from "./eenAtlas";
import { drawOrder, linearDim, placardLines, type Card, type Placard, type Pose, type Tweens } from "./eenLogic";

export const CARD_VERT = `
attribute vec4 iUv; attribute vec2 iFx; varying vec2 vUv; varying vec2 vFx;
void main() { vUv = mix(iUv.xy, iUv.zw, uv); vFx = iFx; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
export const CARD_FRAG = `
uniform sampler2D map; varying vec2 vUv; varying vec2 vFx;
void main() { vec4 c = texture2D(map, vUv); vec3 rgb = c.rgb * vFx.x;
  if (vFx.y > 0.5) rgb = vec3(dot(rgb, vec3(0.2126, 0.7152, 0.0722)));
  gl_FragColor = vec4(rgb, c.a); if (c.a < 0.01) discard;
#include <colorspace_fragment>
}`; // a directive must start its own line (the shader fails to compile otherwise: no cards)
const VIG_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const VIG_FRAG = `uniform vec2 aspect; varying vec2 vUv; void main(){ vec2 d = (vUv - 0.5) * aspect * 2.0;
  float k = smoothstep(0.15, 1.0, length(d)); gl_FragColor = vec4(mix(vec3(0.08, 0.04, 0.0), vec3(0.0), k), mix(0.05, 0.4, k)); }`;

/** The soft contact shadow under a card (2-3 px down-right, ~30%). */
export function shadowTexture() {
  const c = document.createElement("canvas"); c.width = 72; c.height = 104;
  const g = c.getContext("2d")!; g.filter = "blur(3px)"; g.fillStyle = "#000"; g.beginPath(); g.roundRect(6, 6, 60, 92, 6); g.fill();
  return new THREE.CanvasTexture(c);
}

export const PLACARD_W = 168, PLACARD_H = 48;
/** Paints a placard: a small dark slate tile with a 2 px brass rim, name + card count in bone system serif. */
export function paintPlacard(c: HTMLCanvasElement, name: string, n: number) {
  const W = PLACARD_W, H = PLACARD_H, k = 2;
  c.width = W * k; c.height = H * k;
  const g = c.getContext("2d")!; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
  g.fillStyle = "#26221f"; g.beginPath(); g.roundRect(1, 1, W - 2, H - 2, 6); g.fill();
  g.strokeStyle = "#b08a4a"; g.lineWidth = 2; g.stroke();
  g.fillStyle = "#efe4cc"; g.textBaseline = "middle"; g.textAlign = "center";
  const font = (px: number, w: number) => `${w} ${px}px Georgia, 'Times New Roman', serif`;
  const measure = (w: number) => (t: string, px: number) => { g.font = font(px, w); return g.measureText(t).width; };
  // two lines (name, then card count) so a bot's name and its count both fit (live check 2026-12-20)
  const lines = placardLines(name, n, W - 16, (t, px) => measure(600)(t, px));
  const count = placardLines(name, n, W - 16, (t, px) => measure(400)(t, px)).count;
  g.font = font(lines.name.px, 600); g.fillText(lines.name.text, W / 2, H * 0.34);
  g.fillStyle = "#cdbf9f"; g.font = font(count.px, 400); g.fillText(count.text, W / 2, H * 0.72);
}
/** A placard mesh lying on the table (never a DOM box over it). */
export function placardMesh(name: string, n: number, scale: number) {
  const c = document.createElement("canvas");
  paintPlacard(c, name, n);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PLACARD_W, PLACARD_H), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  mesh.scale.set(scale, scale, 1);
  return { mesh, canvas: c, tex: t };
}

/** One plank is about 1.5 card widths at the hand's card height `cardH` (a plank is about 113 px of the 1024 tile). */
export const tileSize = (cardH: number) => 1024 * ((1.5 * (cardH * CARD_W) / CARD_H) / 113);

/** Loads the atlas JSON and both textures. */
export async function loadEenArt(): Promise<{ atlas: Atlas; cards: THREE.Texture; table: THREE.Texture }> {
  const atlas: Atlas = await (await fetch(spriteJsonUrl(ATLAS_JSON))).json();
  const loader = new THREE.TextureLoader();
  const [cards, table] = await Promise.all([`/sprites/een/${atlas.image}`, `/sprites/een/${atlas.table.image}`].map((u) => loader.loadAsync(u)));
  cards.colorSpace = table.colorSpace = THREE.SRGBColorSpace;
  table.wrapS = table.wrapT = THREE.RepeatWrapping;
  return { atlas, cards, table };
}

export const MAX_CARDS = 160; // 25-card hand + 3 x 25 backs + 5 discards + 4 pile = 109; room for bigger hands

export class EenTable {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
  private table: THREE.Mesh;
  private vig: THREE.Mesh;
  private mesh: THREE.InstancedMesh;
  private shadow: THREE.InstancedMesh;
  private uvs = new Float32Array(MAX_CARDS * 4);
  private fx = new Float32Array(MAX_CARDS * 2);
  private uvAttr: THREE.InstancedBufferAttribute;
  private fxAttr: THREE.InstancedBufferAttribute;
  private placards = new Map<string, { mesh: THREE.Mesh; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; name: string; n: number }>();
  private cards: readonly Card[] = [];
  private h = 1;
  // reused every frame (F4: no per-frame allocation)
  private m = new THREE.Matrix4(); private p = new THREE.Vector3(); private q = new THREE.Quaternion();
  private s = new THREE.Vector3(); private z = new THREE.Vector3(0, 0, 1); private tmp = [0, 0, 0, 0];

  constructor(private atlas: Atlas, cardsTex: THREE.Texture, private tableTex: THREE.Texture) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true }); // copied onto the page canvas right after each render, in the same task: no preserveDrawingBuffer (F5, CTO)
    this.renderer.setClearColor("#120e0b");
    cardsTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.table = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tableTex }));
    this.table.position.z = -5;
    const geo = new THREE.PlaneGeometry(1, 1), ig = geo.clone();
    this.uvAttr = new THREE.InstancedBufferAttribute(this.uvs, 4); this.uvAttr.setUsage(THREE.DynamicDrawUsage);
    this.fxAttr = new THREE.InstancedBufferAttribute(this.fx, 2); this.fxAttr.setUsage(THREE.DynamicDrawUsage);
    ig.setAttribute("iUv", this.uvAttr); ig.setAttribute("iFx", this.fxAttr);
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: cardsTex } }, vertexShader: CARD_VERT, fragmentShader: CARD_FRAG, transparent: true });
    this.mesh = new THREE.InstancedMesh(ig, mat, MAX_CARDS);
    this.shadow = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, opacity: 0.3, depthWrite: false }), MAX_CARDS);
    this.mesh.count = this.shadow.count = 0;
    this.mesh.frustumCulled = this.shadow.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shadow.renderOrder = 1; this.mesh.renderOrder = 2;
    this.vig = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, uniforms: { aspect: { value: new THREE.Vector2(1, 1) } }, vertexShader: VIG_VERT, fragmentShader: VIG_FRAG }));
    this.vig.renderOrder = 10; this.vig.position.z = 5;
    this.scene.add(this.table, this.shadow, this.mesh, this.vig);
  }

  /** The play area changed size (CSS px), with the hand card height the table's planks are scaled to. */
  resize(w: number, h: number, dpr: number, cardH: number) {
    this.h = h;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.cam.right = w; this.cam.top = h; this.cam.updateProjectionMatrix();
    const tile = tileSize(cardH);
    this.tableTex.repeat.set(w / tile, h / tile);
    for (const o of [this.table, this.vig]) { o.scale.set(w, h, 1); o.position.x = w / 2; o.position.y = h / 2; }
    const d = Math.hypot(w, h);
    ((this.vig.material as THREE.ShaderMaterial).uniforms.aspect.value as THREE.Vector2).set(w / d, h / d);
  }

  /** The cards on the table changed (a new view): written into the instance slots by place(). */
  setCards(cards: readonly Card[]) {
    this.cards = cards.length > MAX_CARDS ? cards.slice(0, MAX_CARDS) : cards;
    this.mesh.count = this.shadow.count = this.cards.length;
  }

  /** Writes every card into its instance slot: resting cards first, moving cards last (drawOrder), so a card in flight
   *  draws over every card it passes; a moving card's shadow is also pushed out. Faces are rewritten with the order. */
  place(tw: Tweens, now: number) {
    const { m, p, q, s, z, h, order } = this;
    this.now = now; this.tw = tw;
    const n = drawOrder(this.cards, this.isMoving, order);
    for (let j = 0; j < n; j++) {
      const c = this.cards[order[j]];
      const at: Pose = tw.pose(c.id, now) ?? c;
      const cw = (at.h * CARD_W) / CARD_H, lift = tw.moving(c.id, now) ? 1 : 0, zz = c.layer * 0.5 + j * 0.002 + lift;
      q.setFromAxisAngle(z, -at.rot);
      m.compose(p.set(at.x, h - at.y, zz), q, s.set(cw, at.h, 1)); this.mesh.setMatrixAt(j, m);
      const sp = Math.max(2, at.h * 0.0125) + lift * 6;
      m.compose(p.set(at.x + sp, h - at.y - sp, zz - 0.001), q, s.set(cw * 1.08, at.h * 1.06, 1)); this.shadow.setMatrixAt(j, m);
      this.uvs.set(cardUv(this.atlas, c.key, this.tmp), j * 4);
      this.fx[j * 2] = linearDim(at.dim); this.fx[j * 2 + 1] = c.grey ?? 0;
    }
    this.mesh.instanceMatrix.needsUpdate = this.shadow.instanceMatrix.needsUpdate = true;
    this.uvAttr.needsUpdate = this.fxAttr.needsUpdate = true;
  }
  private order = new Int32Array(MAX_CARDS);
  private now = 0; private tw: Tweens | null = null;
  private isMoving = (c: Card) => !!this.tw && this.tw.moving(c.id, this.now);

  /** The opponents' placards: a texture is repainted only when its name or count changes. */
  setPlacards(list: readonly Placard[]) {
    const keep = new Set<string>();
    for (const pl of list) {
      keep.add(pl.id);
      let e = this.placards.get(pl.id);
      if (!e) {
        const made = placardMesh(pl.name, pl.n, pl.scale);
        e = { ...made, name: pl.name, n: pl.n };
        this.placards.set(pl.id, e);
        this.scene.add(e.mesh);
      } else if (e.name !== pl.name || e.n !== pl.n) {
        paintPlacard(e.canvas, pl.name, pl.n); e.tex.needsUpdate = true; e.name = pl.name; e.n = pl.n;
      }
      e.mesh.scale.set(pl.scale, pl.scale, 1);
      e.mesh.position.set(pl.x, this.h - pl.y, 0.2);
      e.mesh.renderOrder = 1;
    }
    for (const [id, e] of this.placards) if (!keep.has(id)) { this.scene.remove(e.mesh); e.tex.dispose(); this.placards.delete(id); }
  }

  render() { this.renderer.render(this.scene, this.cam); }

  /** renderer.info after the last render (F6). */
  info() {
    const i = this.renderer.info;
    return { calls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries };
  }

  dispose() {
    for (const e of this.placards.values()) e.tex.dispose();
    this.renderer.dispose();
  }
}
