# Audit: faceless-shorts (skill Claude, 6 gaya)

Diperiksa 13 November 2026 dari folder `faceless-shorts/` (SKILL.md, README.md, `scripts/`, `styles/<gaya>/`). Paket ini membuat
Shorts lewat kode: naskah, suara Kokoro lokal, waktu kata Whisper, shot yang digambar per video, lalu Chrome headless dan FFmpeg.
**Tidak ada skrip yang dijalankan.** Tidak ada `npm install`, `setup.sh`, atau `selftest.sh`.

## Hasil keamanan

Tidak ditemukan pencurian data, pengambilan kunci API, atau kode tersamar.

| Yang diperiksa | Temuan |
|---|---|
| Kode jaringan | `scripts/voice.py` mengunduh model Kokoro dari GitHub rilis `thewh1teagle/kokoro-onnx`. `capture.mjs` hanya bicara ke Chrome lokal (`127.0.0.1`, DevTools). `fetch` di halaman contoh hanya membaca file proyek sendiri |
| Kunci/rahasia | Tidak ada. `process.env` hanya `FPS`, `CHROME`, `SOFTWARE_GL`, `QS`; Python hanya `FACELESS_HOME` |
| Menjalankan program | `capture.mjs` menjalankan Chrome dan `ffmpeg`; `words.py` dan `mix.py` memanggil `ffmpeg`/`ffprobe` dengan argumen tetap. `setup.sh` memasang paket Python ke venv sendiri |
| Kode tersamar | Tidak ada `eval`, `new Function`, atau `pickle`. `base64` hanya untuk screenshot JPEG dari Chrome |
| Karakter tersembunyi (zero-width, bidi) | Tidak ada |
| File biner | `three.module.js` r170 dan addon-nya (MIT, ada lisensinya), font Inter, Caladea, FreeMono, gambar contoh |

Pemindaian ini statis, jadi bukan jaminan mutlak. Kode yang dipelajari sudah dibaca langsung.

## Lisensi

README hanya menyebut kode, cerita, gambar, dan suaranya "bebas dipakai di video kamu". Itu izin memakai hasilnya, bukan lisensi
perangkat lunak untuk menyalin kodenya ke aplikasi yang dibagikan. Jadi **tidak ada kode yang disalin**. Tekniknya ditulis ulang
sendiri di atas mesin yang sudah ada.

## Yang sebenarnya ada di paket

- **Bukan sistem kamera otomatis.** Kamera setiap shot ditulis tangan di `src/shots.js` tiap video
  (`cam.position.copy(lerpV(a, b, eio(lt / d)))`). Tidak ada pemilih kamera, jenis shot, atau penghindar tabrakan lensa.
- **Mesin render 3D** (`core/engine.js`): tone ACES, bayangan lembut, cahaya lingkungan, depth of field, bloom, vignette, grain.
- **Pahat SDF** (`core/sdf.js`): bentuk tanah liat dari primitif lalu mesh surface nets.
- **Set** (`core/sets.js`): dapur, panggung sinar-X dengan material kaca fresnel, pembuluh darah.
- **Overlay 2D** (`core/look2d.js`): label dengan garis penunjuk, pill, peringatan.
- **Waktu** (`core/timing.js`): `cut(i)` dan `Wd('kata', baris)` dari waktu kata Whisper.
- Gaya 2D (Inside Out, Stick Story, Paper Atlas) memakai Canvas 2D biasa.

## Kecocokan dengan Bang Story

| Kemampuan | Status | Alasan |
|---|---|---|
| Material kaca sinar-X (fresnel) | Diadaptasi | Ditulis ulang di `renderer/src/cartoon/cinematic.ts`, ditambah clipping supaya bisa menampilkan separuh yang terpotong |
| Label + garis penunjuk | Diadaptasi | `drawCallouts` di `cinematic.ts`, digambar sesudah motion blur supaya teks tajam |
| Sinkron shot ke kata | Sudah ada | `animationCues` + `narrationCues`, dengan tanda `estimated` atau `caption-words` |
| Tone, bloom, DOF, grain | Sudah ada | Mesin kartun memakai `postprocessing` (Bloom, LensBlur, Grade). Tidak dibuat mesin kedua |
| Kamera tulis tangan per shot | Diganti | Model tidak menulis kode untuk mesin ini. Kamera dipilih dari kosakata (framing, gerak, tampilan) dan aturan narasi |
| Pahat SDF + surface nets | Tidak dipakai | Hasilnya geometri baru per prop. Gaya kartun bergaris tinta memakai bagian kotak/silinder dari `KITS`, dan SDF berat dibangun per frame |
| Dapur, manusia SDF, pembuluh darah | Tidak dipakai | Khusus gaya Deep Dive. Penggunaan `Math.random()` di `vessel()` juga membuat build tidak deterministik |
| Kokoro, Whisper Python, numpy | Tidak dipakai | Aplikasi sudah memakai Gemini/ElevenLabs dan whisper.cpp. Python tidak bisa dianggap ada di komputer pengguna |
| Chrome headless + DevTools | Tidak dipakai | Aplikasi merender di jendela Electron tersembunyi, tanpa Chrome terpisah |

## Yang dibangun dari audit ini

Lihat [keputusan-teknis.md](../keputusan-teknis.md#sistem-kamera-sinematik-3d-kosakata-bukan-koordinat).
