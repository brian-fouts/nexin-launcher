// Test/review fixture: the castle kit pieces Flintlock uses, read from public/models/castle with Node's fs (tests only).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { KIT_PIECES, parseGlb, type Kit } from "./flintlockKit";

export function kitFromDisk(): Kit {
  return Object.fromEntries(KIT_PIECES.map((n) => {
    const b: Uint8Array = readFileSync(new URL(`../../public/models/castle/${n}.glb`, import.meta.url));
    return [n, parseGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, n)];
  })) as Kit;
}
