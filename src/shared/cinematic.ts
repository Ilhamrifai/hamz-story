import type { CartoonFraming, CartoonMove, CartoonPlan, CartoonShot, CartoonTransition, CartoonView } from './cartoon'

/**
 * Picks a camera from what a narration line talks about. A model choosing freely tends to repeat medium shots or move the
 * camera at random; a fixed reading of the words gives every shot a reason the viewer can follow (size → extreme wide,
 * how it works → cutaway, parts → exploded). The table is plain data so it can be tuned without touching the engine, and
 * every pick can be overridden per shot.
 */

export type CinematicIntent = 'conclusion' | 'parts' | 'mechanism' | 'tiny' | 'scale' | 'compare' | 'force' | 'motion' | 'layout' | 'shape' | 'detail' | 'reveal' | 'question' | 'establish' | 'explain' | 'close'
  | 'grief' | 'mocked' | 'triumph' | 'fear' | 'shock' | 'effort' | 'kindness' | 'preset'

export interface CameraChoice {
  framing: CartoonFraming
  move: CartoonMove
  view: CartoonView
}

export interface CameraRule extends CameraChoice {
  roll?: number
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
  /** Dutch tilt in degrees for this beat; absent leaves the shot's own. */
  roll?: number
  /** Which step of the story preset this line falls in (1 to 4), when a preset directs the video. */
  step?: number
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

/**
 * Feelings and story beats, for stories rather than explanations. Read before the explanation rules in a story preset:
 * "di dalam hatinya" is a feeling, not a cutaway.
 */
export const EMOTION_RULES: CameraRule[] = [
  {
    intent: 'mocked', framing: 'high', move: 'hold', view: 'normal',
    words: w('menertawakan|ditertawakan|diejek|mengejek|dihina|menghina|diremehkan|meremehkan|dicemooh|dirundung|laughed at|mocked|bullied|looked down'),
    reason: 'Tokoh diremehkan: kamera melihat dari atas (high angle) supaya ia tampak kecil.'
  },
  {
    intent: 'grief', framing: 'closeup', move: 'push', view: 'normal',
    words: w('sedih|menangis|tangis(?:an)?|air mata|terharu|haru|meninggal|wafat|kehilangan|kesepian|sendirian|rindu|kelaparan|lapar|sad|cry(?:ing)?|tears|lonely|grief|hungry'),
    reason: 'Momen emosional: close-up dengan dorongan pelan (slow push in) memberi ruang pada ekspresi.'
  },
  {
    intent: 'fear', framing: 'closeup', move: 'push', view: 'normal', roll: 7,
    words: w('takut|ketakutan|seram|ngeri|merinding|gelap gulita|mencekam|hantu|scared|afraid|terrified|creepy|ghost'),
    reason: 'Rasa takut: kamera miring (dutch angle) dan mendorong pelan supaya terasa tidak nyaman.'
  },
  {
    intent: 'shock', framing: 'closeup', move: 'hold', view: 'normal',
    words: w('tiba-tiba|terkejut|kaget|mendadak|seketika|suddenly|shocked|surprised'),
    reason: 'Kejutan: potong cepat ke wajah tokoh supaya reaksinya terbaca.'
  },
  {
    intent: 'triumph', framing: 'low', move: 'push', view: 'normal',
    words: w('sukses|berhasil|menang|kemenangan|bangga|meraih|bangkit|akhirnya bisa|juara|succeed(?:ed)?|success|won|win|proud|triumph'),
    reason: 'Keberhasilan: kamera dari bawah (low angle) membuat tokoh tampak besar dan kuat.'
  },
  {
    intent: 'effort', framing: 'full', move: 'track', view: 'normal',
    words: w('berjuang|perjuangan|bekerja keras|kerja keras|setiap hari|terus berusaha|berusaha|tidak pernah menyerah|nggak pernah menyerah|pantang menyerah|mendorong gerobak|berjalan|struggle|kept trying|every day|never gave up|walks?'),
    reason: 'Usaha tokoh: kamera mengikuti dari samping (tracking) supaya perjuangannya terasa bergerak.'
  },
  {
    intent: 'kindness', framing: 'medium', move: 'push', view: 'normal',
    words: w('memberi|memberikan|menyisihkan|berbagi|menolong|membantu|sedekah|kebaikan|peduli|gives?|shares?|helps?|kindness'),
    reason: 'Kebaikan: kamera setinggi mata mendekat pelan ke dua tokoh supaya hubungannya terasa.'
  }
]

const SCENE_DEFAULT: Record<'first' | 'middle' | 'last', CameraRecommendation> = {
  first: { intent: 'establish', framing: 'wide', move: 'dollyIn', view: 'normal', arrows: false, cue: '', reason: 'Pembuka adegan: shot lebar memperkenalkan tempatnya, lalu mendekat.' },
  middle: { intent: 'explain', framing: 'medium', move: 'hold', view: 'normal', arrows: false, cue: '', reason: 'Penjelasan biasa: kamera tenang supaya penonton fokus pada narasi.' },
  last: { intent: 'close', framing: 'wide', move: 'dollyOut', view: 'normal', arrows: false, cue: '', reason: 'Penutup adegan: kamera mundur memperlihatkan gambaran utuhnya.' }
}

const sentences = (text: string): string[] => text.toLowerCase().split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean)

function matchRules(rules: CameraRule[], lines: string[]): CameraRecommendation | null {
  for (const rule of rules) {
    for (const line of lines) {
      const found = rule.words.exec(line)
      // A lead rule names how the sentence is built ("Itulah…", "Kenapa…"), so later in the line the word means less.
      if (!found || (rule.lead && found.index > 0)) continue
      const cue = found[0].replace(/^[^\p{L}\p{N}]+/u, '')
      return { intent: rule.intent, framing: rule.framing, move: rule.move, view: rule.view, arrows: !!rule.arrows, cue, reason: `${rule.reason} (kata: "${cue}")`, ...(rule.roll ? { roll: rule.roll } : {}) }
    }
  }
  return null
}

/**
 * The camera for one line of narration; `order` gives the default when no rule's words appear. With a story preset,
 * `progress` (0 to 1 through the whole video) picks the preset's step, which replaces the plain default: a story keeps
 * its arc of shots, and only a line that clearly names a feeling or a mechanism takes its own camera.
 */
export function recommendCamera(text: string, order: 'first' | 'middle' | 'last' = 'middle', preset?: StoryPreset, progress = 0.5): CameraRecommendation {
  const lines = sentences(text)
  const info = preset ? STORY_PRESET_INFO[preset] : null
  const explains = !info || info.explains
  const found = explains ? matchRules(CAMERA_RULES, lines) ?? (info ? matchRules(EMOTION_RULES, lines) : null) : matchRules(EMOTION_RULES, lines)
  if (!info) return found ?? SCENE_DEFAULT[order]
  const index = Math.min(3, Math.max(0, Math.floor(progress * 4)))
  const step = info.steps[index]
  if (found) return { ...found, step: index + 1 }
  return {
    intent: 'preset', framing: step.framing, move: step.move, view: step.view, arrows: false, cue: '', step: index + 1,
    reason: `${info.label}, langkah ${index + 1} (${step.name}): ${step.purpose}`, ...(step.roll ? { roll: step.roll } : {})
  }
}

/**
 * Seven ways to shoot a story, each a sequence of four camera steps over the video, from the brief the user gave: a
 * mystery opens on a detail and ends on the reveal, a sad story stays close and ends wide, an inspiring one climbs from
 * a high angle to a crane up. The steps are what the model is told and what Otomatis falls back to; words in a line
 * can still take their own camera.
 */
export const STORY_PRESETS = ['mystery', 'howItWorks', 'sad', 'inspiring', 'action', 'history', 'horror', 'parable'] as const
export type StoryPreset = (typeof STORY_PRESETS)[number]

export interface PresetStep extends CameraChoice {
  /** The shot's name in film terms, in Indonesian, for the reason shown to the user. */
  name: string
  purpose: string
  roll?: number
  transition?: CartoonTransition
}

export interface StoryPresetInfo {
  label: string
  /** One line for the picker, in Indonesian. */
  hint: string
  steps: [PresetStep, PresetStep, PresetStep, PresetStep]
  /** The preset is about how things work or what is true, so the explanation rules (cutaway, arrows) still apply. */
  explains: boolean
  /** Direction for the planning model, in English like the rest of its rules. */
  rules: string
  /** The 3D plan also gets word cards (name tags, calendars, clocks): this preset tells its story partly in them. */
  cards?: boolean
  words: RegExp
}

export const STORY_PRESET_INFO: Record<StoryPreset, StoryPresetInfo> = {
  mystery: {
    label: 'Fakta unik / misteri', hint: 'Detail sangat dekat → dolly mundur → tracking → reveal jawabannya.', explains: true,
    steps: [
      { name: 'extreme close-up', framing: 'macro', move: 'push', view: 'normal', purpose: 'detail misterius dibuka sangat dekat supaya penonton penasaran.' },
      { name: 'dolly out', framing: 'full', move: 'dollyOut', view: 'normal', purpose: 'kamera mundur membuka konteks dan tempatnya.' },
      { name: 'tracking shot', framing: 'full', move: 'track', view: 'normal', purpose: 'kamera mengikuti benda atau proses yang menjadi kunci.' },
      { name: 'reveal shot', framing: 'wide', move: 'reveal', view: 'normal', purpose: 'kamera berayun ke jawaban tepat saat narasi mengungkapnya.' }
    ],
    rules: 'Mystery preset: open on a puzzling detail very close (macro on a prop, closeup on a face) and do not show everything yet; pull back to reveal context; follow the key object or process with track; land the answer on a reveal move exactly on the word that states the fact. Build anticipation; never reveal early.',
    words: w('misteri|misterius|rahasia(?:nya)?|teka-teki|aneh|anehnya|tak terpecahkan|fakta unik|fakta|ternyata|mystery|mysterious|secret|strange|unexplained|fact')
  },
  howItWorks: {
    label: 'Cara kerja benda', hint: 'Wide → orbit → cutaway → makro, dengan label dan panah.', explains: true,
    steps: [
      { name: 'wide shot', framing: 'wide', move: 'dollyIn', view: 'normal', purpose: 'benda diperkenalkan utuh dulu.' },
      { name: 'orbit shot', framing: 'full', move: 'orbit', view: 'normal', purpose: 'kamera mengitari benda pelan supaya bentuknya terbaca dari beberapa sisi.' },
      { name: 'cutaway', framing: 'closeup', move: 'dollyIn', view: 'cutaway', purpose: 'benda dipotong supaya struktur dalamnya terlihat.' },
      { name: 'macro shot', framing: 'macro', move: 'push', view: 'normal', purpose: 'komponen kecil yang bekerja diperlihatkan dari sangat dekat.' }
    ],
    rules: 'How-it-works preset: introduce the whole object wide, orbit it slowly to read its shape, cut it open (cutaway, or exploded for its components) when the narration goes inside, then macro on the small part that does the work. Keep the object readable, never spin fast, add labels and arrows where the narration names a part or a force.',
    words: w('cara kerja(?:nya)?|bekerja|mekanisme(?:nya)?|mesin(?:nya)?|teknologi|komponen|how it works|works|engine|mechanism|machine')
  },
  sad: {
    label: 'Kisah sedih / haru', hint: 'Setinggi mata → close-up → dorongan pelan → wide penutup.', explains: false,
    steps: [
      { name: 'eye level', framing: 'medium', move: 'hold', view: 'normal', purpose: 'kamera setinggi mata tokoh supaya penonton merasa dekat.' },
      { name: 'close-up', framing: 'closeup', move: 'hold', view: 'normal', purpose: 'ekspresi atau gestur penting diperlihatkan dekat.', transition: 'fade' },
      { name: 'slow push in', framing: 'closeup', move: 'push', view: 'normal', purpose: 'dorongan pelan menguatkan momen emosionalnya.' },
      { name: 'wide shot', framing: 'wide', move: 'dollyOut', view: 'normal', purpose: 'adegan ditutup lebar dengan suasana dan tempatnya.', transition: 'fade' }
    ],
    rules: 'Sad / touching preset: eye level first, then closeups on the face or a meaningful gesture, a slow push in on the emotional peak, and close wide on the place. Soft moves only (hold, push, dollyOut), mostly fade transitions, no whip, snap, kicks or dutch roll, fewer cuts: let a face hold 2 to 4 seconds; silence and stillness are part of it.',
    words: w('sedih|haru|terharu|menangis|air mata|meninggal|wafat|kehilangan|kesepian|sendirian|rindu|yatim|kelaparan|sad|tears|lonely|grief|loss')
  },
  inspiring: {
    label: 'Motivasi / inspirasi', hint: 'High angle → tracking → low angle → crane naik.', explains: false,
    steps: [
      { name: 'high angle', framing: 'high', move: 'hold', view: 'normal', purpose: 'tokoh dilihat dari atas saat sedang kesulitan, tampak kecil.' },
      { name: 'tracking shot', framing: 'full', move: 'track', view: 'normal', purpose: 'kamera mengikuti usaha dan perjuangan tokoh.' },
      { name: 'low angle', framing: 'low', move: 'push', view: 'normal', purpose: 'kamera dari bawah memperlihatkan tokoh tumbuh dan berhasil.' },
      { name: 'crane up', framing: 'extreme', move: 'crane', view: 'normal', purpose: 'kamera naik tinggi sebagai penutup yang megah.' }
    ],
    rules: 'Inspiring preset: show the hard times from a high angle (framing high), follow the effort with track, turn to a low angle with a push when the character grows or succeeds, and end on a crane up. Change perspective step by step: no low angle or crane before the success beat; the visual climax waits for the success words.',
    words: w('sukses|berhasil|mimpi|impian|perjuangan|berjuang|bangkit|pantang menyerah|menyerah|kerja keras|meraih|motivasi|inspirasi|kebaikan|dream|success|never gave up|inspiring')
  },
  action: {
    label: 'Petualangan / aksi', hint: 'Wide → tracking → whip pan → orbit klimaks.', explains: false,
    steps: [
      { name: 'wide shot', framing: 'wide', move: 'hold', view: 'normal', purpose: 'arena atau lokasi aksi diperkenalkan.' },
      { name: 'tracking shot', framing: 'full', move: 'track', view: 'normal', purpose: 'kamera mengikuti gerak tokoh atau benda dengan arah yang tetap.' },
      { name: 'whip pan', framing: 'medium', move: 'hold', view: 'normal', purpose: 'perhatian berpindah cepat ke kejutan.', transition: 'whip' },
      { name: 'orbit shot', framing: 'full', move: 'orbit', view: 'normal', purpose: 'kamera mengitari momen klimaks.' }
    ],
    rules: 'Adventure / action preset: establish the arena wide, follow movement with track keeping the screen direction (do not flip the angle while someone runs), switch attention with a whip transition on a surprise, and orbit the climax. Put kicks on impacts, jumps and hits; keep every action readable, never several fast moves in a row.',
    words: w('kejar|mengejar|dikejar|melarikan|kabur|ledakan|meledak|pertempuran|perang|serangan|menyerang|bertarung|balapan|petualangan|chase|explosion|battle|fight|race|adventure')
  },
  history: {
    label: 'Sejarah / penemuan', hint: 'Establishing → over-the-shoulder → insert → hero shot.', explains: true,
    steps: [
      { name: 'establishing shot', framing: 'extreme', move: 'dollyIn', view: 'normal', purpose: 'tempat dan suasana zamannya diperkenalkan.' },
      { name: 'over-the-shoulder', framing: 'medium', move: 'hold', view: 'normal', purpose: 'kamera di belakang bahu tokoh mengikuti pekerjaannya.' },
      { name: 'insert shot', framing: 'insert', move: 'push', view: 'normal', purpose: 'detail alat, dokumen, atau penemuannya diperlihatkan.' },
      { name: 'hero shot', framing: 'low', move: 'push', view: 'normal', purpose: 'hasil penemuan tampil sebagai fokus utama dari bawah.' }
    ],
    rules: 'History / discovery preset: establish the place and era (extreme or wide, period props and a sign with the year), follow the person at work over the shoulder (set over), show the tool, document or invention with insert, and end on a hero shot of the result (low framing with push, the invention as subject). Focus on the process of the discovery, not only on the person; no invented historical details.',
    words: w('tahun \\d{3,4}|abad|sejarah|kerajaan|penemu|penemuan|ditemukan|menemukan|kuno|zaman|history|century|invented|inventor|discovery|ancient')
  },
  horror: {
    label: 'Horor / ketegangan', hint: 'POV → dutch angle → dolly pelan → reveal.', explains: false,
    steps: [
      { name: 'POV shot', framing: 'pov', move: 'push', view: 'normal', purpose: 'penonton melihat lewat mata tokoh, jadi ikut merasa terancam.' },
      { name: 'dutch angle', framing: 'medium', move: 'hold', view: 'normal', roll: 7, purpose: 'kamera miring membuat suasana terasa tidak beres.' },
      { name: 'slow dolly in', framing: 'closeup', move: 'push', view: 'normal', purpose: 'kamera mendekat sangat pelan ke wajah yang tegang.' },
      { name: 'reveal shot', framing: 'medium', move: 'reveal', view: 'normal', purpose: 'kamera berayun memperlihatkan sumber ketegangan.' }
    ],
    rules: 'Horror / suspense preset: start through a character\'s eyes (framing pov, over set to that character), tilt the frame (roll 6 to 8) when things feel wrong, creep in slowly on a tense face, and swing onto the source of the fear with a reveal on its word. Night or golden light, slow moves; keep the scary thing off screen until the reveal. Nothing gory.',
    words: w('hantu|seram|angker|horor|mencekam|menakutkan|teror|kuburan|ghost|haunted|creepy|horror|scary')
  },
  // Measured from a village parable Short (80 s, 32 shots, average 2.5 s): hard cuts with whips between the examples of
  // trouble, top shots wherever a layout explains the story, word cards for names and waiting, and an ending that repeats
  // the opening picture. See docs/keputusan-teknis.md.
  parable: {
    label: 'Kisah hikmah / kampung', hint: 'Dolly mundur → montase whip → top shot → wide cermin pembuka.', explains: false, cards: true,
    steps: [
      { name: 'dolly out reveal', framing: 'full', move: 'dollyOut', view: 'normal', purpose: 'dibuka dekat di belakang tokoh, lalu mundur memperlihatkan masalahnya dan siapa berdiri di mana.' },
      { name: 'montase whip', framing: 'medium', move: 'hold', view: 'normal', purpose: 'tiap contoh masalah yang makin besar tampil singkat, berpindah dengan sapuan cepat.', transition: 'whip' },
      { name: 'top shot', framing: 'top', move: 'hold', view: 'normal', purpose: 'dari atas, supaya cara kejadiannya langsung terbaca sekali lihat.' },
      { name: 'wide cermin', framing: 'wide', move: 'hold', view: 'normal', purpose: 'penutup mengulang gambar pembuka, kini dengan cahaya pagi dan semua orang diam.' }
    ],
    rules: 'Parable preset (a village moral tale told fast): open close behind a character and pull back (dollyOut) to reveal the problem and who stands where: the group on one side of the frame, the lone dissenter on the other, the thing they disagree about between them. This preset replaces the general transition rule, including the slow opening: most changes are plain cuts every 1.5 to 3 seconds; use whip for each new example in a montage of troubles and for a jump in time or place; fade only for a memory. When the narration names a person for the first time, give them a medium or closeup shot with a tag card of their name ("PAK SALIM"). Each escalating cost gets its own short shot, a little bigger than the last; use top for the worst one and for the mechanism of the payoff (a blocked road, water splitting around a rock), so the layout reads at a glance. Arguments are over the shoulder with the disputed thing between the two people. A confession or a doubt is a still closeup in night light. Squeeze waiting into one insert with a calendar or clock card ("HARI 14", "JAM 02.00") and a count into a tag card ("3x"). Hold the climax longest, 4 to 5 seconds. Reactions are held: a still closeup or a row of silent faces, never a moving camera. The last scene repeats the opening shot\'s set, framing and angle in golden light, everyone quiet.',
    words: w('hikmah|pelajaran hidup|nasihat|wasiat|amanah|pesan (?:almarhum|bapak|ayah|ibu|kakek|nenek)|sesepuh|tetua|sekampung|satu kampung|warga (?:kampung|desa)|rapat desa|kepala desa|perumpamaan|parable|moral of')
  }
}

/**
 * How a Motion kartun story is told, picked in the Idea step like the Hikmah narrative styles. Unset keeps the format's
 * own rules (a paradox hook, funny escalation, an ironic loop). A style also gives the camera its matching preset when
 * the camera is on Otomatis, so story and shots agree.
 */
export const CARTOON_APPROACHES: { id: string; label: string; hint: string; rule: string; preset?: StoryPreset }[] = [
  { id: 'parable', label: 'Kisah perumpamaan / hikmah', hint: 'Benda yang dibenci, pembela yang diam, tiga masalah, lalu pembalikan', preset: 'parable',
    rule: 'Parable structure: one thing everybody wants gone and one quiet person who refuses but cannot fully explain why (an elder keeping a promise). Hook: the conflict in one sentence. Then three troubles the thing causes, each bigger than the last, the third a real danger. The group overrules the defender; something delays the plan. Then the turn: the same thing that annoyed everyone saves them, shown with a clear physical cause. End in silence: the group stands before it, the defender does something ordinary, and one ironic question or line that answers the hook and nobody answers. The lesson is shown, never preached.' },
  { id: 'mystery', label: 'Misteri dan penasaran', hint: 'Dibuka teka-teki, petunjuk satu per satu, jawaban di akhir', preset: 'mystery',
    rule: 'Mystery: the first sentence is a puzzle the viewer wants solved (something that should not be possible). Each later beat adds one visible clue; a wrong guess comes first; the real answer lands at about 75 percent and rests on a physical cause; the last line recasts the opening.' },
  { id: 'touching', label: 'Haru dan menyentuh', hint: 'Kebaikan kecil, pelan, emosinya dari gambar', preset: 'sad',
    rule: 'Touching: at most one gentle joke. A small kindness or sacrifice the viewer sees in hands and faces; a slower pace with one or two short pauses; the turn reveals what the kindness cost or meant; end on a quiet image, not a moral sentence.' },
  { id: 'comedy', label: 'Komedi sehari-hari', hint: 'Situasi yang relate makin kacau, ditutup punchline',
    rule: 'Everyday comedy: a situation every viewer knows (a queue, a group chat, payday, a lazy coworker) escalates over three to five beats, each bigger and funnier; the jokes come from the situation and the faces, never from mocking anyone for who they are; the last line is a punchline that flips the opening.' },
  { id: 'inspiring', label: 'Perjuangan dan inspirasi', hint: 'Dari diremehkan sampai berhasil, tanpa kebetulan', preset: 'inspiring',
    rule: 'Inspiring: open on the low point (mocked, broke, failing) in one line; show the effort as concrete repeated tries that each cost something; success comes from the effort and a real fact, never from luck; end on a payoff image that echoes the opening low point.' }
]

export const cartoonApproach = (id: unknown) => CARTOON_APPROACHES.find((a) => a.id === id)

/**
 * The story shape added to the cartoon script rules: the chosen narrative style, or the parable's shape when only its
 * camera preset was chosen (that preset tells a story in a fixed order, so its script has to follow it).
 */
export function cartoonScriptShape(cartoon: { approach?: string; camera?: StoryPreset | 'auto' } | undefined): string {
  const told = cartoonApproach(cartoon?.approach) ?? (cartoon?.camera === 'parable' ? cartoonApproach('parable') : undefined)
  return told ? `Narrative style chosen by the user (where it differs from the rules above, it wins): ${told.rule}` : ''
}

/** The preset a story reads as, from the words of its synopsis and narration; the most matches wins. */
export function detectStoryPreset(text: string): { preset: StoryPreset; cue: string } | null {
  const lower = text.toLowerCase()
  let best: { preset: StoryPreset; cue: string; count: number } | null = null
  for (const preset of STORY_PRESETS) {
    const all = new RegExp(STORY_PRESET_INFO[preset].words.source, 'gu')
    const found = [...lower.matchAll(all)].map((m) => m[0].replace(/^[^\p{L}\p{N}]+/u, ''))
    if (found.length && (!best || found.length > best.count)) best = { preset, cue: [...new Set(found)].slice(0, 3).join('", "'), count: found.length }
  }
  return best ? { preset: best.preset, cue: best.cue } : null
}

/** Explained to the user beside the shot list: which preset directs the video and why. */
export function presetReason(choice: StoryPreset | 'auto' | undefined, text: string, approach?: string): { preset: StoryPreset | null; reason: string } {
  if (choice && choice !== 'auto') return { preset: choice, reason: 'Dipilih di langkah Ide.' }
  // The story was written in a chosen narrative style, so its camera follows that style before any single word does.
  const told = cartoonApproach(approach)
  if (told?.preset) return { preset: told.preset, reason: `Mengikuti gaya narasi "${told.label}".` }
  const found = detectStoryPreset(text)
  return found ? { preset: found.preset, reason: `Otomatis dari kata "${found.cue}".` } : { preset: null, reason: 'Tidak ada pola cerita yang jelas, jadi kamera mengikuti kata per kalimat.' }
}

export interface TimedLine {
  start: number
  end: number
  text: string
}

/** Where a clip sits in the whole video, as shares of its running time: a preset's steps follow the story's arc. */
export interface StorySpan {
  preset: StoryPreset | null
  from: number
  to: number
}

const progressAt = (span: StorySpan | undefined, t: number, duration: number): number =>
  span ? span.from + (span.to - span.from) * Math.max(0, Math.min(1, duration > 0 ? t / duration : 0.5)) : 0.5

/** One hint per narration line, given to the planning model next to the line times. */
export function cameraHints(cues: TimedLine[], sceneOrder: 'first' | 'middle' | 'last' | 'only', span?: StorySpan): (TimedLine & CameraRecommendation)[] {
  const duration = cues.length ? cues[cues.length - 1].end : 0
  return cues.map((cue, i) => {
    const order = i === 0 && (sceneOrder === 'first' || sceneOrder === 'only') ? 'first' : i === cues.length - 1 && (sceneOrder === 'last' || sceneOrder === 'only') ? 'last' : 'middle'
    return { ...cue, ...recommendCamera(cue.text, order, span?.preset ?? undefined, progressAt(span, (cue.start + cue.end) / 2, duration)) }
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
export function autoCamera(plan: CartoonPlan, index: number, cues: TimedLine[], sceneOrder: 'first' | 'middle' | 'last' | 'only', span?: StorySpan): CartoonShot {
  const shot = plan.shots[index]
  const order = index === 0 && (sceneOrder === 'first' || sceneOrder === 'only') ? 'first' : index === plan.shots.length - 1 && (sceneOrder === 'last' || sceneOrder === 'only') ? 'last' : 'middle'
  const pick = recommendCamera(shotNarration(shot, cues), order, span?.preset ?? undefined, progressAt(span, (shot.start + shot.end) / 2, plan.duration))
  const prop = plan.sets.find((s) => s.id === shot.set)?.props.some((p) => p.id === shot.subject)
  return { ...shot, framing: pick.framing, move: pick.move, view: prop ? pick.view : 'normal', viewAt: Math.min(shot.end, shot.start + 0.4), reason: pick.reason, ...(pick.roll !== undefined ? { roll: pick.roll } : {}) }
}

const SIZE_ORDER: CartoonFraming[] = ['extreme', 'wide', 'full', 'medium', 'closeup']
const angleGap = (a: number, b: number): number => { const d = Math.abs(((a - b) % 360 + 540) % 360 - 180); return d }

/**
 * Film grammar the model keeps breaking, fixed after it answers: two shots in a row of the same subject from the same
 * size and side are a jump cut, so the second steps 35 degrees round (alternating sides, staying on the same side of
 * the action); a third identical static shot in a row gets a slow push, since a story told in one locked medium shot was
 * the clearest sign of a machine-made scene. A person walking a real distance in a shot that does not already ride with
 * them gets a front tracking camera (ahead of them, looking back at their face), so a walk reads as a journey and the
 * face stays in view instead of crossing a static frame.
 */
export function directPlan(plan: CartoonPlan): CartoonPlan {
  const shots = plan.shots.map((s) => ({ ...s }))
  for (const s of shots) {
    const walker = s.actors.find((a) => a.id === s.subject && (a.mode === 'walk' || a.mode === 'march'))
    if (!walker || s.follow || s.over || (s.view ?? 'normal') !== 'normal' || !['full', 'medium', 'closeup', 'wide'].includes(s.framing)) continue
    const inShot = Math.min(s.end, walker.moveEnd) - Math.max(s.start, walker.moveStart)
    if (Math.hypot(walker.toX - walker.x, walker.toZ - walker.z) < 2 || inShot < 1.2) continue
    s.follow = { target: walker.id, mode: 'front' }
    s.reason = `${s.reason ? `${s.reason} ` : ''}Tokoh berjalan, jadi kamera mengikuti dari depan.`.trim()
  }
  for (let i = 1; i < shots.length; i++) {
    const a = shots[i - 1], b = shots[i]
    const same = a.set === b.set && a.subject === b.subject && a.framing === b.framing && (a.over || '') === (b.over || '') && (a.view ?? 'normal') === (b.view ?? 'normal')
    if (same && angleGap(a.angle, b.angle) < 30 && !['aerial', 'top', 'pov'].includes(b.framing)) {
      b.angle = a.angle + (i % 2 ? 35 : -35)
      b.reason = `${b.reason ? `${b.reason} ` : ''}Sudut digeser 35° supaya potongannya tidak melompat.`.trim()
    }
    const c = shots[i - 2]
    if (c && c.framing === a.framing && a.framing === b.framing && c.move === 'hold' && a.move === 'hold' && b.move === 'hold' && (b.view ?? 'normal') === 'normal') {
      const size = SIZE_ORDER.indexOf(b.framing)
      b.move = 'push'
      if (size >= 0 && size < SIZE_ORDER.length - 1 && !b.over) b.framing = SIZE_ORDER[size + 1]
      b.reason = `${b.reason ? `${b.reason} ` : ''}Shot ketiga yang sama berturut-turut, jadi kamera mendekat pelan.`.trim()
    }
  }
  return { ...plan, shots }
}

/** Labels for the shot list and the override menu. */
export const FRAMING_LABELS: Record<CartoonFraming, string> = {
  extreme: 'Sangat lebar', wide: 'Lebar', full: 'Seluruh badan', medium: 'Setengah badan', closeup: 'Dekat', low: 'Dari bawah',
  high: 'Dari atas (high angle)', pov: 'Mata tokoh (POV)', aerial: 'Dari udara', top: 'Dari atas lurus', insert: 'Detail benda', macro: 'Makro'
}
export const MOVE_LABELS: Record<CartoonMove, string> = {
  hold: 'Diam', push: 'Dorong pelan', dollyIn: 'Dolly masuk', dollyOut: 'Dolly mundur', orbit: 'Orbit', track: 'Tracking', crane: 'Crane naik', reveal: 'Reveal'
}
export const VIEW_LABELS: Record<CartoonView, string> = {
  normal: 'Utuh', cutaway: 'Penampang', exploded: 'Bagian dipisah', xray: 'Sinar-X'
}
