# Riset video referensi → prompt dan footage

Tanggal: 4 November 2026. Pemeriksaan dokumentasi dan sumber publik; belum memasang repository,
mengunggah video pengguna, atau menjalankan generasi berbayar. Kemiripan hasil belum diukur.
Pengguna mengonfirmasi target: **video baru dengan produk kita, mengikuti adegan dan gerakan referensi**.

## Temuan utama

Ada repository untuk menyusun prompt dari video, tetapi prompt tersebut adalah rekonstruksi deskriptif.
Ia tidak mengembalikan prompt asli pembuat video dan tidak menjamin generasi baru identik per frame.
Untuk mempertahankan isi footage, gunakan potongan video sumber. Untuk membuat video baru mengikuti
referensi, simpan waktu tiap shot, gambar pembuka, gerak subjek, gerak kamera, dan transisinya secara terpisah.

Catatan yang sudah ada adalah [kajian Hypit](hypit-assessment.md), tanggal 30 Oktober 2026.
Pencarian kode Bang Story saat riset ini tidak menemukan importer/analisis video referensi.
Yang tersedia: impor MP4 per klip, prompt video yang bisa disalin, dan generasi Flow dari gambar awal.

## Kandidat

### 1. imooooc/video-to-prompt — kandidat paling sederhana untuk aplikasi

[Repository dan README](https://github.com/imooooc/video-to-prompt) menyediakan UI Next.js/TypeScript,
unggah video, analisis Gemini dengan kunci sendiri, serta prompt dengan urutan waktu, aksi, kamera,
dialog, dan gaya. [Lisensi MIT](https://github.com/imooooc/video-to-prompt/blob/main/LICENSE) mengizinkan
adaptasi dengan mempertahankan pemberitahuan lisensinya. Analisis memakai kuota/API Gemini; menghasilkan
prompt tidak sekaligus menghasilkan footage. README menyebut sampling dua frame per detik.

Temuan penting pada [template sumber](https://github.com/imooooc/video-to-prompt/blob/main/app/lib/prompt-template.ts):
output dibatasi 3–6 bagian, cut di bawah sekitar satu detik sengaja digabung, dan waktunya dibulatkan ke detik
utuh. Jadi versi bawaan lebih cocok untuk prompt ringkas daripada rekonstruksi setiap cut. Untuk kebutuhan
pengguna, ubah menjadi satu catatan per shot dengan batas waktu pecahan dan bukti gambar; jangan menggabungkan
shot singkat secara diam-diam. Penyimpanan kunci di browser dari contoh ini tidak diadopsi: Bang Story tetap
memakai `secrets.ts` dan panggilan provider dari main.

### 2. LunarXuan/video-prompt-reverse — referensi analisis yang lebih rinci

[README](https://github.com/LunarXuan/video-prompt-reverse) mendeskripsikan alat berbentuk skill, paket prompt
Mandarin/Inggris, adaptasi untuk beberapa model, serta gambar bukti. Repo secara eksplisit tidak mengklaim
mengembalikan prompt asli atau rekonstruksi yang identik per frame.

[Kontrak analisis](https://github.com/LunarXuan/video-prompt-reverse/blob/main/references/analysis-contract.md)
mencakup awal/akhir shot, opening/ending frame, lintasan subjek, kamera, transisi, timestamp bukti, tingkat
keyakinan, dan ketidakpastian. Ini lebih sesuai sebagai acuan desain data daripada paragraf prompt tunggal.
Belum ditemukan file `LICENSE` pada URL root yang diperiksa (404); jangan menganggap seluruh kode bisa
langsung disalin ke produk berlisensi bebas tanpa verifikasi tambahan. Tidak dipasang sebagai skill dalam riset ini.

### 3. hypit-ai/hypit — alur produksi dan editing lengkap

[Dokumentasi video referensi](https://github.com/hypit-ai/hypit/blob/main/skills/hypit/references/creation/reference-video.md)
menjelaskan transkrip bertimestamp, ekstraksi frame/grid, kandidat batas visual, dan pemotongan rentang video.
Ada pemeriksaan setiap frame untuk interval yang memerlukan pembacaan lebih rapat. Agent tetap perlu
menafsirkan bukti dan menyusun komposisi; pemasangan Hypit saja tidak otomatis menciptakan importer Bang Story.

[Lisensi saat diperiksa](https://github.com/hypit-ai/hypit/blob/main/LICENSE) adalah Apache yang dimodifikasi:
penggunaan internal memiliki izin, sedangkan redistribusi komersial dan layanan pihak ketiga tertentu
memerlukan lisensi komersial. Rekomendasi: pertahankan sebagai opsi proses pembantu; untuk MVP prompt
referensi, engine produksi lengkap ini lebih banyak integrasinya daripada yang diperlukan.

### 4. Breakthrough/PySceneDetect — alat bantu mempertahankan urutan shot

[Repository](https://github.com/Breakthrough/PySceneDetect) menawarkan deteksi cut/transisi, daftar start/end
dalam frame/waktu, ekstraksi gambar, dan pemotongan melalui FFmpeg. Lisensi BSD-3-Clause dan tersedia jalur
Windows. Alat ini tidak menulis prompt dan batas hasil deteksi tetap perlu diperiksa. Cocok digabung dengan
analisis visual, bukan dianggap sebagai model yang memahami isi cerita.

### Alternatif generatif: VACE

[VACE resmi](https://github.com/ali-vilab/VACE) mendukung reference-to-video, video-to-video, serta edit dengan
mask. Ini relevan jika kelak ingin mengubah bagian video dengan acuan visual langsung. Jalur inference yang
didokumentasikan memakai Python/CUDA/PyTorch dan bobot model tersendiri. Ini bukan alat pengambil prompt
dan bukan adapter akun Flow yang sudah tersedia; belum ada bukti logo/produk akan identik pada hasilnya.

## Rekomendasi untuk Bang Story

Bangun **Analisis video referensi** di tahap awal affiliate dengan alur berikut (usulan, belum implementasi):

1. Impor video referensi lokal sebagai sumber yang tidak diubah.
2. Temukan kandidat cut; tampilkan durasi dan batas per shot untuk dikoreksi.
3. Simpan frame pembuka/penutup dan beberapa frame aksi dari tiap shot, termasuk shot singkat.
4. Analisis visual/audio menjadi data yang bisa diedit: komposisi awal, produk/talent, aksi, kamera,
   pencahayaan, caption, transisi, prompt Inggris, dan hal yang belum pasti.
5. Tawarkan **Pakai footage asli**, **Salin prompt**, dan **Buat versi dengan produk kita** per shot.
6. Untuk generasi, pakai frame pembuka sebagai input gambar, bukan hanya mendeskripsikannya lewat teks.
   Jika mengganti produk, siapkan gambar pembuka dengan produk baru dahulu dan periksa detailnya.
7. Pertahankan durasi referensi sebagai pilihan eksplisit; narasi baru tidak boleh diam-diam menggeser batas shot.

[Google Flow](https://support.google.com/flow/answer/16353334?hl=en-PH) mendukung gambar awal/akhir dan visual
referensi; ketersediaan fitur tergantung model/pasar. Itu menyediakan kendali tambahan, bukan jaminan semua
gerakan di antara frame akan sama. Implementasi Bang Story saat ini mengirim satu gambar dan prompt melalui
`startGflowVideo`; fitur video/akhir-frame di UI Google belum otomatis tersedia di adapter lokal.

[Gemini video understanding](https://ai.google.dev/gemini-api/docs/video-understanding) mendukung video,
audio, timestamp, dan pengaturan sampling. Sampling renggang dapat melewatkan kejadian singkat, sehingga
deteksi cut dan bukti frame tetap berguna. Saat riset awal, `services/llm.ts:generateJson` hanya menerima
teks; implementasi setelah persetujuan menambahkan masukan gambar (lihat bagian terakhir). Kuota analisis Gemini dan kredit
generasi Flow merupakan bagian terpisah.

Kriteria percobaan berikutnya: satu referensi affiliate pendek, jumlah/urutan shot benar, batas waktu dan
gambar pembuka diperiksa, lalu bandingkan prompt dan hasil satu shot. Belum ada uji yang membenarkan klaim
“sama persis” untuk footage generatif baru.

## Jalur gerakan untuk kebutuhan yang dikonfirmasi

Rekomendasi teknis: pisahkan pembacaan urutan shot dari transfer gerakan. Untuk shot talent, kandidat
pengujian adalah [Kling 3.0 Motion Control melalui Higgsfield](https://open.higgsfield.ai/models/kling-video/v3/motion-control/pro/api-reference),
yang menerima gambar karakter (`image_url`) dan video gerakan (`video_url`). Buat gambar talent dengan
produk kita terlebih dahulu, lalu gunakan potongan referensi gerak untuk shot itu. Ini lebih sesuai
untuk mengikuti aksi daripada hanya menerjemahkan aksi menjadi kalimat prompt.

[Panduan Kling](https://kling.ai/quickstart/motion-control-user-guide) berfokus pada gerak karakter;
facial element hanya mengacu wajah, bukan properti. Jadi tidak ada dasar menganggap fitur ini mengunci
logo, kemasan, atau interaksi tangan-produk. Uji satu aksi sederhana, dengan framing yang sesuai,
dan jangan memakai seluruh montase sebagai satu motion reference. Detail persyaratan masukan harus
dicocokkan lagi dengan endpoint yang dipilih.

Untuk produk tanpa talent, coba Flow dengan frame produk yang sudah disiapkan; VACE merupakan jalur
edit video yang bisa diuji terpisah. Rekomendasi ini belum merupakan peringkat kualitas hasil.
Bang Story belum memiliki integrasi endpoint Kling Motion Control;
fitur Flow yang sudah ada juga belum otomatis mentransfer motion dari video referensi.

## Implementasi awal setelah persetujuan

Kartu **Video referensi** tersedia di **Ide → Video affiliate**, setelah foto produk. Implementasi
mandiri mempertahankan kandidat cut FFmpeg (maksimal 12 shot dari MP4 hingga 90 detik), lalu mengirim
frame awal/tengah/akhir berlabel waktu ke model penyusun cerita yang dipilih. `generateJson` kini
mendukung gambar pada Gemini, Claude, dan endpoint OpenAI-compatible; model harus mendukung vision.
Tidak memakai audio maupun engine editor dari repository riset di atas.

Pengguna memeriksa dan mengedit hasil, memilih shot, menyalin prompt, atau menambahkannya ke akhir
Storyboard. Gambar dengan produk sendiri dibuat melalui aksi terpisah menggunakan pembuka referensi
sebagai komposisi dan foto produk sebagai identitas. Pembuatan Flow tetap eksplisit. Ini merekonstruksi
arahan visual dari sampel, bukan mengambil prompt asli atau melakukan transfer gerak langsung.
