# Audit: bangtutorial/bang-motion dan sumber hadis Hikmah hadis

Diperiksa 8 November 2026. Repo di-clone ke folder sementara di commit `c1aa65e` (v1.19.0, MIT, 3 commit, satu penulis,
15 September 2026). **Tidak ada skripnya yang dijalankan.**

## Hasil keamanan Bang Motion

Tidak ditemukan pencurian data, pengambilan kunci API, atau kode tersamar.

| Yang diperiksa | Temuan |
|---|---|
| Kode jaringan | Hanya `<script>`/`<link>` ke CDN GSAP, three.js, dan Google Fonts di starter HTML, serta `goto` ke `127.0.0.1`/`file://` di skrip puppeteer |
| Baca kunci/rahasia (`process.env`, token, cookie, folder pengguna) | Tidak ada. `process.env` hanya `URL`, `FPS`, `OUT`, `SCALE` di skrip ekspor frame |
| Menjalankan program | Tidak ada `child_process`/`subprocess`. Skrip Python hanya membaca/menulis gambar dan JSON |
| Kode tersamar (`eval`, `new Function`, base64 yang dieksekusi) | Tidak ada. Base64 hanya tekstur SVG di CSS |
| Karakter tersembunyi (zero-width, bidi) | Tidak ada |
| Komentar HTML | Hanya catatan desain di starter, tanpa perintah untuk agen |
| `package.json` | Satu, di `scripts/ae/bridge`, berisi `puppeteer` saja, tanpa skrip pasang |
| Gambar | Tidak ada data setelah penanda akhir JPEG/PNG |

## Yang dipakai dari Bang Motion

Tidak ada kodenya yang disalin. Aplikasi merender lewat Canvas di sandbox, bukan HTML + GSAP, jadi yang diambil adalah hukum
kreatifnya, ditulis ulang di `HIKMAH_CRAFT_RULES` (`src/shared/hadith.ts`):

- **Video, bukan slide.** Adegan berganti karena kamera, keadaan benda, atau cahaya berubah, bukan karena layar di-fade.
- **Satu benang merah visual**: benda perumpamaan tidak pernah hilang.
- **Paling banyak dua tingkat teks** per saat, dan latar tidak pernah diam.
- **Ukuran shot, bukan napas kamera**: kamera mendekat ke elemen yang sedang dibicarakan.
- **Kontras di kantong teks** (luminance ≤ 25% atau ≥ 80%) dan ritme masuk-keluar yang asimetris.

Gaya explainer-nya juga ditulis ulang sebagai arah seni (11 November 2026): Kolase kartun, Sketsa vintage, dan Aksi
berkelanjutan di `src/shared/hikmahLooks.ts`; Jurnalisme visual, Katalog putih, dan Panggung kartun di
`EXPLAINER_STYLES` (`src/shared/explainer.ts`). Zip yang dikirim pengguna bertanda versi 1.19.0, sama dengan yang
diaudit.

Kreditnya ada di halaman Tentang, dan lisensi MIT-nya di `resources/licenses/bang-motion-LICENSE.txt`.

## Yang sengaja tidak diambil

- **Starter HTML, GSAP, three.js dari CDN**: renderer aplikasi tidak punya jaringan dan memakai Canvas yang sudah dipakai
  animasi kode.
- **Puppeteer, `serve.py`, `export-frames.mjs`**: render dan pemeriksaan frame sudah dikerjakan `animationRender.ts` dan FFmpeg.
- **Bridge After Effects dan MCP Higgsfield**: di luar cakupan aplikasi.
- **Kewajiban "style brief" dan persetujuan rundown**: itu alur kerja agen. Di aplikasi, gayanya ditetapkan oleh format.

## Sumber teks hadis

- **Teks Arab**: dataset [hadith-api](https://github.com/fawazahmed0/hadith-api) (`editions/ara-bukhari`, `ara-muslim`, lewat
  jsDelivr). Penomorannya sama dengan sunnah.com: nomor Bukhari langsung, Muslim memakai `arabicnumber` (penomoran Fuad
  Abdul Baqi). sunnah.com sendiri menolak akses otomatis (Cloudflare).
- **Cara potong**: matn diambil dengan penanda awal dan akhir, bukan diketik ulang. Tanda RLM dan kutip dibuang, lalu
  dinormalkan ke Unicode NFC, karena dataset menaruh syaddah sebelum fathah (bentuknya sama, urutan kodenya beda).
  Potongan yang melompati kata ditandai ` … `.
- **Pemeriksaan**: setiap potongan Arab di `HADITHS` dicocokkan ulang dengan teks sumbernya. Ke-17 cocok (13 pertama 8 November 2026; Bukhari 1410, Bukhari 1417, Muslim 2626 dan
  Muslim 2957 ditambahkan 9 November 2026, dengan riwayat pendamping Muslim 1014 dan 1016 dicek memuat lafaz yang sama).
- **Terjemahan**: ditulis dari teks Arabnya, bukan disalin dari terjemahan Indonesia dataset. Alasannya, terjemahan dataset
  untuk Bukhari 5643 menulis الأرزة sebagai "tanaman padi", padahal artinya pohon cemara (arz), dan untuk Bukhari 1417 menulis
  بِشِقِّ تَمْرَةٍ sebagai "sebutir kurma", padahal artinya separuh kurma. Penerjemah otomatis browser di sunnah.com juga tidak
  dipakai: ia menerjemahkan terjemahan Inggrisnya, bukan teks Arab.
- **Nomor referensi lain** (`SUNNAH_REFS`): *Reference* tebal sunnah.com (Muslim dengan huruf variannya, mis. 1014a),
  *In-book reference*, dan nomor terjemahan Inggris (USC-MSA: Khan untuk Bukhari, Siddiqui untuk Muslim) untuk ke-22 riwayat.
  Nomor in-book diambil dari field `reference` hadith-api dan dicocokkan dengan dataset
  [freococo/sunnah_dataset](https://huggingface.co/datasets/freococo/sunnah_dataset) (salinan sunnah.com); keduanya sama untuk
  ke-22 riwayat. Nomor terjemahan Inggris hanya ada di dataset kedua (9 November 2026). Hanya nomornya yang dipakai, bukan teks
  dataset itu (lisensinya CC BY-NC-SA). Nomor utama yang dikutip tetap nomor *Reference*; sunnah.com menyebut penomoran lain
  hanya pelengkap.
- **Derajat**: semua dari Shahih al-Bukhari atau Shahih Muslim, jadi kartu mencetak "Sahih". Bila ada di keduanya, nomor
  riwayat yang lain ikut dicetak (`also`).

Terjemahan ini belum ditinjau ustadz atau ahli hadis. Sebelum channel memakainya secara luas, sebaiknya ditinjau, terutama
untuk istilah seperti الأعراض (Bukhari 6417), yang diterjemahkan "musibah-musibah".

## Pengaman di aplikasi

- Naskah yang tidak memuat terjemahan hadis kata per kata ditolak (`quotesHadith`). Tanda baca, huruf besar, dan tag suara
  tidak dihitung.
- Kartu hadis di video digambar oleh kit aplikasi (`kit.hadith`) dari data `HADITHS`. AI tidak pernah menulis teks Arab atau
  terjemahannya.
- Aturan visual melarang menggambar nabi, sahabat, malaikat, atau orang yang menjadi perumpamaan, dan melarang wajah manusia.
  Untuk perumpamaan yang orangnya mewakili Nabi (Bukhari 6483 dan 3535), larangan tambahannya disebut eksplisit (`avoid`).
