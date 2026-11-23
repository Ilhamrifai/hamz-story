# Editor dan ekspor

Di langkah Thumbnail, pilihan gambar latar mencakup visual aktif semua klip dan gambar tambahan, termasuk
video AI, video impor dan animasi kode. Ikon video memakai frame pertamanya. Pratinjau dan JPEG/PNG yang
disimpan membaca frame video yang sama lewat FFmpeg lokal (maksimal sisi 1.920 piksel), bukan poster kecil.
Menyimpan menunggu frame selesai dibaca; kegagalan pembacaan dilaporkan tanpa membuat thumbnail kosong.
Desain lama dengan latar yang sudah dipilih tetap dipertahankan. Frame video juga bisa menjadi foto kecil
atau sumber penghapus latar. Tidak memakai API AI atau kredit untuk mengambil frame.

Prinsip utama: **apa yang terlihat dan terdengar di pratinjau harus sama dengan MP4 hasil ekspor.** Karena itu
semua aturan yang memengaruhi hasil ditulis di `src/shared/` dan dipakai dua sisi:

| Modul bersama | Isi | Dipakai pratinjau | Dipakai ekspor |
|---|---|---|---|
| `motion.ts` | gerak kamera (`cameraAt`/`cameraCss` dan `cameraPerspective`), transisi, durasi transisi | Player | exporter |
| `captions.ts` | gaya caption, 15 font + metriknya, pemenggalan baris, potongan caption, kotak rounded | Player | exporter (ASS) |
| `timeline.ts` | `voiceSpan`, `clipCaptionWords`, `musicSpan`, `splitNarration` | engine, Timeline | exporter, editing |
| `overlays.ts` | posisi (anchor numpad), gaya teks overlay | Player, OverlayPanel | exporter |
| `higgsfield.ts` | body permintaan model, durasi, resolusi | ModelSection | generation |
| `motionSound.ts`, `audioMix.ts` | bunyi gerak/transisi, jadwal, volume, trim dan fade | engine, Player, Timeline | exporter |

## Model timeline

```
Klip   [ 01 ][ 02 ][ 03 ]...      bersambung tanpa celah (magnetis), panjang = clip.durationMs
Caption  ▭▭ ▭▭ ▭▭                  dari kata narasi tiap klip (meta.words), mengikuti potongan suara
Suara  [~~~][~~~ ][~~]            milik klipnya: bisa dipotong dan digeser di dalam klip, terpotong di akhir klip
Musik  [==========]               satu file, posisi editor.musicStartMs..musicEndMs, mulai musicInMs di dalam lagu
Efek   [pop]    [whoosh]          potongan audio mandiri; efek bertumpuk mendapat baris terpisah
Overlay [logo.....] / [teks]      overlay yang waktunya bertumpuk otomatis pindah ke baris baru (overlayLanes)
```

Aturan edit (`renderer/src/pages/project/editor/Timeline.tsx`):

- **Tepi kanan klip**: panjang klip. Klip video tidak bisa lebih panjang dari sisa videonya
  (`video.durationMs - mediaInMs`).
- **Tepi kiri klip**: untuk video, memotong awal video (`mediaInMs`); untuk gambar, memendekkan klip dari awal.
- **Suara**: tepi kiri memotong awal suara tanpa menggeser sisanya (`voiceInMs` dan `voiceStartMs` naik
  bersama), tepi kanan memotong akhir (`voiceOutMs`), seret badan untuk memindahkan (`voiceStartMs`).
- **Caption**: tepi atau badan menggeser waktu kata potongan itu; disimpan lewat `assets:setWords` saat dilepas.
- **Musik dan overlay**: tepi untuk awal/akhir, badan untuk memindahkan.
- **Efek suara**: impor MP3/WAV/M4A/OGG lewat Editor → Musik → Tambah efek suara, ditempatkan di playhead.
- **Efek suara otomatis**: bunyi dari video animasi (`meta.motionSounds`) muncul sendiri di track yang sama lewat `allSoundEffects` di `shared/motionSound.ts`. Sakelarnya ada di panel Musik. Editan disimpan di `editor.motionSound.edits` sebagai selisih dari kejadian aslinya. Pratinjau hanya membuka elemen audio untuk bunyi dekat playhead, karena Chromium membatasi jumlah media player per halaman. Video yang belum diperiksa ditampilkan di panel Musik beserta tombol **Cari bunyi video**. Yang otomatis menunggu diperiksa adalah footage Higgsfield, Flow, impor lokal, dan render OpenMotion (adegannya kode bebas tanpa rencana bunyi); animasi lain mendapat bunyi awal dari rencananya sendiri. **Periksa ulang semua video** berlaku untuk semua video di timeline di semua format (`footageToRecheck`), termasuk animasi berencana, yang bunyinya lalu diganti hasil melihat videonya. Hanya Clipper yang punya alur bunyi sendiri. Waktu cuplikan dihitung per indeks dan berhenti 0,1 detik sebelum akhir, karena seek tepat di akhir klip panjang menghasilkan gambar kosong yang menggagalkan seluruh video.
- **Bunyi transisi otomatis**: tabel `TRANSITION_SOUNDS` memberi tiap transisi satu bunyi di awal klip berikutnya:
  `slideleft`, `slideup`, dan `zoomin` whoosh, `fadeblack` bass dalam (`subdrop`), `fadewhite` kilat (`flash`), dan
  `circleopen` pop. Ini berlaku juga untuk proyek yang hanya memakai gambar. `fade`/`cut` dan akhir proyek tidak diberi
  bunyi. `transitionSoundCues` dan `allSoundEffects` dipakai pemutaran, audition, dan ekspor. Durasi whoosh mengikuti
  transisi, dibatasi kedua klip dan sumber audio, dengan fade pendek; bunyi hantaman (bass, kilat, pop) diputar sampai
  ekornya habis supaya tidak terdengar terpotong. Whoosh dari video yang sudah berada dekat sambungan tidak ditumpuk lagi.
  Panel Transisi mempunyai sakelar untuk semua sambungan (`editor.motionSound.transitionOff`); sakelar induk
  Efek suara otomatis di Musik mematikan bunyi video dan transisi. Edit/hapus per bunyi memakai kunci
  `transition:<clipId>:<nextClipId>`, sehingga mengikuti perubahan durasi tanpa diterapkan ke pasangan klip lain.
  Duplikasi proyek memetakan kedua ID itu ke salinannya. `prepareMotionSounds` menyiapkan semua jenis di
  `TRANSITION_SOUND_KINDS` saat membuka editor atau ekspor langsung, supaya mengganti transisi tidak perlu membuka ulang
  editor: file perpustakaan jenis itu diutamakan, dengan WAV sintetis sebagai cadangan.
  Satu file bisa dipakai lagi atau diduplikat tanpa impor ulang. Klik item membuka volume, waktu mulai di video,
  titik masuk file, durasi, dan fade masuk/keluar. Tepi kiri ikut mengubah titik masuk file; tepi kanan dibatasi
  sisa sumber, dan efek tidak diulang. Potong (`S`) dan Hapus (`Delete`) berlaku pada efek yang dipilih.
- **Musik gratis**: Editor → Musik → **Buat musik gratis** menulis WAV stereo 48 kHz dengan `services/musicSynth.ts`
  (petikan senar Karplus-Strong, lonceng, pad, dan ketukan rendah) dalam empat suasana dari `shared/musicMoods.ts`. Panjangnya
  mengikuti total video, dibulatkan ke birama penuh lalu ditutup akor yang berdering ±2,5 detik. Hasilnya aset `music` biasa,
  jadi volume, ducking, fade, dan ekspor tidak membedakannya dari file impor. Seed acak disimpan di `meta.synthMusic`;
  seed yang sama selalu memberi byte yang sama. Tidak ada AI, jaringan, atau lisensi.
- **Fade musik**: kontrol masuk/keluar dalam tab Musik mengikuti potongan musik di timeline. Bawaan proyek lama
  tetap masuk langsung dan keluar selama 2 detik; pratinjau sekarang juga mengikuti fade akhir itu.
  `shared/audioMix.ts` membatasi fade sesuai durasi dan menyediakan envelope linear serta filter FFmpeg bersama.
  Fade yang saling bertumpuk dikalikan. Efek suara punya envelope yang sama, dengan volume sendiri.
- Tepi menempel (snap) ke playhead dan sambungan klip dalam radius 8 px. Skala timeline dibekukan selama menyeret.
- **Potong** (`S`/Ctrl+B): `clips:split` di `editing.ts` membelah klip di playhead. Titik potong digeser ke jeda
  antar kata terdekat; file suara dan teks narasi dibelah (`splitNarration`), dan bagian kedua memakai gambar/video
  yang sama dengan `mediaInMs` bertambah. Bagian pertama berakhir dengan transisi `cut`.
- **Hapus** (`Delete`): klip (dengan konfirmasi), suara (`clips:detachVoice`), potongan caption (kata dihapus),
  musik, overlay, atau transisi (menjadi `cut`).

## Pratinjau (`Player.tsx` + `engine.ts`)

- `usePlayback` menyimpan `t` (detik) dan `playing`; jam berjalan dengan `requestAnimationFrame`.
- `usePlaybackEngine` menyinkronkan elemen `<audio>` narasi (per klip, mengikuti `voiceWindow`) dan musik
  (mengikuti `musicSpan`). Volume di atas 0 dB tidak bisa diputar `<audio>`, jadi semua suara diturunkan bersama
  agar perbandingannya tetap benar.
- **Frame**: klip sebelum, sekarang, dan sesudah playhead selalu terpasang, berurutan, di wadah `isolate`. Klip
  berikutnya menunggu tersembunyi di titik mulainya, sehingga perpindahan klip tidak membuat elemen video baru
  (yang sempat menampilkan frame pertama sebelum seek). Klip yang sedang menunggu langsung diputar tanpa seek
  ulang (seek ulang menahan video sekitar 150 ms di sambungan).
- **Gerak kamera**: `cameraAt()` → `cameraCss()` (transform CSS) untuk gambar dan untuk video (`videoCamera`).
  Video yang diberi gerak kamera dibuat opasitas 0,999 agar tidak dijadikan overlay hardware.
- **Transisi**: `transitionStyles()` (`transitionStyle.ts`). Durasi = `transitionSecOf(klip)`, dibatasi panjang
  kedua klip yang disambung (sama dengan ekspor). Ekspor memakai `xfade` dengan nama di `TRANSITIONS.ffmpeg`
  (`fade`, `slideleft`, `zoomin`, `fadeblack`, `fadewhite`, `slideup`, `circleopen`). Kurva CSS-nya dibaca dari render
  `xfade` dua warna polos: celup hitam/putih mencapai warna penuh di sekitar 20% lalu memudar ke klip berikutnya
  (lapisan `veil` di atas kedua klip), dan lingkaran mulai membuka di sekitar 30% (`mask-image` radial di klip lama).
- **Audition** (`useAudition`): memutar ulang sebagian timeline **hanya di pratinjau**, tanpa menggeser playhead,
  narasi, atau musik. Sambungan yang punya bunyi juga memperdengarkannya melalui `useTransitionSoundAudition`
  dengan jadwal dan envelope yang sama dengan pemutaran/ekspor. Dipakai saat mengganti gerak kamera (satu klip) dan di panel Transisi (sambungan, termasuk
  mencoba jenis transisi lain saat kursor di atas pilihannya). Berhenti saat Putar, seek, ganti panel, atau klik
  pratinjau.
- **Caption**: dirender di DOM dengan font yang sama dengan ekspor; pemenggalan baris memakai
  `layoutCaptionLines` dengan lebar dari canvas, sehingga barisnya sama dengan ekspor.

## Ekspor (`src/main/exporter.ts`)

Sebelum render, dialog ekspor menampilkan dua pemeriksaan:

- **Periksa sumber hadis** (hanya proyek Hikmah hadis, `shared/hikmahCheck.ts`): teks Arab, terjemahan, nomor riwayat, link
  sunnah.com, dan cek otomatis atas narasi (terjemahan dikutip utuh, tidak ada nomor riwayat lain, kitab lain, sabda kedua,
  atau ayat). Ekspor terkunci sampai cek wajib lulus dan pengguna mencentang konfirmasi. `startExport` memanggil
  `hikmahExportProblem` yang sama, jadi ekspor lewat jalur lain juga ditolak.
- **Lisensi audio** (`shared/audioLicense.ts`): `audioInventory` mendaftar musik, efek (`allSoundEffects`, jalur yang sama
  dengan ekspor), dan narasi. Musik/efek buatan aplikasi, suara AI, dan suara asli video dianggap jelas asalnya; file impor
  dan perpustakaan efek perlu dicatat. Tidak memblokir ekspor; yang belum dicatat jadi catatan di paket upload, dan baris
  kredit (`audioCredits`) serta rujukan hadis masuk ke deskripsi.

1. **Rencana segmen** (`planSegments`): awal setiap klip dibulatkan ke frame utuh. Setiap segmen dirender
   `own + overlap + pad` frame (`pad` = 2 frame cadangan), supaya xfade tidak pernah kehabisan gambar.
2. **Render per klip** (2 sekaligus), H.264 tanpa audio:
   - jika akselerasi aktif, encoder GPU diuji lalu dibandingkan dengan CPU memakai maksimal 2 detik klip pertama
     beserta filter geraknya. GPU dipakai jika CPU tidak minimal 10% lebih cepat. Profil segmen memakai kualitas
     lebih tinggi daripada MP4 akhir karena akan dikompresi lagi. Jika GPU gagal, hanya klip tersebut diulang
     dengan CPU; klip berikutnya memakai CPU. Progres menampilkan encoder yang dipakai;
   - gambar: `-loop 1`, lalu `cameraChain`: scale+crop ke ukuran kerja (resolusi asli sumber, 1×–2× output),
     filter `perspective` untuk gerak kamera, scale ke ukuran output;
   - klip dengan beberapa gambar: jadwalnya dari `clipShots` (`shared/timeline.ts`): durasi klip dibagi rata,
     titik ganti digeser ke jeda antar kata terdekat (±0,6 dtk), tiap gambar minimal `MIN_SHOT_SEC`. Setiap gambar
     jadi input `-loop 1` sendiri dengan gerak kameranya (`shotCamera`: gambar genap membalik arah zoom/geser), lalu
     disambung `xfade=fade` selama `SHOT_FADE_SEC` di dalam segmen. Pratinjau (`Shots` di `Player.tsx`,
     `MotionPreview` di Storyboard) memakai jadwal dan `shotStyles` yang sama;
   - **posisi potongan** (`cropPos` di klip dan di tiap gambar tambahan): bagian gambar/video yang tampil kalau tidak
     pas bingkai (misalnya 16:9 di Shorts). Pratinjau memakai `object-position` (`cropCss`), ekspor memotong di
     tempat yang sama (`crop=W:H:(iw-ow)*x:(ih-oh)*y`, `cropOffset` di `cameraChain`). Diatur dengan menyeret pratinjau
     di tab Klip Editor (`CropDrag` di `Player.tsx`); pemilih titik fokus dan kartu Storyboard ikut posisinya;
   - gerak **Zoom ke titik** / **Mundur dari titik** (`focusin`/`focusout`, `shared/motion.ts`): zoom 1,3×/1,6×/2×
     (`focusZoom`) menuju `cameraFocus` (pecahan bingkai). `focusOffset` menaruh titik itu di tengah sejauh gambar
     masih menutup bingkai, jadi titik dekat tepi berhenti di tepi. Rumus yang sama ditulis sebagai ekspresi FFmpeg di
     `cameraPerspective`; `focusWindow` menggambar bingkai akhirnya di pemilih titik (`components/FocusPicker.tsx`).
     Rencana visual AI tidak memilih gerak ini, gerak kamera video tidak menawarkannya, dan salinan Shorts membuang
     titiknya (bingkai 9:16 memotong bagian lain);
   - gambar yang punya video (`ShotSpan.videoAssetId`): input video dari `mediaInSec` (gambar 1 = `clip.mediaInMs`),
     `fps` + `tpad` (frame terakhir ditahan kalau videonya lebih pendek), tanpa gerak kamera, lalu ikut rantai
     `xfade` yang sama. Pratinjau memutarnya hanya saat gambar itu tampil (`ShotVideo` + `useVideoSync`);
   - video: `-ss mediaIn`, `fps`, `tpad` (frame terakhir ditahan kalau video lebih pendek), gerak kamera opsional
     dengan cara yang sama.
3. **Penggabungan bertahap** supaya proyek dengan ratusan klip tidak kehabisan memori:
   - maksimal 8 segmen video dibuka sekaligus; kelompok digabung berulang sampai tersisa maksimal 8 input untuk
     pass terakhir. File perantara H.264 lossless 4:4:4 mempertahankan hasil transisi tanpa kompresi tambahan;
     offset `xfade` dihitung relatif ke awal kelompok, dengan overlap dan frame cadangan dari rencana yang sama;
   - narasi dicampur per 8 klip ke WAV float 48 kHz, lalu disambung. Suara yang melintasi batas kelompok ikut di
     kedua sisi pada posisi sampel yang sama. Buffer `adelay` hanya sepanjang kelompok, bukan seluruh proyek;
   - decoder dibatasi 1 thread per input dan filter 2 thread; encoder segmen memakai maksimal 4 thread,
     encoder CPU akhir maksimal 8 (disesuaikan CPU) agar jumlah thread tidak membengkak;
   - pass terakhir menyelesaikan rantai `xfade` antar kelompok, lalu menerapkan:
   - overlay gambar (`overlay` dengan `enable=between(t,...)`);
   - caption + teks overlay lewat filter `ass` (libass) dengan `fontsdir` berisi font bawaan;
   - audio: setiap suara `atrim` (potongan) → fade pendek kalau terpotong akhir klip → `volume` → `adelay`
     (posisi), lalu `amix`; musik `-stream_loop -1` → `atrim` mulai di `musicIn` → panjang → `volume` → fade
     masuk/keluar → `adelay` → kurva pengecilan dari `shared/ducking.ts` sebagai ekspresi `volume` (blok 5 ms), sama dengan
     yang diterapkan pratinjau: −9 dB saat narasi, −7 dB saat efek suasana; `loudnorm` −14 LUFS (opsional).
     Efek suara dirender terpisah dalam jendela 30 detik dan maksimal 8 input per proses, lalu dicampur setelah
     ducking musik; hanya efek suasana yang memicu ducking, efek pendek tidak. Offset sumber dan fase fade tetap sama saat melewati batas jendela.
   - Efek suara narator (`EditorSettings.voiceFx`, `src/shared/voiceFx.ts` + `src/main/voiceFx.ts`): Natural, Jernih,
     Podcast, Dramatis. Setiap rekaman suara dirender sekali oleh FFmpeg (EQ, kompresor, `alimiter`) ke
     `projects/<id>/fx/<assetId>-<efek>-v<VOICE_FX_VERSION>.wav`. Ekspor memakai file itu sebagai input suara, dan
     pratinjau memutar file yang sama (IPC `voiceFx:prepare`, hook `useVoiceFxUrls`), jadi yang didengar sama
     dengan hasil. Naikkan `VOICE_FX_VERSION` kalau filter diubah agar file lama dibuat ulang.
4. Hasil: MP4 (H.264 + AAC, `+faststart`), dan `.srt` opsional. Nama file yang sudah ada diberi akhiran `-2`, `-3`.
   Resolusi: 720p, 1080p, 2K (1440p, 2560×1440), 4K (2160p) lewat `outputSize`.
   **Percepat ekspor otomatis** aktif secara bawaan: render klip dan pass MP4 terakhir mencoba NVIDIA NVENC, Intel Quick Sync
   (termasuk Iris), lalu AMD AMF. `videoEncoder.ts` menguji sesi encoding sungguhan pada ukuran output, bukan hanya
   keberadaan codec. GPU dan CPU juga dibandingkan dengan 2 detik graph akhir ke output null; CPU dipilih jika
   minimal 10% lebih cepat pada cuplikan itu. Kalau tidak tersedia, gunakan libx264 preset fast; kegagalan sesi GPU
   saat render mengulang hanya pass terakhir dengan CPU. Filter gerak, resize, transisi, caption, dan audio tetap di CPU; perantara lossless tetap memakai jalur yang
   sama. Kualitas/ukuran kompresi bisa berbeda antar encoder. Matikan opsi ini untuk memakai CPU langsung.
   Progres penggabungan mengikuti waktu FFmpeg tiap kelompok dan durasi tiap tahap, disertai jam berjalan di dialog.
6. Pertajam gambar opsional (`ExportOptions.upscale`, `src/main/upscaler.ts`): sebelum segmen dirender, gambar klip
   yang lebih kecil dari ukuran output digambar ulang oleh Real-ESRGAN (realesrgan-ncnn-vulkan, GPU lewat Vulkan),
   satu per satu. Gaya 2D/3D memakai `realesr-animevideov3` dengan skala terkecil yang cukup (x2/x3/x4), gaya
   realistis `realesrgan-x4plus`. Hasilnya di-cache di `projects/<id>/upscaled/<assetId>-<model>-x<n>.png`, lalu
   `renderSegment` memakai file itu (bingkai dan gerak kamera tidak berubah; pratinjau tetap memakai aslinya, hanya
   detailnya yang berbeda). Kalau alat gagal, ekspor memakai gambar asli. Paket alat untuk Windows (±45 MB)
   atau macOS Intel/Apple Silicon (±52 MB) diunduh sekali dari Pengaturan ke `tools/realesrgan`.
   Checksum diperiksa sebelum ekstraksi dengan alat sistem. Di Mac, tile 128 dan satu worker menghemat memori;
   ekspor dan unduh gambar berbagi satu antrean GPU. Ekspor 1080p tetap bawaan, dengan pertajam gambar opsional
   dan mati saat dialog pertama dibuka. Untuk mencoba ilustrasi secara terpisah, gunakan Unduh → Tajam 2×.
5. Paket upload opsional (`ExportOptions.uploadKit`, `src/main/uploadKit.ts`): `<nama>-upload.txt` berisi judul,
   deskripsi + chapter, hashtag, tag, keterangan AI, dan catatan upload YouTube/Facebook.
   - Judul, deskripsi, tag, dan pengelompokan chapter ditulis LLM penyusun cerita (bahasa proyek).
   - Waktu chapter diambil dari `planSegments` yang sama dengan file (mulai klip yang dibulatkan per frame), lalu
     disaring ke aturan YouTube: mulai 0:00, minimal 3 bagian, tiap bagian ≥ 10 detik (`validChapters`).
   - Keterangan AI dihitung dari aset yang benar-benar dipakai klip (`provider !== 'local'`).
   - Kalau LLM gagal, isinya diambil dari judul dan sinopsis proyek dengan chapter rata ±45 detik; ekspor tidak
     pernah gagal karena paket ini. Dialog ekspor punya tombol *Buka paket upload* (IPC `export:openUploadKit`,
     hanya membuka `-upload.txt` di sebelah `.mp4`).
   - Bagian *Sumber* di deskripsi berisi sumber riset dari fakta yang dicentang, link pengguna, dan sumber cek fakta.
6. Daftar sumber (`writeSourceNotes` di `src/main/research.ts`): `<nama>-sumber.txt` selalu ditulis, terlepas dari
   pilihan paket upload, kalau proyek punya sumber riset atau sumber cek fakta. Isinya: daftar sumber bernomor, fakta yang
   dipakai dengan nomor sumbernya, fakta per klip (`research.usage`, dengan waktu mulai klip di file), dan klaim cek fakta.
   File memakai BOM + CRLF supaya Notepad menampilkannya dengan benar. Tombol *Buka sumber* di dialog ekspor
   (IPC `export:openSources`) hanya membuka file itu di sebelah `.mp4`.

### Caption di ekspor

- File ASS dibuat `buildAss`. Ukuran font dikonversi dengan metrik `cell` tiap font (libass mengukur font dengan
  winAscent+winDescent, CSS dengan em).
- **Kotak rounded**: libass hanya bisa kotak siku, jadi kotak digambar sendiri sebagai drawing ASS (`\p1`,
  `roundedRectPath`) di layer 0. Lebar teks diukur dari file TTF (`fontMetrics.ts`), dan baris dipecah dengan
  `layoutCaptionLines` yang sama dengan pratinjau.
- Kata yang sedang diucapkan diwarnai lewat event per kata (`\c`).
- **Kata per caption** (`EditorSettings.captionWords`, tab Caption): batas kata satu potongan caption, 1–5
  (`captionWordsOf`, bawaan `CAPTION_MAX_WORDS` = 5). Pratinjau (`useTimeline`) dan ekspor sama-sama mengirimnya ke
  `timelineChunks`. Pilihan **1 kata** dipakai untuk gaya video pendek yang cepat. File `.srt` sengaja tetap memakai
  potongan 5 kata, karena subtitle YouTube berisi satu kata per baris tidak bisa dibaca.
- **Posisi bebas** (`EditorSettings.captionPlace`, tab Caption): saat tab Caption terbuka, caption di pratinjau bisa diseret
  ke mana saja (menempel ke garis tengah dalam 2%). Yang disimpan adalah titik tengah blok teks dalam pecahan frame, dan
  `captionBlockAt` (`shared/captions.ts`) mendorong blok, kotak termasuk, kembali ke dalam frame. Pratinjau menaruh
  `div`-nya di titik itu, ekspor memakai `\an5\pos` di tengah blok dan menggambar kotak rounded di tempat yang sama.
  Memilih Atas/Tengah/Bawah menghapus `captionPlace`.
- **Label adegan** (`EditorSettings.sceneLabels`, tab Overlay): judul tiap klip tampil dalam kotak kecil di atas
  gambar. `sceneLabelOverlays` (`shared/overlays.ts`) mengubahnya jadi teks overlay biasa, jadi pratinjau dan ekspor
  menggambarnya seperti overlay teks lain, tapi label ini tidak disimpan di `overlays` dan tidak bisa diseret.
  `sceneLabelText` membuang akhiran "(2/3)" pada potongan klip cepat, melewati nama cadangan "Adegan N", dan memecah
  judul panjang jadi dua baris. Klip berurutan dengan label yang sama memakai satu overlay, supaya kotaknya tidak
  berkedip di setiap potongan. Naskah AI menulis judul adegan sebagai label 2–4 kata (skema `title` di `story.ts`).

## Thumbnail (langkah 5, `ThumbnailStep.tsx`)

- Toolbar: **Urungkan/Ulangi** (`Ctrl+Z`, `Ctrl+Shift+Z`/`Ctrl+Y`), **Duplikat** (`Ctrl+D`), dan **Hapus**
  (`Delete`). Riwayat lokal maksimal 80 perubahan per format; satu gerakan mouse menjadi satu langkah undo.
  Shortcut editor tidak mengambil alih undo saat kursor ada di kolom teks. Riwayat tidak disimpan lintas restart.
- **Gradasi gelap** punya saklar, empat arah, dan intensitas. Desain baru memulai gradasi dalam keadaan mati;
  desain lama tanpa field tambahan mempertahankan gradasi kiri (video) atau atas (Shorts) dan intensitasnya.
- **Warna per kata** menyimpan override menurut indeks kata. Mengubah isi teks menghapus override agar warna tidak
  pindah ke kata yang salah. Warna utama tetap berlaku untuk kata lain.
- **Layer** menggabungkan foto dan teks dalam urutan bawah-ke-atas (`layerOrder`), dilengkapi tampil/sembunyi,
  kunci, maju/mundur. Desain lama tetap menaruh foto di bawah teks. Layer tersembunyi tidak dirender atau dipilih
  lewat canvas; layer terkunci tidak dapat digeser, diubah ukurannya, atau dihapus lewat shortcut.
- Empat pegangan sudut mengubah ukuran secara proporsional. Saat menggeser, tepi/tengah objek dapat menempel pada
  garis tengah, margin 5%, dan objek lain; tahan **Alt** untuk mematikan penempelan. Garis bantu dan pegangan tidak
  ikut masuk ke file akhir.
- **Ambil objek tanpa latar/Hapus latar foto** menjalankan U²-NetP lokal lewat ONNX Runtime. Penggunaan pertama
  mengunduh model 4.574.861 byte dari rilis rembg ke `models/u2netp.onnx`; SHA-256 diverifikasi sebelum dimuat.
  DirectML dicoba pada Windows, dengan fallback CPU. Progres dan jam berjalan ditampilkan; gambar tidak diunggah.
  Hasil disimpan sebagai aset PNG baru dengan alpha asli dipertahankan. Bentuk **Transparan** menggambar siluet
  tanpa bingkai kotak. Model ringan ini mendeteksi objek menonjol; gambar ramai atau detail tipis bisa memerlukan
  penyuntingan tambahan. Tidak ada editor mask manual pada tahap ini.

- Digambar di renderer oleh **satu** fungsi canvas (`drawThumbnail` di `renderer/src/lib/thumbnail.ts`) untuk
  pratinjau, pratinjau kecil, dan file akhir (`renderThumbnail`, JPEG 1280×720 atau 1080×1920 untuk Shorts, di bawah
  2 MB). Jadi tidak ada aturan
  gambar yang ditulis dua kali; main hanya menyimpan file (`saveThumbnail` di `main/thumbnail.ts`).
- Gambar latar masuk ke canvas sebagai data URL (IPC `assets:dataUrl`), bukan `studio://`: gambar dari origin lain
  membuat canvas "tainted" sehingga tidak bisa disimpan, dan membuka protokol itu untuk semua origin berarti file
  proyek bisa dibaca konten web.
- Teks: font caption, ukuran relatif tinggi frame, garis tepi + bayangan. Baris yang terlalu lebar dikecilkan
  sampai 92% lebar, dan blok teks selalu dijaga di dalam frame (`layout`), termasuk saat digeser.
- Teks miring (`ThumbnailText.tilt`, −15° sampai 15°, berputar di titik tengah blok), huruf condong (`slant`, skew per
  baris karena font caption tidak punya italic), dan bayangan tebal (`shadow`, salinan hitam bergeser ke kanan bawah).
  Batas frame dan area klik memakai kotak luar blok yang sudah diputar. Tombol *Gaya viral* (`viralThumbnailTexts`)
  mengganti teks dengan tiga blok miring: kata pembuka putih besar, sisa judul kuning, dan baris emoji tanpa garis tepi.
  Emoji digambar dengan font emoji sistem lewat fallback canvas.
- Foto kecil (`ThumbnailDesign.photos`, `ThumbnailPhoto`): gambar proyek atau file impor, bulat (potongan persegi)
  atau kotak tumpul (rasio gambarnya), dengan bingkai berwarna dan bayangan. Urutannya mengikuti panel Layer, bisa
  digeser seperti teks (`photoBoxes`), dan ikut dipetakan ulang saat proyek diduplikat.
- Latar baru dari prompt: `generateThumbnailImage` (16:9, atau 9:16 untuk Shorts, lewat Higgsfield atau endpoint
  OpenAI, dengan lembar karakter sebagai referensi bila modelnya mendukung). Ide teks + prompt:
  `generateThumbnailIdeas` (LLM, 3 ide).
- **Thumbnail Shorts**: proyek 16:9 punya tab *Video 16:9* dan *Shorts 9:16*. Desain Shorts disimpan terpisah di
  `editor.shortsThumbnail` dan dirender 1080×1920 (`THUMB_SIZES`). Proyek 9:16 hanya punya satu thumbnail
  (`editor.thumbnail`) dengan ukuran 1080×1920. Di frame tegak, ukuran teks bawaan lebih kecil (ukuran relatif tinggi
  frame), judul di tengah atas, dan arah gradasi bawaan dari atas jika efek diaktifkan. Bagian bawah Shorts tertutup judul dan
  tombol pemutar.
- Versi tersimpan dibedakan dari orientasi file (`thumbnailVersions` di `shared/thumbnails.ts`, dipakai langkah 5 dan
  ekspor): di proyek 16:9, versi tegak milik Shorts.
- Saat ekspor dengan paket upload, versi terpilih (atau yang terbaru) disalin ke `<nama>-thumbnail.jpg`, dan untuk
  proyek 16:9 versi Shorts-nya ke `<nama>-shorts-thumbnail.jpg`. Tombol **Unduh** menyimpan versi terpilih di mana
  saja.

## Menambah fitur di editor: daftar periksa

- Aturan baru yang memengaruhi hasil? Tulis di `src/shared/` dan pakai di Player **dan** exporter.
- Nilai baru per klip? Ikuti [data-model.md](data-model.md#menambah-kolom-klip).
- Item timeline baru? Beri klik → tab Inspector, gaya pilih `SELECTED`, dan aksi Hapus di `EditorStep`.
- Uji ekspor: durasi video = jumlah durasi klip, durasi audio sama dengan video, cuplikan frame di sambungan.
