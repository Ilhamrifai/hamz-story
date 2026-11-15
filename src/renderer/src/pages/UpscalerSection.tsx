import { useEffect, useState } from 'react'
import { Download, FolderOpen, Sparkles, Trash2, ZoomIn } from 'lucide-react'
import type { UpscalerStatus } from '@shared/types'
import { Badge, Button, Progress, confirmDialog } from '../components/ui'
import { useElapsed } from '../lib/progress'

const mb = (n: number): string => `${Math.round(n / 1_000_000).toLocaleString('id-ID')} MB`

/** Settings for Real-ESRGAN, which redraws clip pictures sharper for 2K/4K exports. */
export function UpscalerSection() {
  const [status, setStatus] = useState<UpscalerStatus | null>(null)
  const busy = status?.state === 'downloading' || status?.state === 'verifying' || status?.state === 'installing'
  const elapsed = useElapsed(busy)

  useEffect(() => {
    void window.api.upscaler.status().then(setStatus)
    return window.api.on.upscaler(setStatus)
  }, [])

  if (!status) return null

  const remove = async (): Promise<void> => {
    const ok = await confirmDialog({
      title: 'Hapus Real-ESRGAN?',
      body: 'Program dan modelnya dihapus dari komputer ini. Video yang sudah diekspor tetap aman, dan bisa dipasang lagi kapan saja.',
      confirm: 'Hapus',
      danger: true
    })
    if (ok) await window.api.upscaler.remove()
  }

  return (
    <>
      <div className="mt-5 flex items-start gap-3">
        <span className="mt-1 text-ink">
          <ZoomIn className="size-5" />
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-[22px] font-bold leading-tight">Pertajam gambar</h2>
          <p className="text-sm text-ink-2">Menggambar ulang gambar klip lebih tajam untuk ekspor 2K dan 4K, langsung di komputer ini.</p>
        </div>
      </div>
      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface px-5 py-[18px]">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-ink bg-ink text-paper">
            <Sparkles className="size-5" />
          </span>
          <div className="flex flex-1 flex-col">
            <span className="text-base font-bold">Real-ESRGAN</span>
            <span className="text-[13px] text-ink-2">AI upscaler open-source · {status.platformLabel}{status.total > 0 ? ` · ${mb(status.total)}` : ''}</span>
          </div>
          {status.state === 'ready' ? (
            <Badge tone="ok">Siap dipakai</Badge>
          ) : busy ? (
            <Badge tone="warn">{status.state === 'installing' ? 'Memasang' : status.state === 'verifying' ? 'Memeriksa file' : 'Mengunduh'}</Badge>
          ) : (
            <Badge tone="draft">{status.state === 'unsupported' ? 'Belum didukung' : 'Belum dipasang'}</Badge>
          )}
        </div>

        <p className="text-[13px] leading-relaxed text-ink-2">
          Gambar dari ChatGPT berukuran sekitar 1672×941. Di 2K dan 4K, gambar sekecil itu terlihat lembut kalau hanya diperbesar. Real-ESRGAN menggambar ulang
          detailnya (garis lebih tegas, noise hilang). Hasilnya disimpan per gambar, jadi ekspor berikutnya tidak mengulang. Berjalan tanpa internet dan tanpa
          biaya.
        </p>
        <p className="text-[13px] leading-relaxed text-ink-2">
          Untuk ilustrasi, mulai dari Tajam 2× di menu Unduh gambar. Gambar diproses satu per satu agar memori lebih hemat.
          {status.platformLabel.includes('macOS') ? ' Di Mac, ekspor 1080p cocok untuk pemakaian rutin; pilih 2K/4K saat perlu detail lebih besar.' : ''}
        </p>

        {busy && (
          <div className="flex flex-col gap-1.5">
            <Progress value={status.total ? status.received / status.total : 0} />
            <span role="status" className="font-mono text-xs text-ink-2">
              {mb(status.received)} dari {mb(status.total)}
              {status.state === 'verifying' ? ' · memeriksa keutuhan file…' : status.state === 'installing' ? ' · memasang…' : ''}
              {elapsed ? ` · ${elapsed}` : ''}
            </span>
          </div>
        )}
        {status.error && !busy && <p className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad-ink">{status.error}</p>}

        <div className="flex flex-wrap gap-2">
          {status.state === 'ready' ? (
            <>
              <Button icon={<FolderOpen className="size-4" />} onClick={() => void window.api.upscaler.openFolder()}>
                Buka folder
              </Button>
              <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>
                Hapus
              </Button>
            </>
          ) : busy ? (
            <Button disabled={status.state !== 'downloading'} onClick={() => void window.api.upscaler.cancel()}>
              Batal
            </Button>
          ) : (
            <Button disabled={status.state === 'unsupported'} variant="accent" icon={<Download className="size-4" />} onClick={() => void window.api.upscaler.download()}>
              {status.received >= status.total && status.total > 0 ? `Periksa dan pasang (${mb(status.total)})`
                : status.received > 0 ? `Lanjutkan unduhan (${mb(status.total - status.received)} lagi)` : `Unduh dan pasang (${mb(status.total)})`}
            </Button>
          )}
        </div>
      </section>
    </>
  )
}
