import { execFile, spawn } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gflowDuration } from '@shared/gflow'
import type { AspectRatio, GflowStatus } from '@shared/types'
import { getSettings } from '../settings'
import { openSkill, skillImageToVideo, skillStatus } from './flowSkill'

/**
 * Google Flow videos through gflow-cli (MIT, github.com/ffroliva/gflow-cli), a tool the user installs with pip. It
 * drives Chrome signed in to the user's own Google account and spends the Flow credits of their Google AI plan, so
 * Bang Story never sees a Google password or cookie: it only runs the command and reads its JSON result.
 */

const RUN_TIMEOUT_MS = 15 * 60 * 1000
const CHECK_TIMEOUT_MS = 3 * 60 * 1000

/** gflow.exe: the path set in Settings, then PATH, then the Scripts folder of each python.org install. */
export function findGflow(): string | null {
  const custom = getSettings().gflowPath.trim()
  if (custom && existsSync(custom)) return custom
  for (const dir of (process.env.PATH ?? '').split(';').filter(Boolean)) {
    const exe = join(dir, 'gflow.exe')
    if (existsSync(exe)) return exe
  }
  // Python from python.org puts its Scripts folder there and often leaves it off PATH.
  const roots = [join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Python'), join(process.env.APPDATA ?? '', 'Python')]
  for (const root of roots) {
    if (!existsSync(root)) continue
    for (const dir of readdirSync(root).filter((d) => /^python\d/i.test(d)).sort().reverse()) {
      const exe = join(root, dir, 'Scripts', 'gflow.exe')
      if (existsSync(exe)) return exe
    }
  }
  return null
}

interface Run {
  code: number
  stdout: string
  stderr: string
}

function run(exe: string, args: string[], timeoutMs: number, signal?: AbortSignal): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      exe,
      args,
      {
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: 32 * 1024 * 1024,
        // Rich output and logs stay plain UTF-8, so the JSON at the end parses.
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', NO_COLOR: '1', TERM: 'dumb' }
      },
      (err, stdout, stderr) => {
        if (signal?.aborted) return reject(new Error('Dibatalkan'))
        const e = err as (NodeJS.ErrnoException & { killed?: boolean; code?: number | string }) | null
        if (e?.killed) return reject(new Error('Google Flow terlalu lama (lebih dari 15 menit). Coba lagi nanti.'))
        if (e && typeof e.code !== 'number') return reject(new Error(`gflow-cli tidak bisa dijalankan: ${e.message}`))
        resolve({ code: typeof e?.code === 'number' ? e.code : 0, stdout: String(stdout), stderr: String(stderr) })
      }
    )
    signal?.addEventListener('abort', () => child.kill(), { once: true })
  })
}

/** The JSON object gflow prints with --json (indented, after any stray log lines). */
function readJson(out: string): Record<string, unknown> | null {
  const at = out.indexOf('{')
  if (at < 0) return null
  try {
    return JSON.parse(out.slice(at)) as Record<string, unknown>
  } catch {
    return null
  }
}

const SIGNED_OUT_CLASSES = /auth|signin|sign_in|session|login/i

/** A readable reason from gflow's JSON error (RFC 9457 fields), its failed generation, or its last log line. */
function failure(r: Run, json: Record<string, unknown> | null): Error {
  const error = json?.error as { detail?: string; title?: string; remediation_hint?: string; class?: string; exit_code?: number } | undefined
  if (r.code === 3 || (error?.class && SIGNED_OUT_CLASSES.test(error.class)))
    return new Error('Login Google di gflow-cli belum ada atau sudah kedaluwarsa. Buka Pengaturan › Video AI › Google Flow, lalu klik Login Google.')
  if (r.code === 39) return new Error('Akun Google ini belum punya akses Google Flow. Pastikan langganan Google AI-nya aktif.')
  // Exit 36: Google serves this account Flow's agent-only composer, where gflow drives only text-to-image and
  // text-to-video (ffroliva/gflow-cli#799); animating a picture there is "not ported yet", with no date.
  if (r.code === 36)
    return new Error(
      'Google Flow di akun ini sudah pindah ke tampilan baru, dan gflow-cli belum bisa membuat video dari gambar di sana (baru teks ke video). ' +
        'Untuk sekarang: pilih Higgsfield di Pengaturan › Video AI, atau buat videonya manual di flow.google.com (pakai Salin prompt video) lalu klik Impor video di klip ini.'
    )
  // gflow hides the cause of untyped failures; on a fresh account it is nearly always a Flow screen nobody clicked.
  if (r.code === 1 && error && !error.remediation_hint)
    return new Error(
      'Google Flow berhenti tanpa keterangan (kode 1). Biasanya ada layar Flow yang menunggu kamu: buka Pengaturan › Video AI › Google Flow, klik Buka Flow, tutup popup sambutan, buat satu project, unggah satu gambar dan setujui "Rights to use this image", lalu coba lagi.'
    )
  if (error) {
    const hint = error.remediation_hint ? ` ${error.remediation_hint}` : ''
    return new Error(`Google Flow gagal (kode ${error.exit_code ?? r.code}): ${error.detail ?? error.title ?? 'tanpa keterangan'}.${hint}`)
  }
  const reasons = (json?.failure_reasons as string[] | undefined)?.join(', ') || (json?.error_message as string | undefined)
  if (reasons) return new Error(`Google Flow menolak videonya: ${reasons}`)
  const last = `${r.stderr}\n${r.stdout}`.trim().split('\n').filter(Boolean).pop() ?? ''
  return new Error(`gflow-cli berhenti dengan kode ${r.code}${last ? `: ${last.slice(0, 300)}` : ''}`)
}

/** One Veo video from `image` (first frame) and a motion prompt, saved at `out`. */
export async function imageToVideo(opts: {
  image: string
  prompt: string
  aspect: AspectRatio
  seconds: number
  out: string
  signal: AbortSignal
}): Promise<void> {
  if (getSettings().gflowBackend === 'flow-skill') return skillImageToVideo(opts)
  const exe = findGflow()
  if (!exe) throw new Error('gflow-cli belum terpasang. Lihat Pengaturan › Video AI › Google Flow.')
  const args = [
    'video',
    'i2v',
    '--initial-frame',
    opts.image,
    opts.prompt,
    '--model',
    getSettings().gflowModel || 'veo-fast',
    '--aspect',
    opts.aspect,
    '--duration',
    String(gflowDuration(opts.seconds, getSettings().gflowModel, 'gflow-cli')),
    '--count',
    '1',
    '-o',
    opts.out,
    '--json'
  ]
  const r = await run(exe, args, RUN_TIMEOUT_MS, opts.signal)
  const json = readJson(r.stdout)
  if (r.code !== 0 || json?.status !== 'ok') throw failure(r, json)
  if (!existsSync(opts.out)) {
    // gflow names the file itself when it cannot honour -o; take the path it reports.
    const reported = typeof json?.local_path === 'string' ? json.local_path : ''
    if (!reported || !existsSync(reported)) throw new Error('Google Flow selesai, tapi file videonya tidak ditemukan.')
    copyFileSync(reported, opts.out)
  }
}

/** Whether gflow-cli is installed and signed in, with the account's Flow credits (read-only, spends nothing). */
export async function gflowStatus(): Promise<GflowStatus> {
  if (getSettings().gflowBackend === 'flow-skill') return skillStatus()
  const exe = findGflow()
  if (!exe) return { state: 'missing', message: 'gflow-cli belum terpasang di komputer ini.' }
  try {
    const r = await run(exe, ['credits', 'user', '--json'], CHECK_TIMEOUT_MS)
    const json = readJson(r.stdout)
    if (r.code === 0 && json && json.authenticated !== false && json.credits != null)
      return { state: 'ready', path: exe, credits: Number(json.credits), plan: typeof json.sku === 'string' ? json.sku : null, message: 'Terhubung' }
    return { state: 'signedOut', path: exe, message: failure(r, json).message }
  } catch (e) {
    return { state: 'signedOut', path: exe, message: (e as Error).message }
  }
}

/**
 * Flow on the signed-in gflow profile, in a normal Chrome window. A new account first meets Flow's welcome and
 * terms screens, and its first upload asks the owner to confirm the rights to the image; gflow runs off-screen and
 * will not accept those for the user, so its runs stall on them (a click timeout, "Unexpected error") until the
 * user clears them here once.
 */
export async function openGflowFlow(): Promise<void> {
  if (getSettings().gflowBackend === 'flow-skill') return openSkill('open')
  const home = process.env.GFLOW_CLI_HOME || join(process.env.LOCALAPPDATA ?? '', 'ffroliva', 'gflow-cli')
  let profile = 'default'
  try {
    profile = /^\s*default_profile\s*=\s*"([^"]+)"/m.exec(readFileSync(join(home, 'config.toml'), 'utf8'))?.[1] ?? profile
  } catch {
    // No config.toml yet: gflow uses its "default" profile.
  }
  const dir = join(home, `profile_${profile}`)
  if (!existsSync(dir)) throw new Error('Profil login gflow belum ada. Klik Login Google dulu.')
  const chrome = [
    join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe')
  ].find((p) => existsSync(p))
  if (!chrome) throw new Error('Google Chrome tidak ditemukan di komputer ini.')
  spawn(chrome, [`--user-data-dir=${dir}`, '--no-first-run', 'https://flow.google.com/'], { detached: true, stdio: 'ignore' }).unref()
}

/**
 * Opens gflow's own sign-in in a console window: Chrome opens and the user signs in to Google there, so the
 * password never passes through Bang Story.
 */
export async function openGflowLogin(): Promise<void> {
  if (getSettings().gflowBackend === 'flow-skill') return openSkill('login')
  const exe = findGflow()
  if (!exe) throw new Error('gflow-cli belum terpasang di komputer ini.')
  spawn('cmd.exe', ['/c', 'start', 'Login Google Flow', exe, 'auth', 'login', '--browser', 'chrome'], { detached: true, windowsHide: false, stdio: 'ignore' }).unref()
}
