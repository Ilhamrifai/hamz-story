import { gflowDuration } from './gflow'
import type { AspectRatio } from './types'

// The format of "Konten Masak Anime Ai.md": a wordless cooking video told in fixed-length segments, each one a single
// video generation that starts where the previous one stopped.

/** The old name stays because existing projects store it. It is never sent to a provider, unlike the prompts below. */
export const COOKING_STYLE_ID = 'ghibliCooking'
/** Same format in a 2D Indonesian village kitchen, with one calm continuous shot per segment instead of quick cuts. */
export const VILLAGE_COOKING_STYLE_ID = 'villageCooking'

/** Ingredients gathered straight from the wild, then prepared, in a fast montage with a hard cut every second or so. */
export const WILD_COOKING_STYLE_ID = 'wildCooking'

export type CookingScene = 'forest' | 'village' | 'wild'

/** The scene rides on the style id, so the opening picture and every video prompt agree without another project field. */
export function cookingScene(styleId: string): CookingScene {
  return styleId === VILLAGE_COOKING_STYLE_ID ? 'village' : styleId === WILD_COOKING_STYLE_ID ? 'wild' : 'forest'
}

export function isCookingStyle(styleId: string | undefined): styleId is string {
  return styleId === COOKING_STYLE_ID || styleId === VILLAGE_COOKING_STYLE_ID || styleId === WILD_COOKING_STYLE_ID
}

export const COOKING_SCENES: { styleId: string; label: string; hint: string }[] = [
  { styleId: COOKING_STYLE_ID, label: 'Hutan berkabut', hint: 'Wajan di tungku batu di tengah hutan, potongan cepat 3 sampai 5 shot per segmen.' },
  { styleId: VILLAGE_COOKING_STYLE_ID, label: 'Desa Indonesia 2D', hint: 'Dapur desa dengan jendela ke sawah, satu shot tenang dan satu aksi utama per segmen.' },
  { styleId: WILD_COOKING_STYLE_ID, label: 'Dari alam, potong cepat', hint: 'Bahan diambil langsung dari alam (rawa bakau, pohon kelapa), lalu diolah di tunggul kayu. Potongan cepat sekitar 1 sampai 1,5 detik per shot.' }
]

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

/** The wild scene's ideas start with the catch, so the chip shows the dish and the box gets the whole route to the plate. */
export const WILD_COOKING_IDEAS: { label: string; text: string }[] = [
  { label: 'Ikan bakar bambu dari bubu sungai', text: 'Angkat bubu bambu berisi ikan nila dari sungai, bersihkan ikannya di tunggul kayu, lumuri bumbu kuning ulekan, masukkan ke batang bambu lalu bakar di bara api, sajikan di daun pisang dengan nasi hangat + sambal matah' },
  { label: 'Gulai ikan santan dari rawa bakau', text: 'Tangkap ikan pakai tangan di rawa bakau, belah kelapa dan peras santannya ke mangkuk kayu, potong ikan di tunggul kayu, masak gulai ikan santan kuning di kuali tanah liat di atas tungku kayu, sajikan dengan nasi putih' },
  { label: 'Pepes ikan mas hasil jala', text: 'Lempar jala di sungai jernih dan tarik ikan mas, petik daun pisang dan kemangi, balur ikan dengan bumbu pepes merah, bungkus daun pisang lalu bakar di atas bara, buka bungkusnya yang mengepul dan sajikan dengan nasi hangat' },
  { label: 'Ikan asam pedas hasil pancing', text: 'Pancing ikan di muara bakau, ulek cabai dan bawang, potong ikan di tunggul kayu, masak ikan asam pedas berkuah merah dengan asam kandis di kuali besi di atas tungku kayu, sajikan dengan nasi putih' },
  { label: 'Lele goreng tombak bambu + sambal terasi', text: 'Tombak ikan lele dengan tombak bambu di sungai dangkal, kerat ikannya di tunggul kayu, goreng di wajan besi berminyak panas di atas tungku kayu, ulek sambal terasi di cobek batu, sajikan ikan garing dengan nasi hangat + lalapan' }
]

/** Idea chips for the chosen scene; the other scenes start at the kitchen, so the dish name is the whole request. */
export function cookingIdeas(styleId: string): { label: string; text: string }[] {
  return cookingScene(styleId) === 'wild' ? WILD_COOKING_IDEAS : COOKING_IDEAS.map((text) => ({ label: text, text }))
}

/**
 * Describes the craft instead of naming a studio or artist: Google's policy bars violating IP rights, and naming a maker is
 * what can point to reliance on their work. Migration 'painted anime look' holds a frozen copy of this text for saved clips.
 */
const PAINTED_LOOK = 'Hand-painted Japanese anime cooking scene in the look of a 1990s traditional cel-animated feature film. Food and hands are cel-painted with crisp clean ink outlines and simple hard-edged shadow shapes, set over a richly detailed background painted in gouache with soft wet-into-wet watercolor washes. Visible gentle brush strokes, subtle paper grain and soft film grain, soft glow on bright edges. Rich saturated yet natural food colors, glossy appetizing highlights painted as soft shapes on the food.'

/** The frame shape follows the project; the rest reaches every segment unchanged. */
const STYLE_LOCK = `STYLE: ${PAINTED_LOOK} Lush misty green forest background softly blurred, dappled natural daylight, warm orange fire glow. Rustic outdoor cooking: black iron wok over a wood-fire stone stove, wooden cutting board, bamboo basket, wooden spatula, cleaver knife. Vertical 9:16 framing. Extreme close-up and macro food shots with shallow depth of field, slow smooth camera moves (push-in, top-down, slight tilt). Only hands visible, never any face or full person. Steam, sizzling oil, bubbling, drifting smoke and flickering flames animated beautifully. Cinematic, cozy, ASMR mood.`
const AUDIO_LOCK = 'AUDIO: Natural ASMR cooking sounds only (chopping, sizzling, bubbling, crackling fire, water, spatula scraping). No music, no voice-over, no dialogue.'
const NO_LOCK = 'NO: no on-screen text, no subtitles, no logos, no watermark, no photorealism, no 3D render look, no faces.'

/**
 * From the user's 2D village guide: plain painting technique and a fixed light direction keep the look stable, and the
 * view through the window carries the village so every segment can stay at one stove and chain from the last frame.
 */
const VILLAGE_LOOK = 'Hand-painted 2D cel animation with clean, consistent ink outlines and simple painted shadow shapes. Rich gouache backgrounds with delicate watercolor textures, soft natural greens, muted terracotta and warm cream. Clear silhouettes, readable composition, painted depth in separate foreground, middle-ground and background layers.'
const VILLAGE_KITCHEN = 'A sheltered Indonesian village kitchen: a black iron pan on a stone wood-fired stove, a wooden cutting board, a woven bamboo basket and a wooden spatula. Through the open window, softly painted terraced rice paddies, banana plants, a bamboo fence and a cream timber house with a clay-tiled roof. Gentle late-afternoon sunlight from screen left and a small orange fire glow.'
const VILLAGE_STYLE_LOCK = `STYLE: ${VILLAGE_LOOK} ${VILLAGE_KITCHEN} Vertical 9:16 composition. Close-ups of food and hands. Only hands visible, in rolled cream sleeves, never any face or full person. Calm, warm, nostalgic mood.`
// The guide's motion block: weight, easing, arcs and trailing motion read as smooth; the word "smooth" alone does not.
const VILLAGE_MOTION_LOCK = 'MOTION: A single continuous shot with one main action. The action begins gently, follows a natural arc and settles smoothly; hands move with weight. Small sleeve, leaf and steam movements trail the action with a slight delay. Contact points stay grounded; object shapes, counts, outlines and lighting stay consistent. CAMERA: a locked camera, or one slow push-in, or one slow lateral track with subtle layered 2D parallax, never more than one move.'
const VILLAGE_AUDIO_LOCK = 'AUDIO: Only sounds that belong to what is visible: chopping, sizzling, bubbling, crackling wood fire, the spatula touching the pan, with soft distant village birds and rustling leaves. No music, no voice-over, no dialogue.'
const VILLAGE_NO_LOCK = 'NO: no on-screen text, no subtitles, no logos, no watermark, no photorealism, no live-action, no glossy 3D render look, no faces.'

/**
 * Read from the user's reference clip: 5 seconds holding 5 shots (0.9, 0.8, 1.4, 1.4 s and a cut-off fifth), each one
 * punchy action in close-up, alternating a dark mangrove swamp with sunlit jungle and a tree-stump chopping block.
 */
const WILD_SETTING = 'Wild tropical setting: a dark misty mangrove swamp with arching stilt roots over still murky water, and a sunlit jungle with coconut palms and dense green foliage softly blurred. Rustic outdoor preparation on a thick tree-stump chopping block, with carved wooden bowls, a cleaver and a wood-fire stone stove.'
const WILD_STYLE_LOCK = `STYLE: ${PAINTED_LOOK} ${WILD_SETTING} Vertical 9:16 framing. Extreme close-ups of hands, ingredients and splashing liquids. Only hands, forearms and bare lower legs visible, never any face or full person. Juicy water and milk splashes with droplets, ripples and drips animated beautifully.`
// Cutting on the impact of each action is what makes the reference feel fast without any shot looking rushed.
const WILD_EDIT_LOCK = 'EDIT: Fast rhythmic ASMR montage with a hard cut about every 1 to 1.5 seconds, each cut landing on the impact of an action (splash, crack, squeeze, chop). Every shot is one punchy action in a close-up, with a short static or slow push-in camera. No transitions, no fades.'
const WILD_AUDIO_LOCK = 'AUDIO: Natural ASMR sounds only, one clear sound per shot: water splashing, a coconut cracking, liquid pouring and dripping, a cleaver thudding on wood, crackling fire, sizzling. No music, no voice-over, no dialogue.'

/** The picture half of the lock, for the opening image; a still has no audio or camera move to direct. */
export const COOKING_IMAGE_STYLE = `${PAINTED_LOOK} Lush misty green forest background softly blurred, dappled natural daylight, warm orange fire glow. Extreme close-up food shot with shallow depth of field. Only hands visible, never any face or full person. No on-screen text, no subtitles, no logos, no watermark, no photorealism, no 3D render look, no faces.`
export const VILLAGE_COOKING_IMAGE_STYLE = `${VILLAGE_LOOK} ${VILLAGE_KITCHEN} Close-up food shot with clearly painted food shapes. Only hands visible, in rolled cream sleeves, with clear finger shapes and visible tool contact, never any face or full person. Unlettered scenery: no on-screen text, no logos, no watermark, no photorealism, no glossy 3D render look, no faces.`

export const WILD_COOKING_IMAGE_STYLE = `${PAINTED_LOOK} ${WILD_SETTING} Extreme close-up shot. Only hands, forearms or bare lower legs visible, never any face or full person. No on-screen text, no subtitles, no logos, no watermark, no photorealism, no 3D render look, no faces.`

export function cookingStyleLock(aspect: AspectRatio, scene: CookingScene = 'forest'): string {
  if (scene === 'wild') {
    const style = aspect === '9:16' ? WILD_STYLE_LOCK : WILD_STYLE_LOCK.replace('Vertical 9:16 framing', 'Horizontal 16:9 framing')
    return `${style}\n${WILD_EDIT_LOCK}\n${WILD_AUDIO_LOCK}\n${NO_LOCK}`
  }
  if (scene === 'village') {
    const style = aspect === '9:16' ? VILLAGE_STYLE_LOCK : VILLAGE_STYLE_LOCK.replace('Vertical 9:16 composition', 'Horizontal 16:9 composition')
    return `${style}\n${VILLAGE_MOTION_LOCK}\n${VILLAGE_AUDIO_LOCK}\n${VILLAGE_NO_LOCK}`
  }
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
  aspect: AspectRatio; scene?: CookingScene; adjustment: string; ingredients: string; continuity: string; shots: { seconds: number; action: string }[]; totalSec: number
}): string {
  return [
    cookingStyleLock(part.aspect, part.scene),
    part.adjustment && `SETTING ADJUSTMENT: ${part.adjustment}`,
    part.ingredients && `INGREDIENTS (same kinds and amounts throughout): ${part.ingredients}`,
    part.continuity && `CONTINUITY: ${part.continuity}`,
    ...cookingShotLines(part.shots, part.totalSec)
  ].filter(Boolean).join('\n')
}

/** Most shots a segment may hold; the village look keeps one calm action per generation, as the guide recommends. */
export function cookingMaxShots(scene: CookingScene): number {
  return scene === 'village' ? 2 : scene === 'wild' ? 9 : 5
}

/** Shots per segment for the fast montage: about 1.1 to 1.6 seconds each, the pace of the reference clip. */
export function wildShotRange(segmentSec: number): { min: number; max: number } {
  return { min: Math.max(3, Math.round(segmentSec / 1.6)), max: Math.min(9, Math.round(segmentSec / 1.1)) }
}

export function cookingPlanRules(count: number, segmentSec: number, language: string, scene: CookingScene = 'forest'): string {
  const village = scene === 'village'
  if (scene === 'wild') return wildPlanRules(count, segmentSec, language)
  return [
    village
      ? 'You plan a calm, wordless cooking video in a hand-painted 2D anime look set in an Indonesian village kitchen, told entirely through close-ups of food and hands.'
      : 'You plan a wordless cooking video in a hand-painted anime look, told entirely through close-ups of food and hands.',
    `Write exactly ${count} segment${count > 1 ? 's' : ''}, each one continuous ${segmentSec}-second video generation.`,
    village
      ? count === 1
        ? 'One segment holds the whole story in at most 2 actions in the same framing: the last cooking step, then the finished dish.'
        : 'Tell the story in order across the segments: raw ingredients and preparation, then cooking, then serving. Each segment shows one clear step. No segment may be empty or repeat another.'
      : count === 1
        ? 'One segment must hold the whole story in 4 or 5 quick shots: raw ingredients, cooking, then the finished dish.'
        : 'Tell the story in order across the segments: raw ingredients and preparation, then cooking, then serving. No segment may be empty or repeat another.',
    'If the dish has several components, show each one being made, then bring them together on one plate in the last segment.',
    village
      ? 'The last segment must end on a hero shot of the finished dish: complete, neatly plated beside the stove with the window to the rice paddies behind it, still steaming, with every requested component visible.'
      : 'The last segment must end on a hero shot of the finished dish: complete, neatly plated, still steaming, in a beautiful close-up, with every requested component visible.',
    village
      ? `Every segment is one continuous shot in one framing with one main action, never a cut. Write 1 shot, or 2 when the second continues the same action in the same framing. Each action names where the hands start, what they touch and where they stop, and adds at most one or two small surrounding motions such as steam curling, bubbles breaking or a leaf moving outside the window. seconds is the length of a shot, and all shots in a segment add up to ${segmentSec}.`
      : `Every segment has 3 to 5 shots with one clear action each. seconds is the length of a shot, and all shots in a segment add up to ${segmentSec}.`,
    'The last frame of a segment is the first frame of the next: same place, tools, ingredient positions, light and colors. continuity describes that frame for every segment after the first, and is empty for the first.',
    village && 'Every segment stays at the same stove and table so each one can start from the last frame of the one before; never move to another place. Keep the light from screen left and the same view through the window.',
    'opening describes the first frame of the segment as a still picture.',
    'ingredients describes every ingredient visually (color, texture, count, size, position) and the same kinds and amounts must be used in all segments.',
    village
      ? 'adjustment stays empty when the iron pan on a stone wood-fired stove in the village kitchen suits the dish. When it does not, name the logical tools instead (for example a clay pot, a steamer basket or a charcoal grill), in the same village kitchen, keeping close-ups and hands only.'
      : 'adjustment stays empty when the rustic outdoor wok over a wood-fire stone stove suits the dish. When it does not, name the logical tools and setting instead (for example a clay pot on a wood stove in a rustic kitchen with a window facing the forest), keeping close-ups and hands only.',
    'opening, continuity, ingredients, adjustment and action are in English. Never describe text, packaging labels or numbers on screen, and never name a brand, a studio, an artist, a film or a character, or show a face or a full person.',
    `title and summary are in ${language}. summary is one short sentence saying what happens in the segment.`
  ].filter(Boolean).join(' ')
}

function wildPlanRules(count: number, segmentSec: number, language: string): string {
  const { min, max } = wildShotRange(segmentSec)
  return [
    'You plan a wordless, fast-cut cooking video in a hand-painted anime look that starts in the wild: the ingredients are caught, picked or cracked open in nature, then prepared and cooked, told entirely through close-ups.',
    `Write exactly ${count} segment${count > 1 ? 's' : ''}, each one ${segmentSec}-second video generation edited as a fast montage.`,
    count === 1
      ? `One segment holds the whole story in ${min} to ${max} quick shots: gathering the ingredients in nature, preparing them, cooking, then the finished dish.`
      : 'Tell the story in order across the segments: the first segment gathers the ingredients in nature (for example catching a crab in a mangrove swamp, picking or cracking a coconut, pulling fish from a trap), then preparation on the tree-stump chopping block, then cooking over the wood fire, then serving. No segment may be empty or repeat another.',
    'If the dish has several components, show each one being gathered or made, then bring them together on one plate in the last segment.',
    'The last segment must end on a hero shot of the finished dish: complete, neatly plated, still steaming, in a beautiful close-up, with every requested component visible.',
    `Every segment has ${min} to ${max} shots of about 1 to 1.5 seconds each, joined by hard cuts. Each shot is one punchy action with a clear impact (a foot splashing into water, a hand grabbing, a coconut splitting with water bursting out, hands squeezing grated coconut into milk, a cleaver coming down). seconds is the length of a shot, and all shots in a segment add up to ${segmentSec}.`,
    'Shots may change place from one to the next, because each one is a hard cut. The last shot of a segment and the first shot of the next must show the same place, tools, ingredient positions, light and colors, because the next segment starts from the last frame of the one before. continuity describes that frame for every segment after the first, and is empty for the first.',
    'opening describes the first frame of the segment as a still picture.',
    'ingredients describes every ingredient visually (color, texture, count, size, position) and the same kinds and amounts must be used in all segments.',
    'adjustment stays empty when the mangrove swamp, coconut palms, tree-stump chopping block and wood-fire stone stove suit the dish. When they do not, name the logical wild places and tools instead (for example a river with a bamboo fish trap, or a clay pot over embers), keeping close-ups only.',
    'opening, continuity, ingredients, adjustment and action are in English. Hands, forearms and bare lower legs may appear. Never describe text, packaging labels or numbers on screen, and never name a brand, a studio, an artist, a film or a character, or show a face or a full person.',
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
