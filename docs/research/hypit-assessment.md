# Kajian Hypit untuk Bang Story

Tanggal kajian: 30 Oktober 2026. Hypit 0.3.1, commit `0762c6be56c0af43fff3cdbdb285e21414dd249b` (29 Oktober 2026).

## Kesimpulan

Layak sebagai alat bantu membaca video referensi, menyiapkan footage, dan merekonstruksi pola editing.
Penggunaan pribadi atau produksi komersial untuk channel sendiri diizinkan tanpa biaya lisensi Hypit.
Generasi footage baru tetap bergantung pada layanan/model dan kuotanya. Tidak ada jaminan hasil generatif identik
frame demi frame dengan referensi.

Untuk Bang Story, integrasi terbatas sebagai proses pembantu lebih masuk akal daripada mengganti engine editor dan ekspor.
Alternatif paling ringan adalah membangun fitur analisis referensi dengan FFmpeg/Whisper yang sudah dipakai Bang Story,
kemudian menambahkan Hypit hanya bila sistem komponennya memang dibutuhkan.

## Cakupan pemeriksaan

Diperiksa: lisensi; manifest paket; petunjuk produksi berbasis referensi; dokumentasi provider, runtime, dan Windows;
implementasi media lokal; bagian renderer HTML; contoh provider. Daftar pohon repo dipin ke commit di atas.
Snapshot teks parsial dan hash ada di `tmp/hypit-analysis/downloaded-files.json`. Beberapa unduhan sumber timeout.
Tidak memasang dependency, menjalankan kode Hypit, mengunggah video, menghubungkan akun, atau memanggil model berbayar.
Ini kajian kelayakan statis, bukan audit keamanan menyeluruh atau uji kompatibilitas runtime.

## Gratis dan batas lisensi

[LICENSE](https://github.com/hypit-ai/hypit/blob/0762c6be56c0af43fff3cdbdb285e21414dd249b/LICENSE) menyebut modified Apache License 2.0 dengan ketentuan tambahan:

- Boleh menjalankan sendiri pada infrastruktur sendiri, termasuk untuk pekerjaan komersial dan pekerjaan klien.
- Layanan multi-tenant atau layanan hosted/managed/SaaS bagi pihak ketiga membutuhkan lisensi komersial/izin tertulis.
  Definisi tenant berpusat pada workspace pihak yang berbeda, termasuk layanan tanpa biaya.
- Redistribusi Hypit atau turunannya untuk keuntungan komersial, termasuk dibundel dalam aplikasi, dibatasi.
- Identitas/logo/hak cipta yang muncul pada CLI, laporan, manifest, atau permukaan turunannya tidak boleh dihapus
  pada penggunaan yang menampilkan komponen itu kepada pengguna.
- Output yang dibuat dimiliki pembuatnya, dengan syarat layanan model pihak ketiga tetap berlaku.

Artinya: penggunaan Bang Story sendiri untuk channel pengguna dapat mengikuti izin penggunaan internal.
Jika kelak Bang Story dijual dengan Hypit di dalamnya atau dioperasikan untuk banyak pengguna, evaluasi lisensi lagi.
Mengoperasikan CLI terpisah tidak otomatis menghapus kewajiban redistribusi atau layanan pihak ketiga.

## Biaya operasional

| Bagian | Biaya dan ketergantungan |
|---|---|
| Probe, ekstrak frame, lembar cuplikan, potong video | Pemrosesan lokal; tidak membutuhkan kredit generasi video |
| Render grafis/teks berbasis kode | Dapat lokal tanpa model generasi; memakai CPU/RAM/waktu render |
| Transkripsi lokal | Model speech dan persiapan dependency; performa bergantung perangkat |
| Menafsirkan gaya visual/menulis komposisi | Perlu agent/model yang mampu membaca bukti; mengikuti biaya/kuota akun yang dipakai |
| Membuat footage AI baru | Kuota atau tagihan provider/model terpilih |
| Menggunakan kembali footage yang sudah ada | Tidak perlu biaya generasi untuk bagian yang dipakai ulang |

[Dokumentasi provider](https://github.com/hypit-ai/hypit/blob/0762c6be56c0af43fff3cdbdb285e21414dd249b/docs/guide/providers.md) memisahkan model, provider, endpoint, dan akun.
HypiHub merupakan jalur hosted bawaan yang direkomendasikan repo; provider lain atau deployment sendiri dapat ditambahkan.
Pemasangan tool tidak memberikan saldo model atau akses gratis ke semua model.

Tidak ditemukan adapter akun browser Google Flow Pro pada paket/dokumen yang ditinjau. Tree paket mencakup
provider API dan runtime lokal, tetapi tidak menunjukkan paket google-flow/gflow khusus. Model Veo yang ditawarkan
sebuah gateway API bukan akses ke saldo akun Flow browser. Adapter perlu dibuat bila Hypit hendak menjalankan jalur
Flow Bang Story; alternatifnya Hypit hanya menyiapkan rencana dan Bang Story tetap melakukan generasi.

## Video referensi dan footage per klip

[Reference video](https://github.com/hypit-ai/hypit/blob/0762c6be56c0af43fff3cdbdb285e21414dd249b/skills/hypit/references/creation/reference-video.md) mendokumentasikan transkrip dengan waktu,
frame, grid bertanda waktu, kandidat pergantian visual, serta potongan video. Agent membaca bukti tersebut,
mencatat analisis dan timeline, lalu menyusun komposisi yang dapat dijalankan ulang.

Ada tiga hasil berbeda yang perlu dipilih pengguna:

1. Memakai bagian dari video sumber: potong rentang waktu menjadi footage klip. Isi gambar mengikuti video yang
   dipotong, termasuk teks/logo/efek yang sudah menyatu dengan gambar; tidak memperoleh file mentah atau layer asal.
2. Membuat ulang dengan AI: gunakan frame, deskripsi, dan gerak referensi sebagai arahan. Identitas, gerakan,
   objek, dan detail dapat berbeda. Tidak dapat menjanjikan salinan identik dari generasi baru.
3. Membuat ulang editing: susun tempo, urutan footage, caption, layout, efek, dan audio serupa menggunakan media
   yang disediakan/dihasilkan. Memerlukan implementasi komposisi dan pemeriksaan hasil.

Lisensi kode Hypit tidak memberikan hak atas video referensi pihak lain. Untuk pemakaian footage sumber,
gunakan materi sendiri atau yang memang diizinkan untuk digunakan.

## Temuan implementasi yang membatasi klaim sama persis

[`media-local/src/files.ts`](https://github.com/hypit-ai/hypit/blob/0762c6be56c0af43fff3cdbdb285e21414dd249b/packages/media-local/src/files.ts), fungsi `visualBoundaries`, secara bawaan
menyampel 12 gambar per detik, mengecilkan gambar ke 32x32 RGB, menghitung rata-rata selisih piksel antar-sampel,
dan menandai skor >= 0,1. Ini detektor kandidat perubahan visual, bukan pemahaman semantik adegan.
Flash/gerak dapat terdeteksi sebagai batas, sementara transisi halus atau perubahan kecil dapat luput.
Resolusi sampling default sekitar 83 ms, sehingga kandidat bukan hasil deteksi cut yang dijamin tepat per frame.
Pemeriksaan frame lebih rapat diperlukan untuk rekonstruksi ketat.

Alat `cut` menerima start/end yang ditentukan; alat itu tidak otomatis menyediakan importer timeline Bang Story.
Repo juga memakai bahasa komposisi dan runtime tersendiri. Integrasi bukan sekadar menambah dropdown atau satu API call.

[Development guide](https://github.com/hypit-ai/hypit/blob/0762c6be56c0af43fff3cdbdb285e21414dd249b/docs/guide/develop.md) mensyaratkan Node 22.15+ dan pnpm untuk workspace.
FFmpeg/ffprobe, browser Chromium, serta Python/uv untuk layanan tertentu menambah kebutuhan persiapan.
Dokumentasi menyertakan jalur Windows, tetapi belum diuji pada komputer pengguna dalam kajian ini.
Renderer HTML memakai browser worker; jumlah worker harus dibatasi sesuai RAM/CPU, sehingga Hypit tidak otomatis
mempercepat ekspor Bang Story. Penggantian engine render bukan rekomendasi untuk masalah ekspor pengguna.

## Kecocokan dengan kode Bang Story

- `src/shared/types.ts`: Clip sudah punya visualPrompt, videoPrompt, durationMs, aset video, dan mediaInMs.
  Klip tambahan memiliki prompt dan aset tersendiri. Data ini cukup untuk tujuan pemetaan footage awal.
- `src/main/generation.ts`: generasi TTS mengubah durationMs berdasarkan audio + padding. Mode mengikuti durasi
  referensi perlu keputusan terpisah agar batas potongan tidak bergeser saat narasi dibuat ulang.
- `src/main/services/llm.ts`: generateJson menerima teks system/prompt/schema. Analisis visual langsung perlu
  dukungan input gambar/video atau jalur analisis eksternal; tidak otomatis tersedia dari prompt teks yang ada.
- Jalur Flow saat ini mengirim gambar dan prompt ke browser. Integrasi Hypit harus mempertahankan jalur akun ini
  bila pengguna ingin memakai kredit Pro yang sudah dimiliki.
- FFmpeg, job, impor media, dan editor timeline sudah ada; memakai renderer Hypit penuh menambah sistem kedua.

## Rancangan integrasi yang direkomendasikan

Fitur baru: **Analisis video referensi**.

1. Pilih file referensi lokal, lalu simpan asal media di proyek.
2. Probe video, temukan kandidat cut, ambil frame/grid, dan transkrip bila dibutuhkan.
3. Tampilkan daftar klip yang dapat dikoreksi: sumber start/end, durasi, narasi, gambar referensi, caption,
   gerak, transisi, serta pilihan footage sumber / generasi baru.
4. Simpan rencana sebagai data bertipe, misalnya referenceVideoId, sourceInMs, sourceOutMs, visualPrompt,
   videoPrompt, captionStyle. Validasi output analisis sebelum diimpor.
5. Pengguna memilih mengikuti waktu referensi atau menyesuaikan narasi baru.
6. Petakan footage ke aset/trim Bang Story; generasi bagian baru tetap lewat provider Bang Story yang sudah dipilih.
7. Pratinjau dan koreksi manual sebelum generasi massal atau ekspor.

Jika memakai Hypit, jalankan versi yang dipin sebagai proses pembantu terpisah, batasi konkurensi,
dan lakukan pertukaran data/file yang jelas. Jangan memberikan akses ke semua profil Chrome, database, atau secret
Bang Story hanya untuk membaca referensi. Aktivasi provider hosted dan unggahan media harus mengikuti jalur yang
memang dipilih pengguna.

Langkah paling bermanfaat berikutnya ialah menilai satu video referensi nyata dan menentukan apakah footage
akan dipakai langsung, dibuat ulang, atau digabung. Keputusan itu menentukan kebutuhan model, biaya, dan akurasi
hasil jauh lebih besar daripada pemasangan Hypit saja.
