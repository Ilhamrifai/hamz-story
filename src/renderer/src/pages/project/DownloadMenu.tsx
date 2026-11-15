import { useEffect, useState } from 'react'
import { ChevronDown, Download, Image as ImageIcon, Sparkles } from 'lucide-react'
import type { Asset } from '@shared/types'
import { Button, IconButton, Menu, Spinner } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'

/**
 * Downloads a clip picture at its own size, or 2×/4× redrawn by Real-ESRGAN (sharper detail than a plain resize,
 * cached so a second download is instant). `compact` is the small link under a 9:16 version; `icon` is a small
 * icon button named `icon` (the picture slots of a clip).
 */
export function DownloadMenu({ asset, fileBase, compact, icon }: { asset: Asset; fileBase: string; compact?: boolean; icon?: string }) {
  const { toast } = useApp()
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const elapsed = useElapsed(busy)

  useEffect(() => {
    void window.api.upscaler.status().then((s) => setReady(s.state === 'ready'))
    return window.api.on.upscaler((s) => setReady(s.state === 'ready'))
  }, [])

  const size = (k: number): string => (asset.width && asset.height ? `${asset.width * k}×${asset.height * k}` : '')
  const save = async (scale: 1 | 2 | 4): Promise<void> => {
    if (scale > 1 && !ready) {
      toast('error', 'Pasang dulu Real-ESRGAN di Pengaturan › Layanan AI › Pertajam gambar (sekali saja).')
      return
    }
    setBusy(true)
    try {
      const path = await window.api.assets.saveAs(asset.id, fileBase, scale)
      if (path) toast('success', `Tersimpan di ${path}`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  // Short labels: the menu is narrow. The sparkle marks the Real-ESRGAN options.
  const sharp = ready ? '' : ' · pasang dulu'
  const items = [
    { label: `Asli · ${size(1)}`, icon: <ImageIcon className="size-4" />, run: () => void save(1) },
    { label: `Tajam 2× · ${size(2)}${sharp}`, icon: <Sparkles className="size-4" />, run: () => void save(2) },
    { label: `Tajam 4× · ${size(4)}${sharp}`, icon: <Sparkles className="size-4" />, run: () => void save(4) }
  ]
  const label = busy ? `Menyiapkan${elapsed ? ` · ${elapsed}` : ''}` : 'Unduh'

  return (
    <Menu
      items={items}
      trigger={(open) =>
        icon ? (
          <IconButton label={icon} title={busy ? label : icon} size={28} disabled={busy} onClick={open}>
            {busy ? <Spinner className="size-3.5" /> : <Download className="size-3.5" />}
          </IconButton>
        ) : compact ? (
          <button
            type="button"
            disabled={busy}
            onClick={open}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent-dark hover:underline disabled:opacity-60"
          >
            <Download className="size-3.5" />
            {label}
          </button>
        ) : (
          <Button size="sm" icon={<Download className="size-4" />} loading={busy} onClick={open}>
            {label}
            {!busy && <ChevronDown className="ml-1 size-3.5" />}
          </Button>
        )
      }
    />
  )
}
