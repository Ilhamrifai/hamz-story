# Pengembangan

## Persiapan

- **Node.js LTS** (dikembangkan dengan Node 22) dan npm.
- Windows 10/11 x64 untuk build installer dan fitur Whisper. Aplikasi bisa jalan di macOS lewat `npm run dev`,
  tapi caption akurat (Whisper) belum tersedia di sana.
- Koneksi internet saat `npm install` (Electron mengunduh programnya sendiri; `ffmpeg-static` mengunduh FFmpeg
  sesuai OS).

```bash
npm install
npm run dev
```

`postinstall` menjalankan `electron-builder install-app-deps`, yang membangun ulang `better-sqlite3` untuk
versi Node milik Electron. Kalau muncul error "was compiled against a different Node.js version", jalankan
`npm install` lagi.

Electron 44 mengunduh programnya saat pertama dipakai. Kalau `node_modules/electron/dist` kosong, jalankan
`node node_modules/electron/install.js`.

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | mode pengembangan dengan hot reload renderer (main/preload dibuild ulang saat berubah) |
| `npm run typecheck` | TypeScript untuk main+preload+shared (`tsconfig.node.json`) dan renderer+shared (`tsconfig.web.json`) |
| `node scripts/check-cartoon-vessels.cjs` | mesh lambung tertutup, haluan/garis air, detail dalam batas kamera, identitas kapal, tali yang mengikuti fitting, retime dan framing dua kapal portrait/landscape; tanpa API |
| `node scripts/check-cartoon-vessels-ui.cjs` | setelah build: render tugboat/kapal kontainer 1080p, tali bergerak, cutaway, UI 1180×720, seek identik, ekspor komposisi dan seed/ekspor demo; data sementara, tanpa API |
| `node scripts/check-cartoon-chat.cjs` | pesan bertahap, indikator mengetik, seek mundur, retime, batas layar portrait/landscape, gambar overlay asli dan pembatasan referensi per bagian; tanpa API |
| `node scripts/check-cartoon-chat-ui.cjs` | setelah build: render chat/kapal 1080p, UI 1180×720, impor PNG→JPEG lewat dialog/IPC, persistensi, penolakan gambar palsu, duplikasi referensi, ekspor komposisi dan demo; data sementara, tanpa API |
| `node scripts/check-cartoon-performance.cjs` | aksi berurutan, perhatian/pembicara, validasi draf, retime, timing kata asli, langkah/bunyi, ekstra kantor, framing dua tokoh dan kontrak penyusun dengan AI tiruan |
| `node scripts/check-cartoon-performance-ui.cjs` | setelah build: render kartun 1080p/30 fps dengan GPU asli, pratinjau 1180×720, daftar aksi per tokoh, ekspor komposisi dan seed/ekspor demo biasa; data sementara, tanpa API |
| `node scripts/check-upscaler.cjs` | paket macOS Intel/Apple Silicon dan Windows x64, checksum, resume/batal, kelengkapan model, antrean GPU dan cache atomik; tanpa jaringan |
| `UPSCALER_TEST_ZIP=/path/paket-resmi.zip node scripts/check-upscaler-ui.cjs` | setelah build: pemasangan ZIP resmi terverifikasi melalui Electron/IPC, UI 1180×720, pertajam ilustrasi 2× dan ekspor MP4; GPU asli, data sementara |
| `node scripts/check-clipper.cjs` | aturan Clipper: waktu kata dari subtitle json3, potongan dari nomor baris, layar dan crop, tata letak dari kotak AI, pengaturan tersimpan, kunci render, jalur kamera yang mengikuti wajah (orang berjalan, deteksi palsu, dua wajah, wajah hilang), kotak kecil dan pita judul, zoom, dan aturan musik serta efek suara (rumus volume musik = ekspresi FFmpeg-nya); tanpa jaringan |
| `node scripts/check-audio-mix.cjs` | regresi offline envelope pratinjau vs sampel FFmpeg, trim/sumber, overlap, Shorts dan render efek dalam kelompok/jendela; tanpa API |
| `node scripts/check-audio-editor.cjs` | setelah build: dev harness Electron 1180×720 dengan dialog native tiruan, impor/geser/trim/split/hapus efek, persistensi, duplikasi dan ekspor MP4; data sementara |
| `node scripts/check-transition-sound.cjs` | jadwal whoosh antarklip, durasi, mute, edit/hapus, deduplikasi, perpustakaan dan cadangan sintetis; tanpa API |
| `node scripts/check-transition-sound-ui.cjs` | setelah build: Electron 1180×720, audition bersuara tanpa memindah playhead, sakelar, edit/duplikasi, dua kali buka aplikasi dan ekspor MP4 memakai bunyi bawaan/perpustakaan; data sementara |
| `node scripts/check-affiliate.cjs` | regresi offline brief/prompt jualan, token picker dan file foto asli, batas/urutan referensi, pemasangan foto per gambar, rekomendasi gerak, durasi/target Flow dan perlindungan perubahan sumber; tanpa kredit |
| `node scripts/check-video-creative.cjs` | regresi offline menu gerak video, target gambar, perlindungan edit, dan kegagalan AI/simpan (tanpa API/kredit) |
| `node scripts/check-video-selection.cjs` | regresi offline rekomendasi klip, ID pilihan, duplikasi, hasil AI tidak valid, dan perlindungan klip yang sudah punya video |
| `node scripts/check-research.cjs` | regresi offline pembacaan artikel, kutipan/relevansi, penolakan referensi basi, kesamaan kedua file ekspor, fallback, dan batas akses jaringan |
| `node scripts/check-research-ui.cjs` | Electron dengan profil sementara dan respons AI tiruan: label bukti/latar/ditolak, konfirmasi manual, Cek fakta, pemeriksaan naskah baru, dua ekspor MP4 dan penyaringan sumber sebelum/sesudah edit; screenshot dan log di `tmp/research-ui-*` |
| `node scripts/check-claude.cjs` | regresi offline autentikasi Anthropic, daftar model, JSON terstruktur, streaming, fallback, dan pembatalan |
| `node scripts/check-image-access.cjs` | regresi offline izin akun gambar, penolakan Free, pembungkus 5xx, jumlah permintaan, fallback model dan batas tes koneksi; tanpa akun/kredit |
| `node scripts/check-image-access-ui.cjs` | setelah build: Electron/IPC dengan 403 tiruan, pesan tes koneksi, toast solusi, pelestarian gambar lama, dan satu permintaan generasi; data sementara |
| `node scripts/check-flow-runtime.cjs` | installer Flow Windows x64/macOS Intel/Apple Silicon dengan Python tiruan: pencarian Python, jalur venv/lock, kegagalan pip/doctor dan platform yang tidak didukung; tanpa jaringan |
| `node scripts/check-flow-runtime-ui.cjs` | setelah build, dengan `FLOW_INSTALL_PYTHON` menunjuk CPython tepercaya: pemasangan venv/pip asli lewat tombol Electron, progres, reset Python khusus, doctor dan arahan login; memakai PyPI dan data sementara, tanpa akun/kredit |
| `node scripts/check-animation.cjs` | regresi offline rekomendasi ide tanpa render, durasi animasi, deduplikasi job, hasil basi, pembatalan, dan pemasangan per gambar |
| `node scripts/check-animation.cjs --render` | ditambah render Electron/FFmpeg sungguhan, pemeriksaan MP4 landscape/portrait, frame bergerak, serta penghentian kode macet |
| `node scripts/check-research.cjs --live` | ditambah pembacaan API publikasi dan halaman NOAA; tanpa panggilan AI atau data pengguna |
| `npm run build` | build produksi ke `out/` |
| `npm run preview` | jalankan hasil build |
| `npm run dist` | build + installer Windows NSIS ke `dist/BangStory-Setup-<versi>.exe` |

`npm run dev` memakai `--watch`: perubahan main memulai ulang Electron, sedangkan perubahan preload
memuat ulang halaman. Setelah memperbarui perintah ini, hentikan sesi dev lama dan jalankan lagi agar
renderer baru tidak memakai penghubung IPC lama. Arahan animasi tersimpan lokal per bagian.

Alias impor: `@shared/*` → `src/shared/*` (semua proses), `@renderer/*` → `src/renderer/src/*`.

## Folder data saat mengembangkan

Mode pengembangan memakai folder data proyek yang sama dengan aplikasi terpasang (`F:\Bang Story` di Windows). Supaya
proyek dan kunci API asli tidak tersentuh saat bereksperimen, arahkan ke folder lain:

```powershell
$env:STUDIO_USER_DATA = "C:\temp\bangstory-dev"; npm run dev
```

## Variabel lingkungan (hanya saat tidak dipaketkan)

| Variabel | Fungsi |
|---|---|
| `STUDIO_USER_DATA` | folder data alternatif |
| `STUDIO_CAPTURE_PLAN` | path file JSON rencana dev harness (lihat di bawah) |
| `STUDIO_LOG` | file untuk menampung `console` renderer dan error harness |
| `STUDIO_HF_BASE` | base URL Higgsfield tiruan (mock) supaya UI bisa diuji tanpa kredit |
| `STUDIO_WHISPER_URL` | URL model Whisper alternatif (misalnya server lokal) untuk menguji unduhan |
| `STUDIO_UPLOAD_POST_URL` | alamat server Upload-Post tiruan, untuk menguji unggah klip Clipper tanpa akun |
| `STUDIO_GEMINI_URL`, `STUDIO_LISTEN_MS` | server Gemini tiruan dan batas waktu per percobaan untuk menguji Referensi audio (hanya mode pengembangan) |

## Dev harness (pengujian otomatis)

Belum ada unit test. Perubahan diuji dengan menjalankan aplikasi sungguhan yang dikendalikan file JSON
(`src/main/devharness.ts`). Harness hanya aktif kalau aplikasi tidak dipaketkan dan `STUDIO_CAPTURE_PLAN` diisi.

```powershell
npm run build
$env:STUDIO_CAPTURE_PLAN = "C:\temp\plan.json"
$env:STUDIO_USER_DATA   = "C:\temp\userdata-uji"
$env:STUDIO_LOG         = "C:\temp\uji.log"
node_modules\electron\dist\electron.exe .
```

`plan.json` berisi langkah berurutan:

```json
[
  { "main": "seed", "wait": 1500 },
  { "main": "speech", "wait": 500 },
  { "js": "location.reload()", "wait": 2500 },
  { "js": "document.querySelector('article button')?.click()", "wait": 3000, "shot": "C:/temp/editor.png" },
  { "drag": { "selector": "div[aria-label^=\"Klip 1 \"]", "at": "right", "dx": 80, "fy": 0.2 }, "wait": 2000 },
  { "key": "Delete", "wait": 800 },
  { "js": "(async () => { const l = await window.api.projects.list(); console.log('CEK ' + l.length) })()", "wait": 500 },
  { "main": "export", "exportTo": "C:/temp/ekspor", "wait": 30000 },
  { "wait": 100, "quit": true }
]
```

| Langkah | Fungsi |
|---|---|
| `main: "seed"` | membuat proyek demo 4 klip dari gambar dan suara sintetis (tanpa API) |
| `main: "speech"` | mengganti suara demo dengan ucapan sungguhan (Windows SAPI) + waktu kata perkiraan |
| `main: "videos"` | memberi semua klip video uji 6 detik (klip 1 diberi zoom kuat) |
| `main: "overlays"` | menambah logo, teks overlay, gambar dengan efek geser (detik 1–3), dan video overlay 2 detik yang diulang (detik 3,5–7) |
| `main: "import"` + `file`, `kind`, `clip` | mengimpor file gambar/video ke klip demo (indeks mulai 0), seperti tombol Impor |
| `main: "upscale"` + `scale`, `realistic`, `clip` | menjalankan Real-ESRGAN pada gambar klip demo (seperti Unduh 2×/4×), path hasil masuk `STUDIO_LOG` |
| `main: "flowExport"` + `exportTo` | *Video manual › Siapkan untuk Flow* tanpa dialog folder: menulis folder gambar + prompt di `exportTo` |
| `main: "flowImport"` + `files` | *Impor video sekaligus* tanpa dialog file: memasangkan `files` (MP4) seperti tebakan dialog, lalu mengimpornya; hasilnya masuk `STUDIO_LOG` |
| `main: "styleRefs"` + `styleId`, `files` | menambah gambar contoh gaya (PNG/JPG) tanpa dialog file, seperti *Tambah contoh* di pemilih gaya |
| `main: "editor"` + `patch` | menulis pengaturan editor proyek demo, misalnya hasil analisis tersimpan (`audioReference`) untuk menguji tampilannya tanpa memanggil model |
| `main: "gameplay"` + `file`, `durationMs` | menjadikan proyek demo Roblox Story: gambar klipnya dilepas dan `file` dipasang sebagai rekaman gameplay (seperti tombol Pilih rekaman, termasuk konversi MKV), mulai dari `durationMs` |
| `main: "clipper"` + `file`, `language?` | membuat proyek Clipper dari `file` tanpa dialog (menyalin atau mengonversi, lalu transkripsi Whisper), menunggu sampai selesai, dan mencatat ukuran, durasi, dan jumlah kata ke `STUDIO_LOG`. Butuh model Whisper di folder data uji |
| `main: "clipboard"` + `file` | menaruh gambar PNG di clipboard sistem, untuk menguji tombol Tempel dan Ctrl+V |
| `main: "punchBake"` + `clip`, `words?`, `exportTo` | menandai kalimat klip ke-`clip` sebagai punchline (seluruh narasi, atau `words: [dari, jumlah]`), lalu memberi efek punchline pada suara klip itu dan menyalin hasilnya ke `exportTo`. Jalankan setelah `main: "speech"`; tidak memanggil TTS |
| `main: "key"` + `provider`, `ok` | menyimpan kunci palsu dengan status tes lulus/gagal |
| `STUDIO_LOG` + animasi kode yang gagal dirender | badan kode yang gagal disimpan sebagai `<STUDIO_LOG>.failed-<waktu>.js` (hanya mode pengembangan). Job yang gagal tidak menyimpan apa pun, jadi inilah satu-satunya cara melihat kode dari model sungguhan yang macet atau error; render ulang dengan `hikmahRender` untuk mempersempit penyebabnya |
| `main: "hikmahRender"` + `file`, `exportTo`, `hadith`, `repeat?`, `fps?` | merender badan kode Canvas dari `file` dengan kit Hikmah hadis dan kartu hadis `hadith` (id di `shared/hadith.ts`), tanpa AI; jumlah frame masuk `STUDIO_LOG`. `repeat` menggandakan teks hadis untuk menguji kartu hadis panjang; `fps: 60` merender di 60 fps (juga untuk `editorialRender`) |
| `main: "export"` + `exportTo`, `projectId` | mengekspor proyek demo (atau proyek tertentu) ke folder |
| `main: "seedCartoon"` + `narration`, `durationMs`, `synopsis`, `title`, `story` | membuat proyek Motion kartun 3D satu klip (narasi dan durasi bisa diatur; sinopsis, judul, dan cerita klip untuk tes dengan model sungguhan) |
| `main: "cartoon"` + `file`, `clip` | menyimpan rencana adegan dari `file` (JSON seperti jawaban AI) lalu merendernya tanpa AI; path MP4 masuk `STUDIO_LOG` |
| `main: "cartoonAuto"` + `file`, `clip` | menyimpan rencana dari `file`, menekan **Otomatis** di setiap shot, lalu mencatat framing, gerak, tampilan, dan alasannya ke `STUDIO_LOG` |
| `js` | menjalankan JavaScript di halaman (boleh `async`); hasil `console.log` masuk ke `STUDIO_LOG` |
| `drag` | seret mouse sungguhan: `selector`, `at` (`left`/`right`/`center`), `dx`, `fy` (posisi vertikal 0–1) |
| `drag.pointJs` | JS yang mengembalikan `{x, y}` koordinat layar awal drag; berguna untuk pegangan sudut thumbnail |
| `click` | klik mouse sungguhan: `selector`, `fx`, atau `pointJs` (JS yang mengembalikan `{x, y}`) |
| `key` | tekan tombol sungguhan, misalnya `"s"` atau `"Delete"` |
| `wait` | jeda sesudah langkah (ms) |
| `shot` | simpan screenshot jendela ke path PNG |
| `quit` | tutup aplikasi |

Tips:

- Kalau perintah dijalankan dari terminal VS Code atau agen AI, hapus `ELECTRON_RUN_AS_NODE` dulu
  (`env -u ELECTRON_RUN_AS_NODE …` di Bash). Kalau tidak, Electron berjalan sebagai Node dan langsung gagal di `electron.app`.
- **Jangan** memanggil `location.reload()` di dalam fungsi `async` yang ditunggu; buat langkah tersendiri.
- `drag`, `click`, dan `key` memakai input Electron sungguhan (`sendInputEvent`), jadi pointer capture dan
  shortcut keyboard bekerja seperti dipakai manusia. Event buatan JavaScript tidak cukup untuk menyeret.
- Periksa isi halaman lewat `console.log` (misalnya tab aktif, nilai input), bukan hanya screenshot.
- Untuk menguji dengan data proyek asli, salin `studio.db` lewat backup SQLite ke folder uji, **kosongkan tabel
  `secrets`** di salinan, lalu salin folder proyeknya.

## Menguji modul bersama tanpa aplikasi

Modul `src/shared/*` murni TypeScript dan bisa dijalankan di Node:

```bash
npx esbuild src/shared/captions.ts --bundle --platform=node --format=cjs --outfile=tmp/captions.cjs
node -e "const c = require('./tmp/captions.cjs'); console.log(c.chunkWords([{text:'Halo',start:0,end:0.4}]))"
```

Cara ini dipakai untuk menguji pemenggalan caption, sorotan kata, dan getaran gerak kamera (dengan mengukur
posisi titik pada frame hasil FFmpeg).

## Memeriksa hasil ekspor

```bash
# durasi video dan audio harus sama dengan jumlah durasi klip
ffmpeg -i hasil.mp4 -map 0:v -c copy -f null -
ffmpeg -i hasil.mp4 -map 0:a -c copy -f null -
# cuplikan frame di detik tertentu
ffmpeg -ss 3.5 -i hasil.mp4 -frames:v 1 frame.png
```

FFmpeg ada di `node_modules/ffmpeg-static/ffmpeg.exe`. Graph filter terakhir ditulis ke `tmp/export-<id>/graph.txt`
selama ekspor berjalan.

## Debugging

- Tutup Bang Story sebelum beralih antara `npm run preview` dan `npm run dev`. Aplikasi hanya membuka satu
  instance; menjalankan lagi saat instance lama masih aktif bisa memunculkan error cache terkunci, lalu proses
  baru keluar dan memfokuskan jendela lama.
- Mode dev menonaktifkan cache HTTP Chromium agar modul Vite dari sesi sebelumnya tidak membuat halaman kosong
  atau error ekspor modul yang sebenarnya sudah tersedia. Mode hasil build tetap memakai cache normal.
- DevTools renderer: tekan `Ctrl+Shift+I` di mode pengembangan.
- Log proses utama muncul di terminal `npm run dev`.
- Error dari IPC muncul sebagai toast; pesannya berasal dari `throw new Error('...')` di proses utama.

## Pengujian video referensi

Mode OpenMotion dan pengujiannya dijelaskan di [openmotion.md](openmotion.md). Setelah build,
`node scripts/check-openmotion-actors.cjs` menguji figuran di mesin render asli tanpa AI, dan
`node scripts/check-openmotion-ui.cjs` menguji alur unggah → analisis → narasi terpisah → pratinjau → render dan
ekspor melalui dev harness. `node scripts/check-openmotion-render.cjs` memeriksa seek DOM/Three.js/GSAP,
portrait/landscape 30/60 fps, error, pembatalan dan output FFmpeg. Keduanya memakai data sementara tanpa API berbayar.
`node scripts/check-video-reference.cjs` juga menguji referensi panjang tanpa cut terdeteksi, batas gambar dan
ekor kontainer yang lebih panjang daripada video. Argumen tambahan berupa path MP4 menjalankan kasus cakupan
OpenMotion pada file itu, tetap memakai repo dan jawaban model tiruan tanpa kunci pengguna.

`node scripts/check-explainer.cjs` memeriksa target total vs jumlah adegan, anggaran narasi,
kompatibilitas naskah lama, pilihan wajib dua/tiga adegan, pengabaian cut cepat, serta cue perkiraan dan waktu kata aktual.
`node scripts/check-motion-scene.cjs` memeriksa seek deterministik, kesamaan operasi gambar preview/render,
pertumbuhan jalur menurut panjang, hierarki transform/mask, serta penolakan rencana tidak valid.
`node scripts/check-animation.cjs` mencakup penyimpanan/edit draft cut-out, penolakan hasil basi dan
render dari rencana tanpa panggilan AI kedua. Uji ini juga mencakup rencana 60 detik bertahap, fallback batas
keluaran, checkpoint/resume, invalidasi arah/model/sumber, draft lama yang aman, dan deduplikasi permintaan.
`node scripts/check-motion-planner-ui.cjs` menjalankan Electron/IPC/Canvas sungguhan dengan Claude tiruan:
progres, kegagalan kelompok, arahan tersimpan setelah reload, melanjutkan tanpa mengulang layer selesai,
dan autosave edit. Screenshot/DOM/log disimpan di `tmp/motion-planner-ui-*`; data pengguna tidak disentuh.
Fixture gambar/naskah adalah data uji, bukan hasil model live.
`node scripts/check-motion-framing.cjs` memeriksa pivot kamera/grup bersarang, track translasi, idempotensi,
mask, serta layout/entrance yang sengaja dibuat. `node scripts/check-motion-framing-ui.cjs` menguji deteksi
draft lama, perapian lokal, undo/autosave, playback dan render MP4 1080p sungguhan dengan AI tiruan. Opsi
`--scene path/scene.json` memakai salinan geometri untuk mereproduksi masalah spesifik; semua hasil tetap di
`tmp/motion-framing-ui-*`. Skrip mengekstrak enam frame dan memeriksa MP4 lewat FFmpeg.
Skenario UI juga mengubah durasi dan memasang suara sesudah rencana tersimpan: tombol perapian harus tetap
aktif, adopsi revisi dan retime berhasil tanpa panggilan AI tambahan, serta undo mempertahankan durasi baru.
Uji orkestrasi menolak penyesuaian bila isi/gaya animasi/format berubah, memastikan gaya visual proyek tidak
membuat rencana basi, dan memeriksa batas waktu pada shot terpilih.
`node scripts/check-animation.cjs` juga memeriksa penerusan gaya/cue dan penolakan hasil saat gaya
berubah di tengah permintaan. Uji UI penjelasan harus mencakup preset total durasi, penyimpanan jumlah
adegan/gaya, referensi panjang, rekomendasi tanpa job, edit/autosave layer dan keyframe, render Canvas
sungguhan, dan ekspor komposisi satu menit, dengan AI tiruan. Jangan tampilkan pemilih cut cepat pada
profil explainer karena batas adegan mengikuti jumlah/alur yang dipilih.

Pemeriksaan video referensi tanpa akun/kredit: `node scripts/check-video-reference.cjs` menjalankan
FFmpeg sungguhan dengan video sintetis dan AI/repo tiruan (cut singkat, bukti frame, deduplikasi,
pembatalan, brief berubah, penerapan pilihan). `node scripts/check-vision.cjs` memeriksa payload gambar
dan fallback Gemini/Claude/OpenAI-compatible, termasuk permintaan teks lama. Uji UI tetap memakai
`STUDIO_CAPTURE_PLAN` dengan `STUDIO_USER_DATA` sementara, dialog native/AI tiruan, screenshot serta
assertion DOM pada jendela minimal 1180×720.

Uji referensi juga memeriksa penyimpanan arahan/seleksi, konflik revisi, bukti yang tidak boleh ditimpa,
batas konteks JSON, sampling frame dan validasi berkas lokal. Uji orkestrasi animasi memeriksa penerusan
gambar/prompt ke ide, kerangka, detail dan Canvas bebas, invalidasi referensi, serta render tanpa pembacaan
frame atau AI. `node scripts/check-reference-animation-ui.cjs` menjalankan upload MP4 sintetis dan ekstraksi
FFmpeg, edit/simpan/reload pilihan, pemulihan seleksi kosong, thumbnail acuan, rekomendasi dan draft satu
menit, invalidasi/replan langsung setelah arahan berubah, serta pemblokiran brief basi. Endpoint Claude
tiruan memeriksa blok gambar yang benar-benar dikirim; screenshot dan log ada di `tmp/reference-animation-ui-*`.

`node scripts/check-illustrated-motion-ui.cjs` menguji ilustrasi majemuk melalui Electron/IPC/Canvas asli,
save/reload, playback dan render 1080p. Fixture kepala berfitur, pakaian, kapal dan kurva dibuat manual untuk
menguji kemampuan renderer, bukan contoh keluaran model live. Uji menyimpan scene melewati batas lama,
merender MP4 dua detik tanpa panggilan AI tambahan, mendekode frame dengan FFmpeg, lalu membandingkan
piksel frame pertama dengan Canvas preview. Screenshot, PNG dan MP4 ada di `tmp/illustrated-motion-ui-*`.
Uji scene mencakup command/angka/warna tidak valid, batas detail, seek deterministik dan persamaan operasi
gambar; uji orkestrasi memeriksa desain bersama dan detail yang melewati batas per-layer lama.

`node scripts/check-media-versions-ui.cjs` memakai Electron/SQLite/IPC dan gambar/video lokal, tanpa AI.
Memeriksa ikon hapus tiap versi pada 1180×720, pembatalan, penghapusan versi aktif/tidak aktif/terakhir,
fallback gambar/video dan sampul, persistensi setelah reload, penolakan aset milik klip lain dan versi yang
sudah dihapus, serta pelestarian file yang dibagi dengan klip salinan. Hasil ada di `tmp/media-versions-ui-*`.

`node scripts/check-shot-video-ui.cjs` menguji tombol video AI gambar kedua lewat Electron/SQLite/IPC asli di
1180×720 dengan media dan respons Higgsfield lokal. Memeriksa tombol untuk gambar kosong, prompt yang belum
selesai autosave, klik ganda, status proses, dan pemasangan hasil tanpa mengganti video gambar pertama.
Screenshot dan log ada di `tmp/shot-video-ui-*`; tidak memakai akun, kredit, atau data pengguna.
`node scripts/check-affiliate.cjs` juga memeriksa pemilihan gambar 2/3 lewat penyedia aktif, durasi per gambar,
deduplikasi, dan perlindungan sumber Flow/Higgsfield tanpa jaringan.

## Versi dan rilis

1. Naikkan versi: `npm version 1.1.0 --no-git-tag-version` (mengubah `package.json` dan `package-lock.json`).
   Halaman About membaca versi dari `app.getVersion()`.
2. Catat perubahan di `CHANGELOG.md`.
3. `npm run typecheck` dan `npm run build`.
4. `npm run dist` → `dist/BangStory-Setup-<versi>.exe`.

Yang ikut dipaketkan (lihat `electron-builder.yml`): `out/`, FFmpeg (di luar asar), `resources/fonts` → `fonts`,
`resources/whisper` → `whisper`, `resources/licenses` → `licenses`, dan lisensi FFmpeg →
`licenses/FFmpeg-LICENSE.txt`.

### Membagikan kode tanpa installer

Folder proyek bisa dibagikan tanpa `node_modules`, `out`, dan `dist`. Penerima cukup menjalankan `npm install`
lalu `npm run dev`. Salinan distribusi juga bisa diberi skrip `START.bat` (Windows) atau `START.command` (macOS)
yang memasang dependensi, mengunduh Electron, membuild kalau `out/` belum ada, lalu membuka aplikasi.
