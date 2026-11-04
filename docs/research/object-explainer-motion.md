# Penjelasan objek dengan motion graphics

Riset 4 November 2026; kebutuhan: total video sekitar satu menit atau lebih, adegan mengikuti alur,
memakai Claude untuk naskah dan arahan animasi, dengan tampilan catatan/diagram seperti referensi pengguna.

## Temuan sumber utama

- [Remotion + coding agents](https://www.remotion.dev/docs/ai/coding-agents): Claude Code dan coding agent
  lain bisa menyusun video berbasis kode. Ini alur proyek Remotion, bukan endpoint pembuat footage.
- [Remotion Sequence](https://www.remotion.dev/docs/sequence): isi ditempatkan pada timeline memakai
  `from` dan `durationInFrames`. Pembagian waktu per adegan dan kesesuaian dengan narasi tetap perlu dirancang.
- [Claude Motion](https://support.claude.com/en/articles/17454997-get-started-with-claude-motion): fitur
  web beta pada Team/Enterprise membuat animasi teks, chart, bentuk dan gambar sebagai kode, lalu dapat
  diekspor MP4. Bukan model footage realistis. Keberadaan fitur web tidak berarti ada API Claude Motion
  yang otomatis dapat dipanggil oleh aplikasi BYOK ini.
- [Lisensi Remotion](https://www.remotion.dev/docs/license/pricing): ketentuan berbeda berdasarkan
  kelayakan individual/perusahaan dan penggunaan otomatisasi. Jangan mengasumsikan lisensi MIT atau
  memasukkan engine baru sebagai dependensi tanpa meninjau kebutuhan integrasinya.

## Rekomendasi editorial dan implementasi

Klarifikasi pengguna setelah implementasi awal: target 60 detik berisi **dua atau tiga adegan panjang**,
dengan beberapa perkembangan visual di dalam setiap adegan. Rekomendasi enam adegan per menit sebelumnya
digantikan oleh [riset cut-out dan cross-section](cutout-cross-section-animation.md). Perencana kode saat
ini masih memakai sekitar sepuluh detik per adegan; perubahan perencana tersebut belum diterapkan oleh
riset lanjutan ini. Materi menentukan pembagiannya; jangan mengisi durasi dengan klaim baru.

Bang Story sudah punya renderer Canvas 2D terisolasi dan ekspor FFmpeg dengan aset MP4 yang sama dengan
pratinjau. Sempurnakan alur tersebut: target total dan anggaran kata yang eksplisit, gaya bersama,
rekomendasi per klip, pengungkapan diagram mengikuti cue narasi, serta ruang label/caption yang terbaca.
Gaya catatan hanya mengambil prinsip umum kertas, tinta, kartu, garis dan aksen; tidak menyalin identitas
kreator, logo, antarmuka media sosial, atau wajah pada referensi.

Implementasi ini tidak memasang Remotion, HyperFrames, yt-dlp atau Whisper baru. Footage asli dapat
diimpor, gambar bisa digerakkan secara lokal, dan sisipan generatif tetap lewat aksi Flow yang sudah ada.
Pembuatan naskah/rekomendasi/kode memakai kuota penyedia terpilih; render Canvas berjalan di komputer.
Uji integrasi memakai AI tiruan, sehingga belum menjadi penilaian kualitas keluaran model sungguhan.
