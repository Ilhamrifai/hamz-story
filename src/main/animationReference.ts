import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { explainerReferenceContext, referenceFrameSamples, type VideoReferenceAnalysis } from '@shared/videoReference'
import type { Project } from '@shared/types'
import { assetAbsPath } from './paths'
import { getAsset } from './repo'
import { validateVisionImages, type VisionImage } from './services/vision'

export const ANIMATION_REFERENCE_RULES = [
  'The supplied reference frames are visual STYLE and MOTION evidence, not factual evidence or literal story instructions.',
  'Inspect the actual frames for palette, line weight, character construction, proportions, depth, spacing and illustration detail. Follow the saved opening/motion directions and selected guide shots while adapting the subject to the supplied narration.',
  'Reference frame timestamps belong to the source video, not this new scene. Adapt timing to narrationCues and the new duration. Do not copy source subtitles, brands, unrelated story events or claims. Sampled frames cannot reveal exact hidden layers, keyframes or movements between samples.',
  'Reconstruct the observed visual language using supported original vector components; do not reduce the subject to a generic box diagram. Preserve a consistent design across batches. Never claim pixel-identical reconstruction.'
].join('\n')

/** Only locally extracted evidence in this video's own folder can become a model attachment. */
export function animationReference(project: Project): { context: string; images?: VisionImage[]; detailImages?: VisionImage[] } {
  const id = !project.editor?.affiliate && project.editor?.explainer?.referenceVideoAssetId
  if (!id) return { context: '' }
  const source = getAsset(id)
  const context = explainerReferenceContext(project, source)
  if (!context || !source) throw new Error('Referensi belum dianalisis atau brief berubah. Buka Ide → Video referensi, lalu Analisis adegan sebelum membuat animasi.')
  const analysis = source.meta.referenceAnalysis as VideoReferenceAnalysis
  const samples = referenceFrameSamples(analysis, project.editor.openMotion ? 12 : 3)
  if (!samples.length || samples.some((s) => !s.frames.length)) throw new Error('Pilih adegan referensi yang memiliki bukti frame, lalu Simpan arahan animasi.')
  const images: VisionImage[] = [], detailImages: VisionImage[] = []
  try {
    const local = source.localPath.replaceAll('\\', '/')
    if (!/^references\/[a-zA-Z0-9_-]+\/source\.mp4$/.test(local)) throw new Error('Invalid source folder')
    const folder = realpathSync(assetAbsPath(project.id, dirname(local)))
    for (const { shot, frames } of samples) {
      for (const [index, frame] of frames.entries()) {
        const file = realpathSync(resolve(assetAbsPath(project.id, '.'), frame.path))
        const rel = relative(folder, file)
        if (isAbsolute(rel) || rel === '..' || rel.startsWith('..\\') || rel.startsWith('../') || !/\.jpg$/i.test(file)
          || statSync(file).size > 525_000) throw new Error('Invalid frame path or size')
        const bytes = readFileSync(file)
        if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error('Invalid JPEG evidence')
        const image: VisionImage = { label: `Style reference ${shot.id.slice(0, 60)}, ${frame.atMs} ms (${index === 0 ? 'opening' : index === frames.length - 1 ? 'ending' : 'middle'}). Adapt subject to narration.`, mimeType: 'image/jpeg', data: bytes.toString('base64') }
        images.push(image)
        if (index === Math.floor((frames.length - 1) / 2)) detailImages.push(image)
      }
    }
    validateVisionImages(images)
  } catch { throw new Error('Frame referensi tidak tersedia atau tidak valid. Analisis ulang video referensi sebelum membuat animasi.') }
  return { context, images, detailImages }
}
