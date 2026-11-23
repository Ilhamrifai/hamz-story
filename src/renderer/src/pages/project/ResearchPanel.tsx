import { useRef, useState } from 'react'
import { Check, ExternalLink, Link2, Search, X } from 'lucide-react'
import type { Research } from '@shared/types'
import { researchFactRevision, usableResearchFacts } from '@shared/research'
import { Badge, Button, Switch, confirmDialog, cx, inputCls } from '../../components/ui'
import { errorText, relativeTime } from '../../lib/format'
import { useElapsed, useVisualsProgress } from '../../lib/progress'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/**
 * "Sumber fakta" in the Ide step: facts about the idea from a real web search, with the pages behind each one.
 * Ticked facts are the only ones the script may state as fact, and the sources are written next to the export.
 */
export function ResearchPanel() {
  const project = useProject((s) => s.project)
  const updateEditor = useProject((s) => s.updateEditor)
  const flush = useProject((s) => s.flush)
  const { toast } = useApp()
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const [readingLink, setReadingLink] = useState(false)
  const elapsed = useElapsed(busy)
  const progress = useVisualsProgress(project?.id, busy, 'research')
  const [link, setLink] = useState('')
  if (!project) return null
  const research = project.editor.research
  const set = (patch: Partial<Research>): void => {
    if (research) updateEditor({ research: { ...research, ...patch } })
  }

  const search = async (): Promise<void> => {
    if (active.current) return
    if (!project.synopsis.trim()) {
      toast('error', 'Tulis ide cerita dulu, baru cari sumbernya.')
      return
    }
    if (research?.facts.length || research?.sources.length) {
      const ok = await confirmDialog({
        title: 'Cari ulang sumber?',
        body: 'Fakta dan sumber hasil pencarian sebelumnya diganti dengan hasil baru. Link yang kamu tambahkan sendiri tetap ada.',
        confirm: 'Cari ulang'
      })
      if (!ok) return
    }
    active.current = true
    setBusy(true)
    try {
      await flush()
      const r = await window.api.story.research(project.id)
      if (useProject.getState().project?.id !== project.id || useProject.getState().project?.synopsis !== project.synopsis) return
      updateEditor({ research: r.research })
      await flush()
      const plain = r.research.facts.filter((f) => f.review?.verdict === 'rejected' || !f.sourceIds.length).length
      toast(
        'success',
        `${r.research.facts.length - plain} fakta lolos pemeriksaan kutipan dan relevansi.${plain ? ` ${plain} fakta belum didukung dan tidak dipilih.` : ''}`
      )
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      active.current = false
      setBusy(false)
    }
  }

  const addLink = async (): Promise<void> => {
    if (active.current) return
    const url = link.trim()
    if (!/^https?:\/\/\S+\.\S+/i.test(url)) {
      toast('error', 'Tempel link lengkap, diawali https://')
      return
    }
    try {
      const parsed = new URL(url)
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error()
    } catch {
      toast('error', 'Tempel tautan artikel dengan http atau https.')
      return
    }
    active.current = true
    setBusy(true)
    setReadingLink(true)
    try {
      await flush()
      const result = await window.api.story.readSource(project.id, url)
      const latest = useProject.getState().project
      if (!latest || latest.id !== project.id || latest.synopsis !== project.synopsis) return
      const base: Research = latest.editor.research ?? { searchedAt: Date.now(), engine: 'manual', facts: [], sources: [], useInScript: true }
      const old = base.sources.find((s) => s.url === result.source.url)
      const source = { ...result.source, id: old?.id ?? result.source.id }
      const sources = [...base.sources.filter((s) => s.id !== source.id), source]
      const facts = result.facts.map((f) => {
        const previous = base.facts.find((p) => p.text.toLowerCase() === f.text.toLowerCase() && p.sourceIds.includes(source.id))
        const next = { ...f, id: previous?.id ?? f.id, use: f.use && (previous?.use ?? true), sourceIds: f.sourceIds.map((id) => id === result.source.id ? source.id : id), evidence: f.evidence?.map((e) => ({ ...e, sourceId: e.sourceId === result.source.id ? source.id : e.sourceId })) }
        if (next.review) next.review = { ...next.review, revision: researchFactRevision(project.synopsis, next, sources) }
        return next
      })
      // A failed reread must not leave older claims from this source enabled.
      const previous = base.facts.map((f) => source.readStatus === 'unavailable' && f.sourceIds.includes(source.id) ? { ...f, use: false } : f)
      updateEditor({ research: { ...base, sources,
        facts: [...previous.filter((p) => !facts.some((f) => f.id === p.id)), ...facts] } })
      await flush()
      setLink('')
      if (result.note) toast('info', result.note)
      else toast('success', `${facts.filter((f) => f.use).length} fakta lolos pemeriksaan dari ${source.readStatus === 'abstract' ? 'abstrak' : 'artikel'}.`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      active.current = false
      setBusy(false)
      setReadingLink(false)
    }
  }

  const selectedFacts = new Set(usableResearchFacts(research && { ...research, useInScript: true }, project.synopsis).map((f) => f.id))
  const ticked = selectedFacts.size
  return (
    <fieldset disabled={busy} className="min-w-0 flex flex-col gap-3 rounded-2xl border border-line bg-surface px-[18px] py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">Sumber fakta</span>
          <span className="text-[13px] leading-relaxed text-ink-2">
            {research
              ? `${({ google: 'Google Search (Gemini)', wikipedia: 'Wikipedia · pelengkap', academic: 'Publikasi ilmiah dan sumber web', mixed: 'Publikasi ilmiah, web, dan Wikipedia', manual: 'Artikel yang kamu tambahkan' })[research.engine]} · ${relativeTime(research.searchedAt)}. Naskah memakai fakta yang kamu centang.`
              : 'Cari publikasi dan sumber lembaga otomatis, baca abstrak atau halaman yang terbuka, lalu susun naskah dari fakta beserta kutipannya.'}
          </span>
        </div>
        <Button size="sm" variant={research?.facts.length ? 'secondary' : 'primary'} icon={<Search className="size-4" />} loading={busy} onClick={() => void search()}>
          {busy ? `${readingLink ? 'Membaca' : 'Mencari'}${elapsed ? ` · ${elapsed}` : ''}` : research?.facts.length ? 'Cari ulang' : 'Cari sumber'}
        </Button>
      </div>

      {busy && <p role="status" className="text-[13px] text-ink-2">{progress?.message ?? 'Menyiapkan sumber'}{progress ? ` · ${progress.done}%` : ''}</p>}
      {!!research?.notes?.length && <details className="rounded-xl bg-sand px-3 py-2 text-[13px] text-ink-2">
        <summary className="cursor-pointer font-medium">Catatan pencarian dan akses sumber ({research.notes.length})</summary>
        <ul className="mt-2 list-disc space-y-1 pl-4">{research.notes.map((note, i) => <li key={i}>{note}</li>)}</ul>
      </details>}

      {research && (
        <>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-sand px-3 py-2">
            <span className="text-[13px] text-ink-2">
              Pakai {ticked} fakta ini saat menyusun naskah
            </span>
            <Switch on={research.useInScript} onChange={(v) => set({ useInScript: v })} label="Pakai fakta saat menyusun naskah" />
          </div>
          <ul className="flex flex-col gap-1.5">
            {research.facts.map((f) => (
              <li key={f.id} className={cx('group flex items-start gap-2.5 rounded-xl border px-3 py-2', selectedFacts.has(f.id) ? 'border-line-2 bg-surface' : 'border-dashed border-line bg-paper')}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selectedFacts.has(f.id)}
                  aria-label="Pakai fakta ini"
                  disabled={!!f.review && (f.review.verdict === 'rejected' || f.review.revision !== researchFactRevision(project.synopsis, f, research.sources))}
                  onClick={() => set({ facts: research.facts.map((x) => (x.id === f.id ? { ...x, use: !x.use } : x)) })}
                  className={cx(
                    'mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px]',
                    selectedFacts.has(f.id) ? 'border-ink bg-ink text-paper' : 'border-line-2 bg-surface'
                  )}
                >
                  {selectedFacts.has(f.id) && <Check className="size-3" strokeWidth={3} />}
                </button>
                <div className={cx('min-w-0 flex-1 text-[14px] leading-snug', !selectedFacts.has(f.id) && 'text-muted')}>
                  {f.text}{' '}
                  {f.sourceIds.length ? (
                    f.sourceIds.map((id) => {
                      const n = research.sources.findIndex((s) => s.id === id) + 1
                      const s = research.sources[n - 1]
                      return (
                        s && (
                          <button
                            key={id}
                            type="button"
                            title={`${s.title}\n${s.url}`}
                            onClick={() => void window.api.app.openExternal(s.url)}
                            className="ml-0.5 rounded bg-accent-soft px-1 font-mono text-[11px] font-semibold text-accent-dark hover:underline"
                          >
                            {n}
                          </button>
                        )
                      )
                    })
                  ) : (
                    <Badge tone="draft">tanpa sumber</Badge>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-2">
                    <Badge tone={!f.review || f.review.revision !== researchFactRevision(project.synopsis, f, research.sources) ? 'warn' : f.review.verdict === 'direct' ? 'ok' : f.review.verdict === 'background' ? 'info' : 'warn'}>
                      {!f.review || f.review.revision !== researchFactRevision(project.synopsis, f, research.sources) ? 'Perlu diperiksa ulang' : ({ direct: 'Bukti langsung', background: 'Latar penjelasan', rejected: 'Belum mendukung klaim' })[f.review.verdict]}
                    </Badge>
                    <span>{!f.review || f.review.revision !== researchFactRevision(project.synopsis, f, research.sources) ? 'Cari ulang sumber atau baca kembali artikelnya.' : f.review.note}</span>
                  </div>
                  {!!f.evidence?.length && <details className="mt-2 text-[12px] text-ink-2">
                    <summary className="cursor-pointer">Kutipan pendukung ({f.evidence.length})</summary>
                    {f.evidence.map((e, i) => <blockquote key={i} className="mt-2 break-words border-l-2 border-line-2 pl-2">
                      [{research.sources.findIndex((s) => s.id === e.sourceId) + 1}] {e.scope === 'background' && <span>Latar penjelasan: </span>}“{e.quote}”
                    </blockquote>)}
                  </details>}
                </div>
                <button
                  type="button"
                  aria-label="Hapus fakta"
                  title="Hapus fakta"
                  onClick={() => set({ facts: research.facts.filter((x) => x.id !== f.id) })}
                  className="mt-0.5 text-muted opacity-0 hover:text-bad-ink group-hover:opacity-100"
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {research && research.sources.length > 0 && (
        <ol className="flex flex-col gap-1 border-t border-dashed border-line pt-3">
          {research.sources.map((s, i) => (
            <li key={s.id} className="group flex items-start gap-2 py-1 text-[13px]">
              <span className="w-5 shrink-0 text-right font-mono text-xs text-muted">{i + 1}.</span>
              <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => void window.api.app.openExternal(s.url)}
                title={s.url}
                className="flex w-full min-w-0 items-start gap-1.5 text-left hover:underline"
              >
                <span className="min-w-0 break-words font-medium">{s.title}{s.year ? ` (${s.year})` : ''}</span>
                <ExternalLink className="mt-0.5 size-3 shrink-0 text-muted" />
              </button>
              <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-muted">
                <span className="break-all">{s.site}</span>
                {s.kind && <span>· {({ journal: 'Publikasi ilmiah', institution: 'Lembaga', web: 'Web', encyclopedia: 'Ensiklopedia · pelengkap' })[s.kind]}</span>}
                <span>· {s.readStatus ? ({ abstract: 'Abstrak saja', page: 'Teks halaman dibaca', unavailable: 'Belum terbaca · tidak menjadi bukti' })[s.readStatus] : 'Sumber lama · belum dibaca ulang'}</span>
              </div>
              {s.doi && <p className="mt-1 break-all font-mono text-[11px] text-muted">DOI: {s.doi}</p>}
              {s.readNote && <p className="mt-1 break-words text-[12px] text-ink-2">{s.readNote}</p>}
              </div>
              {s.manual && <Badge tone="draft">kamu</Badge>}
              <button
                type="button"
                aria-label="Hapus sumber"
                title="Hapus sumber"
                onClick={() =>
                  set({ sources: research.sources.filter((x) => x.id !== s.id), facts: research.facts.map((f) => {
                    const sourceIds = f.sourceIds.filter((id) => id !== s.id)
                    return { ...f, sourceIds, use: f.use && sourceIds.length > 0, evidence: f.evidence?.filter((e) => e.sourceId !== s.id) }
                  }) })
                }
                className="text-muted opacity-0 hover:text-bad-ink group-hover:opacity-100"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ol>
      )}

      <div className="flex items-center gap-2">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void addLink()}
          placeholder="Tempel link artikel atau DOI untuk dibaca otomatis"
          aria-label="Link sumber"
          className={cx(inputCls, 'h-9 flex-1 text-[13px]')}
        />
        <Button size="sm" icon={<Link2 className="size-4" />} onClick={() => void addLink()} disabled={!link.trim() || busy}>
          Baca sumber
        </Button>
      </div>
      <p className="text-[12px] leading-relaxed text-muted">Latar penjelasan membantu menjelaskan mekanisme, tetapi tidak membuktikan peristiwa atau lokasi tertentu. Artikel terkunci dan PDF bisa belum terbaca; abstrak bukan teks lengkap. Ekspor hanya menyertakan sumber yang lolos pemeriksaan untuk narasi saat ini. AI tetap bisa salah; periksa kutipannya.</p>
    </fieldset>
  )
}
