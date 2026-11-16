// The user's own meme and reaction-picture library, shared by every project (unlike overlay pictures, which live in one
// project's folder). Files are kept as they are, so a transparent PNG stays transparent when it pops over the gameplay.
import { nativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import type { Asset } from '@shared/types'
import { assetAbsPath, dataDir } from './paths'
import { getAsset, getProject, insertAsset } from './repo'
import { probeSize } from './services/audio'

export interface Meme {
  id: string
  name: string
  thumb: string
}

const EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif']
/** `<time>-<uuid>--<name>.<ext>`: the time keeps the newest first, the name is what the search matches. */
const FILE = /^\d+-[0-9a-f-]{36}--[^\\/]{0,80}\.(png|jpg|jpeg|webp|gif)$/
const MAX_BYTES = 30 * 1024 * 1024

const dir = (): string => join(dataDir(), 'memes')

function nameOf(file: string): string {
  return file.replace(/^\d+-[0-9a-f-]{36}--/, '').replace(/\.[a-z]+$/, '').replace(/[-_]+/g, ' ').trim() || 'meme'
}

/** A small preview: nativeImage reads PNG and JPEG; other formats show without a thumbnail. */
function thumbOf(path: string): string {
  const img = nativeImage.createFromPath(path)
  return img.isEmpty() ? '' : img.resize({ height: 120, quality: 'good' }).toDataURL()
}

export function listMemes(): Meme[] {
  if (!existsSync(dir())) return []
  return readdirSync(dir()).filter((f) => FILE.test(f)).sort().reverse().map((f) => ({ id: f, name: nameOf(f), thumb: thumbOf(join(dir(), f)) }))
}

function keep(src: string, name: string): void {
  const ext = extname(src).slice(1).toLowerCase()
  if (!EXTS.includes(ext)) throw new Error('Pakai gambar PNG, JPG, WebP, atau GIF.')
  const st = statSync(src)
  if (!st.isFile() || st.size <= 0 || st.size > MAX_BYTES) throw new Error('Gambar meme maksimal 30 MB.')
  const safe = name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60).replace(/\s+/g, '-') || 'meme'
  mkdirSync(dir(), { recursive: true })
  copyFileSync(src, join(dir(), `${Date.now()}-${randomUUID()}--${safe}.${ext === 'jpeg' ? 'jpg' : ext}`))
}

/** Paths come only from the native picker in ipc.ts. */
export function addMemes(paths: string[]): Meme[] {
  for (const p of paths.slice(0, 50)) keep(p, basename(p, extname(p)))
  return listMemes()
}

/** Keeps a picture already used in a project (a pasted one, say) for other videos. */
export function addMemeFromAsset(projectId: string, assetId: string, name: string): Meme[] {
  const asset = getAsset(assetId)
  if (!asset || asset.projectId !== projectId || !['overlay', 'image'].includes(asset.kind)) throw new Error('Gambar ini tidak bisa disimpan ke perpustakaan.')
  keep(assetAbsPath(projectId, asset.localPath), typeof name === 'string' ? name : 'meme')
  return listMemes()
}

export function removeMeme(id: string): Meme[] {
  if (typeof id !== 'string' || !FILE.test(id)) throw new Error('Meme ini tidak dikenal.')
  const p = join(dir(), id)
  if (existsSync(p)) unlinkSync(p)
  return listMemes()
}

/** A copy of a library meme in the project, ready to pin to a sentence. */
export async function useMeme(projectId: string, id: string): Promise<Asset> {
  getProject(projectId)
  if (typeof id !== 'string' || !FILE.test(id) || !existsSync(join(dir(), id))) throw new Error('Meme ini sudah tidak ada di perpustakaan.')
  const rel = `overlays/${randomUUID()}${extname(id).toLowerCase()}`
  const abs = assetAbsPath(projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  copyFileSync(join(dir(), id), abs)
  const size = await probeSize(abs).catch(() => null)
  if (!size) throw new Error('Gambar meme ini tidak bisa dibaca.')
  return insertAsset({ projectId, kind: 'overlay', provider: 'local', prompt: nameOf(id), localPath: rel, width: size.width, height: size.height })
}
