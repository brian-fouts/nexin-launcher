import * as THREE from 'three'
import { TITLES, TITLE_ATLAS, TITLE_LOOK, drawTitleAtlas, titleCell, titlePhone, titleScale } from './fangTitles'

const AT = new THREE.Vector3()
/** One title over a character's head in the Menagerie, drawn from the game's atlas at the game's size in screen pixels.
 *  Off (text null) it draws nothing and makes no atlas. */
export class TitleTag {
  text: string | null = null
  private sprite: THREE.Sprite | null = null
  private at = -1
  private head: { of: THREE.Object3D; bone: THREE.Object3D | null; top: number } | null = null
  constructor(private scene: THREE.Scene) {}

  private make(): THREE.Sprite {
    const c = document.createElement('canvas'); c.width = TITLE_ATLAS.w; c.height = TITLE_ATLAS.h
    drawTitleAtlas(c.getContext('2d')!)
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace
    map.repeat.set(TITLE_ATLAS.cellW / TITLE_ATLAS.w, TITLE_ATLAS.cellH / TITLE_ATLAS.h)
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity: TITLE_LOOK.day, depthTest: false, depthWrite: false, toneMapped: false, fog: false }))
    s.renderOrder = 10; this.scene.add(s)
    return s
  }

  step(of: THREE.Object3D | null, cam: THREE.PerspectiveCamera, viewH: number) {
    const i = this.text ? TITLES.indexOf(this.text) : -1
    if (!of || i < 0) { if (this.sprite) this.sprite.visible = false; return }
    const s = (this.sprite ??= this.make()); s.visible = true
    if (i !== this.at) { const c = titleCell(i); s.material.map!.offset.set(c.x / TITLE_ATLAS.w, 1 - (c.y + c.h) / TITLE_ATLAS.h); this.at = i }
    if (this.head?.of !== of) {
      const box = new THREE.Box3().setFromObject(of, true)
      let bone: THREE.Object3D | null = null
      of.traverse((o) => { if (!bone && /(^|:|_)Head$/.test(o.name)) bone = o })
      const b = bone as THREE.Object3D | null
      this.head = { of, bone: b, top: b ? Math.max(0.1, Math.min(0.4, box.max.y - b.getWorldPosition(AT).y)) : box.max.y }
    }
    const h = this.head!
    if (h.bone) h.bone.getWorldPosition(AT); else of.getWorldPosition(AT)
    AT.y += h.top; s.position.copy(AT)
    const k = titleScale(titlePhone(cam.aspect * viewH, viewH)), px = 2 * Math.tan(cam.fov * Math.PI / 360) * AT.applyMatrix4(cam.matrixWorldInverse).z * -1 / viewH // metres a screen pixel covers there
    s.scale.set(TITLE_ATLAS.cellW * k * px, TITLE_ATLAS.cellH * k * px, 1); s.center.set(0.5, -TITLE_LOOK.above / (TITLE_ATLAS.cellH * k))
  }

  dispose() { this.sprite?.material.map?.dispose(); this.sprite?.material.dispose(); this.sprite?.removeFromParent(); this.sprite = null }
}
