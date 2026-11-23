import { getSettings } from '../settings'
import { getSecret } from '../secrets'
import { KEY_OVER_HTTP, sendsKeySafely } from './http'
import { publicUrl } from './researchWeb'

interface SearchPage { url: string; title: string; site: string }

/** Only explicit Antigravity routes opt into 9router's Google Search API. */
export function routerGoogleSearch(): ((idea: string) => Promise<SearchPage[]>) | null {
  const settings = getSettings()
  const provider = settings.llmProvider
  if (provider !== 'custom' && provider !== 'router') return null
  const model = settings.llmModels[provider]?.trim() ?? ''
  if (!/^(ag|antigravity)\/gemini-/i.test(model)) return null
  const base = (provider === 'router' ? settings.imageBaseUrl : settings.customBaseUrl).trim().replace(/\/+$/, '')
  if (!base) return null
  return async (idea) => {
    const key = getSecret(provider === 'router' ? 'openai-image' : 'custom')
    if (key && !sendsKeySafely(base)) throw new Error(KEY_OVER_HTTP)
    const endpoint = new URL(`${base}/search`)
    if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password)
      throw new Error('Alamat 9router tidak valid.')
    let response: Response
    try {
      response = await fetch(endpoint, {
        method: 'POST', redirect: 'error',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        // 9router selects its own search model; a chat model ID is not a search provider ID.
        body: JSON.stringify({ provider: 'antigravity', query: `${idea.slice(0, 3500)}\nFind evidence for these specific claims. Preserve named places, dates, events and populations. Prefer the relevant local scientific authority, official investigation or peer-reviewed study. General mechanisms must be labelled background, not proof of a particular event. Return article pages, not institutional homepages or profiles.`, max_results: 6 }),
        signal: AbortSignal.timeout(45_000)
      })
    } catch {
      throw new Error('9router tidak terhubung atau pencarian melewati batas waktu.')
    }
    // Never relay a router response body: it can contain upstream credentials or account details.
    if (!response.ok) throw new Error(response.status === 401 || response.status === 403
      ? 'Kunci endpoint 9router ditolak; periksa kunci endpoint yang dipakai penyusun cerita.'
      : response.status === 404
        ? 'Endpoint atau model pencarian 9router tidak tersedia; periksa versi 9router dan akun Antigravity.'
        : `Pencarian Antigravity di 9router gagal (HTTP ${response.status}); periksa akun, kuota, dan model pencarian di 9router.`)
    const data = await response.json() as { provider?: unknown; results?: unknown }
    if (data.provider !== 'antigravity' || !Array.isArray(data.results)) throw new Error('9router tidak mengirim hasil pencarian Antigravity yang valid.')
    const pages = new Map<string, SearchPage>()
    for (const result of data.results.slice(0, 12)) {
      if (!result || typeof result !== 'object' || typeof result.url !== 'string') continue
      try {
        const url = publicUrl(result.url)
        pages.set(url.href, { url: url.href, title: typeof result.title === 'string' ? result.title.slice(0, 500) : url.hostname, site: url.hostname.replace(/^www\./, '') })
      } catch {
        // Search metadata is untrusted; article retrieval validates DNS and redirects separately.
      }
    }
    if (!pages.size) throw new Error('9router belum mengirim tautan sumber dari Google Search.')
    // Answer/snippet/content fields contain model output, never article evidence.
    return [...pages.values()].slice(0, 6)
  }
}
