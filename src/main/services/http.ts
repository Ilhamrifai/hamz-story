/** Reads a FastAPI-style `{ detail }` error body (string, object or list) into one readable line. */
export async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '')
  try {
    const body = JSON.parse(text)
    const d = body?.detail ?? body?.error ?? body
    if (typeof d === 'string') return d
    if (Array.isArray(d)) return d.map((x) => x?.msg ?? JSON.stringify(x)).join('; ')
    if (d && typeof d === 'object') return d.message ?? d.msg ?? JSON.stringify(d)
  } catch {
    // not JSON
  }
  return text.slice(0, 300) || `HTTP ${res.status}`
}

/** Plain http exposes the key to anyone on the network path, which is only acceptable for this machine. */
export function sendsKeySafely(base: string): boolean {
  try {
    const u = new URL(base)
    if (u.protocol === 'https:') return true
    return u.protocol === 'http:' && /^(localhost|127(\.\d+){3}|\[::1\])$/i.test(u.hostname)
  } catch {
    return false
  }
}

/**
 * Why `key` is refused at `url`, or null when it gets through. Some routers (9router) list their models without
 * any key, so a listing alone can pass with a wrong one. This asks for a model that cannot exist: the key is
 * checked first (401/403) and nothing reaches a real model, so it costs nothing.
 */
export async function keyRefusal(url: string, key: string | null, body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ model: 'bang-story-key-check', ...body }),
    signal: AbortSignal.timeout(15_000)
  }).catch(() => null)
  if (!res || (res.status !== 401 && res.status !== 403)) return null
  const detail = await readError(res)
  return key
    ? `Kunci API ditolak endpoint (${detail}). Salin ulang kuncinya secara utuh dari dashboard-nya, termasuk awalan seperti sk-.`
    : `Endpoint ini butuh API key (${detail}). Isi kuncinya lalu simpan lagi.`
}

export const KEY_OVER_HTTP ='Kunci API hanya dikirim lewat https:// (atau ke server di komputer ini). Ganti alamatnya ke https://, atau kosongkan kuncinya.'

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryable = false
  ) {
    super(message)
  }
}

export const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Dibatalkan'))
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(new Error('Dibatalkan'))
    })
  })

export async function downloadTo(url: string, signal?: AbortSignal): Promise<{ bytes: Buffer; contentType: string }> {
  let lastErr: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { signal })
      if (!res.ok) throw new ApiError(`Gagal mengunduh hasil (HTTP ${res.status})`, res.status, res.status >= 500)
      return { bytes: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get('content-type') ?? '' }
    } catch (e) {
      lastErr = e
      if (signal?.aborted) throw e
      await sleep(1500 * (attempt + 1), signal)
    }
  }
  throw lastErr
}
