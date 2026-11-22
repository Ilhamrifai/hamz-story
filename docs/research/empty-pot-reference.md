# Studi referensi: petani dan kendi

Sumber: video lokal pengguna `Kenapa Petani Ini Mengubur Kendi Kosong di Ladangnya.mp4`, diperiksa 21 November 2026.
Pemeriksaan visual lokal menggunakan FFmpeg dan lembar frame; suara tidak ditranskripsi dan tidak ada permintaan
ke API AI sungguhan. File sumber tidak diubah.

## Yang terlihat

- MP4 H.264, 1080×1920, 30 fps, durasi kontainer 78,60 detik, sekitar 25,5 MB. Frame video terakhir terdekode
  sekitar 78,467 detik; durasi suara/kontainer lebih panjang daripada gambar.
- Tokoh berkepala putih bulat, wajah bergaris, badan berbaju hijau atau batik, lengan/kaki tipis. Aksinya berupa
  membungkuk, memegang alat, menunjuk, menuang, tertawa dan bereaksi; wajah serta pakaian tetap konsisten.
- Kebun berupa barisan tanaman, bedengan, lubang kendi, rumah desa, pohon dan pagar bambu. Sudut tinggi/lebar,
  medium, insert benda, dan perpindahan kamera memberi kedalaman diorama.
- Pergantian sering lewat dissolve. Pada ambang scene score 0,25 yang dicoba, FFmpeg tidak melaporkan cut sama
  sekali; itu bukan bukti bahwa video hanya berisi satu shot.
- Bagian penjelasan memakai pandangan atas, potongan kendi berisi air, tanah, akar, jalur aliran, kalender,
  perbandingan waktu dan papan di dalam dunia. Caption narasi berada terpisah di bagian bawah.

| Waktu sumber, perkiraan | Fungsi visual |
| --- | --- |
| 0–10 detik | Petani, kendi, kebun, lalu papan harga sebagai pengantar |
| 10–36 detik | Tokoh dan tetangga, reaksi, bekerja serta menyiram; beberapa sudut di tempat yang sama |
| 36–56 detik | Papan kebun, mulut kendi, level air dan waktu kemarau, reaksi serta sumur |
| 56–71 detik | Penampang tanah/kendi/akar, kamera mendekat, perubahan tanah dan jalur air |
| 71–78,6 detik | Kembali ke kebun dan kedua tokoh |

Ini pengelompokan pengamatan, bukan hasil pemulihan batas shot atau validasi klaim irigasi dari narasinya.
Konstruksi tokoh tampak cocok dengan gambar/kartu tipis atau grup sederhana di dalam set 3D. MP4 saja tidak
membuktikan apakah sumber memakai billboard, mesh penuh, rig, atau perangkat lunak tertentu.

## Implikasi untuk Bang Story

Gaya ini cocok didekati melalui gabungan HTML/Canvas/Three.js: karakter bergaris dengan bagian yang dipivot,
set diorama 3D, properti yang menempel ke tangan, serta penampang mekanisme yang geraknya dihitung dari waktu.
Tidak perlu memulihkan rig asli untuk membuat jenis aksi yang terlihat. Bentuk kepala/pakaian, detail kebun,
siluet kendi dan gerak kamera tetap harus dirancang konsisten; kamera bergerak di atas balok generik tidak
akan menghasilkan kemiripan visual.

Narasi baru mengatur isi, urutan dan durasi. Yang dipertahankan dari acuan adalah bahasa gambar, pergantian
ukuran shot, hubungan aksi/reaksi dan cara menjelaskan proses. Fakta atau angka dalam referensi tidak otomatis
menjadi fakta untuk naskah baru. Studi ini belum menghasilkan atau menilai film rekonstruksi AI.

## Perbaikan pembacaan referensi

Mode OpenMotion sekarang membagi rentang yang panjang menjadi bagian pengamatan maksimal 8 detik, tetap
mempertahankan kandidat cut yang ada. Setiap bagian mendapat 5 frame untuk analisis. Penyusun adegan menerima
3 frame dari maksimal 12 bagian terpilih (hingga 36 gambar); mode explainer lama tetap memakai batas lamanya.
Instruksi model menjelaskan bahwa bagian pengamatan tidak selalu sama dengan shot asli.

Jika pengambilan frame dekat akhir kontainer tidak menghasilkan gambar, pembaca mencoba waktu sebelumnya
di dalam bagian yang sama dan menyimpan waktu pengambilan yang benar-benar dipakai. Ini menangani ekor audio
yang lebih panjang tanpa membuat bukti frame palsu.

Uji ulang video pengguna memakai FFmpeg sungguhan dengan repo dan jawaban model tiruan. Lembar frame pemeriksaan
lokal ada di `tmp/reference-pot-analysis/`; hasil pengujian tersimpan di `tmp/reference-check-*`.
