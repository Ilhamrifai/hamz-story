import type { Asset, Clip } from '@shared/types'
import { mediaVersions } from '@shared/mediaVersions'
import { getDb } from './db'
import { emit } from './events'
import { getAsset, getBundle, getClip, patchClip, touchProject, updateAssetMeta } from './repo'

/** Remove a choice without unlinking pixels still used by copied clips, thumbnails or exported projects. */
export function removeMediaVersion(clipId: string, assetId: string): { asset: Asset; patch: Partial<Clip>; coverAssetId: string | null } {
  const clip = getClip(clipId), asset = getAsset(assetId), bundle = getBundle(clip.projectId)
  if (!asset || asset.projectId !== clip.projectId || asset.clipId !== clip.id || !['image', 'video'].includes(asset.kind)
    || asset.meta.shot || asset.meta.referenceOpening) throw new Error('Versi gambar atau video ini tidak ditemukan pada klip yang dipilih.')
  if (bundle.jobs.some((j) => j.clipId === clip.id && ['image', 'video'].includes(j.kind) && ['queued', 'running'].includes(j.status)))
    throw new Error('Tunggu pembuatan gambar atau video selesai sebelum menghapus versinya.')
  const kind = asset.kind as 'image' | 'video'
  const versions = mediaVersions(bundle.assets, clip.id, kind, kind === 'image' ? String(asset.meta.aspect ?? bundle.project.aspectRatio) : undefined)
  const remaining = versions.filter((v) => v.id !== asset.id)
  const replacement = [...remaining].reverse().find((v) => v.createdAt <= asset.createdAt) ?? remaining.at(-1)
  const patch: Partial<Clip> = {}
  if (kind === 'image' && clip.imageAssetId === asset.id) patch.imageAssetId = replacement?.id ?? null
  if (kind === 'video' && clip.videoAssetId === asset.id) {
    patch.videoAssetId = replacement?.id ?? null
    patch.mediaInMs = 0
    if (!replacement) patch.motionType = 'camera'
  }
  const coverAssetId = bundle.project.coverAssetId === asset.id ? replacement?.id ?? null : bundle.project.coverAssetId
  getDb().transaction(() => {
    updateAssetMeta(asset.id, { ...asset.meta, hiddenFromVersions: true })
    patchClip(clip.id, patch)
    touchProject(clip.projectId, { coverAssetId })
  })()
  const saved = getAsset(asset.id)!
  if (Object.keys(patch).length) emit.clip({ clipId: clip.id, patch })
  emit.asset(saved)
  return { asset: saved, patch, coverAssetId }
}
