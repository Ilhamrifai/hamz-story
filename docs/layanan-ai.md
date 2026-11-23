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
| `anthropic` | Claude langsung: daftar model dan Messages API resmi Anthropic untuk naskah, pemeran, rencana visual, serta ekstraksi fakta riset |
| `gemini-tts` | opsional: kunci Gemini khusus suara narator (kuota/akun terpisah). `keyFor('tts')` di `services/gemini.ts` memakainya, kalau kosong jatuh ke `gemini`; `geminiTtsKey` di `renderer/src/lib/keys.ts` mencerminkan aturan yang sama untuk status di UI |
| `elevenlabs` | TTS |
| `openai-image` | opsional: kunci endpoint gambar OpenAI-compatible (`settings.imageBaseUrl`, model `settings.imageApiModel`), dipakai kalau `settings.imageProvider = 'openai'`. Seperti `custom`, dianggap terpasang dari URL-nya; kuncinya boleh kosong untuk server lokal (9router) |
| `openrouter`, `groq`, `custom` | LLM lewat API kompatibel OpenAI |
| `upload-post` | opsional: unggah klip Clipper ke TikTok, Instagram Reels, YouTube Shorts, dan Facebook Reels lewat app.upload-post.com |

## LLM (`services/llm.ts`, `services/gemini.ts`)

- `generateJson({ system, prompt, schema, name })` memanggil penyedia aktif (`settings.llmProvider` +
  `llmModels[provider]`).
  - Gemini: `@google/genai` dengan `responseJsonSchema` (dan cadangan: skema ditulis di system instruction).
  - Claude (Anthropic): `services/anthropic.ts`, `https://api.anthropic.com/v1`, header `x-api-key` dan
    `anthropic-version: 2023-06-01`. Kunci dites lewat daftar model berhalaman tanpa membuat jawaban berbayar.
    Messages API memakai streaming (idle 150 detik, total 15 menit), `output_config.format` JSON Schema,
    lalu forced tool dan prompt JSON jika model belum mendukung formatnya. Maksimal keluaran 8192 token
    (4096 pada Claude 3 lama). Penolakan, jawaban terpotong, dan stream terputus tidak dianggap hasil valid;
    error autentikasi/kuota tidak dicoba ulang sebagai format lain. Tidak melewati endpoint custom/9router.
  - Lainnya: `/chat/completions`, dicoba berurutan `json_schema` (strict) → `json_object` → teks biasa, lalu JSON
    diambil dari teks (`extractJson`) untuk model yang tidak mendukung structured output.
- `listModels(source)`: daftar model live dari penyedia, dicache di tabel `cache` dan disegarkan saat basi.
- `searchGrounded(model, prompt)` (`gemini.ts`): teks biasa dengan alat `googleSearch`, untuk *Cari sumber* di langkah
  Ide (`research.ts`) untuk jalur Gemini langsung. Jika penyusun cerita memakai endpoint 9router (custom/router)
  dan model `ag/gemini-…` atau `antigravity/gemini-…`, `routerResearch.ts` mendahulukan `POST {base}/search`
  dengan `provider: antigravity`, memakai URL/kunci endpoint yang sama tanpa kunci Gemini tambahan.
  Akun Antigravity harus sudah terhubung di 9router. Model pencarian dipilih internal oleh 9router, terpisah
  dari model chat; kegagalan akun/kuota/model pencarian dicatat dan pencarian publikasi tetap berjalan.
  Jalur 9router tidak berpindah otomatis ke Gemini langsung saat gagal. Halaman sumber diambil dari
  metadata grounding atau `results[].url` 9router, tidak pernah dari teks jawaban. Jawaban/snippet 9router
  tidak dianggap bukti: halaman aslinya tetap harus dibaca dan kutipannya diperiksa. Pencarian Google langsung
  bisa dikenai biaya di luar kuota gratis Gemini.
  Kunci tier gratis tidak dapat jatah pencarian di model Gemini 3 (Google menjawab 429, kadang tanpa nama kuotanya).
  Saat 429, `searchRefusal` membaca nama kuota dan batasnya kalau ada. Kalau tidak ada, ia mengirim satu panggilan
  biasa tanpa pencarian untuk membedakan "tier tanpa jatah pencarian" dari "kuota kunci habis". Pesan lengkap Google
  dicetak ke konsol main (`[search]`). Model Gemini 2.5 tidak bisa dijadikan cadangan: sudah ditutup untuk pengguna
  baru (404).
  Fitur riset juga memakai API publik Crossref/OpenAlex serta Europe PMC untuk biologi, tanpa bergantung pada
  Gemini. Kegagalan satu penyedia dicatat dan penyedia lain tetap berjalan. Wikipedia dipakai untuk menemukan
  referensi lembaga dan sebagai pelengkap yang diberi label. LLM penulis aktif mengekstrak fakta dari teks yang
  berhasil dibaca; kutipan asli dicocokkan secara lokal sebelum fakta diterima. Artikel/abstrak yang dibaca
  dikirim ke penyedia LLM pilihan pengguna; cookie browser dan kunci layanan lain tidak ikut dikirim ke situs sumber.
  Ekstraksi diikuti permintaan terpisah untuk memeriksa dukungan dan relevansi setiap kutipan. Saat menyusun
  naskah atau menjalankan Cek fakta, model memeriksa lagi kutipan terhadap narasi final (maksimal empat adegan
  per permintaan). Pemeriksaan tambahan memakai kuota penyusun cerita aktif. Ekspor hanya membaca hasil yang
  masih cocok dengan narasi dan versi bukti, tanpa panggilan pemeriksaan AI baru.
- **Menambah penyedia LLM baru** yang kompatibel OpenAI: tambahkan ke `LlmProvider` dan `ApiProvider`
  (`types.ts`), `LLM_PROVIDERS` (`shared/models.ts`), konfigurasi base URL di `llm.ts`, dan `DEFAULT_SETTINGS.llmModels`.

### ChatGPT (9router) sebagai penyusun cerita

`LlmProvider = 'router'` memakai alamat (`settings.imageBaseUrl`) dan kunci (`openai-image`) yang sama dengan gambar
ChatGPT, jadi 9router cukup diatur sekali di Gambar dan video. Tidak punya kunci sendiri: status di UI diambil dari
`openai-image` (`llmKeyOf`). Selebihnya sama seperti endpoint custom (`/chat/completions`, mode JSON bertingkat).

### Motion graphic editorial

Tab **Motion graphics** di Home membuat proyek `editor.explainer.style = 'editorial'`. Gaya yang sama bisa dipilih di
**Penjelasan objek**, atau dipakai per klip lewat tombol **Motion graphic editorial** (mode Gerak kamera) dan **Video kreatif**
(parameter `editorial` di `generate:animation` dan `story:animationIdeas`).

Jalurnya sama dengan animasi kode: AI menulis isi fungsi Canvas 2D, lalu kode dirender di jendela tertutup. Bedanya ada di
`shared/editorial.ts`: aturan naskah (hook, 2–3 poin, penutup, maksimal 140 kata dan 60 detik), aturan gerak, dan `kit`, yaitu
helper tipografi yang dipasang di depan kode AI supaya teks selalu diukur dan tidak terpotong. Font (Archivo Black, Anton,
Poppins) dikirim sebagai byte karena jendela render memblokir semua URL. Setelah render, `services/editorialRender.ts` mengukur
file MP4: jumlah frame yang salah menggagalkan job, sedangkan layar hitam atau gerak berhenti lebih dari 3 detik hanya menjadi
catatan di `meta.animation.qcNotes`, karena jeda bisa saja disengaja.

Animasi kode dan editorial juga mengembalikan `sounds` (`CODE_SOUND_SCHEMA`): daftar jenis bunyi dan nilai `t` kejadiannya. Isinya
dibersihkan oleh `readCodeSoundCues` lalu disimpan di `meta.motionSounds`. Waktunya menurut pengakuan AI, jadi bisa meleset dari
gerak di kodenya. Rencana layer cut-out tidak memakai AI untuk ini: bunyinya dihitung dari keyframe oleh `motionSceneSoundCues`.

Video Higgsfield, Flow, dan video impor dibaca oleh `main/videoSounds.ts`. FFmpeg mengukur puncak gerak di komputer pengguna, lalu frame berukuran paling besar 512 px dan daftar puncak dikirim ke model AI aktif dalam satu permintaan per video. Model memilih jenis bunyinya, dan waktunya diambil dari puncak terdekat dalam jarak 0,35 detik (`readVideoSoundCues`). Video baru dari Higgsfield, Flow, dan impor manual Flow diperiksa otomatis satu per satu, kecuali sakelar **Efek suara otomatis** proyek itu mati. Video lama dan impor lain hanya diperiksa lewat tombol. Daftar kosong berarti sudah diperiksa dan tidak ada kejadian jelas. Jenis suasana (`AMBIENT_SOUND_KINDS`: pelabuhan, ombak kecil, bawah air, dengung latar) bukan kejadian: kalau filenya ada di perpustakaan, model boleh memberi satu di detik 0 walaupun videonya tenang, tanpa ditarik ke puncak gerak, dan `allSoundEffects` memotongnya di akhir klip dengan fade agar tidak menimpa klip berikutnya. Video yang gagal tetap tanpa daftar agar bisa dicoba lagi, tanpa pengulangan otomatis yang menghabiskan kuota.

Seberapa banyak kejadian yang diberi bunyi diatur oleh `editor.motionSound.density` (`videoSoundRules` di `shared/motionSound.ts`). **Tenang** (bawaan) hanya memberi bunyi pada benturan, ledakan, dan cipratan yang jelas, sehingga video kartun penjelas yang bergerak pelan sering hanya dapat satu bunyi suasana. **Seimbang** menambah whoosh untuk kamera menyapu atau benda melaju, pop untuk label atau benda yang muncul, dan tick untuk gerakan menunjuk. **Ramai** memberi bunyi pada hampir setiap gerakan, kira-kira satu tiap 1–1,5 detik. Jarak minimal 0,4 detik berlaku di semua tingkat. Mengganti kepadatan tidak mengubah bunyi yang sudah terpasang sampai video diperiksa ulang.

### Hikmah hadis

Tab **Hikmah hadis** di Home membuat proyek explainer bergaya `hikmah` dengan satu hadis dari `HADITHS` (`shared/hadith.ts`):
17 hadis dari Shahih Bukhari dan Muslim, kebanyakan perumpamaan. Penyusun cerita menerima terjemahan, ringkasan, dan benda perumpamaannya
sebagai satu-satunya sumber agama (`HIKMAH_SCRIPT_RULES`), dan naskah yang tidak mengutip terjemahan apa adanya ditolak
(`quotesHadith`). Animasi tiap klip memakai Animasi kode biasa dengan `HIKMAH_CRAFT_RULES` (hukum anti-slide Bang Motion)
dan kit `hikmahCode`. `kit.hadith` menggambar kartu dari data aplikasi dengan font Amiri, jadi AI tidak menulis teks hadis.
Asal teks dan cara memeriksanya: [audits/bang-motion.md](audits/bang-motion.md).

Naskahnya tidak memakai urutan beat tetap. `HIKMAH_SCRIPT_RULES` hanya menetapkan struktur (hook, pengembangan, inti, penutup)
dan larangan (mengarang dialog/peristiwa, mencampur hadis dengan penjelasan, klise `HIKMAH_CLICHES`). Gayanya dari
`HIKMAH_APPROACHES`: pilihan pengguna (`editor.hikmah.approach`), atau dipilih AI sendiri dan dilaporkan di field `approach`
skema naskah, lalu disimpan di `editor.hikmah.chosen`. `hikmahGuide` (`story.ts`) menambahkan ke prompt pembuka, penutup,
gaya, dan topik modern (`HIKMAH_MODERN_TOPICS`) dari 8 proyek Hikmah terakhir (`recentHikmahScripts`, `similarity.ts`);
topik yang muncul di dua video atau lebih dilarang. `modern: false` mematikan contoh modern sama sekali.

### Periksa storyboard

Tombol **Periksa storyboard** di header Storyboard (`main/storyboardReview.ts`) mengirim satu permintaan ke model cerita aktif:
narasi, rencana visual, dan 1–2 frame per gambar klip (maksimal 36 gambar, lewat `frameAt`). Model menilai tiap klip
cocok/kurang kena/tidak cocok dengan narasinya, ditambah kesinambungan antar-adegan. Untuk Hikmah hadis, gambar yang
menampilkan nabi, sahabat, malaikat, atau wajah manusia ditandai tidak cocok. Hasilnya disimpan di `editor.storyboardReview`.

Kemiripan naskah (`main/similarity.ts`) tidak memakai AI: narasi dipecah jadi rangkaian 5 kata, terjemahan semua hadis
dibuang dulu, lalu dibandingkan dengan semua proyek lain. Panel di langkah Naskah memperingatkan mulai 20% sama.

### Motion kartun 3D

Tab **Motion kartun 3D** di Home (`editor.cartoon`), atau **Video kreatif → Motion kartun 3D** per klip di proyek apa pun.
Penyusun cerita yang aktif (termasuk Claude langsung, tidak diganti diam-diam) mengembalikan `CartoonPlan` JSON:
tokoh, tempat, benda, dan shot dengan kata framing, bukan koordinat kamera dan bukan kode. `readCartoonPlan`
(`shared/cartoon.ts`) membatasi semua nilainya, di main dan sekali lagi di jendela render. Tokoh proyek disimpan di
`animations/cartoon-cast.json` supaya tampilannya sama antarklip. Rencana per klip ada di
`animations/<hash>.cartoon.json`; suara baru meregangkan waktunya (`retimeCartoonPlan`), naskah baru menandainya usang. Tokoh bisa diberi `mode` kerja (`saw`, `hammer`, `point`), `tilt` (condong badan atas, derajat) dan `hold` (barang di tangan); semuanya digambar engine, bukan dibangun AI dari kotak. Proyek dengan `editor.cartoon.look = 'classic'` menambah `CARTOON_CLASSIC_RULES` ke prompt dan memaksa kulit semua tokoh menjadi `CLASSIC_SKIN` setelah rencana dibaca. Tempat yang sudah dipakai disimpan di `animations/cartoon-world.json` (setting, `region`, `weather`, `dressing`, `variant`)
dan dikirim sebagai `existingPlaces`. `variant` per set dan `face` per tokoh baru diisi proses utama dari hash proyek, bukan
oleh model. Prompt juga membawa `storyPreset` (gaya kamera cerita dari `editor.cartoon.camera`, atau dibaca otomatis dari kata
sinopsis dan narasi) dan `storyProgress` (bagian video yang diliput klip ini). Jawaban model dirapikan oleh `directPlan`
(aturan 30° dan tidak ada tiga shot diam kembar). Detail: [keputusan-teknis.md](keputusan-teknis.md#motion-kartun-3d-dunia-per-cerita-gaya-kamera-cerita-dan-tata-bahasa-film).

Mesinnya (`renderer/src/cartoon/`) memakai three.js dan postprocessing: tinta → blur lensa → bloom → tone map → grade.
Pratinjau dan ekspor memakai kelas `CartoonEngine` yang sama. Ekspor (`services/cartoonRender.ts`) membuka
`cartoon.html` di jendela tersembunyi tanpa preload, IPC, atau jaringan, lalu menyalurkan JPEG per frame ke FFmpeg.
Merender tidak memakai AI. Hasilnya aset `provider: 'animation'`, jadi editor dan ekspor memperlakukannya seperti
animasi kode. Asal kode dan hasil auditnya: [audits/claude-animated-shorts.md](audits/claude-animated-shorts.md).

### Animasi dari kode penyusun cerita

Di Storyboard › Gerak, **Animasi kode** memakai penyusun cerita aktif (termasuk Claude langsung) untuk
menghasilkan fungsi Canvas 2D deterministik. Tidak memerlukan gambar awal atau kredit Flow/Higgsfield;
panggilan LLM tetap mengikuti tarif penyedia. Arahan pengguna opsional, konteksnya narasi dan bagian gambar
yang dipilih. Kode dijalankan di renderer Electron terpisah tanpa Node, preload, jaringan, IPC aplikasi,
atau event proyek. BrowserWindow memakai sandbox, sesi sementara, CSP, penolakan izin dan navigasi;
hanya dokumen awal yang diizinkan dimuat.

Pembuatan kode meminta hingga 16.384 token keluaran Claude, dengan batas lebih rendah untuk model lama.
Prompt meminta kode ringkas di bawah 18.000 karakter; durasi tidak menambah kode per frame.
`max_tokens` berarti batas panjang satu jawaban, bukan saldo atau kuota akun. Jawaban terpotong tidak
diulang otomatis karena panggilan yang gagal menghasilkan video tetap dapat dikenai biaya penyedia.

Khusus rencana layer cut-out, `motionPlanner.ts` membagi kerja menjadi kerangka lalu detail maksimal tiga
layer per respons, masing-masing meminta hingga 8.192 token (tetap mengikuti batas model lama).
`OutputLimitError` dari Claude boleh mengecilkan kelompok detail sampai satu layer; kegagalan satu
layer berhenti. Autentikasi/kuota/jaringan tidak memicu percobaan kelompok tambahan. Tahap valid tersimpan
atomik dan bisa dilanjutkan dengan konteks, arahan serta model yang sama. Beberapa tahap berarti beberapa
panggilan berbayar, termasuk jawaban terpotong. Render dari draft lengkap tidak memanggil AI kembali.
Kerangka sekarang menyertakan `visualDesign`, termasuk proporsi dan detail karakter dari referensi, tanpa
panggilan analisis tambahan. Layer majemuk dapat memuat beberapa bentuk/kurva berwarna sehingga detail
statis tidak menghabiskan satu layer animasi per fitur. Batas data per layer naik dari 1.050 ke 4.500 karakter;
keluaran lebih detail bisa memakai lebih banyak token. Jumlah layer tetap maksimal 24 pada planner.

Referensi video explainer yang aktif diteruskan sebagai gambar JPEG nyata beserta arahan tersimpan, juga
pada rekomendasi dan kode Canvas bebas. Rekomendasi/kerangka/kode menerima hingga sembilan frame dari tiga
shot terpilih; detail layer hingga tiga frame. Model aktif harus mendukung masukan gambar dan pemrosesan
gambar mengikuti tarifnya pada tiap tahap. Menyimpan pilihan/prompt referensi tidak memanggil AI. Analisis
belum tersedia atau tidak cocok dengan brief, dan bukti frame hilang, ditolak sebelum panggilan model.

`services/animationRender.ts` menggambar frame pada waktu eksplisit, mengirim PNG melalui pipe FFmpeg,
dan menyimpan H.264 MP4 1080p/30 fps tanpa audio. Encoder GPU diuji dahulu, lalu CPU sebagai cadangan.
Durasi mengikuti `plannedShots` dan kata narasi yang dipangkas, 0,3–60 detik per bagian. Kode dan spesifikasi
disimpan berdampingan sebagai `videos/*.animation.json`; aset video mencatat model, encoder, dan lokasi kode.
Satu render berjalan pada antrean `animation`; pembatalan menghentikan renderer/encoder dan menghapus hasil
sementara. Perubahan naskah, durasi, format, atau media sebelum hasil dipasang menggagalkan pemasangan.
Video menjadi aset biasa sehingga pratinjau dan ekspor memutar file yang sama. Gambar tambahan ditautkan
melalui `shotId` masing-masing. Tidak ada migrasi klip atau penggantian provider video global.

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
  Tes koneksi juga memeriksa kunci dengan nama model yang tidak ada; keberhasilannya belum menguji akses
  generasi akun. Balasan `No account entitled to image generation` atau `ChatGPT Free plans are not supported`
  diberi arahan memeriksa koneksi dan menyambungkan ulang akun Plus/Pro di dashboard router. Pesan agregat
  tersebut tidak membuktikan paket pengguna Free: sesi lama atau akun berbayar yang tidak tersedia juga
  perlu diperiksa. Bang Story tidak menebak paket akun dan tidak mengganti penyedia otomatis. Penolakan
  tersebut tidak dicoba ulang, termasuk bila router membungkusnya dalam HTTP 5xx. Angka reset pada balasan
  router tidak dianggap bukti bahwa izin akun akan terbuka setelah menunggu.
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
Python CPython 3.10–3.14 64-bit (bukan build free-threaded) dan Chrome. Pemasangan tersedia di Windows x64
serta macOS Intel/Apple Silicon, dengan lock wheel terpisah untuk masing-masing OS. Python macOS dicari
di lokasi python.org, Homebrew dan PATH, termasuk saat aplikasi dibuka dari Finder. Python bawaan macOS
yang masih 3.9 dilewati; jika tidak ada versi yang cocok, pesan menjelaskan cara memasangnya.
Tidak memakai installer atau paket npm upstream.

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

## Kritikus video motion (`main/critic.ts`, `shared/critic.ts`)

Tombol **Nilai video ini** di jendela Motion kartun 3D dan Animasi mengirim satu permintaan ke model AI aktif: sampai 24
frame berlabel waktu (lebar paling besar 512 px), narasi dengan waktu perkiraan, rencana shot (untuk kartun) atau nama gaya,
dan tersangka hasil ukur FFmpeg (`findPops`, `findStills`). Jawaban dibaca `readCritique`: kriteria yang hilang membuat
penilaian gagal, nilai dibatasi 0 sampai 10, dan perbaikan dengan rentang waktu rusak dibuang. Hasilnya disimpan di
`meta.critique` video itu. Lulus berarti empat kriteria pertama minimal 7 dan rata-rata minimal 8, seperti rubrik make-short.
Kritikus tidak pernah berjalan otomatis, karena memakai kuota.

## Upload-Post (`services/uploadPost.ts`)

Dipakai hanya oleh Clipper untuk menerbitkan klip (lihat [clipper.md](clipper.md#upload-post)). Semua permintaan ke
`https://api.upload-post.com` dengan header `Authorization: Apikey <kunci>`:

| Permintaan | Untuk |
|---|---|
| `GET /api/uploadposts/me` | tes kunci (tanpa mengunggah) |
| `GET /api/uploadposts/users` | daftar profil dan jejaring yang terhubung |
| `POST /api/upload` (multipart) | mengirim video: `user`, `platform[]`, `title`, `description`, `async_upload=true`, `request_id`, dan judul per jejaring |
| `GET /api/uploadposts/status?request_id=` | hasil per jejaring, ditanya tiap 10 detik |

Pesan error memakai kalimat dari API (`message` atau `error`), tidak pernah isi permintaan atau kuncinya. Batas paket
gratis (10 unggahan per bulan, tanpa TikTok) disebut di Pengaturan dan di panel Terbitkan. `STUDIO_UPLOAD_POST_URL`
mengganti alamatnya dengan server tiruan saat menguji (hanya mode pengembangan).

## Deteksi wajah lokal (`services/faceDetect.ts`)

*Kamera mengikuti wajah* di Clipper memakai YuNet (`face_detection_yunet_2023mar.onnx`, OpenCV Zoo, lisensi MIT, 232.589 byte)
lewat ONNX Runtime di prosesor. Model diunduh dari `github.com/opencv/opencv_zoo` saat pertama dipakai ke
`<data>/models/face-yunet.onnx`; file yang SHA-256-nya bukan `8f2383e4…2fa4` ditolak. Tidak ada frame yang dikirim ke
layanan mana pun: deteksinya berjalan di komputer pengguna.

## yt-dlp (`services/ytdlp.ts`)

Pengunduh video dari link untuk Clipper. Tidak dibundel dan tidak butuh kunci: pengguna memasangnya dari halaman Clipper,
aplikasi mengunduh rilis terbaru dari `github.com/yt-dlp/yt-dlp` ke `<data>/tools/yt-dlp/` dan menolak file yang
SHA-256-nya tidak cocok dengan `SHA2-256SUMS` rilis itu. yt-dlp memakai FFmpeg milik aplikasi untuk menggabungkan gambar
dan suara. Lisensinya Unlicense.
