# Changelog

Semua perubahan penting dicatat di sini. Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/),
dan nomor versi mengikuti [Semantic Versioning](https://semver.org/lang/id/): **mayor** untuk perubahan yang merusak
data atau alur lama, **minor** untuk fitur baru, **patch** untuk perbaikan.

Cara menaikkan versi ada di [docs/pengembangan.md](docs/pengembangan.md#versi-dan-rilis).

## [Belum dirilis]

### Ditambahkan
- **Caption bisa digeser bebas**: buka tab Caption di Editor, lalu seret caption di pratinjau ke mana saja. Posisinya tersimpan, ikut ke hasil ekspor di titik yang sama, tidak pernah terpotong di tepi frame, dan menempel ke garis tengah saat didekatkan. Klik Atas, Tengah, atau Bawah untuk kembali ke posisi tetap.
- **Masak Anime suasana Dari alam, potong cepat**: bahan diambil langsung dari alam (kepiting di rawa bakau, kelapa dibelah di pohon), lalu diperas, dipotong di tunggul kayu, dan dimasak, dalam montase cepat dengan potongan sekitar 1 sampai 1,5 detik per shot. Ritmenya diambil dari klip contoh 5 detik berisi 5 shot. Setiap segmen 8 detik berisi 5 sampai 7 shot. Tombol "Coba ide ini" berganti jadi 5 ide yang dimulai dari menangkap ikan (bubu, tangan di rawa bakau, jala, pancing, tombak bambu), dan klik satu ide mengisi seluruh alurnya ke kotak masakan.
- **Masak Anime suasana Desa Indonesia 2D**: pilihan **Suasana** baru di Beranda dan di langkah Ide. Desa memakai dapur desa dengan tungku kayu dan jendela ke sawah, garis tinta cel dan latar gouache, cahaya sore dari kiri, serta satu shot tenang dengan satu aksi utama per segmen (kamera diam atau satu gerak pelan). Aturan gerak, kamera, dan suaranya diambil dari panduan animasi 2D pedesaan, dan semua segmen tetap di satu tungku supaya frame terakhirnya bisa disambung. Suasana hutan berkabut tetap jadi bawaan.
- **Peta geografi**: tab baru di sebelah Masak Anime untuk Shorts fakta geografi di atas peta satelit 3D yang terang, dengan garis neon dan ikon 3D. AI menulis narasi dokumenter (pembuka, konteks, twist, penutup) beserta prompt peta tiap segmen, dan frame terakhir tiap video menjadi frame awal video berikutnya. Narasi dibuat oleh suara narator aplikasi supaya konsisten dan punya caption, fakta bisa diambil dari riset bersumber, dan tombol **Minta 10 ide dari AI** memberi pilihan topik sebelum kredit terpakai. Perpustakaan bunyi mendapat grup **Peta dan data** (8 jenis), dan bass dalam, pindai digital, serta bip radar sudah punya bunyi bawaan.
- **Perpustakaan bunyi**: folder per jenis efek beserta `DAFTAR-EFEK.md` berisi 44 jenis efek, kata kunci pencarian, dan tempat mengunduhnya. File kamu menggantikan bunyi otomatis jenis yang sama, digilir kalau ada beberapa, dan dipakai di semua format termasuk video lama. Hening di awal file dibuang dan volumenya disamakan supaya bunyi tetap jatuh tepat pada kejadiannya. AI baru memakai jenis tambahan seperti riser atau tawa setelah foldernya terisi.
- **Masak Anime**: tab baru untuk video masak bergaya anime lukisan tanpa narator. AI membagi masakan menjadi segmen dari bahan mentah sampai hidangan jadi, blok gaya masuk utuh ke setiap prompt video dan hanya mendeskripsikan teknik gambarnya tanpa menyebut studio atau seniman, dan frame terakhir tiap video menjadi frame awal video berikutnya. Suara asli video dipakai kalau ada, dan kalau tidak ada, AI menaruh bunyi masak sintetis.
- **Perbaikan Google Flow pada profil yang terbuka di mode agen**: menu akun kini ditutup lewat tombol silangnya setelah saldo dibaca, karena Escape tidak menutupnya dan panel itu menghalangi penutupan panel agen. Persetujuan hak gambar pada unggahan pertama kini muncul sebagai pesan yang jelas, bukan timeout atau "Flow berubah", dan tetap harus disetujui sendiri oleh pengguna.
- **Efek suara otomatis untuk cut-out dan video AI**: gaya cut-out mendapat bunyi dari keyframe rencana layernya, termasuk render lama. Video baru dari Higgsfield dan Google Flow, termasuk impor video manual Flow, diperiksa otomatis oleh model AI aktif (satu permintaan per video), lalu waktunya dicocokkan dengan puncak gerak yang diukur FFmpeg. Video lama dan video impor lain bisa diperiksa lewat tombol **Cari bunyi video** di Editor → Musik.
- **Efek suara otomatis untuk motion**: Motion kartun 3D kini punya bunyi yang jatuh tepat pada kejadiannya (benturan, ledakan, cipratan, langkah kaki, jatuh, kaget, transisi), dan animasi kode serta editorial meminta daftar bunyi dari AI. Bunyinya ikut bergeser, terpotong, dan berganti bersama video klipnya, bisa diatur satu per satu di Editor → Musik, dan ikut terdengar di ekspor. Video kartun lama ikut mendapatkannya.
- **Motion graphics editorial**: tab baru di Home, gaya baru di Penjelasan objek, dan pilihan per klip. Teks besar dan grafis bergerak mengikuti suara, naskah dibatasi 60 detik, dan file hasil render diperiksa (jumlah frame, layar hitam, gerak berhenti). Aturannya diadaptasi dari panduan Motion Graphics by Nalarka.
- **Motion kartun 3D**: tab baru di Home dan pilihan di Video kreatif. AI menyusun adegan sebagai data tervalidasi, lalu komputer merender tokoh 2D di dunia 3D bergaris tinta (three.js) tanpa pembuat video AI. Modul tampilan diadaptasi dari claude-animated-shorts (MIT).

### Diperbaiki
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
