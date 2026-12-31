// Bakes Nexin Tanks' ground away from the page's own thread (tanksGround.ts asks for one piece at a time).
import { Baker, FILES, Terrain, type Info, type MapData, type Pics } from "./tanksTerrain";

const post = (m: unknown, give: Transferable[] = []) => (self as unknown as Worker).postMessage(m, give);
let baker: Baker | null = null, small: OffscreenCanvas | null = null;
self.onmessage = async (e: MessageEvent<{ start?: { map: MapData; info: Info; urls: Record<string, string> }; bake?: { x: number; y: number; size: number } }>) => {
  try {
    const { start, bake } = e.data;
    if (start) {
      const got = await Promise.all(FILES.map(async (f) => { const r = await fetch(start.urls[f]); if (!r.ok) throw new Error(`${f}: ${r.status}`); return [f, await createImageBitmap(await r.blob())] as const; }));
      baker = new Baker(new Terrain(start.map, start.info), start.info, Object.fromEntries(got) as unknown as Pics, (w, h) => new OffscreenCanvas(w, h));
      post({ ready: true });
    }
    if (bake && baker) {
      const t0 = performance.now(), { canvas, lava } = baker.piece(bake.x, bake.y), n = bake.size;
      if (!small || small.width !== n) small = new OffscreenCanvas(n, n);
      const g = small.getContext("2d")!; g.clearRect(0, 0, n, n); g.imageSmoothingQuality = "high"; g.drawImage(canvas, 0, 0, n, n);
      const image = small.transferToImageBitmap(); post({ x: bake.x, y: bake.y, size: n, lava, image, ms: performance.now() - t0 }, [image]);
    }
  } catch (err) { post({ error: String(err) }); }
};
