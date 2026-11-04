import type { Clip } from './types'

export interface VideoRecommendation {
  clipId: string
  reason: string
}

/** Validate the entire selection before any paid video jobs can be queued. */
export function selectedVideoClips(clips: Clip[], clipIds?: string[]): Clip[] {
  if (clipIds !== undefined && (!Array.isArray(clipIds) || !clipIds.length || clipIds.some((id) => typeof id !== 'string' || !id))) {
    throw new Error('Pilih minimal satu klip untuk dibuatkan video.')
  }
  const ids = clipIds === undefined ? null : new Set(clipIds)
  if (ids && [...ids].some((id) => !clips.some((c) => c.id === id))) {
    throw new Error('Ada klip pilihan yang sudah tidak ada di proyek ini. Pilih ulang klipnya.')
  }
  const chosen = clips.filter((c) => !ids || ids.has(c.id))
  if (chosen.some((c) => !c.imageAssetId && !c.videoAssetId)) {
    throw new Error('Buat gambar klip yang kamu pilih dulu sebelum menjadikannya video.')
  }
  return chosen.filter((c) => !c.videoAssetId)
}
