import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import ffmpegStatic from 'ffmpeg-static'
import { editorialBody } from '@shared/editorial'
import { hikmahBody } from '@shared/hadith'
import { assetAbsPath, binPath } from './paths'
import { clipsOf, getAsset } from './repo'
import type { VisionImage } from './services/vision'

/**
 * What the model sees of the sections already animated. Narration alone told it the story but not what the ransel
 * looked like, so section 2 drew a different bag in a different style. Frames show the look, and the previous section's
 * own code lets it redraw recurring objects with the same helpers instead of guessing from a picture.
 */
export interface VisualMemory {
  images: VisionImage[]
  previousCode?: { section: number; title: string; code: string }
}

export const CONTINUITY_RULES = 'Images labelled "Bagian N" are real frames of animations already made for other sections of this same video; the label says which section and which moment. previousSectionCode is the code of the closest earlier animated section. Keep strict visual continuity with them: draw every recurring object, above all the parable object, with the same construction, proportions, colours, line weight and texture (when the same object appears, reuse the drawing helper functions and palette constants from previousSectionCode verbatim), keep the same background world and look, open this section with a composition that follows on from the last frame of the earlier section, and end so that the first frame of the later section, when shown, follows on. Change only what the narration of this section changes.'

export const IDEA_CONTINUITY_RULES = 'Images labelled "Bagian N" are real frames of animations already made for other sections of this video. Every concept must continue that look: the same parable object design, palette, world and line style, and its first scene follows on from the last frame of the earlier section.'

const CODE_PATH = /^videos\/[0-9a-f-]{36}\.animation\.json$/
const MAX_CODE = 18_000

function frame(path: string, at: number | 'last'): Promise<Buffer | null> {
  if (!ffmpegStatic) return Promise.resolve(null)
  const seek = at === 'last' ? ['-sseof', '-0.2'] : ['-ss', at.toFixed(2)]
  return new Promise((resolve) => {
    execFile(binPath(ffmpegStatic!), ['-nostdin', '-v', 'error', ...seek, '-i', path, '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=540:-2', '-q:v', '5', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'],
      { windowsHide: true, encoding: null, timeout: 20_000, maxBuffer: 4 * 1024 * 1024 }, (error, bytes) => {
        resolve(!error && bytes.length < 500_000 && bytes[0] === 0xff && bytes[1] === 0xd8 ? bytes : null)
      })
  })
}

function bodyOf(spec: { body?: unknown; code?: unknown; scene?: unknown }): string | null {
  if (typeof spec.body === 'string') return spec.body
  if (typeof spec.code !== 'string' || spec.scene) return null
  return hikmahBody(spec.code) ?? editorialBody(spec.code) ?? (spec.code.includes('const kit=') ? null : spec.code)
}

/** The closest animated section before this one (frames + code) and after it (opening frame). */
export async function visualMemory(projectId: string, clipId: string): Promise<VisualMemory> {
  const clips = clipsOf(projectId)
  const index = clips.findIndex((c) => c.id === clipId)
  if (index < 0) return { images: [] }
  const animated = (i: number) => {
    const id = clips[i]?.videoAssetId
    const video = id ? getAsset(id) : null
    return video?.provider === 'animation' && video.kind === 'video' ? video : null
  }
  const find = (from: number, step: number): number => {
    for (let i = from; i >= 0 && i < clips.length; i += step) if (animated(i)) return i
    return -1
  }
  const before = find(index - 1, -1), after = find(index + 1, 1)
  const memory: VisualMemory = { images: [] }
  const add = async (i: number, at: number | 'last', moment: string): Promise<void> => {
    const video = animated(i)!
    const file = assetAbsPath(projectId, video.localPath)
    if (!existsSync(file)) return
    const bytes = await frame(file, at)
    if (bytes) memory.images.push({ label: `Bagian ${i + 1} (${i < index ? 'sebelum' : 'sesudah'} bagian ini), ${moment}`, mimeType: 'image/jpeg', data: bytes.toString('base64') })
  }
  if (before >= 0) {
    const video = animated(before)!
    const seconds = (video.durationMs ?? 0) / 1000
    await add(before, Math.max(0, seconds / 2), 'tengah')
    await add(before, 'last', 'frame terakhir')
    const codePath = (video.meta.animation as { codePath?: unknown } | undefined)?.codePath
    if (typeof codePath === 'string' && CODE_PATH.test(codePath)) {
      try {
        const code = bodyOf(JSON.parse(readFileSync(assetAbsPath(projectId, codePath), 'utf8')))
        if (code && code.length <= MAX_CODE) memory.previousCode = { section: before + 1, title: clips[before].title, code }
      } catch { /* A missing or unreadable spec only costs the code memory; the frames still carry the look. */ }
    }
  }
  if (after >= 0) await add(after, 0.1, 'frame pertama')
  return memory
}

/** Models without image input reject the request; the text memory still helps, so the call is retried without frames. */
export async function withMemoryImages<T>(memory: VisionImage[], base: VisionImage[] | undefined, signal: AbortSignal | undefined, run: (images: VisionImage[] | undefined) => Promise<T>): Promise<T> {
  const all = [...(base ?? []), ...memory]
  try {
    return await run(all.length ? all : undefined)
  } catch (error) {
    if (!memory.length || signal?.aborted || !/image|vision|multimodal|image_url|content type|unsupported/i.test(String((error as Error)?.message))) throw error
    return run(base?.length ? base : undefined)
  }
}
