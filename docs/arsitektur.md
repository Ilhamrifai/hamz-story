# Arsitektur

## Teknologi

| Bagian | Teknologi |
|---|---|
| Aplikasi desktop | Electron 44 (Chromium + Node.js) |
| Build | electron-vite 5, Vite 7 |
| Tampilan | React 19, Tailwind CSS v4 (token di `@theme`), Zustand untuk state |
| Bahasa | TypeScript strict |
| Database | SQLite lewat better-sqlite3 |
| Video/audio | FFmpeg (`ffmpeg-static`), libass untuk caption |
| Pengenal suara | whisper.cpp (`resources/whisper/whisper-cli.exe`) + model Whisper Small |
| AI | Gemini (`@google/genai`), API OpenAI-compatible (OpenRouter, Groq, custom), ElevenLabs, Higgsfield |

## Tiga proses

```
┌──────────────── proses utama (Node, src/main) ────────────────┐
│ database, file proyek, kunci API, panggilan AI, FFmpeg, Whisper │
│ ipc.ts ◄── invoke ── preload ── window.api ── renderer          │
│ events.ts ──► webContents.send ──► window.api.on.* ──► store    │
└────────────────────────────────────────────────────────────────┘
┌─ preload (src/preload) ─┐   ┌─ renderer (src/renderer, React) ─┐
│ contextBridge: window.api│   │ halaman, editor, pratinjau        │
└──────────────────────────┘   └───────────────────────────────────┘
```

- **Renderer** tidak punya akses Node. Semua yang menyentuh disk, jaringan berkunci, atau FFmpeg lewat
  `window.api` (tipe lengkapnya di `src/shared/api.ts`).
- **Preload** hanya meneruskan panggilan: `call('kanal')` → `ipcRenderer.invoke`. Event dari main diterima lewat
  `listen('event:...')`.
- **Main** mendaftarkan handler di `src/main/ipc.ts`. Handler melempar `Error` dengan pesan berbahasa Indonesia
  yang langsung ditampilkan sebagai toast di renderer.

Jendela dibuat dengan `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`.

## IPC (ringkasan)

| Kelompok | Kanal | Fungsi |
|---|---|---|
| `projects:*` | list, create, get, save, remove, duplicate | proyek dan snapshot |
| `story:*` | script, visuals, musicPrompt | LLM: naskah, rencana visual, prompt musik |
| `generate:*` | clipImage, clipVideo, clipTts, characterSheet, missingImages, missingVideos, missingTts, narration, syncCaptions, cancel, estimate | job AI dan estimasi kredit |
| `clips:*` | split, detachVoice | edit timeline yang menyentuh file |
| `assets:*` | setActive, setWords, pickMusic, pickImage | aset klip, caption, musik, logo |
| `settings:*` | get, set, keys, setKey, setCustom, clearKey, testKey, voices | pengaturan dan kunci API |
| `models:list` | | daftar model live dari penyedia (dicache) |
| `export:*` | start, defaultFolder, pickFolder, reveal | ekspor MP4 |
| `whisper:*` | status, download, cancel, remove, openFolder | model Whisper lokal |
| `clipper:*` | pickSource, importUrl, transcribe, transcript, findMoments, translate, track, suggestLayout, sounds, suggestSounds, suggestZooms, loudness, render, upload, reveal, ytdlpStatus, installYtdlp | proyek Clipper (lihat [clipper.md](clipper.md)) |
| `uploadPost:profiles` | | profil akun Upload-Post dan jejaring yang terhubung |
| `app:*` | openExternal (hanya https), copyText, version | utilitas |

Event dari main ke renderer (`src/main/events.ts`): `event:job`, `event:clip` (patch kolom klip),
`event:character`, `event:asset`, `event:whisper`. `App.tsx` meneruskannya ke store.

## Antrean job

`src/main/jobs.ts` menjalankan pekerjaan panjang sebagai **job** yang tersimpan di tabel `jobs` dan dikirim ke
renderer lewat `event:job` (progres, pesan, error).

| Antrean | Batas paralel | Dipakai untuk |
|---|---|---|
| `higgsfield` | 3 | gambar, lembar karakter, video |
| `tts` | 2 | narasi, TTS per klip |
| `whisper` | 1 | sinkron caption (Whisper memakai banyak core CPU), impor dan transkripsi Clipper |
| `export` | 1 | ekspor MP4, render klip Clipper |
| `upload` | 2 | unggah klip Clipper lewat Upload-Post |

Setiap job punya `AbortController` sehingga bisa dibatalkan (`generate:cancel`). Saat aplikasi dibuka lagi,
`resumeJobs()` melanjutkan permintaan Higgsfield yang sudah terkirim; job lain yang terputus ditandai gagal.

## Penyimpanan

Di Windows, database ide cerita/proyek, aset, preset, model, dan file sementara disimpan di `F:\Bang Story`.
Data lama dari `D:\Bang Story` (atau folder profil bila database D: tidak ada) disalin otomatis setelah aplikasi
memegang single-instance lock. Salinan lama tetap tersedia; folder tujuan diterbitkan setelah penyalinan selesai.
Profil Chromium dan `Local State` tetap di `%APPDATA%\Bang Story` agar kunci API terenkripsi tetap terbaca.
Drive F: harus tersedia dan bisa ditulis; aplikasi tidak beralih diam-diam ke drive lain.
Tujuan ekspor bawaan adalah `F:\Bang Story\exports`; pilihan folder khusus tetap mengikuti Pengaturan.
Di OS lain atau saat pengujian dengan `STUDIO_USER_DATA`, data mengikuti folder data aplikasi.

```
F:\Bang Story\
  studio.db                 SQLite: proyek, klip, pemeran, aset, job, pengaturan, kunci terenkripsi, cache
  projects\<id-proyek>\
    images\  videos\  audio\  music\  overlays\     file hasil generate dan unggahan
    clipper\                                        proyek Clipper: video sumber, transkripnya, dan klip di out\
  models\whisper\ggml-small.bin                     model Whisper (diunduh dari Pengaturan)
  models\face-yunet.onnx                            model wajah Clipper (diunduh saat pertama dipakai)
  tools\yt-dlp\                                     yt-dlp untuk Clipper (dipasang pengguna dari halaman Clipper)
  style-refs\<id-gaya>\                             gambar contoh gaya (berlaku untuk semua proyek)
  tmp\                                              file sementara render/Whisper (dihapus setelah selesai)
  exports\                                          tujuan MP4 dan paket upload bawaan
```

- Nama folder proyek dan file berupa ID acak; judul hanya ada di database.
- Path aset disimpan **relatif** terhadap folder proyek (`assets.local_path`), sehingga proyek bisa disalin utuh.
- Menghapus proyek menghapus foldernya.
- Folder data lama `Studio Cerita` dipindahkan otomatis ke `Bang Story` saat pertama dibuka (`useDataFolder`).

### Protokol `studio://`

Renderer tidak memuat file lewat `file://`. Aset dan font disajikan oleh protokol khusus (`src/main/protocol.ts`)
dengan dukungan HTTP Range (supaya audio dan video bisa di-seek):

- `studio://asset/<id-proyek>/<path-relatif>`, dibuat oleh `assetUrl()` di `paths.ts`
- `studio://fonts/<file>.ttf`, font caption untuk `@font-face` di `styles.css`

## Simpan otomatis

Renderer menyimpan perubahan proyek sebagai **snapshot** (`projects:save` → `saveSnapshot` di `repo.ts`):
proyek, pemeran, dan klip. Penyimpanan berjalan 1,2 detik setelah perubahan terakhir, atau langsung dengan Ctrl+S
atau `flush()`.

Kolom aset klip (`image_asset_id`, `video_asset_id`, `audio_asset_id`) **tidak** ikut snapshot. Kolom itu milik
proses utama (hasil job, `setActive`, `split`) dan diubah dengan `patchClip` + `emit.clip`. Panggil `flush()`
sebelum IPC yang membaca klip dari database (generate, split, ekspor), supaya main melihat versi terbaru.

## Keamanan

- **CSP** di `src/renderer/index.html`: skrip hanya dari aplikasi sendiri; gambar/media dari `studio:`, `blob:`,
  `https:`; iframe hanya `https://www.youtube.com` (video tutorial di halaman About).
- **Navigasi** jendela utama ke luar aplikasi diblok (`will-navigate`); `window.open` dibuka di browser bawaan
  hanya untuk URL https (`setWindowOpenHandler` → `shell.openExternal`).
- **Kunci API** dienkripsi dengan Electron `safeStorage` (DPAPI di Windows, terikat akun pengguna) di tabel
  `secrets`. Lihat [layanan-ai.md](layanan-ai.md#kunci-api-byok).
- **YouTube embed**: permintaan ke `https://www.youtube.com/embed/*` diberi header Referer berisi ID aplikasi
  (`identifyToYouTube` di `index.ts`); tanpa itu YouTube menolak dengan Error 153.

## Switch Chromium

Di `src/main/index.ts`:

- `disable-direct-composition-video-overlays`: video tidak diserahkan ke overlay hardware Windows, yang
  membulatkan posisi ke piksel bulat dan membuat gerak kamera di atas video bergetar di pratinjau.
- Dev harness (`prepareHarness`) menambah switch supaya jendela uji tetap menggambar walau tertutup jendela lain.
