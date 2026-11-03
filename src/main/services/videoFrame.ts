import { execFile } from 'node:child_process'
import { statSync } from 'node:fs'
import ffmpegStatic from 'ffmpeg-static'
import { binPath } from '../paths'

const pending = new Map<string, Promise<string>>()
const cache = new Map<string, string>()
const waiting: (() => void)[] = []
let running = 0
let cachedSize = 0

/** Decode actual pixels, rather than a small animation poster, so saved thumbnails stay sharp. */
export function videoFrameDataUrl(path: string): Promise<string> {
  const stat = statSync(path)
  const key = `${path}:${stat.size}:${stat.mtimeMs}`
  const cached = cache.get(key)
  if (cached) return Promise.resolve(cached)
  const existing = pending.get(key)
  if (existing) return existing
  const task = (async () => {
    // Long storyboards must not launch one FFmpeg process per picture at once.
    if (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve))
    else running++
    try {
      if (!ffmpegStatic) throw new Error('FFmpeg tidak ditemukan di aplikasi.')
      const ffmpeg = binPath(ffmpegStatic)
      const url = await new Promise<string>((resolve, reject) => {
        execFile(ffmpeg, [
          '-nostdin', '-v', 'error', '-threads', '1', '-i', path, '-map', '0:v:0', '-frames:v', '1',
          '-vf', "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease", '-threads', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1'
        ], { windowsHide: true, encoding: null, timeout: 20_000, maxBuffer: 20 * 1024 * 1024 }, (error, bytes) => {
          if (error || !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
            reject(new Error('Frame video tidak bisa dibaca untuk thumbnail. Pilih klip lain atau impor gambar.'))
          else resolve(`data:image/png;base64,${bytes.toString('base64')}`)
        })
      })
      cache.set(key, url)
      cachedSize += url.length
      while (cachedSize > 24 * 1024 * 1024 && cache.size) {
        const oldest = cache.keys().next().value!
        cachedSize -= cache.get(oldest)!.length
        cache.delete(oldest)
      }
      return url
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  })().finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}
