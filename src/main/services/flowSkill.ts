import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'
import { app } from 'electron'
import { FLOW_SKILL_IMAGE_MODELS, FLOW_SKILL_MODELS, gflowDuration } from '@shared/gflow'
import type { AspectRatio, GflowStatus } from '@shared/types'
import manifest from '../../../resources/flow-skill/manifest.json'
import { dataDir } from '../paths'
import { getSettings } from '../settings'
import { probeDurationMs, probeSize } from './audio'

const MESSAGES: Record<string, string> = {
  dependencies: 'Runtime Flow belum siap. Klik Siapkan runtime untuk memasang dependensi yang versinya sudah dikunci.',
  signed_out: 'Profil ini belum login. Klik Login Google dan masuk lewat Chrome.',
  project_unavailable: 'Flow belum berhasil membuka proyek dari beranda. Generasi belum dikirim. Buka Flow dan periksa tampilan atau popup yang muncul.',
  agent_mode: 'Flow masih memakai mode agen. Generasi belum dikirim karena model dan harga satu generasi belum bisa dipastikan. Gunakan Video manual sementara.',
  upload_consent: 'Flow minta kamu menyetujui hak pakai gambar, dan ini cukup sekali. Buka Pengaturan › Video AI › Google Flow, klik Buka Flow, unggah satu gambar di proyek mana saja, klik setuju, tutup jendelanya, lalu coba lagi. Video belum dikirim, jadi kredit aman.',
  setting_unavailable: 'Durasi atau resolusi yang diminta tidak tersedia di Flow. Generasi belum dikirim. Periksa setelan model di Pengaturan.',
  price_limit: 'Harga generasi melebihi batas kredit kamu. Pilih model yang lebih hemat atau ubah batas di Pengaturan.',
  price_unknown: 'Harga kredit Flow tidak terbaca. Generasi dihentikan sebelum dikirim. Periksa tampilan Flow lewat Buka Flow.',
  profile_busy: 'Profil Chrome ini sedang dipakai. Tutup jendela Flow lalu coba lagi.',
  chrome_missing: 'Google Chrome belum ditemukan. Pasang Chrome terlebih dahulu.',
  quota: 'Batas penggunaan model Flow tercapai. Tunggu sampai pulih atau pilih model lain.',
  unusual_activity: 'Flow menolak pembuatan ini karena mendeteksi aktivitas tidak biasa. Jangan langsung mencoba lagi: tunggu dulu, matikan ekstensi browser yang mengubah halaman, lalu coba satu video.',
  credits_unknown: 'Saldo Flow tidak terbaca. Periksa login dan popup sambutan lewat Buka Flow.',
  timeout: 'Flow terlalu lama merespons. Periksa hasil di Buka Flow sebelum mencoba lagi agar kredit tidak terpakai dua kali.',
  flow_changed: 'Flow gagal atau tampilannya berubah. Periksa Buka Flow; hasil mungkin sudah dibuat. Kamu juga bisa memakai Video manual.'
}

let busy = false
let backgroundError: string | null = null
const bundleDir = (): string => app.isPackaged ? join(process.resourcesPath, 'flow-skill') : join(app.getAppPath(), 'resources', 'flow-skill')
const runtimeDir = (): string => join(dataDir(), 'tools', 'flow-skill', 'runtime')
const runtimePython = (): string => join(runtimeDir(), process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')

function verifyBundle(): void {
  const checkTree = (relative: string): void => {
    for (const item of readdirSync(join(bundleDir(), relative), { withFileTypes: true })) {
      const name = relative ? `${relative}/${item.name}` : item.name
      if (item.isSymbolicLink()) throw new Error('Folder runtime Flow berisi tautan yang tidak diizinkan.')
      if (item.isDirectory()) checkTree(name)
      else if (/\.(py|pyc|pyd|pth)$/i.test(item.name) && !(name in manifest.files))
        throw new Error('Ada kode tambahan yang belum diaudit di folder runtime Flow. Pasang ulang Bang Story.')
    }
  }
  checkTree('')
  for (const [file, expected] of Object.entries(manifest.files)) {
    const path = join(bundleDir(), file)
    if (!existsSync(path) || createHash('sha256').update(readFileSync(path)).digest('hex') !== expected)
      throw new Error('Kode runtime Flow berubah atau rusak. Pasang ulang Bang Story sebelum melanjutkan.')
  }
}

function profileHome(): string {
  const profile = getSettings().gflowProfile
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(profile)) throw new Error('Nama profil harus 1–40 huruf, angka, tanda minus, atau garis bawah.')
  return join(dataDir(), 'tools', 'flow-skill', 'profiles', profile)
}

function pythonPath(): string | null {
  const custom = getSettings().gflowPython.trim()
  const path = custom || runtimePython()
  return existsSync(path) ? path : null
}

/** Explicit environment: API keys, proxy credentials, dotenv and Python/Flow overrides are not inherited. */
function environment(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  const allowed = ['PATH', 'SystemRoot', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'USERPROFILE', 'HOME', 'LOCALAPPDATA', 'APPDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)']
  for (const [key, value] of Object.entries(process.env)) if (allowed.some((name) => name.toLowerCase() === key.toLowerCase())) env[key] = value
  env.BANG_STORY_FLOW_HOME = home
  return env
}

interface ToolResult { code: number; stdout: string }

function execute(exe: string, args: string[], env: NodeJS.ProcessEnv, input = '', timeout = 180_000, signal?: AbortSignal): Promise<ToolResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('Dibatalkan')); return }
    let stopped: 'cancel' | 'timeout' | undefined
    const child = execFile(exe, args, { env, cwd: bundleDir(), windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      if (stopped) { reject(new Error(stopped === 'cancel' ? 'Dibatalkan' : MESSAGES.timeout)); return }
      if (err && typeof err.code !== 'number') { reject(new Error('Python atau runtime Flow tidak bisa dijalankan. Periksa instalasinya.')); return }
      resolve({ code: typeof err?.code === 'number' ? err.code : 0, stdout: String(stdout) })
    })
    const stop = (reason: 'cancel' | 'timeout'): void => {
      stopped = reason
      // Python owns Playwright and Chrome children; stopping just Python leaves a locked profile behind.
      if (process.platform === 'win32' && child.pid) {
        execFile(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => child.kill())
      } else child.kill()
    }
    const cancel = (): void => stop('cancel')
    const timer = setTimeout(() => stop('timeout'), timeout)
    signal?.addEventListener('abort', cancel, { once: true })
    child.stdin?.on('error', () => { /* Early dependency failures can close stdin before input is delivered. */ })
    child.stdin?.end(input, 'utf8')
  })
}

interface BridgeResult { ok: boolean; error?: string; credits?: number; stage?: string; reason?: string; api?: string }

async function bridge(python: string, request: Record<string, unknown>, timeout?: number, signal?: AbortSignal): Promise<BridgeResult> {
  verifyBundle()
  const r = await execute(python, ['-I', '-B', '-X', 'utf8', join(bundleDir(), 'bridge.py')], environment(profileHome()), JSON.stringify(request), timeout, signal)
  try {
    const value = JSON.parse(r.stdout.trim())
    if (typeof value.ok !== 'boolean' || (r.code !== 0 && value.ok)) throw new Error()
    return value
  } catch { throw new Error('Runtime Flow mengirim jawaban yang tidak valid. Periksa instalasinya.') }
}

function message(code: string | undefined): string { return MESSAGES[code ?? ''] ?? MESSAGES.flow_changed }

const STAGES: Record<string, string> = {
  setup: 'membuka Chrome', project: 'membuka proyek', composer: 'menyiapkan kolom prompt', submit: 'mengirim prompt',
  wait: 'menunggu hasil', download_api: 'mengunduh lewat API', download_browser: 'mengunduh lewat menu Flow', save: 'menyimpan file'
}
// Past these stages Flow has already made (and charged for) the result; only bringing it home failed.
const MADE = new Set(['download_api', 'download_browser', 'save'])

/** The stage and reason code name where a run broke, so the next fix targets the right step instead of guessing. */
function failure(r: BridgeResult, kind: 'video' | 'image'): string {
  const stage = r.stage && Object.hasOwn(STAGES, r.stage) ? r.stage : null
  if (!stage) return message(r.error)
  const reason = r.reason && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(r.reason) ? `, kode: ${r.reason}` : ''
  const detail = ` (tahap: ${STAGES[stage]}${reason}${r.api === 'fallback' ? ', API dilewati' : ''})`
  if (!MADE.has(stage)) return message(r.error) + detail
  return kind === 'video'
    ? `Video sudah jadi di Flow tapi gagal diunduh ke Bang Story. Jangan buat ulang supaya kredit tidak terpakai dua kali: klik Buka Flow, unduh videonya (⋮ › Descargar › 720p), lalu impor lewat Storyboard › Video manual › Impor video sekaligus.${detail}`
    : `Gambar sudah jadi di Flow tapi gagal diunduh ke Bang Story. Jangan buat ulang supaya kredit tidak terpakai dua kali: klik Buka Flow, unduh gambarnya, lalu pasang ke klipnya.${detail}`
}

async function exclusive<T>(work: () => Promise<T>): Promise<T> {
  if (busy) throw new Error('Google Flow sedang dipakai. Tunggu prosesnya selesai atau tutup jendela Flow.')
  busy = true
  try { return await work() } finally { busy = false }
}

export async function skillStatus(): Promise<GflowStatus> {
  if (busy) return { state: 'busy', message: 'Flow sedang dipakai. Selesaikan login atau tutup jendela Flow sebelum cek ulang.' }
  return exclusive(async () => {
    const python = pythonPath()
    if (!python) return { state: 'missing', message: MESSAGES.dependencies }
    const check = await bridge(python, { command: 'doctor' })
    if (!check.ok) return { state: 'missing', message: message(check.error), path: python }
    if (backgroundError) {
      const error = backgroundError
      backgroundError = null
      return { state: 'signedOut', message: error, path: python }
    }
    const r = await bridge(python, { command: 'status' })
    return r.ok && Number.isFinite(r.credits)
      ? { state: 'ready', message: 'Terhubung', path: python, credits: r.credits }
      : { state: 'signedOut', message: message(r.error), path: python }
  })
}

export async function openSkill(command: 'login' | 'open'): Promise<void> {
  if (busy) throw new Error('Flow sedang dipakai. Selesaikan proses sebelumnya dulu.')
  const python = pythonPath()
  if (!python) throw new Error(MESSAGES.dependencies)
  verifyBundle()
  profileHome()
  backgroundError = null
  busy = true
  // The visible Chrome window is interactive; no extra console window or shell is needed.
  void bridge(python, { command }, 30 * 60_000).then((r) => {
    if (!r.ok) backgroundError = message(r.error)
  }).catch((e: Error) => { backgroundError = e.message }).finally(() => { busy = false })
}

export async function installSkill(): Promise<void> {
  return exclusive(async () => {
    const windows = process.platform === 'win32' && process.arch === 'x64'
    const mac = process.platform === 'darwin' && (process.arch === 'x64' || process.arch === 'arm64')
    if (!windows && !mac) throw new Error('Pemasangan runtime otomatis tersedia untuk Windows x64 dan macOS Intel atau Apple Silicon.')
    verifyBundle()
    const env = environment(profileHome())
    const candidates: string[] = []
    if (windows) {
      for (const root of [join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Python'), 'C:\\Python312', 'C:\\Python311']) {
        if (!existsSync(root)) continue
        candidates.push(join(root, 'python.exe'))
        for (const name of readdirSync(root).filter((s) => /^Python3/i.test(s)).sort().reverse()) candidates.push(join(root, name, 'python.exe'))
      }
    } else {
      // Finder launches can have a minimal PATH, so include python.org and both Homebrew prefixes.
      const frameworks = '/Library/Frameworks/Python.framework/Versions'
      for (const version of ['3.14', '3.13', '3.12', '3.11', '3.10']) {
        candidates.push(join(frameworks, version, 'bin', 'python3'))
        for (const prefix of ['/opt/homebrew', '/usr/local'])
          candidates.push(join(prefix, 'opt', `python@${version}`, 'bin', `python${version}`))
      }
      candidates.push('/opt/homebrew/bin/python3', '/usr/local/bin/python3', '/usr/bin/python3')
    }
    const pathValue = Object.entries(env).find(([key]) => key.toLowerCase() === 'path')?.[1] ?? ''
    for (const dir of pathValue.split(delimiter).filter(isAbsolute)) {
      for (const name of windows ? ['python.exe', 'python3.exe'] : ['python3', 'python3.14', 'python3.13', 'python3.12', 'python3.11', 'python3.10'])
        candidates.push(join(dir, name))
    }
    const custom = getSettings().gflowPython.trim()
    if (custom) candidates.unshift(custom)
    let base: string | undefined
    for (const candidate of [...new Set(candidates)].filter(existsSync)) {
      try {
        const r = await execute(candidate, ['-I', '-c', 'import sys,struct,sysconfig; sys.exit(0 if (3,10) <= sys.version_info[:2] < (3,15) and struct.calcsize("P") == 8 and not sysconfig.get_config_var("Py_GIL_DISABLED") else 1)'], env)
        if (r.code === 0) { base = candidate; break }
      } catch { /* A stale Python launcher must not hide a working installation later in the list. */ }
    }
    if (!base) throw new Error(mac
      ? 'Python yang cocok belum ditemukan. Pasang Python 3.10–3.14 untuk macOS dari python.org atau Homebrew, lalu klik Siapkan runtime lagi. Python bawaan macOS bisa terlalu lama.'
      : 'Pasang Python 3.10–3.14 x64 dari python.org, lalu klik Siapkan runtime lagi.')
    mkdirSync(runtimeDir(), { recursive: true })
    const created = await execute(base, ['-I', '-m', 'venv', runtimeDir()], env)
    if (created.code !== 0) throw new Error('Folder runtime Python tidak bisa disiapkan.')
    const python = runtimePython()
    const installed = await execute(python, ['-I', '-m', 'pip', '--isolated', 'install', '--index-url', 'https://pypi.org/simple', '--require-hashes', '--only-binary=:all:', '--no-cache-dir', '--disable-pip-version-check', '-r', join(bundleDir(), mac ? 'requirements-mac.lock' : 'requirements-win.lock')], env, '', 10 * 60_000)
    if (installed.code !== 0) throw new Error('Dependensi Flow gagal dipasang atau hash tidak cocok. Periksa koneksi internet lalu coba lagi.')
    const checked = await bridge(python, { command: 'doctor' })
    if (!checked.ok) throw new Error(MESSAGES.dependencies)
    backgroundError = null
  })
}

export async function skillImageToVideo(opts: { image: string; prompt: string; aspect: AspectRatio; seconds: number; out: string; signal: AbortSignal }): Promise<void> {
  return exclusive(async () => {
    const python = pythonPath()
    if (!python) throw new Error(MESSAGES.dependencies)
    const settings = getSettings()
    const model = FLOW_SKILL_MODELS[settings.gflowModel]
    if (!model) throw new Error('Pilih ulang model Google Flow di Pengaturan.')
    const r = await bridge(python, {
      command: 'video', image: opts.image, prompt: opts.prompt, aspect: opts.aspect, out: opts.out,
      model, duration: gflowDuration(opts.seconds, settings.gflowModel), resolution: settings.gflowResolution,
      maxCredits: settings.gflowMaxCredits
    }, 15 * 60_000, opts.signal)
    if (!r.ok) throw new Error(failure(r, 'video'))
    if (opts.signal.aborted) throw new Error('Dibatalkan')
    if (!existsSync(opts.out) || statSync(opts.out).size < 1024) throw new Error('File video Flow tidak ditemukan atau kosong.')
    const [size, duration] = await Promise.all([probeSize(opts.out), probeDurationMs(opts.out)])
    if (!size || duration <= 0) throw new Error('Hasil Flow tidak terbaca sebagai video. Periksa hasilnya lewat Buka Flow.')
  })
}

export async function skillGenerateImage(opts: { prompt: string; aspect: AspectRatio; refs: string[]; out: string; signal: AbortSignal }): Promise<{ bytes: Buffer; contentType: string; model: string }> {
  return exclusive(async () => {
    const python = pythonPath()
    if (!python) throw new Error(MESSAGES.dependencies)
    const settings = getSettings()
    const model = FLOW_SKILL_IMAGE_MODELS[settings.gflowImageModel]
    if (!model) throw new Error('Pilih ulang model gambar Google Flow di Pengaturan.')
    const r = await bridge(python, {
      command: 'image', prompt: opts.prompt, aspect: opts.aspect, refs: opts.refs, out: opts.out,
      model, maxCredits: settings.gflowMaxCredits
    }, 10 * 60_000, opts.signal)
    if (!r.ok) throw new Error(failure(r, 'image'))
    if (opts.signal.aborted) throw new Error('Dibatalkan')
    if (!existsSync(opts.out) || statSync(opts.out).size < 32 || !await probeSize(opts.out))
      throw new Error('Hasil Flow tidak terbaca sebagai gambar. Periksa hasilnya lewat Buka Flow.')
    const bytes = readFileSync(opts.out)
    const contentType = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
      : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg'
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : null
    if (!contentType) throw new Error('Format gambar Flow tidak dikenali.')
    return { bytes, contentType, model }
  })
}
