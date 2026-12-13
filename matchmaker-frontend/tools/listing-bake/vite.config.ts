// Dev server for the listing picture bake (docs/art/game-listing.md, docs/tech/game-listing-pictures.md L3/P3). Never
// part of the matchmaker-frontend build (its own root; vite build only reads ../../index.html). Started by run.sh.
//
// No import from 'vite': the config is loaded from this folder, and vite/three live in the bake's own env
// (LISTING_ENV, made by run.sh), not in matchmaker-frontend/node_modules. Private models are read where they already
// live (LISTING_ART, default the checkout's public/art) and served at /art/; nothing is copied anywhere.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const mm = path.resolve(here, '../..') // matchmaker-frontend
const repo = path.resolve(mm, '..')
const env = process.env.LISTING_ENV ?? ''
if (!env) throw new Error('LISTING_ENV is not set (run tools/listing-bake/run.sh)')
const art = process.env.LISTING_ART ?? path.join(mm, 'public/art')
const hdri = process.env.LISTING_HDRI ?? ''
const font = process.env.LISTING_FONT ?? '' // the caption font (Cinzel, SIL OFL 1.1): read in place, baked into pixels
const three = path.join(env, 'node_modules/three')

const TYPES: Record<string, string> = { '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.jpg': 'image/jpeg', '.png': 'image/png', '.ttf': 'font/ttf' }

/** Serves files under `dir` at `prefix` (read only, no directory listing, no paths outside `dir`). */
function serve(prefix: string, dir: string) {
  return (req: { url?: string }, res: { statusCode: number; setHeader(k: string, v: string): void; end(b?: Buffer): void }, next: () => void) => {
    if (!req.url?.startsWith(prefix) || !dir) return next()
    const rel = decodeURIComponent(req.url.slice(prefix.length).split('?')[0])
    const file = path.resolve(dir, rel)
    if (!file.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.statusCode = 404
      return res.end()
    }
    res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
    res.end(fs.readFileSync(file))
  }
}

export default {
  root: here,
  publicDir: path.join(mm, 'public'),
  logLevel: 'warn',
  resolve: {
    alias: [
      { find: /^three$/, replacement: path.join(three, 'build/three.module.js') },
      { find: /^three\/(.*)$/, replacement: path.join(three, '$1') },
    ],
  },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: {
    port: Number(process.env.LISTING_PORT ?? 5471),
    strictPort: true,
    host: '127.0.0.1',
    fs: { strict: true, allow: [repo, env] },
  },
  plugins: [{
    name: 'listing-bake-private-art',
    configureServer(s: { middlewares: { use(fn: unknown): void } }) {
      s.middlewares.use(serve('/art/', art))
      s.middlewares.use(serve('/hdri/', hdri))
      s.middlewares.use(serve('/font/', font))
      s.middlewares.use(serve('/td-textures/', path.join(repo, 'tower-defense-frontend/public/textures')))
    },
  }],
}
