import type { Clip } from './types'

/**
 * Videos made outside Bang Story (Google Flow in the browser, or any other video AI): the Storyboard exports every
 * picture with its video prompt under a numbered name, and imports the finished videos back in one go. The names and
 * the matching live here so the export (main) and the import dialog (renderer) agree.
 */

/** A picture that can get its own video: a clip's own picture (shotId null) or one of its further pictures. */
export interface FlowTarget {
  clipId: string
  shotId: string | null
  /** File name without extension, e.g. "klip-03" or "klip-03-gambar-2". */
  stem: string
  /** For the import dialog, e.g. "Klip 03 · gambar 2". */
  label: string
  hasImage: boolean
  hasVideo: boolean
}

/** A video file picked for import. */
export interface FlowVideoFile {
  path: string
  name: string
  modifiedMs: number
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** Every picture in storyboard order: each clip's own picture, then its further pictures. */
export function flowTargets(clips: Clip[]): FlowTarget[] {
  return clips.flatMap((c, i) => [
    {
      clipId: c.id,
      shotId: null,
      stem: `klip-${pad(i + 1)}`,
      label: `Klip ${pad(i + 1)}${c.shots.length ? ' · gambar 1' : ''}`,
      hasImage: !!c.imageAssetId,
      hasVideo: !!c.videoAssetId
    },
    ...c.shots.map((s, k) => ({
      clipId: c.id,
      shotId: s.id,
      stem: `klip-${pad(i + 1)}-gambar-${k + 2}`,
      label: `Klip ${pad(i + 1)} · gambar ${k + 2}`,
      hasImage: !!s.imageAssetId,
      hasVideo: !!s.videoAssetId
    }))
  ])
}

export const targetKey = (t: Pick<FlowTarget, 'clipId' | 'shotId'>): string => `${t.clipId}:${t.shotId ?? ''}`

const NAMED = /klip[\s_-]*0*(\d+)(?:[\s_-]*gambar[\s_-]*(\d+))?/i

/**
 * A first guess of which picture each video belongs to (target key, or null to skip). A name that still says
 * "klip-03" (or "klip-03-gambar-2") goes there. The rest, oldest download first, fill the pictures that have an image
 * but no video yet, in storyboard order: Flow names its downloads itself, so order is the best remaining clue.
 */
export function guessTargets(files: FlowVideoFile[], targets: FlowTarget[]): (string | null)[] {
  const byStem = new Map(targets.map((t) => [t.stem, t]))
  const taken = new Set<string>()
  const out: (string | null)[] = files.map((f) => {
    const m = NAMED.exec(f.name)
    if (!m) return null
    const t = byStem.get(`klip-${pad(Number(m[1]))}${m[2] && Number(m[2]) > 1 ? `-gambar-${Number(m[2])}` : ''}`)
    if (!t || taken.has(targetKey(t))) return null
    taken.add(targetKey(t))
    return targetKey(t)
  })
  const open = targets.filter((t) => t.hasImage && !t.hasVideo && !taken.has(targetKey(t)))
  const rest = files.map((f, i) => ({ f, i })).filter(({ i }) => out[i] == null).sort((a, b) => a.f.modifiedMs - b.f.modifiedMs)
  rest.forEach(({ i }, k) => {
    if (open[k]) out[i] = targetKey(open[k])
  })
  return out
}

/** The how-to that goes into the exported folder. */
export const FLOW_README = [
  'Cara membuat video klip di Google Flow (atau AI video lain)',
  '',
  '1. Buka flow.google.com.',
  '2. Untuk setiap gambar di folder ini: unggah gambarnya, tempel isi file .txt dengan nama yang sama sebagai prompt, lalu buat videonya.',
  '3. Unduh videonya (MP4). Kalau sempat, beri nama sesuai gambarnya, misalnya klip-03.mp4.',
  '4. Di Bang Story, buka Storyboard › Video manual › Impor video sekaligus, lalu pilih semua videonya.',
  '   Video dengan nama klip-03 dipasang ke klip 03; yang lain dipasang menurut urutan unduhan. Pasangannya bisa kamu periksa sebelum dipasang.',
  '',
  'Semua prompt juga ada di semua-prompt.txt.'
].join('\r\n')
