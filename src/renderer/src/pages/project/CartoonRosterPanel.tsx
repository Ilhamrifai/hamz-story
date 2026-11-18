import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Download, Plus, Sparkles, Trash2, Upload } from 'lucide-react'
import {
  CARTOON_BUILDS, CARTOON_CLOTHS, CARTOON_GLASSES, CARTOON_HATS, CARTOON_MOUSTACHES, CARTOON_OUTFITS, CARTOON_PLACE_NOTE_MAX, CARTOON_ROSTER_MAX_PLACES, CLASSIC_SKIN, readCartoonRoster,
  type CartoonBuild, type CartoonCloth, type CartoonGlasses, type CartoonHat, type CartoonHold, type CartoonMoustache, type CartoonOutfit, type CartoonRoster, type CartoonRosterPerson, type CartoonSetting
} from '@shared/cartoon'
import type { CartoonRosterEntry } from '@shared/types'
import { Select } from '../../components/Select'
import { Button, Chip, IconButton, Menu, Modal, confirmDialog, cx, inputCls } from '../../components/ui'
import { outfitOf } from '../../cartoon/actors'
import { Pen, bodyFront } from '../../cartoon/vendor/toon'
import { errorText } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/** Places grouped the way people think of them; the everyday ones first since that look is built around them. */
const PLACE_GROUPS: { title: string; places: [CartoonSetting, string][] }[] = [
  { title: 'Kantor', places: [['office', 'Ruang kerja'], ['bossroom', 'Ruang bos'], ['meeting', 'Ruang rapat'], ['pantry', 'Pantry'], ['lobby', 'Lobi'], ['parking', 'Parkiran kantor']] },
  { title: 'Rumah & kota', places: [['bedroom', 'Kamar kos / rumah'], ['room', 'Ruangan polos'], ['town', 'Jalan kota kecil'], ['city', 'Kota'], ['market', 'Pasar'], ['village', 'Desa'], ['station', 'Stasiun'], ['railway', 'Rel kereta']] },
  { title: 'Alam', places: [['countryside', 'Padang rumput'], ['forest', 'Hutan'], ['seaside', 'Pantai'], ['desert', 'Gurun'], ['snow', 'Salju']] },
  { title: 'Lainnya', places: [['ocean', 'Laut lepas'], ['deck', 'Dek kapal'], ['underwater', 'Bawah laut'], ['space', 'Luar angkasa']] }
]
const PLACE_LABEL = new Map(PLACE_GROUPS.flatMap((g) => g.places))
/** Example notes, so each place's box shows what kind of detail makes that place this story's own. */
const PLACE_HINT: Partial<Record<CartoonSetting, string>> = {
  office: 'mis. kubikel rapat, tumpukan berkas, poster target bulanan', bossroom: 'mis. meja bos dengan piala, kalender GAJIAN, tirai setengah tertutup',
  meeting: 'mis. layar presentasi grafik turun, gelas kopi di meja panjang', pantry: 'mis. dispenser, kulkas penuh bekal, tulisan CUCI GELASMU SENDIRI',
  lobby: 'mis. meja resepsionis, sofa tamu, logo kantor besar', parking: 'mis. deretan motor, pos satpam, mobil bos mengilap',
  bedroom: 'mis. kasur tipis, kipas angin, jemuran baju di kamar kos', market: 'mis. lapak sayur, timbangan, payung warna-warni',
  town: 'mis. warung kopi, gerobak bakso, tiang listrik', village: 'mis. sawah, rumah panggung, pos ronda'
}

const OUTFIT_LABEL: Record<CartoonOutfit, string> = {
  plain: 'Baju polos', shirt: 'Kemeja', batik: 'Batik', tshirt: 'Kaos', hoodie: 'Hoodie', suit: 'Jas & dasi', security: 'Seragam satpam',
  school: 'Seragam sekolah', ojol: 'Jaket ojol', doctor: 'Jas dokter', apron: 'Celemek', vest: 'Rompi proyek', koko: 'Baju koko', gamis: 'Gamis', daster: 'Daster'
}
const CLOTH_LABEL: Record<CartoonCloth, string> = { none: 'Tanpa motif', batik: 'Batik', stripes: 'Garis', dots: 'Polkadot', pinstripe: 'Garis tipis', plaid: 'Kotak-kotak', floral: 'Bunga' }
const HAT_LABEL: Record<CartoonHat, string> = {
  none: 'Gundul', hair: 'Rambut pendek', spiky: 'Rambut jabrik', longhair: 'Rambut panjang', bun: 'Rambut cepol', bald: 'Botak', hijab: 'Hijab', peci: 'Peci',
  caping: 'Caping', cap: 'Topi', security: 'Topi satpam', helmet: 'Helm proyek', tophat: 'Topi tinggi', bonnet: 'Topi bonnet', shako: 'Topi tentara'
}
const BUILD_LABEL: Record<CartoonBuild, string> = { adult: 'Badan sedang', stout: 'Badan gemuk', slim: 'Badan ramping', tall: 'Badan tinggi', kid: 'Anak-anak' }
/** Things a person can keep in hand in every shot; work things first, since that is what the everyday look is about. */
const HOLD_LABEL: Record<CartoonHold, string> = {
  none: 'Tidak membawa apa-apa', envelope: 'Amplop cokelat', documents: 'Tumpukan berkas', folder: 'Map', clipboard: 'Papan klip', paper: 'Selembar kertas',
  laptop: 'Laptop', phone: 'HP', briefcase: 'Tas kerja', suitcase: 'Koper', cup: 'Gelas kopi', tumbler: 'Tumbler', lunchbox: 'Kotak bekal', parcel: 'Kotak paket',
  moneybag: 'Kantong uang', cane: 'Tongkat', lantern: 'Lentera'
}
const HOLD_ORDER: CartoonHold[] = ['none', 'envelope', 'documents', 'folder', 'clipboard', 'paper', 'laptop', 'phone', 'briefcase', 'tumbler', 'cup', 'lunchbox', 'parcel', 'suitcase', 'moneybag', 'cane', 'lantern']
const GLASSES_LABEL: Record<CartoonGlasses, string> = { round: 'Kacamata bulat', square: 'Kacamata kotak', sun: 'Kacamata hitam', thick: 'Kacamata tebal' }
const MOUSTACHE_LABEL: Record<CartoonMoustache, string> = { thick: 'Kumis tebal', thin: 'Kumis tipis', curl: 'Kumis lengkung', walrus: 'Kumis lebat' }
const HAIRLIKE = new Set<CartoonHat>(['hair', 'spiky', 'longhair', 'bun', 'bald'])

const CLOTH_COLORS = ['#f4f1ea', '#dfe9f6', '#2f6fb5', '#2b2f45', '#c0353a', '#e0962a', '#2f8f6f', '#7b5ac9', '#e98fb0', '#3a3f48', '#8a5a3a', '#f2d35a']
const HAIR_COLORS = ['#1d1a1a', '#3a2a20', '#6b4a2a', '#9a9aa0', '#f4f1ea', '#d23a35', '#2f6fb5', '#1f2a4a', '#2f8f6f', '#e8b13a']
const SKIN_COLORS = ['#ffe2c2', '#f5c9a0', '#ecd0b6', '#c99067', '#8d5a3b']
const MAX_PEOPLE = 8

type Look = 'standard' | 'classic' | 'daily' | 'flat'

/** Facial hair takes the hair colour, so a grey-haired boss gets a grey moustache; a hat hides the hair, so dark brown. */
const hairOf = (p: CartoonRosterPerson): string => (HAIRLIKE.has(p.hat) && p.hat !== 'bald' ? p.hatColor : '#2b211c')

function newPerson(n: number): CartoonRosterPerson {
  return {
    id: `p${Date.now().toString(36)}${n}`, name: '', role: '', build: 'adult', jacket: '#dfe9f6', pants: '#2a2c33', boots: '#2a2c33', skin: '#f5c9a0',
    hat: 'hair', hatColor: '#1d1a1a', dress: '', moustache: '', beard: '', glasses: false, face: 0, outfit: 'shirt', cloth: 'none', clothColor: '#2f6fb5', lanyard: false, figure: 'bean', glassesStyle: 'round', moustacheStyle: 'thick', carry: 'none'
  }
}

/** The person as the scene will draw them: a small canvas card in the project's look, smiling. */
function PersonPreview({ person, look }: { person: CartoonRosterPerson; look: Look }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const g = canvas?.getContext('2d')
    if (!canvas || !g) return
    const white = look === 'classic' || look === 'daily'
    const outfit = outfitOf({ ...person, name: person.name || 'Tokoh', figure: look === 'daily' || look === 'flat' ? 'round' : 'bean', skin: white ? CLASSIC_SKIN : person.skin })
    const k = canvas.width / 600
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.setTransform(k, 0, 0, k, 0, 0)
    bodyFront(new Pen(g), outfit, { expr: 'smile', mode: 'stand', seed: 7, ...(person.carry && person.carry !== 'none' ? { carry: person.carry } : {}) })
  }, [person, look])
  return <canvas ref={ref} width={192} height={320} className="h-40 w-24 shrink-0 rounded-xl bg-sand" aria-label={`Pratinjau ${person.name || 'tokoh'}`} />
}

function Swatches({ label, colors, value, onPick }: { label: string; colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-24 shrink-0 text-[12px] text-muted">{label}</span>
      {colors.map((c) => (
        <button key={c} type="button" aria-label={`${label} ${c}`} aria-pressed={value === c} onClick={() => onPick(c)}
          className={cx('size-6 rounded-full border border-line-2 transition-transform hover:scale-110', value === c && 'ring-2 ring-ink ring-offset-2 ring-offset-surface')}
          style={{ background: c }} />
      ))}
    </div>
  )
}

function PersonCard({ person, look, disabled, onChange, onRemove }: { person: CartoonRosterPerson; look: Look; disabled: boolean; onChange: (p: CartoonRosterPerson) => void; onRemove: () => void }) {
  const set = (patch: Partial<CartoonRosterPerson>): void => onChange({ ...person, ...patch })
  return (
    <div className="flex gap-3 rounded-2xl border border-line bg-paper p-3">
      <PersonPreview person={person} look={look} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="grid grid-cols-[9rem_minmax(0,1fr)_auto] gap-2">
          <input value={person.name} disabled={disabled} maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder="Nama, mis. Dian" className={inputCls + ' h-10 text-sm'} aria-label="Nama tokoh" />
          <input value={person.role} disabled={disabled} maxLength={80} onChange={(e) => set({ role: e.target.value })} placeholder="Perannya, mis. karyawan baru yang penasaran" className={inputCls + ' h-10 text-sm'} aria-label="Peran tokoh" />
          <IconButton label="Hapus tokoh" disabled={disabled} onClick={onRemove}><Trash2 className="size-4" /></IconButton>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select size="sm" label="Baju" value={person.outfit ?? 'plain'} disabled={disabled} onChange={(v) => set({ outfit: v })} options={CARTOON_OUTFITS.map((o) => ({ value: o, label: OUTFIT_LABEL[o] }))} />
          <Select size="sm" label="Motif" value={person.cloth ?? 'none'} disabled={disabled} onChange={(v) => set({ cloth: v })} options={CARTOON_CLOTHS.map((o) => ({ value: o, label: CLOTH_LABEL[o] }))} />
          <Select size="sm" label="Rambut atau topi" value={person.hat} disabled={disabled} onChange={(v) => set({ hat: v })} options={CARTOON_HATS.map((o) => ({ value: o, label: HAT_LABEL[o] }))} />
          <Select size="sm" label="Badan" value={person.build} disabled={disabled} onChange={(v) => set({ build: v })} options={CARTOON_BUILDS.map((o) => ({ value: o, label: BUILD_LABEL[o] }))} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Select size="sm" label="Bawaan" value={person.carry ?? 'none'} disabled={disabled} onChange={(v) => set({ carry: v })}
            options={HOLD_ORDER.map((h) => ({ value: h, label: h === 'none' ? 'Bawaan: tidak ada' : HOLD_LABEL[h] }))} />
          <Select size="sm" label="Kacamata" value={person.glasses ? person.glassesStyle ?? 'round' : 'none'} disabled={disabled}
            onChange={(v) => set(v === 'none' ? { glasses: false } : { glasses: true, glassesStyle: v })}
            options={[{ value: 'none' as const, label: 'Tanpa kacamata' }, ...CARTOON_GLASSES.map((g) => ({ value: g, label: GLASSES_LABEL[g] }))]} />
          <Select size="sm" label="Kumis" value={person.moustache ? person.moustacheStyle ?? 'thick' : 'none'} disabled={disabled}
            onChange={(v) => set(v === 'none' ? { moustache: '' } : { moustache: person.moustache || hairOf(person), moustacheStyle: v })}
            options={[{ value: 'none' as const, label: 'Tanpa kumis' }, ...CARTOON_MOUSTACHES.map((m) => ({ value: m, label: MOUSTACHE_LABEL[m] }))]} />
        </div>
        <Swatches label="Warna baju" colors={CLOTH_COLORS} value={person.jacket} onPick={(jacket) => set({ jacket })} />
        <Swatches label="Motif / dasi" colors={CLOTH_COLORS} value={person.clothColor ?? ''} onPick={(clothColor) => set({ clothColor })} />
        <Swatches label="Rambut / topi" colors={HAIR_COLORS} value={person.hatColor} onPick={(hatColor) => set({ hatColor, ...(HAIRLIKE.has(person.hat) ? { ...(person.moustache ? { moustache: hatColor } : {}), ...(person.beard ? { beard: hatColor } : {}) } : {}) })} />
        <Swatches label={person.dress ? 'Rok' : 'Celana'} colors={CLOTH_COLORS} value={person.dress || person.pants} onPick={(c) => set(person.dress ? { dress: c } : { pants: c })} />
        {(look === 'standard' || look === 'flat') && <Swatches label="Kulit" colors={SKIN_COLORS} value={person.skin} onPick={(skin) => set({ skin })} />}
        <div className="flex flex-wrap gap-1.5">
          <Chip className="h-8 px-3 text-[13px]" disabled={disabled} on={person.lanyard} onClick={() => set({ lanyard: !person.lanyard })}>Tanda pengenal</Chip>
          <Chip className="h-8 px-3 text-[13px]" disabled={disabled} on={!!person.beard} onClick={() => set({ beard: person.beard ? '' : hairOf(person) })}>Jenggot</Chip>
          <Chip className="h-8 px-3 text-[13px]" disabled={disabled} on={!!person.dress} onClick={() => set({ dress: person.dress ? '' : person.pants })}>Rok</Chip>
        </div>
      </div>
    </div>
  )
}

/**
 * Places and people for Motion kartun 3D, set before any scene is composed. The model then directs every scene with
 * them; a saved roster in the library or a file carries the same cast to the next video.
 */
export function CartoonRosterPanel({ look, disabled = false }: { look: Look; disabled?: boolean }) {
  const project = useProject((s) => s.project)
  const updateEditor = useProject((s) => s.updateEditor)
  const { toast } = useApp()
  const [library, setLibrary] = useState<CartoonRosterEntry[]>([])
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [suggesting, setSuggesting] = useState(false)
  const suggestElapsed = useElapsed(suggesting)
  const roster = useMemo(() => readCartoonRoster(project?.editor.cartoon?.roster), [project?.editor.cartoon?.roster])
  // Edits keep half-typed people (no name yet) that the reader would drop; they are only left out when composing.
  const draft = project?.editor.cartoon?.roster ?? { places: [], cast: [] }

  useEffect(() => {
    void window.api.settings.get().then((s) => setLibrary(s.cartoonRosters ?? [])).catch(() => {})
  }, [])

  if (!project) return null
  const save = (next: CartoonRoster): void => updateEditor({ cartoon: { ...project.editor.cartoon, roster: next.places.length || next.cast.length ? next : undefined } })
  const togglePlace = (place: CartoonSetting): void => {
    const places = draft.places.includes(place) ? draft.places.filter((p) => p !== place) : [...draft.places, place]
    save({ ...draft, places })
  }
  const setNote = (place: CartoonSetting, note: string): void => save({ ...draft, notes: { ...draft.notes, [place]: note } })
  const suggest = async (): Promise<void> => {
    setSuggesting(true)
    try {
      const next = await window.api.story.suggestCartoonRoster(project.id)
      await replaceWith(next, 'Saran AI')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setSuggesting(false)
    }
  }
  const setPerson = (i: number, person: CartoonRosterPerson): void => save({ ...draft, cast: draft.cast.map((p, k) => (k === i ? person : p)) })
  const replaceWith = async (next: CartoonRoster, from: string): Promise<void> => {
    if ((draft.places.length || draft.cast.length) && !(await confirmDialog({ title: 'Ganti pemeran & tempat?', body: `Pilihan sekarang diganti dengan "${from}".`, confirm: 'Ganti' }))) return
    save(next)
    toast('success', `Pemeran & tempat dari "${from}" dipakai.`)
  }
  const storeLibrary = async (list: CartoonRosterEntry[]): Promise<void> => {
    const s = await window.api.settings.set({ cartoonRosters: list })
    setLibrary(s.cartoonRosters ?? [])
  }

  const people = draft.cast.length
  const unnamed = draft.cast.filter((p) => !p.name.trim()).length

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <div className="flex flex-wrap items-start gap-3">
        <span className="min-w-0 flex-1"><span className="font-semibold text-ink">Pemeran & tempat</span><br />Atur sendiri tokoh dan tempatnya, atau minta Saran AI supaya tempat, isinya, dan tokohnya dirancang khusus untuk idemu. AI lalu menyusun setiap adegan sesuai narasi memakai pilihan ini. Kosongkan supaya AI memilih sendiri.</span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="accent" icon={<Sparkles className="size-4" />} loading={suggesting} disabled={disabled} onClick={() => void suggest()}
            title="AI membaca idemu lalu mengusulkan tempat beserta isinya, tokoh, aksesori, dan barang bawaan masing-masing">
            {suggesting ? `Merancang${suggestElapsed ? ` · ${suggestElapsed}` : ''}` : 'Saran AI'}
          </Button>
          <Menu width={260} trigger={(open) => <Button size="sm" icon={<BookOpen className="size-4" />} onClick={open} disabled={disabled}>Pustaka</Button>} items={[
            ...library.map((e, i) => ({ label: e.name, hint: `${e.cast.length} tokoh · ${e.places.length ? `${e.places.length} tempat` : 'tempat bebas'}`, ...(i === 0 ? { heading: 'Pakai' } : {}), run: () => void replaceWith(readCartoonRoster(e), e.name) })),
            { label: 'Simpan pilihan ini ke pustaka', heading: library.length ? 'Kelola' : undefined, run: () => { setName(''); setNaming(true) } },
            ...library.map((e, i) => ({ label: `Hapus "${e.name}"`, danger: true, ...(i === 0 ? { heading: 'Hapus dari pustaka' } : {}), run: () => void storeLibrary(library.filter((x) => x.id !== e.id)).catch((err) => toast('error', errorText(err))) }))
          ]} />
          <Button size="sm" icon={<Upload className="size-4" />} disabled={disabled} onClick={() => void window.api.story.importCartoonRoster().then((r) => r && replaceWith(r.roster, r.name || 'file')).catch((e) => toast('error', errorText(e)))}>Impor file</Button>
          <Button size="sm" icon={<Download className="size-4" />} disabled={!roster.places.length && !roster.cast.length} onClick={() => void window.api.story.exportCartoonRoster(project.title, roster).then((path) => path && toast('success', 'File pemeran & tempat tersimpan.')).catch((e) => toast('error', errorText(e)))}>Ekspor file</Button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold text-ink">Tempat {draft.places.length ? <span className="font-normal text-muted">· AI hanya memakai {draft.places.map((p) => PLACE_LABEL.get(p)).join(', ')}</span> : <span className="font-normal text-muted">· AI memilih sendiri sesuai narasi</span>}</span>
        {PLACE_GROUPS.map((g) => (
          <div key={g.title} className="flex flex-col gap-1">
            <span className="text-[12px] text-muted">{g.title}</span>
            <div className="flex flex-wrap gap-1.5">
              {g.places.map(([id, label]) => (
                <Chip key={id} className="h-8 px-3 text-[13px]" on={draft.places.includes(id)} disabled={disabled || (!draft.places.includes(id) && draft.places.length >= CARTOON_ROSTER_MAX_PLACES)} onClick={() => togglePlace(id)}>{label}</Chip>
              ))}
            </div>
          </div>
        ))}
        {draft.places.length > 0 && (
          <div className="flex flex-col gap-1.5 rounded-2xl border border-line bg-paper p-3">
            <span className="text-[13px] font-semibold text-ink">Isi tempat <span className="font-normal text-muted">· benda dan suasana yang AI tata di tiap tempat; kosongkan supaya AI memilih sendiri</span></span>
            {draft.places.map((place) => (
              <label key={place} className="grid grid-cols-[9rem_minmax(0,1fr)] items-center gap-2">
                <span className="text-[13px] text-ink-2">{PLACE_LABEL.get(place) ?? place}</span>
                <input value={draft.notes?.[place] ?? ''} disabled={disabled} maxLength={CARTOON_PLACE_NOTE_MAX} onChange={(e) => setNote(place, e.target.value)}
                  placeholder={PLACE_HINT[place] ?? 'mis. benda yang ada di sana dan suasananya'} className={inputCls + ' h-10 text-sm'} aria-label={`Isi ${PLACE_LABEL.get(place) ?? place}`} />
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold text-ink">Tokoh {people ? <span className="font-normal text-muted">· AI wajib memakai {people} tokoh ini{unnamed ? `; ${unnamed} belum bernama dan tidak dipakai` : ''}</span> : <span className="font-normal text-muted">· AI merancang tokohnya sendiri</span>}</span>
        {draft.cast.map((p, i) => (
          <PersonCard key={p.id} person={p} look={look} disabled={disabled} onChange={(next) => setPerson(i, next)} onRemove={() => save({ ...draft, cast: draft.cast.filter((_, k) => k !== i) })} />
        ))}
        {people < MAX_PEOPLE && (
          <Button size="sm" className="self-start" icon={<Plus className="size-4" />} disabled={disabled} onClick={() => save({ ...draft, cast: [...draft.cast, newPerson(people)] })}>Tambah tokoh</Button>
        )}
        {people > 0 && <span className="text-[12px] text-muted">Adegan yang sudah disusun tidak berubah sendiri. Pakai "Susun ulang" di Storyboard supaya tokohnya ikut berganti.</span>}
      </div>

      <Modal open={naming} onClose={() => setNaming(false)} title="Simpan ke pustaka" subtitle="Pakai lagi tokoh dan tempat ini di video berikutnya." width={480}>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Nama</span>
          <input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Misalnya: Kantor Dian" className={inputCls + ' h-11'} />
        </label>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setNaming(false)}>Batal</Button>
          <Button variant="primary" disabled={!name.trim()} onClick={() => {
            const entry: CartoonRosterEntry = { id: `r${Date.now().toString(36)}`, name: name.trim(), savedAt: Date.now(), ...roster }
            void storeLibrary([...library.filter((e) => e.name !== entry.name), entry]).then(() => { setNaming(false); toast('success', `"${entry.name}" tersimpan di pustaka.`) }).catch((e) => toast('error', errorText(e)))
          }}>Simpan</Button>
        </div>
      </Modal>
    </div>
  )
}
