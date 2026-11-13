// Fetches a narration by its sunnah.com number and keeps the user's imported hadiths. sunnah.com refuses automated
// requests, so the text comes from hadith-api by fawazahmed0 (served by jsDelivr), the mirror the curated library was
// already checked against. Each collection is downloaded once (Arabic plus Indonesian, about 15 MB a book) and cached.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { HADITHS } from '@shared/hadith'
import type { Hadith } from '@shared/hadith'
import {
  buildImportedHadith, hadithRefLabel, importDraft, parseHadithRef, readImportedHadith,
  type HadithBook, type HadithImportDraft, type HadithImportEdit, type HadithRef
} from '@shared/hadithImport'
import { dataDir } from './paths'

const SOURCE = 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions'
const DOWNLOAD_TIMEOUT_MS = 3 * 60 * 1000

interface Edition {
  hadiths: { hadithnumber: number; arabicnumber: string | number; text: string; reference?: { book?: number; hadith?: number } }[]
}

const editions = new Map<string, Promise<Edition>>()

function edition(name: string): Promise<Edition> {
  const cached = editions.get(name)
  if (cached) return cached
  const task = (async (): Promise<Edition> => {
    const dir = join(dataDir(), 'hadith-source')
    const file = join(dir, `${name}.min.json`)
    const parse = (text: string): Edition => {
      const data = JSON.parse(text) as Edition
      if (!Array.isArray(data?.hadiths) || !data.hadiths.length) throw new Error('bad edition')
      return data
    }
    if (existsSync(file)) {
      try { return parse(readFileSync(file, 'utf8')) } catch { /* a broken cache is downloaded again */ }
    }
    const res = await fetch(`${SOURCE}/${name}.min.json`, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) }).catch(() => null)
    if (!res?.ok) throw new Error('Sumber hadis belum bisa diunduh. Periksa koneksi internet lalu coba lagi.')
    const text = await res.text()
    const data = parse(text)
    mkdirSync(dir, { recursive: true })
    writeFileSync(`${file}.part`, text, 'utf8')
    renameSync(`${file}.part`, file)
    return data
  })()
  editions.set(name, task)
  // A failed download must not stick: the next search tries again.
  task.catch(() => editions.delete(name))
  return task
}

const letter = (i: number): string => String.fromCharCode(96 + i)

/**
 * sunnah.com numbers Muslim by Fuad Abdul Baqi with a variant letter (1914b); the edition stores that as arabicnumber
 * "1914.02" beside its own running number. Bukhari's numbers are the same in both.
 */
function findEntry(data: Edition, ref: HadithRef): { entry: Edition['hadiths'][number]; ref: HadithRef } | null {
  if (ref.book === 'bukhari') {
    const entry = data.hadiths.find((h) => h.hadithnumber === ref.number)
    return entry ? { entry, ref } : null
  }
  const variants = data.hadiths
    .map((h) => { const [n, sub] = String(h.arabicnumber).split('.'); return { h, n: Number(n), sub: sub ? Number(sub) : 0 } })
    .filter((v) => v.n === ref.number)
    .sort((a, b) => a.sub - b.sub)
  if (!variants.length) return null
  const wanted = ref.variant ? ref.variant.charCodeAt(0) - 96 : 0
  const pick = wanted ? variants.find((v) => v.sub === wanted || (wanted === 1 && v.sub === 0)) : variants[0]
  if (!pick) return null
  return { entry: pick.h, ref: { ...ref, variant: pick.sub ? letter(pick.sub) : '' } }
}

async function sourceText(query: string): Promise<HadithImportDraft> {
  const asked = parseHadithRef(query)
  if (!asked) throw new Error('Tulis nama kitab dan nomornya, misalnya Muslim 1914b atau Bukhari 6416.')
  const book: HadithBook = asked.book
  const [arabic, indonesian] = await Promise.all([edition(`ara-${book}`), edition(`ind-${book}`)])
  const found = findEntry(arabic, asked)
  if (!found) throw new Error(`${hadithRefLabel(asked)} tidak ada di Shahih ${book === 'bukhari' ? 'Bukhari' : 'Muslim'}. Periksa lagi nomornya di sunnah.com.`)
  const translation = indonesian.hadiths.find((h) => h.hadithnumber === found.entry.hadithnumber)
  if (!translation?.text.trim()) throw new Error(`Terjemahan Indonesia untuk ${hadithRefLabel(found.ref)} belum tersedia di sumber.`)
  const r = found.entry.reference
  return importDraft({
    ref: found.ref,
    arabic: found.entry.text,
    translation: translation.text,
    inBook: r?.book !== undefined && r.hadith !== undefined ? `Book ${r.book}, Hadith ${r.hadith}` : ''
  })
}

/** The narration with the app's first guess at the part to quote, for the user to trim. */
export function lookupHadith(query: string): Promise<HadithImportDraft> {
  if (typeof query !== 'string' || query.length > 200) return Promise.reject(new Error('Nomor hadis tidak valid.'))
  return sourceText(query)
}

const libraryPath = (): string => join(dataDir(), 'hadiths.json')

export function importedHadiths(): Hadith[] {
  try {
    const raw = JSON.parse(readFileSync(libraryPath(), 'utf8')) as unknown
    return Array.isArray(raw) ? raw.flatMap((h) => readImportedHadith(h) ?? []) : []
  } catch {
    return []
  }
}

function saveLibrary(list: Hadith[]): void {
  mkdirSync(dataDir(), { recursive: true })
  writeFileSync(`${libraryPath()}.part`, JSON.stringify(list, null, 2), 'utf8')
  renameSync(`${libraryPath()}.part`, libraryPath())
}

export const importedHadithById = (id: unknown): Hadith | undefined => importedHadiths().find((h) => h.id === id)

/**
 * Adds a trimmed hadith to the user's list. The source is read again here rather than trusted from the renderer, so the
 * "only cut, never change" check runs against the real text.
 */
export async function addImportedHadith(query: string, edit: HadithImportEdit): Promise<Hadith> {
  if (!edit || typeof edit !== 'object') throw new Error('Isian hadis tidak valid.')
  const draft = await lookupHadith(query)
  const hadith = buildImportedHadith(draft, edit)
  if (HADITHS.some((h) => h.source === hadith.source || h.also === hadith.source)) throw new Error(`${hadith.source} sudah ada di daftar bawaan.`)
  saveLibrary([...importedHadiths().filter((h) => h.id !== hadith.id), hadith])
  return hadith
}

/** Projects keep their own copy, so removing it here only takes it off the picker. */
export function removeImportedHadith(id: string): void {
  if (typeof id !== 'string') throw new Error('Hadis tidak valid.')
  saveLibrary(importedHadiths().filter((h) => h.id !== id))
}
