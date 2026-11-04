import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, statSync } from 'node:fs'
import { basename, dirname, extname } from 'node:path'
import { nativeImage } from 'electron'
import { MAX_PRODUCT_PHOTOS } from '@shared/affiliate'
import type { Asset, PickedProductPhoto, Project } from '@shared/types'
import { emit } from './events'
import { assetAbsPath } from './paths'
import { getAsset, getProject, insertAsset } from './repo'
import { probeSize } from './services/audio'

const picked = new Map<string, { path: string; at: number }>()
const MAX_BYTES = 20 * 1024 * 1024
const PICK_TTL = 2 * 60 * 60 * 1000

function checkFile(path: string): void {
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(extname(path).toLowerCase())) throw new Error('Pilih foto produk PNG, JPG, atau WebP.')
  const stat = statSync(path)
  if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_BYTES) throw new Error('Setiap foto produk maksimal 20 MB dan tidak boleh kosong.')
}

/** Only native-picker-approved files can be imported; renderer strings never become filesystem paths. */
export async function rememberProductPhotos(paths: string[]): Promise<PickedProductPhoto[]> {
  for (const [id, value] of picked) if (Date.now() - value.at > PICK_TTL) picked.delete(id)
  const result: PickedProductPhoto[] = []
  for (const path of [...new Set(paths)].slice(0, MAX_PRODUCT_PHOTOS)) {
    checkFile(path)
    const size = await probeSize(path)
    if (!size || size.width > 12000 || size.height > 12000) throw new Error('Foto tidak terbaca atau terlalu besar. Pakai foto hingga 12.000 piksel per sisi.')
    const preview = nativeImage.createFromPath(path)
    if (preview.isEmpty()) throw new Error('Foto produk tidak bisa dibaca. Coba simpan sebagai PNG atau JPG.')
    const id = randomUUID()
    picked.set(id, { path, at: Date.now() })
    const scale = Math.min(1, 200 / size.width, 200 / size.height)
    result.push({ id, name: basename(path), preview: preview.resize({ width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)), quality: 'good' }).toDataURL() })
  }
  while (picked.size > 60) picked.delete(picked.keys().next().value!)
  return result
}

export function validateProductPhotoIds(ids: unknown): string[] {
  if (!Array.isArray(ids) || ids.length > MAX_PRODUCT_PHOTOS || ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length) throw new Error(`Pilih maksimal ${MAX_PRODUCT_PHOTOS} foto produk.`)
  for (const id of ids) {
    const value = picked.get(id)
    if (!value || Date.now() - value.at > PICK_TTL) throw new Error('Pilihan foto kedaluwarsa. Pilih ulang foto produk dari komputer kamu.')
    checkFile(value.path)
  }
  return ids
}

export async function importProductPhotos(projectId: string, ids: unknown): Promise<Asset[]> {
  getProject(projectId)
  const valid = validateProductPhotoIds(ids)
  // Validate every file before publishing any assets, so one invalid selection does not create a partial list.
  const inputs = await Promise.all(valid.map(async (id) => {
    const source = picked.get(id)!.path
    const size = await probeSize(source)
    if (!size || size.width > 12000 || size.height > 12000) throw new Error('Foto berubah atau tidak bisa dibaca. Pilih ulang foto produk.')
    return { source, size }
  }))
  return inputs.map(({ source, size }) => {
    const rel = `images/${randomUUID()}${extname(source).toLowerCase()}`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    copyFileSync(source, abs)
    const asset = insertAsset({ projectId, kind: 'image', provider: 'local', prompt: basename(source), localPath: rel, width: size.width, height: size.height })
    emit.asset(asset)
    return asset
  })
}

/** Ignore stale, foreign or non-image IDs before constructing references for a provider. */
export function productPhotosOf(project: Project): Asset[] {
  const ids = project.editor.affiliate?.productAssetIds
  if (!Array.isArray(ids)) return []
  return [...new Set(ids)].slice(0, MAX_PRODUCT_PHOTOS).flatMap((id) => {
    const asset = typeof id === 'string' ? getAsset(id) : null
    return asset?.projectId === project.id && asset.kind === 'image' ? [asset] : []
  })
}
