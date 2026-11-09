import { useEffect, useState } from 'react'
import { ChevronDown, Copy as CopyIcon, ScanEye } from 'lucide-react'
import type { ScriptMatch } from '@shared/types'
import { REVIEW_VERDICTS, storyboardReviewKey } from '@shared/storyboardReview'
import { clichesIn, modernTopicsIn } from '@shared/hadith'
import { Badge, Button, Modal, cx } from '../../components/ui'
import { clipNumber, errorText, relativeTime } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

const STRONG = 0.4
const NOTABLE = 0.2

/**
 * Warns when this script reads like an earlier episode. Local and free, so it rechecks after every pause in typing;
 * it compares narration only, after removing the hadith quote every video on the same hadith must share.
 */
export function SimilarityNotice() {
  const projectId = useProject((s) => s.project?.id)
  const narration = useProject((s) => s.clips.map((c) => c.narration).join('\n'))
  const [matches, setMatches] = useState<ScriptMatch[]>([])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!projectId || !narration.trim()) return setMatches([])
    let live = true
    const timer = setTimeout(() => {
      window.api.story.similar(projectId, narration).then((m) => live && setMatches(m), () => live && setMatches([]))
    }, 900)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [projectId, narration])

  const top = matches[0]
  if (!top) return null
  const similar = matches.filter((m) => m.score >= NOTABLE)
  const sameHadith = matches.filter((m) => m.sameHadith)
  const strong = top.score >= STRONG
  const tone = strong ? 'border-bad-ink/40 bg-bad-soft/50' : similar.length ? 'border-sun bg-sun-soft/50' : 'border-line bg-surface'
  const headline = similar.length
    ? `Naskah ini ${strong ? 'sangat ' : ''}mirip "${top.title}" (${Math.round(top.score * 100)}% rangkaian katanya sama).`
    : `Hadis ini sudah dipakai di ${sameHadith.length} proyek lain.`
  const advice = similar.length
    ? 'Penonton dan YouTube bisa menganggapnya video berulang. Ganti pembuka, contoh dari kehidupan sehari-hari, atau sudut pandangnya.'
    : 'Tidak apa-apa memakai hadis yang sama, asal pembuka, contoh, dan sudut pandangnya berbeda dari video sebelumnya.'

  return (
    <div className={cx('flex flex-col gap-2 rounded-xl border px-4 py-3 text-[13px]', tone)}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-start gap-2.5 text-left">
        <CopyIcon className="mt-0.5 size-4 shrink-0 text-ink-2" />
        <span className="flex flex-1 flex-col gap-0.5">
          <span className="font-semibold text-ink">{headline}</span>
          <span className="text-ink-2">{advice}</span>
        </span>
        <ChevronDown className={cx('mt-0.5 size-4 shrink-0 text-ink-2 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="flex flex-col gap-1 border-t border-line pt-2">
          {matches.map((m) => (
            <li key={m.projectId} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{m.title}</span>
              {m.sameHadith && <Badge tone="info">Hadis sama</Badge>}
              <Badge tone={m.score >= STRONG ? 'bad' : m.score >= NOTABLE ? 'warn' : 'draft'}>{Math.round(m.score * 100)}% mirip</Badge>
              <span className="text-xs text-muted">{relativeTime(m.updatedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * For Hikmah scripts: the worn phrases and modern-life topics that made earlier videos sound alike. A hint, not a rule;
 * a hadith that really is about debt may talk about debt.
 */
export function HikmahFreshness() {
  const hikmah = useProject((s) => !!s.project?.editor.hikmah)
  const narration = useProject((s) => s.clips.map((c) => c.narration).join('\n'))
  if (!hikmah || !narration.trim()) return null
  const cliches = clichesIn(narration)
  const topics = modernTopicsIn(narration)
  if (!cliches.length && !topics.length) return null
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-surface px-4 py-3 text-[13px] text-ink-2">
      {cliches.length > 0 && (
        <span>
          <b className="text-ink">Frasa yang sering berulang:</b> {cliches.map((c) => `"${c}"`).join(', ')}. Ganti dengan kalimat yang lahir dari cerita ini.
        </span>
      )}
      {topics.length > 0 && (
        <span>
          <b className="text-ink">Topik kehidupan modern:</b> {topics.join(', ')}. Pertahankan hanya kalau memang nyambung dengan hadisnya; kalau tidak, susun ulang dengan sakelar
          contoh modern dimatikan di langkah Ide.
        </span>
      )}
    </div>
  )
}

/** The AI's look at every clip: does the picture follow the narration? It sees one or two frames per clip. */
export function StoryboardReviewDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const project = useProject((s) => s.project)
  const clips = useProject((s) => s.clips)
  const updateEditor = useProject((s) => s.updateEditor)
  const flush = useProject((s) => s.flush)
  const select = useProject((s) => s.select)
  const { toast } = useApp()
  const [busy, setBusy] = useState(false)
  const [onlyIssues, setOnlyIssues] = useState(true)
  const elapsed = useElapsed(busy)
  if (!project) return null
  const review = project.editor.storyboardReview
  const stale = !!review && review.key !== storyboardReviewKey(clips)
  const items = (review?.items ?? []).filter((it) => clips.some((c) => c.id === it.clipId) && (!onlyIssues || it.verdict !== 'match'))
  const issues = (review?.items ?? []).filter((it) => it.verdict !== 'match').length

  const run = async (): Promise<void> => {
    setBusy(true)
    try {
      await flush()
      const result = await window.api.story.reviewStoryboard(project.id)
      updateEditor({ storyboardReview: result })
      const bad = result.items.filter((it) => it.verdict !== 'match').length
      toast(bad ? 'info' : 'success', bad ? `${bad} klip perlu dilihat lagi.` : 'Semua gambar mengikuti narasinya.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Periksa storyboard"
      subtitle={review ? `Diperiksa ${relativeTime(review.checkedAt)} · ${issues} klip perlu dilihat${stale ? ' · storyboard sudah berubah' : ''}` : 'AI melihat gambar dan video tiap klip, lalu mencocokkannya dengan narasi.'}
      width={760}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<ScanEye className="size-4" />} loading={busy} onClick={() => void run()}>
          {busy ? `Memeriksa${elapsed ? ` · ${elapsed}` : ''}` : review ? 'Periksa ulang' : 'Periksa sekarang'}
        </Button>
        {review && (
          <Button variant={onlyIssues ? 'ink' : 'secondary'} onClick={() => setOnlyIssues(!onlyIssues)}>
            {onlyIssues ? 'Tampilkan semua' : 'Hanya yang bermasalah'}
          </Button>
        )}
      </div>
      <p className="text-[13px] leading-relaxed text-muted">
        Satu permintaan ke model AI aktif, dengan satu atau dua cuplikan gambar per klip. AI bisa keliru menilai, jadi anggap ini daftar yang perlu kamu lihat, bukan
        keputusan akhir.{project.editor.hikmah ? ' Untuk Hikmah hadis, AI juga menandai gambar yang menampilkan nabi, sahabat, malaikat, atau wajah manusia.' : ''}
      </p>
      {stale && <p className="rounded-lg bg-sun-soft px-3 py-2 text-[13px] text-sun-ink">Ada klip yang berubah sejak pemeriksaan ini. Periksa ulang untuk hasil terbaru.</p>}
      {review?.summary && <p className="rounded-lg bg-sand px-3 py-2 text-[13px] leading-relaxed text-ink-2">{review.summary}</p>}
      <div className="scroll-thin flex max-h-[50vh] flex-col gap-2 overflow-y-auto pr-1">
        {review && items.length === 0 && <p className="py-4 text-center text-sm text-muted">{onlyIssues ? 'Tidak ada klip yang bermasalah.' : 'Belum ada hasil.'}</p>}
        {items.map((it) => {
          const index = clips.findIndex((c) => c.id === it.clipId)
          const v = REVIEW_VERDICTS[it.verdict]
          return (
            <div key={it.clipId} className="flex flex-col gap-1.5 rounded-xl border border-line-2 bg-surface px-3.5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    select(it.clipId)
                    onClose()
                  }}
                  className="rounded-md bg-ink px-[7px] py-0.5 font-mono text-xs text-paper hover:bg-ink-2"
                  title="Buka klip ini"
                >
                  {clipNumber(index)}
                </button>
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{clips[index]?.title}</span>
                <Badge tone={v.tone}>{v.label}</Badge>
              </div>
              {it.issue && <span className="text-[13px] leading-relaxed text-ink-2">{it.issue}</span>}
              {it.fix && <span className="text-[13px] leading-relaxed"><b>Saran:</b> {it.fix}</span>}
            </div>
          )
        })}
      </div>
    </Modal>
  )
}
