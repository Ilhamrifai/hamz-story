// A long video the user brings in (a gameplay recording, a Clipper source) must play in the preview as it is. Chromium
// plays H.264, VP8/9 and AV1 in MP4, MOV or WebM; anything else (OBS's MKV, an old WMV, H.265) is converted once.
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, extname } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { assetAbsPath, binPath } from '../paths'
import { probeDurationMs, probeSize } from './audio'

const PLAYABLE_CONTAINERS = ['mp4', 'mov', 'm4v', 'webm']
const PLAYABLE_CODECS = ['h264', 'vp8', 'vp9', 'av1']

export interface AdoptedVideo {
  /** Path inside the project folder. */
  rel: string
  hasAudio: boolean
  durationMs: number
  width: number
  height: number
}

function ffmpeg(args: string[], timeout: number, label: string, signal?: AbortSignal): Promise<string> {
  if (!ffmpegStatic) return Promise.reject(new Error('FFmpeg tidak ditemukan di aplikasi.'))
  return new Promise((resolve, reject) => {
    execFile(binPath(ffmpegStatic!), ['-hide_banner', '-nostdin', ...args], { windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024, signal }, (error, _stdout, stderr) => {
      if (signal?.aborted) reject(new Error('Dibatalkan'))
      // `-i` alone exits with an error by design; its stream list is still in stderr.
      else if (error && !args.includes('-f') && !/Stream #/.test(String(stderr))) reject(new Error(`${label} tidak bisa dibaca. Coba simpan ulang sebagai MP4.`))
      else if (error && args.includes('-f')) reject(new Error(`${label} gagal diubah ke MP4. Coba simpan ulang sebagai MP4.`))
      else resolve(String(stderr))
    })
  })
}

/** The soundtrack of a project video as a WAV at `outRel`; its length in ms, or null when it cannot be taken out. */
export async function extractSoundtrack(projectId: string, videoRel: string, outRel: string): Promise<number | null> {
  const out = assetAbsPath(projectId, outRel)
  mkdirSync(dirname(out), { recursive: true })
  try {
    await ffmpeg(['-y', '-i', assetAbsPath(projectId, videoRel), '-map', '0:a:0', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', '-f', 'wav', out], 10 * 60 * 1000, 'Suara video')
    return (await probeDurationMs(out)) || null
  } catch {
    rmSync(out, { force: true })
    return null
  }
}

/**
 * Puts the video at `path` into the project's `folder`: as it is when the preview can play it (moved instead of
 * copied with `move`, for a file the app itself just downloaded), otherwise converted to H.264 MP4 at 1080p or less.
 * `label` names the file in error messages, e.g. "Video gameplay".
 */
export async function adoptVideo(projectId: string, path: string, folder: string, label: string, opts: { move?: boolean; signal?: AbortSignal } = {}): Promise<AdoptedVideo> {
  const ext = extname(path).slice(1).toLowerCase()
  const info = await ffmpeg(['-i', path], 60_000, label, opts.signal)
  const codec = /Stream #[^\n]*Video: (\w+)/.exec(info)?.[1]?.toLowerCase() ?? ''
  if (!codec) throw new Error('File ini tidak berisi video.')
  const hasAudio = /Stream #[^\n]*Audio:/.test(info)
  const playable = PLAYABLE_CONTAINERS.includes(ext) && PLAYABLE_CODECS.includes(codec)
  const rel = `${folder}/${randomUUID()}.${playable ? ext : 'mp4'}`
  const out = assetAbsPath(projectId, rel)
  mkdirSync(dirname(out), { recursive: true })
  if (playable && opts.move) {
    try {
      renameSync(path, out)
    } catch {
      // Another drive: a rename cannot cross it.
      copyFileSync(path, out)
      rmSync(path, { force: true })
    }
  } else if (playable) copyFileSync(path, out)
  else {
    const part = `${out}.part.mp4`
    try {
      await ffmpeg(['-y', '-i', path, '-map', '0:v:0', ...(hasAudio ? ['-map', '0:a:0'] : []), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
        '-vf', "scale='min(1920,iw)':-2", ...(hasAudio ? ['-c:a', 'aac', '-b:a', '160k'] : []), '-movflags', '+faststart', '-f', 'mp4', part], 3 * 60 * 60 * 1000, label, opts.signal)
      renameSync(part, out)
    } catch (e) {
      rmSync(part, { force: true })
      throw e
    }
  }
  const [durationMs, size] = await Promise.all([probeDurationMs(out).catch(() => 0), probeSize(out)])
  if (!durationMs || !size) {
    rmSync(out, { force: true })
    throw new Error(`${label} tidak terbaca setelah disalin. Coba simpan ulang sebagai MP4.`)
  }
  return { rel, hasAudio, durationMs, width: size.width, height: size.height }
}
