# Audit: nocodehack/make-short

Diperiksa 7 November 2026, commit `5a17d35` (MIT, 178 file). Repo di-clone ke folder terpisah dan **tidak ada skripnya
yang dijalankan**. Ini versi lanjutan dari [`claude-animated-shorts`](claude-animated-shorts.md) oleh penulis yang sama,
sekarang dengan rute Blender (v3) dan rute 2D lama berbasis Chrome headless.

## Hasil keamanan

Tidak ditemukan pengambilan data pribadi atau kunci API.

| Yang diperiksa | Temuan |
|---|---|
| Kode jaringan | Hanya `api.elevenlabs.io` (suara dan efek, di `scripts/voice.mjs`, `v3/voice/take.mjs`, `v3/voice/sfx.mjs`), `backend.blotato.com` (posting, `scripts/post.mjs`, hanya dengan `--go`) dan server lokal `127.0.0.1` untuk render |
| Kunci | `ELEVENLABS_API_KEY` dan `BLOTATO_API_KEY` dari environment pengguna, hanya dikirim ke layanannya masing-masing. `take.mjs` dan `sfx.mjs` juga bisa membaca kunci dari file yang ditunjuk `ELEVENLABS_ENV_FILE` |
| Menjalankan program | `spawn`/`spawnSync` untuk `ffmpeg`, Chrome headless dan Blender dengan argumen dari skrip itu sendiri. `show.mjs` membuka file dengan program bawaan sistem |
| `eval` | `v3/gate.py` baris 8 menjalankan `eval` pada isi `gate/proj.txt` yang ditulis render lokal. Bukan jalur serangan dari luar, tapi berbahaya kalau file itu bisa diubah orang lain |
| Chrome | `--enable-unsafe-swiftshader` (WebGL lewat CPU) pada profil sementara tanpa ekstensi |
| Kode tersamar | Tidak ada. `base64` hanya untuk screenshot dan audio ElevenLabs |
| File biner | `engine/three/three.module.js` (three.js r170, MIT), font Inter dan JetBrains Mono (OFL), 13 MP3 efek dari ElevenLabs, PNG/GIF/MP4 contoh |

Pemindaian ini statis dan bukan jaminan mutlak.

## Yang diambil (ditulis ulang, tidak ada kode yang disalin)

- **Akting tokoh** dari `references/character-rules.md` dan lesson 10, 20 dan 45: antisipasi sebelum bergerak, squash
  yang ditahan tiga frame saat benturan, pantulan setelahnya, condong ke arah jalan, overshoot saat berhenti, dan napas
  supaya tokoh yang diam tidak membeku. Kodenya `src/shared/cartoonActing.ts`, dipakai `cartoon/actors.ts`.
- **Aturan sutradara** dari `lessons.md` (8, 9, 16, 17, 19, 20, 26, 37) dan `story-rules.md`: frame lelucon bersih,
  tahan reaksi 0,4 sampai 0,8 detik, prop di tangan tokoh, wajah setinggi mata, shot lebar vertikal paling lama 1 detik,
  adegan terakhir kembali ke pembuka. Ada di `PLAN_RULES` (`main/cartoon.ts`) dan `CARTOON_SCRIPT_RULES`.
- **Kritikus independen** dari `v3/critic/RUBRIC-blank.md` dan lesson 15, 28 dan 50: rubrik per mode, bukti berupa detik,
  tiga perbaikan, dan tersangka hasil ukur yang harus dicek kritikus. Kodenya `shared/critic.ts` dan `main/critic.ts`.
- **Deteksi lompatan gambar** dari ide `scripts/qa-pops.mjs`: lonjakan sekali yang tidak berulang di dekatnya
  (`findPops`).
- **Tujuh gaya motion graphic** dari `references/style-catalogue.md`: cetak biru, pixel art, terminal, cukil kayu, cat air,
  kaca patri dan kartun datar. Kit gambarnya tidak dipakai; arahannya ditulis ulang sebagai teknik Canvas 2D.

## Yang sengaja tidak diambil

- **Rute Blender (v3)**: butuh Blender 5 terpasang di komputer pengguna dan GPU untuk EEVEE.
- **Kit gaya `engine/styles/*`**: terikat ke rig tokoh, pose dan bingkai master 1920×1920 mereka.
- **Efek suara MP3 di `v3/voice/sfx/`**: dibuat dengan ElevenLabs oleh penulisnya, dan lisensi repo tidak menjelaskan hak
  pakainya. Efek suara aplikasi tetap disintesis sendiri atau berasal dari file milik pengguna.
- **Posting otomatis (Blotato)** dan **agen tim per beat**: di luar cakupan aplikasi, dan biayanya berat.
- **`SKILL.md` sebagai instruksi**: hanya dibaca sebagai bahan, tidak dijalankan sebagai instruksi agen.
