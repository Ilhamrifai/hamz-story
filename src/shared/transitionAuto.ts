import { TRANSITIONS } from './motion'
import type { Clip, TransitionId } from './types'

// "Otomatis sesuai narasi" in the editor's transition panel: the transition into each clip, read from how its narration
// opens and how the clip before it ends. Rules, not a model call: it answers at once, costs no quota and gives the same
// result every time, so a second click never reshuffles what the user just watched.

export interface TransitionPick {
  transition: TransitionId
  /** Why, in the interface language, shown under the button. */
  reason: string
}

type Joint = Pick<Clip, 'narration' | 'durationMs'>

const w = (alternatives: string): RegExp => new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${alternatives})(?=$|[^\\p{L}\\p{N}])`, 'iu')

/** A transition takes about 0.4 s; in a clip shorter than this it would be most of the picture. */
const SHORT_CLIP_MS = 1800

const COUNT = '(?:beberapa|se|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|belasan|puluhan|ratusan|\\d+)'

/** What the opening words of the next narration say about the cut into it, most specific first. */
const OPENINGS: { words: RegExp; transition: TransitionId; reason: string }[] = [
  { words: w('dulu|dahulu|waktu itu|saat itu|kala itu|masa kecil|teringat|kilas balik|(?:hari|minggu|bulan|tahun) lalu|kemarin|sebelumnya|(?:pada )?tahun \d{3,4}|pada \d{4}|abad ke|years ago|back then|once upon'),
    transition: 'fadewhite', reason: 'Narasinya mundur ke masa lalu.' },
  { words: w(`${COUNT} ?(?:detik|menit|jam|hari|minggu|bulan|tahun|abad) (?:kemudian|berlalu|setelahnya)|bertahun-tahun|berbulan-bulan|berhari-hari|sejak (?:itu|saat itu|hari itu)|hingga suatu|sampai suatu|suatu (?:hari|malam|pagi|sore|ketika)|akhirnya|years later|eventually|at last`),
    transition: 'fadeblack', reason: 'Narasinya melompat jauh ke waktu lain.' },
  { words: w('keesokan|besoknya|esoknya|paginya|siangnya|sorenya|malamnya|pagi itu|siang itu|sore itu|malam itu|hari (?:senin|selasa|rabu|kamis|jumat|sabtu|minggu)|jam \\p{L}+ (?:pagi|siang|sore|malam)|next (?:day|morning)|that night'),
    transition: 'fade', reason: 'Waktunya berganti dengan tenang.' },
  { words: w('sementara itu|di tempat lain|di sisi lain|di seberang|di (?:kota|desa|kampung|negara|pulau|rumah|kantor|sekolah|pasar|laut|hutan) |sampai di|sesampainya|tiba di|setibanya|pindah ke|berangkat ke|meanwhile|elsewhere'),
    transition: 'slideleft', reason: 'Ceritanya pindah tempat.' },
  { words: w('jawabannya|jawabnya|rahasianya|kuncinya|alasannya|penyebabnya|namanya|itulah|inilah|ini dia|the answer|here is why'),
    transition: 'zoomin', reason: 'Bagian ini membuka jawabannya.' },
  { words: w('ternyata|padahal|faktanya|anehnya|uniknya|tiba-tiba|mendadak|tanpa diduga|siapa sangka|yang mengejutkan|suddenly|turns out|in fact'),
    transition: 'fadewhite', reason: 'Ada kejutan di narasinya.' },
  { words: w('kenalkan|perkenalkan|ada seorang|ada sebuah|ada satu|di sebuah|bernama|meet|there (?:was|is) an?'),
    transition: 'circleopen', reason: 'Narasinya memperkenalkan tokoh atau tempat baru.' },
  { words: w('pertama|kedua|ketiga|keempat|kelima|keenam|ketujuh|langkah|berikutnya|selanjutnya|nomor \\p{L}+|nomor \\d+|first|second|third|next'),
    transition: 'slideup', reason: 'Ini poin berikutnya dalam urutan.' }
]

const CLOSING = w('jadi|intinya|kesimpulannya|pada akhirnya|pelajarannya|ikuti|follow|so remember|in the end')
const CONTINUES = w('dan|tapi|tetapi|namun|karena|sebab|makanya|soalnya|sehingga|lalu|terus|bahkan|apalagi|sedangkan|and|but|so|because')

/** Voice tags and quotes are not words the viewer hears as the opening. */
const spoken = (text: string): string => text.replace(/<[^>]*>|\[[^\]]*\]/g, ' ').replace(/["“”'‘’]/g, '').replace(/\s+/g, ' ').trim()

/** The first words of a narration: a time or place word deep in the clip says nothing about the cut into it. */
const opening = (text: string, words: number): string => spoken(text).split(' ').slice(0, words).join(' ')

/** The transition from `prev` into `next`, with the reason. `last` is the joint into the final clip. */
export function pickTransition(prev: Joint, next: Joint, last = false): TransitionPick {
  if (next.durationMs < SHORT_CLIP_MS || prev.durationMs < SHORT_CLIP_MS)
    return { transition: 'cut', reason: 'Klipnya sangat pendek, jadi dipotong langsung supaya gambarnya tidak habis oleh transisi.' }
  const head = opening(next.narration, 9)
  const found = OPENINGS.find((rule) => rule.words.test(head))
  if (found) return { transition: found.transition, reason: found.reason }
  // A sentence that starts with where it is ("Di tengah balairung, ...") has moved there.
  if (/^di$/i.test(opening(next.narration, 1))) return { transition: 'slideleft', reason: 'Kalimatnya dibuka dengan tempat baru.' }
  // Someone starts speaking: films cut straight to the speaker.
  if (/^\s*["“]/.test(next.narration)) return { transition: 'cut', reason: 'Dibuka dengan ucapan tokoh, jadi langsung dipotong ke pembicaranya.' }
  if (/\?\s*$/.test(spoken(prev.narration))) return { transition: 'zoomin', reason: 'Klip sebelumnya berakhir dengan pertanyaan, dan bagian ini menjawabnya.' }
  if (last && CLOSING.test(opening(next.narration, 4))) return { transition: 'fade', reason: 'Ini penutup, jadi masuknya tenang.' }
  if (CONTINUES.test(opening(next.narration, 1))) return { transition: 'cut', reason: 'Kalimatnya menyambung langsung dari klip sebelumnya.' }
  return { transition: 'fade', reason: 'Pergantian adegan biasa, jadi pudar yang tenang.' }
}

/** Accents that stop meaning anything when two joints in a row use them; a run of list points sliding up is the point. */
const ONCE: TransitionId[] = ['zoomin', 'fadewhite', 'fadeblack', 'circleopen']

/** One pick per joint (clip i into clip i + 1). The same strong accent never lands on two joints in a row. */
export function pickTransitions(clips: Joint[]): TransitionPick[] {
  const picks: TransitionPick[] = []
  for (let i = 0; i + 1 < clips.length; i++) {
    const pick = pickTransition(clips[i], clips[i + 1], i + 2 === clips.length)
    const repeated = ONCE.includes(pick.transition) && picks[i - 1]?.transition === pick.transition
    picks.push(repeated ? { transition: 'fade', reason: `${pick.reason} Sambungan sebelumnya sudah memakai efek yang sama, jadi yang ini pudar.` } : pick)
  }
  return picks
}

export const transitionLabel = (id: TransitionId): string => TRANSITIONS.find((t) => t.id === id)?.label ?? id
