# Riset cut-out, cross-section, dan adegan panjang

Tanggal: 4 November 2026. Cakupan: pemeriksaan video referensi lokal, dokumentasi utama, dan kecocokan
dengan kode Bang Story. Ini rekomendasi integrasi; belum menambahkan engine atau kontrol animasi baru.

Pembaruan setelah riset: tahap vektor kini sudah diintegrasikan untuk mode Penjelasan objek. Pilihan
2/3/otomatis, gaya cut-out, rencana layer/keyframe, preview lokal, autosave, parenting, mask penampang,
reveal jalur dan referensi hingga 180 detik tersedia. Detail aktual ada di
[alur produksi](../alur-produksi.md) dan [model data](../data-model.md). Bagian penilaian kode di bawah
adalah catatan kondisi saat riset awal, bukan status implementasi terkini. Impor bitmap/SVG bebas dan
pemulihan layer asli dari video tetap belum tersedia.

Verifikasi integrasi: typecheck dan build bersih; 47 kelompok regresi offline mencakup explainer,
motion scene, orkestrasi animasi, referensi, dan kompatibilitas affiliate. Dev harness pada 1180×720
memeriksa kontrol, video referensi asli 109,65 detik (20 kandidat shot, tiga kelompok permintaan AI
tiruan), penyusunan tiga adegan, edit/autosave layer dan keyframe, render ketiga adegan, serta ekspor.
FFmpeg membaca MP4 hasil sebagai 60,00 detik, 720×1280, 30 fps, 1.800 frame H.264 dengan AAC sunyi.
Respons AI dan naskah adalah fixture, sehingga ini bukan penilaian mutu model Claude sungguhan.
Artefak lokal: `tmp/cutout-ui-rMXEGO/`; pemeriksaan UI terakhir setelah menyembunyikan cut cepat:
`tmp/cutout-ui-vwqdJJ/`.

## Referensi yang diperiksa

`snapsave-app_29048639991441267_sd.mp4`: FFmpeg membaca durasi 109,65 detik, resolusi 360 × 640,
30 fps, H.264 dan AAC. Pemeriksaan visual memakai cuplikan setiap lima detik, serta setiap dua detik
pada rentang 43–61 detik. Bukti lokal: `tmp/motion-reference-research/contact-sheet.jpg` dan
`tmp/motion-reference-research/root-detail.jpg`. Audio tidak ditranskripsi.

Terlihat ilustrasi biji, pohon, bebatuan, penampang tanah, akar yang memanjang/bercabang, pergerakan
kamera, pergantian siang/malam, hujan, dan perbandingan pertumbuhan. Sekitar 45–55 detik tampak akar
memanjang ke bawah di antara bebatuan. Ada beberapa pergantian tampilan: contoh bukan bukti persis
dua atau tiga shot. Kebutuhan pengguna adalah mengadaptasi bahasa visualnya menjadi dua atau tiga
adegan utama dalam satu menit.

Istilah Position/Scale, Trim Paths, cut-out, dan parenting menjelaskan cara yang masuk akal untuk
membangun ulang efek yang terlihat. MP4 saja tidak membuktikan aplikasi, plugin, struktur layer,
atau keyframe asli pembuatnya. Bentuk dan animasinya juga tidak otomatis memvalidasi klaim ilmiah.

## Kelayakan teknik

| Teknik | Bentuk implementasi yang disarankan |
|---|---|
| Position/Scale keyframes | Track posisi, skala, rotasi, opacity, anchor, dan easing yang dihitung dari waktu absolut. Kamera mengubah grup dunia; gerak objek tetap terpisah. |
| Trim Paths untuk akar | Jalur kurva per akar, panjang tampil dari 0 ke 1, cabang mulai ketika ujung induk mencapai titik percabangan. Tambahkan taper dan ketebalan; jangan hanya membesarkan gambar akar utuh. |
| Cut-out motion graphics | PNG transparan atau vektor terpisah untuk biji, wajah, batang, daun, batu, tanah, air. Anchor/pivot konsisten agar objek bisa digunakan ulang. |
| Cross-section | Komposisi penampang yang memang digambar, mask dan urutan kedalaman. Satu foto luar tidak menyediakan bagian dalam objek yang benar. |
| Parenting | Hierarki grup dengan transform lokal anak mengikuti induk. Contoh: wajah mengikuti biji; daun mengikuti batang; semuanya mengikuti kamera. Validasi siklus dan induk yang hilang. |

[Canvas transformations](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Transformations)
menyediakan translate/rotate/scale dan tumpukan save/restore. Ini cukup sebagai dasar pengelompokan
transformasi dalam renderer yang sudah ada. Pada SVG, transformasi grup berlaku pada isinya
([elemen g](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/g)); area tampilan dapat
dibatasi oleh [clipPath](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/clipPath).
Pilihan scene graph dan format track di atas adalah rekomendasi rekayasa untuk aplikasi ini.

## Peran Claude dan pilihan engine

Claude dapat menyusun naskah, daftar aset, pembagian adegan, hubungan layer, serta kode/rencana gerak.
[Remotion mendokumentasikan penggunaan Claude Code](https://www.remotion.dev/docs/ai/coding-agents)
untuk membuat video berbasis kode. Integrasi aplikasi BYOK tetap melalui klien API Claude yang sudah
ada; memasang Claude Code atau memakai fitur web tidak otomatis menjadi endpoint render aplikasi.

Untuk analisis referensi, ekstrak rangkaian frame bertimestamp lalu kirim ke model vision. Dokumentasi
[Claude Vision](https://platform.claude.com/docs/en/build-with-claude/vision) menjelaskan input gambar;
animasi gambar hanya dibaca frame pertamanya. Analisis beberapa frame membantu memahami perkembangan,
tetapi bukan pelacakan gerakan penuh atau pemulihan layer tersembunyi. Jangan menjanjikan rekonstruksi
identik dari satu MP4.

Remotion juga bisa memenuhi kebutuhan ini: [interpolate](https://www.remotion.dev/docs/interpolate)
untuk pemetaan nilai menurut frame, [evolvePath](https://www.remotion.dev/docs/paths/evolve-path) untuk
reveal jalur SVG, dan [Sequence](https://www.remotion.dev/docs/sequence) untuk penempatan di timeline.
Repository resminya adalah [remotion-dev/remotion](https://github.com/remotion-dev/remotion).
Itu engine video berbasis React, bukan repository untuk mengembalikan project animasi asli dari MP4.
[Lisensinya](https://www.remotion.dev/docs/license/pricing) memiliki kelayakan gratis dan ketentuan
perusahaan/otomatisasi; evaluasi sesuai penggunaan jika memilih integrasi engine tersebut.

Rekomendasi untuk Bang Story sekarang: perluas renderer Canvas yang sudah terisolasi, dengan rencana
JSON tervalidasi dan primitive animasi bersama. Remotion menjadi pilihan jika kebutuhan authoring React,
template, dan preview interaktifnya cukup besar untuk membenarkan engine kedua. Semua teknik yang
diminta tidak mewajibkan pergantian engine.

## Status kode saat riset

- `src/shared/explainer.ts`: perencana masih sekitar enam adegan untuk 60 detik. Perlu pilihan eksplisit
  `2 adegan`, `3 adegan`, dan `Otomatis mengikuti alur`; target durasi total terpisah dari jumlah adegan.
- `src/main/animation.ts`: Claude/provider terpilih menulis fungsi Canvas sinkron per bagian. Bisa menggambar
  transformasi dan path secara matematis, tetapi belum ada scene graph, format keyframe, panel parenting,
  atau manifest aset cut-out. Prompt saat ini melarang aset eksternal.
- `src/main/services/animationRender.ts`: batas 60 detik per bagian. Dua bagian 30 detik atau tiga bagian
  20 detik sudah masuk batas ini. Video final memakai MP4 yang sama pada preview dan ekspor.
- `src/shared/videoReference.ts` dan `src/main/videoReference.ts`: referensi hanya untuk mode affiliate,
  maksimal 90 detik, 200 MB, dan 12 shot. File contoh 109,65 detik tidak lolos batas durasi importer saat ini.
  Sampling tiga frame per shot belum cukup untuk menilai detail pertumbuhan sepanjang shot panjang.

## Alur yang direkomendasikan

1. **Ide → Penjelasan objek**: target total 60/90/120 detik atau kustom; jumlah adegan 2/3/otomatis;
   gaya baru `Ilustrasi cut-out / penampang`; input objek dan referensi opsional. Angka durasi tidak
   menambah jumlah adegan secara diam-diam. Jika durasi per bagian melebihi batas renderer, tampilkan
   pilihan pembagian yang jelas.
2. Claude membuat rencana adegan dan daftar aset. Pengguna meninjau komposisi dan aset yang diperlukan.
   Sediakan gambar terpisah, ilustrasi vektor, atau aset hasil generasi layanan gambar. Menyiapkan aset
   berkualitas tetap pekerjaan tersendiri; code generation bukan pengganti semua ilustrasi.
3. Buat narasi, lalu gunakan timestamp kata aktual untuk cue gerak. Rencana awal memakai waktu perkiraan
   dan dihitung ulang saat rekaman tersedia. Jangan mempercepat suara hanya demi tepat 60 detik.
4. **Storyboard → klip → Animasi kode**: tampilkan rencana layer dan gerak; rekomendasi AI; render preview
   ringan; render final. Pemilihan klip yang dirender memakai alur seleksi yang sudah ada bila relevan.
5. **Editor → Inspector animasi**: revisi keyframe/layer/pivot/induk tanpa menulis ulang seluruh adegan.
   Memotong klip harus mempertahankan offset waktu animasi dan sinkron narasi.

Usulan pembagian 60 detik berdasarkan subjek referensi, bukan transkripsi naskahnya:

| Pilihan | Pembagian adegan utama | Perkembangan internal |
|---|---|---|
| 2 adegan | 0–30 dtk: biji dan penampang; 30–60 dtk: perkembangan akar dan hasil | Kamera turun ke tanah, akar tumbuh, cabang muncul, kamera kembali ke permukaan. |
| 3 adegan (rekomendasi awal) | 0–15 dtk: objek/kondisi; 15–45 dtk: mekanisme di penampang; 45–60 dtk: hasil/perbandingan | Satu objek konsisten, beberapa cue gerak sesuai kalimat, tanpa wajib memotong ke shot baru setiap cue. |

Durasi adegan boleh berbeda; 3 × 20 detik dan 2 × 30 detik adalah preset sederhana, bukan aturan wajib.
Untuk penjelasan, bahasa visual metafora pada referensi perlu diganti dengan mekanisme yang didukung
naskah dan sumber topik.

## Tahap implementasi dan bukti selesai

Tahap pertama: pilihan jumlah adegan dan template penampang vektor dengan keyframe, reveal jalur,
parenting sederhana, cue narasi, serta aset/palet konsisten antarklip. Tahap kedua: aset cut-out impor,
pivot dan mask yang bisa ditinjau. Tahap ketiga: analisis referensi yang mendukung mode explainer,
pemilihan rentang pada video panjang, dan sampling adaptif pada bagian yang bergerak.

Claude sebaiknya mengisi data terstruktur: `assets`, `layers`, `parentId`, `tracks`, `paths`, `cues`.
Renderer aplikasi menjalankan primitive yang telah ditetapkan. Bagian yang memengaruhi hasil final
ditulis di `src/shared/`. Validasi waktu, angka finite, ukuran, id aset, siklus parenting, serta batas
kompleksitas sebelum render. Aset dikirim oleh host sebagai data yang sudah diperiksa; pertahankan
larangan jaringan dan akses filesystem pada renderer terisolasi. Jangan membuka URL bebas untuk
mendukung cut-out.

Verifikasi implementasi kelak: seek waktu acak menghasilkan frame identik; titik awal/akhir path dan
urutan cabang benar; transform anak mengikuti induk; mask dan urutan layer benar; label/caption terbaca;
durasi audio/video sesuai; perbandingan frame preview/ekspor; render demo 60 detik pada perangkat target.
Kelayakan visual saat ini berdasarkan observasi dan dokumentasi, belum demo hasil Claude sungguhan.
