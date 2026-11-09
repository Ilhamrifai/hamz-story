import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, BookOpenCheck, CheckCircle2, Copy, ExternalLink, Music, XCircle } from 'lucide-react'
import type { Asset, AudioLicense } from '@shared/types'
import { hadithById, hadithLinks, hadithReference } from '@shared/hadith'
import { hikmahChecks, hikmahVerifyKey } from '@shared/hikmahCheck'
import { AUDIO_LICENSES, audioCredits, audioInventory, audioLicenseOf, type AudioRole, type AudioUse } from '@shared/audioLicense'
import { Badge, Button, Modal, cx, inputCls } from '../../components/ui'
import { Select } from '../../components/Select'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/**
 * The hadith source check of a Hikmah hadis project, shown in the export dialog. Automatic checks catch a changed
 * quote or a stray reference; the tick records that a person opened the source, which no check can replace.
 */
export function HikmahSourceCheck() {
  const project = useProject((s) => s.project)
  const clips = useProject((s) => s.clips)
  const updateEditor = useProject((s) => s.updateEditor)
  const hikmah = project?.editor.hikmah
  if (!project || !hikmah) return null
  const hadith = hadithById(hikmah.hadithId)
  if (!hadith)
    return <p role="alert" className="rounded-xl border border-bad-ink/40 bg-bad-soft px-3.5 py-2.5 text-[13px] text-bad-ink">Hadis proyek ini tidak ditemukan. Pilih hadisnya lagi di langkah Ide.</p>
  const checks = hikmahChecks(hadith, clips)
  const key = hikmahVerifyKey(hadith, clips)
  const verified = hikmah.verified?.key === key
  const blocked = checks.some((c) => c.level === 'block' && !c.ok)

  return (
    <section className={cx('flex flex-col gap-2.5 rounded-[14px] border px-3.5 py-3', verified && !blocked ? 'border-ok-ink/40 bg-ok-soft/30' : 'border-sun bg-sun-soft/40')}>
      <div className="flex flex-wrap items-center gap-2">
        <BookOpenCheck className="size-[18px] text-ink-2" />
        <span className="text-sm font-semibold">Periksa sumber hadis</span>
        <span className="flex-1" />
        <Badge tone={blocked ? 'bad' : verified ? 'ok' : 'warn'}>{blocked ? 'Perlu diperbaiki' : verified ? 'Sudah diperiksa' : 'Belum diperiksa'}</Badge>
      </div>
      <div className="flex flex-col gap-1.5 rounded-xl bg-surface px-3 py-2.5">
        <p dir="rtl" lang="ar" className="text-right text-base leading-loose">{hadith.arabic}</p>
        <p className="text-[13px] leading-relaxed text-ink-2">{hadith.translation}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="font-semibold">{hadithReference(hadith)}</span>
          <span className="text-muted">Perawi: {hadith.narrator}</span>
        </div>
        {hadithLinks(hadith).map((l) => (
          <div key={l.url} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
            <button type="button" onClick={() => void window.api.app.openExternal(l.url)} className="inline-flex items-center gap-1 font-semibold text-accent-dark hover:underline">
              {l.reference ?? l.label}
              <ExternalLink className="size-3" />
            </button>
            {l.inBook && <span className="text-muted">In-book: {l.inBook}</span>}
            {l.english && <span className="text-muted">Terjemahan Inggris: {l.english}</span>}
          </div>
        ))}
      </div>
      <ul className="flex flex-col gap-1">
        {checks.map((c) => (
          <li key={c.id} className="flex items-start gap-2 text-[13px]">
            {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok-ink" /> : c.level === 'block' ? <XCircle className="mt-0.5 size-4 shrink-0 text-bad-ink" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-sun-ink" />}
            <span className="flex flex-col">
              <span className={cx(!c.ok && 'font-semibold')}>{c.label}</span>
              {!c.ok && c.detail && <span className="text-ink-2">{c.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      {hikmah.verified && !verified && <p className="text-xs text-sun-ink">Naskah atau hadisnya berubah sejak terakhir kamu periksa, jadi perlu dicentang lagi.</p>}
      <label className={cx('flex items-start gap-2.5 text-[13px] leading-relaxed', blocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
        <input
          type="checkbox"
          className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]"
          checked={verified}
          disabled={blocked}
          onChange={(e) => updateEditor({ hikmah: { ...hikmah, verified: e.target.checked ? { key, at: Date.now() } : undefined } })}
        />
        <span>
          Aku sudah membuka sumbernya dan mencocokkan nomor riwayat, teks Arab, dan terjemahannya. Kalimat lain di naskah bukan hadis atau ayat yang dikarang.
        </span>
      </label>
    </section>
  )
}

const ROLE_LABEL: Record<AudioRole, string> = { music: 'Musik', effect: 'Efek suara', narration: 'Narasi', video: 'Suara video' }

/** One line in the export dialog: how many sounds the video uses and how many still have no license written down. */
export function AudioLicenseSummary() {
  const project = useProject((s) => s.project)
  const clips = useProject((s) => s.clips)
  const assets = useProject((s) => s.assets)
  const [open, setOpen] = useState(false)
  const uses = useMemo(() => (project ? audioInventory(project.editor, clips, assets) : []), [project, clips, assets])
  if (!project || !uses.length) return null
  const missing = uses.filter((u) => u.missing).length
  return (
    <div className={cx('flex items-center gap-3 rounded-[14px] border px-3.5 py-2.5', missing ? 'border-sun bg-sun-soft/40' : 'border-line')}>
      <Music className="size-[18px] shrink-0 text-ink-2" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold">Lisensi audio</span>
        <span className="text-[13px] text-muted">
          {uses.length} audio dipakai · {missing ? `${missing} belum dicatat sumber dan lisensinya` : 'semua sudah jelas asalnya'}
        </span>
      </div>
      <Button size="sm" onClick={() => setOpen(true)}>
        {missing ? 'Catat lisensi' : 'Lihat'}
      </Button>
      <AudioLicenseDialog open={open} onClose={() => setOpen(false)} uses={uses} />
    </div>
  )
}

function LicenseRow({ use }: { use: AudioUse }) {
  const { toast } = useApp()
  const saved = use.asset.meta.license
  const [draft, setDraft] = useState<AudioLicense>(saved ?? { license: '', source: '' })
  useEffect(() => setDraft(saved ?? { license: '', source: '' }), [use.asset.id, saved?.license, saved?.source, saved?.url])
  const info = audioLicenseOf(draft.license)

  const save = async (next: AudioLicense): Promise<void> => {
    setDraft(next)
    if (!next.license) return
    if (next.license === saved?.license && next.source === saved?.source && (next.url ?? '') === (saved?.url ?? '')) return
    try {
      const fresh: Asset = await window.api.assets.setLicense(use.asset.id, next)
      useProject.getState().addAsset(fresh)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  return (
    <div className={cx('flex flex-col gap-2 rounded-xl border px-3.5 py-3', use.missing ? 'border-sun bg-surface' : 'border-line bg-surface')}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="ink">{ROLE_LABEL[use.role]}</Badge>
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold" title={use.asset.prompt ?? ''}>{use.asset.prompt || 'Audio tanpa nama'}</span>
        <Badge tone={use.automatic ? 'info' : use.missing ? 'warn' : 'ok'}>{use.automatic ? use.origin : use.missing ? 'Belum dicatat' : 'Tercatat'}</Badge>
      </div>
      {use.note && <span className="text-[13px] text-ink-2">{use.automatic ? use.note : `${use.origin}. ${use.note}`}</span>}
      {!use.automatic && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
          <Select
            label="Lisensi"
            size="sm"
            value={draft.license}
            onChange={(license) => void save({ ...draft, license })}
            options={[{ value: '', label: 'Pilih lisensi', disabled: true }, ...AUDIO_LICENSES.map((l) => ({ value: l.id, label: l.label, note: l.hint }))]}
            menuWidth={320}
          />
          <input
            value={draft.source}
            onChange={(e) => setDraft({ ...draft, source: e.target.value })}
            onBlur={() => void save(draft)}
            placeholder={info?.credit ? 'Wajib: judul dan nama pembuatnya' : 'Sumber: situs, judul, atau pembuat'}
            aria-label="Sumber"
            className={cx(inputCls, 'h-10 text-[13px]')}
          />
          <input
            value={draft.url ?? ''}
            onChange={(e) => setDraft({ ...draft, url: e.target.value })}
            onBlur={() => void save(draft)}
            placeholder="Link halaman unduhan (https://…), opsional"
            aria-label="Link sumber"
            className={cx(inputCls, 'h-10 text-[13px] sm:col-span-2')}
          />
        </div>
      )}
    </div>
  )
}

/** Every sound the export mixes, with its origin, and fields to record where imported files came from. */
export function AudioLicenseDialog({ open, onClose, uses }: { open: boolean; onClose: () => void; uses: AudioUse[] }) {
  const { toast } = useApp()
  const credits = audioCredits(uses)
  const missing = uses.filter((u) => u.missing).length
  return (
    <Modal open={open} onClose={onClose} title="Lisensi audio" subtitle={missing ? `${missing} file belum dicatat` : 'Semua audio sudah jelas asalnya'} width={760}>
      <p className="text-[13px] leading-relaxed text-muted">
        Catat dari mana tiap musik dan efek suara kamu dapat. Kalau suatu hari ada klaim hak cipta di YouTube, kamu tinggal menunjukkan sumber dan lisensinya. Lisensi yang
        mewajibkan kredit otomatis ditulis ke deskripsi di paket upload.
      </p>
      <div className="scroll-thin flex max-h-[55vh] flex-col gap-2 overflow-y-auto pr-1">
        {uses.map((u) => <LicenseRow key={u.asset.id} use={u} />)}
      </div>
      <div className="flex items-center gap-2.5">
        <span className="flex-1 text-[13px] text-muted">{credits.length ? `${credits.length} baris kredit untuk deskripsi` : 'Belum ada audio yang wajib dikreditkan'}</span>
        <Button
          icon={<Copy className="size-4" />}
          disabled={!credits.length}
          onClick={() => void navigator.clipboard.writeText(credits.join('\n')).then(() => toast('success', 'Kredit audio disalin.'), () => toast('error', 'Gagal menyalin.'))}
        >
          Salin kredit
        </Button>
        <Button variant="ink" onClick={onClose}>Selesai</Button>
      </div>
    </Modal>
  )
}
