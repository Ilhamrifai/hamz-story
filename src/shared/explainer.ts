import { EDITORIAL_DIRECTION, EDITORIAL_MAX_SECONDS, EDITORIAL_MAX_WORDS } from './editorial'
import { HIKMAH_DIRECTION } from './hadith'
import { stripVoiceTags } from './speech'
import type { ExplainerSettings, WordTiming } from './types'

export const EXPLAINER_STYLES = [
  { id: 'cutout', label: 'Ilustrasi cut-out / penampang', note: 'Layer ilustrasi, bagian dalam objek, jalur tumbuh dan gerak kamera.',
    direction: 'Original layered cut-out educational illustration: recognizable flat vector subjects, dark rounded outlines, sky blue, warm soil brown, leaf green and ivory. Use a purpose-built cross-section only when the topic calls for an inside view. Separate moving parts into parented layers with consistent anchors. Reveal growth or flow along branching paths; use restrained camera position/scale keyframes. Preserve the same subject design, palette and proportions across scenes. No copied creator identity or branding.' },
  { id: 'notebook', label: 'Catatan bergerak', note: 'Kertas krem, tinta gelap, aksen jingga, kartu dan garis penunjuk.',
    direction: 'Original editorial notebook: warm ivory paper, charcoal ink, restrained burnt-orange and teal accents, outlined cards, underlines and drawn connectors. Use clean readable type, subtle deterministic paper dots and generous spacing. No copied creator identity, logos, app interface or decorative presenter.' },
  { id: 'diagram', label: 'Diagram cara kerja', note: 'Objek utama, bagian-bagian, panah dan proses yang muncul bertahap.',
    direction: 'Clean educational schematic: one central object, clearly separated components, meaningful arrows and sequential process reveals. Use navy, white and teal with one warm accent. Make schematic simplifications visible; never imply a simulated experiment or measured data.' },
  { id: 'minimal', label: 'Teks dan bentuk', note: 'Judul singkat, bentuk sederhana dan perbandingan yang mudah dibaca.',
    direction: 'Minimal editorial motion design: large concise typography, simple geometric illustrations and progressive comparisons. Use a consistent off-white, charcoal and cobalt palette. Avoid crowded slides, ornamental particles and continuous camera zoom.' },
  // Looks from the make-short style catalogue, rewritten as Canvas 2D techniques because their kits draw with code we do not ship.
  { id: 'blueprint', label: 'Cetak biru', note: 'Garis putih di kertas biru, garis ukur dan label teknis. Cocok untuk cara kerja mesin.',
    direction: 'Original blueprint drawing: mottled Prussian-blue paper with a faint 72 px grid, crisp white linework 2 to 4 px wide, dashed centre lines, hatching inside clipped regions and dimension lines with small arrowheads. Lettering in a monospace font. Parts draw on progressively along their outlines when they are explained. Fills stay dark paper blue, never white. One non-blue accent (warm red) only for the single thing being measured. Print only numbers that the narration states.' },
  { id: 'pixel', label: 'Pixel art', note: 'Gaya game 16-bit, kotak-kotak besar dan huruf piksel. Cocok untuk percobaan dan hitungan.',
    direction: 'Original chunky 16-bit pixel art: draw everything as filled squares snapped to a 6 px grid (Math.floor coordinates to multiples of 6), a limited palette of about 16 colours, two-colour checkerboard dithering for shading and no anti-aliased curves or gradients. Text in a blocky pixel lettering built from squares, uppercase. Motion moves in whole grid steps on every second frame, like a game. Lives, counters and level-style beats suit it.' },
  { id: 'terminal', label: 'Layar terminal', note: 'Huruf kuning kehijauan di layar CRT gelap. Cocok untuk komputer dan kode.',
    direction: 'Original amber-phosphor CRT terminal: near-black background, monospace characters laid out on a fixed character grid as the only drawing material, glowing amber text with a soft shadowBlur bloom, faint horizontal scanlines and a slight vignette. Diagrams are made of characters and box-drawing lines; text appears letter by letter like typing. Keep shapes big and simple because fine detail disappears into the grid. One warning colour (red) for errors only.' },
  { id: 'woodcut', label: 'Cukil kayu', note: 'Garis hitam tebal seperti cetakan kayu, warna nila dan krem. Cocok untuk sejarah dan cerita rakyat.',
    direction: 'Original woodcut print: cream paper with faint fibres, a bold black key line around every shape, flat indigo and ochre colour printed about 3 px off register from the key line, and short curved gouge marks that follow each form. One red accent. Keep backgrounds calm so the carving does not fight the story; movement is restrained and deliberate, like turning pages of an old book.' },
  { id: 'watercolor', label: 'Cat air', note: 'Sapuan cat air lembut di kertas katun. Cocok untuk alam dan cerita yang tenang.',
    direction: 'Original watercolour on cotton paper: soft translucent washes built from several overlapping low-opacity fills, slightly darker pooled edges, irregular blooms, a light pencil underdrawing and plenty of white paper. Muted natural palette with one warm accent. Motion is gentle: washes spread in, elements drift and settle; no hard snaps. Draw the static background once per frame from the same deterministic shapes so it never flickers.' },
  { id: 'glass', label: 'Kaca patri', note: 'Potongan kaca berwarna dengan bingkai timah dan cahaya dari belakang. Cocok untuk momen dramatis.',
    direction: 'Original stained glass: every shape is cut into a few polygon panes of saturated glass colour separated by thick dark lead lines, with a backlit glow (radial gradients and shadowBlur) and coloured light spilling onto a stone-grey surround. Faces and details are painted as thin dark lines on the glass. Reveals light up panes one by one; a big moment can crack or brighten the window. Keep the panes behind the main subject darker so it stands out.' },
  { id: 'flat', label: 'Kartun datar', note: 'Kartun hangat warna pastel dengan garis tinta yang sedikit bergetar. Cocok untuk sains sehari-hari.',
    direction: 'Original warm flat cartoon: pastel fills, a tapered dark ink outline drawn as two slightly offset passes, a line that boils (shifts a few px) on an 8-frame cycle derived from t, a soft violet shade on one side of each shape, fine paper grain and a light vignette. Rounded friendly shapes, one character or object as the clear focus, big readable labels.' },
  // Bang Motion's explainer styles (MIT, bangtutorial/bang-motion), rewritten for Canvas code: no photos or generated
  // cutouts, so pictures are drawn and labelled as illustrations instead of passed off as real footage.
  { id: 'journalism', label: 'Jurnalisme visual', note: 'Latar hitam, judul tegas, stabilo kuning, anotasi putus-putus. Cocok untuk berita dan isu terkini.',
    direction: 'Original visual-journalism explainer: near-black background with fine grain, condensed headlines in "Bebas Neue", small spaced monospace kickers, a yellow highlighter that sweeps behind a key word after it appears, red only for warnings, dashed annotation lines and a red circle around the important spot. There are no real photos: show subjects as framed duotone illustrations with a small "ILUSTRASI" tag, and add a source tag only for a source the narration names. Each phrase adds one piece of evidence to the scene and earlier pieces stay, 3 to 5 per scene: a document card with a slanted stamp, a date block revealed from the left, a sketched map with a dashed route, a grid of repeated icons for scale, a counter that rolls up only to numbers the narration states. The camera holds one framing per scene and nudges a little to welcome each new piece; between scenes it pushes through instead of fading.' },
  { id: 'catalog', label: 'Katalog putih', note: 'Latar putih bergaris, potongan objek berwarna, lingkaran putus-putus, huruf campuran. Cocok untuk produk dan merek.',
    direction: 'Original white-catalog explainer: pure white background with a faint 120 px grid that fades toward the edges, bright flat-coloured object cutouts drawn with code and given a soft two-layer shadow, a dashed circle that draws around the main object, and mixed type per beat: handwritten "Permanent Marker" for connecting phrases, heavy "Poppins" 800 for the subject, slanted heavy type for numbers the narration states, a spaced uppercase kicker and small grey body copy. Once or twice per scene a large object flies diagonally past the lens with horizontal motion blur. A faint world map with a red dot and a dashed route when places matter. Clean: no grain, no vignette.' },
  { id: 'stage', label: 'Panggung kartun', note: 'Tiap adegan satu panggung kartun yang hidup, tokoh bersendi, tanpa teks di gambar. Cocok untuk edukasi bertokoh.',
    direction: 'Original flat cartoon-stage explainer: each scene is its own bright, flat stage the size of the frame, drawn with code and fully alive (at least ten things moving: leaves, smoke, lights, water, small machines), with simple jointed characters whose limbs rotate from shoulders, elbows, hips and knees. The camera only moves inside the stage and is never wider than zoom 1.08: hold about 0.5 s, make one move per narration beat (push in to the object, tilt, follow a jump), then hold. Change stage only when the place or scale really changes, with a straight cut or a quick 96 px slide with light blur. No headline or caption text in the picture: the narration carries the words and the picture carries the meaning; only short diegetic labels on signs, screens or meters.' },
  { id: 'editorial', label: 'Editorial kinetik', note: 'Teks besar bergerak mengikuti suara, latar bersih, satu warna aksen. Video maksimal 60 detik.',
    direction: EDITORIAL_DIRECTION },
  // Only offered on Hikmah hadis projects, because its card needs the project's hadith.
  { id: 'hikmah', label: 'Hikmah hadis', note: 'Satu benda perumpamaan sepanjang video, langit yang berganti suasana, dan kartu hadis yang teksnya dipasang aplikasi.',
    direction: HIKMAH_DIRECTION }
] as const

/** Bundled fonts a style's direction names; styles not listed draw with the system fonts. */
export const EXPLAINER_STYLE_FONTS: Partial<Record<string, readonly { family: string; weight: string; file: string }[]>> = {
  journalism: [{ family: 'Bebas Neue', weight: '400', file: 'BebasNeue-Regular.ttf' }, { family: 'Poppins', weight: '600', file: 'Poppins-SemiBold.ttf' }, { family: 'Poppins', weight: '500', file: 'Poppins-Medium.ttf' }],
  catalog: [{ family: 'Permanent Marker', weight: '400', file: 'PermanentMarker-Regular.ttf' }, { family: 'Poppins', weight: '800', file: 'Poppins-ExtraBold.ttf' }, { family: 'Poppins', weight: '500', file: 'Poppins-Medium.ttf' }],
  stage: [{ family: 'Poppins', weight: '600', file: 'Poppins-SemiBold.ttf' }]
}

export function explainerStyle(value: unknown) {
  return EXPLAINER_STYLES.find((s) => s.id === value) ?? EXPLAINER_STYLES[1]
}

export function explainerSettings(value: unknown): ExplainerSettings | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Partial<ExplainerSettings>
  return { style: explainerStyle(raw.style).id,
    ...(raw.scenes === 2 || raw.scenes === 3 || raw.scenes === 'auto' ? { scenes: raw.scenes } : {}),
    ...(typeof raw.referenceVideoAssetId === 'string' && raw.referenceVideoAssetId.length < 100 ? { referenceVideoAssetId: raw.referenceVideoAssetId } : {}) }
}

/** These are planning ranges, not promises about the final TTS duration. */
export function explainerPlan(durationSec: number, options?: ExplainerSettings) {
  const editorial = options?.style === 'editorial'
  const seconds = Math.max(30, Math.min(editorial ? EDITORIAL_MAX_SECONDS : 600, Number.isFinite(durationSec) ? durationSec : 60))
  const fixed = options?.scenes === 2 || options?.scenes === 3
  const scenes = fixed ? options.scenes as number : Math.max(2, Math.ceil(seconds / 30))
  const minScenes = fixed ? scenes : Math.max(2, Math.ceil(seconds / 50))
  return { scenes, minScenes, maxScenes: fixed ? scenes : Math.max(scenes, Math.ceil(seconds / 20)),
    fixed, exceedsLimit: seconds / scenes > 60,
    // Editorial scripts leave about 2.5 seconds for the opening and closing visuals and must never be padded to length.
    minWords: Math.round(seconds * (editorial ? 1.5 : 2.3)), maxWords: editorial ? Math.min(EDITORIAL_MAX_WORDS, Math.floor((seconds - 2.5) * 2.5)) : Math.round(seconds * 2.6), secondsPerScene: Math.round(seconds / scenes) }
}

export const EXPLAINER_SCRIPT_RULES = [
  'Explain ONE main object, concept or mechanism for a curious general audience. Keep the same subject and a clear causal thread across scenes; avoid unrelated cinematic filler.',
  'Build a concise question/hook, identify the object and relevant parts, explain how it works step by step, give one concrete supported example, clarify a limitation or misconception, and finish with the answer/takeaway. Adapt or combine these beats to the topic; do not invent facts to fill a template.',
  'Allocate different lengths to scenes according to their explanatory load. A hook or takeaway can be shorter than a mechanism. The target is the TOTAL video duration, never the duration of every clip.',
  'Each scene is one continuous long composition with multiple internal animation beats, not a new shot for every sentence. Keep every scene within 60 spoken seconds. With three scenes allocate roughly one quarter to the introduction, one half to the mechanism, and one quarter to the outcome; with two scenes use roughly equal halves. Keep the same illustrated subject and layer design across scenes. Combine explanatory beats inside scenes, without adding extra scenes.',
  'Write flowing spoken sentences, not slide headings or directions to the animator. Make each scene suitable for a purposeful diagram, labeled object detail, progressive list or comparison. Reuse terminology and preserve the object across transitions.',
  'Do not end an educational explanation with a long or unrelated subscription pitch; the only closing call is the short follow invitation the track rules describe. Keep claims and uncertainty within supplied evidence; illustrative diagrams are not experimental proof.'
].join('\n')

/** Prefer real caption timing; otherwise sentence timing is explicitly approximate and proportional to words. */
export function animationCues(narration: string, durationMs: number, words: WordTiming[] = [], startSeconds = 0) {
  const duration = durationMs / 1000
  const timed = words.filter((w) => w.end > startSeconds && w.start < startSeconds + duration)
  if (timed.length) {
    const cues: { start: number; end: number; text: string }[] = []
    for (let i = 0; i < timed.length;) {
      const from = i
      do { i++ } while (i < timed.length && i - from < 14 && !/[.!?…]$/.test(timed[i - 1].text))
      cues.push({ start: Math.max(0, timed[from].start - startSeconds), end: Math.min(duration, timed[i - 1].end - startSeconds), text: timed.slice(from, i).map((w) => w.text).join(' ') })
    }
    return { timing: 'caption-words', cues }
  }
  const tokens = stripVoiceTags(narration).trim().split(/\s+/).filter(Boolean)
  const phrases: string[][] = []
  for (const token of tokens) {
    if (!phrases.length || phrases[phrases.length - 1].length >= 14 || /[.!?…]$/.test(phrases[phrases.length - 1].at(-1)!)) phrases.push([])
    phrases[phrases.length - 1].push(token)
  }
  let used = 0
  return { timing: 'estimated', cues: phrases.map((p) => {
    const start = used / tokens.length * duration
    used += p.length
    return { start, end: used / tokens.length * duration, text: p.join(' ') }
  }) }
}
