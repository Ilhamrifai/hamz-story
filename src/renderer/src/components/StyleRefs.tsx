import { useEffect, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { MAX_STYLE_REFS, getStyle, type StyleRef } from '@shared/styles'
import { errorText } from '../lib/format'
import { useApp } from '../store/app'
import { Button, cx } from './ui'

/**
 * The chosen style's example pictures. They are kept per style and sent with every picture as references, since a
 * style described only in words is drawn a little differently each time.
 */
export function StyleRefs({ styleId, className }: { styleId: string; className?: string }) {
  const { toast } = useApp()
  const [refs, setRefs] = useState<StyleRef[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    window.api.styleRefs
      .list(styleId)
      .then((r) => live && setRefs(r))
      .catch(() => live && setRefs([]))
    return () => {
      live = false
    }
  }, [styleId])

  const run = async (task: () => Promise<StyleRef[]>): Promise<void> => {
    setBusy(true)
    try {
      setRefs(await task())
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cx('flex flex-wrap items-center gap-3', className ?? 'border-t border-line px-4 py-3')}>
      <div className="flex min-w-0 basis-64 grow flex-col">
        <span className="text-[13px] font-semibold">Gambar contoh gaya · {getStyle(styleId).name}</span>
        <span className="text-xs text-muted">
          {refs.length
            ? 'Ikut dikirim sebagai referensi di tiap generate gambar, supaya cara menggambarnya sama dengan contoh ini.'
            : `Opsional. Tambah sampai ${MAX_STYLE_REFS} gambar supaya hasil generate meniru cara menggambarnya. Pakai gambar milikmu sendiri.`}
        </span>
      </div>
      {refs.map((r) => (
        <span key={r.id} className="relative h-12 shrink-0 overflow-hidden rounded-md border border-line bg-sand">
          <img src={r.thumb} alt="Gambar contoh gaya" draggable={false} className="h-full w-auto" />
          <button
            type="button"
            aria-label="Hapus gambar contoh"
            disabled={busy}
            onClick={() => run(() => window.api.styleRefs.remove(styleId, r.id))}
            className="absolute right-0.5 top-0.5 flex size-5 items-center justify-center rounded-full bg-ink/75 text-paper hover:bg-ink"
          >
            <X className="size-3" strokeWidth={2.5} />
          </button>
        </span>
      ))}
      {refs.length < MAX_STYLE_REFS && (
        <Button size="sm" icon={<ImagePlus className="size-4" />} loading={busy} onClick={() => run(() => window.api.styleRefs.add(styleId))}>
          Tambah contoh
        </Button>
      )}
    </div>
  )
}
