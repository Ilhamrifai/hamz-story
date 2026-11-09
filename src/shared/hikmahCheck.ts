// Checks a Hikmah hadis project must pass before export. Shared so the export dialog shows the same verdict the main
// process enforces: the dialog explains, the exporter refuses.
import type { Clip, EditorSettings } from './types'
import { hadithById, plainWords, quotesHadith, type Hadith } from './hadith'

export interface HikmahCheck {
  id: string
  /** "block" stops the export; "warn" asks the user to look before confirming. */
  level: 'block' | 'warn'
  ok: boolean
  label: string
  detail?: string
}

// "Ahmad" and "Malik" alone are left out: they are common names of the people in a story.
const COLLECTIONS = ['bukhari', 'muslim', 'tirmidzi', 'tirmidhi', 'abu daud', 'abu dawud', 'nasai', 'nasa i', 'ibnu majah', 'ibn majah', 'musnad ahmad', 'muwatha', 'darimi', 'baihaqi', 'thabrani']

/** FNV-1a, twice with different seeds: enough to notice an edited script, not meant to be secret. */
export function textHash(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 13)
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}

const narrationOf = (clips: Pick<Clip, 'narration'>[]): string => clips.map((c) => c.narration).join('\n')

/**
 * What the confirmation covers: the hadith as the app holds it and every word of the narration. Editing the script or
 * switching the hadith asks for a new check, because the old one no longer describes the video.
 */
export function hikmahVerifyKey(hadith: Hadith, clips: Pick<Clip, 'narration'>[]): string {
  return textHash([hadith.id, hadith.source, hadith.also ?? '', hadith.arabic, hadith.translation, plainWords(narrationOf(clips))].join('\u0001'))
}

/** Automatic checks of the script against the project's hadith. */
export function hikmahChecks(hadith: Hadith, clips: Pick<Clip, 'narration'>[]): HikmahCheck[] {
  const text = narrationOf(clips)
  const words = ` ${plainWords(text)} `
  // The quoted translation is the one verified saying; what is left is the writer's own text.
  const rest = words.replace(` ${plainWords(hadith.translation)} `, ' ')
  const own = new Set([hadith.source, hadith.also ?? ''].flatMap((s) => s.match(/\d+/g) ?? []))
  const numbers = [...rest.matchAll(/\b(?:no|nomor)\s+(\d+)/g)].map((m) => m[1]).filter((n) => !own.has(n))
  const allowed = [hadith.source, hadith.also ?? ''].map((s) => plainWords(s)).join(' ')
  const others = COLLECTIONS.filter((c) => rest.includes(` ${c} `) && !allowed.includes(c))
  // Counted on "bersabda" only: naming the narrator or "HR. Bukhari" for the quoted hadith is not a second saying.
  const sayings = (rest.match(/ bersabda /g) ?? []).length
  const verses = / (berfirman|firman allah|surah|surat al|ayat ke|qs) /.test(rest)
  return [
    {
      id: 'quote', level: 'block', ok: quotesHadith(text, hadith),
      label: 'Terjemahan hadis dikutip utuh di narasi',
      detail: 'Narasi tidak memuat terjemahan hadis kata per kata. Susun ulang naskah, atau kembalikan kalimat terjemahannya persis seperti di kartu.'
    },
    {
      id: 'numbers', level: 'block', ok: numbers.length === 0,
      label: 'Tidak ada nomor riwayat lain',
      detail: `Narasi menyebut nomor ${[...new Set(numbers)].join(', ')}, padahal hadis proyek ini ${hadith.source}${hadith.also ? ` dan ${hadith.also}` : ''}. Hapus atau betulkan nomornya.`
    },
    {
      id: 'collections', level: 'warn', ok: others.length === 0,
      label: 'Tidak menyebut kitab hadis lain',
      detail: `Narasi menyebut ${others.join(', ')}. Hanya ${hadith.source} yang sudah dicocokkan aplikasi; pastikan sebutan itu benar atau hapus.`
    },
    {
      id: 'sayings', level: 'warn', ok: sayings <= 1,
      label: 'Hanya satu sabda yang dikutip',
      detail: 'Kata "bersabda" muncul lebih dari sekali. Pastikan kalimat lain itu bukan hadis yang ditulis AI; hanya hadis di kartu yang sudah diperiksa.'
    },
    {
      id: 'verses', level: 'warn', ok: !verses,
      label: 'Tidak mengutip ayat Al-Qur\'an',
      detail: 'Narasi tampaknya menyebut ayat Al-Qur\'an. Aplikasi tidak memeriksa ayat; cocokkan bunyi dan nomornya dengan mushaf atau terjemahan Kemenag.'
    }
  ]
}

/** Why this project cannot be exported yet, or null. Used by the export dialog and enforced by the exporter. */
export function hikmahExportProblem(editor: Pick<EditorSettings, 'hikmah'>, clips: Pick<Clip, 'narration'>[]): string | null {
  if (!editor.hikmah) return null
  const hadith = hadithById(editor.hikmah.hadithId)
  if (!hadith) return 'Hadis proyek ini tidak ditemukan. Pilih hadisnya lagi di langkah Ide.'
  const blocked = hikmahChecks(hadith, clips).find((c) => c.level === 'block' && !c.ok)
  if (blocked) return blocked.detail ?? blocked.label
  if (editor.hikmah.verified?.key !== hikmahVerifyKey(hadith, clips))
    return 'Periksa sumber hadisnya dulu: buka sumbernya, cocokkan, lalu centang konfirmasi di dialog ekspor.'
  return null
}
