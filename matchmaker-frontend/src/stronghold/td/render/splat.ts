// Messy ground splats (oil slicks): a ragged blob with drips and satellite droplets instead of a perfect circle.
// Everything stays within radius 1 (the rule radius is scaled on top), so what you see is never bigger than what counts.
import * as THREE from "three";
import { rng } from "../game/geometry";

/** Outline points of a splat (unit radius at most), for tests and for the geometry. */
export function splatShapes(seed: number): [number, number][][] {
  const rand = rng(seed * 9301 + 49297);
  const shapes: [number, number][][] = [];
  const ph = [rand() * 6.28, rand() * 6.28, rand() * 6.28, rand() * 6.28];
  const main: [number, number][] = [];
  const N = 72;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    let r = 0.72 + 0.1 * Math.sin(3 * a + ph[0]) + 0.07 * Math.sin(5 * a + ph[1]) + 0.05 * Math.sin(9 * a + ph[2])
      + 0.03 * Math.sin(17 * a + ph[3]);
    r += (rand() - 0.5) * 0.04;
    main.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  shapes.push(main);
  // Drips: thin tongues running out from the blob.
  const drips = 2 + Math.floor(rand() * 3);
  for (let k = 0; k < drips; k++) {
    const a = rand() * Math.PI * 2;
    const len = 0.85 + rand() * 0.13;
    const w = 0.05 + rand() * 0.05;
    const tongue: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const r = 0.55 + (len - 0.55) * t;
      const side = w * (1 - t * 0.7);
      tongue.push([Math.cos(a) * r - Math.sin(a) * side, Math.sin(a) * r + Math.cos(a) * side]);
    }
    for (let i = 10; i >= 0; i--) {
      const t = i / 10;
      const r = 0.55 + (len - 0.55) * t;
      const side = -w * (1 - t * 0.7);
      tongue.push([Math.cos(a) * r - Math.sin(a) * side, Math.sin(a) * r + Math.cos(a) * side]);
    }
    shapes.push(tongue);
  }
  // Droplets flung around it.
  const drops = 4 + Math.floor(rand() * 5);
  for (let k = 0; k < drops; k++) {
    const a = rand() * Math.PI * 2;
    const rr = 0.04 + rand() * 0.07;
    const d = Math.min(1 - rr * 1.25, 0.8 + rand() * 0.2);
    const cx = Math.cos(a) * d;
    const cz = Math.sin(a) * d;
    const drop: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      const b = (i / 10) * Math.PI * 2;
      drop.push([cx + Math.cos(b) * rr * (0.8 + rand() * 0.4), cz + Math.sin(b) * rr]);
    }
    shapes.push(drop);
  }
  return shapes;
}

const cache = new Map<number, THREE.BufferGeometry>();

/** One of a handful of splat geometries, lying flat, picked by id. */
export function splatGeometry(id: number): THREE.BufferGeometry {
  const variant = Math.abs(id) % 8;
  let geo = cache.get(variant);
  if (!geo) {
    const shapes = splatShapes(variant + 1).map((pts) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z))));
    geo = new THREE.ShapeGeometry(shapes, 6).rotateX(-Math.PI / 2); // face up
    cache.set(variant, geo);
  }
  return geo;
}
