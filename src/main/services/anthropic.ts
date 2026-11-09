import type { KeyTestResult, ModelOption } from '@shared/types'
import { getSecret } from '../secrets'
import { extractJson, OutputLimitError } from './json'
import type { VisionImage } from './vision'

const BASE = 'https://api.anthropic.com/v1'
const VERSION = '2023-06-01'
const IDLE_MS = 150_000
const TOTAL_MS = 15 * 60_000

class AnthropicError extends Error {
  constructor(message: string, readonly status = 0, readonly detail = '') { super(message) }
}

function keyFor(override?: string): string {
  const key = override ?? getSecret('anthropic')
  if (!key?.trim()) throw new Error('Kunci API Claude belum diatur. Buka Pengaturan › Penyusun cerita › Claude (Anthropic).')
  return key.trim()
}

function headers(key: string): Record<string, string> {
  return { 'x-api-key': key, 'anthropic-version': VERSION, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }
}

async function refusal(response: Response, key: string): Promise<AnthropicError> {
  // Some gateways echo a request in errors; keep the secret out of both messages and fallback details.
  const raw = await response.text().catch(() => '')
  let detail = ''
  try { const body = JSON.parse(raw); detail = String(body?.error?.message ?? '') } catch { /* Ignore non-JSON error pages. */ }
  detail = detail.replaceAll(key, '[kunci disembunyikan]').replace(/sk-ant-[\w-]+/g, '[kunci disembunyikan]').slice(0, 350)
  const status = response.status
  const message = status === 401 ? 'API key Claude ditolak. Periksa kunci Anthropic di Pengaturan.'
    : status === 402 ? 'Saldo API Claude tidak cukup. Periksa billing Anthropic.'
      : status === 403 ? 'Akun API Claude tidak memiliki izin untuk permintaan ini.'
        : status === 404 ? 'Model Claude tidak tersedia untuk akun ini. Segarkan daftar model lalu pilih kembali.'
          : status === 429 ? 'API Claude sedang membatasi permintaan atau kuota akun habis. Periksa limit Anthropic dan coba lagi nanti.'
            : status >= 500 ? `Layanan Claude sedang bermasalah (HTTP ${status}). Coba lagi nanti.`
              : `Claude menolak permintaan (HTTP ${status})${detail ? `: ${detail}` : '.'}`
  return new AnthropicError(message, status, detail)
}

interface ModelPage {
  data?: { id: string; display_name?: string; max_input_tokens?: number }[]
  has_more?: boolean
  last_id?: string
}

/** Authentication is checked with the model catalog, so saving/testing a key generates no paid answer. */
export async function listModels(override?: string): Promise<ModelOption[]> {
  const key = keyFor(override)
  const models = new Map<string, ModelOption>()
  const seen = new Set<string>()
  let cursor = ''
  for (let page = 0; page < 20; page++) {
    const url = `${BASE}/models?limit=100${cursor ? `&after_id=${encodeURIComponent(cursor)}` : ''}`
    let response: Response
    try { response = await fetch(url, { headers: headers(key), redirect: 'error', signal: AbortSignal.timeout(20_000) }) }
    catch { throw new Error('Tidak bisa mengambil daftar model Claude. Periksa koneksi lalu coba lagi.') }
    if (!response.ok) throw await refusal(response, key)
    const data = await response.json() as ModelPage
    if (!Array.isArray(data.data)) throw new Error('Claude tidak mengirim daftar model yang valid.')
    for (const model of data.data) if (typeof model.id === 'string' && model.id.startsWith('claude-'))
      models.set(model.id, { id: model.id, name: model.display_name || model.id, contextLength: model.max_input_tokens ?? null, priceIn: null, priceOut: null, tags: ['Claude'] })
    if (!data.has_more) return [...models.values()]
    if (!data.last_id || seen.has(data.last_id)) throw new Error('Daftar model Claude belum lengkap. Coba segarkan lagi.')
    seen.add(data.last_id)
    cursor = data.last_id
  }
  throw new Error('Daftar model Claude terlalu panjang. Coba segarkan lagi.')
}

export async function testKey(override?: string): Promise<KeyTestResult> {
  try {
    const models = await listModels(override)
    return { ok: models.length > 0, message: models.length ? `Terhubung · ${models.length} model Claude tersedia` : 'Kunci diterima, tetapi belum ada model Claude yang tersedia untuk akun ini.' }
  } catch (error) { return { ok: false, message: (error as Error).message } }
}

interface Block { type?: string; name?: string; text?: string; input?: unknown }
interface Message { content?: Block[]; stop_reason?: string | null }
interface Reply { text: string; tool: unknown; reason: string | null }

function fromMessage(message: Message, toolName: string): Reply {
  const tool = message.content?.find((block) => block.type === 'tool_use' && block.name === toolName)
  return { text: (message.content ?? []).filter((block) => block.type === 'text').map((block) => block.text ?? '').join(''), tool: tool?.input, reason: message.stop_reason ?? null }
}

async function message(key: string, body: Record<string, unknown>, toolName: string, signal?: AbortSignal): Promise<Reply> {
  const idle = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const alive = (): void => { clearTimeout(timer); timer = setTimeout(() => idle.abort(), IDLE_MS) }
  alive()
  const combined = AbortSignal.any([idle.signal, AbortSignal.timeout(TOTAL_MS), ...(signal ? [signal] : [])])
  try {
    const response = await fetch(`${BASE}/messages`, { method: 'POST', headers: headers(key), redirect: 'error', body: JSON.stringify({ ...body, stream: true }), signal: combined })
    if (!response.ok) throw await refusal(response, key)
    if (!(response.headers.get('content-type') ?? '').includes('text/event-stream')) return fromMessage(await response.json() as Message, toolName)
    if (!response.body) throw new Error('Claude tidak mengirim jawaban.')
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const blocks = new Map<number, { block: Block; json: string }>()
    let reason: string | null = null
    let complete = false
    const take = (line: string): void => {
      if (!line.startsWith('data:')) return
      const payload = line.slice(5).trim()
      if (!payload) return
      const event = JSON.parse(payload) as {
        type: string; index?: number; content_block?: Block
        delta?: { type?: string; text?: string; partial_json?: string; stop_reason?: string }
      }
      if (event.type === 'error') throw new Error('Claude menghentikan aliran jawaban. Coba lagi nanti.')
      if (event.type === 'content_block_start' && event.index !== undefined && event.content_block) blocks.set(event.index, { block: { ...event.content_block }, json: '' })
      if (event.type === 'content_block_delta' && event.index !== undefined) {
        const current = blocks.get(event.index)
        if (current && event.delta?.type === 'text_delta') current.block.text = (current.block.text ?? '') + (event.delta.text ?? '')
        if (current && event.delta?.type === 'input_json_delta') current.json += event.delta.partial_json ?? ''
      }
      if (event.type === 'message_delta' && event.delta?.stop_reason) reason = event.delta.stop_reason
      if (event.type === 'message_stop') complete = true
    }
    let buffer = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        alive()
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) take(line.trim())
      }
      buffer += decoder.decode()
      if (buffer.trim()) take(buffer.trim())
      if (!complete) throw new Error('Koneksi Claude terputus sebelum jawaban selesai. Coba ulangi.')
      const content = [...blocks.values()].map(({ block, json }) => ({ ...block, ...(reason !== 'max_tokens' && json && block.type === 'tool_use' ? { input: JSON.parse(json) } : {}) }))
      return fromMessage({ content, stop_reason: reason }, toolName)
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
  } catch (error) {
    if (signal?.aborted) throw new Error('Permintaan Claude dibatalkan.')
    if (combined.aborted) throw new Error('Claude terlalu lama merespons. Coba lagi atau pilih model yang lebih cepat.')
    if (error instanceof AnthropicError) throw error
    // Never include transport exceptions: they may contain headers or fragments of the request.
    throw new Error('Jawaban Claude tidak selesai atau tidak dapat dibaca. Periksa koneksi lalu coba lagi.')
  } finally { clearTimeout(timer) }
}

export async function generateJson(model: string, request: { system: string; prompt: string; schema: object; name: string; signal?: AbortSignal; maxOutputTokens?: number; images?: VisionImage[] }): Promise<unknown> {
  const key = keyFor()
  // Keep older models within their output limits. Requests always stream, so a large ceiling cannot hit an HTTP
  // timeout, and max_tokens is only a ceiling: billing follows what the model actually writes.
  const outputCap = /^claude-3-(haiku|sonnet|opus)-/.test(model) ? 4096 : /^claude-3-5-/.test(model) ? 8192
    : /^claude-opus-4(-1)?(-\d{8})?$/.test(model) ? 32_000 : 64_000
  const requested = request.maxOutputTokens ?? 8192
  if (!Number.isInteger(requested) || requested < 1) throw new Error('Batas panjang jawaban Claude tidak valid.')
  // Claude 5-generation and Fable models think before answering even when `thinking` is omitted, and those tokens
  // count toward max_tokens. Without headroom a long animation was cut off before its code was finished.
  const thinksByDefault = /^claude-(fable|mythos|opus-5|sonnet-5|haiku-5)/.test(model)
  const maxTokens = Math.min(requested + (thinksByDefault ? 32_000 : 0), outputCap)
  const toolName = /^[a-zA-Z0-9_-]{1,64}$/.test(request.name) ? request.name : 'structured_result'
  const system = `${request.system}\n\nReturn ONE JSON object matching this schema, with no markdown or commentary:\n${JSON.stringify(request.schema)}`
  for (const mode of ['schema', 'tool', 'plain'] as const) {
    const content = request.images?.length ? [{ type: 'text', text: request.prompt }, ...request.images.flatMap((i) => [{ type: 'text', text: i.label }, { type: 'image', source: { type: 'base64', media_type: i.mimeType, data: i.data } }])] : request.prompt
    const body: Record<string, unknown> = { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content }] }
    if (mode === 'schema') body.output_config = { format: { type: 'json_schema', schema: request.schema } }
    if (mode === 'tool') {
      body.tools = [{ name: toolName, description: 'Submit the requested structured result.', input_schema: request.schema }]
      body.tool_choice = { type: 'tool', name: toolName }
    }
    let reply: Reply
    try { reply = await message(key, body, toolName, request.signal) }
    catch (error) {
      // Older Claude models can lack output_config; never retry auth, billing, model or quota failures.
      if (mode !== 'plain' && error instanceof AnthropicError && error.status === 400 && /output_config|json_schema|schema|tool_choice|tools|structured|unsupported|not supported|extra inputs/i.test(error.detail)) continue
      throw error
    }
    if (reply.reason === 'max_tokens') throw new OutputLimitError(`Jawaban Claude terpotong pada batas ${maxTokens.toLocaleString('id-ID')} token untuk satu respons. Ini bukan pesan saldo habis. Sederhanakan arahan atau pilih model lain.`)
    if (reply.reason === 'refusal') throw new Error('Claude menolak permintaan ini. Sesuaikan ide lalu coba lagi.')
    if (!['end_turn', 'tool_use', 'stop_sequence'].includes(reply.reason ?? '')) throw new Error('Claude belum menyelesaikan jawaban. Coba lagi.')
    if (mode === 'tool' && reply.tool && typeof reply.tool === 'object' && !Array.isArray(reply.tool)) return reply.tool
    try { return extractJson(reply.text) } catch { /* A forced tool may repair an older model's plain JSON. */ }
  }
  throw new Error('Claude tidak menghasilkan JSON yang valid. Coba lagi atau pilih model Claude lain.')
}
