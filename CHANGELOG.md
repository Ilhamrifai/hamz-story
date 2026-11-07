# Changelog

Semua perubahan penting dicatat di sini. Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/),
dan nomor versi mengikuti [Semantic Versioning](https://semver.org/lang/id/): **mayor** untuk perubahan yang merusak
data atau alur lama, **minor** untuk fitur baru, **patch** untuk perbaikan.

Cara menaikkan versi ada di [docs/pengembangan.md](docs/pengembangan.md#versi-dan-rilis).

## [Belum dirilis]

### Ditambahkan
- **4 transisi baru dan bunyi transisi**: Celup hitam (lompatan waktu), Kilat putih (kilas balik atau fakta mengejutkan), Geser ke atas (poin berikutnya, gaya Shorts), dan Lingkaran membuka (tempat atau tokoh baru). Bunyi transisi otomatis kini ikut ke transisi baru: geser ke atas dengan whoosh, celup hitam dengan bass dalam, kilat putih dengan kilat, dan lingkaran dengan pop. Bunyi hantaman diputar sampai ekornya habis, tidak dipotong sepanjang transisi seperti whoosh. Tiap pilihan di panel Transisi menampilkan nama bunyinya, dan file di perpustakaan bunyi jenis yang sama menggantikan bunyi bawaannya. AI penyusun visual juga bisa memilih transisi baru ini.
- **8 ide unik di Visual kreatif**: menu Visual kreatif di Storyboard punya grup baru **Ide unik**, yaitu Skala ukuran (benda dijajarkan dengan orang, bus, atau gedung), Garis waktu, Angka besar, Penampang (irisan bagian dalam), Gunung es (yang diketahui di atas, yang tersembunyi di bawah), Urai bagian, Peringkat (podium 1-2-3), dan Papan investigasi (foto dan benang merah, cocok untuk misteri). Setiap pilihan punya keterangan singkat. "Biar AI pilih" dan sakelar Visual kreatif di langkah Naskah juga bisa memakai semuanya. Labelnya tetap paling banyak 3 kata pendek supaya model gambar tidak salah eja.
- **Masak Anime suasana Dapur hujan 2D halus**: tampilan film anime lukis tangan yang bersih. Garis tinta rata, warna datar dengan satu bayangan tegas, detail makanan grafis (sisik berderet, daging ikan berpola melingkar), dan latar gouache yang tetap tajam di dapur kayu tua saat hujan. Kamera diam setinggi meja, dan setiap segmen berisi 2 sampai 3 shot tenang sekitar 3 sampai 4 detik yang dipotong saat aksi selesai, supaya geraknya halus dan tidak berkedip. Ada 5 ide masakan baru di "Coba ide ini".
- **Bunyi lokal di atas suara asli video**: video Masak Anime yang memakai suara aslinya kini bisa ditambah bunyi dari perpustakaan bunyi (atau bunyi bawaan) lewat tombol **Tambah bunyi lokal ke suara asli** di tab Musik, Editor. AI melihat cuplikan videonya lalu menaruh cipratan, potongan pisau, atau desis minyak tepat di kejadiannya. Suara aslinya tetap diputar dan tidak terduplikasi, dan perubahan volume suara aslinya tetap tersimpan.
- **Masak Anime suasana Laut & pantai, potong cepat**: ikan ditangkap di laut (joran melengkung dari perahu kayu, bubu bambu berisi cumi, kerang di kolam karang saat surut), lalu dibersihkan di papan kayu apung dan dibakar di bara sabut kelapa di pasir pantai. Ritmenya sama dengan suasana Dari alam. Ada 5 ide baru di "Coba ide ini" (kakap bakar rica, cumi bakar kecap, kepiting santan kelapa muda, tongkol sambal matah, kerang dan gurita karang surut).
- **Aturan ASMR Masak Anime lebih tajam di semua suasana**: setiap potongan pisau memperlihatkan hasilnya (pisau terangkat, potongan terpisah dengan sisi irisannya menghadap kamera, tangan penahan tidak menutupi irisan), shot pertama video langsung berisi gerak dan bunyi paling kuat (bukan pemandangan diam), setiap segmen punya minimal satu momen yang memuaskan dilihat dari dekat (bahan masuk minyak panas, pisau membelah kulit renyah, uap keluar saat tutup dibuka), setiap aksi menyebut satu bunyinya, dan hero shot ditutup dengan tangan mengangkat sepotong hidangan untuk menunjukkan teksturnya. Prompt video juga mendapat baris QUALITY: lima jari dan sendi tangan yang wajar, alat tetap utuh di genggaman, potongan bahan tidak menyatu lagi, cairan jatuh dengan berat yang nyata, warna dan jumlah bahan tetap sama. Berlaku untuk rencana yang disusun ulang.
- **Kritikus AI untuk Motion kartun 3D dan motion graphic**: tombol **Nilai video ini** di jendela kedua mode. Model terpisah menilai video aktif dengan rubrik enam kriteria, menyebut detik buktinya, memeriksa lompatan gambar dan bagian diam yang diukur otomatis, lalu memberi tiga perbaikan. **Pakai sebagai arahan** mengisi kolom arahan untuk disusun ulang. Diadaptasi dari skill make-short (lihat `docs/audits/make-short.md`).
- **Gaya kartun klasik untuk Motion kartun 3D**: sakelar baru di langkah Ide. Wajah tokoh putih bulat, kamera lebih dramatis, tokoh berpose dan membawa barang, spanduk slogan, dan caption satu kata putih di sekitar dua pertiga tinggi layar. Tokohnya tetap ciptaan sendiri.
- **Pose, barang bawaan, spanduk, dan latar rel di Motion kartun 3D**: tokoh bisa condong miring sampai 15 derajat (kamera ikut bergeser supaya wajah tetap di tengah) dan menunjuk, serta membawa tongkat, karung uang, koper, lentera, kertas, atau cangkir. Ada papan **spanduk** besar untuk slogan sampai 8 kata, dan dua latar baru: **rel kereta** (kerikil, bantalan kayu, rel baja, tiang telegraf) dan **stasiun** (peron batu di bawah atap rangka besi melengkung).
- **Aksi menggergaji dan memalu di Motion kartun 3D**: tokoh bisa memegang gergaji besi dengan dua tangan yang bergerak maju-mundur, atau mengayunkan palu. Bunyi "srek" dan "tok" otomatis jatuh tepat di setiap tarikan dan pukulan. Sebelumnya AI hanya bisa menaruh gergaji kotak-kotak di lantai, jadi adegan menggergaji tidak terlihat.
- **Akting tokoh Motion kartun 3D**: tokoh mengambil ancang-ancang sebelum berjalan, condong saat melangkah, sedikit terdorong maju saat berhenti, gepeng tiga frame saat terkena benturan lalu memantul, melonjak saat wajahnya kaget, dan bernapas saat diam. Penyusun adegan juga mendapat aturan baru: frame lelucon bersih, reaksi ditahan, prop di tangan tokoh, wajah setinggi mata, dan adegan terakhir kembali ke pembuka.
- **Tujuh gaya motion graphic baru**: Cetak biru, Pixel art, Layar terminal, Cukil kayu, Cat air, Kaca patri dan Kartun datar. Label kini tampil cukup lama untuk dibaca.
- **Caption bisa digeser bebas**: buka tab Caption di Editor, lalu seret caption di pratinjau ke mana saja. Posisinya tersimpan, ikut ke hasil ekspor di titik yang sama, tidak pernah terpotong di tepi frame, dan menempel ke garis tengah saat didekatkan. Klik Atas, Tengah, atau Bawah untuk kembali ke posisi tetap.
- **Masak Anime suasana Dari alam, potong cepat**: bahan diambil langsung dari alam (kepiting di rawa bakau, kelapa dibelah di pohon), lalu diperas, dipotong di tunggul kayu, dan dimasak, dalam montase cepat dengan potongan sekitar 1 sampai 1,5 detik per shot. Ritmenya diambil dari klip contoh 5 detik berisi 5 shot. Setiap segmen 8 detik berisi 5 sampai 7 shot. Tombol "Coba ide ini" berganti jadi 5 ide yang dimulai dari menangkap ikan (bubu, tangan di rawa bakau, jala, pancing, tombak bambu), dan klik satu ide mengisi seluruh alurnya ke kotak masakan.
- **Masak Anime suasana Desa Indonesia 2D**: pilihan **Suasana** baru di Beranda dan di langkah Ide. Desa memakai dapur desa dengan tungku kayu dan jendela ke sawah, garis tinta cel dan latar gouache, cahaya sore dari kiri, serta satu shot tenang dengan satu aksi utama per segmen (kamera diam atau satu gerak pelan). Aturan gerak, kamera, dan suaranya diambil dari panduan animasi 2D pedesaan, dan semua segmen tetap di satu tungku supaya frame terakhirnya bisa disambung. Suasana hutan berkabut tetap jadi bawaan.
- **Peta geografi**: tab baru di sebelah Masak Anime untuk Shorts fakta geografi di atas peta satelit 3D yang terang, dengan garis neon dan ikon 3D. AI menulis narasi dokumenter (pembuka, konteks, twist, penutup) beserta prompt peta tiap segmen, dan frame terakhir tiap video menjadi frame awal video berikutnya. Narasi dibuat oleh suara narator aplikasi supaya konsisten dan punya caption, fakta bisa diambil dari riset bersumber, dan tombol **Minta 10 ide dari AI** memberi pilihan topik sebelum kredit terpakai. Perpustakaan bunyi mendapat grup **Peta dan data** (8 jenis), dan bass dalam, pindai digital, serta bip radar sudah punya bunyi bawaan.
- **Perpustakaan bunyi**: folder per jenis efek beserta `DAFTAR-EFEK.md` berisi 55 jenis efek, kata kunci pencarian, dan tempat mengunduhnya. Grup **Kapal dan laut** (rantai jangkar, logam tegang, percikan logam, mesin kapal, air deras, suasana bawah air, ombak kecil, suasana pelabuhan) dan **Kendaraan** (decit rem) ditambahkan untuk video kapal, dan klakson kapal kini juga mencakup klakson kapal tunda. Tombol **Periksa ulang semua video** di Editor → Musik meminta AI melihat lagi video yang sudah punya bunyi, satu permintaan per video, supaya proyek lama ikut memakai folder yang baru diisi. Perubahan pada bunyi otomatis video itu dikembalikan karena daftar bunyinya diganti. File kamu menggantikan bunyi otomatis jenis yang sama, digilir kalau ada beberapa, dan dipakai di semua format termasuk video lama. Hening di awal file dibuang dan volumenya disamakan supaya bunyi tetap jatuh tepat pada kejadiannya. AI baru memakai jenis tambahan seperti riser atau tawa setelah foldernya terisi.
- **Masak Anime**: tab baru untuk video masak bergaya anime lukisan tanpa narator. AI membagi masakan menjadi segmen dari bahan mentah sampai hidangan jadi, blok gaya masuk utuh ke setiap prompt video dan hanya mendeskripsikan teknik gambarnya tanpa menyebut studio atau seniman, dan frame terakhir tiap video menjadi frame awal video berikutnya. Suara asli video dipakai kalau ada, dan kalau tidak ada, AI menaruh bunyi masak sintetis.
- **Perbaikan Google Flow pada profil yang terbuka di mode agen**: menu akun kini ditutup lewat tombol silangnya setelah saldo dibaca, karena Escape tidak menutupnya dan panel itu menghalangi penutupan panel agen. Persetujuan hak gambar pada unggahan pertama kini muncul sebagai pesan yang jelas, bukan timeout atau "Flow berubah", dan tetap harus disetujui sendiri oleh pengguna.
- **Efek suara otomatis untuk cut-out dan video AI**: gaya cut-out mendapat bunyi dari keyframe rencana layernya, termasuk render lama. Video baru dari Higgsfield dan Google Flow, termasuk impor video manual Flow, diperiksa otomatis oleh model AI aktif (satu permintaan per video), lalu waktunya dicocokkan dengan puncak gerak yang diukur FFmpeg. Video lama dan video impor lain bisa diperiksa lewat tombol **Cari bunyi video** di Editor → Musik.
- **Efek suara otomatis untuk motion**: Motion kartun 3D kini punya bunyi yang jatuh tepat pada kejadiannya (benturan, ledakan, cipratan, langkah kaki, jatuh, kaget, transisi), dan animasi kode serta editorial meminta daftar bunyi dari AI. Bunyinya ikut bergeser, terpotong, dan berganti bersama video klipnya, bisa diatur satu per satu di Editor → Musik, dan ikut terdengar di ekspor. Video kartun lama ikut mendapatkannya.
- **Motion graphics editorial**: tab baru di Home, gaya baru di Penjelasan objek, dan pilihan per klip. Teks besar dan grafis bergerak mengikuti suara, naskah dibatasi 60 detik, dan file hasil render diperiksa (jumlah frame, layar hitam, gerak berhenti). Aturannya diadaptasi dari panduan Motion Graphics by Nalarka.
- **Motion kartun 3D**: tab baru di Home dan pilihan di Video kreatif. AI menyusun adegan sebagai data tervalidasi, lalu komputer merender tokoh 2D di dunia 3D bergaris tinta (three.js) tanpa pembuat video AI. Modul tampilan diadaptasi dari claude-animated-shorts (MIT).

### Diperbaiki
- **Musik dikecilkan dengan cara yang sama di pratinjau dan ekspor.** Pratinjau menurunkan musik dengan angka tetap saat narasi, sedangkan ekspor memakai kompresor yang kedalamannya mengikuti keras-pelan suara, jadi hasil ekspor bisa berbeda dari yang didengar. Sekarang keduanya memakai satu kurva: turun −9 dB saat narasi, tetap turun di jeda antar kalimat yang kurang dari 1 detik, dan naik pelan setelahnya. Sakelar baru **Kecilkan saat efek suasana** di panel Musik dan dialog ekspor ikut menurunkan musik −7 dB saat suasana pelabuhan, bawah air, angin, hujan, mesin, air deras, ombak kecil, atau dengung diputar, termasuk file perpustakaan yang ditaruh manual. Efek pendek seperti whoosh tidak memicunya.
- **Prompt Google Flow berbaris banyak tidak lagi terkirim berkali-kali.** Baris baru sebelumnya menekan Enter, sehingga satu klip masak bisa mengirim hingga 8 generasi dari potongan prompt, membuang kredit, dan menyimpan video yang tidak sesuai. Kartu "aktivitas tidak biasa" dari Flow kini langsung menghentikan job dengan pesan yang jelas.
- Mengganti **Gaya visual** tidak lagi membuat rencana motion di Penjelasan objek kedaluwarsa, tidak memaksa susun ulang berbayar, dan tidak membuang render atau penyusunan yang sedang berjalan. Langkah Ide kini menjelaskan bahwa gaya ini hanya untuk gambar buatan AI di proyek motion.

## [1.0.0] - 2026-10-02

Rilis pertama Bang Story (sebelumnya bernama Studio Cerita).

### Alur produksi
- Empat langkah: **Ide cerita → Naskah → Storyboard → Editor**, tersimpan otomatis di database lokal.
- Penyusun cerita memakai Gemini, OpenRouter, Groq, atau endpoint custom yang kompatibel dengan OpenAI. Daftar
  modelnya diambil langsung dari penyedia.
- Naskah bisa diubah, ditambah, dihapus, dan diurutkan ulang. Narasi boleh memuat tag ekspresi suara.
- Rencana visual dibuat dari naskah final: prompt gambar berlabel (dunia dan era, aksi, baju per adegan, hal yang
  harus dihindari), pemeran beserta lembar karakter, gerak kamera, transisi, dan arahan gerak video.
- 14 model gambar dan 34 model video Higgsfield, dengan perkiraan kredit dari endpoint `estimate`. Resolusi video
  bisa dipilih per proyek.
- Narasi dibuat dalam satu rekaman utuh (Gemini TTS atau ElevenLabs), lalu dipotong otomatis per adegan.
- Caption akurat dengan Whisper lokal (mode DTW). Klip lama bisa disinkronkan ulang dari tab Caption.
- Panel Musik bisa membuat prompt musik latar untuk Suno atau AI musik lain.

### Editor
- Pratinjau langsung dengan gerak kamera, transisi, caption karaoke, musik latar, dan overlay (logo, watermark,
  teks) yang bisa digeser di pratinjau.
- Timeline seperti editor video:
  - tarik tepi klip untuk mengatur panjangnya (video tidak bisa melebihi panjang aslinya);
  - geser dan potong suara, caption, musik, dan overlay;
  - **Potong** (S atau Ctrl+B) dan **Hapus** (Delete);
  - snap ke playhead dan sambungan;
  - overlay bertumpuk di baris masing-masing.
- Transisi diatur per sambungan dari tombol di antara klip. Panelnya punya pratinjau yang diputar berulang, durasi
  0,2–2 detik, dan tombol terapkan ke semua.
- Gerak kamera bisa diatur untuk klip gambar maupun video. Pratinjaunya diputar tanpa menggeser playhead.
- Caption:
  - 4 gaya dan pilihan tanpa caption;
  - 15 font (4 tegas, 9 kartun/komik, 2 tulisan tangan/elegan) dengan contoh di daftar;
  - ukuran, posisi, warna, dan kotak latar rounded;
  - teksnya bisa diedit langsung dan tersimpan otomatis.
- Suara: volume per klip dan volume narasi. Musik: volume, otomatis mengecil saat narasi, dipotong, dan digeser.

### Ekspor
- MP4 dirender dengan FFmpeg di komputer pengguna. Hasilnya sama dengan pratinjau karena aturan gerak, transisi,
  caption, dan potongan suara dipakai bersama (`src/shared/`).
- Gerak kamera halus memakai filter `perspective`. Caption memakai libass dengan kotak rounded, dan ukurannya
  sama dengan pratinjau.
- Proyek bisa diekspor berulang kali setelah diedit.

### Lainnya
- Kunci API milik pengguna (BYOK), disimpan terenkripsi dengan DPAPI Windows (`safeStorage`).
- Halaman About menampilkan versi aplikasi, tautan ke channel Bang Tutorial, dan video tutorial.
- Salinan siap jalan dengan skrip START untuk Windows dan macOS.
- Dokumentasi pengembang: [AGENTS.md](AGENTS.md) dan folder [docs/](docs/README.md).

### Batasan yang diketahui
Lihat [docs/masalah-diketahui.md](docs/masalah-diketahui.md). Yang paling terasa:
- gerak kamera di atas video masih bergetar di pratinjau (hasil ekspor halus);
- belum ada undo/redo;
- Whisper dan installer baru tersedia untuk Windows.
