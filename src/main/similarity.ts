// Warns when a new script reads like an earlier episode. Runs locally on word sequences, so it costs nothing and can
// recheck while the user edits. Hadith translations are removed first: two videos on the same hadith must quote it
// word for word, and that alone should not count as a copy.
import type { ScriptMatch } from '@shared/types'
import { HADITHS, modernTopicsIn, plainWords, projectHadith } from '@shared/hadith'
import { stripVoiceTags } from '@shared/speech'
import { clipsOf, getProject, listProjects } from './repo'

const SHINGLE = 5
const MIN_SHINGLES = 12
const REPORT_FROM = 0.12
const QUOTES = HADITHS.map((h) => plainWords(h.translation))

function shingles(narration: string, quotes: string[] = QUOTES): Set<string> {
  let text = ` ${plainWords(narration)} `
  for (const q of quotes) text = text.split(` ${q} `).join(' ')
  const words = text.split(' ').filter(Boolean)
  const out = new Set<string>()
  for (let i = 0; i + SHINGLE <= words.length; i++) out.add(words.slice(i, i + SHINGLE).join(' '))
  return out
}

/** Share of the smaller set found in the larger: a short script copied into a long one still scores high. */
function overlap(a: Set<string>, b: Set<string>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a]
  if (small.size < MIN_SHINGLES) return 0
  let hit = 0
  for (const s of small) if (large.has(s)) hit++
  return hit / small.size
}

/**
 * Earlier projects whose narration overlaps this text, plus any that use the same hadith. `narration` comes from the
 * renderer so the check follows unsaved edits.
 */
export function similarScripts(projectId: string, narration: string): ScriptMatch[] {
  if (typeof narration !== 'string' || narration.length > 200_000) throw new Error('Naskah tidak valid.')
  const hikmah = getProject(projectId).editor.hikmah
  const hadithId = hikmah?.hadithId
  // An imported hadith is not in the library list, and quoting it word for word is just as required.
  const own = projectHadith(hikmah)
  const quotes = own && !HADITHS.includes(own) ? [...QUOTES, plainWords(own.translation)] : QUOTES
  const mine = shingles(narration, quotes)
  const matches: ScriptMatch[] = []
  for (const p of listProjects()) {
    if (p.id === projectId) continue
    const other = getProject(p.id)
    const sameHadith = !!hadithId && other.editor.hikmah?.hadithId === hadithId
    const score = overlap(mine, shingles(clipsOf(p.id).map((c) => c.narration).join('\n'), quotes))
    if (score >= REPORT_FROM || sameHadith) matches.push({ projectId: p.id, title: p.title, score, sameHadith, updatedAt: p.updatedAt })
  }
  return matches.sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt).slice(0, 8)
}

export interface RecentHikmah {
  title: string
  approach: string | null
  opening: string
  closing: string
  modern: string[]
}

const firstWords = (text: string, n: number): string => stripVoiceTags(text).split(/\s+/).filter(Boolean).slice(0, n).join(' ')
const lastWords = (text: string, n: number): string => stripVoiceTags(text).split(/\s+/).filter(Boolean).slice(-n).join(' ')

/**
 * The latest Hikmah scripts on this computer, newest first: what the writer must not repeat. Only openings, closings and
 * the modern topics they used are passed on, since those are what made videos sound alike.
 */
export function recentHikmahScripts(projectId: string, limit = 8): RecentHikmah[] {
  const recent: RecentHikmah[] = []
  for (const p of [...listProjects()].sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (p.id === projectId) continue
    const hikmah = getProject(p.id).editor.hikmah
    if (!hikmah) continue
    const clips = clipsOf(p.id).filter((c) => c.narration.trim())
    if (!clips.length) continue
    const all = clips.map((c) => c.narration).join(' ')
    recent.push({
      title: p.title,
      approach: hikmah.chosen?.approach ?? null,
      opening: firstWords(clips[0].narration, 22),
      closing: lastWords(clips[clips.length - 1].narration, 18),
      modern: modernTopicsIn(all)
    })
    if (recent.length >= limit) break
  }
  return recent
}

/** Projects per hadith, so the Home picker can show which hadiths already have a video. */
export function hadithUsage(): Record<string, { projectId: string; title: string }[]> {
  const usage: Record<string, { projectId: string; title: string }[]> = {}
  for (const p of listProjects()) {
    const id = getProject(p.id).editor.hikmah?.hadithId
    if (id) (usage[id] ??= []).push({ projectId: p.id, title: p.title })
  }
  return usage
}
