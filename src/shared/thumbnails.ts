import type { Asset, Project, ThumbnailDesign, ThumbnailFormat, ThumbnailPhoto, ThumbnailText } from './types'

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
