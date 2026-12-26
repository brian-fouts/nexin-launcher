// Of Fire and Fang, villager titles over their heads (owner-asked; VS step 20, VS-R23, art brief "skills" 13): one
// instanced mesh, one draw call, one atlas drawn once. The huddle rule (art/fangTitles pickTitles) runs at most five times
// a second; a frame only moves the labels in hand and fades them, into fixed arrays. The labels stand up in the shader, at
// a fixed size on screen. Drawn over buildings, casting nothing. Added to the scene from fang.ts, like the selection's
// marks; `titles` null (a vampire, a watcher) draws nothing.
import * as THREE from "three";
import { TITLE_ATLAS, TITLE_LOOK, drawTitleAtlas, pickTitles, titleBox, titlePhone, titleScale, TITLES, type Titled } from "../art/fangTitles";
import { KIND, heightFor, isBody, modelName, toScene, type UnitRow } from "./fangLogic";
import { MARK_TOP } from "./fangSelectMarks";
import { titleIndex } from "./fangSkills";

export const LABEL_MAX = 60, LABEL_PICK_MS = 200;
/** A drawn head on screen, metres: this wide each side, this tall. */
const HEAD_R = 0.16, HEAD_H = 0.3;
interface Slot { uid: number; code: number; alpha: number; on: boolean; seen: boolean; sel: boolean }
export interface LabelView {
  camera: THREE.PerspectiveCamera; ground: (x: number, y: number) => number; drawn: (uid: number) => { ox: number; oy: number } | null;
  w: number; h: number; night: number; dt: number; now: number;
}

const VERT = `
attribute vec3 aHead; attribute vec4 aLook; // place of the head's top; atlas text, width in atlas px, opacity, px above it
uniform vec2 uView; uniform float uScale;
varying vec2 vUv; varying float vAlpha;
void main() {
  float col = floor(aLook.x / ${TITLE_ATLAS.rows}.0), row = aLook.x - col * ${TITLE_ATLAS.rows}.0;
  vec2 cell = vec2(${TITLE_ATLAS.cellW}.0, ${TITLE_ATLAS.cellH}.0), at = vec2(col, row) * cell + vec2(cell.x * 0.5 + position.x * aLook.y, (0.5 - position.y) * cell.y);
  vUv = vec2(at.x / ${TITLE_ATLAS.w}.0, 1.0 - at.y / ${TITLE_ATLAS.h}.0);
  vAlpha = aLook.z;
  vec4 p = projectionMatrix * viewMatrix * vec4(aHead, 1.0);
  vec2 px = vec2(position.x * aLook.y, (position.y + 0.5) * cell.y) * uScale + vec2(0.0, aLook.w);
  p.xy += px * 2.0 / uView * p.w;
  gl_Position = aLook.z <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : p;
}`;
const FRAG = `
uniform sampler2D uAtlas; varying vec2 vUv; varying float vAlpha;
void main() {
  gl_FragColor = texture2D(uAtlas, vUv) * vec4(vec3(1.0), vAlpha);
  if (gl_FragColor.a < 0.01) discard;
  #include <colorspace_fragment>
}`;

export class TitleLabels {
  readonly mesh: THREE.InstancedMesh;
  private readonly head = new Float32Array(LABEL_MAX * 3);
  private readonly look = new Float32Array(LABEL_MAX * 4);
  private readonly slots: Slot[] = Array.from({ length: LABEL_MAX }, () => ({ uid: 0, code: 0, alpha: 0, on: false, seen: false, sel: false }));
  private readonly widths: number[];
  private readonly mat: THREE.ShaderMaterial;
  private readonly v = new THREE.Vector3();
  private readonly xz: [number, number] = [0, 0];
  private next = 0;
  private live = 0;

  constructor(canvas: HTMLCanvasElement | null = typeof document === "undefined" ? null : document.createElement("canvas")) {
    let tex: THREE.Texture | null = null;
    const g = canvas && (canvas.width = TITLE_ATLAS.w, canvas.height = TITLE_ATLAS.h, canvas.getContext?.("2d"));
    if (g) {
      this.widths = drawTitleAtlas(g);
      tex = new THREE.CanvasTexture(canvas!);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    } else this.widths = TITLES.map((t) => t.length * 13); // no canvas (tests)
    this.mat = new THREE.ShaderMaterial({ uniforms: { uAtlas: { value: tex }, uView: { value: new THREE.Vector2(1, 1) }, uScale: { value: titleScale(false) } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, fog: false });
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.setAttribute("aHead", new THREE.InstancedBufferAttribute(this.head, 3).setUsage(THREE.DynamicDrawUsage));
    quad.setAttribute("aLook", new THREE.InstancedBufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.InstancedMesh(quad, this.mat, LABEL_MAX);
    this.mesh.name = "titles";
    this.mesh.count = 0; this.mesh.visible = false;
    this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 10;
  }

  /** The uids whose label shows or is on its way in (tests, harness). */
  shown(): number[] { return this.slots.filter((s) => s.on).map((s) => s.uid); }

  /** May this unit wear a title: a living townsperson. */
  private wears(u: UnitRow) { return (u.kind === KIND.villager || u.kind === KIND.soldier) && !isBody(u.state); }

  /** The top of u's drawn head, scene, into `v`; `marked`: of the selection's marker over it (it grows with the view, so must this). */
  private top(u: UnitRow, L: LabelView, marked: boolean) {
    const o = L.drawn(u.uid), x = u.x + (o?.ox ?? 0), y = u.y + (o?.oy ?? 0);
    toScene(x, y, this.xz);
    return this.v.set(this.xz[0], L.ground(x, y) + (marked ? MARK_TOP : heightFor(u.kind, modelName(u.kind, u.uid, u.code))), this.xz[1]);
  }

  /** Once a frame. `titles`: uid -> title code, null for anybody who may not see them. */
  update(units: readonly UnitRow[], titles: ReadonlyMap<number, number> | null, sel: ReadonlySet<number>, hero: { x: number; y: number } | null, L: LabelView) {
    if (!titles) {
      if (this.live) { for (const s of this.slots) { s.alpha = 0; s.on = false; s.uid = 0; } this.live = 0; }
      this.mesh.visible = false; this.mesh.count = 0;
      return;
    }
    if (!titles.size && !this.live) { this.mesh.visible = false; return; }
    if (L.now >= this.next) { this.next = L.now + LABEL_PICK_MS; this.choose(units, titles, sel, hero, L); }
    for (const s of this.slots) s.seen = false;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!titles.has(u.uid) || !this.wears(u)) continue;
      for (let k = 0; k < LABEL_MAX; k++) {
        const s = this.slots[k];
        if (s.uid !== u.uid || (!s.on && s.alpha <= 0)) continue;
        s.seen = true; s.sel = sel.has(u.uid);
        this.top(u, L, s.sel).toArray(this.head, k * 3);
        break;
      }
    }
    const step = L.dt / TITLE_LOOK.fade, full = TITLE_LOOK.day + (TITLE_LOOK.night - TITLE_LOOK.day) * Math.max(0, Math.min(1, L.night));
    let n = 0;
    for (let k = 0; k < LABEL_MAX; k++) {
      const s = this.slots[k];
      if (s.on || s.alpha > 0) s.alpha = s.on && s.seen ? Math.min(1, s.alpha + step) : Math.max(0, s.alpha - step);
      if (!s.seen) s.on = false; // fallen or out of sight: it fades where it was
      if (s.alpha > 0) n = k + 1;
      const j = k * 4;
      this.look[j] = titleIndex(s.code); this.look[j + 1] = this.widths[titleIndex(s.code)] ?? 0;
      this.look[j + 2] = s.alpha * full; this.look[j + 3] = s.sel ? TITLE_LOOK.aboveMark : TITLE_LOOK.above;
    }
    this.live = n;
    this.mesh.count = n; this.mesh.visible = n > 0;
    this.mat.uniforms.uView.value.set(L.w, L.h);
    this.mat.uniforms.uScale.value = titleScale(titlePhone(L.w, L.h));
    if (n) { this.mesh.geometry.attributes.aHead.needsUpdate = true; this.mesh.geometry.attributes.aLook.needsUpdate = true; }
  }

  /** The huddle rule: who shows from now on. */
  private choose(units: readonly UnitRow[], titles: ReadonlyMap<number, number>, sel: ReadonlySet<number>, hero: { x: number; y: number } | null, L: LabelView) {
    const all: Titled[] = [], now = new Set<number>(), phone = titlePhone(L.w, L.h);
    for (const s of this.slots) if (s.on) now.add(s.uid);
    L.camera.updateMatrixWorld();
    const px = (L.h / 2) * L.camera.projectionMatrix.elements[5]; // px a metre at 1 m
    for (const u of units) {
      const code = titles.get(u.uid);
      if (!code || !this.wears(u)) continue;
      const at = this.top(u, L, false), m = px / Math.max(1, at.distanceTo(L.camera.position));
      at.project(L.camera);
      const x = ((at.x + 1) / 2) * L.w, y = ((1 - at.y) / 2) * L.h, r = HEAD_R * m;
      const picked = sel.has(u.uid), over = picked ? this.top(u, L, true).project(L.camera) : null;
      all.push({ id: u.uid, box: titleBox(x, over ? ((1 - over.y) / 2) * L.h : y, this.widths[titleIndex(code)] ?? 0, picked, phone), head: { x0: x - r, y0: y, x1: x + r, y1: y + HEAD_H * m },
        selected: picked, d2: hero ? (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2 : 0 });
    }
    const pick = new Set(pickTitles(all, now, { w: L.w, h: L.h }));
    for (const s of this.slots) {
      if (!s.uid || (!s.on && s.alpha <= 0)) continue;
      s.on = pick.delete(s.uid); // stays, or comes back while it was fading
      if (s.on) s.code = titles.get(s.uid)!;
    }
    for (const id of pick) {
      const s = this.slots.find((q) => !q.on && q.alpha <= 0);
      if (s) { s.uid = id; s.code = titles.get(id)!; s.on = true; }
    }
  }

  dispose() { this.mesh.geometry.dispose(); (this.mat.uniforms.uAtlas.value as THREE.Texture | null)?.dispose(); this.mat.dispose(); this.mesh.dispose(); }
}
