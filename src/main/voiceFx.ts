import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { getVoiceFx, VOICE_FX_VERSION } from '@shared/voiceFx'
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
        await ffmpeg(['-i', assetAbsPath(voice.projectId, voice.localPath), '-af', fx.filter!, '-ar', '48000', '-ac', '1', abs])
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

/** Every clip voice of the project with the project's effect, as URLs for the preview (voice asset id → URL). */
export async function prepareVoiceFx(projectId: string): Promise<Record<string, string>> {
  const { project, clips, assets } = getBundle(projectId)
  const fx = project.editor.voiceFx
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
