// Hadiths the user brings in by reference ("Muslim 1914b"), beside the curated library in hadith.ts. The words come from
// the published collection (hadith-api by fawazahmed0, the same source the library's numbers were checked against),
// never from a model, and the user may only cut words away: what is kept must be unbroken pieces of the source text in
// their original order, so the card and the quoted translation can never say something the narration does not.
import type { Hadith } from './hadith'

export type HadithBook = 'bukhari' | 'muslim'

export interface HadithRef {
  book: HadithBook
  number: number
  /** Muslim's variant letter as sunnah.com prints it (1914b); empty means the first or only one. */
  variant: string
}

/** One narration as the source prints it, chain of narrators included. */
export interface HadithSourceText {
  ref: HadithRef
  arabic: string
  translation: string
  /** sunnah.com's in-book reference, e.g. "Book 45, Hadith 166". */
  inBook: string
}

/** The app's first guess at the part worth quoting; the user trims it further. */
export interface HadithImportDraft {
  source: HadithSourceText
  arabic: string
  translation: string
  narrator: string
  title: string
}

export interface HadithImportEdit {
  arabic: string
  translation: string
  title: string
  anchor: string
}

const BOOK_NAME: Record<HadithBook, string> = { bukhari: 'Bukhari', muslim: 'Muslim' }
/** Long enough for any parable in the library (the longest is about 70 words), short enough to read aloud in full. */
export const IMPORT_MAX_WORDS = 120
const ARABIC_MAX = 900

/** "Sahih Muslim 1914b", "HR. Bukhari no. 6416", "muslim 1914 b", "sunnah.com/muslim:1914b". */
export function parseHadithRef(text: string): HadithRef | null {
  const m = String(text ?? '').toLowerCase().match(/\b(bukh[aāo]r[iy]|musl[iy]m)\b\D{0,14}?(\d{1,4})\s*([a-z])?\b/)
  if (!m) return null
  const book: HadithBook = m[1].startsWith('bukh') ? 'bukhari' : 'muslim'
  const number = Number(m[2])
  if (!(number > 0)) return null
  return { book, number, variant: book === 'muslim' ? (m[3] ?? '') : '' }
}

/** The second and later variants carry their letter; the first stays bare, as the library cites Muslim 1014. */
const shownVariant = (ref: HadithRef): string => (ref.variant && ref.variant !== 'a' ? ref.variant : '')
export const hadithRefLabel = (ref: HadithRef): string => `${BOOK_NAME[ref.book]} ${ref.number}${shownVariant(ref)}`
export const importedHadithId = (ref: HadithRef): string => `src-${ref.book}-${ref.number}${shownVariant(ref)}`
const sunnahReference = (ref: HadithRef): string => `${ref.book === 'bukhari' ? 'Sahih al-Bukhari' : 'Sahih Muslim'} ${ref.number}${ref.variant}`

/** Invisible direction marks and the editor's brackets around narrator names are not words of the hadith. */
const clean = (s: string): string => s.normalize('NFC').replace(/[‎‏؜]/g, '').replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim()
/** Quotes and spacing differ between a copy and its source without changing a word, so they are ignored when comparing. */
const squash = (s: string): string => clean(s).replace(/["'`‘’“”]/g, '').replace(/\s+/g, ' ').replace(/^[\s.,;:،]+|[\s.,;:،]+$/g, '').trim()
const trimEnds = (s: string): string => s.replace(/^[\s"'.,;:،-]+|[\s"'.,;:،-]+$/g, '').trim()

/** True when `piece` is the source with words cut away: each part between " … " is unbroken source text, in order. */
export function isPieceOf(piece: string, source: string): boolean {
  const parts = piece.split(/\s*(?:…|\.\.\.)\s*/).map(squash).filter(Boolean)
  if (!parts.length) return false
  const whole = squash(source)
  let from = 0
  for (const part of parts) {
    const at = whole.indexOf(part, from)
    if (at < 0) return false
    from = at + part.length
  }
  return true
}

/**
 * The quoted words when the source quotes them, otherwise the whole text, for the user to trim. The Indonesian edition
 * often opens a quote and never closes it, so a lone mark starts the quote and the text runs to the end.
 */
function quoted(text: string): string {
  const first = text.indexOf('"'), last = text.lastIndexOf('"')
  if (first < 0) return trimEnds(text)
  return trimEnds(last > first + 1 ? text.slice(first + 1, last) : text.slice(first + 1))
}

// "ﷺ" spelled out; editions write it with or without vowel marks, so marks may sit between any two letters.
const PROPHET_AR = new RegExp([...'صلى الله عليه وسلم'].map((c) => (c === ' ' ? '\\s+' : `${c}[\\u064B-\\u065F\\u0670]*`)).join(''), 'g')
const SAID_AR = /^[\s،,:]*(?:فَ?قَالَ|يَقُولُ)[ً-ٰٟ]*[\s،,:]*/

/** Without quote marks the Arabic matn usually follows the last "ﷺ said". */
function arabicMatn(text: string): string {
  if ((text.match(/"/g) ?? []).length >= 2) return quoted(text)
  const last = [...text.matchAll(PROPHET_AR)].at(-1)
  if (!last) return trimEnds(text)
  return trimEnds(text.slice(last.index + last[0].length).replace(SAID_AR, ''))
}

/** "… Rasulullah bersabda: 'Jadilah …" keeps only what was said; the lead-in is narration around it. */
const afterSaid = (text: string): string => trimEnds(text.replace(/^.{0,200}?\bbersabda\s*[:;,]?\s*['"]?/s, ''))

/**
 * A starting point the user trims. The Indonesian edition brackets every narrator name, so the chain ends at the last
 * bracket; the companion is the last name in it. Only about 60% of narrations quote the Prophet's words, so this is a
 * guess shown for editing, never used unchecked.
 */
export function importDraft(source: HadithSourceText): HadithImportDraft {
  const raw = source.translation.normalize('NFC').replace(/[‎‏]/g, '')
  const chainEnd = raw.lastIndexOf(']')
  const names = [...raw.slice(0, chainEnd + 1).matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim())
  // A narration that is only a chain ("… with this chain, the same") leaves nothing to guess; the whole text is shown.
  const translation = clean(afterSaid(quoted(chainEnd >= 0 ? raw.slice(chainEnd + 1) : raw))) || clean(raw)
  const arabic = clean(arabicMatn(source.arabic.normalize('NFC').replace(/[‎‏]/g, ''))) || clean(source.arabic)
  const words = translation.replace(/^[^\p{L}]+/u, '').split(/\s+/).filter(Boolean)
  return {
    source, arabic, translation,
    narrator: names.at(-1) ?? '',
    title: trimEnds(words.slice(0, 6).join(' ')) + (words.length > 6 ? '…' : '')
  }
}

const wordCount = (s: string): number => s.split(/\s+/).filter(Boolean).length

/** The user's trimmed text as a library card, or an Indonesian reason it cannot be one. */
export function buildImportedHadith(draft: HadithImportDraft, edit: HadithImportEdit, at = Date.now()): Hadith {
  const { source } = draft
  const arabic = clean(String(edit.arabic ?? ''))
  const translation = clean(String(edit.translation ?? ''))
  const title = clean(String(edit.title ?? '')).slice(0, 80)
  const anchor = clean(String(edit.anchor ?? '')).slice(0, 300)
  if (!arabic || !isPieceOf(arabic, source.arabic)) throw new Error('Teks Arab hanya boleh dipotong dari sumbernya, tidak boleh diubah atau ditambah. Tandai bagian yang dilompati dengan " … ".')
  if (!translation || !isPieceOf(translation, source.translation)) throw new Error('Terjemahan hanya boleh dipotong dari sumbernya, tidak boleh diubah atau ditambah. Tandai bagian yang dilompati dengan " … ".')
  if (wordCount(translation) > IMPORT_MAX_WORDS) throw new Error(`Terjemahan masih ${wordCount(translation)} kata. Naskah wajib membacakannya utuh, jadi potong sampai ${IMPORT_MAX_WORDS} kata atau kurang (biasanya cukup bagian sabdanya).`)
  if (arabic.length > ARABIC_MAX) throw new Error('Teks Arab terlalu panjang untuk kartu di video. Potong sampai bagian sabdanya saja.')
  if (title.length < 3) throw new Error('Beri judul singkat untuk kartu hadis ini.')
  return {
    id: importedHadithId(source.ref),
    title,
    theme: 'Dari sumber',
    source: `HR. ${BOOK_NAME[source.ref.book]} no. ${source.ref.number}${shownVariant(source.ref)}`,
    narrator: draft.narrator,
    arabic,
    translation,
    // The writer reads this to understand the hadith; the user's own trimmed translation is the only safe text for it.
    summary: translation,
    anchor: anchor || title,
    sunnah: { reference: sunnahReference(source.ref), inBook: source.inBook },
    importedAt: at
  }
}

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() && v.length <= max ? v : null)

/** A stored imported card (library file or project snapshot) checked field by field; anything malformed is dropped. */
export function readImportedHadith(value: unknown): Hadith | null {
  const v = (value ?? {}) as Record<string, unknown>
  const id = str(v.id, 60), title = str(v.title, 80), source = str(v.source, 60), arabic = str(v.arabic, 2000), translation = str(v.translation, 4000)
  if (!id?.startsWith('src-') || !title || !source || !arabic || !translation) return null
  const sunnah = v.sunnah as { reference?: unknown; inBook?: unknown } | undefined
  return {
    id, title, source, arabic, translation,
    theme: str(v.theme, 80) ?? 'Dari sumber',
    narrator: str(v.narrator, 120) ?? '',
    summary: str(v.summary, 4000) ?? translation,
    anchor: str(v.anchor, 300) ?? title,
    ...(typeof sunnah?.reference === 'string' && typeof sunnah.inBook === 'string' ? { sunnah: { reference: sunnah.reference, inBook: sunnah.inBook } } : {}),
    ...(typeof v.importedAt === 'number' ? { importedAt: v.importedAt } : {})
  }
}
