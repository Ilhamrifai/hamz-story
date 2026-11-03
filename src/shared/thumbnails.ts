import type { Asset, Clip, Project, ThumbnailDesign, ThumbnailFormat, ThumbnailPhoto, ThumbnailText } from './types'

/** Include active videos and all further pictures; an animation needs no prerequisite image asset. */
export function thumbnailBackgrounds(projectId: string, clips: Clip[], assets: Record<string, Asset>, format: ThumbnailFormat): Asset[] {
  const all = Object.values(assets)
  const story: Asset[] = []
  const add = (id: string | null): void => { if (id && assets[id]) story.push(assets[id]) }
  for (const clip of clips) {
    if (clip.motionType === 'video' || !clip.imageAssetId) add(clip.videoAssetId)
    add(clip.imageAssetId)
    for (const shot of clip.shots) {
      if (shot.motionType === 'video' || !shot.imageAssetId) add(shot.videoAssetId)
      add(shot.imageAssetId)
    }
  }
  const portrait = (a: Asset): boolean => (a.height ?? 0) > (a.width ?? 0)
  const candidates = [
    ...all.filter((a) => a.kind === 'image' && !a.clipId && !a.characterId).sort((a, b) => b.createdAt - a.createdAt),
    ...story,
    ...(format === 'shorts' ? all.filter((a) => a.kind === 'image' && portrait(a)) : [])
  ]
  const seen = new Set<string>()
  return candidates.filter((a) => {
    if (a.projectId !== projectId || a.characterId || !['image', 'video'].includes(a.kind) || seen.has(a.id)) return false
    seen.add(a.id)
    return true
  }).sort((a, b) => format === 'shorts' ? Number(portrait(b)) - Number(portrait(a)) : 0)
}

export type ThumbnailLayer = { kind: 'text'; item: ThumbnailText } | { kind: 'photo'; item: ThumbnailPhoto }

/** Old designs put photos below text; explicit order enables freely moving either kind of layer. */
export function thumbnailLayers(design: ThumbnailDesign): ThumbnailLayer[] {
  const all: ThumbnailLayer[] = [
    ...(design.photos ?? []).map((item): ThumbnailLayer => ({ kind: 'photo', item })),
    ...design.texts.map((item): ThumbnailLayer => ({ kind: 'text', item }))
  ]
  const byId = new Map(all.map((layer) => [layer.item.id, layer]))
  const ordered: ThumbnailLayer[] = []
  for (const id of design.layerOrder ?? []) {
    const layer = byId.get(id)
    if (layer) { ordered.push(layer); byId.delete(id) }
  }
  return [...ordered, ...byId.values()]
}

/**
 * Saved thumbnail versions of one format, newest first. Used by the Thumbnail step and by export, so both pick the
 * same version. A 16:9 project keeps video and Shorts versions side by side, told apart by orientation; every
 * version of a 9:16 project is its Shorts one, whichever size it was saved at.
 */
export function thumbnailVersions(project: Project, assets: Iterable<Asset>, format: ThumbnailFormat): Asset[] {
  const portrait = (a: Asset): boolean => (a.height ?? 0) > (a.width ?? 0)
  return [...assets]
    .filter((a) => a.kind === 'thumbnail' && a.projectId === project.id)
    .filter((a) => project.aspectRatio !== '16:9' || portrait(a) === (format === 'shorts'))
    .sort((a, b) => b.createdAt - a.createdAt)
}
