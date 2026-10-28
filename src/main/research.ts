import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { LANGUAGES } from '@shared/models'
import type { ProjectBundle, Research, ResearchFact, ResearchSource } from '@shared/types'
import { getProject } from './repo'
import { getSecret } from './secrets'
import { getSettings } from './settings'
import { searchGrounded } from './services/gemini'
import { generateJson } from './services/llm'

/**
 * "Cari sumber" in the Ide step: facts about the idea from a real web search, each with the pages that back it.
 * Google Search (through the user's Gemini key) comes first; Wikipedia is the free fallback. Either way the links
 * come from the search results, and the script is then written from the ticked facts only (story.ts).
 */

const MAX_FACTS = 10
const UA = 'BangStory/1.0 (desktop video app)'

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
  pages: { url: string; title: string; site: string }[]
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
      const r = await fetch(uri, { redirect: 'manual', signal: AbortSignal.timeout(8000) })
      url = r.headers.get('location') || uri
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
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(6000) })
    if (!r.ok || !/html/i.test(r.headers.get('content-type') ?? '')) return null
    const html = (await r.text()).slice(0, 200_000)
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

const EXTRACT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    facts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          text: { type: 'string', description: 'One self-contained factual sentence in the video language.' },
          excerpt: { type: 'integer', description: 'Number of the excerpt that states it.' }
        },
        required: ['text', 'excerpt']
      }
    }
  },
  required: ['facts']
}

async function wikiJson(wiki: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', ...params })
  const r = await fetch(`https://${wiki}.wikipedia.org/w/api.php?${q}`, { headers: { 'Api-User-Agent': UA, 'User-Agent': UA }, signal: AbortSignal.timeout(10000) })
  if (!r.ok) throw new Error(`Wikipedia menjawab ${r.status}`)
  return (await r.json()) as Record<string, unknown>
}

/** Free fallback: the writer model only picks search words, then states facts from the article excerpts it is given. */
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
      const r = await wikiJson(t.wiki, { action: 'query', prop: 'extracts|info', inprop: 'url', exintro: '1', explaintext: '1', redirects: '1', titles: t.title })
      const p = (r.query as { pages?: { title: string; extract?: string; fullurl?: string }[] })?.pages?.[0]
      if (p?.extract?.trim() && p.fullurl) pages.push({ url: p.fullurl, title: `${p.title} - Wikipedia`, site: `${t.wiki}.wikipedia.org`, text: p.extract.slice(0, 3000) })
    } catch {
      // Same: skip the page.
    }
  }
  if (!pages.length) throw new Error('Wikipedia tidak menemukan artikel yang cocok dengan ide ini. Coba tulis nama tokoh, tempat, atau peristiwanya lebih jelas.')
  const r = await generateJson<{ facts?: unknown }>({
    system: `You extract facts for a video narrator. Use ONLY what the numbered excerpts say; never add knowledge of your own. Write each fact in ${lang}.`,
    prompt: `Video idea:\n${idea}\n\n${pages.map((p, i) => `Excerpt ${i + 1} (${p.title}):\n${p.text}`).join('\n\n')}\n\nGive 6 to 10 facts that matter for this video.`,
    schema: EXTRACT_SCHEMA,
    name: 'wiki_facts'
  })
  const facts = (Array.isArray(r.facts) ? r.facts : [])
    .map((f: { text?: unknown; excerpt?: unknown }) => ({ text: str(f?.text), n: Math.round(Number(f?.excerpt)) - 1 }))
    .filter((f) => f.text)
    .slice(0, MAX_FACTS)
    .map((f) => ({ text: f.text, pages: f.n >= 0 && f.n < pages.length ? [f.n] : [] }))
  return { facts, pages: pages.map(({ url, title, site }) => ({ url, title, site })) }
}

/** Searches for the project's idea. The user's own links from an earlier search are kept. */
export async function researchIdea(projectId: string): Promise<{ research: Research; note: string | null }> {
  const project = getProject(projectId)
  const idea = project.synopsis.trim()
  if (!idea) throw new Error('Tulis ide cerita dulu, baru cari sumbernya.')
  const lang = languageOf(project.language)
  let engine: Research['engine'] = 'google'
  let note: string | null = null
  let found: Found
  if (getSecret('gemini')) {
    try {
      found = await viaGoogle(idea, lang)
      if (!found.facts.length) throw new Error('jawabannya kosong')
    } catch (e) {
      note = `Pencarian Google lewat Gemini gagal (${(e as Error).message}), jadi sumber diambil dari Wikipedia.`
      engine = 'wikipedia'
      found = await viaWikipedia(idea, project.language, lang)
    }
  } else {
    engine = 'wikipedia'
    found = await viaWikipedia(idea, project.language, lang)
  }
  if (!found.facts.length) throw new Error('Tidak ada fakta yang ditemukan. Coba tulis idenya lebih jelas: tokoh, tempat, dan tahunnya.')

  const sources: ResearchSource[] = []
  const idOf = new Map<number, string>()
  found.pages.forEach((p, i) => {
    const same = sources.find((s) => s.url === p.url)
    if (same) return idOf.set(i, same.id)
    const s = { id: randomUUID(), title: p.title, url: p.url, site: p.site }
    sources.push(s)
    idOf.set(i, s.id)
  })
  const facts: ResearchFact[] = found.facts.map((f) => {
    const sourceIds = [...new Set(f.pages.map((i) => idOf.get(i)!).filter(Boolean))]
    return { id: randomUUID(), text: f.text, sourceIds, use: sourceIds.length > 0 }
  })
  // Only pages that back a fact are listed; a search also returns pages it did not end up using.
  const cited = sources.filter((s) => facts.some((f) => f.sourceIds.includes(s.id)))
  const manual = (project.editor.research?.sources ?? []).filter((s) => s.manual)
  return {
    research: { searchedAt: Date.now(), engine, facts, sources: [...cited, ...manual], useInScript: true },
    note
  }
}

/** The ticked facts, numbered, for script and fact-check prompts; empty when the research is off or has none. */
export function usableFacts(research: Research | undefined): ResearchFact[] {
  return research?.useInScript ? research.facts.filter((f) => f.use && f.text.trim()) : []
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
  const confirmed = claims.filter((c) => c.source.trim())
  if (!research?.sources.length && !confirmed.length) return null

  const out: string[] = [`SUMBER CERITA: ${bundle.project.title}`, '']
  if (research?.sources.length) {
    const engine = research.engine === 'google' ? 'Google Search (lewat Gemini)' : 'Wikipedia'
    if (research.facts.length) out.push(`Dicari lewat ${engine} pada ${new Date(research.searchedAt).toLocaleString('id-ID')}.`, '')
    out.push('=== DAFTAR SUMBER ===')
    research.sources.forEach((s, i) => out.push(`[${i + 1}] ${s.title}${s.site && !s.title.includes(s.site) ? ` (${s.site})` : ''}`, `    ${s.url}`))
    const used = research.facts.filter((f) => f.use)
    if (used.length) {
      out.push('', '=== FAKTA YANG DIPAKAI ===')
      used.forEach((f, i) => {
        const refs = f.sourceIds.map((id) => sourceNumber(research, id)).filter((n) => n > 0)
        out.push(`${i + 1}. ${f.text} ${refs.length ? refs.map((n) => `[${n}]`).join('') : '(tanpa sumber)'}`)
      })
      const usage = research.usage ?? {}
      const rows = bundle.clips
        .map((c, i) => ({ c, i, ids: (usage[c.id] ?? []).filter((id) => used.some((f) => f.id === id)) }))
        .filter((r) => r.ids.length)
      if (rows.length) {
        out.push('', '=== FAKTA PER ADEGAN ===')
        for (const r of rows) out.push(`Klip ${r.i + 1} (${stamp(starts[r.i] ?? 0)}) ${r.c.title}: fakta ${r.ids.map((id) => used.findIndex((f) => f.id === id) + 1).join(', ')}`)
      }
    }
  }
  if (claims.length) {
    out.push('', '=== CEK FAKTA (langkah Naskah) ===')
    for (const c of claims) out.push(`- Adegan ${c.scene}: ${c.claim}`, `  ${c.source.trim() ? `Sumber: ${c.source.trim()}` : c.done ? 'Sudah dicek, tanpa link.' : 'Belum ada sumber.'}`)
  }
  out.push(
    '',
    '=== CATATAN ===',
    '- Link di atas berasal dari hasil pencarian, bukan ditulis AI. Tetap buka dan baca sekilas sebelum dipakai di deskripsi.',
    '- Bagian cerita yang didramatisasi (dialog, pikiran tokoh) tidak punya sumber dan memang tidak perlu.'
  )
  const path = sourcesPath(videoPath)
  // CRLF and a BOM so Notepad on any Windows version shows the lines and accented letters correctly.
  writeFileSync(path, '﻿' + out.join('\r\n') + '\r\n', 'utf8')
  return path
}
