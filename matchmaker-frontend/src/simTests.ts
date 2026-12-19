// Heavy tests (src/sim-tests.txt) run before merge, not in CI (owner 2026-12-20). NEXIN_TESTS (vitest setupFiles):
//   fast  CI: skip the listed tests      sims  scripts/test-sims.sh: only the listed tests      unset  everything
import { beforeEach } from 'vitest'
import listText from './sim-tests.txt?raw'

/** The list's key for a test: its file, then each describe, then its name, joined by " > ". */
export function simKey(file: string, names: string[]): string {
  return [file, ...names].join(' > ')
}

/** Lines of sim-tests.txt, without comments and blanks. */
export function parseSimList(text: string): Set<string> {
  return new Set(text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')))
}

/** Whether a test runs in this mode. */
export function runsIn(mode: string, listed: boolean): boolean {
  return mode === 'fast' ? !listed : mode === 'sims' ? listed : true
}

const mode = ((globalThis as any).process?.env?.NEXIN_TESTS as string) || ''
if (mode) {
  const list = parseSimList(listText)
  beforeEach((ctx) => {
    const file: any = ctx.task.file
    const names: string[] = []
    for (let t: any = ctx.task; t && t !== file; t = t.suite) names.unshift(t.name)
    if (!runsIn(mode, list.has(simKey(file?.name ?? '', names)))) ctx.skip()
  })
}
