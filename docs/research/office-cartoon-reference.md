# Analisis referensi kartun kantor dan penerapannya

Referensi pengguna: `WhatsApp Video 2026-11-14 at 19.34.39.mp4`.
SHA-256: `cc257e654bd5ff59aa3be1999ed9a79a671ea57f111faeff7922f3e5d351f248`.
File sumber tetap utuh dan tidak dijadikan aset bawaan aplikasi.

## Metode dan batas bukti

FFmpeg membaca durasi 169,66 detik, gambar 720×1280, sekitar 29,99 fps, serta AAC stereo 44,1 kHz.
Analisis memakai 339 frame dengan jarak 0,5 detik, lembar kontak sepanjang video, tambahan 14 sampel
langkah dengan jarak 0,125 detik, dan OCR lokal Apple Vision atas tulisan yang terlihat. Caption yang
terbaca dipakai untuk memahami hubungan kalimat dan gambar; ini bukan transkrip audio verbatim.

Detektor perubahan gambar pada 10 fps, ambang `scene > 0.28`, memberi 60 kandidat perpindahan.
Median jarak kandidat sekitar 2,4 detik setelah interval di bawah 0,7 detik dikeluarkan. Angka ini
bukan hitungan pasti shot: kilatan, sapuan, dan layar ponsel juga dapat memicu detektor.
Artefak inspeksi ada di folder yang dicatat oleh `tmp/office-reference-latest.txt`.

Pembedaan penting: video memperlihatkan tokoh berkepala bulat dengan anggota badan seperti garis,
berada dalam ruang berperspektif dan bayangan. Menganggapnya sebagai gaya 2,5D cocok dengan bukti visual;
file video tidak membuktikan perangkat lunak, rig, maupun teknik asli pembuatnya.

## Susunan cerita yang terlihat

| Waktu perkiraan | Isi gambar dan tulisan | Fungsi visual |
|---|---|---|
| 0–6,7 dtk | Tokoh Dian, rekan, meja kantor dan angka gaji di atas kepala | Mengenalkan tokoh dan aturan dunia dengan objek yang langsung terlihat |
| 6,7–19,3 dtk | Lobi, satpam, orang lewat, lift/cermin dan angka tiap orang | Latar aktif memberi kesan kantor yang benar-benar dihuni |
| 19,3–33,7 dtk | Perbandingan dengan Raka, kopi, reaksi percakapan | Menukar fokus penyaji dan pendengar, menjaga identitas pakaian dan tag |
| 33,7–61,1 dtk | Rapat, pekerja magang, Pak Anton, bos, laporan dan angka berlebihan | Peran, beban kerja dan reaksi dibaca lewat wajah, benda dan skala angka |
| 61,1–97 dtk | Ponsel, catatan/transkrip, pembagian tugas dan layar presentasi | Penjelasan produk memakai insert dan grafis, sehingga tokoh tidak harus bergerak terus |
| 97–116 dtk | Reaksi bos/manajer dan perubahan angka gaji | Wajah ditahan untuk memberi waktu membaca konsekuensi dan lelucon |
| 116–134,5 dtk | Lobi lagi, rekan dan satpam bereaksi pada tokoh utama | Menggunakan tempat dan pemeran lama untuk memperlihatkan perubahan keadaan |
| 134,5–169,66 dtk | Ponsel, ruang kerja lebih sepi, tokoh utama dan kartu ajakan | Pergantian fokus antara benda, ekspresi, dan pesan penutup |

Waktu merupakan penanda inspeksi, bukan segmentasi dialog yang dijamin akurat sampai per kata.

## Temuan per unsur

### Bentuk, pakaian dan identitas

Kepala putih besar, mata dan mulut sederhana, rambut/topi yang berbeda, badan berpakaian dan kaki tipis
membuat wajah cepat terbaca pada layar vertikal. Batik, kemeja, jas, hijab, kacamata, kartu identitas,
laptop dan gelas menyampaikan peran tanpa harus dijelaskan lewat narasi tambahan.

Identitas itu harus stabil antars shot. Tokoh bernama bukan kerumunan acak; karakter utama, rekan,
penyaji/manajer dan satpam punya tugas berbeda. Orang tambahan cukup memperkaya ruang. Implementasi
mempertahankan pemeran proyek dan menambah `role` pada penampilannya dalam shot; tidak menyalin tokoh
atau aset produk dari referensi. Siluet, baju dan rambut para ekstra dibedakan secara deterministik.

### Ekspresi dan berbicara

Banyak frame memakai wajah biasa: mata terbuka, mata setengah tertutup, senyum kecil, mulut kecil atau
kerut khawatir. Reaksi besar dipakai pada kejutan atau konsekuensi. Pergantian ekspresi berkaitan dengan
kalimat dan siapa yang menerima informasi, bukan semua tokoh meniru wajah tokoh utama.

Mulut terbuka berulang terlihat pada sejumlah bagian penyampaian. Sampel visual tidak cukup untuk
menyimpulkan sinkronisasi fonem. Karena itu implementasi hanya menambahkan mulut berbicara bergaya
kartun selama aksi `talk`, bukan mengklaim lip-sync. Aksi `listen` tidak membuka mulut. `nod` dan `shake`
memberi gerak kepala kecil dengan masuk/keluar lembut; ekspresi besar dan kedipan tetap memakai sistem lama.

### Langkah dan aksi berurutan

Cuplikan lobi menunjukkan langkah, ayunan kaki dan perpindahan posisi yang harus dibaca sebagai satu
aksi. Pada mesin lama, posisi mengikuti jarak/waktu tetapi kaki selalu memakai jam 0,9 siklus per detik.
Hal ini memungkinkan badan meluncur ketika jarak dari AI tidak cocok dengan ritme kaki.

Sekarang `actorMotionAt` memakai jarak yang benar-benar ditempuh untuk fase kaki, dengan percepatan dan
perlambatan pendek. Aksi yang menghentikan jalan membekukan perpindahan dan fase jalan; langkah dilanjutkan
saat berjalan lagi. Kedua kaki dan bunyi langkah membaca jam jarak yang sama. Kecepatan tidak dikunci
menjadi angka yang sama untuk semua orang: prompt menyarankan jarak wajar terhadap waktu berjalan aktif.

Aktor juga dapat punya urutan `walk → listen → point` dalam satu shot, sehingga model tidak harus menukar
kamera hanya untuk mengubah tindakan. Pilihan lain mencakup berdiri, duduk, berbaris, melambai, jatuh,
menggergaji, memalu, berbicara, mengangguk, menggeleng dan mengetik. Mengetik menggunakan pose duduk dan
gerak tangan sederhana. Gerak palu/gergaji mengikuti waktu aksi, bersama dengan bunyinya.

### Interaksi antar pemeran

Pandangan dan arah menunjuk harus punya tujuan. `lookAt` menyimpan ID orang/benda; sebuah aksi boleh
memakai target lain sementara. Renderer memilih arah perhatian dan sisi tangan untuk menunjuk, alih-alih
selalu merentangkan tangan kanan. Objek yang tidak ada di shot dan target ke diri sendiri dibuang oleh
validator. Semua orang tidak otomatis berbicara hanya karena narator bersuara.

Ini masih akting figur 2D di dunia 3D. Target memberi arah layar, bukan kendali IK tiga dimensi sampai
jari menyentuh permukaan benda. Menyerahkan benda secara fisik dan gerak jari rinci belum ditambahkan.

### Kantor dan orang latar

Keramaian adalah keputusan konteks, bukan keharusan setiap kalimat menyebut orang lewat:

| Kondisi narasi/adegan | Kebijakan |
|---|---|
| Hari kerja biasa di kantor atau lobi | `auto`: beberapa rekan dan pejalan yang tidak menarik perhatian utama |
| Disebut ramai | `busy`: latar boleh lebih aktif |
| Rapat atau ruangan tenang | `quiet`: pendengar duduk/diam; arus pejalan diredam |
| Kantor kosong, sendirian, rahasia atau selepas jam kerja | `empty`: tanpa kerumunan, tetapi tokoh cerita yang memang diperlukan tetap boleh ada |
| Ruang bos/kamar tidur | Tidak otomatis diberi kerumunan kantor |

Pejalan latar memakai fase berbeda, jalur terbatas ruang, menghindari properti rencana serta kubikel
bawaan, dan berhenti/berbalik tanpa melompat melingkar menembus tembok. Posisi kursi rapat dan kubikel
bersumber dari data bersama yang juga dibaca pembangun ruang. Ekstra yang tidak memperoleh tempat aman
bisa tidak digambar. Ekstra di depan garis pandang ke tokoh penting disembunyikan; langkah ekstra kantor
juga tidak menumpuk dengan suara utama. Jalur ini bukan sistem navigasi umum untuk semua properti dunia.

### Kamera, teks dan penekanan

Referensi bergantian antara gambar seluruh tokoh, medium/close-up reaksi dan insert ponsel/laporan.
Gerak kamera mendukung penjelasan, sedangkan tag gaji melekat pada pemiliknya. Ruang menjadi pengenal
lokasi yang berulang, bukan dekor yang diganti setiap kalimat.

Sistem kamera dan tag yang sudah ada dipertahankan. Audit render menemukan bug lain: framing `full`
menghitung lebar dua pemeran, tetapi tetap membidik orang paling kiri; lawan bicaranya masih bisa keluar
bingkai. Kamera kini memusatkan grup untuk `full`/`wide`, sambil mengabaikan penampil yang berperan latar.
Close-up tetap dapat memilih satu orang ketika reaksi orang itu yang menjadi isi shot.

## Mana tugas narasi, AI, dan renderer?

**Narasi** menentukan kejadian, siapa terlibat, maksud percakapan, suasana dan sebab sebuah reaksi.
Angka/nama produk tidak boleh diciptakan hanya karena ada di referensi.

**AI penyusun adegan** menerima narasi, pemeran/tempat proyek, arahan pengguna, timing kalimat dan waktu
kata terukur bila tersedia. Ia memilih aksi, target, ekspresi, waktu dan kebijakan keramaian dalam JSON.
Prompt secara eksplisit membedakan pembicara, pendengar dan ekstra. Reaksi dekat sebuah waktu kata
terukur dapat dikoreksi dengan toleransi 0,12 detik; caption perkiraan tidak dipakai sebagai bukti timing pasti.

**Renderer** menghitung langkah, perpindahan, napas, kedipan, amplitudo gestur, posisi ekstra dan bunyi
secara deterministik. Pratinjau, kamera dan ekspor memakai fungsi bersama, sehingga seek tidak memerlukan
simulasi dari frame sebelumnya. Membuat narasi baru tidak perlu menyebut semua detail kecil itu.

Contoh arahan:

> Nara datang ke kantor dan berhenti di dekat Rio. Saat Bu Maya menjelaskan laporan, Nara mendengarkan,
> kemudian mengangguk. Rio duduk mengetik. Di lobi ada rekan yang lewat di belakang, wajah utama tetap
> jelas. Saat rapat berlangsung latar tenang; pada adegan lembur Nara sendirian dan kantor kosong.

Buat narasi/suara terlebih dahulu untuk timing yang terukur, lalu **Susun ulang** dan **Buat video**.
Draf lama tetap dapat dibaca; fitur aksi baru muncul ketika AI menyusun rencana baru atau rencana berisi
aksi tersebut. Pengguna dapat memeriksa daftar aksi tiap tokoh dan suasana per shot di panel.

## Riset pendukung

- [Disney Animation — Animation](https://www.disneyanimation.com/process/animation/): penampilan karakter
  dibangun dengan timing, staging, antisipasi dan gerak pendukung. Penerapan kita menjaga gestur kecil
  mengikuti aksi utama, bukan menambahkan gerak acak pada semua karakter.
- [Luceño & Sullivan, The Art of Crowds Animation, SIGGRAPH 2025](https://cdn.disneyanimation.com/uploads/publications/SIGGRAPH_2025_The_Art_of_Crowds_Animation.pdf):
  penataan kerumunan membantu mata membaca subjek, kedalaman dan aksi utama. Penerapan kita membatasi
  peran ekstra dan melindungi wajah serta garis pandang tokoh cerita.
- [Kovar, Schreiner & Gleicher, Footskate Cleanup for Motion Capture Editing, 2002](https://graphics.cs.wisc.edu/Papers/2002/KSG02/):
  membahas masalah kaki bergeser pada gerak yang diedit. Implementasi kita memakai jam jarak untuk
  figur prosedural; tidak mengadopsi solver motion-capture/IK dari paper tersebut.

## Verifikasi dan batas hasil

`check-cartoon-performance.cjs` menguji pembacaan draf lama/baru, tindakan berurutan, target, timing kata,
retime suara, langkah dan bunyi, kebijakan kantor, jalur ekstra, framing dua pemeran, seek deterministik,
dan prompt yang benar-benar dikirim oleh `planCartoon` memakai model tiruan.

`check-cartoon-performance-ui.cjs` menjalankan Electron dengan data sementara dan jaringan ditutup:
render 1080×1920/30 fps, pratinjau, daftar tindakan tiga tokoh, penyimpanan ulang, ekspor komposisi dan
seed/ekspor demo biasa. Skenario ini memakai rencana uji manual untuk memisahkan kemampuan renderer dari
kualitas jawaban model live. Tidak memakai akun, kredit atau data proyek pengguna.

Typecheck dan build wajib dijalankan. Regresi audio dan transisi juga dijalankan. Skrip umum
`check-animation.cjs` memiliki fixture lama yang tidak mengikuti impor `clipsOf`/`AnimationCodeError`
dan format ide animasi pada main saat ini; skrip tersebut belum dapat menjadi bukti kelulusan animasi kode.
Fixture lama itu tidak diubah oleh pekerjaan kartun ini.

Hasil ini memperbaiki perilaku dan kontrol mesin, bukan jaminan bahwa setiap model AI langsung membuat
komposisi yang sama dengan referensi. Tidak ada rig 3D penuh, lip-sync fonem, atau reproduksi layar produk
kompleks dari referensi. Kualitas jawaban model live tetap perlu dinilai lewat pratinjau/kritikus pada proyek pengguna.
