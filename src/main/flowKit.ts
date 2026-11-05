import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { FLOW_README, flowTargets, type FlowVideoFile } from '@shared/flowKit'
import { pasteableVideoPrompt } from '@shared/script'
import type { ProjectBundle } from '@shared/types'
import { importClipMedia } from './generation'
import { assetAbsPath } from './paths'
import { clipsOf, getAsset, getBundle, getClip, getProject } from './repo'
import { queueVideoSounds } from './videoSounds'

/**
 * The Storyboard's "Video manual": every picture and its video prompt copied to a folder for a video AI the app cannot
 * drive (Google Flow on an account gflow-cli does not support), and the finished videos attached back in one go.
 */

/** A folder name Windows accepts. */
const safeName = (s: string): string => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Proyek'

/** Writes klip-NN.png + klip-NN.txt per picture into a new folder inside `parent`; pictures without an image are skipped. */
export function writeFlowKit(projectId: string, parent: string): { folder: string; count: number; missing: number } {
  const project = getProject(projectId)
  const clips = clipsOf(projectId)
  let folder = join(parent, `${safeName(project.title)} - Flow`)
  for (let n = 2; existsSync(folder); n++) folder = join(parent, `${safeName(project.title)} - Flow (${n})`)
  mkdirSync(folder, { recursive: true })

  const all: string[] = []
  let count = 0
  let missing = 0
  for (const t of flowTargets(clips)) {
    const clip = clips.find((c) => c.id === t.clipId)!
    const shot = t.shotId ? clip.shots.find((s) => s.id === t.shotId) : undefined
    const image = getAsset(shot ? shot.imageAssetId : clip.imageAssetId)
    if (!image) {
      missing++
      continue
    }
    const src = assetAbsPath(projectId, image.localPath)
    if (!existsSync(src)) {
      missing++
      continue
    }
    // A further picture without its own prompt is drawn from the clip's, as in the Storyboard.
    const prompt = shot ? pasteableVideoPrompt(shot.prompt || clip.visualPrompt, shot.videoPrompt) : pasteableVideoPrompt(clip.visualPrompt, clip.videoPrompt)
    copyFileSync(src, join(folder, `${t.stem}${extname(image.localPath).toLowerCase() || '.png'}`))
    writeFileSync(join(folder, `${t.stem}.txt`), prompt, 'utf8')
    all.push(`${t.stem}\r\n${prompt}`)
    count++
  }
  writeFileSync(join(folder, 'semua-prompt.txt'), all.join('\r\n\r\n'), 'utf8')
  writeFileSync(join(folder, 'CARA PAKAI.txt'), FLOW_README, 'utf8')
  return { folder, count, missing }
}

/** Paths the user picked in the last import dialog; only these may be imported, never a path made up by the page. */
let picked = new Set<string>()

export function rememberPicked(paths: string[]): FlowVideoFile[] {
  picked = new Set(paths)
  return paths.map((path) => ({ path, name: basename(path), modifiedMs: statSync(path).mtimeMs }))
}

/** Attaches each picked video to its picture, one after another; a video that fails is counted and the rest go on. */
export async function importFlowVideos(
  projectId: string,
  items: { path: string; clipId: string; shotId: string | null }[]
): Promise<{ bundle: ProjectBundle; imported: number; failed: number; error: string | null }> {
  let imported = 0
  let failed = 0
  let error: string | null = null
  for (const it of items) {
    try {
      if (!picked.has(it.path)) throw new Error('File ini tidak dipilih lewat dialog impor.')
      if (getClip(it.clipId).projectId !== projectId) throw new Error('Klip tidak ada di proyek ini.')
      const asset = await importClipMedia(it.clipId, 'video', it.path, it.shotId ?? undefined)
      queueVideoSounds(asset.id)
      imported++
    } catch (e) {
      failed++
      error ??= `${basename(it.path)}: ${(e as Error).message}`
    }
  }
  picked = new Set()
  return { bundle: getBundle(projectId), imported, failed, error }
}
