import type { VisualLayout } from '@shared/layouts'
import type { PicturesResult, ProjectBundle } from '@shared/types'
import { emit } from './events'
import { generateClipImage, generateShotImage } from './generation'
import { clipsOf, getBundle, getClip } from './repo'
import { writeCreativeVisual, writePictureStory, type PictureStory } from './story'

/**
 * Several pictures in one clip told as one sequence: the story model rewrites the pictures' descriptions together
 * (story.ts writePictureStory), then the rewritten pictures are drawn again. Picture 1 goes first; the others wait
 * for it and use it as their reference (generation.ts generateShotImage).
 */

/** Draws again the pictures whose description changed; a picture that plays a video keeps it and is skipped. */
function redraw(clipId: string, story: PictureStory): void {
  const clip = getClip(clipId)
  if (story.first && !(clip.motionType === 'video' && clip.videoAssetId)) generateClipImage(clipId)
  for (const s of clip.shots) {
    if (story.shotIds.includes(s.id) && !(s.motionType === 'video' && s.videoAssetId)) generateShotImage(clipId, s.id)
  }
}

export async function planPictures(clipId: string, keepFirst: boolean): Promise<ProjectBundle> {
  redraw(clipId, await writePictureStory(clipId, keepFirst))
  return getBundle(getClip(clipId).projectId)
}

/** Every clip with several pictures, three at a time; a clip that fails is counted and the rest go on. */
export async function planAllPictures(projectId: string, keepFirst: boolean): Promise<PicturesResult> {
  const targets = clipsOf(projectId).filter((c) => c.shots.length > 0)
  if (!targets.length) throw new Error('Belum ada klip dengan 2 atau 3 gambar. Atur jumlah gambarnya dulu.')
  let next = 0
  let done = 0
  let failed = 0
  let error: string | null = null
  emit.progress({ projectId, task: 'pictures', done: 0, total: targets.length })
  const worker = async (): Promise<void> => {
    while (next < targets.length) {
      const clip = targets[next++]
      try {
        redraw(clip.id, await writePictureStory(clip.id, keepFirst))
      } catch (e) {
        failed++
        error ??= (e as Error).message
      }
      done++
      emit.progress({ projectId, task: 'pictures', done, total: targets.length })
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return { bundle: getBundle(projectId), planned: targets.length - failed, failed, error }
}

/**
 * Picture 1 redesigned as an explainer picture with a few words (story.ts writeCreativeVisual), or back to a plain
 * scene, then drawn again. Asked for one clip, so the picture is redrawn even when the clip plays a video; the
 * video stays until the user makes a new one from the new picture.
 */
export async function creativePicture(clipId: string, layout: VisualLayout | 'auto'): Promise<ProjectBundle> {
  await writeCreativeVisual(clipId, layout)
  generateClipImage(clipId)
  return getBundle(getClip(clipId).projectId)
}
