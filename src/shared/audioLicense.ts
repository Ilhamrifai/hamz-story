// Which sounds a video uses and where each one came from, so a channel making many videos can answer a copyright
// claim. Shared because the export dialog lists exactly what the exporter mixes (allSoundEffects is the same track).
import type { Asset, AudioLicense, Clip, EditorSettings } from './types'
import { allSoundEffects } from './motionSound'

export const AUDIO_LICENSES: { id: string; label: string; hint: string; credit?: boolean }[] = [
  { id: 'pixabay', label: 'Pixabay Content License', hint: 'Boleh dipakai di video, kredit tidak wajib' },
  { id: 'mixkit', label: 'Mixkit Free License', hint: 'Boleh dipakai di video, kredit tidak wajib' },
  { id: 'yt-audio-library', label: 'YouTube Audio Library', hint: 'Cek kolom atribusi; sebagian wajib kredit', credit: true },
  { id: 'cc0', label: 'CC0 (domain publik)', hint: 'Bebas tanpa kredit' },
  { id: 'cc-by', label: 'CC BY', hint: 'Wajib cantumkan nama pembuat dan lisensinya', credit: true },
  { id: 'purchased', label: 'Dibeli atau langganan', hint: 'Simpan bukti pembelian atau lisensinya' },
  { id: 'own', label: 'Buatan sendiri', hint: 'Rekaman atau karya kamu' },
  { id: 'other', label: 'Lainnya', hint: 'Tulis nama lisensinya di kolom sumber' }
]

export const audioLicenseOf = (id: string) => AUDIO_LICENSES.find((l) => l.id === id)

export type AudioRole = 'music' | 'effect' | 'narration' | 'video'

export interface AudioUse {
  asset: Asset
  role: AudioRole
  /** Where it came from, in words for the user. */
  origin: string
  /** Made by the app or an AI service the user pays for, so there is no license to write down. */
  automatic: boolean
  /** Needs a license note (and, for credit licenses, a source) that is not there yet. */
  missing: boolean
  note: string
}

/** Normalises what the renderer sends: a license id from AUDIO_LICENSES, a short source and an optional https link. */
export function readAudioLicense(value: unknown): AudioLicense | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const license = typeof v.license === 'string' && audioLicenseOf(v.license) ? v.license : null
  if (!license) return null
  const source = typeof v.source === 'string' ? v.source.trim().slice(0, 300) : ''
  const url = typeof v.url === 'string' && /^https:\/\/\S+$/i.test(v.url.trim()) ? v.url.trim().slice(0, 500) : ''
  return { license, source, ...(url ? { url } : {}) }
}

function describe(asset: Asset, role: AudioRole): Pick<AudioUse, 'origin' | 'automatic' | 'note'> {
  const m = asset.meta
  if (m.synthMusic) return { origin: 'Musik dibuat aplikasi', automatic: true, note: 'Disusun dari kode di komputer ini. Bebas dipakai, tanpa kredit.' }
  if (m.motionSound && !m.motionSoundSource) return { origin: 'Efek bawaan aplikasi', automatic: true, note: 'Disintesis dari kode. Bebas dipakai, tanpa kredit.' }
  if (m.overlayAudio) return { origin: 'Suara video impor', automatic: false, note: 'Video dari komputer kamu. Catat dari mana dan lisensinya.' }
  if (m.ownAudioOf) return { origin: 'Suara asli video AI', automatic: true, note: 'Ikut ketentuan layanan yang membuat videonya.' }
  if (role === 'narration' && asset.provider === 'elevenlabs')
    return { origin: 'Suara AI ElevenLabs', automatic: true, note: 'Pemakaian komersial (monetisasi) butuh paket ElevenLabs berbayar.' }
  if (role === 'narration' && asset.provider === 'gemini') return { origin: 'Suara AI Gemini', automatic: true, note: 'Ikut ketentuan Gemini API.' }
  if (role === 'narration') return { origin: 'Rekaman narasi', automatic: true, note: '' }
  if (m.motionSoundSource || m.soundKind) return { origin: 'Perpustakaan efek suara', automatic: false, note: 'File unduhan kamu. Catat dari mana dan lisensinya.' }
  return { origin: role === 'music' ? 'Musik impor' : 'Efek suara impor', automatic: false, note: 'File dari komputer kamu. Catat dari mana dan lisensinya.' }
}

/** Every distinct sound the export will mix, music first, then effects, then narration. */
export function audioInventory(editor: EditorSettings, clips: Clip[], assets: Record<string, Asset>): AudioUse[] {
  const seen = new Set<string>()
  const uses: AudioUse[] = []
  const add = (id: string | null | undefined, role: AudioRole): void => {
    const asset = id ? assets[id] : undefined
    if (!asset || seen.has(asset.id)) return
    seen.add(asset.id)
    const info = describe(asset, asset.meta.ownAudioOf ? 'video' : role)
    const license = asset.meta.license
    const credit = license && audioLicenseOf(license.license)?.credit
    uses.push({ asset, role: asset.meta.ownAudioOf ? 'video' : role, ...info, missing: !info.automatic && (!license || (!!credit && !license.source)) })
  }
  add(editor.musicAssetId, 'music')
  for (const e of allSoundEffects(editor, clips, assets)) add(e.assetId, 'effect')
  for (const c of clips) add(c.audioAssetId, 'narration')
  return uses
}

/** Lines for the video description: only sounds whose license asks for credit, or that the user gave a source for. */
export function audioCredits(uses: AudioUse[]): string[] {
  return uses.flatMap(({ asset }) => {
    const l = asset.meta.license
    if (!l) return []
    const info = audioLicenseOf(l.license)
    if (!info?.credit && !l.source) return []
    if (l.license === 'own') return []
    const name = asset.prompt?.replace(/\.[a-z0-9]{2,4}$/i, '') || 'Audio'
    return [`${name}${l.source ? ` · ${l.source}` : ''} · ${info?.label ?? l.license}${l.url ? ` · ${l.url}` : ''}`]
  })
}
