import { useState } from 'react'
import { Check, ExternalLink, Link2, Search, X } from 'lucide-react'
import type { Research } from '@shared/types'
import { Badge, Button, Switch, confirmDialog, cx, inputCls } from '../../components/ui'
import { errorText, relativeTime } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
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
  const elapsed = useElapsed(busy)
  const [link, setLink] = useState('')
  if (!project) return null
  const research = project.editor.research
  const set = (patch: Partial<Research>): void => {
    if (research) updateEditor({ research: { ...research, ...patch } })
  }

  const search = async (): Promise<void> => {
    if (!project.synopsis.trim()) {
      toast('error', 'Tulis ide cerita dulu, baru cari sumbernya.')
      return
    }
    if (research?.facts.length) {
      const ok = await confirmDialog({
        title: 'Cari ulang sumber?',
        body: 'Fakta dan sumber hasil pencarian sebelumnya diganti dengan hasil baru. Link yang kamu tambahkan sendiri tetap ada.',
        confirm: 'Cari ulang'
      })
      if (!ok) return
    }
    setBusy(true)
    try {
      await flush()
      const r = await window.api.story.research(project.id)
      updateEditor({ research: r.research })
      if (r.note) toast('info', r.note)
      const plain = r.research.facts.filter((f) => !f.sourceIds.length).length
      toast(
        'success',
        `${r.research.facts.length} fakta dari ${r.research.sources.filter((s) => !s.manual).length} sumber.${plain ? ` ${plain} fakta tanpa sumber tidak dicentang.` : ''}`
      )
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const addLink = (): void => {
    const url = link.trim()
    if (!/^https?:\/\/\S+\.\S+/i.test(url)) {
      toast('error', 'Tempel link lengkap, diawali https://')
      return
    }
    let site = ''
    try {
      site = new URL(url).hostname.replace(/^www\./, '')
    } catch {
      // The pattern above already let it through; the link is still kept without a site name.
    }
    const source = { id: crypto.randomUUID(), title: site || url, url, site, manual: true }
    const base: Research = research ?? { searchedAt: Date.now(), engine: 'google', facts: [], sources: [], useInScript: true }
    updateEditor({ research: { ...base, sources: [...base.sources, source] } })
    setLink('')
  }

  const ticked = research?.facts.filter((f) => f.use).length ?? 0
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface px-[18px] py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">Sumber fakta</span>
          <span className="text-[13px] leading-relaxed text-ink-2">
            {research?.facts.length
              ? `Dicari lewat ${research.engine === 'google' ? 'Google Search (Gemini)' : 'Wikipedia'} ${relativeTime(research.searchedAt)}. Naskah hanya memakai fakta yang dicentang.`
              : 'Biar AI tidak asal mengarang: cari fakta dan sumbernya di web dulu, lalu naskah disusun dari fakta yang kamu centang. Daftar sumbernya ikut tersimpan saat ekspor.'}
          </span>
        </div>
        <Button size="sm" variant={research?.facts.length ? 'secondary' : 'primary'} icon={<Search className="size-4" />} loading={busy} onClick={() => void search()}>
          {busy ? `Mencari${elapsed ? ` · ${elapsed}` : ''}` : research?.facts.length ? 'Cari ulang' : 'Cari sumber'}
        </Button>
      </div>

      {research && research.facts.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-sand px-3 py-2">
            <span className="text-[13px] text-ink-2">
              Pakai {ticked} fakta ini saat menyusun naskah
            </span>
            <Switch on={research.useInScript} onChange={(v) => set({ useInScript: v })} label="Pakai fakta saat menyusun naskah" />
          </div>
          <ul className="flex flex-col gap-1.5">
            {research.facts.map((f) => (
              <li key={f.id} className={cx('group flex items-start gap-2.5 rounded-xl border px-3 py-2', f.use ? 'border-line-2 bg-surface' : 'border-dashed border-line bg-paper')}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={f.use}
                  aria-label="Pakai fakta ini"
                  onClick={() => set({ facts: research.facts.map((x) => (x.id === f.id ? { ...x, use: !x.use } : x)) })}
                  className={cx(
                    'mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px]',
                    f.use ? 'border-ink bg-ink text-paper' : 'border-line-2 bg-surface'
                  )}
                >
                  {f.use && <Check className="size-3" strokeWidth={3} />}
                </button>
                <span className={cx('flex-1 text-[14px] leading-snug', !f.use && 'text-muted')}>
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
                </span>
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
            <li key={s.id} className="group flex items-center gap-2 text-[13px]">
              <span className="w-5 shrink-0 text-right font-mono text-xs text-muted">{i + 1}.</span>
              <button
                type="button"
                onClick={() => void window.api.app.openExternal(s.url)}
                title={s.url}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left hover:underline"
              >
                <span className="truncate font-medium">{s.title}</span>
                {s.site && !s.title.includes(s.site) && <span className="shrink-0 text-muted">{s.site}</span>}
                <ExternalLink className="size-3 shrink-0 text-muted" />
              </button>
              {s.manual && <Badge tone="draft">kamu</Badge>}
              <button
                type="button"
                aria-label="Hapus sumber"
                title="Hapus sumber"
                onClick={() =>
                  set({ sources: research.sources.filter((x) => x.id !== s.id), facts: research.facts.map((f) => ({ ...f, sourceIds: f.sourceIds.filter((id) => id !== s.id) })) })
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
          onKeyDown={(e) => e.key === 'Enter' && addLink()}
          placeholder="Punya sumber sendiri? Tempel link-nya di sini"
          aria-label="Link sumber"
          className={cx(inputCls, 'h-9 flex-1 text-[13px]')}
        />
        <Button size="sm" icon={<Link2 className="size-4" />} onClick={addLink} disabled={!link.trim()}>
          Tambah
        </Button>
      </div>
    </div>
  )
}
