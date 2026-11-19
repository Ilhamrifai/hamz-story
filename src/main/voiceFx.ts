import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { getVoiceFx, PUNCH_UNDER_FX, VOICE_FX_VERSION } from '@shared/voiceFx'
import type { Asset } from '@shared/types'
import { assetAbsPath, assetUrl, binPath } from './paths'
import { getBundle } from './repo'

/**
 * Narrator voice effects rendered once per voice and effect, cached in the project's fx folder. Both the preview
 * (by URL) and the export (by path) use these files, so the effect sounds the same in both.
 */

const relOf = (a: Asset, fxId: string): string => `fx/${a.id}-${fxId}-v${VOICE_FX_VERSION}.wav`

// Two calls for the same file (the editor and an export at once) share one render instead of writing it twice.
const running = new Map<string, Promise<string | null>>()

function ffmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!ffmpegStatic) return reject(new Error('FFmpeg tidak ditemukan di aplikasi'))
    execFile(binPath(ffmpegStatic), ['-hide_banner', '-y', ...args], { windowsHide: true }, (err, _o, stderr) =>
      err ? reject(new Error(`Efek suara gagal: ${String(stderr).trim().split('\n').pop()}`)) : resolve()
    )
  })
}

/**
 * The effect on the narrator's stretches only, with the voice's punchlines passed through (PUNCH_UNDER_FX), or null
 * when the voice has none. Every piece keeps its exact length, so the pieces join back at their own times.
 */
function punchAwareGraph(filter: string, spans: { from: number; to: number }[], durationSec: number | null): string | null {
  const punch = spans.filter((p) => p.to - p.from > 0.01 && p.from >= 0).sort((a, b) => a.from - b.from)
  if (!punch.length) return null
  const fmt = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=mono'
  const pieces: { from: number; to: number | null; punch: boolean }[] = []
  let at = 0
  for (const p of punch) {
    const from = Math.max(at, p.from)
    if (from - at > 0.002) pieces.push({ from: at, to: from, punch: false })
    if (p.to > from) pieces.push({ from, to: p.to, punch: true })
    at = Math.max(at, p.to)
  }
  // The last piece runs to the end of the file, whatever its exact length.
  pieces.push({ from: at, to: durationSec != null && durationSec > at ? durationSec : null, punch: false })
  const graph = [`[0:a]aresample=48000,asplit=${pieces.length}${pieces.map((_, i) => `[p${i}]`).join('')}`]
  pieces.forEach((x, i) => {
    // A filter that resamples can return a piece a few ms short; padded and trimmed back to its own length.
    const exact = x.to == null ? '' : `,apad=whole_dur=${(x.to - x.from).toFixed(4)},atrim=end=${(x.to - x.from).toFixed(4)}`
    graph.push(`[p${i}]atrim=start=${x.from.toFixed(4)}${x.to == null ? '' : `:end=${x.to.toFixed(4)}`},asetpts=PTS-STARTPTS,${x.punch ? PUNCH_UNDER_FX : filter},${fmt}${exact}[q${i}]`)
  })
  graph.push(`${pieces.map((_, i) => `[q${i}]`).join('')}concat=n=${pieces.length}:v=0:a=1[out]`)
  return graph.join(';')
}

/** The project-relative path of `voice` with effect `fxId`, rendering it when missing; null for "natural". */
export async function voiceWithFx(voice: Asset, fxId: string | undefined): Promise<string | null> {
  const fx = getVoiceFx(fxId)
  if (!fx.filter) return null
  const rel = relOf(voice, fx.id)
  const abs = assetAbsPath(voice.projectId, rel)
  if (existsSync(abs) && statSync(abs).size > 0) return rel
  const key = `${voice.id}|${fx.id}`
  if (!running.has(key)) {
    const job = (async () => {
      mkdirSync(dirname(abs), { recursive: true })
      try {
        const source = assetAbsPath(voice.projectId, voice.localPath)
        const graph = punchAwareGraph(fx.filter!, voice.meta.punchSpans ?? [], voice.durationMs ? voice.durationMs / 1000 : null)
        if (graph) await ffmpeg(['-i', source, '-filter_complex', graph, '-map', '[out]', '-ar', '48000', '-ac', '1', abs])
        else await ffmpeg(['-i', source, '-af', fx.filter!, '-ar', '48000', '-ac', '1', abs])
        return rel
      } catch (e) {
        rmSync(abs, { force: true })
        throw e
      }
    })().finally(() => running.delete(key))
    running.set(key, job)
  }
  return running.get(key)!
}

/**
 * Every clip voice of the project with an effect, as URLs for the preview (voice asset id → URL). The editor passes the
 * effect it shows: the project on disk is saved a moment after a click, so reading it here would prepare the effect
 * picked one click earlier.
 */
export async function prepareVoiceFx(projectId: string, fxId?: string): Promise<Record<string, string>> {
  const { project, clips, assets } = getBundle(projectId)
  const fx = fxId ?? project.editor.voiceFx
  const voices = assets.filter((a) => a.kind === 'audio' && clips.some((c) => c.audioAssetId === a.id))
  const out: Record<string, string> = {}
  // A few at a time: each is a short FFmpeg run.
  for (let i = 0; i < voices.length; i += 4) {
    await Promise.all(
      voices.slice(i, i + 4).map(async (v) => {
        const rel = await voiceWithFx(v, fx)
        if (rel) out[v.id] = assetUrl(projectId, rel)
      })
    )
  }
  return out
}
