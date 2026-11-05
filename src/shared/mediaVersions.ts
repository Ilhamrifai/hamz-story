import type { Asset } from './types'

/** Slot images and reference evidence belong to their own workflows, not the primary clip's version picker. */
export function mediaVersions(assets: Asset[], clipId: string, kind: 'image' | 'video', aspect?: string): Asset[] {
  return assets.filter((a) => a.clipId === clipId && a.kind === kind && !a.meta.shot && !a.meta.referenceOpening
    && !a.meta.hiddenFromVersions && (!aspect || (a.meta.aspect ?? aspect) === aspect))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
}
