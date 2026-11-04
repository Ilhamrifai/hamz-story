# Riset motion control untuk video affiliate

Tanggal pemeriksaan: 4 November 2026. Kebutuhan: talent AI memperagakan produk dan video produk tanpa talent.
Kajian berdasarkan dokumentasi resmi serta kode Bang Story; belum ada uji generasi berbayar atau pengukuran
kualitas hasil antarmodel. Rekomendasi produksi di bawah adalah penilaian untuk kebutuhan ini.

## Rekomendasi

Mulai dengan Kling 3.0 Motion Control melalui Higgsfield untuk talent, lalu gabungkan dengan foto/video asli
produk di editor. Buat gerakan talent dalam potongan 4–6 detik; detail kemasan dan demonstrasi mekanisme barang
lebih mudah dinilai lewat materi produk asli. Untuk produk tanpa talent, gerak zoom/pan dari foto asli sudah
bisa dipakai di Bang Story; generasi image-to-video menjadi pilihan tambahan untuk suasana dan gerak lebih kompleks.

Motion control menerima gambar karakter dan video gerakan. Gambar menentukan penampilan, sedangkan video
menjadi acuan aksi. Higgsfield menyediakan endpoint Kling 3.0 Standard dan Pro dengan dua masukan tersebut.
[Dokumentasi Standard](https://open.higgsfield.ai/models/kling-video/v3/motion-control/std/api-reference),
[dokumentasi Pro](https://open.higgsfield.ai/models/kling-video/v3/motion-control/pro/api-reference).

## Pilihan alat

| Pilihan | Kegunaan untuk affiliate | Pertimbangan |
|---|---|---|
| Kling 3.0 Motion Control | Talent menunjuk, mengangkat atau memperlihatkan barang mengikuti rekaman gerakan | Kandidat pertama karena Higgsfield sudah dipakai aplikasi; ketepatan produk perlu diuji |
| Runway Act-Two | Presenter berbicara dan melakukan gestur berdasarkan video penampilan | Kandidat pembanding; gerak tubuh dari referensi tersedia untuk masukan karakter berupa gambar |
| Higgsfield UGC Factory | Pembuatan iklan dengan presenter, naskah, close-up produk, audio, dan caption | Lebih dekat ke alur affiliate lengkap; perlu uji sendiri jika ingin produksi lewat antarmuka Higgsfield |
| Gerak kamera foto asli | Sorotan kemasan, warna, tulisan, dan detail produk | Menjaga piksel produk asli; tidak membuat sudut pandang baru atau tangan berinteraksi |

Act-Two mendokumentasikan durasi hingga 30 detik dan keluaran vertikal 720×1280 pada 24 fps. Masukan karakter
berupa video mempertahankan gerak video asal tetapi tidak memberikan kendali gestur seperti masukan gambar.
[Panduan Act-Two](https://help.runwayml.com/hc/en-us/articles/42311337895827-Performance-Capture-with-Act-Two).

UGC Factory menawarkan format review, unboxing, try-on, dan tutorial. Ini keterangan vendor mengenai alurnya,
bukan bukti bahwa kemasan atau hasil penggunaan produk selalu akurat.
[UGC Factory](https://higgsfield.ai/skills/ugc).

## Hal yang menentukan hasil

1. Rekam satu orang dengan kamera stabil, gerakan sedang, dan tanpa pergantian shot.
2. Samakan framing gambar karakter dengan video: setengah badan mengikuti setengah badan, tangan terlihat.
3. Mulai dengan satu aksi: menunjuk barang, mengangkat barang perlahan, atau memperlihatkan sisi depan.
4. Siapkan gambar karakter dengan barang yang benar sebelum generasi, lalu periksa kontak tangan dan barang.
5. Pisahkan close-up logo/teks kecil menjadi shot produk asli bila hasil generatif belum memenuhi kebutuhan.

Butir 1–2 mengikuti panduan input model; butir 3–5 merupakan rancangan uji produksi untuk affiliate.
Dokumentasi Kling melalui Runway mencantumkan minimum 3 detik, maksimum 30 detik untuk orientasi video,
10 detik untuk orientasi gambar, serta pilihan 720p/1080p. Batas unggahan harus diperiksa lagi pada gateway
yang dipakai, karena spesifikasi file antarlayanan dapat berbeda.
[Panduan Kling Motion Control di Runway](https://help.runwayml.com/hc/en-us/articles/50280558448147-Creating-with-Kling-3-0-Motion-Control).

Kling menjelaskan bahwa facial element pada Motion Control memakai informasi wajah, bukan pakaian atau properti.
Karena itu, fitur tersebut tidak bisa dianggap sebagai pengunci identitas produk.
[Panduan resmi Kling](https://kling.ai/quickstart/motion-control-user-guide).

Kling juga mengakui kemungkinan perubahan bentuk produk, jari, tulisan, logo, dan kontak tangan dengan benda.
Saran memakai materi produk asli pada shot detail merupakan konsekuensi produksi dari keterbatasan tersebut.
[Batasan generasi video menurut Kling](https://kling.ai/blog/limitations-of-current-ai-video-generation-technology).

## Suara dan dialog

Tentukan sejak awal apakah talent perlu berbicara ke kamera. Motion control bukan pengganti otomatis untuk
menyelaraskan ucapan baru. Rekaman referensi dapat membawa penampilan dan suara asal; menggantinya dengan TTS
berisi kalimat berbeda belum membuktikan mulut akan sesuai. Untuk dialog khusus, uji rekaman referensi dengan
naskah akhir, Act-Two, atau tahap lip-sync tersendiri.

API Higgsfield mengaktifkan `keep_original_sound` secara bawaan. Untuk alur Bang Story saat ini, pilih `no`
dan gunakan trek narasi proyek. Jika ingin mempertahankan ucapan talent, diperlukan alur audio khusus:
aplikasi saat ini menyiapkan narasi terpisah dan tidak memakai suara bawaan video sebagai narasi ekspor.
[Parameter audio Higgsfield](https://open.higgsfield.ai/models/kling-video/v3/motion-control/pro/api-reference).

## Biaya indikatif

Harga USD yang terlihat saat pemeriksaan; bukan penawaran akun atau harga paket langganan web.

| Layanan/model | Per detik | 5 detik | 10 detik |
|---|---:|---:|---:|
| Higgsfield Kling 3.0 Standard, promo 50% | $0.063 | $0.315 | $0.630 |
| Higgsfield Kling 3.0 Pro, promo 50% | $0.084 | $0.420 | $0.840 |
| fal Kling 3.0 Standard | $0.126 | $0.630 | $1.260 |
| fal Kling 3.0 Pro | $0.168 | $0.840 | $1.680 |
| Runway Act-Two API | $0.050 | $0.250 | $0.500 |

Higgsfield menampilkan harga normal Standard $0.126/detik dan Pro $0.168/detik. Halaman harga memiliki informasi
promo dan snapshot pencarian yang berbeda, jadi konfirmasi biaya akun sebelum submit. Angka tabel memakai
halaman model yang dibuka langsung, bukan kutipan cache pencarian.
[Harga Standard](https://open.higgsfield.ai/models/kling-video/v3/motion-control/std/playground),
[harga Pro](https://open.higgsfield.ai/models/kling-video/v3/motion-control/pro/playground).

fal mencantumkan tarif di atas; Runway Dev menjual kredit $0.01 dan Act-Two memakai 5 kredit/detik.
Biaya gambar, TTS/lip-sync tambahan, pengulangan, dan pajak belum termasuk.
[Harga fal](https://fal.ai/kling-motion-control),
[harga Runway Dev](https://docs.dev.runwayml.com/guides/pricing/).

Contoh anggaran: dua shot talent masing-masing 5 detik, dua percobaan per shot = 20 detik generasi.
Kling Pro di Higgsfield menjadi sekitar $1.68 dengan promo tersebut, atau $3.36 pada tarif normal.
Hitung biaya per shot yang lolos pemeriksaan, bukan hanya tarif termurah per detik.

## Rancangan video affiliate pertama

Ini contoh susunan produksi 20 detik, bukan hasil pengujian konversi:

| Waktu | Materi | Cara membuat |
|---|---|---|
| 0–4 detik | Pembuka: masalah atau kebutuhan pembeli | Talent AI dengan satu gestur sederhana |
| 4–9 detik | Bentuk barang dan satu manfaat utama | Foto asli, gerak kamera, label singkat |
| 9–15 detik | Detail atau cara penggunaan | Rekaman produk asli; image-to-video jika hasilnya sudah diperiksa |
| 15–20 detik | Ringkasan manfaat dan ajakan melihat produk | Talent AI atau kartu produk dengan narasi |

Untuk percobaan awal, gunakan satu produk, satu talent, dan satu set pencahayaan. Rekam tiga acuan gerakan
pendek: menunjuk, mengangkat, dan memperlihatkan barang. Bandingkan Standard dan Pro memakai input yang sama.
Nilai wajah, jari, posisi barang, logo, kestabilan kemasan, dan aksi yang benar-benar terbaca; catat jumlah
percobaan serta biaya shot yang akhirnya dipakai.

## Kelayakan integrasi Bang Story

Hasil pemeriksaan kode lokal:

- `src/shared/higgsfield-catalog.json` belum mencantumkan endpoint `motion-control`.
- `videoBody` di `src/shared/higgsfield.ts` menerima gambar, prompt, dan durasi, tanpa video gerakan.
- `generateClipVideo` di `src/main/generation.ts` belum menyediakan acuan gerakan.
- `uploadFile` di `src/main/services/higgsfield.ts` sudah mengenali MP4; validasi batas dan alur unggah video
  referensi belum diuji untuk model ini.
- Gerak kamera foto, narasi, caption, editor, dan ekspor sudah tersedia untuk merangkai hasil.

Usulan MVP: tombol **Motion control** per klip, pilihan gambar talent+produk, unggah dan potong video gerakan,
pilihan Standard/Pro, orientasi, estimasi biaya, lalu submit manual. Hasil menjadi versi video biasa sehingga
pratinjau dan ekspor memakai aset yang sama. Simpan acuan sebagai aset proyek agar dapat dipakai ulang;
perubahan skema/IPC mengikuti aturan repo bila implementasi dilanjutkan.

Gunakan endpoint `kling-video/v3/motion-control/std` atau `/pro`. Body minimal yang terdokumentasi:
`image_url`, `video_url`, `prompt`, `character_orientation`, `keep_original_sound`.
Jangan menambahkan model ke katalog biasa sebelum alur input video tersedia. Skema Higgsfield yang dibaca belum
mencantumkan facial elements; jangan menganggap fitur wajah dari antarmuka Kling otomatis tersedia di gateway ini.
fal mendokumentasikan `elements` khusus wajah, dengan orientasi `video`.
[Skema fal](https://fal.ai/models/fal-ai/kling-video/v3/pro/motion-control/api).

Langkah pertama yang disarankan adalah uji kecil melalui antarmuka Higgsfield, impor hasil ke Bang Story,
dan ukur kualitas produk serta biaya. Integrasi penuh diputuskan setelah ada shot affiliate yang layak dipakai.
