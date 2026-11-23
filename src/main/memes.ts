// The user's own meme and reaction library, pictures and short videos, shared by every project (unlike overlay media,
// which lives in one project's folder). Files are kept as they are, so a transparent PNG stays transparent over the gameplay.
import { nativeImage } from 'electron'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import type { Asset } from '@shared/types'
import ffmpegStatic from 'ffmpeg-static'
import { importOverlayVideo } from './gameplay'
import { assetAbsPath, binPath, dataDir } from './paths'
import { getAsset, getProject, insertAsset } from './repo'
import { probeSize } from './services/audio'

export interface Meme {
  id: string
  name: string
  thumb: string
  video: boolean
}

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif']
/** Only what the preview plays as it is: a library file is copied into a project unchanged. */
const VIDEO_EXTS = ['mp4', 'webm', 'mov', 'm4v']
export const MEME_EXTENSIONS = [...IMAGE_EXTS, ...VIDEO_EXTS]
/** `<time>-<uuid>--<name>.<ext>`: the time keeps the newest first, the name is what the search matches. */
const FILE = /^\d+-[0-9a-f-]{36}--[^\\/]{0,80}\.(png|jpg|jpeg|webp|gif|mp4|webm|mov|m4v)$/
const MAX_BYTES = 30 * 1024 * 1024
const MAX_VIDEO_BYTES = 200 * 1024 * 1024

const dir = (): string => join(dataDir(), 'memes')
const isVideo = (file: string): boolean => VIDEO_EXTS.includes(extname(file).slice(1).toLowerCase())
/** A video's still frame, in a folder of its own so the library listing never takes it for a meme. */
const videoThumb = (file: string): string => join(dir(), 'thumbs', `${file}.jpg`)

function nameOf(file: string): string {
  return file.replace(/^\d+-[0-9a-f-]{36}--/, '').replace(/\.[a-z0-9]+$/, '').replace(/[-_]+/g, ' ').trim() || 'meme'
}

/** A small preview: nativeImage reads PNG and JPEG (a video shows its saved frame); other formats show without a thumbnail. */
function thumbOf(file: string): string {
  const img = nativeImage.createFromPath(isVideo(file) ? videoThumb(file) : join(dir(), file))
  return img.isEmpty() ? '' : img.resize({ height: 120, quality: 'good' }).toDataURL()
}

export function listMemes(): Meme[] {
  if (!existsSync(dir())) return []
  return readdirSync(dir()).filter((f) => FILE.test(f)).sort().reverse().map((f) => ({ id: f, name: nameOf(f), thumb: thumbOf(f), video: isVideo(f) }))
}

function keep(src: string, name: string): void {
  const ext = extname(src).slice(1).toLowerCase()
  if (!MEME_EXTENSIONS.includes(ext)) throw new Error('Pakai gambar PNG, JPG, WebP, GIF, atau video MP4, WebM, MOV.')
  const video = VIDEO_EXTS.includes(ext)
  const st = statSync(src)
  if (!st.isFile() || st.size <= 0 || st.size > (video ? MAX_VIDEO_BYTES : MAX_BYTES)) throw new Error(video ? 'Video meme maksimal 200 MB.' : 'Gambar meme maksimal 30 MB.')
  // A video asset is named after its file, so the extension is cut: "lucu.mp4" must not be stored as "lucump4".
  const safe = name.replace(/\.(mp4|webm|mov|m4v|mkv|avi|wmv|flv)$/i, '').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60).replace(/\s+/g, '-') || 'meme'
  const file = `${Date.now()}-${randomUUID()}--${safe}.${ext === 'jpeg' ? 'jpg' : ext}`
  mkdirSync(dir(), { recursive: true })
  copyFileSync(src, join(dir(), file))
  if (!video || !ffmpegStatic) return
  try {
    mkdirSync(dirname(videoThumb(file)), { recursive: true })
    execFileSync(binPath(ffmpegStatic), ['-hide_banner', '-nostdin', '-y', '-i', join(dir(), file), '-frames:v', '1', '-vf', 'scale=-2:120', videoThumb(file)], { windowsHide: true, timeout: 30_000, stdio: 'ignore' })
  } catch {
    // The meme is kept either way; without a frame it lists by name.
  }
}

/** Paths come only from the native picker in ipc.ts. */
export function addMemes(paths: string[]): Meme[] {
  for (const p of paths.slice(0, 50)) keep(p, basename(p, extname(p)))
  return listMemes()
}

/** Keeps a picture or overlay video already used in a project (a pasted one, say) for other videos. */
export function addMemeFromAsset(projectId: string, assetId: string, name: string): Meme[] {
  const asset = getAsset(assetId)
  if (!asset || asset.projectId !== projectId || !(['overlay', 'image'].includes(asset.kind) || (asset.kind === 'video' && asset.meta.overlay))) throw new Error('File ini tidak bisa disimpan ke perpustakaan.')
  keep(assetAbsPath(projectId, asset.localPath), typeof name === 'string' ? name : 'meme')
  return listMemes()
}

export function removeMeme(id: string): Meme[] {
  if (typeof id !== 'string' || !FILE.test(id)) throw new Error('Meme ini tidak dikenal.')
  const p = join(dir(), id)
  if (existsSync(p)) unlinkSync(p)
  if (existsSync(videoThumb(id))) unlinkSync(videoThumb(id))
  return listMemes()
}

/** A copy of a library meme in the project, ready to pin to a sentence. */
export async function useMeme(projectId: string, id: string): Promise<Asset> {
  getProject(projectId)
  if (typeof id !== 'string' || !FILE.test(id) || !existsSync(join(dir(), id))) throw new Error('Meme ini sudah tidak ada di perpustakaan.')
  if (isVideo(id)) return importOverlayVideo(projectId, join(dir(), id), nameOf(id))
  const rel = `overlays/${randomUUID()}${extname(id).toLowerCase()}`
  const abs = assetAbsPath(projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  copyFileSync(join(dir(), id), abs)
  const size = await probeSize(abs).catch(() => null)
  if (!size) throw new Error('Gambar meme ini tidak bisa dibaca.')
  return insertAsset({ projectId, kind: 'overlay', provider: 'local', prompt: nameOf(id), localPath: rel, width: size.width, height: size.height })
}
