import type { KeyTestResult, LlmProvider, ModelList, ModelOption, ModelSource } from '@shared/types'
import { getSecret, PROVIDER_NAMES } from '../secrets'
import { getSettings, readCache, writeCache } from '../settings'
import * as eleven from './elevenlabs'
import * as gemini from './gemini'
import * as anthropic from './anthropic'
import { KEY_OVER_HTTP, keyRefusal, readError, sendsKeySafely } from './http'
import * as openaiImage from './openaiImage'
import { extractJson } from './json'
import { validateVisionImages, type VisionImage } from './vision'

const STALE_MS = 24 * 60 * 60 * 1000
/**
 * Answers are streamed, so a slow model that keeps writing (or thinking, on routes that stream reasoning) is waited
 * for; only a stream that stays silent this long counts as stuck. The total cap keeps a runaway answer bounded.
 */
const IDLE_TIMEOUT_MS = 150 * 1000
const GENERATE_TIMEOUT_MS = 15 * 60 * 1000

type CompatProvider = Exclude<LlmProvider, 'gemini' | 'anthropic'>

interface Compat {
  provider: CompatProvider
  base: string
  key: string | null
  headers: Record<string, string>
}

export class LlmError extends Error {
  constructor(
    message: string,
    public status = 0,
    public detail = ''
  ) {
    super(message)
  }
}

/** "ChatGPT (9router)" has no key of its own, so it is named here rather than in PROVIDER_NAMES. */
function nameOf(p: LlmProvider): string {
  return p === 'router' ? 'ChatGPT (9router)' : PROVIDER_NAMES[p]
}

function compat(provider: CompatProvider, keyOverride?: string | null, baseOverride?: string): Compat {
  if (provider === 'router') {
    // The same 9router endpoint and key as the ChatGPT images, so the router is set up once (Gambar dan video).
    const base = getSettings().imageBaseUrl.trim().replace(/\/+$/, '')
    if (!base) throw new LlmError('Atur dulu alamat 9router di Pengaturan › Gambar dan video › ChatGPT / OpenAI.')
    const key = keyOverride !== undefined ? keyOverride : getSecret('openai-image')
    if (key && !sendsKeySafely(base)) throw new LlmError(KEY_OVER_HTTP)
    return { provider, base, key, headers: {} }
  }
  const key = keyOverride !== undefined ? keyOverride : getSecret(provider)
  if (provider === 'openrouter') {
    // App attribution; OpenRouter asks apps without a public URL to send the title header.
    return { provider, base: 'https://openrouter.ai/api/v1', key, headers: { 'X-OpenRouter-Title': 'Bang Story', 'X-Title': 'Bang Story' } }
  }
  if (provider === 'groq') return { provider, base: 'https://api.groq.com/openai/v1', key, headers: {} }
  const base = (baseOverride ?? getSettings().customBaseUrl).trim().replace(/\/+$/, '')
  if (!base) throw new LlmError('Alamat endpoint custom belum diisi. Buka Pengaturan untuk menambahkannya.')
  if (key && !sendsKeySafely(base)) throw new LlmError(KEY_OVER_HTTP)
  return { provider, base, key, headers: {} }
}

function requireKey(c: Compat): void {
  if (c.provider !== 'custom' && c.provider !== 'router' && !c.key)
    throw new LlmError(`Kunci API ${nameOf(c.provider)} belum diatur. Buka Pengaturan untuk menambahkannya.`)
}

const KEY_PROBLEM = /api key|credential|unauthenticated|unauthori[sz]ed|user not found/i

function friendlyStatus(c: Compat, status: number, detail: string): string {
  const name = nameOf(c.provider)
  if (status === 401 || (status === 400 && KEY_PROBLEM.test(detail))) return `Kunci ${name} ditolak. Periksa kunci di Pengaturan.`
  if (status === 402) return `Saldo atau limit kredit ${name} habis. Isi ulang lalu coba lagi.`
  if (status === 403) return `${name} menolak permintaan ini: ${detail}`
  if (status === 404) return `Model atau layanan tidak ditemukan di ${name}: ${detail}`
  if (status === 408 || status === 504 || status === 524) return `${name} terlalu lama merespons. Coba lagi atau pilih model yang lebih cepat.`
  if (status === 413) return `Permintaan terlalu panjang untuk model ini. Pilih model dengan konteks lebih besar.`
  if (status === 429) return `${name} sedang membatasi permintaan (rate limit). Tunggu sebentar lalu coba lagi.`
  if (status >= 500) return `Server ${name} sedang bermasalah (${status}). Coba lagi nanti atau pilih model lain.`
  return `${name} menolak permintaan (${status}): ${detail}`
}

async function call<T>(c: Compat, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${c.base}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(c.key ? { Authorization: `Bearer ${c.key}` } : {}),
        ...c.headers,
        ...(init.headers ?? {})
      }
    })
  } catch (e) {
    if ((e as Error).name === 'TimeoutError') throw new LlmError(`${nameOf(c.provider)} terlalu lama merespons.`, 408)
    if ((e as Error).name === 'AbortError') throw e
    throw new LlmError(`Tidak bisa terhubung ke ${c.provider === 'custom' || c.provider === 'router' ? c.base : nameOf(c.provider)}: ${(e as Error).message}`)
  }
  if (!res.ok) {
    const detail = await readError(res)
    throw new LlmError(friendlyStatus(c, res.status, detail), res.status, detail)
  }
  return (await res.json()) as T
}

// ---------- model lists ----------

const perMillion = (v: unknown): number | null => {
  const n = Number(v)
  // Router models such as openrouter/auto report "-1" (variable price).
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6 * 10000) / 10000 : null
}

async function openRouterModels(): Promise<ModelOption[]> {
  const c = compat('openrouter')
  // Without parameters the list holds text-output models only.
  const r = await call<{ data: any[] }>(c, '/models')
  return r.data
    .filter((m) => !String(m.id).endsWith(':batch'))
    .filter((m) => !m.architecture?.output_modalities || m.architecture.output_modalities.includes('text'))
    .map((m): ModelOption => {
      const params: string[] = m.supported_parameters ?? []
      const priceIn = perMillion(m.pricing?.prompt)
      const priceOut = perMillion(m.pricing?.completion)
      const tags: string[] = []
      if (params.includes('structured_outputs') || params.includes('response_format')) tags.push('JSON')
      if (priceIn === 0 && priceOut === 0) tags.push('Gratis')
      if (m.reasoning || params.includes('reasoning')) tags.push('Reasoning')
      if (m.architecture?.input_modalities?.includes('image')) tags.push('Gambar')
      return {
        id: m.id,
        name: m.name ?? m.id,
        description: typeof m.description === 'string' ? m.description.slice(0, 280) : undefined,
        contextLength: m.context_length ?? m.top_provider?.context_length ?? null,
        priceIn,
        priceOut,
        tags
      }
    })
}

/** Groq lists speech and safety models next to chat models; keep the ones that write text. */
const GROQ_NOT_CHAT = /whisper|tts|orpheus|playai|guard|safeguard|embed/i

async function groqModels(): Promise<ModelOption[]> {
  const c = compat('groq')
  requireKey(c)
  const r = await call<{ data: { id: string; owned_by?: string; active?: boolean; context_window?: number; max_completion_tokens?: number }[] }>(c, '/models')
  return r.data
    .filter((m) => m.active !== false && !GROQ_NOT_CHAT.test(m.id))
    .map(
      (m): ModelOption => ({
        id: m.id,
        name: m.id,
        description: m.max_completion_tokens ? `Maks ${m.max_completion_tokens.toLocaleString('id-ID')} token keluaran` : undefined,
        contextLength: m.context_window ?? null,
        priceIn: null,
        priceOut: null,
        tags: m.owned_by ? [m.owned_by] : []
      })
    )
    .sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
}

async function customModels(provider: 'custom' | 'router' = 'custom'): Promise<ModelOption[]> {
  const c = compat(provider)
  const r = await call<{ data?: { id: string; owned_by?: string }[]; models?: { name?: string; model?: string; id?: string }[] }>(c, '/models')
  const list = r.data ?? r.models?.map((m) => ({ id: m.id ?? m.model ?? m.name ?? '', owned_by: undefined })) ?? []
  return list
    .filter((m) => m.id)
    .map((m) => ({ id: m.id, name: m.id, description: m.owned_by ? `Pemilik: ${m.owned_by}` : undefined, tags: [] }))
}

async function fetchModels(source: ModelSource): Promise<ModelOption[]> {
  switch (source) {
    case 'gemini':
      return gemini.listModels('text')
    case 'anthropic':
      return anthropic.listModels()
    case 'gemini-tts':
      return gemini.listModels('tts')
    case 'elevenlabs':
      return eleven.listModels()
    case 'openrouter':
      return openRouterModels()
    case 'groq':
      return groqModels()
    case 'custom':
      return customModels()
    case 'router':
      return customModels('router')
    case 'openai-image':
      return openaiImage.listModels()
  }
}

function cacheKey(source: ModelSource): string {
  if (source === 'custom') return `models:custom:${getSettings().customBaseUrl.trim()}`
  if (source === 'openai-image' || source === 'router') return `models:${source}:${getSettings().imageBaseUrl.trim()}`
  return `models:${source}`
}

export async function listModels(source: ModelSource, refresh = false): Promise<ModelList> {
  const key = cacheKey(source)
  const cached = readCache<ModelOption[]>(key)
  if (cached && !refresh && Date.now() - cached.updatedAt < STALE_MS) return { models: cached.value, fetchedAt: cached.updatedAt }
  const models = await fetchModels(source)
  const fetchedAt = writeCache(key, models)
  return { models, fetchedAt }
}

// ---------- key checks ----------

export async function testLlm(provider: LlmProvider, key?: string | null, baseUrl?: string): Promise<KeyTestResult> {
  if (provider === 'gemini') return gemini.testKey(key ?? undefined)
  if (provider === 'anthropic') return anthropic.testKey(key ?? undefined)
  try {
    const c = compat(provider, key, baseUrl)
    requireKey(c)
    if (provider === 'openrouter') {
      const r = await call<{
        data?: { limit_remaining?: number | null; usage?: number; is_free_tier?: boolean }
      }>(c, '/key')
      const d = r.data ?? {}
      const parts = ['Terhubung']
      if (d.limit_remaining != null) parts.push(`sisa limit kunci $${d.limit_remaining.toFixed(2)}`)
      else if (d.usage != null) parts.push(`terpakai $${d.usage.toFixed(2)}`)
      if (d.is_free_tier) parts.push('akun belum pernah top up, hanya model gratis dengan batas harian')
      return { ok: true, message: parts.join(' · ') }
    }
    // Groq refuses to list models with a bad key. OpenAI-compatible servers may list them to anyone, so the
    // key is checked on its own as well.
    const models = provider === 'groq' ? await groqModels() : await customModels(provider === 'router' ? 'router' : 'custom')
    if (provider === 'custom' || provider === 'router') {
      const refused = await keyRefusal(`${c.base}/chat/completions`, c.key, { messages: [{ role: 'user', content: '.' }], max_tokens: 1 })
      if (refused) return { ok: false, message: refused }
    }
    return { ok: true, message: `Terhubung · ${models.length} model tersedia` }
  } catch (e) {
    return { ok: false, message: (e as Error).message }
  }
}

// ---------- structured generation ----------

function contentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map((p) => (typeof p === 'string' ? p : (p?.text ?? ''))).join('')
  return ''
}

type Mode = 'json_schema' | 'json_object' | 'plain'

/** The model answered, but not with usable JSON; a stricter prompt in the next mode may fix it. */
class BadReply extends Error {}

/** A 4xx that says the model or its route cannot do this response format, so a simpler format is worth trying. */
function formatUnsupported(e: unknown): boolean {
  if (!(e instanceof LlmError)) return false
  if (![400, 404, 422].includes(e.status)) return false
  if (KEY_PROBLEM.test(e.detail) || /does not exist|model.*not found/i.test(e.detail)) return false
  if (e.status === 400) return true
  return /response_format|json|schema|structured|parameter|endpoint|support/i.test(e.detail)
}

interface ChatReply {
  text: string
  finishReason: string | null
  refusal: string | null
  error: string | null
}

type ChatChoice = {
  message?: { content?: unknown; refusal?: string | null }
  delta?: { content?: unknown; refusal?: string | null }
  finish_reason?: string | null
  error?: { message?: string }
}

/**
 * One chat completion, streamed. Without streaming a router sends nothing until the whole answer is written, which
 * for a long script takes slower models past any sensible fixed timeout; with it, every chunk proves the model is
 * still working. A server that ignores `stream` and answers with plain JSON is read the same way as before.
 */
async function chatCompletion(c: Compat, body: Record<string, unknown>, signal?: AbortSignal, stream = true): Promise<ChatReply> {
  const idle = new AbortController()
  // Without streaming nothing arrives until the end, so only the total cap applies.
  let timer = stream ? setTimeout(() => idle.abort(), IDLE_TIMEOUT_MS) : undefined
  const alive = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => idle.abort(), IDLE_TIMEOUT_MS)
  }
  const signals = [idle.signal, AbortSignal.timeout(GENERATE_TIMEOUT_MS), ...(signal ? [signal] : [])]
  const all = AbortSignal.any(signals)
  const tooSlow = (): LlmError => new LlmError(`${nameOf(c.provider)} terlalu lama merespons.`, 408)
  try {
    let res: Response
    try {
      res = await fetch(`${c.base}/chat/completions`, {
        method: 'POST',
        body: JSON.stringify(stream ? { ...body, stream: true } : body),
        signal: all,
        headers: {
          Accept: 'text/event-stream, application/json',
          'Content-Type': 'application/json',
          ...(c.key ? { Authorization: `Bearer ${c.key}` } : {}),
          ...c.headers
        }
      })
    } catch (e) {
      if (signal?.aborted) throw e
      if (all.aborted) throw tooSlow()
      throw new LlmError(`Tidak bisa terhubung ke ${c.provider === 'custom' || c.provider === 'router' ? c.base : nameOf(c.provider)}: ${(e as Error).message}`)
    }
    if (!res.ok) {
      const detail = await readError(res)
      // A route that cannot stream gets the same request without it.
      if (stream && [400, 422].includes(res.status) && /stream/i.test(detail)) {
        clearTimeout(timer)
        return chatCompletion(c, body, signal, false)
      }
      throw new LlmError(friendlyStatus(c, res.status, detail), res.status, detail)
    }
    const reply: ChatReply = { text: '', finishReason: null, refusal: null, error: null }
    const take = (r: { choices?: ChatChoice[]; error?: { message?: string } }): void => {
      if (r.error?.message) reply.error = r.error.message
      const choice = r.choices?.[0]
      if (!choice) return
      const part = choice.delta ?? choice.message
      reply.text += contentText(part?.content)
      if (part?.refusal) reply.refusal = part.refusal
      if (choice.finish_reason) reply.finishReason = choice.finish_reason
      if (choice.finish_reason === 'error') reply.error = choice.error?.message ?? 'error'
    }
    try {
      if (!(res.headers.get('content-type') ?? '').includes('text/event-stream')) {
        take(JSON.parse(await res.text()))
        return reply
      }
      const reader = res.body!.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        alive()
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          const data = line.trim()
          if (!data.startsWith('data:')) continue
          const payload = data.slice(5).trim()
          if (!payload || payload === '[DONE]') continue
          try {
            take(JSON.parse(payload))
          } catch {
            // A keep-alive or a vendor event that is not JSON.
          }
        }
      }
      return reply
    } catch (e) {
      if (signal?.aborted) throw e
      if (all.aborted) throw tooSlow()
      throw new LlmError(`Koneksi ke ${nameOf(c.provider)} terputus: ${(e as Error).message}`)
    }
  } finally {
    clearTimeout(timer)
  }
}

async function chatJson(c: Compat, model: string, system: string, prompt: string, schema: object, name: string, signal?: AbortSignal, images?: VisionImage[]): Promise<unknown> {
  requireKey(c)
  const schemaText = JSON.stringify(schema)
  const modes: Mode[] = ['json_schema', 'json_object', 'plain']
  let lastError: unknown = null
  for (const mode of modes) {
    // The schema is written out even when it is also sent as response_format: routers may drop that field without
    // an error (9router's Codex models do), and the model then guesses its own field names and shape.
    const sys = `${system}\n\nReply with ONE JSON object only (no markdown, no commentary) that matches this JSON Schema:\n${schemaText}`
    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: images?.length ? [{ type: 'text', text: prompt }, ...images.flatMap((i) => [{ type: 'text', text: i.label }, { type: 'image_url', image_url: { url: `data:${i.mimeType};base64,${i.data}` } }])] : prompt }
      ]
    }
    if (mode === 'json_schema') body.response_format = { type: 'json_schema', json_schema: { name, strict: true, schema } }
    if (mode === 'json_object') body.response_format = { type: 'json_object' }
    if (c.provider === 'openrouter' && mode === 'json_schema') {
      // Only route to providers that really enforce the schema, and let OpenRouter repair near-miss JSON.
      body.provider = { require_parameters: true }
      body.plugins = [{ id: 'response-healing' }]
    }
    try {
      const r = await chatCompletion(c, body, signal)
      // A 200 can still carry an error.
      if (r.error) throw new LlmError(`${nameOf(c.provider)} gagal: ${r.error}`, 400, r.error)
      if (r.refusal) throw new LlmError(`Model menolak permintaan: ${r.refusal}`, 403, r.refusal)
      const text = r.text
      if (!text.trim()) throw new BadReply(r.finishReason === 'length' ? 'length' : 'empty')
      try {
        return extractJson(text)
      } catch {
        throw new BadReply('not json')
      }
    } catch (e) {
      if (signal?.aborted) throw e
      lastError = e
      if (e instanceof BadReply || formatUnsupported(e)) continue
      throw e
    }
  }
  if (lastError instanceof LlmError) throw lastError
  if (lastError instanceof BadReply && lastError.message === 'length')
    throw new LlmError(`Jawaban model "${model}" terpotong sebelum selesai. Coba durasi video lebih pendek atau model dengan output lebih panjang.`)
  throw new LlmError(`Model "${model}" tidak menghasilkan JSON yang valid. Coba pilih model lain di Pengaturan.`)
}

export interface ActiveLlm {
  provider: LlmProvider
  model: string
}

export function activeLlm(): ActiveLlm {
  const s = getSettings()
  return { provider: s.llmProvider, model: s.llmModels[s.llmProvider]?.trim() ?? '' }
}

/** Generates a JSON object that follows `schema` with whichever LLM the user made active. */
export async function generateJson<T>(req: { system: string; prompt: string; schema: object; name: string; signal?: AbortSignal; maxOutputTokens?: number; images?: VisionImage[] }): Promise<T> {
  const { provider, model } = activeLlm()
  if (!model) throw new LlmError(`Pilih model ${nameOf(provider)} dulu di Pengaturan › Kunci API dan model.`)
  if (req.images) validateVisionImages(req.images)
  if (provider === 'gemini') return (await gemini.generateJson(model, req.system, req.prompt, req.schema, req.images, req.signal)) as T
  if (provider === 'anthropic') return (await anthropic.generateJson(model, req)) as T
  return (await chatJson(compat(provider), model, req.system, req.prompt, req.schema, req.name, req.signal, req.images)) as T
}
