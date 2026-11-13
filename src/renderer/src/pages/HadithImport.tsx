import { useState } from 'react'
import { BookOpen, ExternalLink } from 'lucide-react'
import type { Hadith } from '@shared/hadith'
import { hadithRefLabel, IMPORT_MAX_WORDS, isPieceOf, type HadithImportDraft, type HadithRef } from '@shared/hadithImport'
import { Button, Field, cx, inputCls } from '../components/ui'
import { errorText } from '../lib/format'

const words = (s: string): number => s.split(/\s+/).filter(Boolean).length

/**
 * Brings a hadith that is not in the library in by its number. The app fills in the text from the published collection
 * and the user may only cut words away, so the card and the quoted translation stay the source's own words.
 */
export function HadithImport({ query, refOf, onAdded }: { query: string; refOf: HadithRef; onAdded: (h: Hadith) => void }) {
  const [draft, setDraft] = useState<HadithImportDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [arabic, setArabic] = useState('')
  const [translation, setTranslation] = useState('')
  const [title, setTitle] = useState('')
  const [anchor, setAnchor] = useState('')
  const label = hadithRefLabel(refOf)

  const fetchSource = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const d = await window.api.hadiths.lookup(query)
      setDraft(d)
      setArabic(d.arabic)
      setTranslation(d.translation)
      setTitle(d.title)
      setAnchor('')
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const save = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try { onAdded(await window.api.hadiths.add(query, { arabic, translation, title, anchor })) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  if (!draft) return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line-3 px-3.5 py-2.5 text-[13px] text-ink-2">
      <span className="min-w-0 flex-1"><strong className="text-ink">{label}</strong> belum ada di daftar. Aplikasi bisa mengambil teks Arab dan terjemahannya langsung dari Shahih {refOf.book === 'bukhari' ? 'Bukhari' : 'Muslim'}, tanpa AI.</span>
      <Button size="sm" variant="primary" loading={busy} icon={<BookOpen className="size-4" />} onClick={() => void fetchSource()}>
        {busy ? 'Mengambil… (sekali unduh ±15 MB)' : `Ambil ${label} dari sumber`}
      </Button>
      {error && <p role="alert" className="w-full rounded-lg bg-bad-soft px-3 py-2 text-bad-ink">{error}</p>}
    </div>
  )

  const ref = draft.source.ref
  const url = `https://sunnah.com/${ref.book}:${ref.number}${ref.variant}`
  const arabicOk = !!arabic.trim() && isPieceOf(arabic, draft.source.arabic)
  const translationOk = !!translation.trim() && isPieceOf(translation, draft.source.translation)
  const count = words(translation)

  return (
    <div aria-label="Ambil hadis dari sumber" className="flex flex-col gap-3 rounded-2xl border border-accent bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{ref.book === 'bukhari' ? 'Sahih al-Bukhari' : 'Sahih Muslim'} {ref.number}{ref.variant}</span>
        {draft.source.inBook && <span className="text-xs text-muted">{draft.source.inBook}</span>}
        {draft.narrator && <span className="text-xs text-muted">· Perawi: {draft.narrator}</span>}
        <span className="flex-1" />
        <button type="button" onClick={() => void window.api.app.openExternal(url)} className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent-dark hover:underline">
          Cocokkan di sunnah.com
          <ExternalLink className="size-3.5" />
        </button>
      </div>
      <p className="text-[13px] leading-relaxed text-ink-2">
        Aplikasi sudah menebak bagian sabdanya. Kamu hanya bisa <b>memotong</b> teks, tidak bisa mengubah atau menambah kata. Bagian tengah yang dilompati tandai dengan <b>…</b>
      </p>
      <Field label="Teks Arab" hint={arabicOk ? undefined : <span className="text-bad-ink">Teks Arab harus potongan utuh dari sumber. Salin lagi dari teks lengkap di bawah kalau terpotong salah.</span>}>
        <textarea dir="rtl" lang="ar" rows={3} value={arabic} onChange={(e) => setArabic(e.target.value)} className={cx(inputCls, 'py-2 text-right text-lg leading-loose', !arabicOk && 'border-bad-ink')} />
      </Field>
      <Field
        label="Terjemahan"
        hint={translationOk
          ? <span className={cx(count > IMPORT_MAX_WORDS && 'text-bad-ink')}>{count}/{IMPORT_MAX_WORDS} kata. Naskah akan membacakan terjemahan ini utuh, jadi cukup bagian sabdanya.</span>
          : <span className="text-bad-ink">Terjemahan harus potongan utuh dari sumber, tanpa kata yang diubah.</span>}
      >
        <textarea rows={4} value={translation} onChange={(e) => setTranslation(e.target.value)} className={cx(inputCls, 'py-2 text-sm leading-relaxed', !translationOk && 'border-bad-ink')} />
      </Field>
      <details className="rounded-xl bg-sand px-3.5 py-2 text-[13px] text-ink-2">
        <summary className="cursor-pointer font-semibold text-ink">Teks lengkap dari sumber (dengan sanad)</summary>
        <p dir="rtl" lang="ar" className="mt-2 text-right text-base leading-loose text-ink">{draft.source.arabic.replace(/[‎‏]/g, '')}</p>
        <p className="mt-2 leading-relaxed">{draft.source.translation}</p>
      </details>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Judul kartu">
          <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} className={cx(inputCls, 'h-10 text-sm')} />
        </Field>
        <Field label="Benda perumpamaan (opsional)" hint="Benda yang tampil sepanjang video">
          <input value={anchor} maxLength={300} onChange={(e) => setAnchor(e.target.value)} placeholder="Contoh: ranting berduri di tengah jalan" className={cx(inputCls, 'h-10 text-sm')} />
        </Field>
      </div>
      <p className="text-xs leading-relaxed text-muted">
        Sumber teks: hadith-api (fawazahmed0), salinan Shahih Bukhari dan Muslim yang sama dengan sunnah.com. Terjemahan Indonesianya dari sumber itu, bukan buatan AI. Cocokkan dulu di sunnah.com; sebelum ekspor kamu tetap diminta mencentang pemeriksaan sumber.
      </p>
      {error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad-ink">{error}</p>}
      <div className="flex items-center gap-2">
        <Button variant="primary" loading={busy} disabled={!arabicOk || !translationOk || count > IMPORT_MAX_WORDS || title.trim().length < 3} onClick={() => void save()}>Simpan dan pilih hadis ini</Button>
        <Button onClick={() => { setDraft(null); setError(null) }}>Batal</Button>
      </div>
    </div>
  )
}
