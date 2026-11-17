import type { ImageAspect, KeyTestResult, ModelOption } from '@shared/types'
import { getSecret } from '../secrets'
import { getSettings } from '../settings'
import { downloadTo, KEY_OVER_HTTP, keyRefusal, readError, sendsKeySafely } from './http'

/**
 * Clip images from any OpenAI-compatible image endpoint (`POST /images/generations`): the OpenAI API itself,
 * or a local router such as 9router (http://localhost:20128/v1) that reaches GPT Image through a ChatGPT
 * account. The key is optional, because local routers often run without one.
 */

const TIMEOUT_MS = 5 * 60 * 1000

/** GPT Image sizes closest to each frame format. Preview and export crop the rest (cover), so 3:2 is fine. */
const SIZES: Record<ImageAspect, string> = { '16:9': '1536x1024', '9:16': '1024x1536', '1:1': '1024x1024' }

interface Endpoint {
  base: string
  key: string | null
}

function endpoint(baseOverride?: string, keyOverride?: string | null): Endpoint {
  const base = (baseOverride ?? getSettings().imageBaseUrl).trim().replace(/\/+$/, '')
  if (!base) throw new Error('Alamat endpoint gambar belum diisi. Buka Pengaturan › Gambar dan video.')
  const key = keyOverride !== undefined ? keyOverride : getSecret('openai-image')
  if (key && !sendsKeySafely(base)) throw new Error(KEY_OVER_HTTP)
  return { base, key }
}

function headers(e: Endpoint): Record<string, string> {
  return { Accept: 'application/json', 'Content-Type': 'application/json', ...(e.key ? { Authorization: `Bearer ${e.key}` } : {}) }
}

async function request(e: Endpoint, path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${e.base}${path}`, { ...init, headers: { ...headers(e), ...(init.headers ?? {}) } })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('Dibatalkan')
    if ((err as Error).name === 'TimeoutError') throw new Error('Endpoint gambar terlalu lama merespons. Coba lagi.')
    throw new Error(`Tidak bisa terhubung ke ${e.base}. Pastikan 9router (atau server gambarmu) sedang berjalan.`)
  }
}

function imageAccessRefusal(detail: string): Error | null {
  if (!/no account entitled to image generation|chatgpt free plans? (?:are |is )?not supported/i.test(detail)) return null
  // The router's aggregate error can mention Free even when a paid connection is stale or unavailable.
  return new Error('Router belum menemukan akun yang lolos pemeriksaan akses gambar. Jika akunmu Plus/Pro, periksa koneksi dan sambungkan ulang akun itu di dashboard router agar status paket diperbarui.')
}

function friendly(status: number, detail: string): Error {
  const accessError = imageAccessRefusal(detail)
  if (accessError) return accessError
  // Google asks the owner of an account used through Antigravity to confirm it in a browser before it may draw again.
  if (/VALIDATION_REQUIRED|verify your account/i.test(detail)) {
    const link = detail
      .replace(/\\u0026/g, '&')
      .replace(/\\u003d/g, '=')
      .match(/https:\/\/accounts\.google\.com[^"\s\\]+/)?.[0]
    return new Error(
      `Google minta akun Antigravity-mu diverifikasi dulu. Buka link ini di browser, login dengan akun Google itu, lalu coba lagi${link ? `: ${link}` : '.'}`
    )
  }
  // 9router refuses a missing or wrong key with 401; a 403 usually comes from the provider behind it (a model or an
  // account that is not allowed), so its own message is shown instead of blaming the key.
  if (status === 401 || (status === 403 && /api key|unauthori[sz]ed|credential/i.test(detail)))
    return new Error(`Endpoint gambar menolak kuncinya (${status}). Periksa API key di Pengaturan.`)
  if (status === 403) return new Error(`Penyedia gambar menolak permintaan ini (403): ${detail}`)
  if (status === 404) return new Error(`Model atau endpoint gambar tidak ditemukan: ${detail}`)
  if (status === 429) return new Error('Limit atau kuota akun gambar habis. Tunggu sebentar lalu coba lagi.')
  if (status >= 500) return new Error(`Server gambar sedang bermasalah (${status}): ${detail}`)
  return new Error(`Endpoint gambar menolak permintaan (${status}): ${detail}`)
}

interface ModelInfo {
  name?: string
  capabilities?: string[]
}

/** 9router describes each model at /models/info; other endpoints have no such route and get null. */
async function modelInfo(e: Endpoint, id: string): Promise<ModelInfo | null> {
  const res = await request(e, `/models/info?id=${encodeURIComponent(id)}`, { method: 'GET', signal: AbortSignal.timeout(10_000) }).catch(() => null)
  if (!res?.ok) return null
  return (await res.json().catch(() => null)) as ModelInfo | null
}

/** Reference images a model takes: several for "multiImage", one for plain "edit", none when unknown. */
function refsFor(info: ModelInfo | null): number {
  const caps = info?.capabilities ?? []
  return caps.includes('multiImage') ? 4 : caps.includes('edit') ? 1 : 0
}

const refLimits = new Map<string, number>()

/**
 * How many character sheets to send with each clip image. Only endpoints that say a model takes input images
 * get any: the plain OpenAI API rejects unknown fields on /images/generations.
 */
export async function referenceLimit(): Promise<number> {
  const e = endpoint()
  const model = getSettings().imageApiModel.trim()
  if (!model) return 0
  const key = `${e.base}|${model}`
  if (!refLimits.has(key)) refLimits.set(key, refsFor(await modelInfo(e, model)))
  return refLimits.get(key)!
}

/** 9router lists image models at /models/image; plain OpenAI-compatible servers only have /models. */
export async function listModels(baseOverride?: string, keyOverride?: string | null): Promise<ModelOption[]> {
  const e = endpoint(baseOverride, keyOverride)
  const read = async (path: string): Promise<{ id: string; owned_by?: string }[] | null> => {
    const res = await request(e, path, { method: 'GET', signal: AbortSignal.timeout(20_000) })
    if (res.status === 401 || res.status === 403) throw friendly(res.status, await readError(res))
    if (!res.ok) return null
    const body = (await res.json().catch(() => null)) as { data?: { id: string; owned_by?: string }[] } | null
    return body?.data ?? null
  }
  const images = await read('/models/image')
  const list = images ?? (await read('/models'))?.filter((m) => /image|dall-?e|imagen|flux|recraft|ideogram|sdxl|stable/i.test(m.id))
  if (!list) throw new Error(`Daftar model tidak bisa diambil dari ${e.base}. Model tetap bisa diketik manual.`)
  // Only 9router (it has /models/image) can describe its models; asking a plain server would just 404 each one.
  const infos = images ? await Promise.all(list.map((m) => modelInfo(e, m.id))) : list.map(() => null)
  return list.map((m, i) => {
    const refs = refsFor(infos[i])
    if (infos[i]) refLimits.set(`${e.base}|${m.id}`, refs)
    return {
      id: m.id,
      name: infos[i]?.name ?? m.id,
      description: refs ? `${m.id} · bisa memakai lembar karakter sebagai referensi` : m.id,
      tags: refs ? ['Referensi'] : []
    }
  })
}

export async function testEndpoint(baseOverride?: string, keyOverride?: string | null): Promise<KeyTestResult> {
  try {
    const models = await listModels(baseOverride, keyOverride)
    // 9router lists models to anyone, so the key needs its own check.
    const e = endpoint(baseOverride, keyOverride)
    const refused = await keyRefusal(`${e.base}/images/generations`, e.key, { prompt: '.', n: 1 })
    if (refused) return { ok: false, message: refused }
    return { ok: true, message: `Endpoint terhubung · ${models.length} model terdaftar. Akses generasi akun belum diuji.` }
  } catch (err) {
    return { ok: false, message: (err as Error).message }
  }
}

function sniffType(bytes: Buffer): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg'
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
  return 'image/png'
}

/** The picture in one reply object: OpenAI's data[0], or a bare b64/url/result field some routers use. */
function pick(o: unknown): { b64?: string; url?: string } | null {
  if (!o || typeof o !== 'object') return null
  const x = o as Record<string, unknown>
  const first = Array.isArray(x.data) ? (x.data[0] as Record<string, unknown> | undefined) : undefined
  const b64 = first?.b64_json ?? x.b64_json ?? (typeof x.result === 'string' && x.result.length > 200 ? x.result : undefined)
  const url = first?.url ?? x.url
  if (typeof b64 === 'string' && b64) return { b64 }
  if (typeof url === 'string' && url) return { url }
  return null
}

/** Replies come as OpenAI JSON, raw image bytes, or (Codex through 9router) a server-sent event stream. */
async function readImage(res: Response, signal: AbortSignal): Promise<{ bytes: Buffer; contentType: string }> {
  const type = res.headers.get('content-type') ?? ''
  if (type.startsWith('image/')) return { bytes: Buffer.from(await res.arrayBuffer()), contentType: type }
  const text = await res.text()
  let found: { b64?: string; url?: string } | null = null
  try {
    found = pick(JSON.parse(text))
  } catch {
    for (const line of text.split(/\r?\n/)) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : ''
      if (!data || data === '[DONE]') continue
      try {
        found = pick(JSON.parse(data)) ?? found
      } catch {
        // a partial or non-JSON event
      }
    }
  }
  if (found?.b64) {
    const bytes = Buffer.from(found.b64.replace(/^data:[^,]+,/, ''), 'base64')
    return { bytes, contentType: sniffType(bytes) }
  }
  if (found?.url?.startsWith('data:')) {
    const bytes = Buffer.from(found.url.slice(found.url.indexOf(',') + 1), 'base64')
    return { bytes, contentType: sniffType(bytes) }
  }
  if (found?.url) return downloadTo(found.url, signal)
  throw new Error(`Endpoint gambar selesai tanpa gambar: ${text.slice(0, 200) || 'balasan kosong'}`)
}

/**
 * One image for `prompt` with the model chosen in Settings. `images` are reference pictures as data URLs;
 * 9router hands them to ChatGPT as image1, image2, … in this order (only send them when `referenceLimit` > 0).
 */
export async function generate(
  prompt: string,
  aspect: ImageAspect,
  signal: AbortSignal,
  images: string[] = []
): Promise<{ bytes: Buffer; contentType: string; model: string }> {
  const e = endpoint()
  const model = getSettings().imageApiModel.trim()
  if (!model) throw new Error('Pilih model gambar dulu di Pengaturan › Gambar dan video.')
  const send = (id: string, withSize: boolean): Promise<Response> =>
    request(e, '/images/generations', {
      method: 'POST',
      body: JSON.stringify({ model: id, prompt, n: 1, ...(withSize ? { size: SIZES[aspect] } : {}), ...(images.length ? { images } : {}) }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
    })
  const attempt = async (): Promise<Response> => {
    const framed = framedModel(model, aspect)
    if (framed) {
      const res = await send(framed, false)
      // Changing the aspect suffix cannot grant account access or repair credentials.
      if (res.status === 401 || res.status === 403) throw friendly(res.status, await readError(res))
      // A router or provider that refuses the framed name gets the plain one, with a size as for any other model.
      if (![400, 404, 422].includes(res.status)) return res
    }
    const res = await send(model, true)
    if (res.status !== 400) return res
    // Not every model takes GPT Image sizes (DALL·E 3 uses 1792x1024); without a size it picks its own.
    const detail = await readError(res)
    if (!/size|dimension|resolution/i.test(detail)) throw friendly(400, detail)
    return send(model, false)
  }
  let res = await attempt()
  if (res.status >= 500) {
    // Some routers wrap an upstream permission failure in a server error; retrying cannot enable the account.
    const accessError = imageAccessRefusal(await readError(res))
    if (accessError) throw accessError
    // Gemini through 9router often answers a single "Internal error"; the next try may go through another account.
    await new Promise((r) => setTimeout(r, 3000))
    res = await attempt()
  }
  if (!res.ok) throw friendly(res.status, await readError(res))
  return { ...(await readImage(res, signal)), model }
}

/**
 * 9router takes the frame format of Gemini image models (e.g. through Antigravity) from a "-16x9" suffix on the model
 * name and ignores `size`; without it they draw squares that the video then crops. Null for every other model.
 */
function framedModel(model: string, aspect: ImageAspect): string | null {
  if (!/gemini[^/]*image/i.test(model) || /-\d+x\d+$/.test(model)) return null
  return `${model}-${aspect.replace(':', 'x')}`
}
