# Model data

Tipe TypeScript-nya ada di `src/shared/types.ts`; skema SQLite di `src/main/db/index.ts`; akses database di
`src/main/repo.ts`. Kolom database memakai `snake_case`, properti TypeScript memakai `camelCase`.

Brief mode affiliate ada di `Project.editor.affiliate` (`AffiliateBrief`, opsional), tersimpan dalam `editor_json`.
Field ini mengikuti snapshot dan duplikasi proyek; preset channel tidak membawa brief produk. Proyek lama tanpa
brief tetap memakai mode cerita. Tidak ada kolom atau migrasi tambahan untuk fitur ini.
`salesStyle` memilih template, `salesPrompt` menyimpan arahan yang bisa diedit (maksimal 2.000 karakter),
dan `productAssetIds` menunjuk maksimal tiga aset gambar dalam proyek yang sama. Duplikasi dan turunan
Shorts memetakan ulang ID foto ke aset proyek tujuan. Brief lama mendapatkan template bawaan saat dinormalisasi.
`NewProjectInput.affiliatePhotoIds` hanya token sementara dari dialog native (kedaluwarsa dua jam), bukan path;
main memvalidasi lalu menyalin file asli ke aset proyek. Token tidak disimpan dalam brief.

## Tabel

`Project.editor.soundEffects` menyimpan item `SoundEffect[]` dalam `editor_json`, tanpa migrasi atau kolom klip.
Setiap item punya `id`, `assetId`, `startMs`, `inMs`, `durationMs`, `volumeDb`, `fadeInMs`, `fadeOutMs`.
File impor memakai aset `kind: audio`, `provider: local`, `meta.soundEffect: true`, tanpa `clipId`;
satu aset boleh dipakai beberapa item. Duplikasi proyek memetakan ulang aset, dan Shorts menyalin bagian
efek yang bertumpuk dengan adegan terpilih beserta offset sumbernya.
`musicFadeInMs`/`musicFadeOutMs` opsional memakai bawaan 0/2000 ms dan ikut preset channel.

| Tabel | Isi |
|---|---|
| `projects` | satu baris per proyek; pengaturan editor disimpan sebagai JSON di `editor_json` |
| `clips` | adegan/klip berurutan (`sort`) dalam proyek |
| `characters` | pemeran proyek + lembar karakternya (`sheet_asset_id`) |
| `assets` | setiap file: gambar, video, audio narasi, musik, overlay, ekspor; menyimpan `local_path` relatif |
| `jobs` | pekerjaan AI/render beserta status dan progresnya |
| `settings` | pengaturan aplikasi (key → JSON) |
| `secrets` | kunci API terenkripsi + hasil tes terakhir |
| `cache` | cache bebas (daftar model, estimasi kredit, daftar suara), dengan `updated_at` |

Relasi `project_id` memakai `ON DELETE CASCADE`. Tidak ada foreign key antara klip dan aset; klip menunjuk aset
lewat `image_asset_id`, `video_asset_id`, `audio_asset_id`. Aset lama tetap tersimpan sebagai riwayat versi.
`Asset.meta.hiddenFromVersions` menandai versi media utama yang dihapus dari pemilih Storyboard. Baris dan
berkas tetap tersedia untuk referensi yang sudah ada; kandidat versi/Shorts mengabaikan tanda tersebut.
Penghapusan memperbarui metadata, media aktif dan sampul secara transaksional, tanpa migrasi tambahan.

## Migrasi

`MIGRATIONS` adalah array SQL. Saat database dibuka, setiap migrasi setelah `PRAGMA user_version` dijalankan
dalam transaksi, lalu `user_version` dinaikkan.

| # | Isi |
|---|---|
| 1 | Skema awal (semua tabel di atas kecuali `cache`) |
| 2 | Tabel `cache` |
| 3 | `projects.video_model` |
| 4 | `clips.story`, `clips.visual_source`; langkah lama digeser karena langkah Naskah disisipkan |
| 5 | `projects.video_resolution` |
| 6 | `clips.video_camera`, `video_strength`, `transition_ms`, `voice_gain_db` |
| 7 | `clips.media_in_ms`, `voice_in_ms`, `voice_out_ms`, `voice_start_ms` |
| 8 | `clips.shots_json` (gambar tambahan dalam klip), `jobs.shot_id` |
| 9 | `clips.camera_focus` (titik tujuan gerak Zoom ke titik / Mundur dari titik, JSON `{x, y}`) |
| 10 | `projects.clip_sec` (detik per klip saat adegan dipotong jadi klip pendek; null = satu klip per adegan) |
| 11 | `clips.crop_pos` (bagian gambar yang tampil kalau gambar tidak pas bingkai, JSON `{x, y}`; juga `ClipShot.cropPos`) |

**Aturan:** tambahkan migrasi baru di akhir. Jangan mengubah migrasi yang sudah ada, karena pengguna lama sudah
menjalankannya.

## Proyek (`Project`)

| Properti | Arti |
|---|---|
| `title`, `synopsis` | judul (diisi AI saat menulis naskah) dan ide cerita |
| `durationSec`, `language`, `aspectRatio` | target durasi, bahasa naskah/suara, `16:9` atau `9:16` |
| `styleId` | gaya visual (`src/shared/styles.ts`, 17 gaya) |
| `ttsProvider`, `ttsVoice` | `gemini` atau `elevenlabs` + ID suara |
| `imageModel`, `videoModel`, `videoResolution` | model Higgsfield per proyek (null = bawaan aplikasi) |
| `status`, `step` | `draft`/`script`/`storyboard`/`editing`/`exported`; langkah 1 Ide, 2 Naskah, 3 Storyboard, 4 Editor |
| `coverAssetId` | gambar sampul kartu proyek |
| `editor` | `EditorSettings` (JSON), lihat di bawah |

## Klip (`Clip`)

Satu klip = satu adegan: gambar atau video, suara narasinya, dan geraknya.

| Properti | Arti |
|---|---|
| `sort` | urutan di timeline (klip selalu bersambung tanpa celah) |
| `title`, `story`, `narration` | judul adegan, alur cerita (langkah Naskah), teks narasi (VO, boleh berisi tag `<short pause>` dll., dan `<berat>…</berat>` untuk kalimat yang dibacakan suara punchline, lihat `shared/punchline.ts`) |
| `visualPrompt` | prompt gambar berlabel: `Setting:`, `Action:`, `Wardrobe:`, `Framing:`, `Avoid:` |
| `visualSource` | teks naskah saat rencana visual dibuat; kalau berbeda dari naskah sekarang, adegan perlu visual baru (`needsVisual`) |
| `characterIds` | pemeran yang tampil |
| `durationMs` | panjang klip di timeline (diatur ulang ke panjang suara setiap narasi direkam) |
| `motionType` | `camera` (gerak kamera di atas gambar) atau `video` (video AI) |
| `cameraPreset`, `motionStrength` | gerak kamera untuk gambar: zoomin/zoomout/panleft/panright/kenburns/shake/static; halus/sedang/kuat |
| `videoPrompt` | arahan gerak untuk video AI |
| `videoCamera`, `videoStrength` | gerak kamera tambahan di atas video AI (`static` = tanpa gerak) |
| `transition`, `transitionMs` | transisi ke klip berikutnya (`fade`/`slideleft`/`zoomin`/`cut`) dan durasinya (null = 0,4 dtk) |
| `voiceGainDb` | volume suara klip ini (dB) |
| `mediaInMs` | titik mulai video di dalam filenya (tepi kiri klip video yang ditarik) |
| `voiceInMs`, `voiceOutMs`, `voiceStartMs` | potongan suara: bagian file yang dipakai (`out` null = sampai akhir) dan posisinya dari awal klip |
| `imageAssetId`, `videoAssetId`, `audioAssetId` | aset aktif (dimiliki proses utama, tidak ikut snapshot) |
| `shots` | gambar ke-2 dan ke-3 klip (`ClipShot[]`: `id`, `prompt`, `videoPrompt`, `imageAssetId`, `videoAssetId`, `motionType`, `cameraPreset` (null = otomatis), `motionStrength` (null = ikut klip); dibaca/divalidasi lewat `toClipShot`), maksimal `MAX_SHOTS - 1`. Seperti aset aktif, dimiliki proses utama dan tidak ikut snapshot: Storyboard mengubahnya lewat IPC `clips:setShots` (gambar tetap dari database), job gambar memasangnya lewat `attachToShot`. Aset gambarnya ditandai `meta.shot` agar tidak masuk strip versi gambar utama |

Aturan potongan suara ada di `voiceSpan()` (`src/shared/timeline.ts`): suara yang melewati akhir klip dipotong.

### Menambah kolom klip

Tambahkan di semua tempat berikut, atau data akan hilang diam-diam:

1. `Clip` di `src/shared/types.ts`
2. Migrasi baru di `src/main/db/index.ts`
3. `toClip()` di `repo.ts` (beri nilai bawaan untuk baris lama, misalnya `r.kolom ?? 0`)
4. Upsert di `saveSnapshot()` (kolom INSERT, VALUES, `ON CONFLICT ... SET`, dan nilai bawaan saat `run`)
5. `duplicateProject()` dan `insertClipAfter()` di `repo.ts`
6. `CLIP_COLS` di `repo.ts` kalau proses utama perlu mengubahnya lewat `patchClip`
7. Nilai bawaan di `addClip` (`renderer/src/store/project.ts`)
8. `StoryClip` di `repo.ts` (daftar `Omit`) kalau kolom tidak berasal dari naskah AI
9. Salinan klip Shorts di `src/main/shorts.ts`, dan `splitClip`/`copyVisual` di `editing.ts` kalau kolomnya ikut berpindah

## Aset (`Asset`)

| Properti | Arti |
|---|---|
| `kind` | `image`, `video`, `audio`, `music`, `overlay`, `export` |
| `clipId` / `characterId` | pemiliknya (riwayat versi per klip/pemeran) |
| `provider`, `model`, `prompt` | asal file; untuk audio narasi `prompt` = teks narasi saat direkam |
| `remoteId`, `remoteUrl` | ID permintaan dan URL hasil di Higgsfield |
| `localPath` | path relatif di folder proyek; `url` = `studio://asset/...` |
| `durationMs`, `width`, `height` | hasil probe FFmpeg |
| `meta` | JSON bebas, lihat di bawah |

`meta.license` (`AudioLicense`: `license` dari `AUDIO_LICENSES`, `source`, `url?`) mencatat asal musik atau efek suara impor dan file
perpustakaan efek (`shared/audioLicense.ts`, IPC `assets:setLicense`).

`meta` untuk audio narasi:

| Kunci | Arti |
|---|---|
| `words` | `WordTiming[]` (teks + detik mulai/selesai, relatif ke file) untuk caption |
| `estimatedTimings` | `true` kalau waktu kata masih perkiraan (belum disinkronkan) |
| `timedBy` | `whisper-dtw` kalau waktu kata dari Whisper metode terbaru |
| `punchSpans` | di suara narasi: posisi tiap punchline di file itu, `[{ from, to }]` dalam detik (`shared/punchline.ts`). Efek narator melewati bagian ini |
| `voice`, `take` | ID suara dan ID rekaman utuh tempat potongan ini berasal |
| `editedWords` | `true` kalau teks caption diedit manual |

`meta.uploadedUrl`/`uploadedAt` dipakai untuk menggunakan ulang file yang sudah diunggah ke Higgsfield.

Narasi dianggap **basi** (perlu direkam ulang) kalau `asset.prompt` berbeda dari `clip.narration`.

## Pengaturan editor (`EditorSettings`, di `projects.editor_json`)

| Properti | Arti |
|---|---|
| `captionStyle`, `captionPosition`, `captionSize`, `captionScale` | gaya, posisi, dan ukuran caption |
| `captionFont`, `captionColor`, `captionHighlight`, `captionBg` | penyesuaian di atas gaya (font, warna, sorotan, latar) |
| `musicAssetId`, `musicVolumeDb`, `duckMusic` | musik latar, volume, dan turun otomatis saat narasi |
| `musicStartMs`, `musicEndMs`, `musicInMs` | posisi musik di timeline dan titik mulainya di dalam lagu |
| `voiceVolumeDb` | volume semua narasi |
| `cooking` | proyek Masak Anime: tanpa narator, tiap klip satu generasi video yang melanjutkan klip sebelumnya (lihat `shared/cooking.ts`) |
| `geo` | proyek Peta geografi: `{ segmentSec }`, panjang segmen yang dipakai rencana. Bernarator, tiap klip melanjutkan klip sebelumnya, dan klip bersuara tidak lebih pendek dari segmen (lihat `shared/geo.ts`) |
| `duckAmbience` | musik dikecilkan saat efek suasana diputar (pelabuhan, bawah air, angin, hujan, mesin, air deras, ombak kecil, dengung). Tidak diisi berarti nyala. Asetnya dikenali lewat `meta.motionSound`, `meta.soundKind` (file perpustakaan yang ditaruh manual), atau nama "<label>: <file>" (lihat `shared/ducking.ts`) |
| `motionSound` | bunyi yang mengikuti video (animasi, Higgsfield, Flow, impor): `off` mematikan semuanya, `edits` per `videoAssetId:cueId` berisi `shiftMs`, volume, fade, atau `removed` (lihat `shared/motionSound.ts`) |
| `voiceFx` | efek suara narator: `natural` (bawaan), `jernih`, `podcast`, `dramatis`, `tinggi`, `cempreng` (lihat `shared/voiceFx.ts`) |
| `punchVoice` | suara Gemini untuk kalimat bertanda `<berat>` (bawaan `Algenib`; tidak pernah sama dengan suara narator) |
| `voiceStyle`, `voicePace` | gaya baca Gemini (`natural`, `story`, `lively`) dan percepatan suara 1/1,1/1,2 yang dipanggang ke file suara (lihat `shared/speech.ts`) |
| `followLine` | ajakan ikuti di akhir naskah, misalnya "Ikuti terus" + nama channel. Dipakai jalur naskah yang menutup dengan ajakan (lihat `shared/scriptTrack.ts`); kosong berarti ajakan umum |
| `overlays` | logo/gambar dan teks di atas video (`Overlay[]`) |
| `musicPrompt` | prompt musik AI terakhir (untuk Suno dll.) |
| `thumbnail` | desain thumbnail langkah 5 (`ThumbnailDesign`): latar (`bgAssetId`, `zoom`, `focusX/Y`, `shade`), teks (`ThumbnailText[]`), dan versi yang dipakai saat ekspor (`chosenAssetId`). Di proyek 9:16 ini thumbnail Shorts |
| `shortsThumbnail` | desain kedua untuk proyek 16:9: thumbnail Shorts 9:16 (bentuknya sama dengan `thumbnail`) |
| `creativeVisuals` | sakelar *Visual kreatif* langkah Naskah: rencana visual boleh membuat gambar perbandingan/peta/diagram berlabel (`shared/layouts.ts`); kosong = semua gambar tanpa teks |
| `cartoonFps` | `60` = Motion kartun dirender 60 fps (gerak lebih mulus, render 2x lebih lama); kosong = 30 fps |
| `animationFps` | `60` = animasi kode (Hikmah hadis, motion graphic, editorial) dirender 60 fps; kosong = 30 fps. Angka yang dipakai tiap video tersimpan di `meta.animation.fps` asetnya |
| `factCheck` | hasil cek fakta terakhir (`FactCheck`): klaim per adegan dengan `verdict`, `query`, dan `source`/`done` yang diisi pengguna. Sumber yang diisi masuk paket upload |
| `cartoon` | penanda proyek Motion kartun 3D: rumus naskah dan panel Storyboard mengikutinya. Isinya opsional: `look` (`classic`/`daily`/`flat`; `flat` membuat rencana bertanda `style: 'flat'` dengan `cards` dan `backdrop` per shot, dilukis oleh `FlatEngine`), `camera` (gaya kamera cerita), `approach` (gaya narasi dari `CARTOON_APPROACHES`; kosong = aturan bawaan), dan `roster` (tempat yang boleh dipakai, `notes` isi tiap tempat, dan tokoh rancangan pengguna, dibaca dengan `readCartoonRoster`) |
| `hikmah` | proyek Hikmah hadis: `{ hadithId, verified? }` dari `HADITHS` (`shared/hadith.ts`), atau hadis yang diambil dari sumber dengan salinannya di `hadith` (`shared/hadithImport.ts`, baca lewat `projectHadith`); dipasangkan dengan `explainer.style = 'hikmah'`. Naskah wajib mengutip terjemahannya, kartu video memakai teksnya. `approach` = id `HIKMAH_APPROACHES` (kosong = otomatis), `modern`/`fresh` = sakelar contoh modern dan hindari pola video sebelumnya (kosong = nyala), `chosen = { approach, reason }` = gaya yang dipakai naskah terakhir. `verified = { key, at }` adalah centang "sudah memeriksa sumber" di dialog ekspor; `key` = `hikmahVerifyKey` (hadis + kata-kata narasi), jadi mengubah naskah atau hadis membatalkannya |
| `gameplay` | proyek Roblox Story: `{ background?: { assetId, inMs, volumeDb, focusX }, ideas?: SentenceIdea[] }` (`shared/gameplay.ts`). Rekaman gameplay diputar di belakang semua klip yang tidak punya gambar sendiri, mulai dari `inMs` dan diulang; `volumeDb` suara game (-60 = mati), `focusX` bagian rekaman lebar yang tampil. Overlay gambar boleh punya `cue: { clipId, word }` (menempel ke kata pertama sebuah kalimat) dan `pop` (animasi muncul); `captionWords: 99` = caption per kalimat. `ideas` = saran gambar AI per kalimat (`clipId`, `word`, ide, kata kunci, prompt, `jobId` selama gambarnya dibuat). |
| `clipper` | proyek Clipper (`ClipperSettings`, `shared/clipper.ts`): `url` sumber, `layout` (`kind` single/split/pip/fit, `splitAt`, `panels`, `pip?` = kotak kecil, `fit?` = latar/posisi/ukuran gambar utuh, `follow?` = layar yang mengikuti wajah), `moments` (`ClipperMoment[]`: potongan `startMs`/`endMs`, judul, hook, caption, alasan, skor, `layout?` sendiri, `translation?`, `track?` = jalur kamera `ClipperTrack`, `zooms?` = rentang zoom, `sounds?` = efek suara per kata, `musicStart?` = detik musik masuk), `hook` (`look` termasuk `bar` = pita judul), `subtitles`, `banner?`, `watermark?`, `zoom` (besar zoom), `sfxDb` (volume efek). Musik latarnya `editor.musicAssetId` dan `editor.musicVolumeDb`. Selalu dibaca lewat `clipperSettings(editor)`, yang mengisi nilai bawaan. Tabel `clips` proyek ini kosong (lihat [clipper.md](clipper.md)) |
| `storyboardReview` | hasil terakhir *Periksa storyboard* (`StoryboardReview`): ringkasan, `items` per klip (`verdict` match/weak/mismatch, `issue`, `fix`), dan `key` = `storyboardReviewKey(clips)` untuk menandai hasil lama |
| `research` | sumber fakta dari langkah Ide (`Research`): `facts` (teks, `sourceIds`, `use`), `sources` (judul, link, situs, `manual` untuk link pengguna), `engine` (`google`/`wikipedia`), `useInScript`, dan `usage` (ID klip → ID fakta, diisi saat naskah disusun). Ditulis ke `<video>-sumber.txt` saat ekspor |

Properti opsional baru di `EditorSettings` tidak butuh migrasi; berikan nilai bawaan saat dibaca (`?? 0`).
`duplicateProject` memetakan ulang ID aset di dalam `EditorSettings` (`musicAssetId`, overlay gambar, `thumbnail`, `shortsThumbnail`,
banner Clipper) ke salinannya; ID aset baru di sini harus ikut dipetakan di sana.

Aset proyek Clipper: video sumber (`kind = 'video'`, `meta.clipperSource`, `meta.hasAudio`, `meta.title`, `meta.url?`, dan
`meta.transcript = { words, source, language }` setelah ditranskripsi; kata-katanya ada di `<file video>.transcript.json`), dan klip
hasil render (`kind = 'export'`, `meta.clipperMoment` = ID momen, `meta.renderKey`, `meta.exportedPath` = salinannya di folder ekspor,
`meta.uploads` = riwayat unggah `ClipperUpload[]`). Saat proyek diduplikasi, `exportedPath` dan `uploads` tidak ikut: keduanya milik
proyek asal.

Aset `kind = 'thumbnail'` adalah versi thumbnail yang disimpan (JPG 1280×720, atau 1080×1920 untuk Shorts, di
`thumbnails/`), dengan desainnya di `meta.design`. Di proyek 16:9, versi tegak adalah milik Shorts (`thumbnailVersions`). Gambar latar yang dibuat atau diimpor untuk thumbnail adalah aset `image` tanpa `clipId`/`characterId`.

## Penjelasan objek

`editor.explainer?: { style: 'notebook' | 'diagram' | 'minimal' | 'cutout' | 'editorial', scenes?: 2 | 3 | 'auto', referenceVideoAssetId?: string }` mengaktifkan perencanaan penjelasan
objek dan gaya motion graphics. `durationSec` tetap target seluruh video; `clipSec=null` mempertahankan
batas adegan yang dibuat AI. Pengaturan disimpan dalam `editor_json`, tidak membutuhkan migrasi atau
kolom klip. Duplikasi proyek dan Shorts mempertahankan pengaturan ini. Proyek lama tanpa properti ini
tetap memakai jumlah adegan dan prompt naskah sebelumnya.

Profil explainer lama tanpa `scenes` memakai otomatis; proyek yang baru mengaktifkan profil memulai gaya
cut-out dengan tiga adegan. ID referensi dipetakan ulang saat duplikasi/Shorts; file referensi dan bukti
frame ikut disalin. Analisis referensi explainer memakai `meta.explainerReference=true` dan bentuk
`meta.referenceAnalysis` yang sama dengan referensi affiliate.

Draft animasi vektor disimpan per target di `animations/<sha256([clipId,shotId])>.json`: scene JSON,
arahan dan revisi konteks. Tidak ada kolom klip/migrasi baru. File diganti secara atomik. `MotionScene`
memiliki sistem koordinat, durasi, warna, layer, transform, mask, keyframe dan jalur; id/angka/warna,
urutan waktu, ukuran serta siklus parenting divalidasi sebelum disimpan atau dirender. Maksimal 48 layer
dan 28 KB JSON. Spesifikasi hasil `videos/<id>.animation.json` juga menyimpan scene agar versi render
tetap memiliki rencana asalnya. Klip yang naskah/durasi/gaya/visualnya berubah memerlukan rencana baru.

## Video referensi affiliate

Video referensi affiliate memakai `editor.affiliate.referenceVideoAssetId` (opsional). Aset video lokal
memiliki `meta.affiliateReference=true`; file dan bukti frame disimpan di `references/<uuid>/`.
`meta.referenceAnalysis` berisi versi, ID analisis, penyedia/model, revisi brief, dan daftar shot dengan
waktu/frame bukti serta prompt. Tidak perlu migrasi karena properti disimpan dalam JSON yang sudah ada.
Duplikasi dan Shorts memetakan ulang ID video/foto produk; bukti frame ikut disalin.

Setiap shot yang diterapkan membuat aset gambar terkait klip dengan `meta.shot=true`,
`meta.referenceOpening=true`, ID analisis/shot, rentang sumber, dan jalur video sumber. Aset ini menjadi
acuan gambar, tidak langsung ditautkan ke `clip.imageAssetId`. Metadata juga mencegah shot yang sama
ditambahkan ulang dari analisis yang sama. `appendReferenceScenes` harus dipanggil dalam transaksi
bersama penyimpanan aset bukti. Tidak ada kolom klip atau migrasi baru.

## Pengaturan aplikasi (`AppSettings`, tabel `settings`)

`defaultTtsProvider`, `defaultLanguage`, `exportFolder`, `llmProvider`, `llmModels` (model per penyedia LLM),
`customBaseUrl`, `geminiTtsModel`, `elevenModel`, `imageModel`, `videoModel` (bawaan untuk proyek baru),
`whisperAuto` (sinkron caption otomatis setelah narasi Gemini), `imageProvider`/`imageBaseUrl`/`imageApiModel`
(gambar lewat ChatGPT/OpenAI), `channelPresets` (`ChannelPreset[]`, lihat di bawah), `cartoonRosters` (`CartoonRosterEntry[]`: pustaka pemeran & tempat Motion kartun 3D),
`uploadPostUser` dan `uploadPostPlatforms` (profil Upload-Post dan jejaring yang terakhir dicentang untuk unggah klip Clipper).

**Preset channel** (`src/main/presets.ts`): gaya, format, durasi, bahasa, suara (penyedia + suaranya), model, tampilan
caption dan volume (`PresetEditor`), serta pemeran tetap. Lembar karakter disalin ke `<data>/presets/<id>/` supaya
preset tetap utuh walau proyek asalnya dihapus. `createFromPreset` membuat proyek lewat `createProject(input, extras)`
lalu menambah pemeran (`insertCharacter`) dan lembar karakternya.

Kunci baru harus ada di `DEFAULT_SETTINGS` (`src/main/settings.ts`); kunci yang tidak dikenal diabaikan saat
disimpan.
