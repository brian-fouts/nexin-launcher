// /preload.json: the files this game downloads, so the matchmaker can fetch them before the player arrives (owner:
// every play session skips downloading the expensive assets). Written after `vite build` by the plugin in
// vite.config.ts. Identical copy in every game frontend (scripts/tests/test_preload_copies.sh checks).

export type BuiltFile = { path: string; bytes: number }
export type Manifest = { version: 1; bytes: number; files: { url: string; bytes: number }[] }

/** Not worth preloading: the page itself (always revalidated), the manifest, source maps and text notes. */
const SKIP = /(^|\/)(index\.html|preload\.json)$|\.(map|txt|md)$|(^|\/)\./

export function manifest(files: BuiltFile[]): Manifest {
  const keep = files.filter((f) => !SKIP.test(f.path))
    // code first (it's what the page needs to start), then the biggest files
    .sort((a, b) => Number(b.path.startsWith("assets/")) - Number(a.path.startsWith("assets/")) || b.bytes - a.bytes || a.path.localeCompare(b.path))
  return { version: 1, bytes: keep.reduce((s, f) => s + f.bytes, 0), files: keep.map((f) => ({ url: "/" + f.path, bytes: f.bytes })) }
}
