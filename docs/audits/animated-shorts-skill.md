# Audit: animated-shorts-skill (paket motion-graphics-by-nalarka)

Diperiksa 8 November 2026, dari folder `motion-graphics-by-nalarka/animated-shorts-skill/` beserta `SETUP_PROMPT (2).txt`.
Isinya Remotion + three.js, suara Kokoro, dan musik dari kode, untuk Shorts kartun gaya Ricks Clips. Paket ini versi lebih baru
dari keluarga yang sama dengan [claude-animated-shorts](claude-animated-shorts.md). **Tidak ada skrip yang dijalankan**, dan
`npm install` dari `SETUP_PROMPT` tidak dijalankan.

## Hasil keamanan

Tidak ditemukan pencurian data, pengambilan kunci API, atau kode tersamar.

| Yang diperiksa | Temuan |
|---|---|
| Kode jaringan (`fetch`, `http`, soket, `requests`, `curl`) | Tidak ada di kode sendiri. Satu-satunya unduhan adalah model suara Kokoro dari Hugging Face oleh `kokoro-js` saat `voice.mjs` dijalankan |
| Baca kunci/rahasia (`process.env`, token, cookie, `.ssh`, folder pengguna) | Tidak ada |
| Menjalankan program | `stills.mjs` memanggil `npx remotion` dan `measure.py` memanggil `ffmpeg`/`ffprobe`, keduanya dengan argumen tetap |
| Kode tersamar (`eval`, `Function`, base64, `atob`) | Tidak ada |
| Karakter tersembunyi (zero-width, bidi) di `.md`/kode | Tidak ada |
| `package.json` | Tanpa skrip `postinstall`/`preinstall`. Versi dikunci, kecuali `@remotion/google-fonts` (`^`) |
| `package-lock.json` | 405 paket, semuanya dari `registry.npmjs.org`. Paket dengan skrip pasang hanya `esbuild`, `onnxruntime-node`, `protobufjs`, `sharp` (paket umum yang memang membangun file native) |
| File biner | Hanya 4 WAV contoh di `public/` |

Pemeriksaan ini statis, jadi bukan jaminan mutlak. Kode yang dipelajari sudah dibaca langsung.

## Lisensi

Paket ini **tidak menyertakan file lisensi**, jadi kodenya tidak disalin ke aplikasi. Yang diambil hanya angka hasil ukur dan
aturan gaya, yaitu fakta tentang video lain, lalu ditulis ulang.

## Yang dipakai

- **Musik dari kode**: idenya dipakai, ditulis ulang sendiri di `src/main/services/musicSynth.ts` dengan empat suasana
  (`shared/musicMoods.ts`). Karplus-Strong adalah algoritma umum dari 1983.
- **Pengukuran 20 video** (`styles/ricks-clips.md`): transisi didominasi dissolve, 4 sampai 7 detik pertama berupa satu gerak
  kamera, pivot "You see," dan pola tenses. Semuanya masuk ke aturan rencana di `main/cartoon.ts` dan `shared/cartoon.ts`.
  Tokoh hampir selalu bertopi atau berambut khas, dan ini masuk ke `CARTOON_CLASSIC_RULES`.

## Yang sengaja tidak diambil

- **Remotion**: alasannya sama dengan audit sebelumnya (lisensi komersial, ukuran). Mesin kartun aplikasi sudah lebih lengkap.
- **Kokoro (`voice.mjs`)**: suaranya hanya bahasa Inggris, butuh `onnxruntime-node` native, dan mengunduh model sekitar 90 MB.
  Pencocokan waktu kata DTW-nya juga sudah digantikan Whisper.
- **`measure.py`**: butuh Python, numpy, dan Pillow, yang tidak bisa dianggap ada di komputer pengguna.
- **Unduh video channel lain dengan yt-dlp**: hanya untuk studi di komputer sendiri dan tidak cocok dibundel.
- **Tinta hanya pada tokoh dan prop (tanpa garis di dunia)**: terukur di 16 dari 18 video, tetapi mengubah tampilan semua proyek
  kartun, jadi dicatat di [masalah-diketahui.md](../masalah-diketahui.md) sebagai ide.
