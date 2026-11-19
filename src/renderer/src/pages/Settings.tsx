import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Info,
  KeyRound,
  Mic,
  Share2,
  SlidersHorizontal,
  Trash2
} from 'lucide-react'
import { FLOW_SKILL_IMAGE_MODELS, GFLOW_MODELS, gflowModel } from '@shared/gflow'
import { HF_IMAGE_MODELS, HF_VIDEO_MODELS } from '@shared/higgsfield'
import { LANGUAGES, LLM_PROVIDERS, llmKeyOf } from '@shared/models'
import { UPLOAD_PLATFORMS, type UploadPostProfile } from '@shared/clipper'
import type { ApiProvider, AppSettings, GflowStatus, ImageProvider, KeyStatus, KeyTestResult, LlmProvider, TtsProvider, VideoProvider } from '@shared/types'
import { Logo } from '../components/Logo'
import { ModelPicker } from '../components/ModelPicker'
import { ProviderLogo, type ProviderLogoId } from '../components/ProviderLogo'
import { Select } from '../components/Select'
import { AboutSection } from './AboutSection'
import { SoundLibrarySection } from './SoundLibrarySection'
import { UpscalerSection } from './UpscalerSection'
import { WhisperSection } from './WhisperSection'
import { Badge, Button, Field, IconButton, Segmented, confirmDialog, cx, inputCls } from '../components/ui'
import { errorText, relativeTime } from '../lib/format'
import { geminiTtsKey } from '../lib/keys'
import { useElapsed } from '../lib/progress'
import { useModels } from '../lib/useModels'
import { useApp } from '../store/app'

type Tab = 'services' | 'general' | 'about'

interface ProviderOption<T extends string> {
  id: T
  name: string
  note: string
  logo: ProviderLogoId
  status?: KeyStatus
}

function StatusBadge({ status }: { status?: KeyStatus }) {
  if (!status?.configured) return <Badge tone="draft">Belum diatur</Badge>
  if (status.lastOk === false) return <Badge tone="bad">Gagal terhubung</Badge>
  if (status.lastOk)
    return (
      <Badge tone="ok">
        <Check className="size-3" strokeWidth={3} />
        Terhubung
      </Badge>
    )
  return <Badge tone="info">Tersimpan</Badge>
}

/** One dropdown to choose which provider a section uses; only that provider's settings are shown below it. */
function ProviderSelect<T extends string>({ value, options, onChange }: { value: T; options: ProviderOption<T>[]; onChange: (id: T) => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  const cur = options.find((o) => o.id === value) ?? options[0]
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cx(
          'flex w-full items-center gap-3 rounded-2xl border-[1.5px] border-ink bg-surface px-4 py-3 text-left transition-shadow',
          open ? 'shadow-none' : 'shadow-ink hover:shadow-ink-md'
        )}
      >
        <ProviderLogo id={cur.logo} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-bold">{cur.name}</span>
          <span className="truncate text-[13px] text-ink-2">{cur.note}</span>
        </span>
        <StatusBadge status={cur.status} />
        <ChevronDown className={cx('size-5 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div role="listbox" className="absolute inset-x-0 top-full z-40 mt-1.5 flex flex-col gap-0.5 rounded-2xl border-[1.5px] border-ink bg-surface p-1.5 shadow-ink-lg">
          {options.map((o) => {
            const on = o.id === value
            return (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => {
                  setOpen(false)
                  if (!on) onChange(o.id)
                }}
                className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left', on ? 'bg-accent-soft' : 'hover:bg-sand')}
              >
                <ProviderLogo id={o.logo} size={36} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[15px] font-semibold">{o.name}</span>
                  <span className="truncate text-[13px] text-ink-2">{o.note}</span>
                </span>
                <StatusBadge status={o.status} />
                <span className="flex size-5 shrink-0 items-center justify-center">{on && <Check className="size-4 text-accent" strokeWidth={2.6} />}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** API key field(s) with save, test and delete. URL endpoints (custom LLM, image endpoint) also take a base URL. */
function KeyForm({
  provider,
  name,
  status,
  label = 'API key',
  placeholder = 'Tempel API key',
  urlPlaceholder = 'http://localhost:11434/v1',
  hint,
  help,
  link,
  linkLabel,
  customUrl,
  onChanged,
  onSaved
}: {
  provider: ApiProvider
  name: string
  status?: KeyStatus
  label?: string
  placeholder?: string
  urlPlaceholder?: string
  hint?: ReactNode
  help: string
  link: string | null
  linkLabel: string
  customUrl?: string
  onChanged: () => void
  onSaved?: (r: KeyTestResult) => void
}) {
  const { toast } = useApp()
  const configured = !!status?.configured
  // Endpoints set up by URL, whose key is optional (local servers such as Ollama or 9router).
  const isCustom = provider === 'custom' || provider === 'openai-image'
  const preview = status?.preview ?? null
  const [editing, setEditing] = useState(!preview)
  const [key, setKey] = useState('')
  const [url, setUrl] = useState(customUrl ?? '')
  const [showTyped, setShowTyped] = useState(false)
  const [busy, setBusy] = useState<'save' | 'test' | null>(null)

  // A newly saved or removed key puts the field back in its resting state.
  useEffect(() => {
    setEditing(!preview)
    setKey('')
  }, [preview])

  // A stored key is only ever shown masked, so nobody at an unlocked computer can read it back.
  // The custom endpoint keeps an editable (optional) key field.
  const showStored = !isCustom && !editing && !!preview
  const urlChanged = isCustom && url.trim() !== (customUrl ?? '').trim()
  const canSave = isCustom ? !!url.trim() && (urlChanged || !!key.trim() || !configured) : !showStored && !!key.trim()
  // A pasted key only counts once it is saved; Enter saves it too.
  const unsaved = !isCustom && !showStored && !!key.trim() && busy !== 'save'
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key !== 'Enter' || !canSave || busy) return
    e.preventDefault()
    void save()
  }

  const save = async (): Promise<void> => {
    setBusy('save')
    try {
      const r =
        provider === 'openai-image'
          ? await window.api.settings.setImageEndpoint(url, key)
          : isCustom
            ? await window.api.settings.setCustom(url, key)
            : await window.api.settings.setKey(provider, key)
      toast(r.ok ? 'success' : 'error', `${name}: ${r.message}`)
      setKey('')
      setEditing(false)
      onChanged()
      onSaved?.(r)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const test = async (): Promise<void> => {
    setBusy('test')
    try {
      const r = await window.api.settings.testKey(provider)
      toast(r.ok ? 'success' : 'error', `${name}: ${r.message}`)
      onChanged()
    } finally {
      setBusy(null)
    }
  }

  const clear = async (): Promise<void> => {
    const ok = await confirmDialog({
      title: `Hapus ${isCustom ? 'endpoint' : 'kunci'} ${name}?`,
      body: 'Data ini akan dihapus dari komputer ini. Kamu bisa menambahkannya lagi kapan saja.',
      confirm: 'Hapus',
      danger: true
    })
    if (!ok) return
    await window.api.settings.clearKey(provider)
    setUrl('')
    onChanged()
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end gap-2">
        {isCustom && (
          <Field label="Alamat endpoint (base URL)" className="flex-[1.3]">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={onEnter}
              placeholder={urlPlaceholder}
              spellCheck={false}
              className={cx(inputCls, 'h-11 font-mono text-sm')}
            />
          </Field>
        )}
        <Field label={isCustom ? 'API key (opsional)' : label} className="flex-1">
          <div className="relative">
            {showStored ? (
              <input
                readOnly
                value={preview ?? ''}
                aria-label={`${label} tersimpan`}
                className={cx(inputCls, 'h-11 cursor-default bg-paper font-mono text-sm')}
              />
            ) : (
              <input
                type={showTyped ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                autoFocus={!isCustom && !!preview}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                onKeyDown={onEnter}
                placeholder={
                  isCustom ? (preview ? `Tersimpan (${preview}) · isi untuk mengganti` : 'Kosongkan untuk server lokal') : placeholder
                }
                className={cx(inputCls, 'h-11 pr-11')}
              />
            )}
            {!showStored && key.length > 0 && (
              <button
                type="button"
                aria-label={showTyped ? 'Sembunyikan kunci' : 'Tampilkan kunci'}
                title={showTyped ? 'Sembunyikan kunci' : 'Tampilkan kunci'}
                onClick={() => setShowTyped(!showTyped)}
                className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:bg-sand hover:text-ink"
              >
                {showTyped ? <EyeOff className="size-[17px]" /> : <Eye className="size-[17px]" />}
              </button>
            )}
          </div>
        </Field>
        {showStored ? (
          <Button className="h-11" onClick={() => setEditing(true)}>
            Ganti
          </Button>
        ) : (
          <Button variant="accent" className="h-11" disabled={!canSave} loading={busy === 'save'} onClick={() => void save()}>
            Simpan dan tes
          </Button>
        )}
        {!isCustom && editing && !!preview && (
          <Button
            variant="ghost"
            className="h-11"
            onClick={() => {
              setEditing(false)
              setKey('')
            }}
          >
            Batal
          </Button>
        )}
        {configured && (
          <>
            <Button className="h-11" loading={busy === 'test'} onClick={() => void test()}>
              Tes
            </Button>
            <IconButton label={`Hapus ${name}`} size={44} className="text-bad-ink" onClick={() => void clear()}>
              <Trash2 className="size-[18px]" />
            </IconButton>
          </>
        )}
      </div>
      {unsaved && <p className="-mt-1 text-[13px] font-semibold text-accent-dark">Kunci belum tersimpan. Tekan Enter atau klik Simpan dan tes.</p>}
      {hint && <p className="-mt-1 text-[13px] text-ink-2">{hint}</p>}
      <div className="flex items-center gap-2 text-[13px] text-ink-2">
        <span className={cx('flex-1', configured && status?.lastOk === false && 'text-bad-ink')}>
          {configured && status?.lastMessage
            ? `${status.lastMessage}${status.checkedAt && !status.unreadable ? ` · dicek ${relativeTime(status.checkedAt)}` : ''}`
            : help}
        </span>
        {link && (
          <button
            type="button"
            onClick={() => void window.api.app.openExternal(link)}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-accent-dark hover:underline"
          >
            {linkLabel}
            <ExternalLink className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}

function Card({ children }: { children: ReactNode }) {
  return <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface px-5 py-[18px]">{children}</section>
}

function SectionTitle({ icon, title, sub }: { icon: ReactNode; title: string; sub: ReactNode }) {
  return (
    <div className="mt-5 flex items-start gap-3">
      <span className="mt-1 text-ink">{icon}</span>
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-[22px] font-bold leading-tight">{title}</h2>
        <p className="text-sm text-ink-2">{sub}</p>
      </div>
    </div>
  )
}

function LlmSection({ settings, statusOf, onChanged, onSettings }: { settings: AppSettings; statusOf: (p: ApiProvider) => KeyStatus | undefined; onChanged: () => void; onSettings: (s: AppSettings) => void }) {
  const { toast } = useApp()
  const provider = settings.llmProvider
  const spec = LLM_PROVIDERS.find((p) => p.id === provider)!
  const status = statusOf(llmKeyOf(provider))
  const configured = !!status?.configured
  const [openPicker, setOpenPicker] = useState(false)
  const scope = provider === 'custom' ? settings.customBaseUrl : provider === 'router' ? settings.imageBaseUrl : ''
  const models = useModels(provider, configured && status?.lastOk !== false, scope)
  const model = settings.llmModels[provider]
  const selected = models.models.find((m) => m.id === model)

  const options: ProviderOption<LlmProvider>[] = LLM_PROVIDERS.map((p) => ({
    id: p.id,
    name: p.name,
    note: p.note,
    logo: p.id === 'router' ? 'openai' : p.id,
    status: statusOf(llmKeyOf(p.id))
  }))

  return (
    <>
      <SectionTitle
        icon={<Cpu className="size-5" />}
        title="Penyusun cerita (AI LLM)"
        sub="Pilih satu penyedia untuk menyusun klip, naskah, dan pemeran. Hanya penyedia yang dipilih yang dipakai."
      />
      <ProviderSelect
        value={provider}
        options={options}
        onChange={async (id) => {
          setOpenPicker(false)
          onSettings(await window.api.settings.set({ llmProvider: id }))
        }}
      />
      <Card key={provider}>
        {provider === 'router' ? (
          <p className={cx('rounded-lg px-3 py-2.5 text-[13px] leading-relaxed', configured && status?.lastOk !== false ? 'bg-ok-soft text-ok-ink' : 'bg-sun-soft text-sun-ink')}>
            {configured && status?.lastOk !== false
              ? `Memakai 9router di ${settings.imageBaseUrl} dengan kunci yang sama seperti gambar ChatGPT. Ganti alamat atau kuncinya di bagian Gambar dan video di bawah.`
              : 'Atur dulu alamat dan kunci 9router di bagian Gambar dan video › ChatGPT / OpenAI di bawah. Penyusun cerita ini memakai pengaturan yang sama.'}
          </p>
        ) : (
        <KeyForm
          provider={provider}
          name={spec.name}
          status={status}
          help={provider === 'custom'
            ? 'Contoh: http://localhost:11434/v1 untuk Ollama, http://localhost:1234/v1 untuk LM Studio, https://api.x.ai/v1 untuk Grok.'
            : provider === 'anthropic'
              ? 'Pakai API key Anthropic. Daftar model Claude diambil dari akunmu setelah kunci disimpan.'
              : 'Setelah kunci disimpan, daftar model diambil langsung dari penyedianya.'}
          hint={
            provider === 'gemini' && settings.defaultTtsProvider === 'gemini' && geminiTtsKey(statusOf).shared
              ? 'Gemini TTS juga memakai kunci ini, selama kunci khusus suaranya masih kosong.'
              : undefined
          }
          link={spec.link}
          linkLabel={spec.linkLabel}
          customUrl={settings.customBaseUrl}
          onChanged={onChanged}
          onSaved={async (r) => {
            if (!r.ok) return
            onSettings(await window.api.settings.get())
            if (configured) void models.refresh()
            if (!model) setOpenPicker(true)
          }}
        />
        )}
        {configured && status?.lastOk !== false && (
          <div className="flex flex-col gap-1.5 border-t border-dashed border-line pt-4">
            <span className="text-sm font-semibold">Model untuk menyusun cerita</span>
            <ModelPicker
              value={model}
              models={models.models}
              loading={models.loading}
              error={models.error}
              fetchedAt={models.fetchedAt}
              onChange={async (id) => {
                setOpenPicker(false)
                onSettings(await window.api.settings.set({ llmModels: { ...settings.llmModels, [provider]: id } }))
                toast('success', `Cerita akan disusun oleh ${spec.name} · ${id}`)
              }}
              onRefresh={() => void models.refresh()}
              allowCustom={provider === 'custom'}
              defaultOpen={openPicker}
              placeholder="Pilih model dari daftar"
            />
            {selected?.description && <p className="line-clamp-2 text-[13px] text-muted">{selected.description}</p>}
            {selected && provider === 'openrouter' && !selected.tags.includes('JSON') && (
              <p className="text-[13px] text-sun-ink">
                Model ini tidak mendukung output JSON terstruktur. Aplikasi tetap mencoba, tapi model berlabel JSON biasanya lebih stabil.
              </p>
            )}
          </div>
        )}
      </Card>
    </>
  )
}

function TtsSection({ settings, statusOf, onChanged, onSettings }: { settings: AppSettings; statusOf: (p: ApiProvider) => KeyStatus | undefined; onChanged: () => void; onSettings: (s: AppSettings) => void }) {
  const provider = settings.defaultTtsProvider
  const gemini = geminiTtsKey(statusOf)
  // The key form edits the narration's own key; readiness follows the key narration really uses.
  const keyProvider: ApiProvider = provider === 'gemini' ? 'gemini-tts' : 'elevenlabs'
  const status = provider === 'gemini' ? gemini.status : statusOf('elevenlabs')
  const ready = !!status?.configured && status.lastOk !== false
  const models = useModels(provider === 'gemini' ? 'gemini-tts' : 'elevenlabs', ready)
  const storyKey = statusOf('gemini')?.configured
  const options: ProviderOption<TtsProvider>[] = [
    {
      id: 'gemini',
      name: 'Gemini TTS',
      note: 'Suara Google Gemini, 30 pilihan suara, mendukung bahasa Indonesia.',
      logo: 'gemini',
      status: gemini.status
    },
    {
      id: 'elevenlabs',
      name: 'ElevenLabs',
      note: 'Suara sangat natural dengan waktu kata yang presisi untuk caption karaoke.',
      logo: 'elevenlabs',
      status: statusOf('elevenlabs')
    }
  ]
  const value = provider === 'gemini' ? settings.geminiTtsModel : settings.elevenModel
  return (
    <>
      <SectionTitle
        icon={<Mic className="size-5" />}
        title="Suara narator (TTS)"
        sub="Penyedia suara bawaan untuk proyek baru. Setiap proyek tetap bisa memilih sendiri di langkah Ide cerita."
      />
      <ProviderSelect value={provider} options={options} onChange={async (id) => onSettings(await window.api.settings.set({ defaultTtsProvider: id }))} />
      <Card key={provider}>
        <KeyForm
          provider={keyProvider}
          name={provider === 'gemini' ? 'Gemini TTS' : 'ElevenLabs'}
          status={statusOf(keyProvider)}
          label={provider === 'gemini' ? 'API key khusus suara' : undefined}
          placeholder={provider === 'gemini' ? 'Tempel API key Gemini untuk suara (opsional)' : undefined}
          help={
            provider === 'gemini'
              ? 'Kunci Gemini dari Google AI Studio. Boleh dari akun atau project lain, supaya kuota suara terpisah dari penyusun cerita.'
              : 'Kunci API dari akun ElevenLabs.'
          }
          hint={
            provider !== 'gemini'
              ? undefined
              : !gemini.shared
                ? 'Suara narator memakai kunci ini, terpisah dari kunci penyusun cerita.'
                : storyKey
                  ? 'Kosong: suara narator memakai kunci Google Gemini di Penyusun cerita. Isi di sini kalau mau kunci terpisah.'
                  : undefined
          }
          link={provider === 'gemini' ? 'https://aistudio.google.com/apikey' : 'https://elevenlabs.io/app/settings/api-keys'}
          linkLabel={provider === 'gemini' ? 'Buat kunci di Google AI Studio' : 'Buat kunci di ElevenLabs'}
          onChanged={onChanged}
          onSaved={(r) => r.ok && void models.refresh()}
        />
        {ready && (
          <div className="flex flex-col gap-1.5 border-t border-dashed border-line pt-4">
            <span className="text-sm font-semibold">Model suara</span>
            <ModelPicker
              value={value}
              models={models.models}
              loading={models.loading}
              error={models.error}
              fetchedAt={models.fetchedAt}
              onChange={async (id) => onSettings(await window.api.settings.set(provider === 'gemini' ? { geminiTtsModel: id } : { elevenModel: id }))}
              onRefresh={() => void models.refresh()}
            />
          </div>
        )}
      </Card>
    </>
  )
}

function OpenAiImageCard({ settings, status, onChanged, onSettings }: { settings: AppSettings; status?: KeyStatus; onChanged: () => void; onSettings: (s: AppSettings) => void }) {
  const { toast } = useApp()
  const ready = !!status?.configured && status.lastOk !== false
  const models = useModels('openai-image', ready, settings.imageBaseUrl)
  return (
    <Card>
      <KeyForm
        provider="openai-image"
        name="Gambar ChatGPT / OpenAI"
        status={status}
        urlPlaceholder="http://localhost:20128/v1"
        help="Untuk 9router: jalankan 9router, sambungkan akun ChatGPT (Codex) di dashboard-nya, lalu isi http://localhost:20128/v1. Untuk API resmi OpenAI: https://api.openai.com/v1 dan API key dari platform.openai.com."
        link="https://9router.com/"
        linkLabel="Tentang 9router"
        customUrl={settings.imageBaseUrl}
        onChanged={onChanged}
        onSaved={async (r) => {
          onSettings(await window.api.settings.get())
          if (r.ok) void models.refresh()
        }}
      />
      <p className="text-[13px] leading-relaxed text-muted">
        Tes koneksi memeriksa endpoint dan kunci, tanpa membuat gambar. Model yang terdaftar belum menjamin akses generasi. Jika muncul “No account entitled” padahal akunmu Plus/Pro, periksa koneksi dan sambungkan ulang akun itu di dashboard 9router agar status paket diperbarui. Pesan router ini tidak memastikan paket langgananmu.
      </p>
      {status?.configured && (
        <div className="flex flex-col gap-1.5 border-t border-dashed border-line pt-4">
          <span className="text-sm font-semibold">Model gambar</span>
          <ModelPicker
            value={settings.imageApiModel}
            models={models.models}
            loading={models.loading}
            error={models.error}
            fetchedAt={models.fetchedAt}
            onChange={async (id) => {
              onSettings(await window.api.settings.set({ imageApiModel: id }))
              toast('success', `Gambar klip akan dibuat oleh ${id}`)
            }}
            onRefresh={() => void models.refresh()}
            allowCustom
            placeholder="Pilih atau ketik model, misalnya cx/gpt-image-2"
          />
          <p className="text-[13px] text-muted">
            {models.models.find((m) => m.id === settings.imageApiModel)?.tags.includes('Referensi')
              ? 'Model ini memakai lembar karakter sebagai referensi, jadi wajah dan kostum tokoh tetap sama di tiap klip.'
              : 'Model ini tanpa lembar karakter sebagai referensi, jadi wajah tokoh bisa sedikit berubah antar klip. Pilih model berlabel Referensi supaya konsisten.'}
          </p>
        </div>
      )}
    </Card>
  )
}

function ImageSection({ settings, statusOf, onChanged, onSettings }: { settings: AppSettings; statusOf: (p: ApiProvider) => KeyStatus | undefined; onChanged: () => void; onSettings: (s: AppSettings) => void }) {
  const options: ProviderOption<ImageProvider>[] = [
    { id: 'higgsfield', name: 'Higgsfield', note: 'GPT Image 2.5, Soul, Recraft, dan model lain. Bisa pakai lembar karakter.', logo: 'higgsfield', status: statusOf('higgsfield') },
    { id: 'openai', name: 'ChatGPT / OpenAI', note: 'Lewat 9router (akun ChatGPT) atau API resmi OpenAI.', logo: 'openai', status: statusOf('openai-image') },
    { id: 'gflow', name: 'Google Flow', note: 'Nano Banana lewat akun Google kamu, tanpa API key gambar.', logo: 'gemini' }
  ]
  const videoOptions: ProviderOption<VideoProvider>[] = [
    { id: 'higgsfield', name: 'Higgsfield', note: 'Kling, Seedance, Veo, dan lainnya lewat API key Higgsfield.', logo: 'higgsfield', status: statusOf('higgsfield') },
    { id: 'gflow', name: 'Google Flow', note: 'Video dari akun Google AI Pro kamu, memakai kredit Flow tanpa API key video.', logo: 'gemini' }
  ]
  return (
    <>
      <SectionTitle
        icon={<ImageIcon className="size-5" />}
        title="Gambar dan video"
        sub="Pilih siapa yang membuat gambar klip dan lembar karakter, dan siapa yang menjadikannya video AI. Video juga bisa diimpor sendiri di Storyboard."
      />
      <ProviderSelect value={settings.imageProvider} options={options} onChange={async (id) => onSettings(await window.api.settings.set({ imageProvider: id, ...(id === 'gflow' ? { gflowBackend: 'flow-skill' as const } : {}) }))} />
      {settings.imageProvider === 'openai' && <OpenAiImageCard settings={settings} status={statusOf('openai-image')} onChanged={onChanged} onSettings={onSettings} />}
      <span className="text-sm font-semibold">Video AI</span>
      <ProviderSelect
        value={settings.videoProvider}
        options={videoOptions}
        onChange={async (id) => onSettings(await window.api.settings.set({ videoProvider: id }))}
      />
      {(settings.videoProvider === 'gflow' || settings.imageProvider === 'gflow') && <GflowCard settings={settings} onSettings={onSettings} />}
      <HiggsfieldCard status={statusOf('higgsfield')} onChanged={onChanged} imagesElsewhere={settings.imageProvider !== 'higgsfield'} />
    </>
  )
}

/** Google login stays in a dedicated Chrome profile owned by the selected local backend. */
function GflowCard({ settings, onSettings }: { settings: AppSettings; onSettings: (s: AppSettings) => void }) {
  const { toast } = useApp()
  const [status, setStatus] = useState<GflowStatus | null>(null)
  const [working, setWorking] = useState<string | null>(null)
  const elapsed = useElapsed(working != null)
  const skill = settings.gflowBackend === 'flow-skill'
  const model = gflowModel(settings.gflowModel)
  const patch = async (value: Partial<AppSettings>): Promise<void> => {
    try {
      onSettings(await window.api.settings.set(value))
      setStatus(null)
    } catch (e) { toast('error', errorText(e)) }
  }
  const act = async (label: string, task: () => Promise<void>): Promise<void> => {
    setWorking(label)
    try { await task() } catch (e) { toast('error', errorText(e)) } finally { setWorking(null) }
  }
  return (
    <Card>
      <div className="flex items-center gap-3">
        <ProviderLogo id="gemini" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-bold">Google Flow</span>
          <span className="text-[13px] text-ink-2">Pakai langganan Google AI kamu. Kredit Flow tetap terpakai.</span>
        </div>
        {status && <Badge tone={status.state === 'ready' ? 'ok' : 'warn'}>{status.state === 'ready' ? 'Terhubung' : status.state === 'busy' ? 'Sedang dipakai' : status.state === 'missing' ? 'Belum siap' : 'Perlu dicek'}</Badge>}
      </div>
      <Select
        label="Penghubung Google Flow"
        value={settings.gflowBackend}
        disabled={working != null || settings.imageProvider === 'gflow'}
        options={[
          { value: 'flow-skill', label: 'Google Flow Skill', note: 'Runtime bawaan yang sudah diaudit; mendukung gambar dan gambar ke video.' },
          { value: 'gflow-cli', label: 'gflow-cli (lama)', note: 'Untuk instalasi lama. Gambar ke video belum tersedia di sebagian tampilan Flow baru.' }
        ]}
        onChange={(value) => void patch({ gflowBackend: value })}
      />
      {skill && (
        <>
          <Field label="Profil akun Google" hint="Contoh: utama, akun-2, akun-3. Setiap nama punya login Chrome terpisah. Huruf, angka, minus, atau garis bawah.">
            <input key={settings.gflowProfile} aria-label="Profil akun Google" className={cx(inputCls, 'h-11')} defaultValue={settings.gflowProfile} disabled={working != null}
              onBlur={(e) => {
                const value = e.target.value.trim()
                if (!/^[a-zA-Z0-9_-]{1,40}$/.test(value)) { e.target.value = settings.gflowProfile; toast('error', 'Nama profil tidak valid. Gunakan 1–40 huruf, angka, minus, atau garis bawah.'); return }
                if (value !== settings.gflowProfile) void patch({ gflowProfile: value })
              }} />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Resolusi generasi">
              <Select label="Resolusi generasi Flow" value={settings.gflowResolution} disabled={working != null}
                options={[{ value: '360p', label: '360p · draf hemat', note: 'Tergantung dukungan model.' }, { value: '720p', label: '720p' }]}
                onChange={(value) => void patch({ gflowResolution: value })} />
            </Field>
            <Field label="Maksimal kredit per generasi" hint="Generasi berhenti jika harga tidak terbaca atau melebihi batas ini.">
              <input key={settings.gflowMaxCredits} aria-label="Maksimal kredit per generasi" type="number" min={1} max={1000} className={cx(inputCls, 'h-11')} defaultValue={settings.gflowMaxCredits} disabled={working != null}
                onBlur={(e) => { const value = Number(e.target.value); if (Number.isInteger(value) && value >= 1 && value <= 1000) void patch({ gflowMaxCredits: value }); else e.target.value = String(settings.gflowMaxCredits) }} />
            </Field>
          </div>
          <p className="text-[13px] leading-relaxed text-ink-2">Runtime bawaan dikunci ke kode yang diaudit. Sesi disimpan di profil Chrome khusus; tidak ada salinan cookie JSON atau rekaman browser. Gunakan profil ini hanya untuk Flow.</p>
          <p className="text-[13px] leading-relaxed text-muted">Siapkan Python 3.10–3.14 dan Google Chrome di komputer kamu, lalu klik Siapkan runtime. Mendukung Windows x64 serta macOS Intel dan Apple Silicon.</p>
        </>
      )}
      {status && <p className={cx('text-[13px] leading-relaxed', status.state === 'ready' ? 'text-ok-ink' : 'text-sun-ink')}>
        {status.state === 'ready' ? `Terhubung · ${status.credits ?? 0} kredit Flow${status.plan ? ` · ${status.plan}` : ''}` : status.message}
      </p>}
      <div className="flex flex-wrap gap-2">
        {skill && <Button size="sm" disabled={working != null} onClick={() => void act('Menyiapkan runtime', async () => {
          await window.api.gflow.install()
          await patch({ gflowPython: '' })
          toast('info', 'Runtime siap. Klik Login Google untuk profil ini.')
        })}>Siapkan runtime</Button>}
        <Button size="sm" disabled={working != null} onClick={() => void act('Mengecek koneksi dan kredit', async () => setStatus(await window.api.gflow.status()))}>Cek koneksi & kredit</Button>
        <Button size="sm" variant="secondary" disabled={working != null} onClick={() => void act('Membuka login', async () => {
          await window.api.gflow.login()
          toast('info', 'Login lewat jendela Chrome. Setelah selesai, klik Cek koneksi & kredit.')
        })}>Login Google</Button>
        <Button size="sm" variant="secondary" disabled={working != null} onClick={() => void act('Membuka Flow', () => window.api.gflow.openFlow())}>Buka Flow</Button>
      </div>
      {working && <p role="status" className="text-sm text-ink-2">{working} · {elapsed ?? '0:00'}</p>}
      {!skill && status?.state === 'missing' && <code className="rounded-lg bg-sand px-2.5 py-1.5 font-mono text-xs text-ink">py -m pip install gflow-cli</code>}
      <p className="text-[13px] leading-relaxed text-muted">Login dilakukan sendiri di Chrome. Tutup jendela Buka Flow sebelum membuat gambar atau video. Popup sambutan dan persetujuan unggah gambar perlu kamu selesaikan di sana.</p>
      {settings.imageProvider === 'gflow' && <Field label="Model gambar"><Select label="Model gambar Flow" value={settings.gflowImageModel} disabled={working != null}
        options={Object.entries(FLOW_SKILL_IMAGE_MODELS).map(([value, label]) => ({ value, label }))}
        onChange={(value) => void patch({ gflowImageModel: value })} /></Field>}
      <div className="flex flex-col gap-1.5 border-t border-dashed border-line pt-4">
        <span className="text-sm font-semibold">Model video</span>
        <Segmented size="sm" value={model.id} onChange={(id) => void patch({ gflowModel: id })} options={GFLOW_MODELS.map((m) => ({ id: m.id, label: m.label }))} />
        <p className="text-[13px] text-muted">{model.note} {settings.gflowBackend === 'flow-skill' ? 'Veo memakai 8 detik di Flow; hasilnya dipotong mengikuti panjang klip. Durasi Omni mengikuti pilihan yang tersedia.' : 'Veo Lite memakai 8 detik; model lain mengikuti panjang klip dan pilihan yang tersedia di Flow.'}</p>
      </div>
      {skill && <details className="text-[13px] text-muted">
        <summary className="cursor-pointer">Python khusus (opsional)</summary>
        <input key={settings.gflowPython} aria-label="Python khusus Flow" className={cx(inputCls, 'mt-2 h-11')} defaultValue={settings.gflowPython} placeholder="Kosongkan untuk runtime bawaan" onBlur={(e) => void patch({ gflowPython: e.target.value.trim() })} />
        <p className="mt-1">Hanya untuk lingkungan Python tepercaya dengan versi dependensi yang sesuai.</p>
      </details>}
      <p className="border-t border-dashed border-line pt-4 text-[13px] leading-relaxed text-ink-2">Integrasi ini tidak resmi dan dapat berhenti saat tampilan Flow berubah. Gambar dan video dibuat satu per satu tanpa mencoba ulang generasi otomatis. Prompt dan gambar referensi dikirim ke Google. Harga yang terbaca adalah pemeriksaan sebelum kirim; pemakaian akhir tetap ditentukan Google.</p>
    </Card>
  )
}

function HiggsfieldCard({ status, onChanged, imagesElsewhere }: { status?: KeyStatus; onChanged: () => void; imagesElsewhere: boolean }) {
  return (
    <>
      <Card>
        <div className="flex items-center gap-3">
          <ProviderLogo id="higgsfield" />
          <div className="flex flex-1 flex-col">
            <span className="text-base font-bold">Higgsfield</span>
            <span className="text-[13px] text-ink-2">
              {imagesElsewhere
                ? 'Untuk Video AI (Kling, Seedance, dan lainnya). Opsional: boleh kosong kalau videonya kamu impor sendiri.'
                : 'GPT Image 2.5, Kling, Seedance, dan model lain dari akun Higgsfield kamu'}
            </span>
          </div>
          <StatusBadge status={status} />
        </div>
        <KeyForm
          provider="higgsfield"
          name="Higgsfield"
          status={status}
          placeholder="Tempel hasil tombol Copy API key"
          hint={
            <>
              Di console Higgsfield, buka API Keys lalu klik <strong className="text-ink">Copy API key</strong> dan tempel di sini. Formatnya{' '}
              <code className="rounded bg-sand px-1 font-mono text-xs">KEY_ID:KEY_SECRET</code>. Kalau kamu memegang Key ID dan Secret terpisah, gabungkan
              dengan titik dua.
            </>
          }
          help="Kunci dicek dengan permintaan estimasi biaya, tanpa memakai kredit."
          link="https://higgsfield.ai/s/higgsfield-api-yt-bangtutorial-lPMrHK"
          linkLabel="Buka console Higgsfield"
          onChanged={onChanged}
        />
        <p className="flex items-start gap-2.5 border-t border-dashed border-line pt-4 text-[13px] leading-relaxed text-ink-2">
          <Film className="mt-0.5 size-4 shrink-0" />
          <span>
            Semua {HF_IMAGE_MODELS.length} model gambar dan {HF_VIDEO_MODELS.length} model video Higgsfield bisa dipakai. Modelnya dipilih per proyek
            di langkah <strong className="text-ink">Ide cerita</strong>, bagian Model AI.
          </span>
        </p>
      </Card>
    </>
  )
}

/** Upload-Post: the key, and which of the account's profiles Clipper posts from. */
function UploadPostSection({ settings, status, onChanged, onSettings }: { settings: AppSettings; status?: KeyStatus; onChanged: () => void; onSettings: (s: AppSettings) => void }) {
  const { toast } = useApp()
  const [profiles, setProfiles] = useState<UploadPostProfile[] | null>(null)
  const [loading, setLoading] = useState(false)
  const connected = !!status?.configured && status.lastOk !== false
  const load = async (): Promise<void> => {
    setLoading(true)
    try {
      const list = await window.api.uploadPost.profiles()
      setProfiles(list)
      // One profile is the common case: pick it, so nothing more needs setting.
      if (list.length && !list.some((p) => p.username === settings.uploadPostUser)) onSettings(await window.api.settings.set({ uploadPostUser: list[0].username }))
    } catch (e) {
      setProfiles(null)
      toast('error', errorText(e))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    if (connected) void load()
    else setProfiles(null)
  }, [connected, status?.preview])
  const profile = profiles?.find((p) => p.username === settings.uploadPostUser)
  const label = (id: string): string => UPLOAD_PLATFORMS.find((p) => p.id === id)?.label ?? id
  return (
    <>
      <SectionTitle
        icon={<Share2 className="size-5" />}
        title="Unggah otomatis (Upload-Post)"
        sub="Opsional. Klip dari Clipper bisa langsung terbit ke TikTok, Instagram Reels, YouTube Shorts, dan Facebook Reels lewat akun Upload-Post milikmu."
      />
      <Card>
        <div className="flex items-center gap-3">
          <div className="flex flex-1 flex-col">
            <span className="text-base font-bold">Upload-Post</span>
            <span className="text-[13px] text-ink-2">Akun sosialmu dihubungkan sekali di situsnya; Bang Story hanya mengirim videonya.</span>
          </div>
          <StatusBadge status={status} />
        </div>
        <KeyForm
          provider="upload-post"
          name="Upload-Post"
          status={status}
          placeholder="Tempel API key Upload-Post"
          help="Kunci dicek dengan membaca akunmu, tanpa mengunggah apa pun."
          link="https://app.upload-post.com"
          linkLabel="Buka Upload-Post"
          onChanged={onChanged}
        />
        {connected && (
          <div className="flex flex-col gap-2.5 border-t border-dashed border-line pt-4">
            <div className="flex items-end gap-2">
              <Field label="Profil yang dipakai" className="flex-1">
                <Select
                  label="Profil Upload-Post"
                  value={settings.uploadPostUser}
                  onChange={async (uploadPostUser) => onSettings(await window.api.settings.set({ uploadPostUser }))}
                  options={(profiles ?? []).map((p) => ({ value: p.username, label: p.username, note: p.accounts.length ? p.accounts.map((a) => label(a.id)).join(', ') : 'Belum ada akun sosial yang terhubung' }))}
                  disabled={!profiles?.length}
                  menuWidth={360}
                />
              </Field>
              <Button className="h-11" loading={loading} onClick={() => void load()}>
                Muat ulang
              </Button>
            </div>
            {profiles && !profiles.length && (
              <p className="text-[13px] text-sun-ink">Akun ini belum punya profil. Buat profil dan hubungkan TikTok, Instagram, atau YouTube-mu di app.upload-post.com, lalu klik Muat ulang.</p>
            )}
            {profile && (
              <p className="text-[13px] text-ink-2">
                {profile.accounts.length
                  ? <>Terhubung: {profile.accounts.map((a) => `${label(a.id)}${a.name ? ` (${a.name})` : ''}`).join(', ')}.</>
                  : 'Profil ini belum punya akun sosial yang terhubung. Hubungkan dulu di app.upload-post.com.'}
              </p>
            )}
          </div>
        )}
        <p className="flex items-start gap-2.5 border-t border-dashed border-line pt-4 text-[13px] leading-relaxed text-ink-2">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>Paket gratis Upload-Post memberi 10 unggahan per bulan dan belum termasuk TikTok. Tanpa Upload-Post pun Clipper tetap jalan: klipnya tersimpan di folder ekspor untuk kamu unggah sendiri.</span>
        </p>
      </Card>
    </>
  )
}

export function Settings() {
  const { go, route } = useApp()
  const back = route.name === 'settings' && route.back ? route.back : ({ name: 'home' } as const)
  const [tab, setTab] = useState<Tab>('services')
  const [keys, setKeys] = useState<KeyStatus[]>([])
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [folder, setFolder] = useState('')

  const reload = (): void => {
    void window.api.settings.keys().then(setKeys)
    void window.api.settings.get().then(setSettings)
  }
  useEffect(() => {
    reload()
    void window.api.exporter.defaultFolder().then(setFolder)
  }, [])

  const statusOf = (p: ApiProvider): KeyStatus | undefined => keys.find((k) => k.provider === p)

  const NAV: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'services', label: 'Layanan AI dan kunci', icon: <KeyRound className="size-[18px]" /> },
    { id: 'general', label: 'Umum', icon: <SlidersHorizontal className="size-[18px]" /> },
    { id: 'about', label: 'Tentang aplikasi', icon: <Info className="size-[18px]" /> }
  ]

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-[68px] shrink-0 items-center gap-3.5 border-b border-line bg-surface px-8">
        <button type="button" onClick={() => go({ name: 'home' })}>
          <Logo />
        </button>
        <span className="text-xl text-line-3">/</span>
        <span className="font-semibold">Pengaturan</span>
        <div className="flex-1" />
        <Button icon={<ArrowLeft className="size-[18px]" />} onClick={() => go(back)}>
          {back.name === 'project' ? 'Kembali ke proyek' : 'Kembali ke beranda'}
        </Button>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)]">
        <nav aria-label="Bagian pengaturan" className="flex flex-col gap-1 border-r border-line pl-6 pr-4 pt-7">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              aria-current={tab === n.id ? 'page' : undefined}
              onClick={() => setTab(n.id)}
              className={cx(
                'flex h-11 items-center gap-3 rounded-xl px-3.5 text-left text-[15px]',
                tab === n.id ? 'bg-ink font-semibold text-paper' : 'font-medium text-ink hover:bg-sand'
              )}
            >
              {n.icon}
              {n.label}
            </button>
          ))}
        </nav>
        <main className="scroll-thin overflow-y-auto">
          <div className="flex max-w-[900px] flex-col gap-3.5 px-14 pb-24 pt-8">
            {tab === 'services' && settings && (
              <>
                <div>
                  <h1 className="font-display text-[34px] font-bold tracking-[-0.015em]">Layanan AI dan kunci</h1>
                  <p className="mt-2 max-w-[700px] text-[15px] text-ink-2">
                    Bang Story memakai akun layanan milikmu sendiri. Kunci disimpan terenkripsi di komputer ini dan hanya dikirim langsung ke
                    layanan yang bersangkutan.
                  </p>
                </div>
                <LlmSection settings={settings} statusOf={statusOf} onChanged={reload} onSettings={setSettings} />
                <TtsSection settings={settings} statusOf={statusOf} onChanged={reload} onSettings={setSettings} />
                <ImageSection settings={settings} statusOf={statusOf} onChanged={reload} onSettings={setSettings} />
                <WhisperSection settings={settings} onSettings={setSettings} />
                <UpscalerSection />
                <SoundLibrarySection />
                <UploadPostSection settings={settings} status={statusOf('upload-post')} onChanged={reload} onSettings={setSettings} />
              </>
            )}

            {tab === 'general' && settings && (
              <>
                <div>
                  <h1 className="font-display text-[34px] font-bold tracking-[-0.015em]">Umum</h1>
                  <p className="mt-2 text-[15px] text-ink-2">Pilihan bawaan untuk proyek baru.</p>
                </div>
                <section className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-6">
                  <Field label="Bahasa default naskah dan suara">
                    <Select
                      label="Bahasa default naskah dan suara"
                      value={settings.defaultLanguage}
                      onChange={async (v) => setSettings(await window.api.settings.set({ defaultLanguage: v }))}
                      options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
                      className="max-w-[320px]"
                    />
                  </Field>
                  <Field label="Folder ekspor">
                    <div className="flex gap-2">
                      <div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line bg-sand px-3.5 font-mono text-[13px]">
                        <FolderOpen className="size-[17px] shrink-0 text-ink-2" />
                        <span className="truncate">{folder}</span>
                      </div>
                      <Button
                        className="h-11"
                        onClick={async () => {
                          const f = await window.api.exporter.pickFolder()
                          if (f) setFolder(f)
                        }}
                      >
                        Ganti folder
                      </Button>
                    </div>
                  </Field>
                </section>
              </>
            )}

            {tab === 'about' && <AboutSection />}
          </div>
        </main>
      </div>
    </div>
  )
}
