// Node helper for the march-gait review tools: lets the game's own loadCharacter (td/render/horde.ts) read the private
// game LODs from tools/march-review/.out/art (gitignored) under Node, with the textures stripped (no image decoder in
// Node; the measures only need the skeleton and the clips). Run with vite-node inside the arcade-frontend container.
import fs from "node:fs";
import path from "node:path";

/** A GLB with its images, textures and samplers removed (materials keep their colours). */
export function stripTextures(buf: Buffer): Buffer {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  delete json.images; delete json.textures; delete json.samplers;
  for (const m of json.materials ?? []) {
    delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture;
    if (m.pbrMetallicRoughness) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
    if (m.extensions) delete m.extensions;
  }
  if (json.extensionsUsed) json.extensionsUsed = json.extensionsUsed.filter((e: string) => !/texture/i.test(e));
  if (json.extensionsRequired) json.extensionsRequired = json.extensionsRequired.filter((e: string) => !/texture/i.test(e));
  let js = Buffer.from(JSON.stringify(json), "utf8");
  const pad = (4 - (js.length % 4)) % 4;
  js = Buffer.concat([js, Buffer.alloc(pad, 0x20)]);
  const rest = buf.subarray(20 + jsonLen);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + rest.length, 8);
  head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([head, js, rest]);
}

/** fetch() for /art/characters/game/<id>.glb served from `dir`. */
export function serveArt(dir: string) {
  const g = globalThis as any;
  g.ProgressEvent ??= class extends Event { lengthComputable: boolean; loaded: number; total: number;
    constructor(t: string, o: any = {}) { super(t); this.lengthComputable = !!o.lengthComputable; this.loaded = o.loaded ?? 0; this.total = o.total ?? 0; } };
  g.self ??= globalThis; g.window ??= globalThis;
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input.url;
    const m = /\/art\/characters\/game\/([\w-]+\.glb)$/.exec(url);
    if (!m) return real(input, init);
    const b = stripTextures(fs.readFileSync(path.join(dir, m[1])));
    return new Response(b, { status: 200, headers: { "Content-Type": "model/gltf-binary" } });
  }) as typeof fetch;
}
