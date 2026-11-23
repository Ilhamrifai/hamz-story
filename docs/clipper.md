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

**Jenis momen** berada di dekat **Cari lagi**. Pilihan Otomatis (awal), Kocak, Konyol / Absurd, Edukasi / Tips,
Motivasi, Pencapaian, Senjata baru, Kendaraan baru, dan Berpotensi viral disimpan di `editor.clipper.momentSearch`. Otomatis eksklusif; kategori lain
bisa dipilih bersama (OR). Melepas pilihan terakhir kembali ke Otomatis. Jumlah klip tetap memakai kontrol sebelumnya.

`findClipperMoments` selalu membaca ulang seluruh transkrip **sumber**, bukan daftar klip lama. `clipperMomentSearch.ts`
mencari kandidat per 700 baris dengan tumpang tindih konteks 65 detik, lalu memeringkat kandidat dari seluruh bagian.
Model menerima aturan kategori saat penemuan, pemeriksaan, dan pemeringkatan. Mendiskusikan, menginginkan, mengingat,
atau kehilangan senjata/kendaraan tidak membuktikan mendapat yang baru. Kandidat harus menunjukkan kejadian, payoff,
kategori, identitas kejadian, dan bukti: kutipan yang benar-benar ada di baris transkrip atau gambar yang disediakan.
Pemeringkatan terpisah menerima konteks transkrip kandidat untuk memeriksa klaim dan menghapus kejadian/replay berulang.

Kocak mempertahankan celetukan/salah paham/timing dialog sampai punchline dan reaksi; ID `funny` tetap kompatibel
dengan pilihan Lucu yang sudah tersimpan. Konyol / Absurd (`absurd`) mencari kejanggalan dengan konteks sebelum
kejadian; kejadian visual saat streamer diam memerlukan bukti gambar. Edukasi / Tips (`education`) harus memberi
satu pengetahuan/cara yang didukung cuplikan, dari masalah sampai jawaban; tebakan streamer tidak cukup.
Satu kejadian dapat punya beberapa label. Kandidat kejadian yang sama digabung beserta rentang pendukungnya hanya
jika muat dalam satu potongan utuh; label dari cuplikan/replay jauh tidak ditempelkan tanpa adegan pendukung.

`transcriptLines` memecah transkrip menjadi baris bernomor. Model menjawab dengan **nomor baris awal/akhir, kejadian,
dan payoff**, bukan detik. `completeMomentCut` mempertahankan pemicu/punchline atau aksi/hasil/reaksi pertama,
melebar sampai akhir kalimat/jeda dan memberi padding yang tidak menyentuh ucapan tetangga. Kandidat yang melebihi
60 detik ditolak alih-alih memangkas payoff; target minimal 15 detik tetap dapat lebih pendek jika konteksnya cukup.
Potongan akhir yang bertumpuk dan kejadian yang sama tidak dipakai dua kali.

**Cek gambar video** opsional dan awalnya mati agar alur lama tetap berbasis transkrip. Saat aktif, delapan frame
bertanda waktu disampel merata per bagian sumber, lalu hingga lima frame per kandidat memeriksa konteks/kejadian/hasil.
Pemeriksaan kandidat dibatasi pada shortlist global maksimal dua kali jumlah klip yang diminta. Model vision memakai
jalur penyusun cerita yang sama; model yang tidak mendukung gambar perlu diganti atau opsi ini dimatikan.
Frame dapat membantu melihat notifikasi unlock/mission atau perubahan di layar, tetapi sampel jarang dapat melewatkan
kejadian singkat. Audio mentah tidak dikirim; ucapan dianalisis lewat transkrip. Tidak mengklaim mendengar tawa/efek
yang tidak dianalisis. Bukti kurang menghasilkan penolakan, bukan kategori buatan.

Hasil IPC memuat `moments` dan ringkasan. Setiap momen baru mempunyai `categories`; judul, hook, dan caption memakai
bahasa terjemahan (kalau dipilih) atau bahasa video, dan `reason` satu kalimat Indonesia tentang kejadian serta daya
tariknya. `momentSearchReport` menyimpan jumlah yang diminta/ditemukan, pilihan, sumber dan ringkasan; 3 dari 8 maupun
0 dari 8 adalah hasil valid, disertai penjelasan di panel Momen. Klip lama tidak diberi kategori secara spekulatif.

Pencarian menggunakan `generateJson` dan model penyusun cerita aktif di **Pengaturan → Kunci API dan model**,
termasuk jalur ChatGPT (9router). Token mengikuti panjang transkrip, permintaan penemuan/pemeringkatan/pemeriksaan,
serta gambar bila diaktifkan. Whisper lokal tidak menggunakan kuota LLM. Potensi viral adalah penilaian editorial,
bukan jaminan jumlah view atau monetisasi.

Hasilnya dikembalikan ke renderer, yang menyimpannya di `editor.clipper.moments`. Proses utama tidak menulis ke
`editor_json`, karena autosave renderer akan menimpanya.

## Tata letak

| `layout.kind` | Isi |
|---|---|
| `single` | satu potongan 9:16 dari sumber |
| `split` | dua layar ditumpuk dari sumber yang sama; `splitAt` adalah tinggi layar atas |
| `pip` | layar pertama memenuhi frame dan layar kedua jadi kotak kecil di atasnya (`layout.pip`: titik tengah, lebar, bentuk) |
| `fit` | seluruh gambar di atas salinan yang diburamkan atau warna polos (`layout.fit`: `bg`, titik tengah, ukuran); opsi Rectangle menambahkan sudut membulat |

**Layar → Bentuk klip → Rectangle** memakai `layout.fit.shape = 'rectangle'`. Bawaannya latar putih,
lebar 90%, posisi vertikal 38%, dan lengkung sudut 36 px pada output 1080p. Video mengikuti rasio sumber;
ukuran, posisi, lengkung sudut (0–120 px), dan latar putih/hitam/blur bisa diatur, termasuk khusus per momen.
Judul tetap diatur lewat tab Teks. `fitViews` memberi kotak asli dan radius yang sama untuk Canvas dan ekspor;
mask PNG statis FFmpeg dibuat dengan `rectangleAlpha`. Sudut dihitung pada gambar sebelum dipotong oleh kanvas,
agar gambar yang diperbesar tidak mendapat sudut palsu di batas potongan. Tata letak lama tetap tanpa mask.

`node scripts/check-clipper-rectangle-ui.cjs` menguji UI 1180×720, penyimpanan/pembukaan ulang, pengaturan per klip,
ekspor MP4 pada tiga latar, sudut nol, gambar melampaui kanvas, serta lapisan banner/hook sesudah input mask.
Piksel sudut, durasi audio, dan ekspor demo diperiksa dengan FFmpeg; semua memakai data sementara tanpa API.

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

### Sumber multi-kamera: lompat tepat di frame pergantian

Podcast yang sudah diedit dari beberapa kamera berganti shot sendiri tiap pembicara berganti. `sourceCuts` (main)
membaca potongan itu pada laju render (`CLIPPER_FPS`) dan mencatat frame yang gambarnya berubah besar (`scene` di atas
0,25) sebagai waktu potong. `buildTrack(samples, view, cuts)` lalu menyusun jalur **per shot**: wajah dipilih ulang di
tiap shot, kamera langsung berdiri di tempat wajah itu menetap, dan di antara dua shot ada satu lompatan sepanjang
0,001 detik yang jatuh setengah frame sebelum frame pertama shot baru. Gerak halus di dalam shot tidak boleh melewati
potongan. Waktu potongnya disimpan di `track.cuts`.

`settings.cutFlash` menyalakan kilatan cahaya di tiap `track.cuts`: `cutFlashAt` (pratinjau, `fillRect` di atas
layar) dan `cutFlashExpr` (render: sumber warna 16×16 yang alfanya dihitung `geq`, direntangkan lalu di-`overlay`
hanya selama kilatan). Kilatan menutup layar saja, di bawah hook dan subtitle.

Batasannya: satu wajah per shot dan tidak tahu siapa yang sedang bicara, jadi di shot lebar berisi beberapa orang
pilihannya bisa jatuh ke orang yang diam. Jalur yang dilacak sebelum fitur ini tidak punya `cuts`; *Lacak ulang*
mengisinya. Tanpa waktu potong (pembacaan gagal), perpindahan kamera bisa meleset sampai 0,2 detik karena wajah hanya
dilihat lima kali per detik.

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

## Fokus suara streamer

**Suara → Fokus suara streamer** memproses satu momen dengan RNNoise lokal melalui filter FFmpeg `arnndn`.
Kekuatan Ringan/Sedang/Kuat mencampur hasil peredaman sebesar 45%/75%/100%. Model voice
[leavened-quisling](https://github.com/GregorR/rnnoise-models/tree/master/leavened-quisling-2018-08-31)
(297.041 byte) diunduh sekali ke `models/voice-focus-lq.rnnn`; ukuran dan SHA-256 diperiksa sebelum dipakai.
Audio tidak dikirim ke layanan. Ini peredaman bising, bukan pemisahan identitas pembicara: dialog karakter game
masih bisa terdengar, dan hasil terhadap musik/efek game bergantung rekaman.

Job `clipper` dengan provider `voice-focus` masuk antrean `export`, mendukung pembatalan, dan menyimpan WAV terpisah
di `clipper/voice/`. Delay satu frame RNNoise (480 sampel pada 48 kHz) dipotong, audio diratakan ke target Clipper,
lalu dipad/dipotong sesuai durasi momen. Ekspor memakai WAV itu tanpa normalisasi kedua. Pratinjau membisukan sumber
video dan menyinkronkan WAV lokal terhadap waktu di dalam klip, termasuk saat seek, jeda, dan pergantian Asli/Hasil.

`moment.voiceFocus` menyimpan kekuatan dan pilihan aktif; `meta.clipperVoiceFocusKey` mengikat hasil ke path sumber,
batas potongan, kekuatan, dan versi mesin. Path tetap sama saat proyek diduplikasi. Perubahan sumber/potongan/kekuatan
membutuhkan hasil yang cocok; render menolak hasil yang hilang alih-alih diam-diam mengekspor audio berbeda.
Main hanya menerbitkan aset/job; renderer mengaktifkan hasil setelah memeriksa bahwa permintaannya masih cocok.
Pilihan **Asli/Hasil** berlaku untuk pratinjau dan ekspor, bukan hanya untuk mendengarkan perbandingan.

## Menguji

Preset **Teks → Teks hook → Kutipan berita** menampilkan huruf kapital tebal rata kiri, latar putih terpisah per
baris, serta ikon kutipan hijau. Isi teks tetap milik masing-masing momen (tab Klip); Enter mempertahankan pemisahan
baris, sedangkan baris panjang dibungkus otomatis. Ukuran, posisi, dan lama tampil memakai kontrol hook yang sama.
Tanpa posisi manual, kutipan diletakkan di 58% tinggi frame, atau mengikuti sambungan untuk dua layar.
`quoteHookLayout` di shared menentukan geometri; pratinjau dan ekspor memakai PNG `drawHook` yang sama.
Di tab **Teks**, teks hook bisa diseret kanan/kiri dan atas/bawah langsung pada pratinjau; tombol panah
menggeser 4 piksel (Shift: 20 piksel). `hook.x` menyimpan pusat horizontal blok, sedangkan `hook.y` pusat vertikal.
Posisi berlaku untuk semua klip. Tombol **Kembalikan ke posisi otomatis** menghapus kedua posisi manual.
`floatingHookLayout` dan `moveHookBlock` menyamakan batas seret dengan gambar ekspor. Pita atas tetap mengikuti
ruang judulnya; pegangan seret hanya muncul saat hook terlihat dan tab Teks aktif.
`node scripts/check-clipper-quote-ui.cjs` memeriksa kontrol dan penyimpanan, kesamaan PNG pratinjau/ekspor, teks yang
hilang sesuai durasi, serta MP4 klip dan demo dengan data sementara tanpa jaringan.

```bash
node scripts/check-clipper.cjs      # aturan bersama, tanpa jaringan
node scripts/check-clipper-moments.cjs # pencarian sumber, kategori, bukti, deduplikasi, potongan, model tiruan
node scripts/check-clipper-moments-ui.cjs # setelah build: UI/IPC/LLM, frame FFmpeg, hasil dan buka ulang; tanpa API
node scripts/check-clipper-voice-ui.cjs # RNNoise asli, rekaman SAPI + bising sintetis, UI, seek, cache dan ekspor
```

Uji Fokus suara memakai profil sementara, memeriksa penolakan model rusak, coba ulang, deduplikasi/pembatalan,
hasil basi, duplikasi proyek, penurunan rasio bising/ucapan, kompensasi delay, dan kesamaan audio WAV dengan MP4.
Model asli diambil sekali ke cache pengujian jika belum ada; tidak memerlukan akun atau kuota API.

Dev harness: `{ "main": "clipper", "file": "C:/video.mp4", "language": "en" }` membuat proyek Clipper dari file (tanpa
dialog), menunggu impor dan transkripsi selesai, lalu mencatat hasilnya ke `STUDIO_LOG`. `STUDIO_UPLOAD_POST_URL`
mengarahkan klien Upload-Post ke server tiruan lokal (hanya mode pengembangan).

Yang perlu diperiksa setelah mengubah render atau tata letak: ambil screenshot pratinjau di satu detik, ekspor klipnya,
lalu bandingkan dengan frame MP4 di detik yang sama.


## Impor efek asli untuk saran AI

Di **Suara → Perpustakaan efek asli**, gunakan **Impor file efek** (bisa beberapa file) atau
**Impor folder efek**. WAV, MP3, OGG, M4A, AAC, FLAC, dan OPUS didukung; maksimal 50 MB per file,
500 file unik per perpustakaan, dan penelusuran folder sampai lima tingkat. File disalin ke
`<data>/sound-library/clipper/<kategori>/`; file sumber tetap di tempatnya. Duplikat isi dilewati.

Kategori awal direkomendasikan dari nama file: transisi, kejutan, reaksi kocak, canggung/bingung,
tegang/gagal, berhasil/hadiah, angka/hitungan, dialog meme, dan sensor. Nama yang belum jelas masuk
**Perlu ditinjau**, yang tidak ditawarkan ke AI. Buka **Atur kategori dan kegunaan**, dengarkan,
lalu koreksi kategori/catatan dan tekan **Simpan kegunaan**. Perubahan ini disimpan sebagai metadata
`kegunaan.json`; tidak memindahkan file yang sudah diimpor. **Buka folder** juga menyediakan
`PANDUAN-EFEK.md` dengan rekomendasi penggunaan setiap kelompok.

**Minta saran AI** membaca transkrip klip dan katalog nama/kategori/kegunaan efek; belum mendengarkan
isi audio atau melihat video untuk permintaan suara ini. Jika ada efek impor yang siap, AI hanya
boleh memilih file tersebut atau hening. Tidak ada penggantian diam-diam ke bunyi sintetis.
Jika belum ada file impor, perilaku bunyi bawaan tetap tersedia; jika semua impor perlu ditinjau,
kategorikan dahulu. Impor dan dengarkan diproses lokal, sedangkan saran memakai model AI teks aktif
(satu permintaan per klip), bukan kredit TTS atau generasi suara.

Pilihan memakai kata persis dari transkrip dan alasan spesifik. Kata/file yang tidak tersedia dibuang.
Dialog meme hanya dipasang setelah kata jika jedanya cukup panjang untuk seluruh efek. Kamu tetap
bisa memilih file sendiri di **Jenis bunyi**, menggeser waktu, mendengarkan, dan menghapusnya.

Audio diproses hanya saat dipakai: hening awal dibuang, maksimal delapan detik awal yang terdengar,
lalu volume disamakan. Salinan WAV per proyek dipakai oleh pratinjau dan ekspor; tetap tersedia
setelah folder sumber/perpustakaan dipindahkan dan setelah proyek diduplikasi. `fileKey` berbasis
SHA-256 isi, sedangkan `kind` tetap menentukan aturan volume. Pemilihan bersama di `clipperSoundKey`.

Verifikasi: `node scripts/check-clipper-sounds-ui.cjs` menjalankan Electron dengan data sementara,
dialog dan AI tiruan, impor/deduplikasi, edit kegunaan, pilihan manual/AI, pemutaran file yang sama,
persistensi/duplikasi, ekspor setelah file perpustakaan dihapus, dan pemeriksaan frekuensi/waktu
efek di MP4. Skrip juga mengekspor proyek demo biasa tanpa layanan AI.
