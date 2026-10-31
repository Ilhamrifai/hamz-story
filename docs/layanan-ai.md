# Layanan AI dan kunci API

Semua panggilan ke layanan luar dilakukan di **proses utama** (`src/main/services/`). Renderer tidak pernah
memegang kunci API.

## Kunci API (BYOK)

Pengguna memasukkan kuncinya sendiri di **Pengaturan › Layanan AI dan kunci**.

- Disimpan di tabel `secrets` setelah dienkripsi dengan Electron `safeStorage`. Di Windows ini memakai DPAPI,
  terikat ke akun Windows pengguna, jadi salinan `studio.db` di komputer lain tidak bisa membuka kuncinya.
- Kunci kriptonya dibuat saat startup (`warmUpEncryption`) supaya tidak hilang kalau aplikasi ditutup paksa tepat
  setelah menyimpan kunci pertama.
- `requireSecret(provider)` melempar error berbahasa Indonesia kalau kunci belum ada.
- Kalau enkripsi tidak tersedia, `setSecret` menolak menyimpan; kunci tidak pernah disimpan atau dibaca sebagai
  teks biasa.
- Kunci tersimpan tidak bisa dibaca utuh dari renderer: Pengaturan hanya menampilkan versi tersamar (`preview`).
  Sengaja tidak ada IPC untuk mengambil kunci lengkap, supaya orang yang memakai komputer yang sedang tidak terkunci
  tidak bisa melihatnya.
- Kunci endpoint custom hanya dikirim lewat `https://`, atau `http://` ke komputer ini sendiri (`sendsKeySafely`).
- **Jangan pernah** menulis kunci ke log, pesan error, file, URL, atau mengirimnya ke layanan lain.
- Mengganti kunci Higgsfield menghapus cache estimasi kredit (`forgetEstimates`).

| Penyedia (`ApiProvider`) | Dipakai untuk |
|---|---|
| `higgsfield` | gambar, lembar karakter, video |
| `gemini` | LLM (naskah/visual), dan Gemini TTS selama `gemini-tts` kosong |
| `gemini-tts` | opsional: kunci Gemini khusus suara narator (kuota/akun terpisah). `keyFor('tts')` di `services/gemini.ts` memakainya, kalau kosong jatuh ke `gemini`; `geminiTtsKey` di `renderer/src/lib/keys.ts` mencerminkan aturan yang sama untuk status di UI |
| `elevenlabs` | TTS |
| `openai-image` | opsional: kunci endpoint gambar OpenAI-compatible (`settings.imageBaseUrl`, model `settings.imageApiModel`), dipakai kalau `settings.imageProvider = 'openai'`. Seperti `custom`, dianggap terpasang dari URL-nya; kuncinya boleh kosong untuk server lokal (9router) |
| `openrouter`, `groq`, `custom` | LLM lewat API kompatibel OpenAI |

## LLM (`services/llm.ts`, `services/gemini.ts`)

- `generateJson({ system, prompt, schema, name })` memanggil penyedia aktif (`settings.llmProvider` +
  `llmModels[provider]`).
  - Gemini: `@google/genai` dengan `responseJsonSchema` (dan cadangan: skema ditulis di system instruction).
  - Lainnya: `/chat/completions`, dicoba berurutan `json_schema` (strict) → `json_object` → teks biasa, lalu JSON
    diambil dari teks (`extractJson`) untuk model yang tidak mendukung structured output.
- `listModels(source)`: daftar model live dari penyedia, dicache di tabel `cache` dan disegarkan saat basi.
- `searchGrounded(model, prompt)` (`gemini.ts`): teks biasa dengan alat `googleSearch`, untuk *Cari sumber* di langkah
  Ide (`research.ts`). Selalu memakai kunci Gemini, apa pun penyusun cerita yang aktif. Halaman sumber diambil dari
  metadata grounding, tidak pernah dari teks jawaban. Pencarian Google bisa dikenai biaya di luar kuota gratis Gemini.
  Kunci tier gratis tidak dapat jatah pencarian di model Gemini 3 (Google menjawab 429, kadang tanpa nama kuotanya).
  Saat 429, `searchRefusal` membaca nama kuota dan batasnya kalau ada. Kalau tidak ada, ia mengirim satu panggilan
  biasa tanpa pencarian untuk membedakan "tier tanpa jatah pencarian" dari "kuota kunci habis". Pesan lengkap Google
  dicetak ke konsol main (`[search]`). Model Gemini 2.5 tidak bisa dijadikan cadangan: sudah ditutup untuk pengguna
  baru (404).
  Cadangannya Wikipedia API (`*.wikipedia.org/w/api.php`, tanpa kunci).
- **Menambah penyedia LLM baru** yang kompatibel OpenAI: tambahkan ke `LlmProvider` dan `ApiProvider`
  (`types.ts`), `LLM_PROVIDERS` (`shared/models.ts`), konfigurasi base URL di `llm.ts`, dan `DEFAULT_SETTINGS.llmModels`.

### ChatGPT (9router) sebagai penyusun cerita

`LlmProvider = 'router'` memakai alamat (`settings.imageBaseUrl`) dan kunci (`openai-image`) yang sama dengan gambar
ChatGPT, jadi 9router cukup diatur sekali di Gambar dan video. Tidak punya kunci sendiri: status di UI diambil dari
`openai-image` (`llmKeyOf`). Selebihnya sama seperti endpoint custom (`/chat/completions`, mode JSON bertingkat).

## TTS

| Penyedia | File | Catatan |
|---|---|---|
| Gemini TTS | `services/gemini.ts` | PCM 24 kHz → WAV; daftar suara dari Voice Library (`listVoices`, cache 24 jam) dengan cadangan statis di `shared/models.ts`; contoh suara bawaan di `renderer/src/assets/voices` |
| ElevenLabs | `services/elevenlabs.ts` | memakai endpoint with-timestamps untuk waktu per kata; tag `<...>` diubah ke `[tag]` untuk model v3, atau ke `<break>` untuk model lama (`toElevenLabsText`) |

Narasi selalu dibuat satu rekaman utuh lalu dipotong. Lihat [alur-produksi.md](alur-produksi.md#4-narasi-srcmainnarrationts).

## Higgsfield (`services/higgsfield.ts`, `shared/higgsfield.ts`)

- Base URL `https://api.higgsfield.ai`, header `Authorization: Key <kunci>`.
- Alur: `submit(endpoint, body)` → polling `getStatus` → unduh hasil. `uploadFile` mengunggah gambar referensi
  (lembar karakter, gambar klip untuk video).
- `estimate(endpoint, body)` memanggil `/estimate/<endpoint>` → `{ credits, usd }`, dicache 24 jam di tabel `cache`.
- Pesan error dibuat ramah (`friendly`): kunci salah, kredit habis, terlalu banyak proses, model tidak tersedia.
- Untuk pengembangan, `STUDIO_HF_BASE` bisa diarahkan ke server tiruan (mock) supaya UI bisa diuji tanpa kredit.

### Katalog model (`src/shared/higgsfield-catalog.json`)

48 model (gambar dan video). Satu entri:

```json
{
  "id": "kling-video/v3.0/std/image-to-video",
  "name": "Kling 3.0 · Standard · Image to video",
  "family": "Kling",
  "kind": "video",
  "input": { "field": "image_url", "mode": "first-frame", "max": 1 },
  "required": ["image_url"],
  "props": { "prompt": { "type": "string" }, "duration": { "type": "integer", "minimum": 3, "maximum": 15 }, "sound": { "enum": ["on", "off"] } },
  "durations": { "min": 3, "max": 15 },
  "tags": ["Kling"]
}
```

- `input.field`/`mode`/`max`: tempat gambar referensi atau frame pertama dikirim, dan berapa banyak.
- `props`: skema parameter dari dokumentasi Higgsfield. `imageBody`/`videoBody` di `shared/higgsfield.ts`
  mengisinya secara umum: rasio, resolusi, kualitas, durasi, mematikan `enhance_prompt`, `prompt_extend`, dan audio.
- `durations`: rentang (`min`/`max`) atau daftar (`values`) durasi video.
- **Menambah model**: tambahkan entri baru dengan format yang sama dari dokumentasi API Higgsfield
  (`https://docs.higgsfield.ai/docs/llms.txt`), lalu pastikan `imageBody`/`videoBody` tidak melempar error
  "butuh <field>" (`checkRequired`). Ikon keluarga model diatur di `components/ModelLogo.tsx`.
- Model bawaan: `DEFAULT_IMAGE_MODEL` dan `DEFAULT_VIDEO_MODEL` di `shared/higgsfield.ts`.

## Gambar lewat ChatGPT / OpenAI (`services/openaiImage.ts`)

Pilihan kedua untuk **gambar klip dan lembar karakter** (Pengaturan › Gambar dan video). Video AI tetap
Higgsfield. Cocok untuk 9router (`http://localhost:20128/v1`, model misalnya `cx/gpt-image-2` lewat akun
ChatGPT/Codex) maupun API resmi OpenAI (`https://api.openai.com/v1`).

- `POST {base}/images/generations` dengan `{ model, prompt, n: 1, size }`. Ukuran: 16:9 → `1536x1024`,
  9:16 → `1024x1536` (ukuran GPT Image). Kalau model menolak ukurannya (400 yang menyebut size), dikirim ulang
  tanpa `size`. Pratinjau dan ekspor memotong gambar secara *cover*, jadi rasio 3:2 tetap aman.
- Balasan dibaca dari JSON OpenAI (`data[0].b64_json` atau `url`), byte gambar langsung, atau aliran SSE
  (jalur Codex di 9router). `response_format` sengaja tidak dikirim, karena model GPT Image menolaknya.
- Daftar model: `GET {base}/models/image` (9router), kalau tidak ada `GET {base}/models` yang disaring ke
  model gambar. Model juga bisa diketik manual. Tes kunci = mengambil daftar model (tanpa biaya).
- Lembar karakter sebagai referensi, sama seperti Higgsfield: kemampuan model dibaca dari
  `GET {base}/models/info?id=…` (khusus 9router): `multiImage` → maks. 4 referensi, `edit` → 1, selain itu 0
  (`referenceLimit`). Kalau > 0, `generateMissingImages` membuat lembar karakter dulu, dan gambar klip menunggu
  lembarnya (`collectSheets`, dipakai bersama jalur Higgsfield) lalu mengirimnya sebagai data URL di
  `images: [...]`. 9router meneruskannya ke ChatGPT sebagai `input_image` bernama image1, image2, … sesuai urutan
  nama di prompt (`clipPrompt` dengan `refNames`). Endpoint tanpa `/models/info` (API resmi OpenAI) tidak pernah
  menerima `images`, karena `/images/generations` di sana menolak field yang tidak dikenal.
- Job memakai antrean `image` (maksimal 2 sekaligus), karena sering berakhir di satu akun ChatGPT pribadi.
  Job yang terputus karena aplikasi ditutup ditandai gagal (tidak bisa dilanjutkan seperti Higgsfield).
- Aturan kunci sama dengan endpoint custom: hanya dikirim lewat `https://` atau ke `localhost` (`sendsKeySafely`
  di `services/http.ts`).

## Gambar dan video lewat Google Flow (`services/gflow.ts`, `shared/gflow.ts`)

Penghubung bawaan sekarang **Google Flow Skill** dari DiegoLopez0208, commit
`9fc3ccdba58326845ceb608c030e8df93d67e1dc`. Salinan runtime Python sudah diaudit dan diperketat di
`resources/flow-skill/`; lihat [laporan audit](audits/google-flow-skill.md) untuk seluruh temuan dan batasnya.
`services/flowSkill.ts` memverifikasi hash runtime sebelum memanggil bridge JSON tanpa shell. Pemasangan
lewat **Siapkan runtime** membuat venv privat dan memakai wheel PyPI dengan versi/hash tetap; membutuhkan
Python 3.10–3.14 x64 dan Chrome. Tidak memakai installer atau paket npm upstream.

Pengaturan `gflowBackend` memilih `flow-skill` atau `gflow-cli` lama. `gflowProfile` adalah nama profil lokal
terpisah (contoh `utama`, `akun-2`), `gflowResolution` memilih 360p/720p, `gflowMaxCredits` membatasi harga
yang boleh dikirim per generasi, dan `gflowPython` opsional memilih executable Python tepercaya. Harga yang tak
terbaca atau melampaui batas menghentikan generasi. Pada backend browser, seluruh Veo memakai 8 detik; Omni dan backend CLI lama memakai durasi dari
`shared/gflow.ts`. Hasil MP4 divalidasi lewat FFmpeg sebelum dimasukkan ke aset. Tidak ada generasi ulang
otomatis; ketika timeout, periksa hasil di Flow sebelum mencoba lagi. Login dan generasi memakai profil Chrome
khusus, tanpa cookie JSON tambahan atau rekaman browser. IPC tambahan `gflow:install` memasang dependensi.

Gambar (`imageProvider = 'gflow'`) selalu memakai Flow Skill: Nano Banana 2.1/Pro/2 Lite dipilih lewat
`gflowImageModel`. Prompt klip, gambar lanjutan, thumbnail dan lembar karakter memakai alur yang sama dengan
OpenAI, dengan maksimal tiga referensi lokal yang diunggah langsung ke Google. Tidak memakai API key
Higgsfield/OpenAI. Gambar dan video berbagi antrean `gflow` satu job; jenis file dan ukurannya divalidasi
sebelum menjadi aset. Batas kredit dan larangan submit ulang juga berlaku untuk gambar.

Jika akun membuka panel agen, bridge menutup panel dan mematikan tombol **Agente** sebelum mengatur generasi
langsung. Composer agen yang masih aktif ditolak sebelum unggahan atau pengetikan prompt. Model harus cocok
persis dengan pilihan; model yang hilang tidak diganti otomatis. Durasi/resolusi tetap diperiksa dari ringkasan
composer bila radionya tidak tersedia (misalnya Veo Lite 8 detik). Pemeriksaan harga membuka kembali popover
pengaturan bila perlu, membaca satu harga yang terlihat, lalu menutupnya tanpa mengirim generasi.

Bagian di bawah menjelaskan penghubung **gflow-cli lama**, yang tetap tersedia sebagai pilihan kompatibilitas:

Pilihan kedua untuk video AI (Pengaturan › Gambar dan video › Video AI, `settings.videoProvider = 'gflow'`).
Bang Story menjalankan [gflow-cli](https://github.com/ffroliva/gflow-cli) (MIT, dipasang pengguna lewat
`py -m pip install gflow-cli` + `py -m playwright install chromium`), yang mengendalikan Chrome berisi login Google
pengguna dan memakai kredit Flow dari langganan Google AI-nya.

- Tidak ada kunci, kata sandi, atau cookie Google yang masuk ke Bang Story. Login dilakukan pengguna sendiri lewat
  tombol **Login Google** (`gflow auth login --browser chrome` di jendela konsol terpisah).
- `findGflow()`: path di `settings.gflowPath`, lalu `PATH`, lalu folder `Scripts` tiap instalasi Python dari
  python.org (sering tidak masuk `PATH`).
- Video: `gflow video i2v --initial-frame <gambar klip> "<prompt>" --model <gflowModel> --aspect 16:9|9:16
  --duration 4|6|8 --count 1 -o <file> --json`. Prompt sama dengan Higgsfield (`videoPromptFor` + `NO_MUSIC`),
  durasi = panjang Veo terpendek yang menutup klip (`gflowDuration`). Hasil JSON `status: "ok"` + `local_path`;
  gagal berupa `error` (RFC 9457) dan kode keluar (3 = belum login, 39 = tidak punya akses Flow), yang diubah jadi
  pesan berbahasa Indonesia di `failure()`.
- Status (`gflow:status`) memakai `gflow credits user --json`: hanya membaca, tidak memakai kredit.
- Antrean `gflow` hanya 1 job sekaligus: Flow berjalan di satu jendela Chrome dan akun Google yang sama. Job yang
  terputus karena aplikasi ditutup ditandai gagal.
- Uji tanpa akun: arahkan `gflowPath` ke `gflow.exe` tiruan yang mencetak JSON di atas dan menyalin mp4 ke `-o`
  (`execFile` tidak bisa menjalankan `.cmd`, jadi tiruannya harus `.exe`, misalnya dikompilasi dengan `csc.exe`).
- Ini mengotomatiskan situs Google, bukan API resmi: bisa melanggar ketentuan Google dan berhenti bekerja kalau
  situsnya berubah. Pengaturan menampilkan peringatan itu dan menyarankan akun Google terpisah.

## Real-ESRGAN lokal (`src/main/upscaler.ts`)

- Paket resmi `realesrgan-ncnn-vulkan-20220424-windows.zip` dari rilis Real-ESRGAN v0.2.5.0 di GitHub (±45 MB,
  SHA-256 dicek), diunduh di Pengaturan (bisa dilanjutkan), diekstrak ke `<data>/tools/realesrgan`. Jalan di GPU
  apa pun lewat Vulkan, tanpa internet dan tanpa biaya. Detail pemakaian saat ekspor: `editor-dan-ekspor.md`.

## Whisper lokal (`src/main/whisper.ts`)

- Biner: `resources/whisper/whisper-cli.exe` + DLL (whisper.cpp, lisensi MIT). Saat ini hanya untuk Windows.
- Model: `ggml-small.bin` dari Hugging Face (`ggerganov/whisper.cpp`), diunduh di Pengaturan, bisa dijeda dan
  dilanjutkan (HTTP Range), lalu dicek SHA-256. Untuk pengembangan, `STUDIO_WHISPER_URL` bisa menunjuk salinan lokal.
- Dijalankan di antrean `whisper` (satu per satu). Detail argumennya di [alur-produksi.md](alur-produksi.md#5-caption-akurat-whisper-lokal).

## YouTube (halaman About)

Video tutorial diputar lewat iframe `https://www.youtube.com/embed/<id>`. Sejak 2025 YouTube mewajibkan pemutar
embed mengirim identitas lewat header HTTP Referer (tanpa itu: Error 153). Aplikasi yang memuat halaman dari
`file://` tidak mengirim Referer, jadi `identifyToYouTube()` (`src/main/index.ts`) menambahkan
`Referer: https://id.bangtutorial.bangstory/` (ID aplikasi) hanya untuk permintaan embed. Iframe tanpa
autoplay, supaya putaran dari pengguna terhitung sebagai view.

## Membuka tautan

`app:openExternal` hanya menerima URL `https://` dan membukanya di browser bawaan. Pakai ini untuk semua tautan
ke luar (dokumentasi penyedia, channel YouTube, Suno, dan lainnya).
