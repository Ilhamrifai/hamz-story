import type { CartoonFraming, CartoonMove, CartoonPlan, CartoonShot, CartoonView } from './cartoon'

/**
 * Picks a camera from what a narration line talks about. A model choosing freely tends to repeat medium shots or move the
 * camera at random; a fixed reading of the words gives every shot a reason the viewer can follow (size → extreme wide,
 * how it works → cutaway, parts → exploded). The table is plain data so it can be tuned without touching the engine, and
 * every pick can be overridden per shot.
 */

export type CinematicIntent = 'conclusion' | 'parts' | 'mechanism' | 'tiny' | 'scale' | 'compare' | 'force' | 'motion' | 'layout' | 'shape' | 'detail' | 'reveal' | 'question' | 'establish' | 'explain' | 'close'

export interface CameraChoice {
  framing: CartoonFraming
  move: CartoonMove
  view: CartoonView
}

export interface CameraRule extends CameraChoice {
  intent: CinematicIntent
  /** Matched against the lower-cased narration; `lead` rules only count at the start of a sentence. */
  words: RegExp
  lead?: boolean
  /** Shown to the user beside the shot, in Indonesian like the rest of the interface. */
  reason: string
  /** The words suggest a force or direction, so the shot should carry diagram arrows. */
  arrows?: boolean
}

export interface CameraRecommendation extends CameraChoice {
  intent: CinematicIntent
  reason: string
  arrows: boolean
  /** The narration word that decided it, for the reason shown to the user; empty for the scene-position default. */
  cue: string
}

// Word starts only: "berat" must not match inside "seberat" twice, and "sel" must not match "selama".
const w = (alternatives: string): RegExp => new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${alternatives})(?=$|[^\\p{L}\\p{N}])`, 'u')

/** In priority order: the first rule whose words appear wins. Indonesian first, then English. */
export const CAMERA_RULES: CameraRule[] = [
  {
    intent: 'conclusion', lead: true, framing: 'wide', move: 'dollyOut', view: 'normal',
    words: w('itulah|jadi|akhirnya|maka|karena itu|makanya|that\'s why|so|finally|in the end'),
    reason: 'Kesimpulan: kamera mundur ke shot lebar supaya penonton melihat gambaran utuhnya lagi.'
  },
  {
    intent: 'parts', framing: 'full', move: 'orbit', view: 'exploded',
    words: w('terdiri (?:dari|atas)|komponen(?:nya)?|bagian-bagian(?:nya)?|dirakit|rakitan|dibongkar|onderdil|suku cadang|made of|consists? of|components?|parts|assembled|taken apart'),
    reason: 'Narasi menyebut komponennya, jadi bagian-bagiannya dipisah (exploded view) sambil kamera mengitari.'
  },
  {
    intent: 'tiny', framing: 'macro', move: 'dollyIn', view: 'normal',
    words: w('mikro(?:skopis)?|molekul|partikel|atom|sel|sangat kecil|kecil sekali|seukuran butir|tiny|microscopic|particles?|molecules?|cells?'),
    reason: 'Benda yang dibahas sangat kecil, jadi kamera makro mendekat ke mekanismenya.'
  },
  {
    intent: 'mechanism', framing: 'closeup', move: 'dollyIn', view: 'cutaway',
    words: w('cara kerja(?:nya)?|bekerja|mekanisme(?:nya)?|di dalam(?:nya)?|bagian dalam|isi(?:nya)?|struktur(?:nya)?|rongga|ruang kosong|penampang|inside|how it works|works|mechanism|interior|hollow|cross[ -]?section'),
    reason: 'Narasi membahas bagian dalam, jadi benda dipotong (cutaway) supaya isinya terlihat.'
  },
  {
    intent: 'scale', framing: 'extreme', move: 'crane', view: 'normal',
    words: w('raksasa|ribuan ton|jutaan|ratusan meter|kilometer|sangat besar|terbesar|setinggi|sepanjang|seluas|ukuran(?:nya)?|skala|giant|huge|massive|enormous|gigantic|thousands of tons|largest|scale'),
    reason: 'Narasi menekankan ukuran, jadi extreme wide shot dengan kamera naik memperlihatkan skalanya.'
  },
  {
    intent: 'compare', framing: 'wide', move: 'hold', view: 'normal',
    words: w('dibanding(?:kan)?|daripada|sebanding|lebih (?:besar|kecil|berat|ringan|tinggi|panjang|cepat) dari|sebesar|seberat|setara|versus|compared|than|as big as|as heavy as'),
    reason: 'Perbandingan: kamera diam di shot lebar supaya kedua benda terbaca dalam satu skala.'
  },
  {
    intent: 'force', framing: 'full', move: 'hold', view: 'normal', arrows: true,
    words: w('gaya(?: apung)?|tekanan|mendorong|dorongan|menekan|menarik|berat(?:nya)?|mengapung|tenggelam|apung|daya angkat|gravitasi|force|pressure|pushes?|pulls?|weight|buoyan\\p{L}*|floats?|sinks?|lift'),
    reason: 'Narasi membahas gaya, jadi kamera diam dan panah gaya menjelaskan arahnya.'
  },
  {
    intent: 'motion', framing: 'full', move: 'track', view: 'normal',
    words: w('bergerak|melaju|meluncur|berlayar|berlari|terbang|mengalir|melintas|menuju|moves?|moving|travels?|sails?|runs?|flies|flows?|launch(?:es)?'),
    reason: 'Ada gerakan, jadi kamera mengikuti benda dari samping (tracking shot).'
  },
  {
    intent: 'layout', framing: 'top', move: 'hold', view: 'normal',
    words: w('posisi(?:nya)?|letak(?:nya)?|susunan|tata letak|denah|peta|rute|jalur|dari atas|position|layout|map|route|from above|arranged'),
    reason: 'Narasi membahas posisi dan susunan, jadi kamera melihat lurus dari atas (top-down).'
  },
  {
    intent: 'shape', framing: 'full', move: 'orbit', view: 'normal',
    words: w('bentuk(?:nya)?|desain(?:nya)?|rancangan|keseluruhan|seluruh|sisi(?:nya)?|lekuk|shape|design|whole|overall|all sides'),
    reason: 'Narasi membahas bentuk keseluruhan, jadi kamera mengitari benda (orbit).'
  },
  {
    intent: 'detail', framing: 'closeup', move: 'dollyIn', view: 'normal',
    words: w('detail|perhatikan|ujung(?:nya)?|permukaan(?:nya)?|baut|sambungan|lapisan|garis|close-?up|details?|surface|edge|bolts?|joints?|notice'),
    reason: 'Narasi menunjuk satu detail, jadi close-up mendekat ke bagian itu.'
  },
  {
    intent: 'reveal', framing: 'medium', move: 'dollyIn', view: 'normal',
    words: w('ternyata|rahasia(?:nya)?|kunci(?:nya)?|justru|sebenarnya|penting(?:nya)?|the secret|actually|turns out|the key'),
    reason: 'Momen penting: kamera mendorong masuk (dolly in) untuk menekankannya.'
  },
  {
    intent: 'question', lead: true, framing: 'extreme', move: 'dollyIn', view: 'normal',
    words: w('kenapa|mengapa|bagaimana|apa yang|why|how|what'),
    reason: 'Pertanyaan pembuka: dimulai dari shot sangat lebar lalu mendekat ke jawabannya.'
  }
]

const SCENE_DEFAULT: Record<'first' | 'middle' | 'last', CameraRecommendation> = {
  first: { intent: 'establish', framing: 'wide', move: 'dollyIn', view: 'normal', arrows: false, cue: '', reason: 'Pembuka adegan: shot lebar memperkenalkan tempatnya, lalu mendekat.' },
  middle: { intent: 'explain', framing: 'medium', move: 'hold', view: 'normal', arrows: false, cue: '', reason: 'Penjelasan biasa: kamera tenang supaya penonton fokus pada narasi.' },
  last: { intent: 'close', framing: 'wide', move: 'dollyOut', view: 'normal', arrows: false, cue: '', reason: 'Penutup adegan: kamera mundur memperlihatkan gambaran utuhnya.' }
}

const sentences = (text: string): string[] => text.toLowerCase().split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean)

/** The camera for one line of narration; `order` gives the default when no rule's words appear. */
export function recommendCamera(text: string, order: 'first' | 'middle' | 'last' = 'middle'): CameraRecommendation {
  const lines = sentences(text)
  for (const rule of CAMERA_RULES) {
    for (const line of lines) {
      const found = rule.words.exec(line)
      // A lead rule names how the sentence is built ("Itulah…", "Kenapa…"), so later in the line the word means less.
      if (!found || (rule.lead && found.index > 0)) continue
      const cue = found[0].replace(/^[^\p{L}\p{N}]+/u, '')
      return { intent: rule.intent, framing: rule.framing, move: rule.move, view: rule.view, arrows: !!rule.arrows, cue, reason: `${rule.reason} (kata: "${cue}")` }
    }
  }
  return SCENE_DEFAULT[order]
}

export interface TimedLine {
  start: number
  end: number
  text: string
}

/** One hint per narration line, given to the planning model next to the line times. */
export function cameraHints(cues: TimedLine[], sceneOrder: 'first' | 'middle' | 'last' | 'only'): (TimedLine & CameraRecommendation)[] {
  return cues.map((cue, i) => {
    const order = i === 0 && (sceneOrder === 'first' || sceneOrder === 'only') ? 'first' : i === cues.length - 1 && (sceneOrder === 'last' || sceneOrder === 'only') ? 'last' : 'middle'
    return { ...cue, ...recommendCamera(cue.text, order) }
  })
}

/** Narration heard while a shot is on screen; a line counts when at least a third of it falls inside the shot. */
export function shotNarration(shot: Pick<CartoonShot, 'start' | 'end'>, cues: TimedLine[]): string {
  return cues.filter((c) => {
    const overlap = Math.min(shot.end, c.end) - Math.max(shot.start, c.start)
    return overlap > 0 && overlap >= Math.min(0.5, (c.end - c.start) / 3)
  }).map((c) => c.text).join(' ')
}

/**
 * A shot set back to the recommended camera. A cutaway, exploded or x-ray view needs a prop to act on, so without a prop
 * subject the view stays normal and only the framing and move change.
 */
export function autoCamera(plan: CartoonPlan, index: number, cues: TimedLine[], sceneOrder: 'first' | 'middle' | 'last' | 'only'): CartoonShot {
  const shot = plan.shots[index]
  const order = index === 0 && (sceneOrder === 'first' || sceneOrder === 'only') ? 'first' : index === plan.shots.length - 1 && (sceneOrder === 'last' || sceneOrder === 'only') ? 'last' : 'middle'
  const pick = recommendCamera(shotNarration(shot, cues), order)
  const prop = plan.sets.find((s) => s.id === shot.set)?.props.some((p) => p.id === shot.subject)
  return { ...shot, framing: pick.framing, move: pick.move, view: prop ? pick.view : 'normal', viewAt: Math.min(shot.end, shot.start + 0.4), reason: pick.reason }
}

/** Labels for the shot list and the override menu. */
export const FRAMING_LABELS: Record<CartoonFraming, string> = {
  extreme: 'Sangat lebar', wide: 'Lebar', full: 'Seluruh badan', medium: 'Setengah badan', closeup: 'Dekat', low: 'Dari bawah',
  aerial: 'Dari udara', top: 'Dari atas lurus', insert: 'Detail benda', macro: 'Makro'
}
export const MOVE_LABELS: Record<CartoonMove, string> = {
  hold: 'Diam', dollyIn: 'Dolly masuk', dollyOut: 'Dolly mundur', orbit: 'Orbit', track: 'Tracking', crane: 'Crane naik'
}
export const VIEW_LABELS: Record<CartoonView, string> = {
  normal: 'Utuh', cutaway: 'Penampang', exploded: 'Bagian dipisah', xray: 'Sinar-X'
}
