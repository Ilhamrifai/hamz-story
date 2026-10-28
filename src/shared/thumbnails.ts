import type { Asset, Project, ThumbnailFormat } from './types'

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
