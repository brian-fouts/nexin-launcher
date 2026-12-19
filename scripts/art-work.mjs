// Where the art work files live (sources, stages, strips, motion-venv): `art-work/` in the main checkout of this repo,
// a gitignored link to the owner's network drive. Worktrees resolve to the main checkout's folder, so every session
// uses the same files. NEXIN_ART_WORK overrides it (tests). Never a folder under the home directory: Claude stays
// inside the repo (CLAUDE.md hard rules).
//   node scripts/art-work.mjs   prints the folder
import { execFileSync } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

/** The main checkout's root: the parent of git's common dir (the same for every worktree). */
export function mainCheckout(cwd = HERE) {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd, encoding: 'utf8' }).trim()
  return path.dirname(common)
}

export function artWork(env = process.env, cwd = HERE) {
  return env.NEXIN_ART_WORK || path.join(mainCheckout(cwd), 'art-work')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(artWork())
