import { randomUUID } from 'node:crypto'
import { readFileSync, realpathSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { basename, dirname, extname, relative } from 'node:path'
import { nativeImage } from 'electron'
import { CARTOON_REFERENCE_LIMIT, cartoonReferencesFor, readCartoonReferences } from '@shared/cartoonReferences'
import type { Asset, Project } from '@shared/types'
import { emit } from './events'
import { assetAbsPath } from './paths'
import { getAsset, getProject, insertAsset } from './repo'
import { probeSize } from './services/audio'
import { validateVisionImages, type VisionImage } from './services/vision'

/** Imported evidence is a bounded JPEG owned by the project, never a caller-supplied file path at AI time. */
export async function importCartoonReferences(projectId: string, paths: string[]): Promise<Asset[]> {
  const project = getProject(projectId)
  if (!paths.length) return []
  if (paths.length + readCartoonReferences(project.editor.cartoon?.references).length > CARTOON_REFERENCE_LIMIT)
    throw new Error(`Kamu bisa memakai ${CARTOON_REFERENCE_LIMIT} referensi per proyek. Hapus beberapa referensi dulu.`)
  const inputs = [] as { name: string; bytes: Buffer; width: number; height: number }[]
  for (const path of paths) {
    if (!['.png', '.jpg', '.jpeg'].includes(extname(path).toLowerCase()) || statSync(path).size > 10 * 1024 * 1024)
      throw new Error('Pakai gambar PNG/JPG berukuran maksimal 10 MB.')
    const size = await probeSize(path)
    if (!size || size.width > 12000 || size.height > 12000) throw new Error('Ukuran gambar tidak didukung. Pakai PNG/JPG hingga 12.000 piksel per sisi.')
    const source = nativeImage.createFromPath(path)
    if (source.isEmpty()) throw new Error('Gambar referensi tidak bisa dibaca. Pakai PNG/JPG.')
    const scale = Math.min(1, 1024 / Math.max(size.width, size.height))
    const width = Math.max(1, Math.round(size.width * scale)), height = Math.max(1, Math.round(size.height * scale))
    const bytes = source.resize({ width, height, quality: 'good' }).toJPEG(75)
    if (!bytes.length || bytes.length > 525_000) throw new Error('Gambar referensi masih terlalu besar. Perkecil gambar lalu pilih lagi.')
    inputs.push({ name: basename(path), bytes, width, height })
  }
  return inputs.map(({ name, bytes, width, height }) => {
    const localPath = `references/cartoon/${randomUUID()}.jpg`, file = assetAbsPath(projectId, localPath)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, bytes)
    const asset = insertAsset({ projectId, kind: 'image', provider: 'local', prompt: name, localPath, width, height, meta: { cartoonReference: true } })
    emit.asset(asset)
    return asset
  })
}

export function cartoonReferenceEvidence(project: Project, clipId: string, shotId: string | null): { images: VisionImage[]; notes: { note: string; name: string }[] } {
  const refs = cartoonReferencesFor(project.editor.cartoon?.references, clipId, shotId)
  const images: VisionImage[] = [], notes: { note: string; name: string }[] = []
  for (const ref of refs) {
    const asset = getAsset(ref.assetId)
    if (!asset || asset.projectId !== project.id || asset.kind !== 'image' || asset.meta.cartoonReference !== true
      || !/^references\/cartoon\/[a-zA-Z0-9_-]+\.jpg$/.test(asset.localPath))
      throw new Error('Gambar referensi adegan tidak tersedia. Hapus referensi itu lalu pilih gambarnya lagi.')
    try {
      const folder = realpathSync(assetAbsPath(project.id, 'references/cartoon'))
      const file = realpathSync(assetAbsPath(project.id, asset.localPath))
      if (relative(folder, file) !== basename(file) || statSync(file).size > 525_000) throw new Error('Invalid reference')
      const bytes = readFileSync(file)
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error('Invalid JPEG')
      notes.push({ name: (asset.prompt ?? 'Referensi').slice(0, 80), note: ref.note })
      images.push({ label: `Scene shape/layout reference ${images.length + 1}: ${ref.note.slice(0, 140)}`, mimeType: 'image/jpeg', data: bytes.toString('base64') })
    } catch { throw new Error('File referensi adegan hilang atau berubah. Pilih ulang gambarnya sebelum menyusun adegan.') }
  }
  validateVisionImages(images)
  return { images, notes }
}
