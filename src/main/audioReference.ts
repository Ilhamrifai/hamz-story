// Listens to a reference video's soundtrack (shared/audioReference.ts). The loudness is measured here for free; the
// listening needs a model that takes audio, so it always goes to Gemini, whatever the user picked for writing.
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { app } from 'electron'
import ffmpegStatic from 'ffmpeg-static'
import { AUDIO_REFERENCE_MAX_SEC, audioReferenceRules, audioReferenceSchema, readAudioReference, type AudioMeasure, type AudioReference } from '@shared/audioReference'
import { binPath } from './paths'
import { getProject } from './repo'
import { getSettings } from './settings'
import { probeDurationMs } from './services/audio'
import * as gemini from './services/gemini'

export const AUDIO_REFERENCE_EXTENSIONS = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac']
const MAX_BYTES = 1024 * 1024 * 1024
// Four listening attempts of up to 100 s each (services/gemini listenJson) plus the measuring before them.
const TIMEOUT_MS = 8 * 60 * 1000

function ffmpeg(args: string[], signal: AbortSignal): Promise<{ stdout: Buffer; stderr: string }> {
  if (!ffmpegStatic) return Promise.reject(new Error('FFmpeg tidak ditemukan di aplikasi.'))
  return new Promise((resolve, reject) => {
    execFile(binPath(ffmpegStatic!), ['-hide_banner', '-nostdin', ...args], { windowsHide: true, encoding: null, signal, timeout: 120_000, maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (signal.aborted) reject(new Error('Analisis audio dibatalkan.'))
      else if (error) reject(new Error(/does not contain any stream|matches no streams/i.test(String(stderr)) ? 'File ini tidak punya suara.' : 'Suara file ini tidak bisa dibaca. Simpan ulang sebagai MP4 atau MP3.'))
      else resolve({ stdout, stderr: String(stderr) })
    })
  })
}

/** EBU R128 summary: how loud the mix is and how much it was compressed, measured, not guessed. */
async function measure(path: string, seconds: number, signal: AbortSignal): Promise<AudioMeasure> {
  const { stderr } = await ffmpeg(['-t', String(seconds), '-i', path, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], signal)
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'))
  const value = (re: RegExp): number | null => { const m = re.exec(summary); const n = m ? Number(m[1]) : NaN; return Number.isFinite(n) ? Math.round(n * 10) / 10 : null }
  return { lufs: value(/I:\s+(-?[\d.]+) LUFS/), lra: value(/LRA:\s+(-?[\d.]+) LU/), truePeak: value(/Peak:\s+(-?[\d.]+) dBFS/) }
}

const running = new Map<string, Promise<AudioReference>>()

/** One request to Gemini per call; the path comes only from the native file picker in ipc.ts. */
export function analyzeAudioReference(projectId: string, path: string): Promise<AudioReference> {
  const existing = running.get(projectId)
  if (existing) return existing
  const task = (async (): Promise<AudioReference> => {
    getProject(projectId)
    const ext = extname(path).slice(1).toLowerCase()
    const stat = statSync(path)
    if (!AUDIO_REFERENCE_EXTENSIONS.includes(ext) || !stat.isFile() || stat.size <= 0 || stat.size > MAX_BYTES) throw new Error('Pilih video atau file audio hingga 1 GB.')
    const durationMs = await probeDurationMs(path)
    if (!durationMs) throw new Error('Durasi file ini tidak terbaca. Simpan ulang sebagai MP4 atau MP3.')
    const seconds = Math.min(AUDIO_REFERENCE_MAX_SEC, Math.ceil(durationMs / 1000))
    const signal = AbortSignal.timeout(TIMEOUT_MS)
    const measured = await measure(path, seconds, signal)
    // Mono 22 kHz at 48 kbps keeps speech, music and effects audible to the model in about 1 MB for three minutes.
    const { stdout: mp3 } = await ffmpeg(['-v', 'error', '-t', String(seconds), '-i', path, '-map', '0:a:0', '-ac', '1', '-ar', '22050', '-b:a', '48k', '-f', 'mp3', 'pipe:1'], signal)
    if (mp3.length < 1000) throw new Error('File ini tidak punya suara yang bisa dianalisis.')
    const model = getSettings().llmModels.gemini?.trim() || 'gemini-3.8-flash'
    const answer = await gemini.listenJson(model, audioReferenceRules(), JSON.stringify({
      file: basename(path), durationSeconds: Math.round(durationMs / 100) / 10, analyzedSeconds: seconds,
      measuredLoudness: { integratedLufs: measured.lufs, loudnessRangeLu: measured.lra, truePeakDbfs: measured.truePeak },
      note: 'Measured values are exact; use them for the mixing judgement (about -14 LUFS is a typical loud short-video mix, a loudness range under 6 LU means strong compression).'
    }), audioReferenceSchema(), { mimeType: 'audio/mp3', data: mp3.toString('base64') }, signal,
    // Development builds can point at a local stand-in (STUDIO_GEMINI_URL) with a short attempt limit (STUDIO_LISTEN_MS).
    app.isPackaged ? {} : { baseUrl: process.env.STUDIO_GEMINI_URL || undefined, attemptMs: Number(process.env.STUDIO_LISTEN_MS) || undefined })
    // The model that actually answered, which may be a spare one when the chosen model was overloaded.
    return readAudioReference(answer.value, { id: randomUUID(), at: Date.now(), model: answer.model, source: { name: basename(path), durationMs, analyzedSec: seconds }, measured })
  })().finally(() => running.delete(projectId))
  running.set(projectId, task)
  return task
}
