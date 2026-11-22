import type { Clip, EditorSettings } from './types'

/**
 * A project keeps one animation family so its clips look like one video: a Motion kartun 3D project never gets flat
 * code animations, and a motion graphics or Hikmah project never gets 3D cartoon clips. OpenMotion has its own code
 * editor and renderer. Plain story projects may use both older families.
 */
export const allowsCodeAnimation = (editor: Pick<EditorSettings, 'cartoon' | 'openMotion'> | undefined): boolean => !editor?.cartoon && !editor?.openMotion
export const allowsCartoon = (editor: Pick<EditorSettings, 'explainer'> | undefined): boolean => !editor?.explainer

export const VIDEO_CREATIVE_MODES = [
  { id: 'auto', label: 'Biar AI pilih', direction: 'Choose one suitable motion approach for this source picture and narration. Keep it simple and coherent.' },
  { id: 'footage', label: 'Footage sinematik', direction: 'Create a cinematic B-roll insert that visually supports the narration, using only subjects already in the source. Begin with meaningful subject motion immediately, then one motivated camera move or a restrained reveal through existing foreground depth, and finish on a readable focal detail. Choose the strongest visible action rather than a generic zoom. Keep the source art style; cinematic does not mean converting an illustration into photorealism. Do not add a presenter, stock-watermark, scene cut or invented event.' },
  { id: 'camera', label: 'Gerak kamera', direction: 'Use one smooth camera move, such as a slow push-in, pan or modest parallax. Preserve the scene and avoid major character action.' },
  { id: 'character', label: 'Aksi karakter', direction: 'Give an existing character one clear, natural action that fits the narration. Keep the camera stable or restrained. If no character is present, animate an existing subject; do not introduce a character.' },
  { id: 'subtle', label: 'Gerak halus', direction: 'Use a locked camera and very subtle natural motion of existing subjects or environment, such as breathing, fabric or drifting clouds. No dramatic action.' },
  { id: 'comparison', label: 'Perbandingan', direction: 'Animate the existing comparison: guide attention from one side to the other with restrained emphasis or a presenter gesture. Preserve both sides and all labels. If no comparison exists in the source, use a gentle attention shift between existing subjects without inventing a split-screen, panels or facts.' },
  { id: 'map', label: 'Peta', direction: 'Animate an existing map with a slow camera move or subtle emphasis on existing highlights or routes. Preserve geographic shapes, borders, place names and label positions. Do not invent a route or redraw the map. If the source is not a map, use a gentle establishing move over the existing location without creating a map.' },
  { id: 'diagram', label: 'Diagram', direction: 'Guide attention through existing diagram parts, arrows or steps in their correct order using subtle emphasis. Keep all numbers, labels and relationships unchanged and readable. If no diagram exists, guide attention among existing elements without adding boxes, arrows, labels or new factual claims.' }
] as const

export type VideoCreativeMode = (typeof VIDEO_CREATIVE_MODES)[number]['id']

export function isVideoCreativeMode(value: unknown): value is VideoCreativeMode {
  return VIDEO_CREATIVE_MODES.some((mode) => mode.id === value)
}

/** Resolve picture 1 explicitly, and never fall back to it for a missing further picture. */
export function creativeVideoTarget(clip: Clip, shotId: string | null) {
  if (shotId === null) return { visualPrompt: clip.visualPrompt, videoPrompt: clip.videoPrompt, imageAssetId: clip.imageAssetId, motionType: clip.motionType }
  const shot = clip.shots.find((s) => s.id === shotId)
  if (!shot) throw new Error('Gambar yang dipilih sudah tidak ada. Pilih gambar lagi.')
  return { visualPrompt: shot.prompt, videoPrompt: shot.videoPrompt, imageAssetId: shot.imageAssetId, motionType: shot.motionType }
}

/** Ignore unrelated picture edits, but protect newer edits to this picture and its story. */
export function creativeVideoRevision(clip: Clip, shotId: string | null): string {
  return JSON.stringify([clip.projectId, clip.story, clip.narration, clip.durationMs, clip.audioAssetId, clip.voiceInMs, clip.voiceOutMs, clip.voiceStartMs, creativeVideoTarget(clip, shotId)])
}
