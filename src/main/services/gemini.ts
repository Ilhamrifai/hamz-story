import { GoogleGenAI } from '@google/genai'
import { GEMINI_LIBRARY_VOICES, GEMINI_VOICES, geminiVoiceName, geminiVoiceTone } from '@shared/models'
import { VOICE_STYLES } from '@shared/speech'
import type { KeyTestResult, ModelOption, VoiceOption } from '@shared/types'
import { getSecret, requireSecret } from '../secrets'
import { getSettings, readCache, writeCache } from '../settings'
import { isWav, pcmToWav } from './audio'
import { extractJson } from './json'
import type { VisionImage } from './vision'

type KeyUse = 'text' | 'tts'

/**
 * Narration may have its own key (separate quota or billing from story writing). Without one it shares the
 * story key, so setups from before the split keep working.
 */
function keyFor(use: KeyUse): string {
  return (use === 'tts' && getSecret('gemini-tts')) || requireSecret('gemini')
}

/**
 * Gemini answers 503 "high demand" (and the odd 500/502/504) for minutes at a time on busy models; a few
 * spaced retries usually get through, so the user does not have to press the button again. Quota errors
 * (429) are not retried: a spent daily quota will not come back within seconds.
 */
const RETRY = { attempts: 4, initialDelay: 2, maxDelay: 20, httpStatusCodes: [500, 502, 503, 504] }

function client(key: string): GoogleGenAI {
  return new GoogleGenAI({ apiKey: key, httpOptions: { retryOptions: RETRY } })
}

function friendly(e: unknown, use: KeyUse = 'text'): Error {
  const msg = (e as Error)?.message ?? String(e)
  if (/API key not valid|API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg))
    return new Error(`Kunci ${use === 'tts' ? 'Gemini TTS' : 'Gemini'} ditolak. Periksa kunci di Pengaturan.`)
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) return new Error('Kuota Gemini habis atau terlalu banyak permintaan. Coba lagi sebentar.')
  if (/UNAVAILABLE|high demand|overloaded|INTERNAL|\b50[0234]\b/i.test(msg))
    return new Error(
      `Server Google Gemini sedang sibuk (bukan masalah di aplikasi atau kuncimu). Sudah dicoba ulang otomatis, tapi masih penuh. Coba lagi beberapa menit lagi, atau pilih model ${use === 'tts' ? 'suara' : 'cerita'} lain di Pengaturan.`
    )
  if (/not found|404/i.test(msg)) return new Error(`Model Gemini tidak tersedia untuk kunci ini: ${msg}`)
  return new Error(`Gemini gagal: ${msg}`)
}

/** Checks one stored key as is: the narration key is tested on its own, never through the story key. */
export async function testKey(key?: string, use: KeyUse = 'text'): Promise<KeyTestResult> {
  const k = key ?? getSecret(use === 'tts' ? 'gemini-tts' : 'gemini')
  if (!k) return { ok: false, message: 'Kunci belum diatur' }
  try {
    const pager = await client(k).models.list({ config: { pageSize: 50 } })
    return { ok: true, message: `Terhubung · ${pager.page.length}+ model tersedia` }
  } catch (e) {
    return { ok: false, message: friendly(e, use).message }
  }
}

const NOT_TEXT = /tts|embedding|imagen|image|veo|native-audio|live|aqa|transcribe|robotics|computer-use|lyria/i

/** Live model list: 'text' models for writing stories, or 'tts' models for narration. */
export async function listModels(kind: 'text' | 'tts'): Promise<ModelOption[]> {
  const out: ModelOption[] = []
  try {
    const pager = await client(keyFor(kind)).models.list({ config: { pageSize: 200 } })
    for await (const m of pager) {
      const id = (m.name ?? '').replace(/^models\//, '')
      if (!id) continue
      const actions = m.supportedActions ?? []
      if (!actions.includes('generateContent')) continue
      const isTts = /tts/i.test(id)
      if (kind === 'tts' ? !isTts : NOT_TEXT.test(id)) continue
      out.push({
        id,
        name: m.displayName || id,
        description: m.description?.slice(0, 280),
        contextLength: m.inputTokenLimit ?? null,
        priceIn: null,
        priceOut: null,
        tags: kind === 'text' && id.startsWith('gemini') ? ['JSON'] : []
      })
    }
  } catch (e) {
    throw friendly(e, kind)
  }
  // Gemini models first, newest versions first (3.8 before 3.5 before 2.5).
  return out.sort((a, b) => {
    const ga = a.id.startsWith('gemini') ? 0 : 1
    const gb = b.id.startsWith('gemini') ? 0 : 1
    return ga - gb || b.id.localeCompare(a.id, 'en', { numeric: true })
  })
}

/** Structured JSON output; falls back to schema-in-prompt for models without JSON mode (e.g. Gemma). */
export async function generateJson(model: string, system: string, prompt: string, schema: object, images?: VisionImage[], signal?: AbortSignal): Promise<unknown> {
  const ai = client(keyFor('text'))
  const contents = images?.length ? [{ text: prompt }, ...images.flatMap((i) => [{ text: i.label }, { inlineData: { mimeType: i.mimeType, data: i.data } }])] : prompt
  try {
    const res = await ai.models.generateContent({
      model,
      contents,
      config: { systemInstruction: system, responseMimeType: 'application/json', responseJsonSchema: schema, abortSignal: signal }
    })
    return JSON.parse(res.text ?? '')
  } catch (e) {
    const msg = (e as Error)?.message ?? ''
    if (signal?.aborted || !/json|schema|mime|not supported|INVALID_ARGUMENT|Unexpected token|Expected/i.test(msg)) throw friendly(e)
  }
  try {
    const res = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: `${system}\n\nReply with ONE JSON object only (no markdown, no commentary) that matches this JSON Schema:\n${JSON.stringify(schema)}`,
        abortSignal: signal
      }
    })
    return extractJson(res.text ?? '')
  } catch (e) {
    throw friendly(e)
  }
}

/**
 * Structured JSON about a piece of audio. Gemini hears audio, the other providers here do not, so this is called directly
 * rather than through the active LLM. A narration-only setup (just the TTS key) can still use it.
 */
export async function listenJson(model: string, system: string, prompt: string, schema: object, audio: { mimeType: string; data: string }, signal?: AbortSignal): Promise<unknown> {
  const key = getSecret('gemini') || getSecret('gemini-tts')
  if (!key) throw new Error('Referensi audio butuh kunci Gemini, karena hanya Gemini yang bisa mendengar audio. Isi kuncinya di Pengaturan.')
  const contents = [{ text: prompt }, { inlineData: { mimeType: audio.mimeType, data: audio.data } }]
  try {
    const res = await client(key).models.generateContent({ model, contents, config: { systemInstruction: system, responseMimeType: 'application/json', responseJsonSchema: schema, abortSignal: signal } })
    return JSON.parse(res.text ?? '')
  } catch (e) {
    if (signal?.aborted) throw new Error('Analisis audio dibatalkan atau terlalu lama.')
    if (e instanceof SyntaxError) throw new Error('Gemini mengirim jawaban yang tidak lengkap. Coba analisis lagi.')
    throw friendly(e)
  }
}

/** An answer written from a live Google Search: the pages Google used, and which parts of the text each one backs. */
export interface GroundedAnswer {
  text: string
  pages: { uri: string; title: string }[]
  supports: { text: string; pages: number[] }[]
}

const BILLING = 'Pencarian Google di Gemini butuh billing aktif di Google AI Studio (setelah itu ada jatah gratis bulanan)'

/**
 * Tells why a search was refused with 429. Google sometimes names the quota ("Quota exceeded for metric: …,
 * limit: 0"; limit 0 = the tier never had it), but often only says "exceeded your current quota". Then one
 * plain call without the search tool tells "this tier gets no search" from "the key is out of quota".
 */
async function searchRefusal(ai: GoogleGenAI, model: string, msg: string): Promise<string> {
  const hits = [...msg.matchAll(/Quota exceeded for metric:\s*([^,\s]+),\s*limit:\s*(\d+)/gi)]
  if (hits.some((h) => h[2] === '0')) return `tier kuncimu tidak dapat jatah pencarian Google (batas 0). ${BILLING}`
  if (hits.length) return `jatah ${hits[0][1].split('/').pop()} habis (batas ${hits[0][2]}). Coba lagi besok`
  try {
    await ai.models.generateContent({ model, contents: 'Reply with OK.' })
    return `${model} bisa dipakai biasa, tapi pencarian Google-nya ditolak: tier kuncimu tidak dapat jatah pencarian. ${BILLING}`
  } catch (e) {
    if (/RESOURCE_EXHAUSTED|429/i.test((e as Error)?.message ?? '')) return `kuota Gemini kuncimu untuk ${model} sedang habis, bukan cuma pencarian. Coba lagi nanti`
    return 'kuota habis atau terlalu banyak permintaan'
  }
}

/**
 * Plain text with Google Search as a tool. The sources come from the grounding metadata (pages Google actually
 * returned), never from the text, which a model may fill with links that do not exist.
 */
export async function searchGrounded(model: string, prompt: string): Promise<GroundedAnswer> {
  const ai = client(keyFor('text'))
  try {
    const res = await ai.models.generateContent({ model, contents: prompt, config: { tools: [{ googleSearch: {} }] } })
    const meta = res.candidates?.[0]?.groundingMetadata
    return {
      text: res.text ?? '',
      pages: (meta?.groundingChunks ?? []).map((c) => ({ uri: c.web?.uri ?? '', title: c.web?.title ?? '' })),
      supports: (meta?.groundingSupports ?? []).map((s) => ({ text: s.segment?.text ?? '', pages: s.groundingChunkIndices ?? [] }))
    }
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e)
    if (!/RESOURCE_EXHAUSTED|429/i.test(msg)) throw friendly(e)
    console.warn(`[search] ${model} refused: ${msg.slice(0, 600)}`)
    throw new Error(await searchRefusal(ai, model, msg))
  }
}

/** Speaks one narration line in a delivery style (VOICE_STYLES). Returns a WAV file (24 kHz mono 16-bit). */
export async function speak(text: string, voice: string, languageCode: string, signal?: AbortSignal, style = VOICE_STYLES[0].style): Promise<Buffer> {
  try {
    const res = await client(keyFor('tts')).models.generateContent({
      model: getSettings().geminiTtsModel,
      contents: [
        {
          role: 'user',
          parts: [{ text, speechMetadata: { style } }]
        }
      ],
      config: {
        abortSignal: signal,
        responseModalities: ['AUDIO'],
        speechConfig: {
          languageCode,
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }
        }
      }
    })
    const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)
    if (!part?.inlineData?.data) throw new Error('Gemini tidak mengirim audio')
    const bytes = Buffer.from(part.inlineData.data, 'base64')
    if (isWav(bytes)) return bytes
    const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType ?? '')?.[1] ?? 24000)
    return pcmToWav(bytes, rate)
  } catch (e) {
    if (signal?.aborted) throw new Error('Dibatalkan')
    throw friendly(e, 'tts')
  }
}

interface LibraryVoice {
  id?: string
  name?: string
  display_name?: string
  displayName?: string
  description?: string
  persona?: string | string[]
  language_code?: string
  languageCode?: string
}

/**
 * Prebuilt voices from Gemini's Voice Library (GET /v1beta/voices), kept for a day. Falls back to the
 * voices the app ships samples for, plus the classic 30, when the list cannot be fetched.
 */
export async function listVoices(): Promise<VoiceOption[]> {
  const cached = readCache<VoiceOption[]>('voices:gemini')
  if (cached && Date.now() - cached.updatedAt < 24 * 60 * 60 * 1000 && cached.value.length) return cached.value
  const fallback = (): VoiceOption[] => [
    ...GEMINI_LIBRARY_VOICES.map((v) => ({ id: v.id, name: v.name, description: v.tone })),
    ...GEMINI_VOICES.map((v) => ({ id: v.id, name: v.id, description: v.tone }))
  ]
  try {
    const out: VoiceOption[] = []
    let page = ''
    for (let i = 0; i < 10; i++) {
      const url = `https://generativelanguage.googleapis.com/v1beta/voices?type=prebuilt&page_size=1000${page ? `&page_token=${encodeURIComponent(page)}` : ''}`
      const res = await fetch(url, { headers: { 'x-goog-api-key': keyFor('tts') } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const body = (await res.json()) as { voices?: LibraryVoice[]; next_page_token?: string; nextPageToken?: string }
      for (const v of body.voices ?? []) {
        const id = (v.id ?? v.name ?? '').replace(/^voices\//, '')
        if (!id) continue
        const persona = Array.isArray(v.persona) ? v.persona.join(', ') : v.persona
        out.push({ id, name: v.display_name ?? v.displayName ?? geminiVoiceName(id), description: geminiVoiceTone(id) ?? persona ?? v.description?.slice(0, 80) ?? '' })
      }
      page = body.next_page_token ?? body.nextPageToken ?? ''
      if (!page) break
    }
    if (!out.length) return fallback()
    // Voices with a bundled sample first, then the classic set, then the rest of the library.
    const rank = (id: string): number => (GEMINI_LIBRARY_VOICES.some((v) => v.id === id) ? 0 : GEMINI_VOICES.some((v) => v.id === id) ? 1 : 2)
    out.sort((a, b) => rank(a.id) - rank(b.id))
    writeCache('voices:gemini', out)
    return out
  } catch (e) {
    console.warn('[gemini] voice list:', (e as Error).message)
    return fallback()
  }
}
