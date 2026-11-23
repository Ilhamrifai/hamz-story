import { rmSync, writeFileSync } from 'node:fs'
import { LANGUAGES } from '@shared/models'
import type { ProjectBundle, Research, ResearchFact } from '@shared/types'
import { confirmedFactClaims, exportResearch, usableResearchFacts } from '@shared/research'
import { getProject } from './repo'
import { getSecret } from './secrets'
import { getSettings } from './settings'
import { searchGrounded } from './services/gemini'
import { generateJson } from './services/llm'
import { automaticResearch, readExternalSource } from './services/researchEvidence'
import { routerGoogleSearch } from './services/routerResearch'
import { fetchResearchPage, sourceKind } from './services/researchWeb'

/**
 * "Cari sumber" in the Ide step: facts about the idea from a real web search, each with the pages that back it.
 * Publication indexes run without a Gemini key; optional Google discovery adds web sources. Wikipedia also
 * discovers institutional references, and its own excerpts are used only as a labelled supplement.
 */

const MAX_FACTS = 10

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function languageOf(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.english ?? 'Indonesian'
}

function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

interface Found {
  facts: { text: string; pages: number[] }[]
  pages: { url: string; title: string; site: string; text?: string }[]
}

/** One fact per line from a model's list, without bullets, numbering, bold marks or citation brackets. */
function factLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^([-*•]|\d+[.)])\s+/.test(l))
    .map((l) =>
      l
        .replace(/^([-*•]|\d+[.)])\s+/, '')
        .replace(/\*\*/g, '')
        .replace(/\s*\[\d+(,\s*\d+)*\]/g, '')
        .trim()
    )
    .filter((l) => l.length > 15)
    .slice(0, MAX_FACTS)
}

const REDIRECT = /vertexaisearch\.cloud\.google\.com/i

/**
 * Google's grounding links are redirects through vertexaisearch; the page they point to is what belongs in a source
 * list. Grounding titles are usually just the site name, so the page's own title is fetched too.
 */
async function resolvePage(uri: string, title: string): Promise<{ url: string; title: string; site: string }> {
  let url = uri
  if (REDIRECT.test(uri)) {
    try {
      url = (await fetchResearchPage(uri)).url
    } catch {
      // The redirect link still opens the page; it is only less readable.
    }
  }
  const site = REDIRECT.test(url) ? title : siteOf(url) || title
  return { url, title: (await pageTitle(url)) || title || site, site }
}

/** The page's own <title>, best effort: some sites refuse or time out, and then the site name is shown instead. */
async function pageTitle(url: string): Promise<string | null> {
  if (REDIRECT.test(url)) return null
  try {
    const r = await fetchResearchPage(url)
    if (!/html/i.test(r.type)) return null
    const html = r.body.slice(0, 200_000)
    const m = /<title[^>]*>([^<]{3,300})<\/title>/i.exec(html)
    if (!m) return null
    return m[1]
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim()
  } catch {
    return null
  }
}

async function viaGoogle(idea: string, lang: string): Promise<Found> {
  const s = getSettings()
  const model = s.llmModels.gemini?.trim() || 'gemini-3.8-flash'
  const prompt = [
    'Research the topic of this video idea with Google Search before answering.',
    'Find evidence for the specific claims, retaining named places, dates, events and populations. Prioritize the relevant scientific authority, local agency, official investigation or peer-reviewed study. Return article pages rather than institutional homepages. General mechanisms are background, not proof of a specific event.',
    `Video idea:\n${idea}`,
    `Write 6 to 10 short factual statements in ${lang} that a narrator can safely say about this topic: dates, people, places, numbers, events, causes.`,
    'One statement per line, each line starting with "- ". Each statement is one self-contained sentence.',
    'Only state what the search results support. Where sources disagree or the matter is legend rather than record, say so in the statement.',
    'If the idea is fiction, give the real background it touches (era, place, science).',
    'No introduction, headings, closing remarks or links.'
  ].join('\n\n')
  const r = await searchGrounded(model, prompt)
  const norm = (t: string): string => t.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
  const supports = r.supports.map((x) => ({ text: norm(x.text), pages: x.pages })).filter((x) => x.text.length > 10)
  const facts = factLines(r.text).map((text) => {
    const line = norm(text)
    // A support's segment is a sentence or part of one, so it sits inside the fact line (or the reverse).
    const pages = supports
      .filter((x) => line.includes(x.text) || x.text.includes(line) || line.includes(x.text.slice(0, 60)) || x.text.includes(line.slice(0, 60)))
      .flatMap((x) => x.pages)
    return { text, pages: [...new Set(pages)] }
  })
  const used = [...new Set(facts.flatMap((f) => f.pages))]
  const resolved = await Promise.all(used.map((i) => resolvePage(r.pages[i]?.uri ?? '', r.pages[i]?.title ?? '')))
  const at = new Map(used.map((i, k) => [i, k]))
  return {
    facts: facts.map((f) => ({ text: f.text, pages: f.pages.map((i) => at.get(i)!).filter((k) => k !== undefined && resolved[k].url) })),
    pages: resolved
  }
}

const QUERY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    local: { type: 'array', items: { type: 'string' }, description: 'One or two Wikipedia article titles or short searches in the video language.' },
    english: { type: 'array', items: { type: 'string' }, description: 'One or two Wikipedia article titles or short searches in English.' }
  },
  required: ['local', 'english']
}

async function wikiJson(wiki: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', ...params })
  return JSON.parse((await fetchResearchPage(`https://${wiki}.wikipedia.org/w/api.php?${q}`)).body) as Record<string, unknown>
}

/** Discover institutional references and keep encyclopedia excerpts available as an explicit supplement. */
async function viaWikipedia(idea: string, langCode: string, lang: string): Promise<Found> {
  const q = await generateJson<{ local?: unknown; english?: unknown }>({
    system: 'You pick Wikipedia searches that cover the real topic of a video idea: the people, places, events or science in it.',
    prompt: `Video idea:\n${idea}\n\nVideo language: ${lang}`,
    schema: QUERY_SCHEMA,
    name: 'wiki_queries'
  })
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, 2) : [])
  const local = langCode === 'en' ? [] : list(q.local).map((s) => ({ wiki: langCode, s }))
  const searches = [...local, ...list(q.english).map((s) => ({ wiki: 'en', s }))]
  const titles: { wiki: string; title: string }[] = []
  for (const { wiki, s } of searches) {
    try {
      const r = await wikiJson(wiki, { action: 'query', list: 'search', srsearch: s, srlimit: '2' })
      for (const hit of ((r.query as { search?: { title: string }[] })?.search ?? []).slice(0, 2))
        if (!titles.some((t) => t.wiki === wiki && t.title === hit.title)) titles.push({ wiki, title: hit.title })
    } catch {
      // One failed search still leaves the others.
    }
  }
  const pages: { url: string; title: string; site: string; text: string }[] = []
  for (const t of titles.slice(0, 4)) {
    try {
      const r = await wikiJson(t.wiki, { action: 'query', prop: 'extracts|info|extlinks', ellimit: '100', inprop: 'url', exintro: '1', explaintext: '1', redirects: '1', titles: t.title })
      const p = (r.query as { pages?: { title: string; extract?: string; fullurl?: string; extlinks?: { url: string }[] }[] })?.pages?.[0]
      if (p?.extract?.trim() && p.fullurl) pages.push({ url: p.fullurl, title: `${p.title} - Wikipedia`, site: `${t.wiki}.wikipedia.org`, text: p.extract.slice(0, 3000) })
      for (const link of p?.extlinks ?? []) if (sourceKind(link.url) === 'institution' && !/(id\.loc\.gov|lux\.collections\.yale\.edu|\/authorities\/|\/catalogue\/)/i.test(link.url) && !pages.some((x) => x.url === link.url))
        pages.push({ url: link.url, title: siteOf(link.url), site: siteOf(link.url), text: '' })
    } catch {
      // Same: skip the page.
    }
  }
  if (!pages.length) throw new Error('Wikipedia tidak menemukan artikel yang cocok dengan ide ini. Coba tulis nama tokoh, tempat, atau peristiwanya lebih jelas.')
  return { facts: [], pages }
}

const pending = new Map<string, Promise<{ research: Research; note: string | null }>>()

/** Repeated clicks share one search; the original module and its exported source-note helpers stay compatible. */
export function researchIdea(projectId: string): Promise<{ research: Research; note: string | null }> {
  const existing = pending.get(projectId)
  if (existing) return existing
  const project = getProject(projectId)
  const lang = languageOf(project.language)
  const routerSearch = routerGoogleSearch()
  const task = automaticResearch(project, lang, {
    google: routerSearch
      ? async (queries) => {
        const pages = await routerSearch(`${project.synopsis}\nSpecific evidence searches:\n${queries.join('\n')}`)
        return Promise.all(pages.map((p) => resolvePage(p.url, p.title)))
      }
      : getSecret('gemini') ? async (queries) => (await viaGoogle(`${project.synopsis}\nSpecific evidence searches:\n${queries.join('\n')}`, lang)).pages : null,
    googleLabel: routerSearch ? 'Google Search lewat 9router/Antigravity' : 'Google Search lewat Gemini',
    wikipedia: async () => (await viaWikipedia(project.synopsis, project.language, lang)).pages
  }).finally(() => pending.delete(projectId))
  pending.set(projectId, task)
  return task
}

export function readResearchSource(projectId: string, url: string) {
  const project = getProject(projectId)
  return readExternalSource(project, languageOf(project.language), url)
}

/** The ticked facts, numbered, for script and fact-check prompts; empty when the research is off or has none. */
export function usableFacts(research: Research | undefined, idea?: string): ResearchFact[] {
  return usableResearchFacts(research, idea)
}

export function sourceNumber(research: Research, id: string): number {
  return research.sources.findIndex((s) => s.id === id) + 1
}

/** `<video>-sumber.txt` next to the exported video. */
export function sourcesPath(videoPath: string): string {
  return videoPath.replace(/\.mp4$/i, '') + '-sumber.txt'
}

function stamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * A plain-text source list beside the video (opens in Notepad): the pages, the facts with their page numbers,
 * which facts each scene states, and the fact-check claims. Written only when there is at least one source.
 */
export function writeSourceNotes(bundle: ProjectBundle, videoPath: string, starts: number[]): string | null {
  const research = bundle.project.editor.research
  const claims = bundle.project.editor.factCheck?.claims ?? []
  const confirmed = confirmedFactClaims(bundle)
  const selected = exportResearch(bundle)
  const path = sourcesPath(videoPath)
  if (!research && !claims.length) {
    rmSync(path, { force: true })
    return null
  }

  const out: string[] = [`SUMBER CERITA: ${bundle.project.title}`, '']
  if (research) {
    const engine = { google: 'Google Search (lewat Gemini)', wikipedia: 'Wikipedia (pelengkap)', academic: 'Publikasi ilmiah dan sumber web', mixed: 'Publikasi ilmiah, web, dan Wikipedia', manual: 'Artikel yang ditambahkan sendiri' }[research.engine]
    if (research.facts.length) out.push(`Dicari lewat ${engine} pada ${new Date(research.searchedAt).toLocaleString('id-ID')}.`, '')
    out.push('=== SUMBER YANG MENDUKUNG NARASI ===')
    if (!selected.sources.length) out.push('Belum ada sumber riset yang lolos pemeriksaan untuk narasi saat ini. Cari ulang sumber, lalu jalankan Cek fakta di langkah Naskah.')
    selected.sources.forEach((s, i) => {
      out.push(`[${i + 1}] ${s.title}${s.year ? ` (${s.year})` : ''}${s.site && !s.title.includes(s.site) ? ` (${s.site})` : ''}`, `    ${s.url}`)
      if (s.doi) out.push(`    DOI: ${s.doi}`)
      if (s.readStatus) out.push(`    Dibaca: ${{ abstract: 'abstrak saja', page: 'teks halaman yang dapat diakses', unavailable: 'belum terbaca; tidak menjadi bukti' }[s.readStatus]}`)
      if (s.readNote) out.push(`    ${s.readNote}`)
      if (s.evidenceUrl && s.evidenceUrl !== s.url) out.push(`    Teks diambil dari: ${s.evidenceUrl}`)
    })
    const sourceIndex = (id: string): number => selected.sources.findIndex((s) => s.id === id) + 1
    const used = selected.facts
    if (used.length) {
      out.push('', '=== FAKTA YANG DIPAKAI ===')
      used.forEach((f, i) => {
        const refs = f.sourceIds.map(sourceIndex).filter((n) => n > 0)
        out.push(`${i + 1}. ${f.text} ${refs.length ? refs.map((n) => `[${n}]`).join('') : '(tanpa sumber)'}`)
        for (const e of f.evidence ?? []) out.push(`    Kutipan [${sourceIndex(e.sourceId)}] (${e.scope === 'background' ? 'latar penjelasan; bukan bukti peristiwa atau lokasi tertentu' : 'bukti langsung'}): "${e.quote}"`)
      })
      out.push('', '=== KUTIPAN NARASI PER ADEGAN ===')
      for (const scene of selected.scenes) for (const citation of scene.citations)
        out.push(`Klip ${scene.clipIndex + 1} (${stamp(starts[scene.clipIndex] ?? 0)}): "${citation.passage}"`,
          `    ${citation.scope === 'background' ? 'Latar penjelasan' : 'Bukti langsung'}: ${citation.sourceIds.map((id) => `[${sourceIndex(id)}]`).join('')}`)
    }
    const omitted = research.sources.length - selected.sources.length
    if (omitted) out.push('', `${omitted} kandidat sumber tidak disertakan karena belum terbaca, belum diperiksa, atau tidak mendukung narasi saat ini. Kandidat tetap tersedia di panel Sumber fakta.`)
  }
  if (confirmed.length) {
    out.push('', '=== SUMBER YANG KAMU KONFIRMASI ===')
    for (const c of confirmed) out.push(`- Adegan ${c.scene}: ${c.claim}`, `  Sumber: ${c.source.trim()}`)
  }
  if (claims.length > confirmed.length) out.push('', `${claims.length - confirmed.length} klaim belum memiliki konfirmasi sumber yang cocok dengan teks adegan saat ini.`)
  out.push(
    '',
    '=== CATATAN ===',
    '- Kutipan dicocokkan dengan teks yang terbaca. Tetap periksa relevansi, batas studi, dan kebenaran kesimpulannya.',
    '- Skenario hipotetis harus dibedakan dari hasil penelitian yang benar-benar diamati.',
    '- Bagian cerita yang didramatisasi (dialog, pikiran tokoh) tidak punya sumber dan memang tidak perlu.'
  )
  // CRLF and a BOM so Notepad on any Windows version shows the lines and accented letters correctly.
  writeFileSync(path, '﻿' + out.join('\r\n') + '\r\n', 'utf8')
  return path
}
