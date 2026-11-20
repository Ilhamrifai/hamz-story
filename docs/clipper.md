# Clipper

Format **Clipper** memotong satu video panjang (stream, podcast, tutorial) menjadi beberapa klip vertikal 9:16 siap
unggah. Idenya diambil dari [OpenShorts](https://github.com/mutonby/openshorts) (MIT), tetapi ditulis ulang untuk
aplikasi ini: tanpa Docker dan Python, memakai Whisper, FFmpeg, dan model AI yang sudah ada di Bang Story.

Proyek Clipper ditandai `editor.clipper` dan tidak memakai lima langkah proyek biasa. `ProjectPage` langsung menampilkan
`ClipperPage`, dan tabel `clips` proyek ini kosong: momennya disimpan di `editor.clipper.moments`.

## Alur

```
1. Sumber     file dari komputer, atau link lewat yt-dlp           main/clipper.ts, services/ytdlp.ts
2. Transkrip  subtitle otomatis situsnya (json3) atau Whisper      wordsFromJson3, whisperWords
3. Momen      model cerita membaca transkrip bernomor baris        findClipperMoments
4. Tata letak satu layar, dua layar, kotak kecil, utuh + blur      shared/clipper.ts (panelViews, fitViews)
   (opsional) satu layar mengikuti wajah                           services/faceDetect.ts, buildTrack, trackAt
   (opsional) zoom di momen reaksi                                 zoomAt, suggestClipperZooms
5. Teks       hook (kotak atau pita judul), subtitle, terjemahan   draw.ts, shared/captions.ts, translationBlock
6. Suara      efek suara saran AI dan musik latar                  suggestClipperSounds, musicGainAt, sound.ts
7. Render     satu proses FFmpeg per klip, 1080×1920 30 fps        renderMoment
8. Unggah     opsional, lewat Upload-Post                          services/uploadPost.ts
```

| Bagian | File |
|---|---|
| Aturan bersama (tipe, layar, potongan, terjemahan, kunci render) | `src/shared/clipper.ts` |
| Impor, transkripsi, momen, terjemahan, render, unggah | `src/main/clipper.ts` |
| Unduhan dari link | `src/main/services/ytdlp.ts` |
| Menyalin atau mengonversi video sumber (dipakai juga Roblox Story) | `src/main/services/videoImport.ts` |
| Klien Upload-Post | `src/main/services/uploadPost.ts` |
| Deteksi wajah (YuNet lewat ONNX Runtime) | `src/main/services/faceDetect.ts` |
| Halaman, daftar momen, pratinjau, panel | `src/renderer/src/pages/project/clipper/` |
| Gambar teks hook, banner, nama channel | `src/renderer/src/pages/project/clipper/draw.ts` |
| Suara pratinjau (musik dan efek mengikuti video) | `src/renderer/src/pages/project/clipper/sound.ts` |
| Tab Suara dan bagian Zoom | `src/renderer/src/pages/project/clipper/ClipperSound.tsx` |
| Timeline klip di bawah pratinjau | `src/renderer/src/pages/project/clipper/ClipperTimeline.tsx` |

## Sumber dan transkrip

Video sumber adalah aset `video` dengan `meta.clipperSource = true` di folder `clipper/` proyek. Yang terbaru dipakai
(`clipperSource`). Format yang tidak bisa diputar Chromium dikonversi sekali ke H.264 (`adoptVideo`).

Transkrip disimpan di samping videonya sebagai `<file video>.transcript.json` (baris `[teks, mulai, selesai]`), bukan di
`meta`, karena satu jam ucapan berisi sekitar sepuluh ribu kata. `meta.transcript` hanya memuat jumlah kata, sumber
(`whisper` atau `youtube`), dan bahasanya. Nama file mengikuti video, bukan ID aset, supaya proyek hasil duplikasi tetap
menemukannya.

- **Dari link**: `videoInfo` membaca judul, durasi, dan daftar subtitle. Kalau ada subtitle otomatis dalam bahasa asli
  video (`<bahasa>-orig`, atau `<bahasa>` bila itu bahasa videonya), file json3-nya diunduh bersama videonya dan langsung
  jadi transkrip. Subtitle hasil terjemahan otomatis tidak pernah dipakai. Kalau tidak ada, Whisper yang bekerja.
- **Whisper** berjalan per potongan 4 menit (`WHISPER_CHUNK_SEC`) supaya ada kemajuan yang terlihat dan bisa
  dibatalkan. Kata yang melewati batas potongan diambil dari potongan berikutnya.
- Impor adalah job `clipper` dengan `provider` `import` atau `transcribe`, di antrean `whisper`.

yt-dlp **tidak dibundel**. Pengguna memasangnya dengan satu klik: aplikasi mengunduh rilis terbaru dari GitHub yt-dlp
dan mencocokkan SHA-256-nya dengan `SHA2-256SUMS` rilis itu sebelum dipakai. Tombol *Perbarui* mengulang langkah yang
sama. Link diteruskan setelah `--`, jadi tidak bisa terbaca sebagai opsi.

## Momen

`transcriptLines` memecah transkrip menjadi baris bernomor (satu kalimat atau satu tarikan napas). Model menjawab dengan
**nomor baris awal dan akhir**, bukan detik. Dengan begitu potongan tidak bisa jatuh di tengah kata, dan jawabannya mudah
diperiksa. `cutFromLines` lalu melebarkan atau menyempitkan pilihan per baris sampai panjangnya 15 sampai 60 detik, dan
memberi sedikit jeda di kedua ujung tanpa menyentuh kata baris tetangga.

Video panjang dibaca per 700 baris (sekitar satu jam). Tiap bagian diminta lebih dari jatahnya, lalu yang terbaik dari
semua bagian diambil dan pilihan yang tumpang tindih dibuang. Judul, hook, dan caption ditulis dalam bahasa terjemahan
(kalau dipilih) atau bahasa videonya; alasan selalu berbahasa Indonesia.

Hasilnya dikembalikan ke renderer, yang menyimpannya di `editor.clipper.moments`. Proses utama tidak menulis ke
`editor_json`, karena autosave renderer akan menimpanya.

## Tata letak

| `layout.kind` | Isi |
|---|---|
| `single` | satu potongan 9:16 dari sumber |
| `split` | dua layar ditumpuk dari sumber yang sama; `splitAt` adalah tinggi layar atas |
| `pip` | layar pertama memenuhi frame dan layar kedua jadi kotak kecil di atasnya (`layout.pip`: titik tengah, lebar, bentuk) |
| `fit` | seluruh gambar di atas salinan yang diburamkan atau di atas hitam (`layout.fit`: `bg`, titik tengah, ukuran) |

Setiap layar punya `PanelCrop`: titik tengah (pecahan gambar sumber) dan zoom. `cropRect` mengubahnya jadi piksel sumber,
`panelViews` memasangkannya dengan tempatnya di frame. Pratinjau menggambar layar-layar itu dari **satu** elemen
`<video>` ke kanvas (`drawImage`); render memakai `crop` dan `scale` FFmpeg dari persegi yang sama.

*Atur otomatis dengan AI* (`suggestClipperLayout`) mengirim tiga frame ke model cerita, yang menjawab jenis adegan dan
dua kotak (webcam, isi layar). `layoutFromBoxes` mengubahnya jadi tata letak. Hasilnya titik awal yang lalu digeser
pengguna di pratinjau atau di peta sumber.

Gambar utuh (`fit`) bisa digeser dan diubah ukurannya: `fitRect` menghitung tempat seluruh gambar di ruang klip, dan
`fitViews` mengembalikan bagian yang masuk frame beserta potongan sumbernya, dipakai pratinjau (`drawImage`) dan render
(`crop` + `scale`, lalu `overlay` di atas salinan buram atau `pad` hitam). Gambar yang lebih kecil dari frame tidak bisa
keluar frame; gambar yang lebih besar selalu menutup lebarnya, jadi tidak ada strip kosong di sampingnya. Di panel,
"Utuh + blur" dan "Utuh + hitam" adalah bentuk `fit` yang sama dengan `fit.bg` berbeda. `layout.fit` baru disimpan
setelah diubah, supaya tata letak lama terbaca seperti semula.

Di klip dua layar, layar atas adalah wajah dan layar bawah isinya; di klip kotak kecil, isinya jadi gambar utama dan
wajah masuk kotak. Karena itu `withLayoutKind` menukar kedua layar (dan layar yang mengikuti wajah) saat bentuknya
diganti antara keduanya, dan *Atur otomatis dengan AI* mempertahankan bentuk kotak kecil kalau itu yang sedang dipakai.
Kotak kecilnya dipindah dengan menyeretnya di pratinjau.

**Pita judul.** Gaya hook `bar` memesan 15% tinggi frame di atas (`HEADER_SHARE`) untuk pita putih berisi teks hook.
`clipArea` mengembalikan ruang yang tersisa, dan semua layar disusun di ruang itu lalu digeser turun: pratinjau lewat
`area.top`, render lewat `pad=...:white`. Pitanya bagian dari tata letak, jadi tampil sepanjang klip (tidak mengikuti
*Lama tampil*). Tanpa teks hook, pitanya tidak ada dan klip memakai seluruh frame.

Tata letak proyek berlaku untuk semua klip. Satu klip bisa punya tata letak sendiri (`moment.layout`). Posisi hook dan
banner mengikuti tata letak **tiap klip** (`hookY`, `bannerY`) selama nilainya `null`; begitu digeser pengguna, nilainya
berlaku untuk semua klip.

## Kamera mengikuti wajah

`layout.follow` (0 atau 1) menandai layar yang mengikuti wajah; tanpa properti itu semua layar diam. Jalur kameranya
dilacak **per momen** dan disimpan di `moment.track` (`ClipperTrack`):

1. `trackClipperMoments` membaca potongan itu lima kali per detik (`TRACK_FPS`) lewat pipa FFmpeg, tiap frame dipaskan ke
   kotak 640×640, lalu `detectFaces` (YuNet) mengembalikan kotak wajah sebagai pecahan gambar sumber.
2. `buildTrack` (kode bersama, tanpa I/O) memilih **satu** wajah dan menyusun jalurnya:
   - Wajah dipilih dari beberapa detik, bukan satu frame: yang terlihat di sebagian besar waktu, mengutamakan yang ada di
     dalam layar sebagaimana ditaruh pengguna, lalu yang terbesar. Deteksi palsu yang berkedip kalah dari wajah yang menetap.
   - Setelah itu yang diikuti adalah wajah terdekat dari posisi terakhirnya, supaya dua orang di gambar tidak membuat
     kamera bolak-balik.
   - Kamera diam selama wajah masih dekat tengah (zona mati 20% ukuran layar). Kalau wajah keluar lebih dari 0,4 detik,
     kamera bergeser sekali dengan gerak halus; lompatan jauh (shot lain) jadi potongan langsung.
3. Hasilnya titik awal dan beberapa *ramp* (`at`, `len`, `dx`, `dy`). `trackAt` menjumlahkannya untuk pratinjau, dan
   `followCrop` menulis jumlah yang sama sebagai ekspresi `crop` FFmpeg, jadi keduanya bergerak persis sama.

Jalur punya `key` (`trackKey`: sumber, potongan, bentuk, zoom, dan posisi layar). Potongan atau layar yang berubah
membuatnya basi; pratinjau lalu menampilkan layar di posisi yang ditaruh, dan pelacakan diulang otomatis sesaat kemudian
(sekali per keadaan, supaya kegagalan tidak berulang terus). Render selalu melacak dulu klip yang jalurnya belum ada.

Model wajahnya (YuNet, lisensi MIT, 230 KB) diunduh saat pertama dipakai ke `<data>/models/face-yunet.onnx` dan
SHA-256-nya diperiksa setiap dimuat. Pelacakan berjalan di prosesor, sekitar 4 detik untuk klip 30 detik, tanpa kuota AI.

Batasannya: satu wajah per klip dan tidak tahu siapa yang sedang bicara; pada potongan gambar (cut) di video sumber,
perpindahan kamera bisa meleset sampai 0,2 detik karena wajah hanya dilihat lima kali per detik.

## Zoom

`moment.zooms` berisi rentang (`at`, `len`, detik klip) tempat gambar lebih dekat. Zoom adalah **potongan langsung**
(jump cut), bukan gerak halus, seperti video pendek pada umumnya:

- Satu layar dan dua layar: layar yang di-zoom (`punchPanel`: satu-satunya layar, atau layar yang mengikuti wajah)
  memotong bagian sumber yang lebih kecil, sebesar `settings.zoom.punch`.
- Kotak kecil: kotaknya membesar `settings.zoom.pip` kali dari pojok terdekatnya (`pipFrame`), jadi tidak meluncur
  melintasi gambar. Ini cara menonjolkan reaksi facecam.

`panelViews(..., zoom)` memberi layar keadaan zoom; pratinjau memakainya saat `zoomAt` benar, dan render membuat layar
versi zoom di samping versi biasa lalu menampilkannya dengan `overlay ... enable='gte(t,a)*lt(t,b)+...'` dari angka yang
sama. *Saran zoom dari AI* (`suggestClipperZooms`) mengirim frasa bernomor dan model menjawab baris pertama dan terakhir
tiap zoom (reaksi, punchline, kalimat kunci); paling banyak satu zoom per 8 detik dan tidak pernah di baris pembuka.

## Suara: efek dan musik

**Efek suara** disimpan per klip di `moment.sounds` (`kind`, `at`, `why`). Jenisnya ada di `CLIPPER_SOUNDS`: dentuman,
pop, klik, ding, riser, whoosh, dan *hening sesaat* (bukan bunyi: musik menghilang di sekitar kata itu).
`suggestClipperSounds` mengirim frasa bernomor dan panduan kapan tiap bunyi cocok (pembuka, detail penting, menjelang
jawaban, reveal, punchline, pergantian adegan). Model menjawab baris dan **kata** tempat bunyi jatuh, jadi waktunya
diambil dari transkrip, bukan ditebak model; riser ditaruh sebelum katanya. Jumlahnya dibatasi (sekitar satu per 5
detik, jarak minimal 1,5 detik), karena terlalu ramai lebih buruk daripada kosong. Jawaban yang sama membawa detik
musik masuk (`musicStart`, setelah kalimat hook) dan suasana musik yang disarankan.

File bunyinya dibuat saat pertama dibutuhkan (`ensureClipperSounds`, aset audio dengan `meta.clipperSound`): file dari
perpustakaan bunyi pengguna kalau ada, kalau tidak bunyi sintetis bawaan (`motionSynth.ts`, termasuk `riserWav`).

**Musik latar** memakai `editor.musicAssetId` dan `editor.musicVolumeDb` seperti editor (file sendiri atau musik buatan
aplikasi), berlaku untuk semua klip. Bentuk volumenya satu fungsi, `musicGainAt`: nol sebelum `musicStart`, naik pelan
1 detik, menghilang di sekitar tiap *hening sesaat*, dan turun di 1,2 detik terakhir. `musicGainExpr` menulis rumus yang
sama sebagai ekspresi filter `volume` FFmpeg (diuji suku demi suku di `check-clipper.cjs`).

**Pratinjau = render.** Render meratakan ucapan ke -14 LUFS, sedangkan pratinjau memutar video sumber apa adanya. Supaya
perbandingan ucapan, musik, dan efek sama, `clipper:loudness` mengukur kerasnya potongan itu dan `previewLevels`
menggeser musik dan efek (atau mengecilkan videonya) sebesar selisihnya. `sound.ts` memutar musik mengikuti detik klip
dan membunyikan efek yang terlewati di antara dua frame.

## Timeline

Di bawah pratinjau ada timeline klip (`ClipperTimeline.tsx`) dengan tampilan timeline editor: baris Subtitle, Zoom, Efek
suara, dan Musik pada satu sumbu waktu, dengan playhead. Ia tidak menyimpan apa pun sendiri; yang diubah adalah bidang
momen yang sama dengan tab Suara dan bagian Zoom (`moment.sounds`, `moment.zooms`, `moment.musicStart`).

- Klik atau seret di area kosong memindahkan playhead; klik potongan subtitle melompat ke sana.
- Efek suara dan zoom digeser untuk memindahkan; tepi zoom ditarik untuk mengubah panjangnya; batang musik digeser
  untuk mengatur kapan musik masuk. *Hening sesaat* digambar selebar rentang musiknya menghilang (`hushSpan`).
- Tombol tambah efek dan tambah zoom bekerja di posisi playhead; Delete menghapus yang dipilih; klik dua kali membuka
  panel pengaturannya.
- Urutan elemen di DOM mengikuti ID, bukan waktu: array diurutkan ulang saat digeser, dan elemen yang berpindah tempat
  di DOM akan kehilangan *pointer capture* di tengah seretan.

Timeline bisa disembunyikan (pilihan diingat di `localStorage`); saat tersembunyi, bilah putar kembali berisi slider.

## Teks

- **Hook, banner, nama channel** digambar sekali oleh renderer di kanvas 1080×1920 (`draw.ts`). Pratinjau menampilkan
  kanvas itu, dan render menerima piksel yang sama sebagai PNG (`ClipperLayers`). Karena itu emoji tetap berwarna
  (libass tidak bisa) dan tidak ada dua implementasi yang bisa berbeda.
- **Subtitle** memakai sistem caption proyek biasa: `resolveCaption`, `timelineChunks`, komponen `Caption` di pratinjau,
  dan `buildAss` di render. Pengaturannya `editor.caption*`, sama seperti editor.
- **Terjemahan** (`translateClipperMoments`): kata-kata momen dipecah jadi frasa (`translationPhrases`), satu permintaan
  per klip. Hasilnya disimpan di momen dengan `key` dari potongan dan bahasanya; potongan yang digeser membuatnya basi.
  Baris terjemahan diletakkan `translationBlock`, dipakai pratinjau (DOM) dan render (ASS) dengan pemenggalan yang sama.
  Baris pertamanya menetap di `translationY` dan baris tambahan turun ke bawah, supaya tidak naik menutupi subtitle.

## Render

`renderMoment` menjalankan satu FFmpeg per klip: `-ss`/`-t` sebelum input, layar dari `panelViews` atau `fitViews`, lalu
PNG lapisan, lalu `ass`. Encoder GPU diuji sekali per sesi aplikasi dan kembali ke CPU kalau gagal.

Audio: ucapan diratakan dengan `loudnorm` ke -14 LUFS. Musik diulang (`-stream_loop -1`), ditunda sampai `musicStart`,
dan dibentuk `musicGainExpr`; tiap efek suara adalah satu input yang ditunda ke detiknya (`adelay`). Semuanya dicampur
dengan `amix normalize=0` lalu limiter, jadi ucapan tetap di levelnya dan tidak ada yang dinormalkan ulang.

Hasilnya aset `export` di `clipper/out/` dengan `meta.clipperMoment` dan `meta.renderKey`. File yang sama muncul di
folder ekspor dengan nama terbaca (`<folder ekspor>/<judul proyek>/01 Judul klip.mp4`) lewat **hard link**, atau salinan
kalau beda drive. `momentRenderKey` merangkum semua yang menentukan gambar dan suara klip; daftar momen membandingkannya
untuk menandai klip yang *Berubah* sejak render terakhir. Judul dan caption tidak ikut, karena tidak mengubah videonya.

Render adalah job `clipper` dengan `provider = 'render'` di antrean `export`; `job.shotId` berisi ID momennya.

## Upload-Post

Kunci disimpan sebagai penyedia `upload-post` (terenkripsi, seperti kunci lain). Pengaturan menyimpan profil
(`uploadPostUser`) dan jejaring yang terakhir dicentang (`uploadPostPlatforms`).

`uploadVideo` mengirim `POST /api/upload` dengan `async_upload=true` dan `request_id` buatan aplikasi, lalu menanyakan
`GET /api/uploadposts/status` tiap 10 detik sampai selesai. `request_id` yang sama dikirim sebagai `Idempotency-Key`,
supaya jawaban yang hilang di jalan tidak membuat klip terunggah dua kali. Hasil per jejaring disimpan di
`meta.uploads` aset klipnya. TikTok dan Instagram tidak punya judul: caption dikirim sebagai `tiktok_title` dan
`instagram_title`.

Batas paket gratis Upload-Post: 10 unggahan per bulan, dan TikTok tidak termasuk.

## Menguji

```bash
node scripts/check-clipper.cjs      # aturan bersama, tanpa jaringan
```

Dev harness: `{ "main": "clipper", "file": "C:/video.mp4", "language": "en" }` membuat proyek Clipper dari file (tanpa
dialog), menunggu impor dan transkripsi selesai, lalu mencatat hasilnya ke `STUDIO_LOG`. `STUDIO_UPLOAD_POST_URL`
mengarahkan klien Upload-Post ke server tiruan lokal (hanya mode pengembangan).

Yang perlu diperiksa setelah mengubah render atau tata letak: ambil screenshot pratinjau di satu detik, ekspor klipnya,
lalu bandingkan dengan frame MP4 di detik yang sama.
