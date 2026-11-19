// yt-dlp fetches a Clipper project's source video from a link (YouTube and the many other sites it knows). It is not
// bundled: sites change often and only a recent yt-dlp keeps working, so the user downloads the current release from
// the project's own GitHub page with one click, and can refresh it the same way when a download starts failing.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import type { YtdlpStatus } from '@shared/clipper'
import { binPath, dataDir } from '../paths'

const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'
const BINARY = process.platform === 'win32' ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp_linux'
const MAX_BYTES = 120 * 1024 * 1024

const toolDir = (): string => join(dataDir(), 'tools', 'yt-dlp')
const exePath = (): string => join(toolDir(), BINARY)
const versionPath = (): string => join(toolDir(), 'version.txt')

let installing: Promise<void> | null = null
let lastError: string | null = null

export function ytdlpStatus(): YtdlpStatus {
  if (installing) return { state: 'downloading', version: null, error: null }
  if (!existsSync(exePath())) return { state: 'missing', version: null, error: lastError }
  let version: string | null = null
  try {
    version = readFileSync(versionPath(), 'utf8').trim().slice(0, 40) || null
  } catch {
    // An older install without the note still works.
  }
  return { state: 'ready', version, error: null }
}

async function install(): Promise<void> {
  // The release publishes the SHA-256 of every file; a download that does not match is never run.
  const sums = await fetch(`${RELEASE}/SHA2-256SUMS`, { signal: AbortSignal.timeout(30_000) })
  if (!sums.ok) throw new Error(`Daftar checksum yt-dlp tidak bisa diambil (HTTP ${sums.status}). Periksa koneksi internet.`)
  const line = (await sums.text()).split(/\r?\n/).find((l) => l.trim().endsWith(` ${BINARY}`))
  const expected = line?.trim().split(/\s+/)[0]?.toLowerCase()
  if (!expected || !/^[0-9a-f]{64}$/.test(expected)) throw new Error('Checksum yt-dlp untuk komputer ini tidak ditemukan.')
  const res = await fetch(`${RELEASE}/${BINARY}`, { signal: AbortSignal.timeout(5 * 60_000) })
  if (!res.ok || !res.body) throw new Error(`yt-dlp tidak bisa diunduh (HTTP ${res.status}). Periksa koneksi internet.`)
  const chunks: Buffer[] = []
  let received = 0
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    received += chunk.length
    if (received > MAX_BYTES) throw new Error('Ukuran unduhan yt-dlp tidak wajar.')
    chunks.push(Buffer.from(chunk))
  }
  const bytes = Buffer.concat(chunks)
  if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('File yt-dlp tidak utuh (checksum tidak cocok). Coba unduh lagi.')
  mkdirSync(toolDir(), { recursive: true })
  const part = `${exePath()}.part`
  try {
    writeFileSync(part, bytes)
    rmSync(exePath(), { force: true })
    renameSync(part, exePath())
  } finally {
    rmSync(part, { force: true })
  }
  if (process.platform !== 'win32') chmodSync(exePath(), 0o755)
  // Asking for its version also proves the file runs here (an antivirus or the wrong build would stop it).
  const version = await new Promise<string | null>((resolve) => {
    execFile(exePath(), ['--version'], { windowsHide: true, timeout: 90_000 }, (error, stdout) => resolve(error ? null : String(stdout).trim().slice(0, 40)))
  })
  if (version === null) {
    rmSync(exePath(), { force: true })
    throw new Error('yt-dlp terunduh tetapi tidak bisa dijalankan di komputer ini (mungkin diblokir antivirus). Unduh videonya sendiri lalu pilih filenya.')
  }
  writeFileSync(versionPath(), version, 'utf8')
}

/** Downloads (or refreshes) yt-dlp; several callers share one download. */
export function installYtdlp(): Promise<YtdlpStatus> {
  installing ??= install()
    .then(() => {
      lastError = null
    })
    .catch((e) => {
      lastError = (e as Error).message
      throw e
    })
    .finally(() => {
      installing = null
    })
  return installing.then(() => ytdlpStatus())
}

function requireExe(): string {
  if (!existsSync(exePath())) throw new Error('yt-dlp belum terpasang. Klik "Pasang yt-dlp" dulu, atau unduh videonya sendiri lalu pilih filenya.')
  return exePath()
}

/** yt-dlp's own last ERROR line, in words the user can act on. */
function failure(stderr: string): Error {
  const line = stderr.split(/\r?\n/).reverse().find((l) => /^ERROR:/.test(l.trim()))?.replace(/^ERROR:\s*/, '').trim() ?? ''
  if (/unsupported url/i.test(line)) return new Error('Link ini tidak didukung. Tempel link halaman videonya (YouTube, Kick, Twitch, dan situs lain yang didukung yt-dlp).')
  if (/private video|sign in|login required|members-only|age-restricted|confirm your age/i.test(line)) return new Error('Video ini privat atau butuh login, jadi tidak bisa diunduh. Unduh sendiri lalu pilih filenya.')
  if (/video unavailable|not available|removed/i.test(line)) return new Error('Video ini tidak tersedia (dihapus atau dibatasi di wilayahmu).')
  if (/getaddrinfo|timed out|connection|network/i.test(line)) return new Error('Koneksi internet terputus saat mengambil video. Coba lagi.')
  return new Error(line ? `yt-dlp gagal: ${line.slice(0, 240)}. Kalau situsnya baru berubah, perbarui yt-dlp lalu coba lagi.` : 'yt-dlp gagal mengambil video. Perbarui yt-dlp lalu coba lagi.')
}

export interface VideoInfo {
  title: string
  durationSec: number
  /** The spoken language as the site states it, or null. */
  language: string | null
  /** Languages with automatic captions, and those with captions someone typed. */
  autoSubs: string[]
  subs: string[]
}

/** A link is passed after "--", so nothing in it can be read as an option. */
function assertLink(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    throw new Error('Tempel link video yang lengkap, diawali https://')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Tempel link video yang lengkap, diawali https://')
  return parsed.toString()
}

export function videoInfo(url: string, signal: AbortSignal): Promise<VideoInfo> {
  const link = assertLink(url)
  return new Promise((resolve, reject) => {
    execFile(requireExe(), ['-J', '--no-playlist', '--no-warnings', '--', link], { windowsHide: true, maxBuffer: 128 * 1024 * 1024, timeout: 120_000, signal }, (error, stdout, stderr) => {
      if (signal.aborted) return reject(new Error('Dibatalkan'))
      if (error) return reject(failure(String(stderr)))
      try {
        const j = JSON.parse(String(stdout)) as { title?: unknown; duration?: unknown; language?: unknown; automatic_captions?: unknown; subtitles?: unknown }
        const keys = (v: unknown): string[] => (v && typeof v === 'object' ? Object.keys(v as object) : [])
        resolve({
          title: typeof j.title === 'string' ? j.title.slice(0, 200) : '',
          durationSec: typeof j.duration === 'number' && Number.isFinite(j.duration) ? j.duration : 0,
          language: typeof j.language === 'string' && j.language ? j.language : null,
          autoSubs: keys(j.automatic_captions),
          subs: keys(j.subtitles).filter((k) => k !== 'live_chat')
        })
      } catch {
        reject(new Error('Keterangan video dari yt-dlp tidak terbaca. Perbarui yt-dlp lalu coba lagi.'))
      }
    })
  })
}

/**
 * Downloads the video into `dir` as source.mp4 (H.264 and AAC when the site has them, so the preview plays it as it
 * is; another container when the site offers nothing to merge), with the captions of `subLang` as json3 beside it
 * when asked. Returns the video's path and the caption file.
 */
export function downloadVideo(url: string, dir: string, height: 720 | 1080, subLang: string | null, signal: AbortSignal, report: (fraction: number) => void): Promise<{ file: string; subtitle: string | null }> {
  const link = assertLink(url)
  const exe = requireExe()
  if (!ffmpegStatic) throw new Error('FFmpeg tidak ditemukan di aplikasi.')
  mkdirSync(dir, { recursive: true })
  const args = [
    '--no-playlist', '--no-warnings', '--color', 'never', '--newline', '--progress',
    '--progress-template', 'download:PROG %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s',
    '-f', 'bv*+ba/b', '-S', `res:${height},vcodec:h264,acodec:aac`,
    '--merge-output-format', 'mp4',
    '--ffmpeg-location', binPath(ffmpegStatic),
    '-o', join(dir, 'source.%(ext)s'),
    ...(subLang ? ['--write-subs', '--write-auto-subs', '--sub-langs', subLang, '--sub-format', 'json3'] : []),
    '--', link
  ]
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error('Dibatalkan'))
    const p = spawn(exe, args, { windowsHide: true })
    // The Windows build unpacks itself and runs as a child of its own launcher, so the whole tree is stopped;
    // killing only the launcher would leave the download running and its files locked.
    const onAbort = (): void => {
      if (process.platform === 'win32' && p.pid) execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => undefined)
      else p.kill('SIGKILL')
    }
    signal.addEventListener('abort', onAbort, { once: true })
    let stderr = ''
    let rest = ''
    // Picture and sound usually come as two files; a byte count that starts over means the next one began.
    let stage = 0
    let last = 0
    p.stdout.on('data', (d: Buffer) => {
      const lines = (rest + d.toString()).split(/\r?\n/)
      rest = lines.pop() ?? ''
      for (const l of lines) {
        const m = /^PROG (\S+) (\S+) (\S+)/.exec(l.trim())
        if (!m) continue
        const done = Number(m[1])
        const total = Number(m[2]) || Number(m[3])
        if (!Number.isFinite(done) || !(total > 0)) continue
        if (done < last * 0.5) stage++
        last = done
        report(Math.min(0.99, (Math.min(stage, 1) + Math.min(1, done / total)) / 2))
      }
    })
    p.stderr.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-8000)
    })
    p.on('error', () => reject(new Error('yt-dlp tidak bisa dijalankan. Pasang ulang yt-dlp lalu coba lagi.')))
    p.on('close', () => {
      signal.removeEventListener('abort', onAbort)
      if (signal.aborted) return reject(new Error('Dibatalkan'))
      // Picture and sound merge into source.mp4; a site that only has one ready-made file may hand over another
      // container, which the import then converts if the preview cannot play it.
      // A finished video counts even when yt-dlp ends with an error, as it does when only the captions failed.
      const files = readdirSync(dir)
      const finished = !files.some((f) => /\.(part|ytdl)$/.test(f))
      const video = finished ? (files.find((f) => f === 'source.mp4') ?? files.find((f) => /^source\.(mkv|webm|mov|m4v|flv|avi)$/.test(f))) : undefined
      if (!video) return reject(failure(stderr))
      const subtitle = files.find((f) => /^source\..+\.json3$/.test(f))
      resolve({ file: join(dir, video), subtitle: subtitle ? join(dir, subtitle) : null })
    })
  })
}
