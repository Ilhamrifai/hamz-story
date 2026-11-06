import { gflowDuration } from './gflow'
import type { AspectRatio } from './types'

// The format of "Konten Masak Anime Ai.md": a wordless cooking video told in fixed-length segments, each one a single
// video generation that starts where the previous one stopped.

/** The old name stays because existing projects store it. It is never sent to a provider, unlike the prompts below. */
export const COOKING_STYLE_ID = 'ghibliCooking'

export const COOKING_DURATIONS: { sec: number; label: string }[] = [
  { sec: 10, label: '10 detik' },
  { sec: 20, label: '20 detik' },
  { sec: 30, label: '30 detik' },
  { sec: 40, label: '40 detik' },
  { sec: 50, label: '50 detik' },
  { sec: 60, label: '1 menit' }
]

export const COOKING_IDEAS = [
  'Lele goreng + nasi hangat + sambal ulek',
  'Rendang daging + nasi putih + daun singkong rebus',
  'Kepiting saus padang + jagung + telur mata sapi',
  'Sate ayam bakar arang + lontong + bumbu kacang',
  'Ikan bakar + sambal matah + nasi uduk',
  'Soto ayam kuning + koya + perkedel kentang',
  'Udang saus tiram + kerang + tumis kangkung',
  'Mie goreng tungku + ayam suwir + telur dadar',
  'Pisang goreng madu + keju leleh + es kelapa',
  'Sup iga mengepul + kentang wortel + nasi hangat'
]

/**
 * Describes the craft instead of naming a studio or artist: Google's policy bars violating IP rights, and naming a maker is
 * what can point to reliance on their work. Migration 'painted anime look' holds a frozen copy of this text for saved clips.
 */
const PAINTED_LOOK = 'Hand-painted Japanese anime cooking scene in the look of a 1990s traditional cel-animated feature film. Food and hands are cel-painted with crisp clean ink outlines and simple hard-edged shadow shapes, set over a richly detailed background painted in gouache with soft wet-into-wet watercolor washes. Visible gentle brush strokes, subtle paper grain and soft film grain, soft glow on bright edges. Rich saturated yet natural food colors, glossy appetizing highlights painted as soft shapes on the food.'

/** The frame shape follows the project; the rest reaches every segment unchanged. */
const STYLE_LOCK = `STYLE: ${PAINTED_LOOK} Lush misty green forest background softly blurred, dappled natural daylight, warm orange fire glow. Rustic outdoor cooking: black iron wok over a wood-fire stone stove, wooden cutting board, bamboo basket, wooden spatula, cleaver knife. Vertical 9:16 framing. Extreme close-up and macro food shots with shallow depth of field, slow smooth camera moves (push-in, top-down, slight tilt). Only hands visible, never any face or full person. Steam, sizzling oil, bubbling, drifting smoke and flickering flames animated beautifully. Cinematic, cozy, ASMR mood.`
const AUDIO_LOCK = 'AUDIO: Natural ASMR cooking sounds only (chopping, sizzling, bubbling, crackling fire, water, spatula scraping). No music, no voice-over, no dialogue.'
const NO_LOCK = 'NO: no on-screen text, no subtitles, no logos, no watermark, no photorealism, no 3D render look, no faces.'

/** The picture half of the lock, for the opening image; a still has no audio or camera move to direct. */
export const COOKING_IMAGE_STYLE = `${PAINTED_LOOK} Lush misty green forest background softly blurred, dappled natural daylight, warm orange fire glow. Extreme close-up food shot with shallow depth of field. Only hands visible, never any face or full person. No on-screen text, no subtitles, no logos, no watermark, no photorealism, no 3D render look, no faces.`

export function cookingStyleLock(aspect: AspectRatio): string {
  const style = aspect === '9:16' ? STYLE_LOCK : STYLE_LOCK.replace('Vertical 9:16 framing', 'Horizontal 16:9 framing')
  return `${style}\n${AUDIO_LOCK}\n${NO_LOCK}`
}

/** One generation's length: Veo through Flow only renders 8 seconds, and a prompt timed for 10 would lose its ending. */
export function cookingSegmentSec(settings: { videoProvider: string; gflowModel: string }): number {
  return settings.videoProvider === 'gflow' ? gflowDuration(10, settings.gflowModel) : 10
}

export function cookingSegmentCount(durationSec: number, segmentSec: number): number {
  return Math.max(1, Math.round(durationSec / segmentSec))
}

/** Scales the model's shot lengths to fill the segment exactly, so the timing marks always add up. */
export function cookingShotLines(shots: { seconds: number; action: string }[], totalSec: number): string[] {
  const weights = shots.map((s) => (Number.isFinite(s.seconds) && s.seconds > 0 ? s.seconds : 1))
  const sum = weights.reduce((a, b) => a + b, 0)
  const mark = (n: number): string => String(Math.round(n * 2) / 2)
  let spent = 0
  return shots.map((shot, i) => {
    const from = spent
    spent = i === shots.length - 1 ? totalSec : spent + (weights[i] / sum) * totalSec
    return `(${mark(from)}-${mark(spent)} s) ${shot.action}`
  })
}

/** Written in code, not by the model, because the lock must reach Flow unchanged in every segment. */
export function cookingVideoPrompt(part: {
  aspect: AspectRatio; adjustment: string; ingredients: string; continuity: string; shots: { seconds: number; action: string }[]; totalSec: number
}): string {
  return [
    cookingStyleLock(part.aspect),
    part.adjustment && `SETTING ADJUSTMENT: ${part.adjustment}`,
    part.ingredients && `INGREDIENTS (same kinds and amounts throughout): ${part.ingredients}`,
    part.continuity && `CONTINUITY: ${part.continuity}`,
    ...cookingShotLines(part.shots, part.totalSec)
  ].filter(Boolean).join('\n')
}

export function cookingPlanRules(count: number, segmentSec: number, language: string): string {
  return [
    'You plan a wordless cooking video in a hand-painted anime look, told entirely through close-ups of food and hands.',
    `Write exactly ${count} segment${count > 1 ? 's' : ''}, each one continuous ${segmentSec}-second video generation.`,
    count === 1
      ? 'One segment must hold the whole story in 4 or 5 quick shots: raw ingredients, cooking, then the finished dish.'
      : 'Tell the story in order across the segments: raw ingredients and preparation, then cooking, then serving. No segment may be empty or repeat another.',
    'If the dish has several components, show each one being made, then bring them together on one plate in the last segment.',
    'The last segment must end on a hero shot of the finished dish: complete, neatly plated, still steaming, in a beautiful close-up, with every requested component visible.',
    `Every segment has 3 to 5 shots with one clear action each. seconds is the length of a shot, and all shots in a segment add up to ${segmentSec}.`,
    'The last frame of a segment is the first frame of the next: same place, tools, ingredient positions, light and colors. continuity describes that frame for every segment after the first, and is empty for the first.',
    'opening describes the first frame of the segment as a still picture.',
    'ingredients describes every ingredient visually (color, texture, count, size, position) and the same kinds and amounts must be used in all segments.',
    'adjustment stays empty when the rustic outdoor wok over a wood-fire stone stove suits the dish. When it does not, name the logical tools and setting instead (for example a clay pot on a wood stove in a rustic kitchen with a window facing the forest), keeping close-ups and hands only.',
    'opening, continuity, ingredients, adjustment and action are in English. Never describe text, packaging labels or numbers on screen, and never name a brand, a studio, an artist, a film or a character, or show a face or a full person.',
    `title and summary are in ${language}. summary is one short sentence saying what happens in the segment.`
  ].join(' ')
}

export const COOKING_PLAN_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    title: { type: 'string' },
    ingredients: { type: 'string' },
    adjustment: { type: 'string' },
    segments: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          opening: { type: 'string' },
          continuity: { type: 'string' },
          shots: {
            type: 'array',
            items: { type: 'object', additionalProperties: false, properties: { seconds: { type: 'number' }, action: { type: 'string' } }, required: ['seconds', 'action'] }
          }
        },
        required: ['title', 'summary', 'opening', 'continuity', 'shots']
      }
    }
  },
  required: ['title', 'ingredients', 'adjustment', 'segments']
}
