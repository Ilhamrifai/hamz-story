import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, Undo2 } from 'lucide-react'
import type { CartoonDraft } from '@shared/cartoon'
import { Button, Chip, IconButton, cx, inputCls } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/** Starting points people reach for most: mood, decoration and camera, the three things a chat edit changes well. */
const QUICK = [
  'Bikin senja keemasan',
  'Ubah jadi malam berbintang',
  'Tambah hujan rintik',
  'Tambah dekorasi bendera dan lampion',
  'Tambah pohon dan tanaman di latar',
  'Semua shot sedikit lebih dekat',
  'Shot pertama lebih luas',
  'Tambah orang lewat di belakang'
]

/**
 * "Ubah lewat chat": one short message changes the mood, the decoration or a shot's camera of the scene that is already
 * composed, and the preview above updates at once. Nothing is rendered until the user asks (or ticks "langsung buat
 * video"), and every edit can be taken back.
 */
export function CartoonEditChat({ clipId, shotId, draft, disabled, onDraft, onRender }: {
  clipId: string
  shotId: string | null
  draft: CartoonDraft
  disabled: boolean
  onDraft: (draft: CartoonDraft) => void
  onRender: () => Promise<void>
}) {
  const toast = useApp((s) => s.toast)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [renderAfter, setRenderAfter] = useState(false)
  const [everyClip, setEveryClip] = useState(false)
  const [note, setNote] = useState('')
  const clips = useProject((s) => s.clips)
  const elapsed = useElapsed(busy)
  const end = useRef<HTMLDivElement>(null)
  const turns = draft.edits ?? []

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [turns.length])

  const send = async (message: string): Promise<void> => {
    const instruction = message.trim()
    if (!instruction || busy) return
    setBusy(true)
    try {
      const next = await window.api.story.editCartoon(clipId, shotId, instruction)
      onDraft(next)
      setText('')
      if (next.changes && renderAfter) await onRender()
      // The same message for the other composed clips of the video, one after another, so the mood matches across it.
      if (everyClip && shotId === null) {
        const others = clips.filter((c) => c.id !== clipId)
        let done = 0
        for (const [k, other] of others.entries()) {
          setNote(`Klip lain ${k + 1}/${others.length}`)
          const saved = await window.api.clips.cartoonDraft(other.id, null).catch(() => null)
          if (!saved || saved.stale) continue
          const edited = await window.api.story.editCartoon(other.id, null, instruction).catch(() => null)
          if (edited?.changes) {
            done++
            if (renderAfter) await window.api.generate.cartoon(other.id, null).catch(() => undefined)
          }
        }
        toast('success', done ? `Ubahan juga dipasang di ${done} klip lain.` : 'Klip lain belum punya adegan yang bisa diubah.')
      }
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
      setNote('')
    }
  }

  const undo = async (): Promise<void> => {
    setBusy(true)
    try {
      onDraft(await window.api.story.undoCartoonEdit(clipId, shotId))
      toast('info', 'Ubahan terakhir dibatalkan.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const locked = disabled || busy || !!draft.stale
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3" aria-label="Ubah lewat chat">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-sm"><span className="font-semibold">Ubah lewat chat</span><br />
          <span className="text-xs text-muted">Ubah suasana, dekorasi tempat, atau kamera tiap shot dengan pesan singkat. Tokoh, gerak, dan waktu tetap sama, dan pratinjau langsung berubah.</span>
        </span>
        {draft.canUndo && <Button size="sm" icon={<Undo2 className="size-4" />} disabled={locked} onClick={() => void undo()}>Batalkan</Button>}
      </div>
      {turns.length > 0 && <div className="scroll-thin flex max-h-56 flex-col gap-2 overflow-y-auto rounded-lg bg-sand p-2.5">
        {turns.map((turn, i) => (
          <div key={i} className="flex flex-col gap-1">
            <p className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-surface px-3 py-1.5 text-sm text-ink shadow-sm">{turn.text}</p>
            <div className="flex max-w-[90%] items-start gap-1.5 self-start">
              <span className={cx('mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', turn.changed === false ? 'bg-sun-soft text-sun-ink' : 'bg-ok-soft text-ok-ink')}>
                {turn.changed === false ? 'Belum' : <><Check className="size-3" /> Jadi</>}
              </span>
              <p className="text-[13px] leading-relaxed text-ink-2">{turn.reply}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>}
      <div className="flex flex-wrap gap-1.5">
        {QUICK.map((q) => <Chip key={q} className="h-7 px-2.5 text-[12px]" disabled={locked} onClick={() => void send(q)}>{q}</Chip>)}
      </div>
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
        <input value={text} disabled={locked} maxLength={600} onChange={(e) => setText(e.target.value)} aria-label="Pesan ubahan adegan"
          placeholder={busy ? `Mengubah adegan${note ? ` · ${note}` : ''}${elapsed ? ` · ${elapsed}` : '…'}` : 'Contoh: tambah perahu dan burung, shot 3 lebih dekat'} className={inputCls + ' h-10 flex-1 text-sm'} />
        <IconButton label="Kirim ubahan" disabled={locked || !text.trim()} onClick={() => void send(text)}><ArrowUp className="size-4" /></IconButton>
      </form>
      <div className="flex flex-wrap gap-1.5">
        <Chip className="h-7 px-2.5 text-[12px]" on={renderAfter} disabled={busy} onClick={() => setRenderAfter((v) => !v)}>Langsung buat video setelah diubah</Chip>
        {shotId === null && clips.length > 1 && <Chip className="h-7 px-2.5 text-[12px]" on={everyClip} disabled={busy} onClick={() => setEveryClip((v) => !v)}>Terapkan juga ke semua klip</Chip>}
      </div>
      {draft.stale && <p className="text-xs text-sun-ink">Naskah sudah berubah. Susun ulang dulu sebelum mengubah lewat chat.</p>}
    </div>
  )
}
