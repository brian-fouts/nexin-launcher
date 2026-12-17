// Of Fire and Fang's SH7 shadow-mask check (?shademask=1, no server; cto SH7 harness test): the real scene (crown
// proxies, rocks and ruins, building models and proxies, the live light, shadow map, bias and fitted frame) rendered
// top-down with a ShadowMaterial ground at the server's shares (fangShadeMask.json, one with 20 walls / towers), read
// at every nav-cell centre and compared with the server's shade_layer (fangShade.maskCompare). Results in
// window.__shadeMask (one row a case, with a diff picture); driven by scripts/fang-shade-mask.mjs (muted, harness).
import { FangScene } from "./fangScene";
import { sunOf } from "./fangSun";
import { maskCompare, unpackBits } from "./fangShade";
import { buildingRows } from "./fangVillage";

export async function shadeMaskPage(app: HTMLElement) {
  document.title = "Of Fire and Fang shadow mask";
  const q = new URLSearchParams(location.search);
  const tile = Number(q.get("tile") ?? 60);
  const fx = (await import("./fangShadeMask.json")).default as any;
  const g = fx.grid, n = g.w * g.h;
  const scene = new FangScene();
  app.append(scene.renderer.domElement);
  const skip = unpackBits(fx.covers, n);
  const out: any[] = [];
  for (const c of fx.cases) {
    scene.village.setBuildings(buildingRows(c.buildings));
    const t0 = performance.now();
    const client = scene.shadowMask(c.sun, g, tile);
    const server = unpackBits(c.layer, n);
    const solid = unpackBits(c.solid, n), off = skip.map((v, k) => v | solid[k]);
    const r = maskCompare(server, client, g.w, g.h, off, sunOf(c.u)[1]); // the share's band from fangSun (cto ruling 2)
    // the diff picture: shade both (grey), sun both (white), server-only (red), drawn-only (blue); north up
    const cv = document.createElement("canvas"); cv.width = g.w; cv.height = g.h;
    const cx = cv.getContext("2d")!, img = cx.createImageData(g.w, g.h);
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
      const k = j * g.w + i, p = ((g.h - 1 - j) * g.w + i) * 4, s = server[k], d = client[k];
      const col = off[k] ? [255, 220, 0] : s && d ? [110, 110, 110] : !s && !d ? [255, 255, 255] : s ? [220, 0, 0] : [0, 60, 255];
      img.data.set([...col, 255], p);
    }
    cx.putImageData(img, 0, 0);
    out.push({ u: c.u, bucket: c.bucket, sun: c.sun, built: c.buildings.length, cells: r.cells, agree: r.agree,
      share: Math.round(r.share * 10000) / 100, far: r.far, depth: r.depth, biggest: r.biggest, lowSun: r.lowSun, el: Math.round(sunOf(c.u)[1] * 10) / 10, farAt: r.farAt.map((k: number) => [g.x0 + (k % g.w + 0.5) * g.c, g.y0 + (Math.floor(k / g.w) + 0.5) * g.c, server[k] ? "server" : "drawn"]),
      pass: r.pass, drawn: client.reduce((a: number, v: number) => a + v, 0), ms: Math.round(performance.now() - t0), png: cv.toDataURL("image/png") });
  }
  scene.village.setBuildings([]);
  const casters: string[] = [];
  (scene as any).scene.traverse((o: any) => { if (o.isMesh && o.castShadow && o.visible) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; casters.push(`${o.name || o.type}<${o.parent?.name || o.parent?.type}>:${o.material?.type}:${o.material?.color?.getHexString?.()}:${o.geometry.attributes.position.count}v:[${b.min.toArray().map(Math.round)}]-[${b.max.toArray().map(Math.round)}]`); } });
  (window as any).__shadeCasters = casters;
  (window as any).__shadeMask = out;
}
