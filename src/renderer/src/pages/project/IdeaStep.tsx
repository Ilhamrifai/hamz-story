import { useEffect, useRef, useState } from 'react'
import { Bot, Play, Sparkles, Square } from 'lucide-react'
import { getImageModel } from '@shared/higgsfield'
import { FLOW_SKILL_IMAGE_MODELS } from '@shared/gflow'
import { CLIP_PACES, DURATIONS, LANGUAGES, clipEstimateFor, llmName } from '@shared/models'
import { getStyle } from '@shared/styles'
import { VOICE_PACES, VOICE_STYLES, voicePaceOf, voiceStyleOf } from '@shared/speech'
import { FOLLOW_LINE_MAX, SCRIPT_TRACKS, scriptTrackOf, trackTakesFollowLine } from '@shared/scriptTrack'
import { affiliateBriefError, emptyAffiliateBrief, MAX_PRODUCT_PHOTOS } from '@shared/affiliate'
import type { KeyStatus, LlmProvider, TtsProvider, VoiceOption } from '@shared/types'
import { Select } from '../../components/Select'
import { AffiliateBriefFields } from '../../components/AffiliateBriefFields'
import { ProductPhotoPicker } from '../../components/ProductPhotoPicker'
import { StylePicker } from '../../components/StylePicker'
import { Button, Chip, Field, Segmented, confirmDialog, cx, inputCls } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useElapsed, useVisualsProgress } from '../../lib/progress'
import { SavePresetButton } from './SavePresetButton'
import { geminiPreview } from '../../lib/voicePreviews'
import { TTS_NAMES, ttsReadiness, usableTts } from '../../lib/keys'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'
import { ModelSection } from './ModelSection'
import { ResearchPanel } from './ResearchPanel'
import { VideoReferencePanel } from './VideoReferencePanel'
import { ExplainerOptions } from './ExplainerOptions'
import { OpenMotionOptions } from './OpenMotionMaker'
import { HikmahOptions } from './HikmahOptions'
import { CartoonRosterPanel } from './CartoonRosterPanel'
import { IdeaSuggestions } from '../../components/IdeaSuggestions'
import { CARTOON_SCENE_SEC } from '@shared/cartoon'
import { CARTOON_APPROACHES, STORY_PRESETS, STORY_PRESET_INFO } from '@shared/cinematic'
import { COOKING_DURATIONS, COOKING_SCENES, cookingScene, cookingSegmentCount, cookingSegmentSec } from '@shared/cooking'
import { GEO_DURATIONS } from '@shared/geo'
import { EDITORIAL_MAX_SECONDS } from '@shared/editorial'
import { explainerPlan } from '@shared/explainer'

import { HIKMAH_DURATIONS, projectHadith, hadithReference } from '@shared/hadith'

/** How the motion cartoon draws its people. Daily is the office-life look: big white round heads, real clothes, tags. */
const CARTOON_LOOKS = [
  { id: 'standard', label: 'Biasa', hint: 'Tokoh kartun berwarna kulit dengan baju polos.' },
  { id: 'classic', label: 'Klasik', hint: 'Wajah putih bulat, kamera lebih dramatis, tokoh berpose dan membawa barang, spanduk slogan, dan caption satu kata. Tokohnya tetap ciptaan sendiri.' },
  { id: 'daily', label: 'Keseharian', hint: 'Kepala bulat putih besar, baju sesuai peran (kemeja, batik, jas, seragam satpam, ojol, dokter), tanda pengenal, kantor, lobi, dan ruang rapat, ruang bos, pantry, kamar kos, parkiran, tag emas di atas kepala untuk gaji atau harga, serta ekspresi tiap tokoh di setiap ketukan.' },
  { id: 'flat', label: 'Datar 2D', hint: 'Kartun datar seperti video cerita animasi: tokoh kepala bulat, latar lukisan (sawah, jalan kampung, kamar bersorot lampu, pasar, kantor), panggung gelap bersorot dan papan tulis untuk hitungan, plus gelembung pikiran, balon ucapan, label harga, grafik, catatan tempel, dan kalender musim. Dirender 2D di komputer ini.' }
] as const

/** One sample plays at a time, from the list rows or the button beside the picker. */
function usePreviewPlayer(): { playing: string | null; toggle: (id: string, url: string) => void } {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  useEffect(() => () => audio.current?.pause(), [])
  return {
    playing,
    toggle: (id, url) => {
      audio.current?.pause()
      if (playing === id) return setPlaying(null)
      const a = new Audio(url)
      a.onended = () => setPlaying(null)
      audio.current = a
      setPlaying(id)
      void a.play().catch(() => setPlaying(null))
    }
  }
}

function VoicePicker({ provider, value, onChange }: { provider: TtsProvider; value: string; onChange: (v: string) => void }) {
  const [voices, setVoices] = useState<VoiceOption[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const player = usePreviewPlayer()

  useEffect(() => {
    setVoices(null)
    setError(null)
    window.api.settings
      .voices(provider)
      .then((list) => {
        // Gemini samples ship with the app; ElevenLabs sends its own preview links.
        const v = provider === 'gemini' ? list.map((x) => ({ ...x, previewUrl: x.previewUrl ?? geminiPreview(x.id, x.name) })) : list
        setVoices(v)
        if (!v.some((x) => x.id === value) && v[0]) onChange(v[0].id)
      })
      .catch((e) => setError(errorText(e)))
  }, [provider])

  const urlOf = (id: string): string | null => voices?.find((v) => v.id === id)?.previewUrl ?? null
  const current = voices?.find((v) => v.id === value)

  const playButton = (id: string, size: 'row' | 'field') => {
    const url = urlOf(id)
    if (!url) return null
    const on = player.playing === id
    return (
      <button
        type="button"
        aria-label={on ? 'Hentikan contoh suara' : 'Dengarkan contoh suara'}
        title={on ? 'Hentikan' : 'Dengarkan contoh'}
        onClick={() => player.toggle(id, url)}
        className={cx(
          'flex shrink-0 items-center justify-center rounded-full border transition-colors',
          size === 'row' ? 'size-7' : 'size-12 rounded-xl',
          on ? 'border-accent bg-accent text-white' : 'border-line-2 bg-surface text-ink hover:border-ink-2'
        )}
      >
        {on ? <Square className="size-3.5" fill="currentColor" /> : <Play className="ml-px size-3.5" fill="currentColor" />}
      </button>
    )
  }

  if (error) return <p className="flex h-12 flex-1 items-center rounded-xl bg-bad-soft px-3.5 text-[13px] text-bad-ink">{error}</p>
  return (
    <>
      <Select
        label="Suara narator"
        size="lg"
        value={value}
        onChange={onChange}
        disabled={!voices}
        className="flex-1"
        menuWidth={380}
        renderAction={(o) => playButton(o.value, 'row')}
        options={
          voices
            ? voices.map((v) =>
                // Gemini tones are short; ElevenLabs labels are longer, so they go on a second line.
                provider === 'gemini' ? { value: v.id, label: v.name, hint: v.description || undefined } : { value: v.id, label: v.name, note: v.description || undefined }
              )
            : [{ value, label: 'Memuat daftar suara…' }]
        }
      />
      {current && playButton(current.id, 'field')}
    </>
  )
}

export function IdeaStep() {
  const { project, clips, assets, updateProject, updateEditor, flush, load } = useProject()
  const { toast, go } = useApp()
  const [busy, setBusy] = useState(false)
  const [referenceBusy, setReferenceBusy] = useState(false)
  const composeElapsed = useElapsed(busy)
  // A long script is outlined first, then voiced in batches that report how far they are.
  const scriptProgress = useVisualsProgress(project?.id, busy, 'script')
  const [writer, setWriter] = useState<{ provider: LlmProvider; model: string } | null>(null)
  const [keys, setKeys] = useState<KeyStatus[]>([])
  const [externalImage, setExternalImage] = useState<string | null>(null)

  useEffect(() => {
    void window.api.settings.get().then((s) => {
      setWriter({ provider: s.llmProvider, model: s.llmModels[s.llmProvider] })
      setExternalImage(s.imageProvider === 'gflow' ? `Google Flow · ${FLOW_SKILL_IMAGE_MODELS[s.gflowImageModel]}` : s.imageProvider === 'openai' ? s.imageApiModel || 'ChatGPT' : null)
    })
    void window.api.settings.keys().then(setKeys)
  }, [])

  // Before any narration exists, move to a narrator service that has a working key.
  const hasVoice = clips.some((c) => c.audioAssetId)
  useEffect(() => {
    if (!project || !keys.length || hasVoice) return
    const use = usableTts(project.ttsProvider, keys)
    if (use !== project.ttsProvider) updateProject({ ttsProvider: use, ttsVoice: use === 'gemini' ? 'Charon' : '' })
  }, [keys, project?.id])

  // Explainer settings and per-clip pacing each reshape the script and Storyboard, so they cannot share a project
  // with Motion kartun 3D. Clearing them also repairs a project that already has the explainer switch on.
  const cartoon = !!project?.editor.cartoon && !project.editor.affiliate
  const cooking = !!project?.editor.cooking && !project.editor.affiliate
  const geo = !!project?.editor.geo && !project.editor.affiliate
  const hikmah = !!project?.editor.hikmah && !project.editor.affiliate
  const hadith = hikmah ? projectHadith(project?.editor.hikmah) : undefined
  // Both formats chain fixed-length generations, each starting from the last frame of the one before.
  const chain = cooking || geo
  const [segmentSec, setSegmentSec] = useState(8)
  useEffect(() => {
    if (chain) void window.api.settings.get().then((s) => setSegmentSec(cookingSegmentSec(s)))
  }, [chain])
  useEffect(() => {
    if (!cartoon && !chain) return
    if (project?.editor.explainer) updateEditor({ explainer: undefined })
    if (project?.clipSec) updateProject({ clipSec: null })
  }, [cartoon, chain, project?.id, !!project?.editor.explainer, project?.clipSec])

  if (!project) return null
  const ready = ttsReadiness(keys)
  const voiceStyle = voiceStyleOf(project.editor)
  const track = scriptTrackOf(project.editor)
  const blocked = keys.length ? (['gemini', 'elevenlabs'] as const).filter((p) => !ready[p].ok) : []
  const openSettings = async (): Promise<void> => {
    await flush()
    go({ name: 'settings', back: { name: 'project', id: project.id } })
  }

  const clipCount = chain
    ? cookingSegmentCount(project.durationSec, segmentSec)
    : cartoon
    ? Math.max(2, Math.round(project.durationSec / CARTOON_SCENE_SEC))
    : project.editor.explainer && !project.editor.affiliate
    ? explainerPlan(project.durationSec, project.editor.explainer).scenes
    : clipEstimateFor(project.durationSec, project.clipSec)
  const perClip = project.clipSec ? Math.round((project.durationSec / clipCount) * 10) / 10 : Math.round(project.durationSec / clipCount)
  const model = getImageModel(project.imageModel)

  const compose = async (): Promise<void> => {
    if (project.editor.affiliate) {
      const error = affiliateBriefError(project.editor.affiliate)
      if (error) { toast('error', error); return }
    } else if (!project.synopsis.trim()) {
      toast('error', cooking ? 'Tulis masakan yang mau dibuat dulu.' : geo ? 'Tulis topik geografinya dulu.' : 'Tulis ide cerita atau sinopsis dulu.')
      return
    }
    if (clips.length) {
      const ok = await confirmDialog({
        title: chain ? 'Susun ulang rencana?' : 'Susun ulang naskah?',
        body: `Proyek ini sudah punya ${clips.length} adegan. Menyusun ulang akan mengganti semua adegan beserta naskahnya. Pemeran tetap ada, sedangkan gambar dan suara lama tersimpan di riwayat tapi tidak lagi terpasang.`,
        confirm: 'Susun ulang'
      })
      if (!ok) return
    }
    setBusy(true)
    try {
      await flush()
      const bundle = await window.api.story.script(project.id)
      load(bundle)
      toast('success', cooking ? `${bundle.clips.length} segmen siap. Lanjutkan dari Storyboard.` : geo ? `${bundle.clips.length} adegan peta siap. Narasinya bisa dirapikan di panel kanan, lalu buat suara dan videonya.` : `${bundle.clips.length} adegan siap. Baca dan rapikan naskahnya dulu.`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative h-full">
      <div className="scroll-thin h-full overflow-y-auto pb-28">
        <div className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)_540px] gap-10 px-14 pt-8">
          <div className="flex flex-col gap-[22px]">
            <div>
              <p className="text-[13px] font-semibold text-accent">Langkah 1 dari 5</p>
              <h1 className="mt-1.5 font-display text-[40px] font-bold leading-tight tracking-[-0.02em]">{project.editor.affiliate ? 'Kenalkan produkmu' : 'Ceritakan idemu'}</h1>
              <p className="mt-2 text-[15px] text-ink-2">
                {project.editor.affiliate ? 'Isi informasi produk yang benar. AI menyusun naskah affiliate dan rencana visualnya.' : 'Sebut tokoh, tempat, dan akhir ceritanya. Makin jelas, makin rapi susunan klip dari AI.'}
              </p>
            </div>

            {!chain && <Segmented value={project.editor.affiliate ? 'affiliate' : 'story'} onChange={(kind) => {
              if ((kind === 'affiliate') === !!project.editor.affiliate) return
              updateEditor({ affiliate: kind === 'affiliate' ? emptyAffiliateBrief() : undefined, ...(kind === 'affiliate' ? { explainer: undefined } : {}) })
            }} options={[{ id: 'story', label: 'Cerita / edukasi' }, { id: 'affiliate', label: 'Video affiliate' }]} className="self-start" />}
            {project.editor.affiliate && <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
              <ProductPhotoPicker disabled={busy} photos={(project.editor.affiliate.productAssetIds ?? []).flatMap((id) => assets[id] ? [{ id, name: assets[id].prompt ?? 'Foto produk', preview: assets[id].url }] : [])}
                onAdd={async () => {
                  const picked = await window.api.affiliate.pickPhotos()
                  if (!picked.length) return
                  const current = useProject.getState()
                  if (current.project?.id !== project.id || !current.project.editor.affiliate) return
                  const room = MAX_PRODUCT_PHOTOS - (current.project.editor.affiliate.productAssetIds?.length ?? 0)
                  if (room <= 0) return
                  const imported = await window.api.affiliate.importPhotos(project.id, picked.slice(0, room).map((p) => p.id))
                  const latest = useProject.getState()
                  if (latest.project?.id !== project.id || !latest.project.editor.affiliate) return
                  imported.forEach((a) => latest.addAsset(a))
                  latest.updateEditor({ affiliate: { ...latest.project.editor.affiliate, productAssetIds: [...(latest.project.editor.affiliate.productAssetIds ?? []), ...imported.map((a) => a.id)].slice(0, MAX_PRODUCT_PHOTOS) } })
                }} onRemove={(id) => updateEditor({ affiliate: { ...project.editor.affiliate!, productAssetIds: project.editor.affiliate!.productAssetIds?.filter((x) => x !== id) } })}
                onPrimary={(id) => updateEditor({ affiliate: { ...project.editor.affiliate!, productAssetIds: [id, ...(project.editor.affiliate!.productAssetIds ?? []).filter((x) => x !== id)] } })} />
              <VideoReferencePanel disabled={busy} onBusyChange={setReferenceBusy} />
              <AffiliateBriefFields value={project.editor.affiliate} onChange={(affiliate) => updateEditor({ affiliate })} />
            </div>}

            <div className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-ink bg-surface px-[18px] pb-3 pt-4 shadow-ink-md">
              <label htmlFor="sinopsis" className="text-[13px] font-semibold text-ink-2">
                {project.editor.affiliate ? 'Arahan tambahan (opsional)' : geo ? 'Topik geografi' : hikmah ? 'Sudut pandang untuk penonton' : 'Ide cerita atau sinopsis'}
              </label>
              <textarea
                id="sinopsis"
                rows={5}
                value={project.synopsis}
                onChange={(e) => updateProject({ synopsis: e.target.value })}
                placeholder={geo ? 'Kenapa pesawat jarang terbang lurus di atas Tibet?' : 'Tahun 1336 di istana Majapahit. Gajah Mada bersumpah tidak akan menikmati palapa sebelum Nusantara bersatu…'}
                className="resize-none bg-transparent text-base leading-relaxed outline-none placeholder:text-muted/70"
              />
              <p className="text-xs text-muted">Tips: tulis juga suasana yang kamu mau, misalnya tegang, lucu, atau haru.</p>
            </div>

            {!project.editor.affiliate && !chain && (
              <IdeaSuggestions
                key={hikmah ? `h${project.editor.hikmah?.hadithId}` : cartoon ? `c${project.editor.cartoon?.look ?? ''}` : 's'}
                request={{ kind: hikmah ? 'hikmah' : cartoon ? 'cartoon' : 'story', language: project.language, theme: project.synopsis, projectId: project.id,
                  ...(cartoon ? { look: project.editor.cartoon?.look ?? 'standard' } : {}), ...(hikmah ? { hadithId: project.editor.hikmah?.hadithId } : {}) }}
                disabled={busy}
                onPick={(synopsis) => updateProject({ synopsis })}
              />
            )}

            {/* The hadith is the only religious source, so web research would only add claims the script must not use. */}
            {!cooking && !hikmah && <ResearchPanel />}

            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">Target durasi seluruh video</span>
              <div className="flex flex-wrap gap-2">
                {(cooking ? COOKING_DURATIONS : geo ? GEO_DURATIONS : hikmah ? HIKMAH_DURATIONS : DURATIONS).filter((d) => chain || cartoon || project.editor.affiliate || project.editor.explainer?.style !== 'editorial' || d.sec <= EDITORIAL_MAX_SECONDS).map((d) => (
                  <Chip key={d.sec} on={project.durationSec === d.sec} onClick={() => updateProject({ durationSec: d.sec })} className="h-10 px-4">
                    {d.label}
                  </Chip>
                ))}
              </div>
            </div>

            {cooking
              ? <>
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-semibold">Suasana</span>
                  <div className="flex flex-wrap gap-2">
                    {COOKING_SCENES.map((c) => (
                      <Chip key={c.styleId} on={cookingScene(project.styleId) === cookingScene(c.styleId)} onClick={() => updateProject({ styleId: c.styleId })} className="h-10 px-4">
                        {c.label}
                      </Chip>
                    ))}
                  </div>
                  <span className="text-[13px] text-muted">{COOKING_SCENES.find((c) => cookingScene(c.styleId) === cookingScene(project.styleId))?.hint} Berlaku saat rencana masak disusun.</span>
                </div>
                <p className="rounded-2xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink-2"><span className="font-semibold text-ink">Masak Anime aktif.</span> Tanpa narator dan tanpa caption. AI membagi masakan menjadi {clipCount} segmen {segmentSec} detik, dari bahan mentah sampai hidangan jadi.</p>
              </>
              : geo
              ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink-2"><span className="font-semibold text-ink">Peta geografi aktif.</span> AI menulis narasi dokumenter untuk {clipCount} adegan peta {segmentSec} detik: pembuka yang mengejutkan, konteks, twist, lalu penutup. Hanya adegan pertama yang dibuat dari gambar baru; adegan berikutnya mulai dari frame terakhir video sebelumnya. Nyalakan riset di atas supaya angka dan klaimnya bersumber.</p>
              : cartoon
              ? <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink-2">
                <p><span className="font-semibold text-ink">Motion kartun 3D aktif.</span> Setelah naskah siap, buat adegannya di Storyboard. Gambarnya dirender di komputer ini, jadi tidak butuh pembuat gambar atau video AI.</p>
                <div className="flex flex-col gap-2 border-t border-line pt-3">
                  <span><span className="font-semibold text-ink">Gaya tokoh</span><br />{CARTOON_LOOKS.find((l) => l.id === (project.editor.cartoon?.look ?? 'standard'))?.hint}</span>
                  <div className="flex flex-wrap gap-2">
                    {CARTOON_LOOKS.map((l) => (
                      <Chip key={l.id} on={(project.editor.cartoon?.look ?? 'standard') === l.id} className="h-9 px-3" onClick={() => updateEditor(l.id === 'standard'
                        ? { cartoon: { ...project.editor.cartoon, look: undefined } }
                        // Both looks put short white captions about two thirds down the frame, the way their reference shorts do.
                        : { cartoon: { ...project.editor.cartoon, look: l.id }, captionStyle: 'tebal', captionWords: l.id === 'daily' ? 2 : l.id === 'flat' ? 3 : 1, captionPlace: { x: 0.5, y: l.id === 'daily' ? 0.7 : l.id === 'flat' ? 0.74 : 0.68 } })}>{l.label}</Chip>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 border-t border-line pt-3">
                  <span className="text-[13px] font-semibold text-ink">Gaya narasi</span>
                  <Select
                    label="Gaya narasi"
                    value={project.editor.cartoon?.approach ?? 'default'}
                    disabled={busy}
                    onChange={(v) => updateEditor({ cartoon: { ...project.editor.cartoon, approach: v === 'default' ? undefined : v } })}
                    menuWidth={420}
                    options={[
                      { value: 'default', label: 'Bawaan: paradoks lucu', note: 'Dibuka hal yang terdengar mustahil, makin kacau dengan lelucon, ditutup ironi yang balik ke awal' },
                      ...CARTOON_APPROACHES.map((a) => ({ value: a.id, label: a.label, note: a.hint }))
                    ]}
                  />
                  <span className="text-xs text-muted">Dipakai saat menulis naskah. Kalau gaya kamera Otomatis, kamera ikut menyesuaikan gaya ini.</span>
                </div>
                <div className="flex flex-col gap-2 border-t border-line pt-3">
                  <span><span className="font-semibold text-ink">Gaya kamera cerita</span><br />Urutan shot untuk seluruh video. Otomatis membaca kata-kata ceritamu, misalnya "sukses" dan "mimpi" jadi gaya inspirasi.</span>
                  <div className="flex flex-wrap gap-2">
                    <Chip on={(project.editor.cartoon?.camera ?? 'auto') === 'auto'} onClick={() => updateEditor({ cartoon: { ...project.editor.cartoon, camera: 'auto' } })} className="h-9 px-3">Otomatis</Chip>
                    {STORY_PRESETS.map((id) => (
                      <Chip key={id} on={project.editor.cartoon?.camera === id} onClick={() => updateEditor({ cartoon: { ...project.editor.cartoon, camera: id } })} className="h-9 px-3">{STORY_PRESET_INFO[id].label}</Chip>
                    ))}
                  </div>
                  {project.editor.cartoon?.camera && project.editor.cartoon.camera !== 'auto' && <span className="text-[13px] text-muted">{STORY_PRESET_INFO[project.editor.cartoon.camera].hint}</span>}
                </div>
                <CartoonRosterPanel look={project.editor.cartoon?.look ?? 'standard'} disabled={busy} />
              </div>
              : hikmah
              ? <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink-2">
                <p><span className="font-semibold text-ink">Hikmah hadis aktif.</span> Naskah wajib mengutip terjemahan hadis ini apa adanya; kalau AI mengubahnya, naskah tidak disimpan. Kartu hadis di video memakai teks Arab dan terjemahan dari aplikasi, bukan tulisan AI. Nabi, sahabat, dan malaikat tidak pernah digambar.</p>
                <HikmahOptions disabled={busy} />
                {hadith ? <div className="flex flex-col gap-2 border-t border-line pt-3">
                  <p dir="rtl" lang="ar" className="text-right text-lg leading-loose text-ink">{hadith.arabic}</p>
                  <p>{hadith.translation}</p>
                  <p className="text-xs text-muted">{hadithReference(hadith)} · diriwayatkan oleh {hadith.narrator}. Terjemahan ditulis dari teks Arabnya; tanda … berarti bagian hadis yang tidak dikutip.</p>
                </div> : <p role="alert" className="text-xs text-bad-ink">Hadis proyek ini tidak ditemukan. Pilih hadis lain.</p>}
              </div>
              : project.editor.openMotion ? <OpenMotionOptions disabled={busy} onReferenceBusy={setReferenceBusy} />
              : <ExplainerOptions disabled={busy} onReferenceBusy={setReferenceBusy} />}

            {track && <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink-2">
              <p><span className="font-semibold text-ink">Jalur naskah: {SCRIPT_TRACKS[track].label}.</span> {SCRIPT_TRACKS[track].summary}</p>
              {trackTakesFollowLine(track) && <Field
                className="border-t border-line pt-3"
                label="Ajakan ikuti di akhir video"
                hint={`${track === 'hikmah' ? 'Kosongkan kalau video ini tidak perlu ajakan.' : 'AI menambahkan alasan singkat dan mengganti kata-katanya di tiap video. Kalau kosong, AI memakai ajakan umum tanpa nama channel.'} Ikut tersimpan di preset channel, dan berlaku saat naskah disusun.`}
              >
                <input
                  value={project.editor.followLine ?? ''}
                  maxLength={FOLLOW_LINE_MAX}
                  disabled={busy}
                  onChange={(e) => updateEditor({ followLine: e.target.value || undefined })}
                  placeholder="Contoh: Ikuti terus Kanal Kisah"
                  className={cx(inputCls, 'h-11')}
                />
              </Field>}
            </div>}

            {!cartoon && !chain && (!project.editor.explainer || project.editor.affiliate) && <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">Panjang per klip</span>
              <div className="flex flex-wrap gap-2">
                {CLIP_PACES.map((c) => (
                  <Chip key={c.label} on={project.clipSec === c.sec} onClick={() => updateProject({ clipSec: c.sec })} className="h-10 px-4">
                    {project.editor.explainer && c.sec === null ? 'Ikuti alur · rekomendasi' : c.label}
                  </Chip>
                ))}
              </div>
              <span className="text-[13px] text-muted">
                Sekitar {clipCount.toLocaleString('id-ID')} klip, masing-masing kurang lebih {perClip.toLocaleString('id-ID')} detik. {project.editor.explainer && project.clipSec === null ? 'Durasi tiap klip boleh berbeda sesuai penjelasannya. ' : ''}Durasi akhir mengikuti panjang suara narasi.
                {project.clipSec && project.clipSec <= 3 ? ' Narasi tiap adegan dipotong per beberapa kata, dan tiap potongan dapat gambarnya sendiri.' : ''}
                {project.clipSec === 10 ? ' Cocok untuk footage video 10 detik. Pakai satu aksi utama per klip; ubah sudut atau detail di dalam adegan agar tetap menarik. Pilihan ini diterapkan saat menyusun naskah baru.' : ''}
              </span>
            </div>}

            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-5">
              <Field label="Bahasa naskah dan suara">
                <Select
                  label="Bahasa naskah dan suara"
                  size="lg"
                  value={project.language}
                  onChange={(v) => updateProject({ language: v })}
                  options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
                />
              </Field>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">Format</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: '16:9', label: '16:9', sub: 'YouTube', w: 26, h: 15 },
                      { id: '9:16', label: '9:16', sub: 'Shorts, Reels, TikTok', w: 13, h: 22 }
                    ] as const
                  ).map((f) => {
                    const on = project.aspectRatio === f.id
                    return (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => updateProject({ aspectRatio: f.id })}
                        className={cx(
                          'flex h-12 items-center gap-2.5 rounded-xl px-3 text-left',
                          on ? 'border-2 border-accent bg-accent-soft' : 'border border-line-2 bg-surface hover:border-ink-2'
                        )}
                      >
                        <span className="flex w-[26px] justify-center">
                          <span className="rounded-[3px] border-[1.8px] border-ink" style={{ width: f.w, height: f.h }} />
                        </span>
                        <span className="flex flex-col leading-tight">
                          <span className="text-sm font-semibold">{f.label}</span>
                          <span className="text-xs text-ink-2">{f.sub}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">Suara narator</span>
              <div className="flex items-center gap-2">
                <Segmented
                  value={project.ttsProvider}
                  onChange={(v) => updateProject({ ttsProvider: v, ttsVoice: v === 'gemini' ? 'Charon' : '' })}
                  options={(['gemini', 'elevenlabs'] as const).map((p) => ({
                    id: p,
                    label: TTS_NAMES[p],
                    disabled: blocked.includes(p),
                    title: ready[p].reason ?? undefined
                  }))}
                />
                <VoicePicker provider={project.ttsProvider} value={project.ttsVoice} onChange={(v) => updateProject({ ttsVoice: v })} />
              </div>
              {blocked.length > 0 && (
                <span className="text-[13px] text-muted">
                  {blocked.length === 2
                    ? 'Belum ada kunci suara narator yang valid, jadi suara belum bisa dibuat.'
                    : `${ready[blocked[0]].reason}, jadi ${TTS_NAMES[blocked[0]]} belum bisa dipilih.`}{' '}
                  <button type="button" onClick={() => void openSettings()} className="font-semibold text-accent-dark hover:underline">
                    Atur di Pengaturan
                  </button>
                </span>
              )}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                {project.ttsProvider === 'gemini' && (
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] text-ink-2">Gaya baca</span>
                    <Segmented
                      size="sm"
                      value={voiceStyle.id}
                      onChange={(v) => updateEditor({ voiceStyle: v as typeof project.editor.voiceStyle })}
                      options={[...VOICE_STYLES.map((s): { id: string; label: string; title: string } => ({ id: s.id, label: s.label, title: s.desc })),
                        ...(project.editor.audioReference?.apply.voiceDirection ? [{ id: 'reference', label: 'Referensi', title: 'Gaya bicara yang ditulis dari narator video referensimu (Editor › Musik › Referensi audio).' }] : [])]}
                    />
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <span className="text-[13px] text-ink-2">Kecepatan</span>
                  <Segmented
                    size="sm"
                    value={String(voicePaceOf(project.editor))}
                    onChange={(v) => updateEditor({ voicePace: Number(v) })}
                    options={VOICE_PACES.map((n) => ({ id: String(n), label: `${String(n).replace('.', ',')}×` }))}
                  />
                </div>
              </div>
              <span className="text-[13px] text-muted">
                {project.ttsProvider === 'gemini' ? `${voiceStyle.desc} ` : 'Gaya bicara ElevenLabs mengikuti suara yang kamu pilih. '}
                Berlaku untuk suara yang dibuat sesudah ini, dan nada suara tidak berubah saat dipercepat.
              </span>
            </div>

            <ModelSection
              project={project}
              clipCount={clipCount}
              perClip={perClip}
              onChange={(patch) => {
                updateProject(patch)
                // New projects start with the models picked last; resolution stays with this project.
                if (!('videoResolution' in patch)) void window.api.settings.set(patch)
              }}
            />
          </div>

          <aside className="flex flex-col gap-3.5 self-start rounded-[18px] border border-line bg-surface p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-[22px] font-bold">Gaya visual</h2>
              <span className="text-[13px] text-muted">{getStyle(project.styleId).name}</span>
            </div>
            <p className="-mt-1.5 text-[13px] text-ink-2">
              {chain ? 'Dipakai untuk gambar pembuka. Gaya videonya sudah terkunci di setiap prompt.' : cartoon || (project.editor.explainer && !project.editor.affiliate)
                ? 'Video motion di proyek ini punya tampilannya sendiri. Gaya ini hanya dipakai untuk gambar buatan AI, misalnya thumbnail.'
                : 'Dipakai untuk semua gambar di proyek ini, termasuk lembar karakter.'}
            </p>
            <StylePicker value={project.styleId} onChange={(id) => updateProject({ styleId: id })} />
          </aside>
        </div>
      </div>

      <footer className="absolute inset-x-0 bottom-0 flex h-[84px] items-center gap-4 border-t border-line bg-surface px-14">
        <div className="flex flex-col gap-0.5">
          <span className="text-[15px] font-semibold">
            ± {clipCount} adegan · {cooking ? `segmen ${segmentSec} detik tanpa narator` : geo ? `segmen ${segmentSec} detik peta satelit dengan narator` : cartoon ? 'motion kartun 3D dari naskah' : project.editor.explainer && !project.editor.affiliate ? 'motion graphics dari naskah' : `gambar ${externalImage ?? model.name}`}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] text-muted">
            <Bot className="size-3.5" />
            Disusun oleh {writer ? `${llmName(writer.provider)} · ` : ''}
            <span className={cx('font-mono', writer && !writer.model && 'text-accent-dark')}>{writer ? writer.model || 'model belum dipilih' : '…'}</span>
            <button type="button" onClick={() => void openSettings()} className="font-semibold text-accent-dark hover:underline">
              Ganti
            </button>
          </span>
        </div>
        <div className="flex-1" />
        <SavePresetButton />
        {clips.length > 0 && !busy && (
          <Button size="lg" onClick={() => updateProject({ step: 2 })}>
            Lihat naskah
          </Button>
        )}
        <Button variant="primary" size="lg" className="h-[50px]" loading={busy} disabled={referenceBusy} icon={!busy && <Sparkles className="size-[18px]" />} onClick={() => void compose()}>
          {busy
            ? `${scriptProgress ? (scriptProgress.done ? `Naskah ${scriptProgress.done}/${scriptProgress.total}` : 'Menyusun kerangka') : 'Menyusun naskah'}${composeElapsed ? ` · ${composeElapsed}` : ''}`
            : clips.length
              ? chain ? 'Susun ulang rencana' : 'Susun ulang naskah'
              : cooking ? 'Susun rencana masak' : geo ? 'Susun rencana peta' : 'Susun naskah'}
        </Button>
      </footer>
    </div>
  )
}
