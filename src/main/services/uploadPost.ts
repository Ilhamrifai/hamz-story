// Upload-Post (app.upload-post.com): one request posts a finished clip to the user's TikTok, Instagram, YouTube and
// Facebook accounts, which they connect once on that site. The key is the user's own and goes only to this API.
import { openAsBlob } from 'node:fs'
import { app } from 'electron'
import { UPLOAD_PLATFORMS, YOUTUBE_TITLE_MAX, safeFileName, type ClipperUploadResult, type UploadPostProfile } from '@shared/clipper'
import type { KeyTestResult } from '@shared/types'
import { requireSecret } from '../secrets'
import { sleep } from './http'

/** Development builds can point at a local stand-in (STUDIO_UPLOAD_POST_URL) to test without an account. */
const base = (): string => ((!app.isPackaged && process.env.STUDIO_UPLOAD_POST_URL) || 'https://api.upload-post.com').replace(/\/+$/, '')

const headers = (key: string): Record<string, string> => ({ Authorization: `Apikey ${key}` })

/** The API's own words for a failure ("message", or "error" on a 500), never the request or the key. */
async function problem(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { message?: unknown; error?: unknown } | null
  const said = typeof body?.message === 'string' ? body.message : typeof body?.error === 'string' ? body.error : ''
  if (res.status === 401) return 'Kunci Upload-Post ditolak. Periksa lagi kuncinya di Pengaturan.'
  if (res.status === 429) return `Batas Upload-Post tercapai${said ? `: ${said}` : ''}. Paket gratis hanya 10 unggahan per bulan.`
  if (res.status === 403) return said || 'Upload-Post menolak permintaan ini (paket gratis tidak bisa mengunggah ke TikTok).'
  return said || `Upload-Post membalas HTTP ${res.status}.`
}

export async function testKey(key?: string): Promise<KeyTestResult> {
  try {
    const res = await fetch(`${base()}/api/uploadposts/me`, { headers: headers(key ?? requireSecret('upload-post')), signal: AbortSignal.timeout(20_000) })
    if (!res.ok) return { ok: false, message: await problem(res) }
    const me = (await res.json().catch(() => ({}))) as { email?: unknown; plan?: unknown }
    const who = typeof me.email === 'string' && me.email ? ` sebagai ${me.email}` : ''
    return { ok: true, message: `Terhubung${who}${typeof me.plan === 'string' && me.plan ? ` (paket ${me.plan})` : ''}.` }
  } catch (e) {
    return { ok: false, message: (e as Error).name === 'TimeoutError' ? 'Upload-Post tidak merespons. Periksa koneksi internet.' : 'Upload-Post tidak bisa dihubungi. Periksa koneksi internet.' }
  }
}

/** The profiles of the account and which networks each has connected. */
export async function listProfiles(): Promise<UploadPostProfile[]> {
  const res = await fetch(`${base()}/api/uploadposts/users`, { headers: headers(requireSecret('upload-post')), signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(await problem(res))
  const body = (await res.json().catch(() => ({}))) as { profiles?: unknown }
  const known = new Set(UPLOAD_PLATFORMS.map((p) => p.id))
  return (Array.isArray(body.profiles) ? (body.profiles as { username?: unknown; social_accounts?: unknown }[]) : []).flatMap((p) => {
    if (!p || typeof p.username !== 'string' || !p.username) return []
    const social = p.social_accounts && typeof p.social_accounts === 'object' ? (p.social_accounts as Record<string, unknown>) : {}
    const accounts = Object.entries(social).flatMap(([id, value]) => {
      // An unconnected network is an empty string, null or an empty object.
      if (!known.has(id) || !value || (typeof value === 'object' && !Object.keys(value).length)) return []
      const v = value as { display_name?: unknown; username?: unknown; handle?: unknown }
      const name = [v.display_name, v.username, v.handle].find((x) => typeof x === 'string' && x) as string | undefined
      return [{ id, name: name ?? '' }]
    })
    return [{ username: p.username, accounts }]
  })
}

export interface UploadRequest {
  file: string
  user: string
  platforms: string[]
  /** YouTube and Facebook title. */
  title: string
  /** The caption on TikTok and Instagram, the description elsewhere. */
  description: string
}

/** One platform's line from a status or a direct answer. */
function resultOf(id: string, r: Record<string, unknown>): ClipperUploadResult {
  const ok = r.success === true
  const url = [r.url, r.post_url].find((x) => typeof x === 'string' && /^https:\/\//.test(x)) as string | undefined
  const said = typeof r.error === 'string' && r.error ? r.error : typeof r.message === 'string' ? r.message : ''
  return { id, ok, message: said || (ok ? 'Terkirim' : 'Gagal tanpa keterangan'), url: url ?? null }
}

const POLL_MS = 10_000
const POLL_LIMIT_MS = 20 * 60 * 1000

/**
 * Sends the clip and waits for every network to finish. The upload runs in the background on Upload-Post's side
 * (`async_upload`), so a slow network cannot time the request out; the status is then asked for every ten seconds.
 * `requestId` is ours, so an answer lost on the way never leads to the same clip being posted twice.
 */
export async function uploadVideo(req: UploadRequest, requestId: string, signal: AbortSignal, report: (message: string) => void): Promise<ClipperUploadResult[]> {
  const key = requireSecret('upload-post')
  const form = new FormData()
  form.set('user', req.user)
  for (const p of req.platforms) form.append('platform[]', p)
  const caption = req.description.trim() || req.title.trim()
  const title = (req.title.trim() || caption).slice(0, YOUTUBE_TITLE_MAX)
  form.set('title', title)
  form.set('description', caption)
  form.set('async_upload', 'true')
  form.set('request_id', requestId)
  // TikTok and Instagram have no title: their caption is what the API calls the platform's title.
  if (req.platforms.includes('tiktok')) form.set('tiktok_title', caption.slice(0, 2200))
  if (req.platforms.includes('instagram')) {
    form.set('instagram_title', caption.slice(0, 2200))
    form.set('media_type', 'REELS')
  }
  if (req.platforms.includes('youtube')) {
    form.set('youtube_title', title)
    form.set('youtube_description', caption)
  }
  if (req.platforms.includes('facebook')) {
    form.set('facebook_title', title)
    form.set('facebook_description', caption)
    form.set('facebook_media_type', 'REELS')
  }
  // The project stores clips under random names; the networks get the clip's own title as the file name.
  form.set('video', await openAsBlob(req.file, { type: 'video/mp4' }), `${safeFileName(title, 'klip')}.mp4`)

  report('Mengirim video ke Upload-Post')
  const res = await fetch(`${base()}/api/upload`, { method: 'POST', headers: { ...headers(key), 'Idempotency-Key': requestId }, body: form, signal })
  if (!res.ok) throw new Error(await problem(res))
  const first = (await res.json().catch(() => ({}))) as { request_id?: unknown; results?: unknown }
  // A short upload can come back finished, with one entry per platform.
  if (first.results && typeof first.results === 'object' && !Array.isArray(first.results))
    return Object.entries(first.results as Record<string, Record<string, unknown> | null>).map(([id, r]) => resultOf(id, r ?? {}))
  const id = typeof first.request_id === 'string' && first.request_id ? first.request_id : requestId

  const started = Date.now()
  await sleep(5000, signal)
  for (;;) {
    const status = await fetch(`${base()}/api/uploadposts/status?request_id=${encodeURIComponent(id)}`, { headers: headers(key), signal })
    // The status can lag behind the upload by a moment; only a refused key ends the wait early.
    if (status.status === 401) throw new Error(await problem(status))
    const body = (status.ok ? await status.json().catch(() => null) : null) as { status?: unknown; message?: unknown; completed?: unknown; total?: unknown; results?: unknown } | null
    const results = Array.isArray(body?.results) ? (body!.results as Record<string, unknown>[]).flatMap((r) => (r && typeof r.platform === 'string' ? [resultOf(r.platform, r)] : [])) : []
    if (body?.status === 'completed') return results
    if (body?.status === 'failed') {
      if (results.length) return results
      throw new Error(typeof body.message === 'string' && body.message ? `Upload-Post: ${body.message}` : 'Upload-Post melaporkan unggahan gagal.')
    }
    if (typeof body?.completed === 'number' && typeof body.total === 'number') report(`Menunggu jejaring sosial (${body.completed}/${body.total} selesai)`)
    else report('Menunggu jejaring sosial memproses video')
    if (Date.now() - started > POLL_LIMIT_MS) throw new Error('Upload-Post belum selesai setelah 20 menit. Cek hasilnya di app.upload-post.com sebelum mengunggah ulang, supaya tidak dobel.')
    await sleep(POLL_MS, signal)
  }
}
