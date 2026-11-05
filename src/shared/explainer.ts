import { EDITORIAL_DIRECTION, EDITORIAL_MAX_SECONDS, EDITORIAL_MAX_WORDS } from './editorial'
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
  { id: 'editorial', label: 'Editorial kinetik', note: 'Teks besar bergerak mengikuti suara, latar bersih, satu warna aksen. Video maksimal 60 detik.',
    direction: EDITORIAL_DIRECTION }
] as const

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
  'Do not end an educational explanation with an unrelated subscription pitch. Keep claims and uncertainty within supplied evidence; illustrative diagrams are not experimental proof.'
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
