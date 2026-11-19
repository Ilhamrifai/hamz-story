import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { EDITORIAL_FONTS } from '@shared/editorial'
import { binPath, fontsDir } from '../paths'

export interface RenderFont { family: string; weight: string; data: string }

/** Bundled font files, handed to the sandbox as data because it has no file or network access. */
export function renderFonts(list: readonly { family: string; weight: string; file: string }[]): RenderFont[] {
  return list.map((f) => ({ family: f.family, weight: f.weight, data: readFileSync(join(fontsDir(), f.file)).toString('base64') }))
}

export function editorialFonts(): RenderFont[] {
  return renderFonts(EDITORIAL_FONTS)
}

// A held closing pose is intended, so only a longer freeze is worth pointing out.
const LONG_FREEZE_SEC = 3

/**
 * Measures the encoded file rather than trusting the render loop. A wrong frame count throws because voice and motion
 * were timed against it; black or frozen stretches may be deliberate, so they come back as notes for the user to check.
 */
export async function inspectEditorialVideo(path: string, expectedFrames: number, signal: AbortSignal, fps = 30): Promise<{ frames: number; notes: string[] }> {
  if (!ffmpegStatic) throw new Error('FFmpeg tidak ditemukan di aplikasi.')
  signal.throwIfAborted()
  const log = await new Promise<string>((resolve, reject) => {
    const child = spawn(binPath(ffmpegStatic!), ['-hide_banner', '-i', path, '-vf', 'blackdetect=d=0.1:pix_th=0.05,freezedetect=n=-60dB:d=1.5', '-an', '-f', 'null', '-'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let output = ''
    child.stderr.on('data', (bytes: Buffer) => { output = (output + bytes.toString()).slice(-200_000) })
    const stop = (): void => { child.kill('SIGKILL') }
    signal.addEventListener('abort', stop, { once: true })
    child.once('error', () => reject(new Error('FFmpeg gagal memeriksa animasi.')))
    child.once('close', (status) => {
      signal.removeEventListener('abort', stop)
      if (status === 0) resolve(output)
      else reject(new Error(signal.aborted ? 'Pembuatan animasi dibatalkan.' : 'FFmpeg gagal memeriksa animasi.'))
    })
  })
  const counts = [...log.matchAll(/frame=\s*(\d+)/g)]
  const frames = counts.length ? Number(counts[counts.length - 1][1]) : 0
  if (frames !== expectedFrames) throw new Error(`Hasil render berisi ${frames} frame, seharusnya ${expectedFrames}. Video tidak dipasang; coba buat ulang.`)
  const seconds = (value: string): string => Number(value).toLocaleString('id-ID', { maximumFractionDigits: 1 })
  const notes: string[] = []
  for (const m of log.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)) notes.push(`Layar hitam di detik ${seconds(m[1])}–${seconds(m[2])}`)
  const starts = [...log.matchAll(/freeze_start: ([\d.]+)/g)]
  const durations = [...log.matchAll(/freeze_duration: ([\d.]+)/g)]
  durations.forEach((m, i) => {
    if (Number(m[1]) >= LONG_FREEZE_SEC) notes.push(`Gerak berhenti ${seconds(m[1])} detik mulai detik ${seconds(starts[i]?.[1] ?? '0')}`)
  })
  // A freeze reaching the end of the file is logged with a start but no duration.
  if (starts.length > durations.length) {
    const from = Number(starts[starts.length - 1][1])
    if (expectedFrames / fps - from >= LONG_FREEZE_SEC) notes.push(`Gerak berhenti dari detik ${seconds(String(from))} sampai akhir`)
  }
  return { frames, notes }
}

const EMPTY_GRID = 96
const EMPTY_CELL = 12

/**
 * How empty a rendered animation looks: the share of the picture (0 to 1) that is one flat colour or a plain gradient,
 * taken from the emptier frames of eight spread through the video (the hadith card fills part of the frame only
 * while it is quoted, so the median would hide an empty stretch around it). Each frame is shrunk to a small grey picture and split into
 * an 8 by 8 grid; a cell counts as empty when neighbouring pixels barely differ. Models sometimes return a full-length
 * animation that is a background with one small object, which no error check catches.
 */
export async function frameEmptiness(path: string, durationSec: number, signal: AbortSignal): Promise<number> {
  if (!ffmpegStatic) throw new Error('FFmpeg tidak ditemukan di aplikasi.')
  signal.throwIfAborted()
  const size = EMPTY_GRID * EMPTY_GRID
  const bytes = await new Promise<Buffer>((resolve, reject) => {
    const child = spawn(binPath(ffmpegStatic!), ['-hide_banner', '-v', 'error', '-i', path, '-vf', `fps=${(8 / Math.max(1, durationSec)).toFixed(4)},scale=${EMPTY_GRID}:${EMPTY_GRID}:flags=area,format=gray`, '-frames:v', '8', '-f', 'rawvideo', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    const chunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
    const stop = (): void => { child.kill('SIGKILL') }
    signal.addEventListener('abort', stop, { once: true })
    child.once('error', () => reject(new Error('FFmpeg gagal memeriksa animasi.')))
    child.once('close', () => { signal.removeEventListener('abort', stop); resolve(Buffer.concat(chunks)) })
  })
  signal.throwIfAborted()
  const shares: number[] = []
  for (let f = 0; (f + 1) * size <= bytes.length; f++) {
    const at = (x: number, y: number): number => bytes[f * size + y * EMPTY_GRID + x]
    let empty = 0, cells = 0
    for (let cy = 0; cy < EMPTY_GRID; cy += EMPTY_CELL) for (let cx = 0; cx < EMPTY_GRID; cx += EMPTY_CELL) {
      let sum = 0, n = 0
      for (let y = cy; y < cy + EMPTY_CELL - 1; y++) for (let x = cx; x < cx + EMPTY_CELL - 1; x++) { sum += Math.abs(at(x, y) - at(x + 1, y)) + Math.abs(at(x, y) - at(x, y + 1)); n++ }
      cells++
      // A smooth gradient changes well under one grey level per pixel at this size; drawn things change by several.
      if (sum / n < 1.5) empty++
    }
    shares.push(empty / cells)
  }
  if (!shares.length) return 0
  shares.sort((a, b) => a - b)
  return shares[Math.floor(shares.length * 0.7)]
}
