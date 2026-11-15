# Chat bertahap dan referensi benda untuk Motion kartun

## Yang perlu dibedakan

Narasi menentukan kejadian dan maksud cerita. Isi chat menentukan kata-kata yang tampak di layar.
Arahan adegan menentukan kapan layar percakapan muncul, kapan kamera kembali ke wajah, dan benda
apa yang menjadi fokus. Foto referensi memberi bukti bentuk/tata letak; nama file saja tidak cukup.

Contoh pesan harus ditulis persis jika kata-katanya penting. Jangan menaruh arahan seperti
“kamera mendekat” ke dalam narasi yang akan dibacakan. Referensi screenshot tidak otomatis menjadi
sumber pesan, identitas atau klaim cerita baru.

## Riset dan sumber contoh

- [WhatsApp: Chat themes to reflect your style](https://blog.whatsapp.com/chat-themes-to-reflect-your-style)
  memperlihatkan percakapan dengan balon pesan dan pilihan tampilan. Komponen aplikasi memakai
  ilustrasi pesan masuk/keluar sendiri, header percakapan, indikator mengetik dan urutan kedatangan.
  Ini bukan koneksi ke WhatsApp atau reproduksi seluruh antarmukanya.
- [U.S. Navy: Surface Ships photo gallery](https://www.navy.mil/Resources/Photo-Gallery/isListView/True/?igcategory=Surface+Ships)
  menyediakan contoh kapal permukaan. [Foto formasi kapal 210125-N-KT825-1040](https://www.navy.mil/Resources/Photo-Gallery/igphoto/2002570719/)
  menyebut destroyer, kapal induk dan cruiser dalam satu foto. Halaman foto individual menolak akses
  alat riset (403), sehingga tidak ada file foto yang diunduh/dibundel dari halaman itu. Contoh bawaan
  tetap geometri aplikasi sendiri; tautan galeri disediakan supaya pengguna bisa mencari bentuk.

Kesimpulan praktis untuk penyusun: kapal perang permukaan, kapal kargo dengan kontainer dan kapal
selam membutuhkan siluet berbeda. Foto ambigu tidak cukup untuk menjamin nama/kelas kapal. Tampak
samping membantu proporsi lambung; tampak tiga perempat membantu posisi anjungan/tiang dan kedalaman.
Gambar referensi membantu rekonstruksi dengan prop/komponen yang didukung, bukan mengimpor mesh 3D.

## Cara memakai

1. Buka klip → **Motion kartun 3D**.
2. Tambahkan contoh arahan **Chat kantor**, **Kapal perang**, **Tugboat & kapal kontainer** atau **Rapat kantor**, lalu sesuaikan dengan
   cerita. Contoh hanya mengisi arahan visual, tidak mengganti naskah/narasi. Model tugboat dan
   kapal kontainer sudah bawaan; untuk model ini, gambar referensi bersifat opsional.
3. Di **Referensi visual adegan**, pilih PNG/JPG. Catat bagian yang harus diikuti, misalnya
   “ikuti siluet lambung dan posisi radar, abaikan tulisan dan warna latar”. Pilihan berlaku untuk
   klip/gambar lanjutan yang sedang dibuka. Maksimal enam gambar terpilih per proyek.
4. **Susun adegan** atau **Susun ulang**: gambar dan catatannya dikirim ke penyusun AI yang dipilih.
   Periksa pratinjau dan daftar pesan/shot sebelum membuat video.
5. **Buat video**, lalu ekspor melalui editor seperti biasa. Gambar referensi tidak mengganti media
   klip dan tidak ditempelkan mentah ke video.

Contoh arahan chat:

> Tampilkan pesan masuk dari Bu Maya: “Laporan sudah selesai?” Nara membaca, terkejut, lalu mengetik
> balasan: “Sebentar lagi, Bu.” Tampilkan pesan satu per satu dengan waktu membaca, kemudian potong
> ke ekspresi Nara. Rekan kantor tetap bekerja tenang. Gunakan isi pesan ini persis.

Contoh arahan objek:

> Kapal perang bergerak di laut. Ikuti siluet lambung, posisi anjungan dan radar pada gambar
> referensi. Tampilkan keseluruhan kapal dari tiga perempat sebelum memperlihatkan detailnya.
> Pertahankan ukuran, arah gerak dan garis air. Jangan menambahkan kontainer atau mengarang kelas kapal.

## Implementasi dan batas

- Pesan memiliki pengirim, isi, sisi, awal mengetik dan waktu kedatangan. Komponen dihitung dari
  waktu adegan, sehingga seek mundur, pratinjau dan render tidak meninggalkan pesan dari masa depan.
  Teks dibungkus dan riwayat digeser/dipotong saat panel penuh. Waktu ikut disesuaikan saat durasi narasi berubah.
- Gambar disalin sebagai JPEG terbatas milik proyek, diperiksa sebelum menjadi lampiran model,
  dan dilengkapi catatan. ID lintas proyek dan jalur file keluar folder ditolak.
- Perubahan pilihan/catatan referensi membuat draf lama perlu disusun ulang. Duplikasi proyek
  memetakan ulang ID klip/aset dan menyalin file. Menghapus pilihan tidak menghapus sumber dari riwayat. Referensi
  bagian lain/yang sudah dihapus bisa dilepas dari bagian pengelolaan yang dapat dibuka di panel.
- Penyusun tetap perlu model yang mendukung gambar. Hasil bergantung pada model dan komponen yang
  tersedia; bukan jaminan replika foto, klasifikasi kapal yang pasti, atau rig 3D penuh.
- Pilihan ini menambahkan gambar referensi langsung. Analisis video referensi yang sudah ada tetap
  merupakan alur terpisah; tidak ada pencarian/download foto otomatis di latar belakang.

## Verifikasi

- `check-cartoon-chat.cjs`: validasi, urutan/typing/seek, retime, area caption dan batas portrait/
  landscape, pemanggilan renderer overlay asli, pemisahan referensi per klip/gambar lanjutan.
- `check-cartoon-performance.cjs`: penyusun asli dengan respons AI tiruan, byte JPEG dan catatan
  benar-benar masuk ke permintaan, kontrak chat tersedia, referensi berubah membuat draf basi,
  aset asing/jalur luar folder ditolak, serta regresi gerak/ekspresi/bunyi sebelumnya.
- `check-cartoon-chat-ui.cjs`: Electron dan renderer asli, data sementara, jaringan dimatikan;
  render portrait 1080p, pratinjau 1180×720, impor PNG→JPEG lewat dialog/IPC, simpan catatan,
  blokir render draf basi, duplikasi, tolak PNG palsu, ekspor komposisi dan seed/ekspor demo biasa.
  MP4 didekode dengan FFmpeg dan cuplikan chat/kapal diperiksa visual.

Panggilan AI berbayar tidak digunakan dalam pengujian. Lampiran gambar dan kontrak permintaan
diperiksa dengan model tiruan; tidak ada klaim sudah menguji kualitas interpretasi model langsung.

## Model tugboat dan kapal kontainer

Pilih contoh **Tugboat & kapal kontainer**, lalu **Susun ulang** dan **Buat video**. Draf lama yang
memakai `boat` atau bentuk custom perlu disusun ulang supaya penyusun memilih `tugboat` yang baru.
Video yang sudah selesai perlu dirender lagi untuk menampilkan bentuk baru.

Tugboat memiliki lambung berpenampang, jendela kabin, bumper ban, winch dan dek kerja. Kapal kontainer
memiliki haluan meruncing, anjungan buritan, pagar dan kontainer beralur. `vesselId` mempertahankan
warna, ukuran dan susunan warna kontainer ketika kapal yang sama muncul lagi di klip lain.
Tali tarik adalah sambungan lentur ke fitting kapal yang mengikuti perpindahan, bukan balok di air.
