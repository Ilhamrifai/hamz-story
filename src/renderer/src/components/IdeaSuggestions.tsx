import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import type { IdeaRequest, IdeaSuggestion } from '@shared/ideas'
import { Button, cx } from './ui'
import { errorText } from '../lib/format'
import { useElapsed } from '../lib/progress'
import { useApp } from '../store/app'

/**
 * "Saran AI" under an idea box: six ideas, each with its angle and why people would watch, from the story model. Asking
 * again sends the titles already shown, so every batch is new. Mount it with a key per kind or hadith to start over.
 */
export function IdeaSuggestions({ request, onPick, disabled = false, needs }: {
  request: Omit<IdeaRequest, 'avoid'>
  onPick: (synopsis: string) => void
  disabled?: boolean
  /** Why it cannot ask yet (for example no hadith picked); shown instead of the button. */
  needs?: string
}) {
  const { toast } = useApp()
  const [ideas, setIdeas] = useState<IdeaSuggestion[]>([])
  const [shown, setShown] = useState<string[]>([])
  const [picked, setPicked] = useState('')
  // A picked idea lands in the idea box; asking again then keeps the user's own theme instead of the idea they picked.
  const [pastedIdeas, setPastedIdeas] = useState<string[]>([])
  const [theme, setTheme] = useState('')
  const [busy, setBusy] = useState(false)
  const elapsed = useElapsed(busy)
  const hikmah = request.kind === 'hikmah'

  const ask = async (): Promise<void> => {
    setBusy(true)
    try {
      const typed = request.theme?.trim() ?? ''
      const own = !typed ? '' : pastedIdeas.includes(typed) ? theme : typed
      setTheme(own)
      const next = await window.api.story.ideas({ ...request, theme: own, avoid: shown })
      setIdeas(next)
      setShown((list) => [...list, ...next.map((i) => i.title)])
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
        {needs ? <span className="text-muted">{needs}</span> : (
          <Button size="sm" variant="accent" loading={busy} disabled={disabled} icon={<Sparkles className="size-4" />} onClick={() => void ask()}>
            {busy ? `Mencari ${hikmah ? 'sudut pandang' : 'ide'}${elapsed ? ` · ${elapsed}` : ''}` : ideas.length ? 'Minta saran lain' : hikmah ? 'Saran sudut pandang dari AI' : 'Saran ide dari AI'}
          </Button>
        )}
        {!needs && !ideas.length && <span className="text-muted">{hikmah ? 'AI mengusulkan untuk siapa video ini dan kenapa mereka butuh, tanpa mengubah teks hadis.' : 'Tiap ide punya sudut unik dan alasan penonton mau menonton sampai habis.'}</span>}
      </div>
      {ideas.length > 0 && (
        <div aria-label={hikmah ? 'Saran sudut pandang dari AI' : 'Saran ide dari AI'} className="grid grid-cols-2 gap-2.5">
          {ideas.map((idea, i) => (
            <button
              key={`${i}-${idea.title}`}
              type="button"
              disabled={disabled}
              onClick={() => { setPicked(idea.title); setPastedIdeas((list) => [...list, idea.synopsis]); onPick(idea.synopsis) }}
              className={cx('flex flex-col gap-1 rounded-2xl border bg-surface px-4 py-3 text-left hover:border-ink-2 disabled:opacity-60', picked === idea.title ? 'border-ink ring-1 ring-ink' : 'border-line')}
            >
              <span className="text-sm font-semibold">{i + 1}. {idea.title}</span>
              <span className="text-[13px] leading-relaxed text-ink-2">{idea.angle}</span>
              <span className="text-xs leading-relaxed text-muted"><b className="font-semibold text-ink-2">Kenapa ditonton:</b> {idea.why}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
