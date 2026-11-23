# Alur produksi

## Video affiliate

Beranda menyediakan pilihan **Cerita / edukasi** dan **Video affiliate**. Mode affiliate memulai format 9:16,
durasi 30 detik dan gaya sinematik; semua pilihan tetap bisa diubah. Brief berisi nama produk, manfaat/fitur,
target pembeli, ajakan membeli, serta tampilan talent+produk, produk saja, atau talent memperagakan.
Foto produk bisa ditambahkan langsung di beranda sebelum proyek dibuat atau di langkah Ide (maksimal tiga,
PNG/JPG/WebP, 20 MB/foto). File asli disalin ke folder proyek; unggah lokal tidak membuat job AI.
Urutan foto menentukan acuan utama. Referensi gambar mengikuti batas model: gambar adegan pertama,
foto produk, lembar pemeran, lalu contoh gaya. Foto produk tidak masuk ke lembar karakter atau thumbnail.
Di **Rekomendasi gerak**, foto asli juga bisa dipasang langsung pada gambar terpilih tanpa generasi ulang.

Gaya jualan bawaan **Masalah → demo → solusi** dilengkapi alternatif demo langsung, rekomendasi santai,
dan sorotan detail. Prompt tiap gaya bisa diedit sebelum membuat naskah; mengganti gaya mengisi ulang prompt.
Dasar riset dan batas penerapannya ada di [riset gaya jualan affiliate](research/affiliate-sales-styles.md).
Brief tersimpan di `project.editor.affiliate` (JSON proyek), juga bisa diedit di langkah Ide. Proyek lama
tanpa field ini tetap memakai alur cerita biasa; tidak ada migrasi database baru.

Penyusun naskah menerima brief sebagai data dan diarahkan ke pembuka → manfaat → demonstrasi → ajakan membeli,
tanpa mengarang harga, diskon, hasil penggunaan atau testimoni. Penyusun visual mengikuti pilihan talent/produk;
foto/video barang asli juga bisa diimpor per gambar melalui Storyboard agar detail produk tidak bergantung pada gambar AI.

Tombol **Rekomendasi gerak** tersedia pada gambar utama dan gambar lanjutan. AI (`story:motionAdvice`) memberi dua
pilihan beserta alasan berdasarkan naskah/deskripsi, bukan pemeriksaan piksel: gerak kamera lokal dan video Flow.
Rekomendasi tidak mengubah proyek atau membuat video. Pengguna bisa mengubah preset/kekuatan lokal atau prompt
Flow. **Terapkan gerak lokal** memakai aturan kamera bersama yang sudah digunakan pratinjau dan ekspor.
**Buat video di Flow** (`generate:flowVideo`) menyimpan prompt dahulu lalu mengantrekan hanya gambar terpilih,
tanpa mengganti penyedia global. Harga dan batas kredit mengikuti backend Flow yang sudah ada.
Gambar lanjutan memakai durasi bagiannya sendiri dan hasilnya tidak mengganti gambar pertama. Perubahan sumber
saat menunggu antrean menghentikan job sebelum submit; perubahan selama generasi membuat hasil tetap sebagai versi
tanpa mengganti gambar terbaru. Periksa logo, tulisan, bentuk barang dan tangan pada hasil Flow sebelum digunakan.

## Alur umum

Satu proyek melewati empat langkah (`Project.step`): **1 Ide → 2 Naskah → 3 Storyboard → 4 Editor**, lalu ekspor.

```
Ide cerita ──LLM──► Naskah (adegan + narasi) ──LLM──► Rencana visual per adegan
                                                     │
            ┌────────────────────────────────────────┼─────────────────────────┐
            ▼                                         ▼                         ▼
   Lembar karakter (Higgsfield)          Gambar klip (Higgsfield)       Narasi satu rekaman (TTS)
            └────────── referensi ──────────────────►│                         │
                                                     ▼                         ▼
                                          Video AI (opsional)        Potong per adegan + Whisper
                                                     └──────────► Editor ◄─────┘
                                                                     │
                                                                  FFmpeg → MP4
```

## 1. Ide → naskah (`generateScript`, `src/main/story.ts`)

### Jalur naskah per format (`src/shared/scriptTrack.ts`)

Setiap format yang bernarator punya jalur naskahnya sendiri. Langkah Ide menampilkan nama jalurnya dan kolom
**Ajakan ikuti di akhir video** (`editor.followLine`, ikut tersimpan di preset channel dan disalin ke Shorts).

Semua jalur memakai kerangka yang sama: hook membuka pertanyaan, tiap adegan menyambung dari adegan sebelumnya,
dan penutup menjawab pertanyaan hook dengan kata kuncinya sendiri. Kalau hook tidak dijawab, penonton merasa ditipu.

Yang berbeda antarjalur adalah nada, candaan, dan penutupnya:

| Format | Jalur | Nada dan candaan | Penutup |
|---|---|---|---|
| Cerita / edukasi | `story` | santai seperti ngobrol, pancingan kedua di tengah ("Eits"), 2–3 candaan dari topiknya | ajakan ikuti |
| Cerita + motion graphics | `explainer` | guru yang asyik: satu perumpamaan, salah kaprah diluruskan, maksimal 2 candaan | ajakan ikuti |
| Motion graphics (editorial) | `editorial` | pendek dan langsung kena, maksimal 1 candaan | ajakan ikuti, dihitung dalam batas 140 kata |
| Motion kartun 3D | `cartoon` | kocak dan dilebih-lebihkan (aturan `CARTOON_SCRIPT_RULES`) | **tanpa ajakan**: video berputar kembali ke kalimat pertama |
| Video affiliate | `affiliate` | rekomendasi teman, maksimal 1 candaan, tidak pernah mengejek pembeli | **hanya ajakan membeli** dari brief |
| Peta geografi | `geo` | misteri yang santai, maksimal 1 celetukan | ajakan ikuti, muat dalam batas kata segmen terakhir |
| Hikmah hadis | `hikmah` | hangat dan khidmat, tanpa candaan atau bahasa gaul | ajakan ikuti **hanya kalau diisi**, tidak di adegan kutipan hadis |
| Masak Anime | – | tanpa narator | – |

Aturan lainnya:
- **Topik tragis:** candaan dilarang untuk kematian, korban, bencana, penyakit, dan agama, juga saat jawaban
  disampaikan.
- **Ajakan ikuti:** kalau `followLine` kosong, AI memakai ajakan umum tanpa nama channel. Ajakan like, komentar, atau
  share tidak ditambahkan, karena data channel menunjukkan ajakan komentar hampir tidak pernah dijawab.
- **Naskah "APA ADANYA":** naskah yang ditempel apa adanya tetap utuh kata per kata, tanpa ajakan tambahan.
- **Pembuka alternatif:** `generateHooks` memakai nada jalur yang sama.

Mode **Penjelasan objek · motion graphics** di langkah Ide menyediakan rekomendasi total 60, 90, atau
120 detik, dengan jumlah adegan **2**, **3**, atau **Otomatis mengikuti alur**. Jumlah eksplisit wajib
dipenuhi; jawaban AI yang berbeda ditolak sebelum mengganti naskah lama. Otomatis menargetkan sekitar
30 detik per adegan, dengan rentang sesuai alur. Dua adegan membagi penjelasan menjadi dua bagian;
tiga adegan mengalokasikan pembuka, mekanisme yang lebih panjang, dan hasil. Tiap adegan memiliki beberapa
perkembangan visual internal, bukan cut untuk setiap kalimat. Anggaran total narasi 2,3–2,6 kata/detik
tetap perkiraan, bukan jaminan durasi TTS. Mode explainer mengabaikan sisa pengaturan cut cepat pada
proyek lama. Target yang melewati 60 detik rata-rata per adegan ditolak; pilih Otomatis atau kurangi durasi.

Gaya **Ilustrasi cut-out / penampang**, **Catatan bergerak**, **Diagram cara kerja**, atau **Teks dan bentuk** menjadi arahan bersama untuk
rekomendasi/kode animasi. Claude dapat dipilih melalui penyedia naskah biasa; tidak mengganti penyedia
atau memakai kunci lain secara tersembunyi. Animasi Bang Story tetap Canvas 2D terisolasi, bukan engine
Remotion ataupun fitur Claude Motion di web. Lihat [riset penjelasan objek](research/object-explainer-motion.md).

Alur yang disarankan: naskah → suara narasi → pilih klip di Storyboard → **Video kreatif → Animasi kode
→ Rekomendasi AI** → periksa ide → buat animasi. `animationCues` memberikan waktu kata caption yang
sesuai naskah, atau rentang perkiraan per frasa bila suara belum ada/berubah. Kode diminta mengikuti
rentang itu, mempertahankan objek, dan mengukur label dengan `measureText`. Perubahan gaya/bahasa selama
permintaan menggagalkan pemasangan hasil lama. Periksa sinkronisasi serta diagram hasil AI; cue bukan
jaminan bahwa model menempatkan semua gerakan tepat. Render tetap maksimal 60 detik per bagian, sedangkan
proyek boleh terdiri dari banyak bagian dan berdurasi lebih dari satu menit.

Pada gaya cut-out, lanjutkan dengan **Susun rencana layer** sebelum **Buat animasi**. AI menghasilkan
`MotionScene` JSON (vektor rect/ellipse/path/text/group/drawing) yang divalidasi, bukan fungsi gambar bebas.
`drawing` menggabungkan detail berwarna dan kurva dalam satu bagian animasi: misalnya wajah, rambut dan
ekspresi dalam layer kepala, atau panel, jendela dan bayangan dalam layer kapal. Bagian bergerak tetap
dipisah lewat parenting/keyframe. Semua ilustrasi ini dibuat dari kode; tidak memanggil layanan gambar.
Penyusunan dimulai dari desain visual/palet/parenting (maksimal 24 layer), lalu detail maksimal tiga layer per
permintaan agar satu jawaban tidak terlalu panjang. Progres menampilkan jumlah layer selesai. Kerangka
dan kelompok yang valid tersimpan lokal; setelah gagal, klik susun lagi dengan arahan, konteks klip,
dan penyedia/model yang sama untuk melanjutkan. Perubahan konteks memulai kerangka baru. Setiap tahap
memakai kuota penyusun cerita. Draft lengkap sebelumnya baru diganti setelah seluruh rencana valid.
Panel Storyboard menyediakan preview seek/play, posisi/skala/rotasi, pivot, parenting, opacity, reveal,
keyframe dengan easing, ukuran/warna, titik jalur, mask dan susunan layer. Edit tersimpan otomatis;
detail ilustrasi majemuk tersedia sebagai JSON di **Geometri, mask dan susunan**.
render menyalin draft tervalidasi dan tidak memanggil AI lagi. `drawMotionScene` di shared dipakai untuk
preview dan dikirim sebagai kode renderer tepercaya ke sandbox MP4 yang sama. Ini cut-out vektor;
impor layer PNG/SVG bebas dan rekonstruksi layer asli MP4 belum tersedia.

Desain awal mencatat proporsi karakter, fitur wajah, ketebalan garis, warna dan bayangan dari frame acuan,
lalu diteruskan ke setiap kelompok geometri. Referensi menjadi prioritas visual atas warna preset generik.
Draft lama tetap dapat dibuka dan dirender apa adanya; **Susun ulang dengan AI** diperlukan untuk meminta
ilustrasi detail baru. Kemampuan menggambar yang lebih luas tidak menjamin model meniru referensi dengan tepat.

Pada pratinjau Storyboard, tombol **Versi** membuka semua versi gambar/video utama dengan ikon hapus per
versi. Penghapusan perlu konfirmasi. Jika yang dihapus sedang aktif, versi sebelumnya pada jenis/format
yang sama dipakai; bila tidak ada, tautan media dikosongkan (video kembali ke gerak kamera). Versi yang
dihapus tidak muncul lagi setelah reload. Ini menghapus pilihan dari riwayat; berkas sumber tetap disimpan
karena dapat dipakai klip salinan atau thumbnail. Tidak ada penghapusan berkas rekursif. Gambar tambahan
dan bukti referensi tetap dikelola pada slot/panelnya masing-masing.

Grup menempatkan pivot pada posisi `x/y` di koordinat induk. Pivot `(500,860)` dengan posisi `(0,0)`
menggeser semua anak ke kiri atas; ukuran grup tidak otomatis memusatkannya. Planner menjelaskan konvensi
ini dan memeriksa kasus pivot grup yang salah lewat beberapa waktu gambar. Perbaikan hanya diterapkan bila
keterlihatan ilustrasi membaik jelas. Untuk draft lama, **Rapikan framing** di panel layer memperbaiki posisi
dan track translasi lokal, menyediakan **Urungkan framing**, lalu autosave. Tinjau dengan Putar, kemudian
**Buat animasi** untuk memperbarui MP4. Perapian dan render draft tidak memakai panggilan AI tambahan.
Pemeriksaan framing ini bukan penilaian mutu desain; ilustrasi vektor sederhana tetap membutuhkan tinjauan.

Pembuatan narasi dapat mengubah durasi setelah rencana layer selesai. Jika naskah, gaya, format, deskripsi
visual, urutan/prompt gambar dan referensi tetap sama, draft ditawarkan untuk penyesuaian lokal lewat
**Sesuaikan durasi**, atau sekaligus lewat **Rapikan framing** bila pivot juga bermasalah. Semua waktu
keyframe dikalikan rasio durasi baru/lama; nilai gerak dan easing dipertahankan. Ini penyesuaian proporsional,
bukan penyelarasan per kata. Periksa playback sebelum render. Perubahan isi naskah tetap membutuhkan rencana
baru. Undo framing mempertahankan durasi yang sudah disesuaikan agar draft tetap bisa dirender.

Referensi explainer di **Ide → Penjelasan objek** menerima MP4 hingga 180 detik/200 MB, maksimal 24
kandidat shot. Shot panjang mendapat lima frame bertimestamp; shot pendek tiga. Analisis dibagi
maksimal delapan shot per permintaan (maksimal 40 gambar), mempertahankan pembatalan dan revisi sumber.
Di **Periksa adegan**, pilih shot acuan dan edit komposisi pembuka/gerak, lalu **Simpan arahan animasi**.
Pilihan dan prompt disimpan pada aset referensi dengan nomor revisi; menutup panel juga mencoba menyimpan
perubahan. **Urungkan perubahan** memulihkan arahan tersimpan. Timestamps, frame dan observasi asli tetap utuh.
Tombol Simpan tetap bisa dipakai saat arahan belum diubah; penyimpanan yang sama hanya memberi konfirmasi,
tanpa menaikkan revisi, membatalkan draft atau memanggil AI.
Hasil yang masih cocok dengan topik/gaya/bahasa/format memandu naskah, rekomendasi animasi, rencana layer dan
kode Canvas. AI menerima paling banyak sembilan frame dari tiga shot pilihan yang tersebar sepanjang
referensi; setiap kelompok detail layer menerima paling banyak tiga frame. Status **Acuan visual animasi**
menampilkan pilihan aktif dan contoh gambarnya. Tanpa referensi, konteks tetap berupa teks.

Perubahan arahan/pilihan atau analisis baru membuat draft/checkpoint lama perlu disusun ulang. Gunakan
**Storyboard → Animasi kode → Susun ulang dengan AI**, periksa pratinjau, lalu **Buat animasi**. Render draft
tidak membaca frame atau memanggil AI lagi. Referensi yang belum dianalisis, brief basi atau frame hilang
menghentikan permintaan dengan petunjuk analisis ulang. Referensi tidak menambahkan shot ke Storyboard atau
menentukan jumlah adegan utama; suara tidak ditranskripsi. Frame memandu rekonstruksi gaya, bukan memulihkan
layer/keyframe asli atau menjamin hasil identik dengan video sumber.

- Masukan: sinopsis, target durasi, bahasa.
- Jumlah adegan: `clipCountFor(durasi)` = sekitar satu adegan per 5,5 detik (minimal 3).
- Sampai 20 adegan: satu jawaban dengan skema `{ title, scenes: [{ title, story, narration }] }`.
- Lebih dari 20 adegan (`writeLongScript`): kerangka dulu per 40 adegan (`OUTLINE_SCHEMA`: judul + satu kalimat alur,
  tiap bagian melanjutkan kerangka sebelumnya),
  lalu narasi per 15 adegan (`NARRATION_SCHEMA`), 3 kelompok sekaligus, masing-masing melihat seluruh kerangka.
  Kelompok yang gagal dicoba sekali lagi; kemajuan dilaporkan lewat `emit.progress` (`task: 'script'`) ke tombol
  Susun naskah.
- Narasi 10–18 kata per adegan dan boleh memakai satu dua tag ekspresi berbahasa Inggris (`<short pause>`,
  `<long pause>`, `<chuckles>`, `<sigh>`, `<gasp>`, `<whispers>`). Daftar tag: `VOICE_TAGS` di `shared/speech.ts`.
- Hasil disimpan dengan `replaceScript`. Durasi awal tiap klip diperkirakan dari jumlah kata
  (`estimateNarrationMs`: sekitar 2,6 kata per detik).
- **Panjang per klip** (`projects.clip_sec`, pilihan `CLIP_PACES` di langkah Ide: 10, 3, 2, 1, 0,5 detik):
  pilihan 10 detik meminta lebih sedikit adegan utuh, dengan sekitar 24 kata narasi per adegan (10 menit sekitar
  60 klip). Rencana visual memakai satu aksi yang berkembang sepanjang klip. Ini target saat menyusun naskah,
  bukan pengaturan durasi generator video eksternal; durasi akhir tetap mengikuti rekaman narator.
  Untuk pilihan pendek (3, 2, 1, 0,5 detik), LLM tetap
  menulis adegan normal, lalu narasi tiap adegan dipotong di antara kata jadi beberapa klip (`splitNarration`,
  `shared/script.ts`; tanda baca diutamakan kalau potongannya minimal 3 kata, tag suara ikut kata sesudahnya). Semua
  potongan memakai `story` adegannya, judulnya diberi `(k/n)`, dan durasi awalnya dibagi menurut jumlah kata.
  Perkiraan jumlah klip di UI: `clipEstimateFor`. Rencana visual diberi aturan tambahan agar tiap potongan punya
  sudut/detail sendiri, dan pada ≤ 1 detik (`FAST_CUT_SEC`) transisinya selalu `cut`.

- **Sumber fakta** (panel di langkah Ide, `ResearchPanel.tsx`; `src/main/research.ts`, IPC `story:research`):
  sebelum naskah disusun, *Cari sumber* mencari publikasi dan sumber web secara otomatis.
  - LLM aktif menyusun dua pencarian Inggris untuk klaim spesifik: yang pertama mempertahankan lokasi,
    peristiwa, spesies/populasi dan tahun bila ada; yang kedua mencari mekanisme dengan subjek dan kondisi
    yang sesuai. Crossref dan OpenAlex dicari paralel tanpa kunci Gemini.
    Untuk biologi/kedokteran, Europe PMC menambah hasil. Abstrak hanya dipakai jika benar-benar tersedia;
    metadata judul/DOI saja tidak menjadi bukti.
  - Model `ag/gemini-…` pada penyusun cerita custom/9router otomatis memakai Google Search Antigravity lewat
    endpoint `/search`, dengan URL/kunci endpoint yang sudah tersimpan. Tanpa jalur itu, kunci Gemini opsional
    menambah penemuan halaman lewat `searchGrounded`. Status berhasil/gagal terlihat di catatan riset;
    jika gagal, pencarian publikasi tetap berjalan. Referensi eksternal Wikipedia
    membantu menemukan halaman lembaga/universitas. Teks Wikipedia sendiri hanya ditambah jika kurang dari
    tiga fakta utama yang lolos, dengan catatan pelengkap yang tetap terlihat di panel.
  - `services/researchWeb.ts` membaca HTML pasif tanpa login/cookie atau eksekusi JavaScript. Teks dibatasi,
    tautan dan redirect hanya boleh ke alamat publik, dengan DNS yang dipatok saat koneksi. PDF langsung,
    paywall, atau halaman yang gagal dibaca diberi status; gunakan halaman artikel atau DOI untuk abstrak.
  - `services/researchEvidence.ts` meminta fakta beserta kutipan asli. Kutipan harus cocok dengan teks yang
    diambil sebelum fakta diterima. Permintaan AI terpisah memeriksa setiap pasangan klaim/kutipan untuk
    relevansi dan batas lokasi, tahun, angka, populasi dan sebab-akibat. Bukti langsung dibedakan dari latar
    penjelasan. Klaim tidak didukung/tidak relevan tidak dicentang dan tidak bisa dipilih sampai diperiksa ulang.
    Hasil AI tetap perlu ditinjau; pemeriksaan ini bukan jaminan kebenaran ilmiah.
  - **Baca sumber** (`story:readSource`) langsung membaca link yang ditempel dan menambahkan fakta berkutip.
    Sumber manual dipertahankan saat cari ulang. Panel menampilkan tahun, DOI, tingkat akses, kutipan, dan
    alasan penyedia/halaman tidak tersedia; hasil yang tiba setelah proyek/ide berubah tidak diterapkan.
  - Semua data tetap di `editor.research`, dengan field tambahan opsional agar proyek lama tetap terbaca.
    Kandidat gagal dibaca tetap terlihat di panel, tetapi tidak otomatis menjadi referensi publik.
  - Kalau `useInScript` aktif dan ada fakta yang dicentang (`usableFacts`), `generateScript` menaruh fakta bernomor
    di prompt dengan aturan: hanya fakta itu yang boleh dinyatakan sebagai fakta, selebihnya ditulis sebagai
    legenda/dramatisasi. Skema adegan mendapat `facts: number[]` (`withFacts`). Setelah `replaceScript`, nomor
    itu diperiksa lagi terhadap kutipan dan narasi final dalam kelompok empat adegan. Hanya potongan narasi
    persis yang didukung masuk `research.usageReview`; `research.usage` mengikuti hasil pemeriksaan itu.
    Sumber diturunkan dari ID kutipan, bukan URL buatan model. Perubahan narasi, konteks ide, sumber atau fakta
    membuat pemeriksaan basi. **Cek fakta → Periksa ulang** memperbaruinya tanpa menyusun naskah lagi.
    Proyek lama perlu **Cari ulang sumber** atau **Baca sumber** untuk memperoleh pemeriksaan bukti baru.
  - `shared/research.ts` menjadi satu aturan pemilihan referensi untuk `<video>-sumber.txt`, deskripsi paket
    upload dan ringkasan ekspor. Hanya kutipan yang cocok dengan narasi dan versi bukti saat ini yang keluar;
    nomor sumber dirapatkan ulang, latar penjelasan diberi label. Kandidat belum terbaca, manual yang belum
    digunakan, serta fakta yang tidak dipakai tidak masuk daftar publik. Link tambahan buatan AI di teks
    paket upload dibuang. Sumber manual dari Cek fakta memerlukan konfirmasi pengguna yang terikat pada
    klaim, sumber dan teks adegan; mengeditnya meminta konfirmasi lagi. Tidak ada panggilan AI tambahan untuk
    pemeriksaan sumber saat ekspor: pemeriksaan terjadi ketika mencari fakta, menyusun naskah, dan Cek fakta.
    Bila riset aktif tanpa fakta bersumber yang dapat dipakai, penyusunan berhenti dengan pesan yang jelas.
    Pengguna bisa mencari ulang atau mematikan penggunaan riset. Skenario sains hipotetis dipisahkan dari
    mekanisme yang didukung sumber, tanpa menyamaratakan hasil studi spesies tertentu.

Di langkah **Naskah** pengguna boleh mengubah, menambah, menghapus, dan mengurutkan adegan.

## 2. Naskah → rencana visual (`generateVisuals`)

Skema JSON keluaran:

```
world                         satu kalimat dunia cerita (tempat, era, teknologi, siapa orangnya)
characters[]                  { name, identity (tubuh/wajah, tanpa baju), outfit (baju bawaan) }
scenes[]                      { scene, setting, action, wardrobe[{name, source: reference|custom, outfit}],
                                framing, avoid, characters[], camera, strength, motion, transition,
                                layout: scene|comparison|map|diagram, labels[] }
```

Aturan penting di system prompt (dibuat setelah gambar keluar tidak sesuai cerita):

1. Setiap adegan berdiri sendiri: dunia/planet/era selalu disebut, karena model gambar tidak membaca naskah.
2. Narasi yang umum diubah jadi momen konkret yang bisa digambar.
3. Orang disebut "human"; kata yang bisa dibaca sebagai makhluk fantasi ("Martian", "alien", "-born") dilarang.
4. Baju harus cocok dengan tempatnya; "custom" untuk baju khusus adegan, "reference" untuk baju bawaan pemeran.

`visualText()` menyusun prompt berlabel yang disimpan di `clip.visualPrompt` dan bisa diedit pengguna:

```
Setting: ...
Action: ...
Wardrobe: Leo - custom for this scene: light-blue scrubs; the teenager - custom for this scene: grey tunic
Framing: ...
Avoid: Earth landscape, aliens, spacesuits indoors
```

Mode `missing` hanya menyusun adegan yang naskahnya berubah sejak rencana terakhir (`needsVisual`); mode `all`
menyusun ulang semuanya. Pemeran lama tidak ditimpa; pemeran baru ditambahkan berdasarkan nama.

**Visual kreatif** (`shared/layouts.ts`): gambar penjelas dengan sedikit teks, seperti perbandingan dua panel, peta
berlabel, atau diagram. Selain tiga tata letak dasar itu ada delapan "ide unik": `scale` (skala ukuran dengan pembanding
yang dikenal), `timeline`, `bigNumber`, `cutaway` (penampang), `iceberg`, `exploded` (urai bagian), `ranking` (podium),
dan `evidenceBoard` (papan investigasi). Daftar `VISUAL_LAYOUTS` dipakai untuk enum skema rencana visual, aturan
"kapan dipakai" di prompt, validasi IPC, dan menu Storyboard, jadi tata letak baru cukup ditambah di file itu (plus
ikonnya di `LAYOUT_ICONS`, `StoryboardStep.tsx`). Setiap komposisi harus muat dalam satu gambar dengan paling banyak
3 label, karena model gambar mulai salah eja atau mengarang tulisan begitu tata letak butuh lebih banyak teks.
Ada dua jalan:

- Sakelar *Visual kreatif* di langkah Naskah (`EditorSettings.creativeVisuals`). Rencana visual boleh memakai
  `layout` selain `scene` untuk paling banyak ±1 dari 4 adegan, tidak pernah dua berturut-turut, kalau narasinya
  membandingkan, menyebut tempat, atau menjelaskan proses atau angka. Kalau sakelar mati, aturannya tetap tanpa teks
  dan `layout`/`labels` diabaikan.
- Tombol *Visual kreatif* per klip di Storyboard (IPC `story:creativeVisual`, `creativePicture` di `pictures.ts`):
  menyusun ulang visual klip itu saja dengan tata letak pilihan (Biar AI pilih, tiga tata letak dasar, delapan ide unik,
  atau kembali ke adegan biasa), lalu gambar 1 dibuat ulang. Tombol ini berjalan walaupun sakelarnya mati.

Gambar penjelas mendapat dua baris tambahan di `visualPrompt`, jadi pengguna bisa mengedit labelnya:

```
Layout: Side-by-side comparison: two large framed picture panels ...
Text: "ZAMAN ES BIASA"; "BOLA SALJU PENUH"
```

`clipPrompt` (`generation.ts`) membaca baris `Text:` (`textLabels`). Kalau baris itu ada, kalimat "No text" dari
style dibuang dan diganti `labelRule`: tulis persis kata-kata itu, besar dan jelas, dan jangan menaruh teks di
seperlima bawah bingkai karena area itu dipakai caption. Label maksimal 3 buah, 4 kata, dalam bahasa naskah.

## 3. Gambar, lembar karakter, video (`src/main/generation.ts`)

- **Lembar karakter** (`sheetPrompt`): gaya + deskripsi pemeran, tampak depan/tiga perempat/samping, latar polos.
  Dibuat lebih dulu kalau model gambar menerima referensi (`maxRefs(model) > 0`).
- **Gambar klip** (`clipPrompt`): adegan dulu, lalu pemeran (tubuh dari lembar karakter, baju mengikuti baris
  `Wardrobe`), lalu gaya visual, lalu baris `Avoid` sebagai "Must not appear", lalu format frame. Lembar karakter
  dikirim sebagai gambar referensi.
- **Gaya dengan figur tetap** (`VisualStyle.figure`, misalnya Stickman berwarna dan Stickman edukasi): semua pemeran
  digambar sebagai figur gaya itu (`figureRule`). Kulit, rambut, dan bentuk badan dari deskripsi pemeran diabaikan;
  baju mengikuti aturan baju gaya itu. Gaya visual ditaruh di awal prompt, karena adegan yang detail kalau dibaca
  duluan menarik gambar ke arah realistis.
- **Gambar contoh gaya** (`src/main/styleRefs.ts`): maksimal 2 gambar per gaya, disimpan di `<data>/style-refs/<styleId>/`
  (berlaku untuk semua proyek dengan gaya itu) dan diatur di bagian bawah pemilih gaya. Gambar ini dikirim di akhir daftar
  referensi gambar klip, gambar lanjutan, lembar karakter, dan thumbnail (`pictureRefs`), disertai `styleRefRule`
  ("tiru cara menggambarnya, jangan isinya"). Kalau gaya punya contoh, satu slot referensi disisakan untuknya; sisanya
  dipakai lembar karakter dulu. Hanya berlaku untuk model gambar yang menerima referensi.
- **Video kreatif** (menu di Gerak > Video, `CreativeVideoMenu.tsx`, IPC `story:creativeVideo`):
  pilihan Biar AI pilih, Footage sinematik, Gerak kamera, Aksi karakter, Gerak halus, Perbandingan, Peta, dan Diagram menyusun
  prompt gerak berbahasa Inggris melalui AI penyusun cerita yang aktif. `main/videoCreative.ts` memakai
  deskripsi gambar terpilih, narasi, gaya, dan label sumber. Menu hanya mengubah `videoPrompt` gambar itu;
  pembuatan video tetap lewat tombol Buat video AI pada gambar terpilih (gambar 1/2/3), atau salin prompt dan impor video.
  Peta/diagram/perbandingan mempertahankan isi dan label gambar sumber; menu tidak menggambar ulang layout.
  Ini memakai kuota/model penyusun cerita, tanpa memulai generasi atau memakai kredit video Flow/Higgsfield.
  Simpan yang tertunda dikirim dulu; hasil AI dibuang jika target, prompt, deskripsi, narasi, atau format sudah
  berubah saat menunggu. Kegagalan simpan tidak dilaporkan sebagai sukses.
  Footage sinematik menyusun B-roll dari subjek yang sudah ada: gerak bermakna sejak awal, satu pusat perhatian,
  kedalaman dan kamera yang terarah, lalu akhir yang terbaca. Durasi mengikuti bagian gambar terpilih.
  Ini tidak mencari atau mengunduh stok video. Pilihan **Animasi kode** di menu yang sama membuka pembuat MP4
  lokal untuk gambar utama/tambahan; membuka formulir tidak memulai panggilan AI atau render.
  Di dalamnya, **Rekomendasi AI** (`story:animationIdeas`) menyusun tiga konsep Canvas berdasarkan naskah,
  deskripsi visual, format, dan durasi bagian terpilih. Setiap ide punya judul, alasan, dan arahan siap pakai.
  Menekan kartu ide mengisi arahan yang masih bisa kamu edit; **Buat animasi** tetap ditekan terpisah.
  Meminta ide memakai kuota model penyusun cerita, tanpa membuat job video atau render. Hasil yang basi ditolak,
  dan kegagalan rekomendasi tidak menimpa arahan yang sudah ditulis.

- **Pilih klip jadi video** (`VideoClipPicker.tsx`): toolbar Storyboard membuka pemilihan tanpa langsung
  membuat video. Kamu bisa menekan kartu klip atau memasukkan nomor, misalnya `11, 12, 15, 20`.
  **Rekomendasi AI** (`story:recommendVideos`, `main/videoRecommendations.ts`) memakai model penyusun cerita
  untuk memilih maksimal jumlah yang diminta berdasarkan naskah dan deskripsi visual, disertai alasan.
  AI mengutamakan aksi, pembuka, penemuan, dan klimaks; penjelasan statis/peta/diagram cukup memakai gambar.
  Rekomendasi hanya memilih klip, tidak memulai job atau mengubah prompt. Pilihannya masih bisa kamu ubah.
  Estimasi kredit mengikuti klip terpilih dan durasi gambar pertama, bukan seluruh proyek. Tombol **Buat N video**
  mengirim ID pilihan ke `generate:missingVideos`; semua ID diperiksa sebelum job pertama dimulai.
  Gambar klip lain boleh belum siap. Klip tanpa gambar, sudah punya video, atau sedang diproses tidak bisa dipilih.
- **Video AI** (`generateClipVideo`): gambar klip + `videoPrompt` (atau prompt cadangan). Setiap prompt video
  diakhiri `NO_MUSIC` ("Silent clip: no background music...") dan audio dimatikan lewat parameter kalau
  modelnya punya (`sound: off`, `generate_audio: false`). Durasi video = durasi terpendek model yang menutup
  panjang klip (`fitDuration`), resolusi dari `project.videoResolution`. Kalau Pengaturan memilih Google Flow
  (`videoProvider = 'gflow'`), video dibuat lewat gflow-cli (`startGflowVideo`, lihat
  [layanan-ai.md](layanan-ai.md#video-lewat-google-flow-servicesgflowts-sharedgflowts)).
- Hasil diunduh ke folder proyek, dicatat di `assets`, lalu klip diperbarui lewat `attachToClip` (`patchClip` +
  `emit.clip`; gambar klip pertama jadi sampul, video memindah klip ke mode `video`).
- **Versi format lain** (`generateClipImage(clipId, aspect)`): gambar klip bisa dibuat dalam format lain (9:16 untuk
  Shorts di proyek 16:9, atau sebaliknya). Formatnya dicatat di `asset.meta.aspect`; gambar yang formatnya tidak sama
  dengan proyek **tidak** dipasang ke klip (`attachResult`), hanya disimpan sebagai versi untuk diunduh atau dipakai di
  salinan proyek berformat itu. Strip versi di Storyboard hanya menampilkan gambar berformat proyek.
- **Salin visual** (`copyVisual` di `editing.ts`, IPC `clips:copyVisual`): gambar klip (plus video AI-nya, atau gerak
  kameranya) dipasang ke klip kiri/kanan sebagai aset baru yang memakai file yang sama (file hanya dihapus bersama
  proyeknya).
- **Unduh** (IPC `assets:saveAs`, menu `DownloadMenu`): file asli ke folder pilihan pengguna, atau gambar 2×/4× yang
  digambar ulang Real-ESRGAN (`upscaleBy` di `upscaler.ts`, PNG, di-cache di `upscaled/`). Dialog simpan dibuka dulu
  supaya batal tidak membuang waktu upscale. Gaya realistis memakai `realesrgan-x4plus` (hanya 4×; 2× = hasil 4×
  diperkecil) dan jauh lebih lambat daripada model ilustrasi.
- **Impor sendiri** (`importClipMedia`, IPC `assets:importClip`): tombol *Impor gambar* / *Impor video* di panel
  klip Storyboard, untuk gambar atau video buatan aplikasi lain (misalnya ChatGPT/Sora) tanpa kunci Higgsfield.
  File disalin ke `images/` atau `videos/` dengan `provider: 'local'` dan dipasang lewat `attachToClip` yang
  sama, jadi masuk riwayat versi dan diekspor seperti hasil generate. Format dibatasi ke yang bisa diputar
  pratinjau dan ekspor (`IMPORT_EXTENSIONS`: PNG/JPG/WebP, MP4); file yang tidak terbaca FFmpeg dihapus lagi.
- **Animasi kode** (Storyboard › Gerak, `AnimationMaker.tsx`, `main/animation.ts`): penyusun cerita aktif
  menulis kode Canvas 2D untuk teks, diagram, atau ilustrasi mekanisme berdasarkan narasi. Gambar awal tidak
  diperlukan. Arahan opsional; render lokal 1080p/30 fps tanpa suara memakai GPU encoder jika tersedia,
  dengan cadangan CPU. Durasi 0,3–60 detik mengikuti bagian gambar yang dipilih. Hasil MP4 dipasang sebagai
  video bagian tersebut, sedangkan narasi/caption tetap dari proyek. Progres dan pembatalan memakai antrean
  job `video` dengan provider `animation`. Kode dan spesifikasi juga tersimpan di folder video proyek.
- **Video manual** (menu di toolbar Storyboard, `FlowKit.tsx`, `main/flowKit.ts`, aturan bersama di
  `shared/flowKit.ts`): untuk video AI yang tidak bisa dijalankan aplikasi, misalnya Google Flow di akun yang belum
  didukung gflow-cli (kode 36).
  - *Siapkan untuk Flow* (IPC `flow:exportKit`): membuat folder `<judul> - Flow` berisi `klip-NN.png` (gambar 2/3:
    `klip-NN-gambar-K`) dan `.txt` bernama sama berisi `pasteableVideoPrompt` (`shared/script.ts`, sama dengan
    tombol *Salin prompt video*), ditambah `semua-prompt.txt` dan `CARA PAKAI.txt`. Gambar yang belum ada dilewati.
  - *Impor video sekaligus* (IPC `flow:pickVideos` lalu `flow:importVideos`): `guessTargets` memasangkan nama yang
    memuat `klip-NN` ke gambarnya. Video lain diurutkan dari waktu unduhan paling lama dan mengisi gambar yang
    belum punya video, karena Flow memberi nama file sendiri. Dialog menampilkan tebakan itu dan bisa dikoreksi;
    satu gambar hanya untuk satu video. Video dipasang lewat `importClipMedia`, dan proses utama hanya menerima
    path yang benar-benar dipilih di dialognya.

- **Beberapa gambar dalam satu klip** (`Clip.shots`, panel *Gambar dalam klip* di `ClipShots.tsx`): klip diam bisa
  menampilkan 2 atau 3 gambar bergantian. Gambar ke-2/ke-3 dibuat dengan `generateShotImage` (job `image` dengan
  `shotId`) atau diimpor (`importClipMedia(..., shotId)`). Kalau prompt-nya masih kosong, `writeShotPrompts`
  (`story.ts`) meminta LLM menulis baris `Action`/`Framing` baru dari bagian narasi gambar itu, sementara `Setting`,
  `Wardrobe`, dan `Avoid` tetap dari prompt klip. Kalau LLM gagal, dipakai framing cadangan (close-up, wide shot).
  Rencana visual baru mengosongkan prompt gambar tambahan (`applyVisuals`) agar ditulis ulang dari rencana baru.
  *Generate N gambar* di toolbar juga membuat gambar tambahan yang belum ada. Setiap gambar (termasuk gambar 1) punya tombol unduh
  sendiri (`DownloadMenu icon`, file `<proyek>-klip-NN-gambar-K`).
  Setiap gambar juga punya arahan gerak video sendiri (`ClipShot.videoPrompt`, ditulis LLM bersama prompt gambarnya)
  dan tombol *Salin prompt video* (`CopyVideoPrompt`) untuk ditempel di AI video lain. Teks yang disalin
  = `videoPromptFor` (`shared/script.ts`, aturan yang sama dengan permintaan ke Higgsfield) + `NO_MUSIC`.
  Setiap gambar juga bisa diganti video impor (menu ⬆ di kotak gambar: Impor gambar / Impor video / Lepas video).
  Gambar 2/3 menyimpan videonya di `ClipShot.videoAssetId` (`attachToShot`, IPC `clips:removeShotVideo`); gambar 1
  memakai video klip sendiri (mode Video). Klip yang punya gambar tambahan (`usesShots`) memutar urutan gambar,
  dan video klipnya menjadi gambar 1 saja.
  Klik gambar di panel *Gambar dalam klip* membuka *Gerak gambar N* (Storyboard `ShotMotion`): gambar 2/3 punya
  `motionType`, gerak kamera (atau *Otomatis* = `shotCamera`), dan kekuatan sendiri; jadwal per gambar
  (`ShotSpan.cameraPreset`/`motionStrength`) dipakai pratinjau dan ekspor. Tombol **Buat video AI** tersedia untuk
  setiap gambar yang sudah punya gambar sumber, memakai penyedia video aktif (Flow/Higgsfield). IPC
  `generate:clipVideo(clipId, shotId?)` memilih sumber, prompt, dan durasi giliran gambar itu (`videoSeconds`),
  lalu memasang hasil hanya ke target tersebut. Job dideduplikasi per gambar; perubahan prompt tertunda disimpan
  sebelum generasi. Perubahan sumber saat mengantre membatalkan permintaan sebelum generasi; hasil yang selesai
  setelah sumber diedit atau dilepas tetap disimpan sebagai aset tanpa menimpa pilihan terbaru.
- **Susun alur gambar** (`src/main/pictures.ts`, `writePictureStory` di `story.ts`, IPC `story:pictures` /
  `story:allPictures`): LLM menulis ulang Action/Framing/gerak video gambar 1–3 sekaligus sebagai satu urutan
  (pembuka → detail → penutup). Narasi tiap gambar diambil dari kata-kata suara di dalam gilirannya (`plannedShots` +
  waktu kata; tanpa suara dibagi rata), dengan adegan sebelum/sesudah sebagai konteks. `keepFirst` mempertahankan
  gambar 1. Gambar yang prompt-nya berubah dibuat ulang (yang sedang memakai video dilewati); versi semua klip
  berjalan 3 klip sekaligus dan melapor lewat `emit.progress` (`task: 'pictures'`).
- **Gambar 1 sebagai referensi**: `generateShotImage` mengirim gambar 1 klip sebagai referensi pertama (sisa slot untuk
  lembar karakter; `clipPrompt(..., sceneRef)` menjelaskannya ke model). Kalau gambar 1 sedang dibuat ulang, job gambar
  2/3 menunggu (`sceneReference`) supaya memakai versi barunya.

Detail API dan katalog model: [layanan-ai.md](layanan-ai.md).

## 4. Narasi (`src/main/narration.ts`)

Suara dibuat **dalam satu rekaman utuh** untuk banyak adegan sekaligus, lalu dipotong per adegan, supaya suara
dan intonasinya konsisten. (Rekaman per klip menghasilkan suara yang sedikit berbeda tiap klip.)

**Naskah diubah setelah suara dibuat** (`narrationChange` di `shared/narrationSync.ts`): kalau kata-kata yang diucapkan
sama dan hanya tanda baca, huruf besar, spasi, atau tag suara yang berubah, tombol *Sinkronkan* di Editor
(`NarrationSync` di `Inspector.tsx`, IPC `generate:syncNarrationText`) menyimpan teks baru sebagai `prompt` suara dan
mengganti teks kata caption satu per satu dengan waktu yang sama (`retextWords`; dilewati kalau caption sudah diubah
manual). Adegan yang kata-katanya berubah hanya dihitung dan tetap perlu rekam ulang.

- **Gemini TTS**: adegan digabung dengan `<long pause>` di antaranya, per bagian maksimal sekitar 240 detik
  (`GEMINI_PART_SEC`). Kalau `clip_sec` diisi, potongan digabung dengan spasi saja (juga di ElevenLabs), karena
  potongan adalah bagian dari satu kalimat; titik potongnya mengandalkan waktu kata, jadi Whisper sangat disarankan.
  Durasi klip bersuara minimal 1,5 detik, kecuali `clip_sec` diisi: minimal 0,3 detik (`minVoicedClipMs`), supaya
  potongan tetap bersambung tanpa jeda sunyi.
- **ElevenLabs**: per bagian maksimal 2.400 karakter (`ELEVEN_PART_CHARS`), dengan `previous_text`/`next_text`
  agar intonasi bersambung. Waktu per kata datang dari API (alignment).
- **Gaya baca dan kecepatan** (langkah Ide, di bawah *Suara narator*; `shared/speech.ts`):
  - `editor.voiceStyle` (`VOICE_STYLES`: Natural, Mendongeng, Bersemangat) dikirim ke Gemini sebagai
    `speechMetadata.style`. Natural adalah gaya lama, jadi proyek lama tidak berubah. ElevenLabs tidak punya kontrol ini.
  - `editor.voicePace` (`VOICE_PACES`: 1, 1,1, 1,2) mempercepat rekaman dengan FFmpeg `atempo` (`speedUp` di
    `services/audio.ts`), sehingga nada suara tidak berubah. Rekaman dipercepat **sebelum** deteksi jeda dan Whisper,
    dan waktu kata ElevenLabs dibagi dengan kecepatannya. Dengan begitu, potongan dan caption diukur pada file yang
    benar-benar diputar, dan pratinjau serta ekspor memakai file yang sama. Rekam ulang per klip (`generateClipTts`)
    memakai gaya dan kecepatan yang sama.
  - Batasnya 1,2 karena di atas itu suara mulai terdengar seperti mesin. Kedua pengaturan ikut tersimpan di preset
    channel dan ikut terbawa ke proyek Shorts.
- **Titik potong antar-adegan**:
  - dengan Whisper: `cutsFromWords` (`cuts.ts`) memotong di jeda yang tumpang-tindih dengan celah antara kata
    terakhir satu adegan dan kata pertama adegan berikutnya, tidak pernah di tengah kata;
  - tanpa Whisper: `chooseCuts`, pemrograman dinamis atas jeda dari `silencedetect` FFmpeg dan perkiraan posisi
    dari panjang teks.
- Setiap potongan disimpan sebagai WAV dengan `meta.words`, dan durasi klip diatur ke panjang potongannya.
  Potongan suara (`voiceInMs` dll.) direset.

## 5. Caption akurat (Whisper lokal)

- `src/main/whisper.ts` menjalankan `whisper-cli.exe` dengan model **Whisper Small** (487.601.967 byte, dicek
  SHA-256, diunduh ke `models/whisper`).
- Argumen: `-ml 1 -sow` (satu kata per segmen), `-ojf` (JSON lengkap), `-nfa -dtw small` (waktu kata dari
  DTW). **Tanpa `--prompt`**: prompt berisi naskah membuat Whisper berhalusinasi mengulang kata.
- `align.ts` mencocokkan kata **naskah** ke kata yang didengar Whisper (edit distance). Ejaan caption tetap dari
  naskah; hanya waktunya dari Whisper.
- Berjalan otomatis setelah narasi Gemini (`whisperAuto`), atau manual lewat tab Caption
  (`syncCaptions`, mode `stale`/`all`). Hasil ditandai `meta.timedBy = 'whisper-dtw'`.

## Alat naskah (`src/main/story.ts`, `renderer/.../ScriptTools.tsx`)

- **Pembuka 5 detik** (`generateHooks`, IPC `story:hooks`): 3 kalimat pembuka alternatif untuk adegan 1 (pertanyaan,
  fakta mengejutkan, misteri, …). Dipakai dengan mengganti narasi adegan 1; yang lama bisa dikembalikan.
- **Cek fakta** (`generateFactCheck`, IPC `story:factCheck`): klaim yang bisa diverifikasi per adegan dengan `verdict`
  dan kata kunci pencarian. AI sengaja tidak diminta link (sering mengarang); pengguna mencari lewat tombol Cari,
  menandai sudah dicek, dan mengisi sumbernya. Klaim yang sama di pemeriksaan ulang mempertahankan sumber dan tandanya.
  Hasil disimpan di `editor.factCheck`; sumber yang diisi dan dikonfirmasi untuk teks adegan saat ini masuk ke deskripsi paket upload, dan klaim yang belum dicek
  disebut di catatan upload. Kalau ada sumber fakta dari langkah Ide, fakta bersumber ikut dikirim bernomor dan skema
  klaim mendapat `fact`. Klaim yang didukung fakta itu langsung terisi sumbernya (`judul: link`), kecuali sumbernya
  sudah diisi pengguna.

## Shorts/Reels (`src/main/shorts.ts`, `ShortsDialog.tsx`)

- `suggestShorts`: LLM memilih adegan berdekatan yang berdiri sendiri (hook di depan, payoff di akhir), dipangkas ke
  ±58 detik.
- `createShorts`: proyek baru 9:16 (langkah 3) dari adegan terpilih. Suara, kata caption, pemeran (+ lembar), musik, dan
  gaya caption ikut; overlay tidak (posisinya bergantung format). Versi 9:16 terbaru tiap klip (`meta.aspect`) menjadi
  gambarnya; yang belum punya memakai gambar 16:9 (terpotong di tengah) sampai dibuat ulang. Hanya file yang dipakai
  yang disalin. Maksimal 3 menit.

## 6. Prompt musik (`generateMusicPrompt`)

LLM membuat `{ title, style, exclude, description, reason }` untuk dipakai di Suno, Udio, atau ElevenLabs Music.
Hasilnya disimpan di `editor.musicPrompt`. File musik hasil AI itu lalu dipilih lewat tab Musik.

## Video referensi affiliate

Di **Ide → Video affiliate**, kartu **Video referensi** berada setelah foto produk. Unggah MP4 lokal
hingga 90 detik/200 MB, isi brief, lalu klik **Analisis adegan**. Mengunggah hanya menyalin file lokal;
analisis mengirim frame JPEG ke model penyusun cerita terpilih (harus mendukung gambar), memakai kuota
model tersebut. Audio tidak dikirim dan tidak ditranskrip.

`videoReference.ts` mendeteksi kandidat cut dengan FFmpeg, mempertahankan potongan di bawah satu detik,
dan mengambil frame awal/tengah/akhir tiap adegan (maksimal 12 adegan). Waktu dan jalur frame berasal
dari decoder, bukan jawaban model. Pengguna memeriksa bukti, mengedit prompt/narasi, memilih adegan,
dan menambahkannya ke akhir Storyboard tanpa mengganti klip lama. Batas cut otomatis dapat meleset;
belum ada editor batas cut manual. Perubahan brief/format membatalkan penerapan analisis lama.

Di Storyboard, **Buat gambar dengan produk kamu** memakai frame pembuka sebagai acuan komposisi,
diikuti foto produk asli; perlu model gambar dengan minimal dua referensi. Frame contoh tidak menjadi
gambar final secara otomatis. Setelah hasil gambar diperiksa, **Rekomendasi gerak → Flow** menyediakan
aksi pembuatan video terpisah. Upload, analisis, dan penerapan adegan tidak membuat job gambar/video.
Flow menerima gambar awal dan arahan gerak; belum ada transfer gerak video atau integrasi Kling Motion
Control. Hasil generatif tidak dijamin identik. Durasi awal mengikuti cut referensi; pembuatan narasi
berikutnya masih memakai aturan sinkronisasi narasi biasa dan dapat mengubah durasi klip.

## Menambah atau mengubah prompt

- Prompt LLM ada di `story.ts`; prompt gambar dan video di `generation.ts`.
- Skema JSON harus memenuhi mode strict OpenAI (semua properti `required`, `additionalProperties: false`) dan
  tetap bisa dipakai Gemini.
- Uji dengan beberapa ide nyata. Kalau model gambar salah tafsir, perbaiki aturan di system prompt (umum),
  jangan menambal satu kasus.
