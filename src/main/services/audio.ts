import { execFile } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'
import { binPath } from '../paths'

export function pcmToWav(pcm: Buffer, sampleRate = 24000, channels = 1, bits = 16): Buffer {
  const blockAlign = (channels * bits) / 8
  const byteRate = sampleRate * blockAlign
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + pcm.length, 4)
  h.write('WAVE', 8)
  h.write('fmt ', 12)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20)
  h.writeUInt16LE(channels, 22)
  h.writeUInt32LE(sampleRate, 24)
  h.writeUInt32LE(byteRate, 28)
  h.writeUInt16LE(blockAlign, 32)
  h.writeUInt16LE(bits, 34)
  h.write('data', 36)
  h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

export function isWav(bytes: Buffer): boolean {
  return bytes.length > 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WAVE'
}

interface MediaInfo {
  durationMs: number | null
  width: number | null
  height: number | null
}

/** Reads duration and frame size from `ffmpeg -i`, which prints stream info and exits without an output file. */
function probe(absPath: string): Promise<MediaInfo> {
  return new Promise((resolve, reject) => {
    const launchError = (error: unknown): Error => {
      const code = (error as NodeJS.ErrnoException).code
      return new Error(code === 'EFTYPE' || code === 'ENOEXEC' || code === 'ENOENT'
        ? 'FFmpeg tidak bisa dijalankan. File aplikasinya hilang atau rusak; pasang ulang Bang Story lalu coba lagi.'
        : 'FFmpeg gagal dijalankan untuk membaca media.')
    }
    try {
      execFile(binPath(ffmpegStatic!), ['-hide_banner', '-i', absPath], { windowsHide: true }, (err, _stdout, stderr) => {
        // FFmpeg exits with code 1 when probing without an output; only launch failures are fatal here.
        if (err && typeof err.code === 'string') {
          reject(launchError(err))
          return
        }
        const text = String(stderr)
        const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text)
        const size = /Stream #\d+:\d+.*?: Video:.*?,\s*(\d{2,5})x(\d{2,5})/.exec(text)
        resolve({
          durationMs: d ? Math.round((+d[1] * 3600 + +d[2] * 60 + +d[3]) * 1000) : null,
          width: size ? +size[1] : null,
          height: size ? +size[2] : null
        })
      })
    } catch (error) {
      reject(launchError(error))
    }
  })
}

export async function probeDurationMs(absPath: string): Promise<number> {
  const info = await probe(absPath)
  if (info.durationMs == null) throw new Error('Durasi media tidak terbaca')
  return info.durationMs
}

export async function probeSize(absPath: string): Promise<{ width: number; height: number } | null> {
  const info = await probe(absPath)
  return info.width && info.height ? { width: info.width, height: info.height } : null
}

/**
 * Speeds a voice file up without changing its pitch (FFmpeg atempo) and writes a WAV. The narration is sped up
 * before it is cut and timed, so the preview and the export play the same file and captions follow the new timing.
 */
export function speedUp(src: string, pace: number, dst: string, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = execFile(
      binPath(ffmpegStatic!),
      ['-hide_banner', '-nostats', '-y', '-i', src, '-filter:a', `atempo=${pace}`, '-c:a', 'pcm_s16le', dst],
      { windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (err, _out, stderr) => {
        if (signal?.aborted) return reject(new Error('Dibatalkan'))
        if (err) return reject(new Error(`FFmpeg gagal mempercepat suara: ${String(stderr).split('\n').slice(-3).join(' ').trim()}`))
        resolve()
      }
    )
    signal?.addEventListener('abort', () => p.kill('SIGKILL'), { once: true })
  })
}
