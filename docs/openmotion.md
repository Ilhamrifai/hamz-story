# OpenMotion — rekonstruksi referensi dengan narasi sendiri

Pilih **OpenMotion · Referensi** saat membuat proyek. Di langkah **Ide**, unggah MP4 (maksimal 180 detik,
200 MB), lalu **Analisis adegan**. Model penyusun cerita membaca frame; suara referensi tidak dikirim atau
ditranskripsi. Periksa pengamatan, komposisi pembuka dan gerakan; pilih adegan acuan dan simpan arahannya.

Tulis topik cerita kamu, susun naskah, lalu edit narasinya di langkah **Naskah**. Mengganti topik setelah analisis
tidak membuang analisis gerak. Referensi memberi bahasa visual; cerita dan klaim berasal dari narasi baru.
Buat suara narasi agar durasi dan cue kata terukur sebelum menyusun visual.

Analisis OpenMotion memakai bagian pengamatan maksimal 8 detik dan lima frame per bagian, supaya dissolve atau
gerak halus tidak membuat seluruh film terbaca sebagai satu adegan. Penyusun menerima hingga 36 frame dari bagian
yang dipilih. Analisis OpenMotion lama perlu dijalankan ulang agar memakai cakupan ini.

AI membaca dua bagian per permintaan agar jawabannya tidak terlalu panjang. Bagian yang sudah valid disimpan
bertahap. Jika analisis gagal atau dibatalkan, klik **Lanjutkan analisis**; penghitung menunjukkan bagian yang
tersimpan. Brief/video yang berubah memulai analisis baru; pergantian model membaca ulang frame yang tersimpan.
Analisis sukses sebelumnya tetap tersedia sampai penggantinya selesai.

Di **Storyboard**, pilih klip → **Buka rekonstruksi** → **Susun dari referensi**. Tonton atau geser waktu
pratinjau, periksa panduan gerak, lalu **Buat video**. Video lokal dipasang ke klip dan dapat dirangkai,
diberi caption/musik, serta diekspor melalui Editor biasa. Maksimal 60 detik per klip, 1080p portrait/landscape,
30 fps atau pilihan 60 fps. Narasi dan audio final dicampur oleh jalur ekspor Bang Story.

## Batas integrasi

Ini adapter lokal berdasarkan metode dan pembantu render OpenMotion, bukan pemasangan seluruh Studio upstream.
Model menghasilkan HTML, CSS, JavaScript/Three.js, dan panduan gerak yang dapat ditinjau dan diedit. Sumber bisa
dibuka lewat **Edit sumber adegan**; simpan untuk memuat ulang sandbox dan memeriksa hasilnya sebelum render.

Adegan dapat menggabungkan DOM, Canvas, GSAP dan dunia Three.js, termasuk grup bersendi dan kamera yang bergerak.
Aset visual saat ini dibuat prosedural melalui kode. Loader model GLB, font eksternal, unduhan aset saat playback,
dan pemulihan otomatis mesh/rig dari MP4 tidak tersedia. Sampel frame tidak memperlihatkan semua gerakan di
antaranya; kemiripan tetap perlu dinilai dari video pengguna dan hasil model sungguhan.

## Peta implementasi

| File | Tanggung jawab |
| --- | --- |
| `shared/openMotion.ts` | Kontrak sumber, batas panjang dan aturan penyusun |
| `main/openMotion.ts` | Konteks narasi/frame, draf atomik, versi sumber, job, pemeriksaan hasil basi dan pemasangan aset |
| `main/videoReference.ts`, `main/animationReference.ts` | Impor MP4, frame lokal tervalidasi, pengamatan gerak dan bukti untuk model |
| `renderer/openmotion.html`, `renderer/src/openmotion/runner.ts` | Mesin DOM/Three.js yang sama untuk pratinjau dan render |
| `main/services/openMotionRender.ts` | BrowserWindow terisolasi, capture setelah paint, JPEG ke FFmpeg, encoder GPU/CPU, pembatalan |
| `renderer/src/pages/project/OpenMotionMaker.tsx` | Pengaturan, draf, pratinjau, edit sumber dan progres |

Penanda `editor.openMotion` memakai JSON pengaturan proyek; tidak ada kolom database baru. Referensi disimpan di
`editor.explainer.referenceVideoAssetId`, sehingga salinan proyek memakai pemetaan aset yang sudah ada. Nama draf
mengikuti ID klip; klip salinan menyusun drafnya sendiri dan tetap bisa memutar video yang disalin.

## Pratinjau, render dan isolasi

Kode membuat scene sekali dan mengembalikan `render(t)`. Semua keadaan dihitung dari waktu absolut; timeline GSAP
berstatus paused dan di-seek. Renderer menunggu dua frame browser sebelum capture agar DOM dan WebGL sudah dicat.
Narasi tidak dijalankan oleh kode adegan. Versi konteks meliputi narasi, durasi, cue suara, format dan arahan referensi;
versi sumber mengunci HTML/CSS/JS saat menyimpan edit. Perubahan selama render menolak pemasangan hasil lama.

Pratinjau memakai iframe `sandbox="allow-scripts"` tanpa same-origin. Modul publik renderer disajikan lewat
`studio://openmotion/` karena sandbox opaque tidak boleh membaca modul `file://`. Endpoint itu tidak menyajikan
data proyek atau kunci. Saat dev, endpoint meneruskan modul dari Vite lokal; saat build, ia hanya membaca HTML
renderer yang ditentukan dan JavaScript dalam folder renderer. CSP utama menambah `frame-src studio://openmotion`
dan tetap mempertahankan YouTube; tidak ada domain remote tambahan.

Sandbox melarang koneksi jaringan, worker, frame lain dan formulir. Preload hanya mengekspos `window.api` pada frame
utama. Handler IPC menolak subframe dan WebContents render terisolasi. Jendela render tidak punya preload dan memakai
session sementara dengan unduhan serta izin dinonaktifkan. API key tetap melalui `secrets.ts` milik Bang Story.

## Verifikasi

- `npm run typecheck`, lalu `npm run build`.
- `node scripts/check-openmotion-ui.cjs`: dev harness 1180×720 dengan profil sementara, MP4 sintetis dan respons Claude
  tiruan; impor/analisis, kegagalan format dan tombol lanjut, frame yang benar-benar dikirim, narasi terpisah, pratinjau sandbox, MP4 1080p, edit sumber,
  penolakan hasil basi dan ekspor komposisi. Screenshot, log dan frame hasil disimpan di `tmp/openmotion-ui-*`.
- `node scripts/check-openmotion-render.cjs`: Chromium/Three.js/GSAP/FFmpeg asli; seek maju-mundur identik, frame
  bergerak, portrait/landscape 30/60 fps, pengecekan error menjelang akhir, pembatalan dan pembersihan output.
- `node scripts/check-video-reference.cjs`: regresi alur referensi affiliate dan explainer lama.

Fixture menguji mekanisme integrasi, bukan mutu rekonstruksi AI dari video nyata. Pengujian ini tidak memakai akun,
kredit, atau kunci pengguna. Helper OpenMotion berasal dari commit `9060f47`; lisensi dan asal ada di
`renderer/src/openmotion/vendor/NOTICE.md` serta `resources/licenses/`.

Verifikasi model asli terpisah pada 21 November 2026 memakai video petani/kendi 78,6 detik dan model router
pilihan pengguna `cx/gpt-6.1-sol`: lima permintaan menyelesaikan 10/10 bagian dan 50 frame. Pengamatan sepanjang
980–1.313 karakter diterima tanpa pemotongan. Database asal dibaca saja; hasil dan frame baru berada di profil
sementara. Ini memverifikasi analisis referensi, belum mutu rekonstruksi visual dari model tersebut.
