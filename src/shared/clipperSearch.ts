import { CLIPPER_HARD_MIN_SEC, CLIPPER_MAX_SEC, CLIPPER_MIN_SEC, CLIPPER_SPEECH_PAUSE, type ClipperMoment, type TranscriptLine } from './clipper'

export const MOMENT_KINDS = [
  { id: 'auto', label: 'Otomatis', hint: 'Momen terbaik dari semua kategori.' },
  { id: 'funny', label: 'Kocak', hint: 'Celetukan, salah paham, timing dialog, atau reaksi spontan. Pertahankan pemicu sampai reaksinya.' },
  { id: 'absurd', label: 'Konyol / Absurd', hint: 'Kejadian aneh atau di luar dugaan, termasuk saat streamer diam. Perlu bukti gambar atau ucapan yang jelas.' },
  { id: 'education', label: 'Edukasi / Tips', hint: 'Satu pengetahuan atau cara yang bisa dipakai: masalah sampai jawaban jelas, dengan bukti pendukung.' },
  { id: 'motivation', label: 'Motivasi', hint: 'Penyemangat atau mencoba lagi setelah gagal hingga berhasil.' },
  { id: 'achievement', label: 'Pencapaian', hint: 'Misi selesai, tantangan terlewati, atau achievement terbuka.' },
  { id: 'new_weapon', label: 'Senjata baru', hint: 'Benar-benar mendapat, membuka, atau pertama kali mencoba senjata baru.' },
  { id: 'new_vehicle', label: 'Kendaraan baru', hint: 'Benar-benar menemukan, mendapat, membuka, atau pertama kali mencoba kendaraan baru.' },
  { id: 'viral', label: 'Berpotensi viral', hint: 'Kejutan, konflik, atau reaksi kuat dengan payoff yang mudah dipahami. Bukan jaminan viral.' }
] as const

export type MomentSearchKind = (typeof MOMENT_KINDS)[number]['id']
export type MomentCategory = Exclude<MomentSearchKind, 'auto'> | 'other'
export interface MomentSearchOptions { kinds: MomentSearchKind[]; visual: boolean }
export interface ClipperSearchResult { moments: ClipperMoment[]; summary: string }
export interface MomentSearchReport {
  requested: number
  found: number
  summary: string
  kinds: MomentSearchKind[]
  visual: boolean
  sourceId: string
}

export const MOMENT_CATEGORY_IDS: MomentCategory[] = [...MOMENT_KINDS.filter((k) => k.id !== 'auto').map((k) => k.id as MomentCategory), 'other']
export const momentCategoryLabel = (category: MomentCategory): string => MOMENT_KINDS.find((k) => k.id === category)?.label ?? 'Momen menarik'
export const momentCategories = (value: unknown): MomentCategory[] => Array.isArray(value) ? MOMENT_CATEGORY_IDS.filter((id) => value.includes(id)) : []

/** Auto is exclusive; removing the last specific kind returns to the compatible default. */
export function momentSearchOptions(value: unknown): MomentSearchOptions {
  const v = (value ?? {}) as Partial<MomentSearchOptions>
  const kinds = Array.isArray(v.kinds) ? MOMENT_KINDS.filter((k) => k.id !== 'auto' && v.kinds!.includes(k.id)).map((k) => k.id) : []
  return { kinds: kinds.length ? kinds : ['auto'], visual: v.visual === true }
}

export function toggleMomentKind(options: MomentSearchOptions, kind: MomentSearchKind): MomentSearchOptions {
  return momentSearchOptions({ ...options, kinds: kind === 'auto' ? [] : options.kinds.includes(kind) ? options.kinds.filter((k) => k !== kind) : [...options.kinds.filter((k) => k !== 'auto'), kind] })
}

export function matchesMomentKinds(categories: MomentCategory[], options: MomentSearchOptions): boolean {
  return categories.length > 0 && (options.kinds.includes('auto') || options.kinds.some((k) => categories.includes(k as MomentCategory)))
}

/** Source-wide search, with enough overlap to preserve an event crossing a request boundary. */
export function momentSearchParts(lines: TranscriptLine[], limit = 700): { from: number; lines: TranscriptLine[] }[] {
  const parts: { from: number; lines: TranscriptLine[] }[] = []
  for (let from = 0; from < lines.length;) {
    const end = Math.min(lines.length, from + limit)
    parts.push({ from, lines: lines.slice(from, end) })
    if (end === lines.length) break
    let next = end - 1
    while (next > from + Math.floor(limit / 2) && lines[end - 1].end - lines[next].start < 65) next--
    from = next
  }
  return parts
}

/** Do not trim away an AI-selected payoff just to satisfy a preferred duration. */
export function completeMomentCut(lines: TranscriptLine[], first: number, last: number, durationSec: number): { startMs: number; endMs: number } | null {
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 0 || last < first || last >= lines.length) return null
  if (lines[last].end - lines[first].start > CLIPPER_MAX_SEC) return null
  let a = first, b = last
  const boundaryAfter = (i: number): boolean => i < 0 || i >= lines.length - 1 || /[.!?…]["')\]]?$/.test(lines[i].text) || lines[i + 1].start - lines[i].end > CLIPPER_SPEECH_PAUSE
  const settleSentences = (): void => {
    let start = a, end = b
    // Site captions often have no punctuation at all. Repair nearby boundaries when available; otherwise keep
    // the model's contextual choice rather than expanding an unpunctuated stream into an hours-long sentence.
    while (start > 0 && !boundaryAfter(start - 1) && lines[a].start - lines[start - 1].start <= 8) start--
    while (end + 1 < lines.length && !boundaryAfter(end) && lines[end + 1].end - lines[b].end <= 8) end++
    if (boundaryAfter(start - 1)) a = start
    if (boundaryAfter(end)) b = end
  }
  settleSentences()
  // Add setup before the event, rather than unrelated speech after its payoff.
  while (lines[b].end - lines[a].start < CLIPPER_MIN_SEC && a > 0 && lines[b].end - lines[a - 1].start <= CLIPPER_MAX_SEC) a--
  settleSentences()
  if (lines[b].end - lines[a].start > CLIPPER_MAX_SEC) return null
  const start = Math.max(0, lines[a].start - .25, a > 0 ? lines[a - 1].end : 0)
  const end = Math.min(durationSec || Infinity, lines[b].end + .35, b + 1 < lines.length ? Math.max(lines[b].end, lines[b + 1].start) : Infinity)
  if (end - start < CLIPPER_HARD_MIN_SEC || end < lines[last].end || start > lines[first].start) return null
  return { startMs: Math.round(start * 1000), endMs: Math.round(end * 1000) }
}
