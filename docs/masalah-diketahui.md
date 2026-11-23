# Masalah yang diketahui dan ide pengembangan

## Masalah terbuka

| Masalah | Keterangan | Petunjuk |
|---|---|---|
| Gerak kamera di atas **video** bergetar di **pratinjau** | Hasil ekspor sudah halus; yang bergetar hanya pratinjau editor. Overlay hardware sudah dimatikan dan opasitasnya 0,999, tapi pemilik aplikasi masih melihat getaran (kartu grafis NVIDIA). | Kemungkinan lain: konten video 24 fps vs transform 60 fps, atau compositor. Ide: gambar frame video ke `<canvas>` dan terapkan transform di canvas, atau putar pratinjau dari frame yang sudah diskalakan. |
| Belum ada undo/redo | Hapus overlay, caption, atau suara langsung terjadi (hapus klip ada konfirmasi). | Undo bisa dibuat di store renderer (riwayat snapshot) + IPC untuk aksi di main (split, setWords). |
| Whisper hanya untuk Windows | Biner yang disertakan hanya `whisper-cli.exe`. Di macOS, narasi baru otomatis kembali ke waktu perkiraan (`whisperTimes` menangkap error-nya), tapi tombol sinkron caption akan error. | Tambahkan biner whisper.cpp macOS, pilih sesuai `process.platform` di `cliPath()` (`whisper.ts`), dan sembunyikan fitur ini kalau binernya tidak ada. |
| Installer hanya Windows | `npm run dist` menghasilkan NSIS Windows. | Tambahkan target `mac` di `electron-builder.yml` (perlu sertifikat untuk distribusi). |
| Rekam ulang narasi mereset durasi | Durasi klip dan potongan suara manual kembali mengikuti suara baru. | Disengaja; bisa ditambah opsi "pertahankan durasi". |
| Sinkron Whisper menimpa edit caption manual | `syncCaptions` menulis ulang `meta.words` dari naskah, jadi teks caption yang diedit tangan kembali ke naskah. Ini terjadi pada mode "semua klip", dan pada klip yang memang perlu disinkronkan. | Lewati klip dengan `meta.editedWords`, atau tanya pengguna dulu. |
| Riwayat versi aset setelah split | Bagian kedua memakai gambar/video milik klip asal; riwayat versinya ada di klip asal. | Salin baris aset untuk klip baru kalau riwayat per bagian diperlukan. |
| Caption sulit digeser utuh | Potongan caption berdempetan, jadi menyeret badannya sering tidak punya ruang. | Tarik tepinya; atau izinkan geser yang ikut mendorong potongan tetangga. |
| Kamera sinematik 3D baru diuji dengan AI palsu | Rencana demo (kapal mengapung, pompa) dirender dan diperiksa frame per frame, dan jalur AI diuji dengan jawaban palsu. Belum dicoba dengan Claude/GPT sungguhan, jadi kepatuhan model pada `cameraHints` belum terukur. | Susun beberapa adegan sungguhan lalu bandingkan `reason` tiap shot dengan narasinya. |
| Tampilan benda terbatas pada prop dari bagian | Penampang, exploded, dan sinar-X hanya bekerja pada prop `custom` dan kit bawaan (kapal, kapal selam, torpedo, dll.), bukan rumah, pohon, papan, atau tokoh. Label menunjuk kotak benda menurut tinggi (`y`), bukan bagian tertentu. Model 3D luar (glTF) belum didukung. | Tambah `target` per bagian (indeks part) untuk label, dan pemuat glTF bila aset luar dibutuhkan. |
| Dunia dan gaya kamera cerita baru diuji dengan AI palsu | Pasar dan kampung Nusantara, Timur Tengah, Asia Timur, modern, hujan, kabut, dan rencana lama "Pembeli Sepi" dirender dan diperiksa per frame. Pemilihan wilayah, cuaca, dan tokoh oleh model sungguhan belum diukur. | Susun ulang satu proyek cerita dengan model biasa, lalu periksa `region`, `hat`, dan `reason` tiap shot. |
| Hujan dan atap tanpa lengkung | Hujan berupa garis tipis yang mengikuti kamera dan tidak memercik di tanah. Atap Asia Timur memakai limas lebar, belum lengkung. | Percikan di tanah dan atap lengkung dari beberapa limas bertingkat bila perlu. |
| Unduhan link Clipper belum diuji sungguhan | Jalur yt-dlp (pasang, baca info video, unduh, subtitle otomatis json3) ditulis mengikuti dokumentasinya, tetapi belum dijalankan terhadap situs asli. Impor file, Whisper, pilih momen, terjemahan, tata letak AI, dan render sudah diuji dengan model sungguhan. | Uji satu link YouTube pendek; kalau argumen atau format json3 berbeda, perbaikannya di `services/ytdlp.ts` dan `wordsFromJson3`. |
| Unggah Upload-Post baru diuji dengan server tiruan | Bentuk permintaan mengikuti dokumentasi resmi dan lolos terhadap server tiruan lokal (`STUDIO_UPLOAD_POST_URL`); belum pernah mengunggah ke akun asli. | Uji satu klip ke satu jejaring dengan akun sungguhan. |
| Kamera Clipper mengikuti satu wajah, bukan pembicara | *Kamera mengikuti wajah* memilih satu wajah per klip dan setia padanya; ia tidak tahu siapa yang sedang bicara, jadi di podcast dua orang kamera tidak pindah ke lawan bicara. Di podcast yang sudah diedit multi-kamera ini tidak terasa, karena sumbernya sendiri pindah ke pembicara dan kamera ikut melompat di frame pergantiannya; di sumber satu kamera lebar, atau di shot lebar berisi beberapa orang, pilihannya bisa jatuh ke orang yang diam. | Pilih orangnya dengan menaruh kotak layar padanya. Untuk pindah otomatis ke pembicara perlu deteksi gerak bibir atau diarisasi suara. |
| Subtitle Clipper sekitar 1% lebih rendah di file jadi | Di pratinjau Clipper, subtitle kata-per-kata (komponen `Caption`, DOM) tampil sekitar 1% tinggi frame lebih tinggi daripada di MP4 (libass). Hook, banner, nama channel, terjemahan, layar, dan zoom sama persis. Selisih ini sudah ada sejak Clipper pertama dibuat. | Bandingkan pratinjau editor biasa dengan ekspornya untuk gaya caption yang sama; kalau selisihnya juga ada di sana, perbaikannya di perhitungan baseline `buildAss`, kalau tidak di wadah `Caption` pada `ClipperPreview`. |
| Saran efek suara dan zoom baru diuji pada satu video uji | AI memilih bunyi dan zoom dari teks ucapan saja; ia tidak melihat gambarnya, jadi "reaksi" ditebak dari kata-katanya. Baru diuji dengan satu klip berbahasa Inggris. Kecocokan waktu (bunyi tepat di katanya, musik masuk dan menghilang) sudah diukur di file jadinya. | Kirim beberapa frame di sekitar kandidat zoom ke model vision untuk memastikan memang ada reaksi; uji dengan podcast berbahasa Indonesia. |
| Tidak semua model sudah diuji langsung | Katalog Higgsfield berisi 48 model; sebagian besar baru diuji lewat body permintaan, belum lewat generate sungguhan. Penyedia LLM selain Gemini juga belum semuanya diuji. | Uji model yang sering dipakai, lalu catat model yang bermasalah. |

## Ide pengembangan

- **Gaya kartun klasik tanpa garis di dunia**: pengukuran 20 Shorts gaya klasik menunjukkan garis tinta hanya ada di tokoh dan prop
  utama (16 dari 18 video), sedangkan mesin menggaris semua permukaan. Perlu lapisan tinta khusus prop dan perbandingan still
  dengan gaya sekarang sebelum dijadikan bawaan. Sumber: [audits/animated-shorts-skill.md](audits/animated-shorts-skill.md).
- Undo/redo dan riwayat versi per klip di editor.
- Ekspor langsung ke YouTube (OAuth) dengan judul dan deskripsi dari naskah.
- Template intro/outro dan watermark tersimpan per channel.
- Pilihan TTS lokal (tanpa API) untuk pengguna tanpa kunci.
- Dukungan macOS penuh (Whisper, installer).
- Unit test untuk modul `src/shared/` (caption, timeline, motion) dengan Vitest.
