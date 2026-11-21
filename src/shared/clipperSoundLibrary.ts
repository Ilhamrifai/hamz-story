import type { ClipperSoundKind } from './clipper'

export const CLIPPER_SOUND_GROUPS = [
  { id: 'transisi', label: 'Transisi', kind: 'whoosh', hint: 'Pergantian topik/adegan atau penghentian aksi secara mendadak.' },
  { id: 'kejutan', label: 'Kejutan / kaget', kind: 'impact', hint: 'Kejutan mendadak atau reaksi kaget; pasang sesudah kejadian, jangan mendahului punchline.' },
  { id: 'reaksi-kocak', label: 'Reaksi kocak', kind: 'pop', hint: 'Punchline, tingkah konyol, atau reaksi lucu; sedikit saja agar ucapan tetap jelas.' },
  { id: 'canggung-bingung', label: 'Canggung / bingung', kind: 'pop', hint: 'Salah paham, kebingungan, berpikir, atau jeda canggung.' },
  { id: 'tegang-gagal', label: 'Tegang / gagal', kind: 'impact', hint: 'Ancaman, kegagalan, kekalahan atau situasi mencurigakan.' },
  { id: 'berhasil-hadiah', label: 'Berhasil / hadiah', kind: 'ding', hint: 'Jawaban benar, misi selesai, keberhasilan, hadiah atau uang.' },
  { id: 'angka-hitungan', label: 'Angka / hitungan', kind: 'pop', hint: 'Angka atau urutan yang sesuai dengan ucapan pada nama file; jangan mengganti angka yang sebenarnya.' },
  { id: 'dialog-meme', label: 'Dialog meme', kind: 'pop', hint: 'Balasan meme yang sesuai kalimat pada nama file; pasang di jeda setelah ucapan, jangan menumpuk dua pembicara.' },
  { id: 'sensor', label: 'Sensor / bip', kind: 'click', hint: 'Penekanan komedi. Efek ini tidak otomatis membisukan atau menyensor ucapan asli.' },
  { id: 'perlu-ditinjau', label: 'Perlu ditinjau', kind: 'pop', hint: 'Belum ditawarkan ke AI. Dengarkan lalu pilih kategori dan jelaskan kegunaannya.' }
] as const satisfies readonly { id: string; label: string; kind: ClipperSoundKind; hint: string }[]
export type ClipperSoundGroup = (typeof CLIPPER_SOUND_GROUPS)[number]['id']
export interface ClipperLibrarySound { key: string; name: string; group: ClipperSoundGroup; hint: string; kind: ClipperSoundKind }
export interface ClipperSoundCatalog { dir: string; files: ClipperLibrarySound[] }
export interface ClipperSoundImport { catalog: ClipperSoundCatalog; added: number; skipped: number }
export const isClipperFileKey = (value: unknown): value is string => typeof value === 'string' && /^file:[a-f0-9]{64}$/.test(value)
export const clipperSoundGroup = (value: unknown): (typeof CLIPPER_SOUND_GROUPS)[number] => CLIPPER_SOUND_GROUPS.find((g) => g.id === value) ?? CLIPPER_SOUND_GROUPS[CLIPPER_SOUND_GROUPS.length - 1]

/** These are editable folder recommendations from filenames, not claims that the file has been listened to. */
export function recommendClipperSoundGroup(name: string): ClipperSoundGroup {
  const n = name.toLowerCase().replace(/[_-]+/g, ' ')
  if (/censor|sensor|beep/.test(n)) return 'sensor'
  if (/whoosh|boomerang|disc scratch/.test(n)) return 'transisi'
  if (/nomero|numero|5 ribu/.test(n)) return 'angka-hitungan'
  if (/mission passed|correct|money|cha ching|kaya aku|sheesh|angels singing|wow/.test(n)) return 'berhasil-hadiah'
  if (/awkward|mikir|matematika|huh.cat|enrique/.test(n)) return 'canggung-bingung'
  if (/kaget|tekejut|shock|screaming chicken|nani|vine boom|taco bell|flashbang|duar|menggigil|uii/.test(n)) return 'kejutan'
  if (/prowler|titan|wasted|busted|run vine|oh.my.god|ets tidak kena|roblox dead|warning|yellow undertale|minecraft train/.test(n)) return 'tegang-gagal'
  if (/laugh|ketawa|ngakak|fart|kentut|acumalaka|hehe|gok gok|awoo/.test(n)) return 'reaksi-kocak'
  if (/mas mau|sombong|woy lagi|hey antek|ayo pukul|ini saatnya|tuco|faaa|alamak/.test(n)) return 'dialog-meme'
  return 'perlu-ditinjau'
}

export function clipperSoundGuide(): string {
  return [
    '# Efek asli untuk Clipper', '',
    'Impor file atau folder di Clipper → Suara. File asli disalin, tidak dipindahkan. Duplikat isi dilewati.',
    'WAV, MP3, OGG, M4A, AAC, FLAC, OPUS; maksimal 50 MB per file. Folder dibaca sampai 5 tingkat.',
    'Rekomendasi kategori berasal dari nama file. Dengarkan dan koreksi kategori/kegunaan di aplikasi.',
    'AI membaca nama, kategori dan kegunaan; tidak mendengarkan berkas audio. Perlu ditinjau tidak ditawarkan ke AI.',
    'Saran AI memakai file asli yang sudah diimpor dan siap dipakai. Jika tidak cocok, AI boleh tidak menambah efek.',
    'Satu efek memakai maksimal 8 detik awal yang terdengar; hening awal dibuang dan volume disamakan.',
    'Salinan per proyek dipakai bersama oleh pratinjau dan ekspor, sehingga tetap bisa diputar jika folder sumber dipindah.', '',
    '| Folder | Rekomendasi penggunaan |', '|---|---|',
    ...CLIPPER_SOUND_GROUPS.map((g) => `| ${g.id} | ${g.hint} |`), ''
  ].join('\n')
}
