import { nativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { MAX_STYLE_REFS, VISUAL_STYLES, type StyleRef } from '@shared/styles'
import { dataDir } from './paths'
import * as hf from './services/higgsfield'

/**
 * Example pictures for a visual style, kept per style (not per project) so every project in that style draws the
 * same way. They go along with each picture as references, because a style described in words alone drifts.
 */

const FILE = /^\d+-[0-9a-f-]{36}\.jpg$/

function dirFor(styleId: string): string {
  if (!VISUAL_STYLES.some((s) => s.id === styleId)) throw new Error('Gaya visual ini tidak dikenal.')
  return join(dataDir(), 'style-refs', styleId)
}

/** Absolute paths of the style's examples, oldest first. */
export function styleRefPaths(styleId: string): string[] {
  const dir = dirFor(styleId)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => FILE.test(f))
    .sort()
    .map((f) => join(dir, f))
}

export function listStyleRefs(styleId: string): StyleRef[] {
  return styleRefPaths(styleId).map((p) => {
    const img = nativeImage.createFromPath(p)
    return { id: basename(p), thumb: img.resize({ height: 160, quality: 'good' }).toDataURL() }
  })
}

/** Copies pictures in as JPEG no larger than 1280 px, so each request carries a modest image. */
export function addStyleRefs(styleId: string, paths: string[]): StyleRef[] {
  const dir = dirFor(styleId)
  const room = MAX_STYLE_REFS - styleRefPaths(styleId).length
  if (room <= 0) throw new Error(`Gaya ini sudah punya ${MAX_STYLE_REFS} gambar contoh. Hapus satu dulu.`)
  mkdirSync(dir, { recursive: true })
  for (const p of paths.slice(0, room)) {
    const img = nativeImage.createFromPath(p)
    if (img.isEmpty()) throw new Error('File ini tidak bisa dibaca sebagai gambar. Pakai PNG atau JPG.')
    const { width, height } = img.getSize()
    const scale = Math.min(1, 1280 / Math.max(width, height))
    const out = scale < 1 ? img.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'best' }) : img
    writeFileSync(join(dir, `${Date.now()}-${randomUUID()}.jpg`), out.toJPEG(90))
  }
  return listStyleRefs(styleId)
}

export function removeStyleRef(styleId: string, id: string): StyleRef[] {
  if (!FILE.test(id)) throw new Error('Gambar contoh ini tidak dikenal.')
  const p = join(dirFor(styleId), id)
  if (existsSync(p)) unlinkSync(p)
  return listStyleRefs(styleId)
}

export function styleRefDataUrl(path: string): string {
  return `data:image/jpeg;base64,${readFileSync(path).toString('base64')}`
}

// Higgsfield fetches references by URL; an upload stays usable for a while, so one per file per half day is enough.
const uploads = new Map<string, { url: string; at: number }>()

export async function styleRefPublicUrl(path: string, signal: AbortSignal): Promise<string> {
  const hit = uploads.get(path)
  if (hit && Date.now() - hit.at < 12 * 60 * 60 * 1000) return hit.url
  const url = await hf.uploadFile(path, signal)
  uploads.set(path, { url, at: Date.now() })
  return url
}
