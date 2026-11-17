import { COOKING_IMAGE_STYLE, COOKING_STYLE_ID, KITCHEN_COOKING_IMAGE_STYLE, KITCHEN_COOKING_STYLE_ID, SEA_COOKING_IMAGE_STYLE, SEA_COOKING_STYLE_ID, VILLAGE_COOKING_IMAGE_STYLE, VILLAGE_COOKING_STYLE_ID, WILD_COOKING_IMAGE_STYLE, WILD_COOKING_STYLE_ID } from './cooking'
import { GEO_IMAGE_STYLE, GEO_STYLE_ID } from './geo'

export type StyleCategory = '2d' | '3d' | 'realistis'

export interface VisualStyle {
  id: string
  name: string
  category: StyleCategory
  niche: string
  /** Tile colors used for the picker until a real sample image exists. */
  swatch: string
  ink: string
  /** Appended to every image prompt in the project. */
  prompt: string
  /** How characters should look on the character sheet. */
  characterHint: string
  /**
   * Set when every character is drawn as the same stylized figure (characterHint): how clothing is drawn on it.
   * Cast descriptions name real skin, hair, build and full outfits, and without this the image model draws those
   * instead of the figure design.
   */
  figure?: string
  /**
   * The figure keeps the body build and the hair of each description (child, slim, stout, tall; short black hair, a
   * ponytail); only the face is stylized.
   */
  keepsBuild?: boolean
  /** With keepsBuild: moustaches and beards from the descriptions are drawn too (an uncle's moustache tells him apart). */
  keepsFacialHair?: boolean
}

export const STYLE_CATEGORIES: { id: StyleCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: '2d', label: '2D' },
  { id: '3d', label: '3D' },
  { id: 'realistis', label: 'Realistis' }
]

export const NO_TEXT = 'No text, no letters, no captions, no watermark, no logo.'

/** An example picture the user gave a style; `id` is its file name, `thumb` a small data URL for the picker. */
export interface StyleRef {
  id: string
  thumb: string
}

/** Each example takes a reference slot that character sheets could use, so only a couple are kept. */
export const MAX_STYLE_REFS = 2

export const VISUAL_STYLES: VisualStyle[] = [
  {
    id: 'stickman',
    name: 'Stickman berwarna',
    category: '2d',
    niche: 'Sejarah, kisah nyata',
    swatch: '#F2B266',
    ink: '#1F1D1A',
    prompt:
      '2D flat vector illustration frame for a YouTube storytelling video. Colorful, detailed flat background (never plain white). ALL characters are simple STICKMAN figures: thin black line bodies, arms and legs, plain round white heads with minimal cartoon faces (dot eyes, small eyebrows, simple mouth), no realistic anatomy. Each stickman wears only small costume pieces that match their role (hat, crown, sash, headcloth, props) while the stick body stays visible. Clean bold outlines, flat colors with light soft shading, every character in the same consistent stickman style, cinematic composition with depth. ' +
      NO_TEXT,
    characterHint: 'a stickman figure with a round white head and thin black line limbs, wearing role-specific costume pieces',
    figure:
      'Clothing: only small costume pieces from their outfit (hat, headcloth, sash, vest, props) in its colors, while the thin black stick body stays visible.'
  },
  {
    // A stickman head on a clothed, proportioned body: the round white face keeps the stickman charm, while real
    // clothes and normal limbs carry family and social drama, where thin stick bodies read as too abstract.
    id: 'stickfill',
    name: 'Stickman berisi',
    category: '2d',
    niche: 'Drama keluarga, kisah sehari-hari',
    swatch: '#3F7D5A',
    ink: '#1F1D1A',
    prompt:
      '2D cartoon illustration frame for a YouTube storytelling video, like a polished webcomic panel. Richly detailed, softly painted background with warm atmospheric lighting and depth (real rooms, streets and weather drawn with texture, never plain). EVERY character has the same head design: a big perfectly round plain white head with a clean black outline, small black dot eyes, short expressive eyebrow strokes, a small simple mouth, no nose and no ears, with expression shown only through eyebrows and mouth. Hair is drawn exactly as each character description says (a clean flat cartoon hair shape with a dark outline sitting on top of the round white head: short, messy, spiky, long, ponytail, in its color); a character whose description names no hair, or says bald, has none. Below the head the body is a normally proportioned cartoon body with real volume (NOT thin stick lines): shoulders, torso, full-length arms and legs filled by real clothes with folds and soft shading, such as jackets, shirts, long trousers or skirts, and shoes, plus small round white cartoon mitten hands. Clean dark outlines on characters, natural poses that act out the moment, cinematic composition. ' +
      NO_TEXT,
    characterHint:
      'a cartoon figure with a big perfectly round plain white head (no nose, no ears, dot eyes, simple eyebrows and mouth; the hair from the description drawn as a simple cartoon hair shape on top) on a normally proportioned body wearing full real clothes (shirt or jacket, long trousers or skirt, shoes) and small round white mitten hands',
    figure:
      'Clothing: draw the FULL outfit from the description or the Wardrobe line as real clothes with volume and folds on a proportioned body: tops, jackets, long trousers or skirts, shoes and accessories (glasses, bags, helmets, headscarves), in their colors. Never thin stick arms or legs, never a bare stick body.',
    keepsBuild: true
  },
  {
    // Flat webcomic drama: the image models' default for "cartoon" drifts toward painted, lit, realistic frames, so this
    // style spells out the flat look (uniform black outlines, flat fills, tidy backgrounds) and the stick arms.
    id: 'stickcomic',
    name: 'Stickman komik',
    category: '2d',
    niche: 'Drama keluarga, konflik, kisah sehari-hari',
    swatch: '#F4C99B',
    ink: '#1F1D1A',
    prompt:
      'Flat 2D webcomic illustration like a popular storytelling cartoon channel, drawn as clean vector art: thick uniform black outlines on everything (characters and background alike), flat solid colors with at most one soft shadow tone, no painterly texture, no realistic lighting, no photographic detail, no dramatic gradients. Backgrounds are simple, tidy and readable, drawn with few flat shapes: plain walls, a calendar, a potted plant, a window or open door showing a flat street and houses, a parked motorbike, never cluttered. EVERY character: a big perfectly round plain white head with a thick black outline, expressive eyebrows, black oval or dot eyes, a simple mouth that opens wide for strong feelings, no nose and no ears; hair drawn as a bold flat cartoon shape in its color (messy black, short, long, balding with grey sides for older men), and a moustache or beard only when described; real flat-colored clothes on the torso and legs (polo shirts, T-shirts, aprons, jackets, trousers, skirts, sandals) with simple patterns like stripes; the ARMS are thin black stick lines ending in white four-finger cartoon glove hands with black outlines; adult bodies proportioned like normal adults, children smaller. Expressive acting poses with clear gestures, readable silhouettes, eye-level framing like a sitcom. ' +
      NO_TEXT,
    characterHint:
      'a flat webcomic figure with a big perfectly round plain white head (dot eyes, expressive eyebrows, simple mouth, no nose or ears; the described hair and facial hair drawn as bold flat cartoon shapes), real flat-colored clothes on the torso and legs, thin black stick-line arms and white four-finger glove hands',
    figure:
      'Clothing: draw the outfit from the description or the Wardrobe line as flat-colored clothes on the torso and legs (shirt, jacket, apron, trousers or skirt, footwear) with simple patterns, no folds rendering beyond one flat shadow. The arms always stay thin black lines with white glove hands.',
    keepsBuild: true,
    keepsFacialHair: true
  },
  {
    id: 'explainer',
    name: 'Stickman edukasi',
    category: '2d',
    niche: 'Sains, sejarah, penjelasan',
    swatch: '#5DB85C',
    ink: '#1F1D1A',
    // Modeled on popular stickman explainer channels: one fixed character design, the scene explains the topic
    // (maps, comparison panels) and the character points at it. Labels come from "Visual kreatif".
    prompt:
      'Simple 2D cartoon explainer illustration like an educational YouTube explainer channel, drawn like vector clip art: heavy uniform black outlines (as bold on the background objects as on the character), flat bright colors with only one soft shadow tone, smooth fills, almost no texture; no painterly, anime, realistic or detailed rendering, no hatching, no realistic foam, spray or dramatic painted clouds. EVERY character is the same simple figure: a big perfectly round plain white head (about a third of the whole figure height) with a thick black outline, two small solid black oval eyes, short thick black eyebrow strokes, a small simple line mouth, no nose, no ears, no hair; a SKINNY body: a small plain solid-color crew-neck T-shirt whose torso is no wider than the head, and thin white tube arms and legs with a thick black outline, each about a sixth of the head width, like a stick figure with a T-shirt; no shorts, no trousers, no shoes, just small rounded white feet; white cartoon glove hands with four fingers, often pointing at what is being explained. Backgrounds are drawn like a clean textbook illustration with few simplified shapes and smooth fills, even in dramatic scenes (a storm is a few big outlined wave shapes and flat grey clouds, a beach is flat sand, simple palm shapes and a flat sky gradient): an illustrated scene of the topic, a clear flat atlas-style map with blue oceans and colored regions, or side-by-side framed comparison panels in a bright white gallery. Uncluttered composition with breathing room, the character in front gesturing at the subject. ' +
      NO_TEXT,
    characterHint:
      'a simple explainer cartoon figure with a big perfectly round plain white head (no hair, no nose, no skin color), black oval dot eyes, a small plain solid-color T-shirt on a skinny torso no wider than the head, very thin white black-outlined stick-like tube arms and legs with small rounded white feet, and white glove hands',
    figure:
      'Clothing: whatever the descriptions or Wardrobe lines list, draw ONLY a plain solid-color crew-neck T-shirt in the main color of that outfit, plus at most one signature headwear item drawn simply (cap, headscarf, helmet). No vests, jackets, shorts, trousers, shoes, sandals, patterns or clothing folds, and never a bulky or muscular body; the arms and legs stay very thin bare white tubes.'
  },
  {
    id: 'flat',
    name: 'Kartun flat',
    category: '2d',
    niche: 'Sains, fakta, edukasi',
    swatch: '#8CCBE3',
    ink: '#1F1D1A',
    prompt:
      'Flat vector explainer illustration, bold geometric shapes, a limited harmonious color palette, clean lines, friendly cartoon characters with simple features, soft subtle grain texture, clear readable composition. ' +
      NO_TEXT,
    characterHint: 'a friendly flat vector cartoon character with simple geometric features'
  },
  {
    id: 'whiteboard',
    name: 'Whiteboard doodle',
    category: '2d',
    niche: 'Tutorial, bisnis',
    swatch: '#FFFFFF',
    ink: '#1F1D1A',
    prompt:
      'Hand-drawn whiteboard doodle, black marker line art on a clean white board, one accent color used sparingly (red or blue), simple sketchy characters, arrows and small icons, like a whiteboard animation explainer. ' +
      NO_TEXT,
    characterHint: 'a simple hand-drawn marker doodle character'
  },
  {
    id: 'collage',
    name: 'Kolase kertas',
    category: '2d',
    niche: 'Dokumenter, jurnalisme',
    swatch: '#E9D8BA',
    ink: '#1F1D1A',
    prompt:
      'Paper cut-out collage, layered textured paper, vintage photo cutouts, halftone print textures, torn edges, soft shadows between paper layers, editorial documentary style. ' +
      NO_TEXT,
    characterHint: 'a paper cut-out collage figure with textured paper layers'
  },
  {
    id: 'watercolor',
    name: 'Buku cerita cat air',
    category: '2d',
    niche: 'Dongeng anak, religi',
    swatch: '#CFE3B5',
    ink: '#1F1D1A',
    prompt:
      "Children's storybook watercolor illustration, soft washes on textured paper, warm pastel palette, cute expressive characters, whimsical and cozy mood. " +
      NO_TEXT,
    characterHint: 'a cute storybook watercolor character'
  },
  {
    id: COOKING_STYLE_ID,
    name: 'Anime lukis masak',
    category: '2d',
    niche: 'Masak, ASMR, makanan',
    swatch: '#B7D3A8',
    ink: '#1F1D1A',
    prompt: COOKING_IMAGE_STYLE,
    characterHint: 'only hands in a hand-painted anime look, never a face or a full person'
  },
  {
    id: VILLAGE_COOKING_STYLE_ID,
    name: 'Anime lukis desa',
    category: '2d',
    niche: 'Masak, desa, ASMR',
    swatch: '#D9C9A3',
    ink: '#1F1D1A',
    prompt: VILLAGE_COOKING_IMAGE_STYLE,
    characterHint: 'only hands in rolled cream sleeves in a hand-painted 2D look, never a face or a full person'
  },
  {
    id: WILD_COOKING_STYLE_ID,
    name: 'Anime lukis alam liar',
    category: '2d',
    niche: 'Masak, berburu bahan, ASMR',
    swatch: '#7FA27A',
    ink: '#1F1D1A',
    prompt: WILD_COOKING_IMAGE_STYLE,
    characterHint: 'only hands, forearms or bare lower legs in a hand-painted anime look, never a face or a full person'
  },
  {
    id: KITCHEN_COOKING_STYLE_ID,
    name: 'Anime lukis dapur hujan',
    category: '2d',
    niche: 'Masak, ASMR, suasana tenang',
    swatch: '#9AA7A0',
    ink: '#1F1D1A',
    prompt: KITCHEN_COOKING_IMAGE_STYLE,
    characterHint: 'only hands with flat skin tones in a clean hand-drawn 2D anime look, never a face or a full person'
  },
  {
    id: SEA_COOKING_STYLE_ID,
    name: 'Anime lukis laut',
    category: '2d',
    niche: 'Masak, mancing, ASMR',
    swatch: '#6FB7C9',
    ink: '#1F1D1A',
    prompt: SEA_COOKING_IMAGE_STYLE,
    characterHint: 'only hands, forearms or bare lower legs in a hand-painted anime look, never a face or a full person'
  },
  {
    id: 'anime',
    name: 'Anime',
    category: '2d',
    niche: 'Drama, motivasi, fiksi',
    swatch: '#F5C3CD',
    ink: '#1F1D1A',
    prompt:
      'High-quality anime film still, clean cel shading, expressive characters, detailed painted background, cinematic lighting and color. ' +
      NO_TEXT,
    characterHint: 'an anime character with clean cel shading'
  },
  {
    id: 'noir',
    name: 'Komik noir',
    category: '2d',
    niche: 'Horor, true crime',
    swatch: '#2F3240',
    ink: '#FAF7F2',
    prompt:
      'Dark graphic-novel comic panel, heavy black ink shadows, high contrast, muted palette with a single accent color, dramatic angles, halftone texture, suspenseful mood. ' +
      NO_TEXT,
    characterHint: 'a graphic-novel character drawn with heavy ink shadows'
  },
  {
    id: 'pixel',
    name: 'Pixel art',
    category: '2d',
    niche: 'Gaming, nostalgia',
    swatch: '#8FD694',
    ink: '#1F1D1A',
    prompt: 'Detailed 16-bit pixel art scene, crisp pixels, limited retro palette, video game aesthetic, no blur. ' + NO_TEXT,
    characterHint: 'a 16-bit pixel art character sprite'
  },
  {
    id: 'animation3d',
    name: 'Animasi 3D',
    category: '3d',
    niche: 'Fabel, keluarga, anak',
    swatch: '#FFD66B',
    ink: '#1F1D1A',
    prompt:
      '3D animated feature film render, stylized characters with big expressive faces, soft global illumination, subsurface scattering, vibrant colors, cinematic depth of field. ' +
      NO_TEXT,
    characterHint: 'a stylized 3D animated film character with an expressive face'
  },
  {
    id: 'clay',
    name: 'Claymation',
    category: '3d',
    niche: 'Komedi, cerita anak',
    swatch: '#F4A988',
    ink: '#1F1D1A',
    prompt:
      'Claymation stop-motion scene, handcrafted plasticine characters and miniature sets, visible fingerprints and clay texture, soft studio lighting. ' +
      NO_TEXT,
    characterHint: 'a handcrafted plasticine clay character'
  },
  {
    id: 'lowpoly',
    name: 'Low-poly 3D',
    category: '3d',
    niche: 'Teknologi, sains',
    swatch: '#A7C7E7',
    ink: '#1F1D1A',
    prompt:
      'Low-poly 3D render, faceted geometric shapes, flat-shaded polygons, clean pastel colors, soft ambient lighting. ' + NO_TEXT,
    characterHint: 'a low-poly 3D character with faceted shapes'
  },
  {
    id: 'diorama',
    name: 'Diorama miniatur',
    category: '3d',
    niche: 'Sejarah, kota, perang',
    swatch: '#C9D9A6',
    ink: '#1F1D1A',
    prompt:
      'Tilt-shift miniature diorama, tiny detailed 3D figures and buildings, shallow depth of field, soft daylight, toy-like scale. ' +
      NO_TEXT,
    characterHint: 'a tiny detailed miniature figurine'
  },
  {
    id: 'cinematic',
    name: 'Sinematik realistis',
    category: 'realistis',
    niche: 'Misteri, sejarah, drama',
    swatch: '#56607A',
    ink: '#FAF7F2',
    prompt:
      'Photorealistic cinematic film still, dramatic natural lighting, shallow depth of field, anamorphic lens look, rich color grading, subtle 35mm film grain. ' +
      NO_TEXT,
    characterHint: 'a photorealistic person, cinematic lighting'
  },
  {
    id: 'documentary',
    name: 'Foto dokumenter',
    category: 'realistis',
    niche: 'Fakta, berita, alam',
    swatch: '#8A9A7B',
    ink: '#FAF7F2',
    prompt:
      'Realistic documentary photograph, natural light, authentic details, candid composition, high detail, true-to-life colors. ' +
      NO_TEXT,
    characterHint: 'a realistic documentary portrait of a person'
  },
  {
    id: GEO_STYLE_ID,
    name: 'Peta satelit neon',
    category: 'realistis',
    niche: 'Geografi, fakta peta, rute',
    swatch: '#3D7FB8',
    ink: '#FAF7F2',
    prompt: GEO_IMAGE_STYLE,
    characterHint: 'no people; a map icon instead of a person'
  },
  {
    id: 'archival',
    name: 'Arsip sejarah',
    category: 'realistis',
    niche: 'Sejarah, perang, tokoh',
    swatch: '#B9A488',
    ink: '#1F1D1A',
    prompt:
      'Vintage archival photograph, faded sepia or black and white, film grain, light scratches and dust, historical documentary look. ' +
      NO_TEXT,
    characterHint: 'a person in a vintage archival sepia photograph'
  },
  {
    id: 'epic',
    name: 'Fantasi epik',
    category: 'realistis',
    niche: 'Mitologi, legenda',
    swatch: '#6C5B8E',
    ink: '#FAF7F2',
    prompt:
      'Epic realistic fantasy concept art, highly detailed, volumetric light, grand scale, painterly realism, cinematic composition. ' +
      NO_TEXT,
    characterHint: 'an epic realistic fantasy character, concept art'
  }
]

export function getStyle(id: string): VisualStyle {
  return VISUAL_STYLES.find((s) => s.id === id) ?? VISUAL_STYLES[0]
}
