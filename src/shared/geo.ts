import { cookingShotLines } from './cooking'
import type { AspectRatio } from './types'

// The format of "Geography Videos TechReview-ID.docx": a narrated Short on a bright satellite map, told in fixed-length
// segments that each continue from the last frame of the one before (the same chain as Masak Anime). The voice comes from
// the app's narrator, not the video model, so it stays one voice across segments and gets captions.

export const GEO_STYLE_ID = 'geoSatellite'

export const GEO_DURATIONS: { sec: number; label: string }[] = [
  { sec: 16, label: '16 detik' },
  { sec: 24, label: '24 detik' },
  { sec: 32, label: '32 detik · format asli' },
  { sec: 48, label: '48 detik' },
  { sec: 64, label: '64 detik' }
]

export const GEO_DEFAULT_SEC = 32

/** Written as questions: a chip states no fact the research step has not checked. */
export const GEO_IDEAS = [
  'Kenapa pesawat jarang terbang lurus di atas Tibet?',
  'Selat Malaka, jalur laut sempit yang jadi urat nadi perdagangan dunia',
  'Garis Wallace: batas tak terlihat yang memisahkan hewan Asia dan Australia',
  'Kenapa banyak perbatasan negara di Afrika lurus seperti penggaris?',
  'Rusia dan Amerika ternyata bertetangga di Selat Bering',
  'Point Nemo, titik laut paling jauh dari daratan mana pun',
  'Kenapa hampir semua orang Mesir tinggal di tepi Sungai Nil?',
  'Terusan Suez tersumbat satu kapal, dunia ikut macet',
  'Kenapa Jakarta perlahan tenggelam?',
  'Kota yang terbelah dua negara di tengah Eropa'
]

const LOOK = 'Photorealistic high-altitude satellite imagery of Earth in bright, vivid natural daylight: a clear, high-clarity view with vibrant green land, brown terrain and bright blue ocean, never dark or dim. Realistic 3D topography and ocean depth.'
const GRAPHICS = 'Clean professional geo-spatial motion graphics: bright glowing neon lines in red, blue or yellow trace borders, routes and danger zones with crisp contrast against the map. Minimal 3D icons (airplanes, ships, map pins, X marks, warning signs) cast realistic drop shadows on the terrain.'
/** Generated lettering comes out garbled, so place names are left to the captions, which spell them right. */
const NO_LOCK = 'NO: no text, no labels, no letters or numbers on the map, no written place names, no subtitles, no logos, no watermark, no people, no dark or night map.'
const AUDIO_LOCK = 'AUDIO: Sound effects only (deep bass whoosh, digital scanning, radar beeps, low atmospheric drone). No voice-over, no dialogue, no music.'

/** For the opening image; a still has no audio or camera move to direct. */
export const GEO_IMAGE_STYLE = `${LOOK} ${GRAPHICS} ${NO_LOCK.replace('NO: n', 'N')}`

export function geoStyleLock(aspect: AspectRatio): string {
  const frame = aspect === '9:16' ? 'Vertical 9:16 framing.' : 'Horizontal 16:9 framing.'
  return `STYLE: ${LOOK} ${GRAPHICS} ${frame} Smooth, fluid cinematic 3D camera motion with natural ease-in and ease-out, continuous tracking and isometric pans, no hard cuts.\n${AUDIO_LOCK}\n${NO_LOCK}`
}

/** Fast documentary delivery: about 2.2 spoken words a second, so the voice ends before the segment's video does. */
export function geoNarrationWords(segmentSec: number): { target: number; max: number } {
  return { target: Math.round(segmentSec * 2.1), max: Math.round(segmentSec * 2.4) }
}

/** Cut at a word, so an over-long field cannot push the timed shots past a video model's prompt limit. */
function cap(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).replace(/[\s,;:]+$/, '')}.`
}

/**
 * Written in code, not by the model, so the lock reaches every segment unchanged. The caps keep the worst case under the
 * 2,500 characters assumed for video models without a documented limit, which would otherwise cut off the last shots.
 */
export function geoVideoPrompt(part: {
  aspect: AspectRatio; region: string; continuity: string; shots: { seconds: number; action: string }[]; totalSec: number
}): string {
  return [
    geoStyleLock(part.aspect),
    part.region && `REGION (keep its real coastline and shape): ${cap(part.region, 220)}`,
    part.continuity && `CONTINUITY: ${cap(part.continuity, 320)}`,
    ...cookingShotLines(part.shots.slice(0, 4).map((s) => ({ ...s, action: cap(s.action, 180) })), part.totalSec)
  ].filter(Boolean).join('\n')
}

const ROLES = ['THE SHOCKING HOOK', 'THE CONTEXT', 'THE TWIST', 'THE PAYOFF']

/** Hook first, payoff last; a longer video gives the context more segments, a shorter one merges the middle. */
export function geoSegmentRole(index: number, count: number): string {
  if (index === 0) return ROLES[0]
  if (index === count - 1) return ROLES[3]
  if (count === 3) return 'THE CONTEXT AND THE TWIST'
  return index === count - 2 ? ROLES[2] : ROLES[1]
}

export function geoPlanRules(count: number, segmentSec: number, language: string, withFacts: boolean): string {
  const words = geoNarrationWords(segmentSec)
  const roles = Array.from({ length: count }, (_, i) => `${i + 1} = ${geoSegmentRole(i, count)}`).join(', ')
  return [
    'You plan a viral geography Short: a fast, mysterious documentary voice tells one surprising geographic fact over a bright 3D satellite map with glowing neon lines and small 3D icons.',
    `Write exactly ${count} segment${count > 1 ? 's' : ''}, each one continuous ${segmentSec}-second video generation. Their roles in order: ${roles}.`,
    'The hook opens on the most surprising claim or question in the first sentence. The payoff resolves it and leaves the viewer with one memorable line.',
    `narration is what the narrator says over the segment, in ${language}: about ${words.target} words and never more than ${words.max}, short punchy sentences, no vocal tags or markup. It must be said within ${segmentSec} seconds, or the picture freezes while the voice finishes.`,
    'Spell every place name the way the target language writes it, because the captions show the narration.',
    'The first segment starts on a wide continental view, then the camera makes one smooth, fast zoom straight down into the target area while a glowing neon border draws itself around it.',
    'Later segments keep moving without cuts: isometric tilts, pans along a route, zooms onto a detail, new neon lines and icons appearing. The last segment ends on a clean, settled frame, such as a zoom out with the route or border fully drawn.',
    `Every segment has 2 to 4 shots with one clear camera move or graphic each. seconds is the length of a shot, and all shots in a segment add up to ${segmentSec}.`,
    // The fixed style lock already takes about half of a video model's prompt limit.
    'Keep it short: each action under 25 words, continuity and opening under 45 words, region under 30 words.',
    'The last frame of a segment is the first frame of the next: same place, zoom level, lines and icons. continuity describes that frame for every segment after the first, and is empty for the first.',
    'opening describes the first frame of the first segment as a still picture; for later segments it describes their own first frame.',
    'region names the real area the video is about and describes its geography (continent, coastline, mountains, rivers, seas) so the map looks right.',
    'opening, continuity, region and action are in English and describe only what is drawn on the map. Never ask for text, labels, numbers or flags with writing on screen, and never name a channel, a brand or a map product.',
    withFacts
      ? 'The user researched this topic. The numbered facts are your ONLY source for numbers, dates and claims. Do not state anything else as fact, and keep each fact\'s scope. For every segment, list the numbers of the facts its narration states.'
      : 'Only state geographic facts that are well established. Never invent numbers, and say "sekitar" or "lebih dari" when a number is approximate.',
    `title and summary are in ${language}. summary is one short sentence saying what the segment shows.`
  ].join(' ')
}

export const geoPlanSchema = (withFacts: boolean): object => ({
  type: 'object', additionalProperties: false,
  properties: {
    title: { type: 'string' },
    region: { type: 'string' },
    segments: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          narration: { type: 'string' },
          opening: { type: 'string' },
          continuity: { type: 'string' },
          shots: {
            type: 'array',
            items: { type: 'object', additionalProperties: false, properties: { seconds: { type: 'number' }, action: { type: 'string' } }, required: ['seconds', 'action'] }
          },
          ...(withFacts ? { facts: { type: 'array', items: { type: 'integer' } } } : {})
        },
        required: ['title', 'summary', 'narration', 'opening', 'continuity', 'shots', ...(withFacts ? ['facts'] : [])]
      }
    }
  },
  required: ['title', 'region', 'segments']
})

/** Phase 1 of the format: ten concepts to pick from before anything is spent on video. */
export interface GeoIdea { topic: string; hook: string; context: string; twist: string; payoff: string }

export function geoIdeaRules(language: string): string {
  return [
    'You suggest viral geography Shorts told over a bright 3D satellite map with glowing neon lines.',
    'Give exactly 10 different concepts. Each is one surprising, true and well documented geographic fact: borders, straits, flight or shipping routes, islands, rivers, cities, climate or natural boundaries.',
    'For each: topic is a short title, and hook, context, twist and payoff are one sentence each saying what that part of the video tells and shows on the map.',
    'Prefer topics viewers in the target language would find close or surprising. Avoid anything unproven, conspiracy theories, and ongoing wars or tragedies.',
    `Write everything in ${language}.`
  ].join(' ')
}

export const GEO_IDEAS_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    ideas: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        properties: { topic: { type: 'string' }, hook: { type: 'string' }, context: { type: 'string' }, twist: { type: 'string' }, payoff: { type: 'string' } },
        required: ['topic', 'hook', 'context', 'twist', 'payoff']
      }
    }
  },
  required: ['ideas']
}

/** What goes into the idea box when a concept is picked; the plan reads its four beats as the outline. */
export function geoIdeaSynopsis(idea: GeoIdea): string {
  return `${idea.topic}\nHook: ${idea.hook}\nKonteks: ${idea.context}\nTwist: ${idea.twist}\nPenutup: ${idea.payoff}`
}
