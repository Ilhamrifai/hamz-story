import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname } from 'node:path'
import { thumbnailVersions } from '@shared/thumbnails'
import type { Asset, ProjectBundle, ThumbnailDesign, ThumbnailFormat } from '@shared/types'
import { emit } from './events'
import { IMPORT_EXTENSIONS } from './generation'
import { assetAbsPath } from './paths'
import { getAsset, getProject, insertAsset, touchProject } from './repo'
import { probeSize } from './services/audio'
import { videoFrameDataUrl } from './services/videoFrame'

/**
 * Step 5: the thumbnail is drawn in the renderer (one canvas routine for the preview and the saved file, so they
 * cannot differ); the main process only stores versions, imports pictures and copies the chosen one on export.
 */

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const READABLE = new Set(['image', 'thumbnail', 'overlay'])

/**
 * A picture as a data URL for the thumbnail canvas. studio:// images would taint the canvas (another origin)
 * and block saving it, and opening that protocol to every origin would expose project files to web content.
 */
export async function assetDataUrl(assetId: string): Promise<string> {
  const a = getAsset(assetId)
  if (!a || (!READABLE.has(a.kind) && a.kind !== 'video')) throw new Error('Gambar tidak ditemukan')
  if (a.kind === 'video') return videoFrameDataUrl(assetAbsPath(a.projectId, a.localPath))
  const bytes = readFileSync(assetAbsPath(a.projectId, a.localPath))
  return `data:${MIME[extname(a.localPath).toLowerCase()] ?? 'image/png'};base64,${bytes.toString('base64')}`
}

/** A finished thumbnail from the canvas, kept as a version with the design it was made from. */
export function saveThumbnail(projectId: string, dataUrl: string, design: ThumbnailDesign, format: ThumbnailFormat = 'video'): Asset {
  getProject(projectId)
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!m) throw new Error('Thumbnail tidak valid')
  const rel = `thumbnails/${randomUUID()}.${m[1] === 'png' ? 'png' : 'jpg'}`
  const abs = assetAbsPath(projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, Buffer.from(m[2], 'base64'))
  const asset = insertAsset({
    projectId,
    kind: 'thumbnail',
    provider: 'local',
    prompt: design.texts.map((t) => t.text.trim()).filter(Boolean).join(' · ') || 'thumbnail',
    localPath: rel,
    // The orientation tells a 16:9 project's Shorts versions from its video ones (thumbnailVersions).
    width: format === 'shorts' ? 1080 : 1280,
    height: format === 'shorts' ? 1920 : 720,
    meta: { design }
  })
  emit.asset(asset)
  touchProject(projectId)
  return asset
}

/** A picture from disk (e.g. made in ChatGPT) as a thumbnail background. Not tied to any clip. */
export async function importThumbnailBackground(projectId: string, src: string): Promise<Asset> {
  getProject(projectId)
  const ext = extname(src).toLowerCase()
  if (!(IMPORT_EXTENSIONS.image as readonly string[]).includes(ext.slice(1))) throw new Error('Pakai file gambar PNG, JPG, atau WebP.')
  const rel = `images/${randomUUID()}${ext}`
  const abs = assetAbsPath(projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  copyFileSync(src, abs)
  const size = await probeSize(abs).catch(() => null)
  if (!size) throw new Error('Gambar tidak bisa dibaca. Pakai file PNG, JPG, atau WebP.')
  const asset = insertAsset({ projectId, kind: 'image', provider: 'local', prompt: basename(src), localPath: rel, width: size.width, height: size.height })
  emit.asset(asset)
  return asset
}

/** The version chosen in Step 5 for this format, or the newest one. */
export function chosenThumbnail(bundle: ProjectBundle, format: ThumbnailFormat = 'video'): Asset | null {
  const versions = thumbnailVersions(bundle.project, bundle.assets, format)
  const design = format === 'shorts' && bundle.project.aspectRatio === '16:9' ? bundle.project.editor.shortsThumbnail : bundle.project.editor.thumbnail
  return versions.find((a) => a.id === design?.chosenAssetId) ?? versions[0] ?? null
}

/**
 * Copies the chosen thumbnail next to an exported video (and a 16:9 project's Shorts one as -shorts-thumbnail);
 * returns the video thumbnail's file name, or null when there is none.
 */
export function copyThumbnailNextTo(bundle: ProjectBundle, videoPath: string): string | null {
  const copy = (t: Asset | null, suffix: string): string | null => {
    if (!t) return null
    const src = assetAbsPath(t.projectId, t.localPath)
    if (!existsSync(src)) return null
    const out = videoPath.replace(/\.mp4$/i, '') + `-${suffix}${extname(t.localPath).toLowerCase()}`
    copyFileSync(src, out)
    return basename(out)
  }
  if (bundle.project.aspectRatio === '16:9') copy(chosenThumbnail(bundle, 'shorts'), 'shorts-thumbnail')
  return copy(chosenThumbnail(bundle), 'thumbnail')
}
