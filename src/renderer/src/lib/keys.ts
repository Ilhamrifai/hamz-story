import type { ApiProvider, KeyStatus, TtsProvider } from '@shared/types'

export const TTS_NAMES: Record<TtsProvider, string> = { gemini: 'Gemini TTS', elevenlabs: 'ElevenLabs' }

/**
 * The key Gemini narration really uses: its own key when one is saved, otherwise the story key
 * (`shared`), mirroring `keyFor` in the main process.
 */
export function geminiTtsKey(statusOf: (p: ApiProvider) => KeyStatus | undefined): { status: KeyStatus | undefined; shared: boolean } {
  const own = statusOf('gemini-tts')
  return own?.configured ? { status: own, shared: false } : { status: statusOf('gemini'), shared: true }
}

/**
 * Whether each narrator voice service can be used: it needs a saved key that did not fail its last check.
 * `reason` says why not, for disabled options.
 */
export function ttsReadiness(keys: KeyStatus[]): Record<TtsProvider, { ok: boolean; reason: string | null }> {
  const one = (p: TtsProvider): { ok: boolean; reason: string | null } => {
    const statusOf = (q: ApiProvider): KeyStatus | undefined => keys.find((x) => x.provider === q)
    const k = p === 'gemini' ? geminiTtsKey(statusOf).status : statusOf(p)
    const name = p === 'gemini' ? 'Gemini' : 'ElevenLabs'
    if (!k?.configured) return { ok: false, reason: `Kunci ${name} belum diisi` }
    if (k.lastOk === false) return { ok: false, reason: `Kunci ${name} tidak valid` }
    return { ok: true, reason: null }
  }
  return { gemini: one('gemini'), elevenlabs: one('elevenlabs') }
}

/** The preferred provider when it is usable, otherwise another usable one, otherwise the preferred one anyway. */
export function usableTts(preferred: TtsProvider, keys: KeyStatus[]): TtsProvider {
  const ready = ttsReadiness(keys)
  if (ready[preferred].ok) return preferred
  const other: TtsProvider = preferred === 'gemini' ? 'elevenlabs' : 'gemini'
  return ready[other].ok ? other : preferred
}
