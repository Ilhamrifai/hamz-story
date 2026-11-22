import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Copy, ExternalLink, FolderOpen, MoreHorizontal, Plus, Search, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react'
import { DURATIONS, LANGUAGES, llmKeyOf, llmName } from '@shared/models'
import { getStyle } from '@shared/styles'
import { affiliateBriefError, emptyAffiliateBrief, MAX_PRODUCT_PHOTOS } from '@shared/affiliate'
import { EDITORIAL_MAX_SECONDS } from '@shared/editorial'
import { COOKING_DURATIONS, COOKING_SCENES, COOKING_STYLE_ID, cookingIdeas } from '@shared/cooking'
import { GAMEPLAY_DEFAULT_SEC, GAMEPLAY_DURATIONS } from '@shared/gameplay'
import { GEO_DEFAULT_SEC, GEO_DURATIONS, GEO_IDEAS, GEO_STYLE_ID, geoIdeaSynopsis, type GeoIdea } from '@shared/geo'
import { HADITHS, HIKMAH_DEFAULT_SEC, HIKMAH_DURATIONS, hadithLinks, matchHadiths, searchHadiths, sunnahSearchUrl, type Hadith } from '@shared/hadith'
import { hadithRefLabel, parseHadithRef } from '@shared/hadithImport'
import { HadithImport } from './HadithImport'
import { HIKMAH_LOOKS } from '@shared/hikmahLooks'
import type { ApiProvider, AppSettings, AspectRatio, ChannelPreset, KeyStatus, PickedProductPhoto, ProjectStatus, ProjectSummary, TtsProvider } from '@shared/types'
import { Logo } from '../components/Logo'
import { AffiliateBriefFields } from '../components/AffiliateBriefFields'
import { ProductPhotoPicker } from '../components/ProductPhotoPicker'
import { Select, type SelectOption } from '../components/Select'
import { StyleSwatch } from '../components/StyleArt'
import { StyleMenu } from '../components/StyleMenu'
import { Badge, Button, Chip, IconButton, Menu, Segmented, confirmDialog, cx } from '../components/ui'
import { errorText, mmss, relativeTime } from '../lib/format'
import { TTS_NAMES, ttsReadiness, usableTts } from '../lib/keys'
import { useApp } from '../store/app'
import { HikmahLookPicker } from './project/HikmahLookPicker'
import { IdeaSuggestions } from '../components/IdeaSuggestions'

const STATUS: Record<ProjectStatus, { label: string; tone: 'draft' | 'info' | 'warn' | 'ok' }> = {
  draft: { label: 'Draf', tone: 'draft' },
  script: { label: 'Naskah', tone: 'info' },
  storyboard: { label: 'Storyboard', tone: 'info' },
  editing: { label: 'Editing', tone: 'warn' },
  exported: { label: 'Diekspor', tone: 'ok' }
}

const FILTERS: { id: 'all' | 'draft' | 'progress' | 'exported'; label: string; match: (s: ProjectStatus) => boolean }[] = [
  { id: 'all', label: 'Semua', match: () => true },
  { id: 'draft', label: 'Draf', match: (s) => s === 'draft' },
  { id: 'progress', label: 'Dalam proses', match: (s) => s === 'script' || s === 'storyboard' || s === 'editing' },
  { id: 'exported', label: 'Diekspor', match: (s) => s === 'exported' }
]

const SUGGESTIONS = [
  'Asal-usul Sumpah Palapa dan bagaimana Gajah Mada menepatinya',
  'Misteri Segitiga Bermuda: fakta dan mitosnya',
  'Kenapa kucing suka masuk ke dalam kotak?'
]

/** "a, b dan c" */
function joinList(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} dan ${items[items.length - 1]}`
}

const ASPECTS: SelectOption<AspectRatio>[] = [
  { value: '16:9', label: '16:9 · YouTube', icon: <span className="block h-[10px] w-[17px] rounded-[2px] border-[1.5px] border-ink" /> },
  { value: '9:16', label: '9:16 · Shorts', icon: <span className="mx-[3px] block h-[16px] w-[10px] rounded-[2px] border-[1.5px] border-ink" /> }
]

export function Home() {
  const { go, toast } = useApp()
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const [keys, setKeys] = useState<KeyStatus[]>([])
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all')
  const [query, setQuery] = useState('')
  const [synopsis, setSynopsis] = useState('')
  const [kind, setKind] = useState<'story' | 'affiliate' | 'motion' | 'openmotion' | 'cartoon' | 'cooking' | 'geo' | 'hikmah' | 'gameplay' | 'clipper'>('story')
  const [geoIdeas, setGeoIdeas] = useState<GeoIdea[]>([])
  const [hadithId, setHadithId] = useState('')
  const [hadithQuery, setHadithQuery] = useState('')
  const [hadithLibrary, setHadithLibrary] = useState<Hadith[]>([])
  const [hikmahLook, setHikmahLook] = useState(HIKMAH_LOOKS[0].id)
  const [hadithUsage, setHadithUsage] = useState<Record<string, { projectId: string; title: string }[]>>({})
  // Which hadiths already have a video, so a channel can spread its episodes instead of repeating one by accident.
  useEffect(() => {
    if (kind === 'hikmah') void window.api.projects.hadithUsage().then(setHadithUsage, () => setHadithUsage({}))
    if (kind === 'hikmah') void window.api.hadiths.list().then(setHadithLibrary, () => setHadithLibrary([]))
  }, [kind])
  const allHadiths = useMemo(() => [...HADITHS, ...hadithLibrary], [hadithLibrary])
  // A typed number ("Sahih Muslim 1914b") looks the card up by its reference; anything else is a word search.
  const hadithRef = parseHadithRef(hadithQuery)
  const shownHadiths = hadithRef
    ? allHadiths.filter((h) => hadithLinks(h).some((l) => l.label === hadithRefLabel(hadithRef)))
    : searchHadiths(hadithQuery, allHadiths)
  const removeImported = async (h: Hadith): Promise<void> => {
    const ok = await confirmDialog({
      title: `Hapus "${h.title}" dari daftar?`,
      body: 'Proyek yang sudah memakai hadis ini tetap menyimpan salinannya dan tidak berubah.',
      confirm: 'Hapus dari daftar',
      danger: true
    })
    if (!ok) return
    try {
      await window.api.hadiths.remove(h.id)
      setHadithLibrary((list) => list.filter((x) => x.id !== h.id))
      if (hadithId === h.id) setHadithId('')
    } catch (e) { toast('error', errorText(e)) }
  }
  const [geoIdeasBusy, setGeoIdeasBusy] = useState(false)
  const [affiliate, setAffiliate] = useState(emptyAffiliateBrief)
  const [productPhotos, setProductPhotos] = useState<PickedProductPhoto[]>([])
  const [storyFormat, setStoryFormat] = useState({ durationSec: 60, aspectRatio: '16:9' as AspectRatio, styleId: 'stickman' })
  const [durationSec, setDurationSec] = useState(60)
  const [language, setLanguage] = useState('id')
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9')
  const [styleId, setStyleId] = useState('stickman')
  const [tts, setTts] = useState<TtsProvider>('gemini')
  const [creating, setCreating] = useState(false)
  const [presets, setPresets] = useState<ChannelPreset[]>([])
  const [presetId, setPresetId] = useState('')

  const askGeoIdeas = async (): Promise<void> => {
    setGeoIdeasBusy(true)
    try {
      setGeoIdeas(await window.api.story.geoIdeas(language))
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setGeoIdeasBusy(false)
    }
  }

  const pickKind = (value: 'story' | 'affiliate' | 'motion' | 'openmotion' | 'cartoon' | 'cooking' | 'geo' | 'hikmah' | 'gameplay' | 'clipper'): void => {
    if (value === kind) return
    if (kind === 'story') setStoryFormat({ durationSec, aspectRatio, styleId })
    if (value === 'affiliate') {
      setDurationSec(30)
      setAspectRatio('9:16')
      setStyleId('cinematic')
    } else if (value === 'cooking') {
      setDurationSec(30)
      setAspectRatio('9:16')
      setStyleId(COOKING_STYLE_ID)
    } else if (value === 'geo') {
      setDurationSec(GEO_DEFAULT_SEC)
      setAspectRatio('9:16')
      setStyleId(GEO_STYLE_ID)
    } else if (value === 'openmotion') {
      setDurationSec(60)
      setAspectRatio('16:9')
    } else if (value === 'cartoon') {
      setDurationSec(60)
      setAspectRatio('9:16')
    } else if (value === 'hikmah') {
      setDurationSec(HIKMAH_DEFAULT_SEC)
      setAspectRatio('9:16')
    } else if (value === 'gameplay') {
      setDurationSec(GAMEPLAY_DEFAULT_SEC)
      setAspectRatio('9:16')
    } else if (value === 'clipper') {
      setAspectRatio('9:16')
    } else if (value === 'motion') {
      setDurationSec(EDITORIAL_MAX_SECONDS)
      setAspectRatio('16:9')
    } else {
      setDurationSec(storyFormat.durationSec)
      setAspectRatio(storyFormat.aspectRatio)
      setStyleId(storyFormat.styleId)
    }
    setKind(value)
  }

  /** A preset fills the composer at once, so the user sees (and can still change) what it sets. */
  const pickPreset = (id: string): void => {
    setPresetId(id)
    const p = presets.find((x) => x.id === id)
    if (!p) return
    setDurationSec(p.durationSec)
    setLanguage(p.language)
    setAspectRatio(p.aspectRatio)
    setStyleId(p.styleId)
    setTts(p.ttsProvider)
  }

  const removePreset = async (id: string, name: string): Promise<void> => {
    const ok = await confirmDialog({
      title: `Hapus preset "${name}"?`,
      body: 'Proyek yang sudah dibuat dari preset ini tidak berubah.',
      confirm: 'Hapus preset',
      danger: true
    })
    if (!ok) return
    await window.api.presets.remove(id)
    setPresets(await window.api.presets.list())
    if (presetId === id) setPresetId('')
  }

  const refresh = (): void => {
    window.api.projects
      .list()
      .then(setProjects)
      .catch((e) => toast('error', errorText(e)))
  }

  useEffect(() => {
    refresh()
    void window.api.presets.list().then(setPresets)
    void window.api.settings.keys().then(setKeys)
    void window.api.settings.get().then((s) => {
      setAppSettings(s)
      setTts(s.defaultTtsProvider)
      setLanguage(s.defaultLanguage)
    })
  }, [])

  // Start on a narrator service that has a working key.
  useEffect(() => {
    if (appSettings && keys.length) setTts(usableTts(appSettings.defaultTtsProvider, keys))
  }, [appSettings, keys])

  const ttsOptions = useMemo((): SelectOption<TtsProvider>[] => {
    const ready = ttsReadiness(keys)
    return (['gemini', 'elevenlabs'] as const).map((p) => {
      const blocked = keys.length > 0 && !ready[p].ok
      return { value: p, label: TTS_NAMES[p], disabled: blocked, note: blocked ? `${ready[p].reason}. Atur di Pengaturan.` : undefined }
    })
  }, [keys])

  const setupIssues = useMemo(() => {
    if (!appSettings || !keys.length) return []
    // A key counts once it is saved and did not fail its last check.
    const ok = (p: ApiProvider): boolean => {
      const k = keys.find((x) => x.provider === p)
      return !!k?.configured && k.lastOk !== false
    }
    const issues: { what: string; blocks: string }[] = []
    if (appSettings.imageProvider === 'openai') {
      if (!ok('openai-image') || !appSettings.imageApiModel) issues.push({ what: 'endpoint gambar ChatGPT / OpenAI', blocks: 'gambar' })
    } else if (appSettings.imageProvider === 'higgsfield' && !ok('higgsfield')) issues.push({ what: 'kunci Higgsfield', blocks: 'gambar' })
    const llm = appSettings.llmProvider
    if (!ok(llmKeyOf(llm))) issues.push({ what: `kunci ${llmName(llm)}`, blocks: 'cerita' })
    else if (!appSettings.llmModels[llm]) issues.push({ what: `model ${llmName(llm)}`, blocks: 'cerita' })
    // Narration needs just one working voice service; every project can pick either one.
    const tts = ttsReadiness(keys)
    if (!tts.gemini.ok && !tts.elevenlabs.ok) issues.push({ what: 'kunci Gemini atau ElevenLabs', blocks: 'suara narator' })
    return issues
  }, [keys, appSettings])

  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!
    const q = query.trim().toLowerCase()
    return (projects ?? []).filter((p) => f.match(p.status) && (!q || p.title.toLowerCase().includes(q)))
  }, [projects, filter, query])

  const start = async (): Promise<void> => {
    if (creating) return
    if (kind === 'affiliate') {
      const error = affiliateBriefError(affiliate)
      if (error) { toast('error', error); return }
    }
    if (kind === 'hikmah' && !hadithId) { toast('error', 'Pilih satu hadis dulu.'); return }
    setCreating(true)
    try {
      const b = await window.api.projects.create({ synopsis, durationSec, language, aspectRatio, styleId, ttsProvider: tts, presetId: presetId || undefined, ...(kind === 'affiliate' ? { affiliate, affiliatePhotoIds: productPhotos.map((p) => p.id) } : {}), ...(kind === 'openmotion' ? { openMotion: true } : {}), ...(kind === 'cartoon' ? { cartoon: true } : {}), ...(kind === 'cooking' ? { cooking: true } : {}), ...(kind === 'geo' ? { geo: true } : {}), ...(kind === 'gameplay' ? { gameplay: true } : {}), ...(kind === 'clipper' ? { clipper: true } : {}), ...(kind === 'hikmah' ? { hikmah: hadithId, hikmahLook } : {}), ...(kind === 'motion' ? { explainer: { style: 'editorial', scenes: 'auto' } } : {}) })
      go({ name: 'project', id: b.project.id })
    } catch (e) {
      toast('error', errorText(e))
      setCreating(false)
    }
  }

  const remove = async (p: ProjectSummary): Promise<void> => {
    const ok = await confirmDialog({
      title: 'Hapus proyek?',
      body: `“${p.title}” beserta semua gambar, video, dan suaranya akan dihapus dari komputer ini. Tindakan ini tidak bisa dibatalkan.`,
      confirm: 'Hapus proyek',
      danger: true
    })
    if (!ok) return
    await window.api.projects.remove(p.id)
    refresh()
  }

  const duplicate = async (p: ProjectSummary): Promise<void> => {
    try {
      await window.api.projects.duplicate(p.id)
      refresh()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-[68px] shrink-0 items-center gap-6 border-b border-line bg-surface px-8">
        <Logo />
        <label className="flex h-10 w-[360px] items-center gap-2 rounded-full border border-line bg-sand px-3.5 text-muted">
          <Search className="size-[18px]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari proyek"
            aria-label="Cari proyek"
            className="flex-1 bg-transparent text-sm text-ink outline-none"
          />
        </label>
        <div className="flex-1" />
        <Button icon={<SlidersHorizontal className="size-[18px]" />} onClick={() => go({ name: 'settings', back: { name: 'home' } })}>
          Pengaturan
          {setupIssues.length > 0 && <span className="size-2 rounded-full bg-accent" />}
        </Button>
      </header>

      <main className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-5 px-12 pt-11">
          {setupIssues.length > 0 && (
            <div className="flex items-center gap-3 rounded-2xl border border-sun bg-sun-soft px-4 py-3 text-sm text-sun-ink">
              <AlertTriangle className="size-[18px] shrink-0" />
              <span className="flex-1">
                Sebelum mulai, atur dulu {joinList(setupIssues.map((i) => i.what))} di Pengaturan. Tanpa itu,{' '}
                {joinList([...new Set(setupIssues.map((i) => i.blocks))])} belum bisa dibuat.
              </span>
              <Button size="sm" variant="secondary" onClick={() => go({ name: 'settings', back: { name: 'home' } })}>
                Atur sekarang
              </Button>
            </div>
          )}
          <div>
            <h1 className="font-display text-[46px] font-bold leading-[1.08] tracking-[-0.025em]">Mau bikin video apa hari ini?</h1>
            <p className="mt-3 text-[17px] text-ink-2">
              {kind === 'clipper' ? 'Masukkan video panjang (stream, podcast, tutorial). Ucapannya ditranskripsi, AI memilih momen terbaiknya, lalu tiap momen jadi klip vertikal dengan subtitle dan teks hook, siap untuk TikTok, Reels, dan Shorts.' : kind === 'gameplay' ? 'Tulis ceritanya. AI menyusun naskah bercerita yang dibacakan narator, caption muncul di atas, dan rekaman gameplay Roblox-mu diputar di belakangnya.' : kind === 'hikmah' ? 'Pilih hadis perumpamaan. AI menulis naskah yang dekat dengan hidup anak muda, lalu motion graphic menghidupkan perumpamaannya. Teks Arab dan terjemahan hadisnya dipasang apa adanya oleh aplikasi.' : kind === 'geo' ? 'Tulis fakta geografinya. AI menyusun narasi dokumenter dan adegan peta satelit 3D dengan garis neon, lalu tiap video lanjut dari frame terakhir video sebelumnya.' : kind === 'cooking' ? 'Tulis masakannya. AI menyusun video masak bergaya anime lukisan tanpa narator, dari bahan mentah sampai hidangan jadi.' : kind === 'motion' ? 'Tulis topiknya. AI menyusun naskah maksimal 60 detik, lalu teks besar dan grafis bergerak mengikuti suara narator.' : kind === 'openmotion' ? 'Unggah video referensi di langkah Ide, lalu tulis narasi kamu sendiri. AI membangun ulang adegan, gerak dan kamera dalam HTML/3D yang bisa diedit dan dirender di komputer ini.' : kind === 'cartoon' ? 'Tulis kisah nyata yang mengejutkan. AI menyusun naskah dan adegan, lalu komputer ini merender tokoh kartun di dunia 3D tanpa pembuat video AI.' : kind === 'affiliate' ? 'Kenalkan produkmu. AI menyusun pembuka, manfaat, demonstrasi, dan ajakan membeli.' : 'Tulis idenya. AI menyusun klip, naskah, dan suaranya, lalu kamu tinggal merapikan di editor.'}
            </p>
          </div>
          <div className="flex flex-col gap-3 rounded-[18px] border-[1.5px] border-ink bg-surface py-5 pl-6 pr-5 shadow-ink-lg">
            <Segmented value={kind} onChange={pickKind} options={[{ id: 'story', label: 'Cerita / edukasi' }, { id: 'affiliate', label: 'Video affiliate' }, { id: 'motion', label: 'Motion graphics' }, { id: 'openmotion', label: 'OpenMotion · Referensi' }, { id: 'cartoon', label: 'Motion kartun 3D' }, { id: 'cooking', label: 'Masak Anime' }, { id: 'geo', label: 'Peta geografi' }, { id: 'hikmah', label: 'Hikmah hadis' }, { id: 'gameplay', label: 'Roblox Story' }, { id: 'clipper', label: 'Clipper' }]} className="max-w-full flex-wrap self-start" />
            {kind === 'affiliate' && <>
              <ProductPhotoPicker photos={productPhotos} disabled={creating} onAdd={async () => {
                const picked = await window.api.affiliate.pickPhotos()
                setProductPhotos((current) => [...current, ...picked].slice(0, MAX_PRODUCT_PHOTOS))
              }} onRemove={(id) => setProductPhotos((current) => current.filter((p) => p.id !== id))} onPrimary={(id) => setProductPhotos((current) => [...current.filter((p) => p.id === id), ...current.filter((p) => p.id !== id)])} />
              <AffiliateBriefFields value={affiliate} onChange={setAffiliate} />
            </>}
            <label htmlFor="ide" className="text-[13px] font-semibold text-ink-2">
              {kind === 'clipper' ? 'Link video (boleh dikosongkan kalau videonya ada di komputer)' : kind === 'affiliate' ? 'Arahan tambahan (opsional)' : kind === 'gameplay' ? 'Cerita apa yang mau dinarasikan?' : kind === 'hikmah' ? 'Sudut pandang untuk penonton (opsional)' : kind === 'motion' ? 'Topik video' : kind === 'cooking' ? 'Ingin membuat masakan apa?' : kind === 'geo' ? 'Fakta peta apa yang mau diceritakan?' : 'Ide cerita atau sinopsis'}
            </label>
            <textarea
              id="ide"
              rows={kind === 'affiliate' || kind === 'hikmah' || kind === 'clipper' ? 2 : 3}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder={kind === 'clipper' ? 'Tempel link YouTube, Kick, Twitch, dan lainnya. File video dari komputer dipilih di langkah berikutnya.' : kind === 'gameplay' ? 'Contoh: aku menolong Aldi yang dikerjai teman-temannya, ternyata dia menyimpan rahasia besar…' : kind === 'hikmah' ? 'Contoh: untuk anak muda yang capek kerja dan sering membandingkan diri di media sosial' : kind === 'geo' ? 'Contoh: kenapa pesawat jarang terbang lurus di atas Tibet?' : kind === 'cooking' ? 'Contoh: lele goreng + nasi hangat + sambal ulek' : kind === 'motion' ? 'Contoh: kenapa langit berwarna biru, tapi senja berwarna jingga…' : kind === 'openmotion' ? 'Topik atau narasi baru kamu; video referensi bisa diunggah setelah proyek dibuat.' : kind === 'cartoon' ? 'Contoh: 74 tentara merobohkan jembatan besi hanya dengan berbaris di atasnya…' : kind === 'affiliate' ? 'Contoh: gaya santai, buka dengan masalah membawa botol yang merepotkan, fokus ke bentuk dan cara pakainya.' : 'Contoh: Gajah Mada bersumpah tidak akan menikmati palapa sebelum Nusantara bersatu. Para menteri menertawakannya, tapi dia membuktikannya…'}
              className="resize-none bg-transparent text-lg leading-relaxed outline-none placeholder:text-muted/70"
            />
            <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-line pt-3.5">
              {presets.length > 0 && (
                <Select
                  variant="pill"
                  label="Preset channel"
                  value={presetId}
                  onChange={pickPreset}
                  menuWidth={320}
                  options={[
                    { value: '', label: 'Tanpa preset' },
                    ...presets.map((p) => ({
                      value: p.id,
                      label: p.name,
                      note: [p.aspectRatio, `suara ${p.ttsVoice || p.ttsProvider}`, p.characters.length ? p.characters.map((c) => c.name).join(', ') : ''].filter(Boolean).join(' · ')
                    }))
                  ]}
                  renderAction={(o) =>
                    o.value ? (
                      <button
                        type="button"
                        aria-label={`Hapus preset ${o.label}`}
                        title="Hapus preset"
                        onClick={() => void removePreset(o.value, o.label)}
                        className="flex size-7 items-center justify-center rounded-md text-muted hover:bg-bad-soft hover:text-bad-ink"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : null
                  }
                />
              )}
              {kind === 'cooking' && <Select variant="pill" label="Suasana" value={styleId} onChange={setStyleId} options={COOKING_SCENES.map((c) => ({ value: c.styleId, label: c.label, note: c.hint }))} menuWidth={340} />}
              {kind !== 'clipper' && <Select
                variant="pill"
                label="Durasi"
                value={durationSec}
                onChange={setDurationSec}
                options={(kind === 'cooking' ? COOKING_DURATIONS : kind === 'geo' ? GEO_DURATIONS : kind === 'gameplay' ? GAMEPLAY_DURATIONS : kind === 'hikmah' ? HIKMAH_DURATIONS : DURATIONS.filter((d) => kind !== 'motion' || d.sec <= EDITORIAL_MAX_SECONDS)).map((d) => ({ value: d.sec, label: d.label }))}
              />}
              <Select
                variant="pill"
                label={kind === 'clipper' ? 'Bahasa yang diucapkan di video' : 'Bahasa'}
                value={language}
                onChange={setLanguage}
                options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
                menuWidth={200}
              />
              {kind !== 'cooking' && kind !== 'clipper' && <>
                <Select variant="pill" label="Format" value={aspectRatio} onChange={setAspectRatio} options={ASPECTS} menuWidth={200} />
                {kind !== 'geo' && kind !== 'hikmah' && kind !== 'gameplay' && <StyleMenu value={styleId} onChange={setStyleId} />}
                <Select variant="pill" label="Suara narator" value={tts} onChange={setTts} options={ttsOptions} menuWidth={280} />
              </>}
              <div className="flex-1" />
              <Button variant="primary" size="lg" loading={creating} onClick={() => void start()}>
                Mulai
                <ArrowRight className="size-[18px]" />
              </Button>
            </div>
          </div>
          {(kind === 'story' || kind === 'cartoon') && <IdeaSuggestions key={kind} request={{ kind, language, theme: synopsis }} disabled={creating} onPick={setSynopsis} />}
          {kind === 'hikmah' && <IdeaSuggestions key={hadithId || 'none'} request={{ kind, language, theme: synopsis, hadithId }} disabled={creating} onPick={setSynopsis}
            needs={hadithId ? undefined : 'Pilih hadisnya di bawah dulu, lalu AI bisa menyarankan sudut pandang untuk penonton.'} />}
          {(kind === 'story' || kind === 'cooking' || kind === 'geo') && <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
            <span>Coba ide ini:</span>
            {kind === 'geo' && <Button size="sm" variant="accent" loading={geoIdeasBusy} icon={<Sparkles className="size-4" />} onClick={() => void askGeoIdeas()}>{geoIdeas.length ? 'Minta 10 ide lain' : 'Minta 10 ide dari AI'}</Button>}
            {(kind === 'cooking' ? cookingIdeas(styleId) : (kind === 'geo' ? GEO_IDEAS : SUGGESTIONS).map((text) => ({ label: text, text }))).map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setSynopsis(s.text)}
                className="h-9 rounded-full border border-dashed border-line-3 px-3.5 text-[13px] text-ink-2 hover:border-ink-2 hover:text-ink"
                title={s.text === s.label ? undefined : s.text}
              >
                {s.label}
              </button>
            ))}
          </div>}
          {kind === 'hikmah' && <div className="flex flex-col gap-2.5">
            {(() => {
              // The pasted idea picks its card: a theme like "satu buah kurma… sebesar gunung" already names its hadith.
              const suggested = synopsis.trim() ? matchHadiths(synopsis).filter((m) => m.hadith.id !== hadithId) : []
              return synopsis.trim() ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-sand px-3.5 py-2.5 text-[13px]">
                  {suggested.length ? (
                    <>
                      <span className="text-ink-2">Cocok dengan idemu:</span>
                      {suggested.map(({ hadith: h }) => (
                        <button key={h.id} type="button" onClick={() => setHadithId(h.id)} className="rounded-full border border-accent bg-surface px-3 py-1 font-semibold text-accent-dark hover:bg-accent-soft">
                          {h.title} · {h.source.replace('HR. ', '')}
                        </button>
                      ))}
                    </>
                  ) : (
                    <span className="text-ink-2">{hadithId ? 'Hadis sudah dipilih.' : 'Belum ada kartu yang cocok dengan idemu.'}</span>
                  )}
                  <span className="flex-1" />
                  <button type="button" onClick={() => void window.api.app.openExternal(sunnahSearchUrl(synopsis))} className="inline-flex items-center gap-1 font-semibold text-accent-dark hover:underline" title="sunnah.com mencari dalam bahasa Inggris dan Arab; kata-kata tema diterjemahkan otomatis">
                    Cari di sunnah.com
                    <ExternalLink className="size-3.5" />
                  </button>
                </div>
              ) : null
            })()}
            <div className="flex flex-wrap items-center gap-3">
              <span className="min-w-0 flex-1 text-[13px] text-ink-2">Pilih hadis (semuanya dari Shahih Bukhari atau Shahih Muslim). Belum ada di daftar? Ketik nomornya, misalnya Muslim 1914b, untuk mengambilnya langsung dari sumber.</span>
              <label className="flex h-10 w-[320px] items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-muted focus-within:border-ink-2">
                <Search className="size-[18px]" />
                <input
                  type="search"
                  value={hadithQuery}
                  onChange={(e) => setHadithQuery(e.target.value)}
                  placeholder="Cari hadis: kurma, sedekah, Muslim 1914b…"
                  aria-label="Cari hadis"
                  className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none"
                />
                {hadithQuery.trim() && <span className="shrink-0 text-xs">{shownHadiths.length}/{allHadiths.length}</span>}
              </label>
            </div>
            {hadithRef && !shownHadiths.length && <HadithImport key={hadithRefLabel(hadithRef)} query={hadithQuery} refOf={hadithRef} onAdded={(h) => {
              setHadithLibrary((list) => [...list.filter((x) => x.id !== h.id), h])
              setHadithId(h.id)
              toast('success', `${h.source} masuk ke daftar dan sudah dipilih.`)
            }} />}
            {!hadithRef && hadithQuery.trim() && !shownHadiths.length && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line-3 px-3.5 py-2.5 text-[13px] text-ink-2">
              Belum ada hadis tentang <strong className="text-ink">{hadithQuery.trim()}</strong> di daftar. Kalau sudah tahu nomornya, ketik misalnya <strong className="text-ink">Muslim 1914b</strong> untuk mengambilnya langsung.
              <button type="button" onClick={() => void window.api.app.openExternal(sunnahSearchUrl(hadithQuery))} className="inline-flex items-center gap-1 font-semibold text-accent-dark hover:underline">
                Cari di sunnah.com
                <ExternalLink className="size-3.5" />
              </button>
            </div>}
            <div aria-label="Pilih hadis" className="grid grid-cols-3 gap-2.5">
              {shownHadiths.map((h) => (
                <div key={h.id} className={cx('flex flex-col rounded-2xl border', hadithId === h.id ? 'border-accent bg-sun-soft' : 'border-line bg-surface hover:border-ink-2')}>
                  <button type="button" aria-pressed={hadithId === h.id} onClick={() => setHadithId(h.id)} className="flex flex-1 flex-col gap-1 px-4 pt-3 pb-1.5 text-left">
                    <span className="text-sm font-semibold">{h.title}</span>
                    <span className="text-xs text-muted">{h.theme} · {h.source}</span>
                    {hadithUsage[h.id]?.length ? (
                      <span className="self-start rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold text-ink-2" title={hadithUsage[h.id].map((p) => p.title).join(', ')}>
                        Sudah dipakai {hadithUsage[h.id].length} proyek
                      </span>
                    ) : null}
                    <span className="line-clamp-2 text-[13px] leading-relaxed text-ink-2">{h.translation}</span>
                  </button>
                  <div className="flex flex-wrap gap-1.5 px-4 pb-3">
                    {hadithLinks(h).map((l) => (
                      <button key={l.url} type="button" onClick={() => void window.api.app.openExternal(l.url)} title={[`Buka ${l.reference ?? l.label} di sunnah.com`, l.inBook && `In-book: ${l.inBook}`, l.english && `Terjemahan Inggris: ${l.english}`].filter(Boolean).join('\n')}
                        className="inline-flex items-center gap-1 rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold text-ink-2 hover:text-ink">
                        Sunnah.com · {l.label}
                        <ExternalLink className="size-3" />
                      </button>
                    ))}
                    {h.importedAt && <button type="button" title="Proyek yang sudah memakainya tetap menyimpan salinannya" onClick={() => void removeImported(h)}
                      className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold text-muted hover:text-bad-ink">
                      Hapus dari daftar
                    </button>}
                  </div>
                </div>
              ))}
            </div>
            <HikmahLookPicker value={hikmahLook} onChange={setHikmahLook} />
          </div>}
          {kind === 'geo' && geoIdeas.length > 0 && <div aria-label="Ide peta dari AI" className="grid grid-cols-2 gap-2.5">
            {geoIdeas.map((idea, i) => (
              <button
                key={`${i}-${idea.topic}`}
                type="button"
                onClick={() => setSynopsis(geoIdeaSynopsis(idea))}
                className="flex flex-col gap-1 rounded-2xl border border-line bg-surface px-4 py-3 text-left hover:border-ink-2"
              >
                <span className="text-sm font-semibold">{i + 1}. {idea.topic}</span>
                <span className="text-[13px] leading-relaxed text-ink-2">{idea.hook}</span>
                <span className="text-xs leading-relaxed text-muted">Twist: {idea.twist}</span>
              </button>
            ))}
          </div>}
        </div>

        <section className="mx-auto flex max-w-[1280px] flex-col gap-[18px] px-12 pb-12 pt-11">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-[27px] font-bold tracking-[-0.015em]">Proyek kamu</h2>
            <div className="ml-2 flex gap-1.5">
              {FILTERS.map((f) => {
                const count = (projects ?? []).filter((p) => f.match(p.status)).length
                return (
                  <Chip key={f.id} on={filter === f.id} onClick={() => setFilter(f.id)}>
                    {f.label}
                    <span className={cx('text-xs', filter === f.id ? 'text-line-2' : 'text-muted')}>{count}</span>
                  </Chip>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-5">
            <button
              type="button"
              onClick={() => void start()}
              className="flex min-h-[262px] flex-col items-center justify-center gap-2.5 rounded-2xl border-[1.5px] border-dashed border-line-3 text-ink-2 hover:border-ink-2 hover:bg-surface"
            >
              <span className="flex size-[54px] items-center justify-center rounded-full border-[1.5px] border-ink bg-accent text-white shadow-ink">
                <Plus className="size-6" strokeWidth={2.2} />
              </span>
              <span className="text-base font-semibold text-ink">Proyek baru</span>
              <span className="text-[13px]">Mulai dari ide atau sinopsis</span>
            </button>

            {visible.map((p) => {
              const st = STATUS[p.status]
              return (
                <article key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
                  <button type="button" onClick={() => go({ name: 'project', id: p.id })} className="text-left">
                    <div className="relative aspect-video w-full overflow-hidden border-b border-line">
                      {p.coverUrl ? (
                        <img src={p.coverUrl} alt="" className="size-full object-cover" />
                      ) : (
                        <StyleSwatch styleId={p.styleId} className="size-full" iconSize={40} />
                      )}
                      <span className="absolute left-2.5 top-2.5 rounded-full border border-ink bg-surface px-2.5 py-[3px] text-xs font-semibold">
                        {getStyle(p.styleId).name}
                      </span>
                      {p.totalMs > 0 && (
                        <span className="absolute bottom-2.5 right-2.5 rounded-md bg-ink px-2 py-[3px] font-mono text-xs text-paper">
                          {mmss(p.totalMs)}
                        </span>
                      )}
                    </div>
                    <div className="line-clamp-2 min-h-[46px] px-4 pb-0.5 pt-3.5 text-base font-semibold leading-snug">{p.title}</div>
                  </button>
                  <div className="flex items-center gap-2 py-2 pl-4 pr-2">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    <span className="truncate text-[13px] text-muted">{relativeTime(p.updatedAt)}</span>
                    <div className="flex-1" />
                    <Menu
                      trigger={(open) => (
                        <IconButton label="Opsi proyek" onClick={open} className="border-transparent" size={36}>
                          <MoreHorizontal className="size-[18px]" />
                        </IconButton>
                      )}
                      items={[
                        { label: 'Buka', icon: <FolderOpen className="size-4" />, run: () => go({ name: 'project', id: p.id }) },
                        { label: 'Duplikat', icon: <Copy className="size-4" />, run: () => void duplicate(p) },
                        { label: 'Hapus', icon: <Trash2 className="size-4" />, danger: true, run: () => void remove(p) }
                      ]}
                    />
                  </div>
                </article>
              )
            })}
          </div>
          {projects && projects.length === 0 && (
            <p className="text-sm text-muted">Belum ada proyek. Tulis ide di atas lalu klik Mulai.</p>
          )}
        </section>
      </main>
    </div>
  )
}
