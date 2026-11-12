import { SYNTH_SOUND_KINDS, isAmbientSound, type MotionSoundKind } from './motionSound'

// The user's own sound files, one folder per effect. A filled folder replaces the synthesized sound of its kind everywhere,
// and some kinds exist only here, because a convincing laugh or thunderclap is beyond what the synth can do.

export interface SoundLibraryEntry {
  id: string
  /** Relative to the library folder, with forward slashes. */
  folder: string
  label: string
  group: string
  /** Footsteps alternate between two kinds that share one folder. */
  kinds: MotionSoundKind[]
  /** English words that work on the download sites. */
  search: string
  priority: 1 | 2
  /** What the sound means, told to the model when it is available. Only for kinds without a synthesized version. */
  hint?: string
}

const entry = (group: string, id: string, label: string, search: string, priority: 1 | 2, hint?: string, kinds?: MotionSoundKind[]): SoundLibraryEntry => ({
  id, group, label, search, priority, hint, folder: `${group}/${id}`, kinds: kinds ?? [id as MotionSoundKind]
})

export const SOUND_LIBRARY: SoundLibraryEntry[] = [
  entry('transisi', 'whoosh', 'Whoosh, sapuan cepat', 'whoosh, swoosh, fast transition', 1),
  entry('transisi', 'riser', 'Riser, tegang menanjak', 'cinematic riser, tension rise, build up', 1, 'tension building towards a reveal; at is when it begins, about 2 seconds before the reveal'),
  entry('transisi', 'flash', 'Kilat transisi', 'camera flash transition, light flash', 2),
  entry('teks-dan-ui', 'pop', 'Pop, teks atau objek muncul', 'pop, bubble pop, ui pop', 1),
  entry('teks-dan-ui', 'tick', 'Tik, label kecil', 'tick, soft ui tick', 1),
  entry('teks-dan-ui', 'ring', 'Ding, poin penting', 'ding, bell ding, correct answer', 1),
  entry('teks-dan-ui', 'click', 'Klik tombol', 'mouse click, button click, switch click', 2, 'a button or switch being pressed'),
  entry('teks-dan-ui', 'typing', 'Mengetik', 'keyboard typing, typewriter', 2, 'text being typed on screen'),
  entry('teks-dan-ui', 'buzz', 'Salah, buzzer', 'wrong answer buzzer, error buzz', 2, 'a wrong answer or a failure being shown'),
  entry('teks-dan-ui', 'stars', 'Kilau, sorotan kecil', 'sparkle, twinkle, magic chime', 2),
  entry('benturan', 'thud', 'Dentuman, benturan berat', 'impact, heavy thud, body fall', 1),
  entry('benturan', 'burst', 'Ledakan kecil', 'small explosion, burst, blast', 1),
  entry('benturan', 'shatter', 'Kaca pecah', 'glass shatter, glass break', 2, 'glass or something brittle breaking'),
  entry('benturan', 'clang', 'Logam berdentang', 'metal clang, metal hit', 2, 'metal hitting metal'),
  entry('kartun', 'boing', 'Boing, memantul', 'cartoon boing, spring bounce', 1, 'something bouncing or springing in a comic way'),
  entry('kartun', 'shock', 'Kaget', 'surprise sting, shock hit, comedy shock', 1),
  entry('kartun', 'slide', 'Peluit geser', 'slide whistle, cartoon slip', 2, 'a comic slip, fall or fast rise'),
  entry('kartun', 'puff', 'Kepulan asap', 'puff of smoke, poof', 2),
  entry('kartun', 'notes', 'Nada kecil', 'short jingle, cheerful notes', 2),
  entry('alam', 'splash', 'Cipratan air', 'water splash', 1),
  entry('alam', 'thunder', 'Petir', 'thunder clap, thunder strike', 2, 'lightning striking or a storm'),
  entry('alam', 'wind', 'Angin', 'wind gust, howling wind', 2, 'a strong gust of wind'),
  entry('alam', 'rain', 'Hujan', 'rain, heavy rain', 2, 'rain starting or falling; repeat every 2 seconds while it lasts'),
  entry('manusia', 'langkah-kaki', 'Langkah kaki', 'footstep, single footstep', 1, undefined, ['step1', 'step2']),
  entry('manusia', 'gasp', 'Terkesiap', 'crowd gasp, people gasp', 2, 'people reacting with surprise'),
  entry('manusia', 'laugh', 'Tawa orang', 'crowd laugh, audience laughter', 2, 'people laughing'),
  entry('manusia', 'applause', 'Tepuk tangan', 'applause, crowd clapping', 2, 'people applauding'),
  entry('benda', 'creak', 'Derit pintu', 'door creak, wood creak', 2),
  entry('benda', 'rasp', 'Gergaji', 'hand saw, sawing, hacksaw metal', 1),
  entry('benda', 'knock', 'Palu', 'hammer hit, hammering nail', 1),
  entry('benda', 'paper', 'Kertas', 'paper rustle, page flip', 2, 'paper moving or a page turning'),
  entry('benda', 'shutter', 'Rana kamera', 'camera shutter', 2, 'a photo being taken'),
  entry('masak', 'chop', 'Pisau memotong', 'knife chopping, cutting board', 1),
  entry('masak', 'sizzle', 'Desis minyak', 'frying sizzle, oil sizzling', 1),
  entry('masak', 'bubble', 'Air mendidih', 'boiling water, bubbling pot', 1),
  entry('masak', 'crackle', 'Api kayu', 'fire crackle, campfire', 1),
  entry('masak', 'pour', 'Menuang cairan', 'pouring liquid, pouring water', 2, 'liquid being poured'),
  entry('masak', 'scrape', 'Spatula menggores', 'spatula scrape, wok stir', 2, 'a spatula scraping a pan'),
  entry('peta', 'subdrop', 'Bass dalam, zoom menukik', 'sub drop, deep bass whoosh, cinematic boom', 1),
  entry('peta', 'scan', 'Pindai digital, garis tergambar', 'digital scan, hud scanning, futuristic scan', 1),
  entry('peta', 'beep', 'Bip radar, pin muncul', 'radar beep, sonar ping, hud beep', 1),
  entry('peta', 'drone', 'Dengung latar misterius', 'dark ambient drone, documentary drone, tension drone', 1, 'a low atmospheric drone under a tense map scene; place it once at the start of each scene'),
  entry('peta', 'glitch', 'Glitch digital', 'digital glitch, data glitch, hud glitch', 2, 'a digital glitch or data distortion on screen'),
  entry('peta', 'alarm', 'Alarm peringatan', 'warning alarm, alert beep, danger siren', 2, 'a warning sign or danger zone flashing'),
  entry('peta', 'plane', 'Pesawat lewat', 'airplane flyby, jet pass by', 2, 'an airplane flying past'),
  entry('peta', 'ship', 'Klakson kapal', 'ship horn, cargo ship horn, tugboat horn', 2, 'a large ship or a tugboat sounding its horn'),
  entry('kapal', 'rantai', 'Rantai jangkar', 'anchor chain rattle, heavy chain rattle', 1, 'a heavy chain rattling, running out or snapping tight', ['chain']),
  entry('kapal', 'logam-tegang', 'Logam tegang mengerang', 'metal stress groan, heavy metal creak, ship hull creak', 2, 'heavy metal groaning under strain, such as a taut chain or a ship hull', ['strain']),
  entry('kapal', 'percikan', 'Percikan logam', 'metal sparks, grinder sparks, electric spark', 2, 'sparks flying from metal', ['sparks']),
  entry('kapal', 'mesin', 'Mesin kapal', 'ship engine rumble, engine power down, boat engine idle', 1, 'a ship or boat engine rumbling, starting or shutting down', ['engine']),
  entry('kapal', 'air-deras', 'Air deras di lambung', 'ship wake, bow wave, water rush', 1, 'water rushing along a moving ship, a bow wave or churning foam', ['wake']),
  entry('kapal', 'bawah-air', 'Suasana bawah air', 'underwater ambience, boat propeller underwater', 2, 'an underwater scene; place it once at the start of the scene', ['underwater']),
  entry('kapal', 'ombak-kecil', 'Ombak kecil menepuk', 'water lapping boat, small waves hitting hull', 2, 'calm water with small waves lapping against a hull, a boat or a pier; place it once at the start of the scene', ['lapping']),
  entry('kapal', 'pelabuhan', 'Suasana pelabuhan', 'harbor ambience, seagulls port', 2, 'a harbor or port scene with seagulls; place it once at the start of the scene', ['harbor']),
  entry('kendaraan', 'rem', 'Decit rem atau selip', 'brake squeal, tire skid, scooter brake', 1, 'a car, motorbike or scooter braking hard with squealing brakes or skidding tires', ['brake']),
  entry('musik', 'jingle-penutup', 'Jingle penutup, 2 sampai 3 detik', 'cartoon outro jingle, short ending sting, comedy outro, ukulele sting', 1, 'a short cheerful jingle that starts right after the last word of the narration', ['jingle']),
  entry('musik', 'dentuman-puncak', 'Dentuman bass di momen puncak', 'cinematic boom, bass hit, trailer impact, deep impact hit', 1, 'a deep cinematic bass hit on the single biggest reveal or impact; at most one every few seconds', ['boom'])
]

export function libraryEntryFor(kind: MotionSoundKind): SoundLibraryEntry | undefined {
  return SOUND_LIBRARY.find((e) => e.kinds.includes(kind))
}

export function isSynthKind(kind: MotionSoundKind): boolean {
  return (SYNTH_SOUND_KINDS as readonly string[]).includes(kind)
}

/** Added to a model's rules only when these files exist, so it never asks for a sound that would stay silent. */
export function extraSoundRules(extra: readonly MotionSoundKind[]): string {
  const lines = extra.flatMap((kind) => {
    const hint = libraryEntryFor(kind)?.hint
    return hint ? [`${kind} = ${hint}`] : []
  })
  if (!lines.length) return ''
  const beds = extra.filter(isAmbientSound)
  // Calm footage is most of an explainer; a bed of the place keeps it from playing in dead silence.
  const ambience = beds.length ? ` Ambience beds (${beds.join(', ')}) are not events: when the place shown clearly matches one, add exactly one of them at 0 even if the video is calm, and never more than one bed per video.` : ''
  return `More sounds you may use: ${lines.join('. ')}.${ambience}`
}

export function soundLibraryGuide(): string {
  const groups = [...new Set(SOUND_LIBRARY.map((e) => e.group))]
  const table = (priority: 1 | 2): string[] => groups.flatMap((group) => {
    const rows = SOUND_LIBRARY.filter((e) => e.group === group && e.priority === priority)
    return rows.map((e) => `| \`${e.folder}\` | ${e.label} | ${e.search} |`)
  })
  return [
    '# Perpustakaan bunyi Bang Story',
    '',
    'File ini dibuat ulang oleh aplikasi, jadi catatanmu sebaiknya ditulis di file lain.',
    '',
    '## Cara pakai',
    '',
    '1. Unduh bunyi, lalu taruh di folder jenisnya. Nama filenya bebas.',
    '2. Isi 2 sampai 3 file per folder. Aplikasi menggilirnya supaya bunyinya tidak terdengar sama terus.',
    '3. Klik **Perbarui bunyi** di Editor → Musik, atau ekspor saja karena ekspor juga memperbaruinya.',
    '',
    'Format yang dibaca: WAV, MP3, OGG, M4A, AAC, FLAC, OPUS, paling besar 50 MB per file. Aplikasi membuang hening di awal file,',
    'menyamakan volumenya, dan memakai paling lama 8 detik pertama. Folder yang kosong memakai bunyi bawaan aplikasi kalau jenis itu punya.',
    'Video yang sudah ada ikut memakai file baru. Menghapus file dari folder juga menghapusnya dari giliran.',
    '',
    '## Prioritas 1: unduh ini dulu',
    '',
    '| Folder | Isi | Kata kunci pencarian |',
    '|---|---|---|',
    ...table(1),
    '',
    '## Prioritas 2: tambahan',
    '',
    'Sebagian jenis ini tidak punya bunyi bawaan, jadi baru dipakai AI setelah foldernya terisi.',
    '',
    '| Folder | Isi | Kata kunci pencarian |',
    '|---|---|---|',
    ...table(2),
    '',
    '## Tempat mengunduh',
    '',
    '- **Pixabay Sound Effects** (pixabay.com/sound-effects): FAQ-nya menyebut bebas dipakai untuk komersial tanpa atribusi.',
    '- **Mixkit** (mixkit.co/free-sound-effects): dilaporkan bebas untuk komersial tanpa atribusi. Cek halaman lisensinya.',
    '- **YouTube Audio Library** (YouTube Studio): aman untuk video YouTube, tapi lisensinya bisa terbatas kalau videonya juga diunggah ke luar YouTube.',
    '- **Freesound** (freesound.org): pilih file berlisensi CC0. File CC BY mewajibkan kredit di deskripsi video.',
    '',
    'Lisensi bisa berubah, jadi cek lagi di halaman filenya saat mengunduh dan simpan buktinya kalau channelmu dimonetisasi.',
    ''
  ].join('\n')
}
