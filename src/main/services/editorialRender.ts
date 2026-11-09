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
export async function inspectEditorialVideo(path: string, expectedFrames: number, signal: AbortSignal): Promise<{ frames: number; notes: string[] }> {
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
    if (expectedFrames / 30 - from >= LONG_FREEZE_SEC) notes.push(`Gerak berhenti dari detik ${seconds(String(from))} sampai akhir`)
  }
  return { frames, notes }
}
