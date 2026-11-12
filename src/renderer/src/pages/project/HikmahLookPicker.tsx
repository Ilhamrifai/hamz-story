import type { ReactNode } from 'react'
import { HIKMAH_LOOKS, hikmahLook } from '@shared/hikmahLooks'
import { cx } from '../../components/ui'

/** Hand-drawn previews; they only hint at each look, the real frames come from the animation kit. */
const SWATCHES: Record<string, ReactNode> = {
  storybook: <svg viewBox="0 0 160 120" className="size-full">
    <defs><linearGradient id="hl-sb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#10304A" /><stop offset="1" stopColor="#E9A86B" /></linearGradient><radialGradient id="hl-sbg"><stop offset="0" stopColor="#FFD58A" stopOpacity=".9" /><stop offset="1" stopColor="#FFD58A" stopOpacity="0" /></radialGradient></defs>
    <path fill="url(#hl-sb)" d="M0 0h160v120H0z" /><path fill="#1F5F6B" d="M0 84q40-18 80-6t80-4v46H0z" /><path fill="#0B1A2E" d="M0 100q50-10 160 0v20H0z" />
    <circle cx="96" cy="66" r="26" fill="url(#hl-sbg)" /><rect x="88" y="58" width="16" height="22" rx="3" fill="#F2C14E" stroke="#0A1220" strokeWidth="2.5" /><path d="M86 58h20M96 50v8" stroke="#0A1220" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="30" cy="22" r="1.4" fill="#FFF6E3" /><circle cx="128" cy="16" r="1.2" fill="#FFF6E3" /><circle cx="60" cy="12" r="1" fill="#FFF6E3" />
  </svg>,
  chalk: <svg viewBox="0 0 160 120" className="size-full">
    <defs><radialGradient id="hl-ch" cx=".5" cy=".45"><stop offset="0" stopColor="#2B2E31" /><stop offset="1" stopColor="#0C0D0F" /></radialGradient><radialGradient id="hl-chg"><stop offset="0" stopColor="#F2C14E" stopOpacity=".55" /><stop offset="1" stopColor="#F2C14E" stopOpacity="0" /></radialGradient></defs>
    <path fill="url(#hl-ch)" d="M0 0h160v120H0z" />
    <g fill="none" stroke="#EDEBE4" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity=".9">
      <path d="M14 98h132" /><path d="M60 98V66l20-16 20 16v32M74 98V82h12v16" />
      <circle cx="32" cy="66" r="4.5" /><path d="M32 71v15M32 86l-5 12M32 86l5 12M32 75l-6 9M32 75l8 5" />
    </g>
    <circle cx="124" cy="80" r="20" fill="url(#hl-chg)" />
    <g fill="none" stroke="#F2C14E" strokeWidth="1.8" strokeLinejoin="round"><path d="M118 74h12v16h-12zM120 74l4-5 4 5M121 90h6" /><path d="M124 86q-3-4 0-8 3 4 0 8z" /></g>
  </svg>,
  neon: <svg viewBox="0 0 160 120" className="size-full">
    <defs><linearGradient id="hl-ne" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#05070F" /><stop offset="1" stopColor="#0B1430" /></linearGradient><filter id="hl-neb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" /></filter></defs>
    <path fill="url(#hl-ne)" d="M0 0h160v120H0z" />
    <g stroke="#4FE3FF" strokeOpacity=".18" strokeWidth=".8"><path d="M0 96h160M0 106h160M80 86L20 120M80 86l60 34M80 86v34" /></g>
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 86l26-30 18 18 14-12 26 24" stroke="#4FE3FF" strokeWidth="4" filter="url(#hl-neb)" /><path d="M22 86l26-30 18 18 14-12 26 24" stroke="#E9FCFF" strokeWidth="1.2" />
      <circle cx="122" cy="42" r="12" stroke="#FFC857" strokeWidth="4" filter="url(#hl-neb)" /><circle cx="122" cy="42" r="12" stroke="#FFF4D6" strokeWidth="1.2" />
    </g>
    <circle cx="40" cy="20" r="1" fill="#E9FCFF" /><circle cx="96" cy="14" r="1" fill="#E9FCFF" />
  </svg>,
  paper: <svg viewBox="0 0 160 120" className="size-full">
    <defs><filter id="hl-pa" x="-10%" y="-20%" width="120%" height="160%"><feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#100818" floodOpacity=".45" /></filter></defs>
    <path fill="#2A2350" d="M0 0h160v120H0z" /><circle cx="118" cy="30" r="13" fill="#F2C14E" filter="url(#hl-pa)" />
    <path fill="#5B3A6E" filter="url(#hl-pa)" d="M0 70q30-26 64-8t96-14v72H0z" />
    <path fill="#1F6B6B" filter="url(#hl-pa)" d="M0 86q44-20 90-4t70-6v44H0z" />
    <path fill="#F4E6CF" filter="url(#hl-pa)" d="M46 100V80l16-12 16 12v20z" /><rect x="58" y="86" width="8" height="10" fill="#FFB86B" />
    <path fill="#E98A6B" filter="url(#hl-pa)" d="M0 104q60-12 160 2v14H0z" />
  </svg>,
  silhouette: <svg viewBox="0 0 160 120" className="size-full">
    <defs><linearGradient id="hl-si" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3B2A6B" /><stop offset=".55" stopColor="#E0705A" /><stop offset=".8" stopColor="#FFC27A" /></linearGradient><radialGradient id="hl-sig"><stop offset="0" stopColor="#FFE2A8" stopOpacity=".8" /><stop offset="1" stopColor="#FFE2A8" stopOpacity="0" /></radialGradient></defs>
    <path fill="url(#hl-si)" d="M0 0h160v120H0z" /><circle cx="84" cy="78" r="34" fill="url(#hl-sig)" /><circle cx="84" cy="78" r="15" fill="#FFE8C0" />
    <path fill="#0A0A12" d="M0 88q40-6 80 0t80-2v34H0z" />
    <path fill="#0A0A12" d="M28 88V64M28 66q-12-4-14-14 10 2 14 10 2-14 12-18-2 12-10 22" stroke="#0A0A12" strokeWidth="2.5" />
    <g fill="#0A0A12"><circle cx="112" cy="66" r="3.6" /><path d="M109 70h6l1 10-2 8h-2l-1-7-1 7h-2l-1-8z" /></g>
    <path d="M60 30l3-1.5 3 1.5M70 24l2.5-1.2 2.5 1.2" fill="none" stroke="#0A0A12" strokeWidth="1.3" />
  </svg>,
  collage: <svg viewBox="0 0 160 120" className="size-full">
    <defs><filter id="hl-co" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="1.6" floodColor="#5A4632" floodOpacity=".35" /></filter></defs>
    <path fill="#F3E9D2" d="M0 0h160v120H0z" /><circle cx="128" cy="96" r="30" fill="#C9A66B" opacity=".12" />
    <g filter="url(#hl-co)"><rect x="22" y="40" width="40" height="44" rx="6" fill="#2A9D8F" stroke="#FFFDF7" strokeWidth="4" /><path d="M42 50l12 22H30z" fill="#E9B949" stroke="#FFFDF7" strokeWidth="3" strokeLinejoin="round" /></g>
    <g filter="url(#hl-co)"><circle cx="104" cy="62" r="18" fill="#E63946" stroke="#FFFDF7" strokeWidth="4" /></g>
    <rect x="70" y="18" width="46" height="13" rx="6.5" fill="#F28C38" transform="rotate(-3 93 24)" /><path d="M77 25h32" stroke="#FFFDF7" strokeWidth="2.4" strokeLinecap="round" transform="rotate(-3 93 24)" />
    <path d="M64 70q12 8 22-2m-5-3l5 3-2 5" fill="none" stroke="#2B2118" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M30 98q10-4 20 0t20 0" fill="none" stroke="#2B2118" strokeWidth="1.6" strokeLinecap="round" />
  </svg>,
  vintage: <svg viewBox="0 0 160 120" className="size-full">
    <defs><radialGradient id="hl-vi" cx=".5" cy=".5" r=".75"><stop offset=".55" stopColor="#E9DCC0" /><stop offset="1" stopColor="#B99A6B" /></radialGradient><clipPath id="hl-vic"><ellipse cx="80" cy="60" rx="30" ry="38" /></clipPath></defs>
    <path fill="url(#hl-vi)" d="M0 0h160v120H0z" />
    <ellipse cx="80" cy="60" rx="34" ry="42" fill="none" stroke="#3B2A1A" strokeWidth="1.4" /><ellipse cx="80" cy="60" rx="30" ry="38" fill="none" stroke="#3B2A1A" strokeWidth=".8" />
    <g clipPath="url(#hl-vic)" stroke="#3B2A1A" strokeWidth=".6" opacity=".55">{Array.from({ length: 22 }, (_, i) => <path key={i} d={`M${40 + i * 4} 100l30-60`} />)}</g>
    <path d="M64 78q16-26 32 0z" fill="#E9DCC0" stroke="#3B2A1A" strokeWidth="1.4" strokeLinejoin="round" /><path d="M80 52v26M72 62l8-10 8 10" fill="none" stroke="#3B2A1A" strokeWidth="1.2" />
    <rect x="106" y="98" width="40" height="8" fill="#E9B949" opacity=".5" /><path d="M110 103h30" stroke="#A4492B" strokeWidth="1.6" strokeLinecap="round" />
  </svg>,
  action: <svg viewBox="0 0 160 120" className="size-full">
    <path fill="#FFB25B" d="M0 0h160v120H0z" /><path fill="#F28C38" d="M0 70q40-14 80 0t80 0v50H0z" /><path fill="#B5462E" d="M0 92h160v28H0z" />
    <rect x="18" y="38" width="30" height="20" rx="3" fill="#FFF6E3" opacity=".9" /><path d="M24 48h18" stroke="#B5462E" strokeWidth="3" />
    <g stroke="#FFF6E3" strokeWidth="2" strokeLinecap="round" opacity=".85"><path d="M30 80h26M20 88h30M36 72h18" /></g>
    <g stroke="#0A1220" strokeWidth="2.5" strokeLinejoin="round"><ellipse cx="92" cy="80" rx="16" ry="10" fill="#2A9D8F" /><circle cx="106" cy="66" r="7" fill="#F2C14E" /></g>
    <circle cx="70" cy="90" r="2" fill="#FFF6E3" /><circle cx="64" cy="86" r="1.5" fill="#FFF6E3" />
  </svg>
}

/** Pick a Hikmah look: the same chooser on Home (new project) and in the Ide step (existing project). */
export function HikmahLookPicker({ value, onChange, disabled }: { value: string | undefined; onChange: (id: string) => void; disabled?: boolean }) {
  const current = hikmahLook(value).id
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold text-ink">Gaya visual animasi</span>
      <div role="radiogroup" aria-label="Gaya visual animasi" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {HIKMAH_LOOKS.map((look) => (
          <button
            key={look.id}
            type="button"
            role="radio"
            aria-checked={current === look.id}
            aria-label={`Gaya ${look.label}`}
            disabled={disabled}
            onClick={() => onChange(look.id)}
            className={cx('flex min-w-0 flex-col rounded-xl border p-2 text-left disabled:opacity-60', current === look.id ? 'border-accent bg-sun-soft' : 'border-line bg-surface hover:border-ink-2')}
          >
            <div aria-hidden="true" className="aspect-[4/3] overflow-hidden rounded-lg">{SWATCHES[look.id]}</div>
            <span className="mt-2 text-xs font-semibold">{look.label}</span>
            <span className="mt-1 text-[11px] leading-relaxed text-muted">{look.note}</span>
            <span className="mt-1 text-[11px] leading-relaxed text-ink-2">Cocok: {look.fits}</span>
          </button>
        ))}
      </div>
      <span className="text-xs text-muted">Rekomendasi AI dan pembuat animasi kode memakai gaya ini. Teks Arab, terjemahan, dan kartu hadis tetap dipasang aplikasi.</span>
    </div>
  )
}
