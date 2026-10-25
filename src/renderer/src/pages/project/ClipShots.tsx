import { useState } from 'react'
import { Pencil, RefreshCw, Sparkles, Trash2, Upload } from 'lucide-react'
import { MAX_SHOTS, MIN_SHOT_SEC, clipCaptionWords, clipShots, type ShotSpan } from '@shared/timeline'
import type { Asset, Clip, ClipShot } from '@shared/types'
import { AutoTextarea } from '../../components/AutoTextarea'
import { IconButton, Segmented, Spinner, confirmDialog, cx, inputCls } from '../../components/ui'
import { errorText, secLabel } from '../../lib/format'
import { useApp } from '../../store/app'
import { isRunning, jobFor, useProject } from '../../store/project'

const pending = new Map<string, { timer: ReturnType<typeof setTimeout>; send: () => Promise<void> }>()

/**
 * Shows a change to a clip's further pictures at once and saves it through the main process, which owns them.
 * Typing a description waits a moment, so it is not one save per key.
 */
function saveShots(clipId: string, shots: ClipShot[], delay = 0): Promise<void> {
  useProject.getState().applyClip(clipId, { shots })
  const old = pending.get(clipId)
  if (old) clearTimeout(old.timer)
  const send = async (): Promise<void> => {
    pending.delete(clipId)
    try {
      await window.api.clips.setShots(clipId, shots.map(({ id, prompt }) => ({ id, prompt })))
    } catch (e) {
      useApp.getState().toast('error', errorText(e))
    }
  }
  if (!delay) return send()
  pending.set(clipId, { timer: setTimeout(() => void send(), delay), send })
  return Promise.resolve()
}

/** Sends a description still waiting to be saved, so a picture is never drawn from an older one. */
function flushShots(clipId: string): Promise<void> {
  const p = pending.get(clipId)
  if (!p) return Promise.resolve()
  clearTimeout(p.timer)
  return p.send()
}

/** The clip's caption words in clip time, which move picture changes into pauses of the voice. */
function clipWords(clip: Clip, assets: Record<string, Asset>) {
  const audio = clip.audioAssetId ? assets[clip.audioAssetId] : null
  return audio ? clipCaptionWords(clip, audio.meta.words ?? [], audio.durationMs ?? 10 * 60 * 1000).words : []
}

/** The pictures a still clip shows and when, with their files: what the editor preview and the export play. */
export function pictureSpans(clip: Clip, assets: Record<string, Asset>): (ShotSpan & { asset: Asset | null })[] {
  return clipShots(clip, clipWords(clip, assets)).map((s) => ({ ...s, asset: assets[s.assetId] ?? null }))
}

/** Pictures of a clip with fewer of them than `n`, or more, made to have `n` (trailing ones are dropped). */
function resized(shots: ClipShot[], n: number): ClipShot[] {
  const want = n - 1
  if (shots.length >= want) return shots.slice(0, want)
  return [...shots, ...Array.from({ length: want - shots.length }, () => ({ id: crypto.randomUUID(), prompt: '', imageAssetId: null }))]
}

/**
 * Several pictures in one clip: picture 1 is the clip's own, pictures 2 and 3 follow it as the narration goes on,
 * so a long scene is not one still. Each extra picture can be drawn by AI (described from its part of the
 * narration), imported, or have its description edited.
 */
export function ClipShots({ clip }: { clip: Clip }) {
  const { project, clips, assets, jobs, flush } = useProject()
  const { toast } = useApp()
  const [editing, setEditing] = useState<string | null>(null)
  if (!project) return null

  const count = clip.shots.length + 1
  const dur = clip.durationMs / 1000
  const shown = Math.min(count, Math.max(1, Math.floor(dur / MIN_SHOT_SEC)))
  // When each picture would start once all of them exist, so empty slots show their place too.
  const planned = clipShots({ ...clip, imageAssetId: clip.imageAssetId ?? 'main', shots: clip.shots.map((s) => ({ ...s, imageAssetId: s.imageAssetId ?? s.id })) }, clipWords(clip, assets))
  const main = clip.imageAssetId ? assets[clip.imageAssetId] : null
  const frame = project.aspectRatio === '9:16' ? 'aspect-[9/16]' : 'aspect-video'

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await flush()
      await flushShots(clip.id)
      await fn()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const setCount = async (n: number): Promise<void> => {
    const dropped = clip.shots.slice(n - 1).filter((s) => s.imageAssetId).length
    if (
      dropped &&
      !(await confirmDialog({
        title: `Lepas ${dropped} gambar dari klip ini?`,
        body: 'Gambarnya tidak lagi tampil di klip ini. Kamu bisa membuat atau mengimpornya lagi nanti.',
        confirm: 'Lepas gambar'
      }))
    )
      return
    await saveShots(clip.id, resized(clip.shots, n))
  }

  const applyToAll = async (): Promise<void> => {
    const targets = clips.filter((c) => c.id !== clip.id && !(c.motionType === 'video' && c.videoAssetId))
    const dropped = targets.reduce((n, c) => n + c.shots.slice(count - 1).filter((s) => s.imageAssetId).length, 0)
    const ok = await confirmDialog({
      title: `Pakai ${count} gambar di semua klip?`,
      body:
        `${targets.length} klip lain akan menampilkan ${count} gambar bergantian. Gambar yang belum ada dibuat lewat tombol Generate gambar di atas.` +
        (dropped ? ` ${dropped} gambar tambahan di klip lain dilepas karena melebihi jumlah ini.` : '') +
        ' Klip yang memakai video AI tidak berubah.',
      confirm: 'Terapkan'
    })
    if (!ok) return
    await Promise.all(targets.map((c) => saveShots(c.id, resized(c.shots, count))))
    toast('success', `Semua klip sekarang memakai ${count} gambar.`)
  }

  const update = (id: string, prompt: string): void => {
    void saveShots(
      clip.id,
      clip.shots.map((s) => (s.id === id ? { ...s, prompt } : s)),
      600
    )
  }

  const remove = (id: string): void => {
    if (editing === id) setEditing(null)
    void saveShots(
      clip.id,
      clip.shots.filter((s) => s.id !== id)
    )
  }

  const editingShot = clip.shots.find((s) => s.id === editing)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold">Gambar dalam klip</span>
        <span className="flex-1" />
        <Segmented
          size="sm"
          value={String(count)}
          onChange={(v) => void setCount(Number(v))}
          options={Array.from({ length: MAX_SHOTS }, (_, i) => ({ id: String(i + 1), label: `${i + 1}` }))}
        />
      </div>
      {count > 1 && (
        <>
          <p className="text-xs text-ink-2">
            Gambar berganti otomatis sepanjang klip ({secLabel(clip.durationMs)}), tepat di jeda antar kata, dengan pudar singkat.
            {shown < count && ` Klip ini terlalu pendek: hanya ${shown} gambar yang tampil (minimal ${secLabel(MIN_SHOT_SEC * 1000)} per gambar).`}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <div className={cx('relative overflow-hidden rounded-lg border border-line-2 bg-sand', frame)}>
                {main ? <img src={main.url} alt="" className="size-full object-cover" /> : <span className="absolute inset-0 grid place-items-center text-xs text-muted">Belum ada</span>}
                <span className="absolute left-1 top-1 rounded bg-ink/80 px-1.5 font-mono text-[11px] text-paper">1</span>
              </div>
              <span className="text-[11px] text-muted">Gambar utama · 0,0 dtk</span>
            </div>
            {clip.shots.map((s, i) => {
              const n = i + 2
              const job = jobFor(jobs, 'image', { clipId: clip.id, shotId: s.id })
              const busy = isRunning(job)
              const image = s.imageAssetId ? assets[s.imageAssetId] : null
              const at = planned[n - 1]
              return (
                <div key={s.id} className="flex flex-col gap-1">
                  <div className={cx('relative overflow-hidden rounded-lg border bg-sand', frame, image ? 'border-line-2' : 'border-dashed border-line-3', n > shown && 'opacity-50')}>
                    {image && <img src={image.url} alt="" className="size-full object-cover" />}
                    {busy ? (
                      <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-paper/70 text-[11px] text-sun-ink">
                        <Spinner />
                        {Math.round((job?.progress ?? 0) * 100)}%
                      </span>
                    ) : (
                      !image && <span className="absolute inset-0 grid place-items-center px-1 text-center text-[11px] text-muted">Belum ada gambar</span>
                    )}
                    <span className="absolute left-1 top-1 rounded bg-ink/80 px-1.5 font-mono text-[11px] text-paper">{n}</span>
                  </div>
                  <span className="text-[11px] text-muted">{n > shown ? 'Tidak tampil' : at ? `Mulai ${secLabel(at.start * 1000)}` : ''}</span>
                  <div className="flex gap-0.5">
                    <IconButton
                      label={image ? `Generate ulang gambar ${n}` : `Generate gambar ${n}`}
                      title={image ? `Generate ulang gambar ${n}` : `Generate gambar ${n}`}
                      size={28}
                      disabled={busy}
                      onClick={() => void run(() => window.api.generate.shotImage(clip.id, s.id))}
                    >
                      {image ? <RefreshCw className="size-3.5" /> : <Sparkles className="size-3.5" />}
                    </IconButton>
                    <IconButton
                      label={`Impor gambar ${n}`}
                      title={`Impor gambar ${n}`}
                      size={28}
                      disabled={busy}
                      onClick={() => void run(() => window.api.assets.importClip(clip.id, 'image', s.id))}
                    >
                      <Upload className="size-3.5" />
                    </IconButton>
                    <IconButton
                      label={`Prompt gambar ${n}`}
                      title={`Prompt gambar ${n}`}
                      size={28}
                      aria-pressed={editing === s.id}
                      onClick={() => setEditing(editing === s.id ? null : s.id)}
                    >
                      <Pencil className="size-3.5" />
                    </IconButton>
                    <IconButton label={`Hapus gambar ${n}`} title={`Hapus gambar ${n}`} size={28} disabled={busy} onClick={() => remove(s.id)}>
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </div>
                  {job?.status === 'failed' && <span className="line-clamp-2 text-[11px] text-bad-ink">{job.error}</span>}
                </div>
              )
            })}
          </div>
          {editingShot && (
            <AutoTextarea
              minRows={4}
              autoFocus
              value={editingShot.prompt}
              onChange={(e) => update(editingShot.id, e.target.value)}
              aria-label={`Prompt gambar ${clip.shots.indexOf(editingShot) + 2}`}
              placeholder="Kosongkan agar AI menulisnya dari bagian narasi gambar ini saat Generate."
              className={cx(inputCls, 'py-2 text-[13px] leading-relaxed')}
            />
          )}
        </>
      )}
      {clips.length > 1 && (
        <button type="button" onClick={() => void applyToAll()} className="self-start text-xs font-semibold text-accent-dark hover:underline">
          Pakai {count} gambar di semua klip
        </button>
      )}
    </div>
  )
}
