import { hadithById, projectHadith } from '@shared/hadith'
import { IDEAS_SCHEMA, ideaLenses, ideaRules, readIdeas, type IdeaRequest, type IdeaSuggestion } from '@shared/ideas'
import { LANGUAGES } from '@shared/models'
import { importedHadithById } from './hadithSource'
import { getProject } from './repo'
import { generateJson } from './services/llm'

const KINDS = ['story', 'cartoon', 'hikmah'] as const
const LOOKS = ['standard', 'classic', 'daily'] as const

/** "Saran AI" for the idea box. Uses the active story model only; nothing is saved until the user picks an idea. */
export async function suggestIdeas(input: IdeaRequest): Promise<IdeaSuggestion[]> {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<IdeaRequest>
  const kind = KINDS.find((k) => k === raw.kind) ?? 'story'
  const look = LOOKS.find((l) => l === raw.look)
  const language = LANGUAGES.find((l) => l.code === raw.language)?.english ?? 'Indonesian'
  const avoid = (Array.isArray(raw.avoid) ? raw.avoid : []).filter((t): t is string => typeof t === 'string').map((t) => t.slice(0, 120)).slice(-60)
  const theme = typeof raw.theme === 'string' ? raw.theme.trim().slice(0, 1500) : ''
  const req: IdeaRequest = { kind, language: raw.language ?? '', look, avoid }
  let hadith: object | null = null
  if (kind === 'hikmah') {
    // The project's own copy first: an imported hadith stays usable in its project after leaving the picker.
    const own = typeof raw.projectId === 'string' ? projectHadith(getProject(raw.projectId).editor.hikmah) : undefined
    const h = (own && own.id === raw.hadithId ? own : undefined) ?? hadithById(raw.hadithId) ?? importedHadithById(raw.hadithId)
    if (!h) throw new Error('Pilih hadisnya dulu, lalu minta saran sudut pandang.')
    // What the hadith is about, for understanding only; its words stay app-owned and are never sent to be rewritten.
    hadith = { title: h.title, theme: h.theme, summary: h.summary, anchor: h.anchor }
  }
  const result = await generateJson<unknown>({
    name: 'idea_suggestions',
    system: ideaRules(req, language),
    prompt: JSON.stringify({ ...(theme ? { theme } : {}), ...(hadith ? { hadith } : {}), lenses: ideaLenses(kind, look), avoid }),
    schema: IDEAS_SCHEMA
  })
  const ideas = readIdeas(result, avoid)
  if (!ideas.length) throw new Error('AI belum memberikan saran. Coba lagi atau pilih model lain di Pengaturan.')
  return ideas
}
