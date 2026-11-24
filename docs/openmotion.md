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

## Kit model, uji otomatis, dan kesinambungan klip

Kode adegan menerima argumen kedelapan, `kit` (`renderer/src/openmotion/kit.ts`): model prosedural bergaya diorama
berbingkai garis, yaitu `kit.person` (kepala bulat putih, badan kapsul polos/berkancing/batik, peci, rambut, caping,
hijab, kumis, sembilan ekspresi, lengan dan kaki bersendi lewat `pose` dan `walk`), dan tempatnya: `sky`, `ground`,
`bed`, `plant`, `plantRow`, `pot`, `fence`, `house`, `tree`, `palm`, `board`, `hoe`, `cloud`, `outline`, dan benda
sehari-hari `table`, `stool`, `bowl`, `glass`, `cart` (gerobak), `motorbike`; kota: `road`, `shop`, `streetLamp`;
ruangan: `room`, `indoorLight`; penampang penjelasan: `soilSection`, `potSection` (dengan `setWater`), `roots`, `flow`.
Semuanya
deterministik. Sumber lama tetap jalan karena `kit` ada di urutan terakhir.

Setelah model menjawab, `probeOpenMotion` menjalankan adegan di jendela terisolasi berukuran seperempat: memuat,
menggambar di lima waktu, lalu memeriksa apakah ada error, apakah gambarnya satu warna rata, apakah ada yang berubah
antar waktu, apakah waktu yang sama memberi gambar yang sama, dan apakah kepala tokoh kit terpotong tepi frame di
dua waktu atau lebih (posisi kepala diproyeksikan lewat kamera adegan; kamera bawaan renderer untuk headset tidak
pernah meninggalkan titik nol, jadi kamera adegan adalah yang sudah ditempatkan). Bidang hitam tanpa warna yang
menutupi lebih dari 30% gambar di dua waktu juga ditolak: satu adegan model sungguhan menampilkan gerobak dan mangkuk
sebagai gumpalan hitam dan lolos semua uji lain. Langit malam berwarna biru gelap, jadi tidak ikut terhitung.

Sisipan penjelas dibangun di atas `kit.explainer` (dinding tanpa cahaya, jauh dari set cerita dan tinggi di atas
tanah supaya set tidak terlihat di belakangnya) dengan potongan datar bermaterial dasar: `brickSection.setHeat`,
`heat.set(phase, amount)`, `dial.set(hours)`, `label.set(text)`, dan `potSection.setWater` yang sudah ada. Semuanya
dihitung dari `t`. Gerak `explainer_insert` di `kit.shot` tidak memakai kerucut wajah, pencarian sudut bebas, atau
sapuan masuk: diagram dibaca, jadi lensa tidak berayun.

Bunyi ditulis bersama adegan: jawaban model memuat `sounds` (skema dan aturan `CODE_SOUND_RULES` yang sama dengan
Motion graphics, ditambah `OPEN_MOTION_SOUND_RULES` dan satu kalimat kepadatan dari `editor.motionSound.density`).
Daftarnya disimpan di draf (`OpenMotionDraft.sounds`), ikut tersimpan saat sumber diedit tangan, dan saat render
menjadi `meta.motionSounds` video, jadi pratinjau dan ekspor memakainya lewat `allSoundEffects` seperti bunyi lain.
Draf lama tanpa `sounds` menghasilkan video tanpa `motionSounds`, yang lalu ditawarkan **Cari bunyi video** (AI melihat
videonya). **Periksa ulang semua video** tetap mengganti bunyi rencana dengan hasil melihat video.

Waktu baca label diukur di `probeOpenMotion`: `window.__openMotion.read(0.25)` menggambar seluruh adegan tiap 0,25
detik tanpa mengambil gambar, lalu untuk tiap teks `kit.label` (terdaftar di `kitLabels`) melaporkan berapa lama ia
terlihat dan rentang terpanjang ia utuh di frame, menghadap lensa (lebih dari sekitar 70 derajat dari samping), dan
setinggi minimal 2% frame. `openMotionReadProblem` (di `shared/openMotion.ts`) menolak teks yang rentangnya kurang dari
1 detik + huruf/15 (maksimal 4 detik). Label dengan tiga teks atau lebih dianggap penghitung dan dilewati; `passing:
true` untuk papan hiasan. Benda yang menutupi label tidak diperiksa. GPU yang terlalu lambat (lebih dari 90 detik)
melewati uji ini. Uji ini langsung menemukan label yang terpotong di tepi frame potret saat lensa `explainer_insert`
mendekat, jadi aturan ukuran sisipan penjelas sekarang dihitung dari jarak lensa (sepertiga jarak untuk lebarnya).

Benda yang dipegang: `person.hold` memasang benda pada grup penyangga di tangan dan mendaftarkan penegaknya di
`kitHolds`; runner menjalankannya di `Scene.onBeforeRender`, setelah semua pose dan putaran frame itu selesai, jadi
urutan panggilan di kode adegan tidak berpengaruh. Alat yang harus ikut berayun (cangkul, sendok) tetap ditambahkan ke
`handL`/`handR`. Untuk target di tangan tokoh, `action_close_up_follow` membidik titik tengah tangan dan kepala lalu
mundur secukupnya supaya keduanya utuh; lebarnya dihitung dari jarak tangan ke kepala melintang gambar, jadi lengan
yang dibawa ke depan dada membuat lensa bisa lebih dekat. Di frame potret hasilnya tetap shot sedang, bukan detail:
kepala tokoh kit selebar 0,84 m dan harus utuh. Detail benda ditunjukkan lewat sisipan penjelas.

Bingkai per segmen (`framing` di beats, `frame` di opsi `kit.shot`): `face`, `both`, `object`, `detail`. Hanya berlaku
untuk `action_close_up_follow` dengan target milik seorang tokoh. `both` adalah shot sedang yang dihitung dari celah
tangan ke kepala. `object` dan `detail` adalah insert: lensa berdiri di arah yang tegak lurus garis benda ke kepala
(arah itu menaruh kepala paling jauh dari tengah gambar), cukup dekat supaya benda mengisi 55% (`object`) atau 80%
lalu 62% (`detail`) lebar frame. Kepala kit hampir satu meter lebarnya, jadi ia jarang bisa keluar sepenuhnya; dagu di
tepi atas masih diterima (sampai 40% setengah tinggi frame untuk `object`, 25% untuk `detail`). Kalau lebih dari itu,
`kit.shot` jatuh ke `both` dan mencatatnya di `kitShot.focus` (`asked` berbeda dari `used`). Insert berdiri tepat di
titik yang diukur, tidak lewat pencarian jalan memutar. `kit.shot` menegakkan benda yang dipegang dan memperbarui
matriks target lebih dulu, karena lensa ditaruh dari posisi benda di frame ini; matriks sisa frame sebelumnya membuat
t yang sama menghasilkan dua gambar.

Uji bingkai (`openMotionFramingProblem`, dari sampel `read(0.25)` yang sama dengan uji waktu baca): insert yang jatuh
ke `both` selama 1 detik, target close shot di luar frame 0,75 detik, benda fokus `object`/`detail` lebih kecil dari
18%/28% frame selama 1 detik, dua potongan atau lebih yang gambarnya hampir sama sebelum dan sesudah (lensa bergeser
kurang dari 0,5 m dan 0,1 rad), dan dua lompatan lensa atau lebih di tengah segmen (lebih dari 2,5 m atau 0,6 rad
dalam 0,25 detik). Awal segmen dari rencana dikirim ke `probeOpenMotion` sebagai `cuts`; 0,35 detik sesudah tiap
potongan (sapuan masuk) tidak dinilai. Konsistensi tangan dan benda tidak diuji terpisah: benda `person.hold` adalah
anak dari telapak, jadi tidak bisa lepas.

Metode penjelasan (`visual_method` dan `reason` di beats): daftar di `OPEN_MOTION_METHODS`, aturannya di paragraf
"Visual explanation" dan "Motion graphics" pada `OPEN_MOTION_RULES`. `METHOD_PIECES` memetakan tiap metode ke potongan
kit yang wajib ada di kode, dan `openMotionBeatsProblem` menolak rencana yang memilih metode tanpa potongannya.
`character_demonstration` dan `diorama` tidak butuh potongan khusus. Metode yang dipakai disimpan di
`OpenMotionDraft.methods`; `recentMethods` membaca dua klip sebelumnya dan mengirimkannya ke model. Yang ditolak keras
hanya dua pola: tiga klip berturut-turut dengan satu metode yang sama, dan tiga segmen berurutan dengan metode,
gerak kamera, dan bingkai yang sama. Kemiripan komposisi, tata letak teks, dan transisi tidak diukur.

Potongan kit untuk metode itu: `cutaway` (bidang potong pada salinan material; kulit garis disembunyikan saat dipotong
karena sisi dalamnya hitam), `xray`, `silhouette`, `highlight` (ketiganya juga pada salinan material, lewat
`ownMaterials`), `explode` (posisi asal anak disimpan di `userData.kitHome`), `particles`, `arrow`, `measure`,
`timeline`, `callout` (mengikuti target dan menghadap lensa; diperbarui lewat `kitHolds`, yang kini menerima kamera),
`splitScreen` (dua viewport dengan scissor; kamera tiap belahan diberi aspek belahannya) dan `daylight`. Gerak
`orbit_showcase` membidik tengah kotak pembatas benda, bukan titik asalnya di tanah. Tokoh yang lebih dari 12 m dari
titik bidik tidak lagi menentukan sisi lensa.

Mode kreatif disimpan di `editor.openMotion.creative` (`faithful`, `balanced`, `creative`; kosong berarti `balanced`)
dan masuk ke prompt sebagai satu paragraf dari `OPEN_MOTION_MODE_RULES`. Mengganti mode tidak membuat draf basi; ia
berlaku pada penyusunan berikutnya.

Uji tambahan di `probeOpenMotion`: `openMotionNumbersProblem` menolak angka di label yang tidak ada di narasi (dilewati
kalau narasi mengeja angka dengan kata, karena tidak bisa dicocokkan, dan untuk label penghitung); kontras, yaitu
simpangan baku kecerahan di bawah 9 pada salah satu dari empat cuplikan; dan lebih dari empat label terbaca sekaligus
selama satu detik. Makna diagram dan benda yang saling menembus tidak diuji.

Pratinjau: pesan `seek` dari panel berlomba dengan batas 700 ms, karena iframe yang tidak sedang digambar browser tidak
mendapat `requestAnimationFrame` dan panel lalu menyerah. Ekspor tetap menunggu gambar sungguhan lewat `frame()`.

Potongan gambar diikat ke suara: `openMotionCutTimes` (di `shared/openMotion.ts`) mengambil saat narator memulai
frasa baru dari waktu kata (atau membaginya menurut jumlah kata kalau waktunya belum ada), mengirimkannya ke model
sebagai `cutTimes`, dan `openMotionBeatsProblem` menolak segmen yang mulai lebih dari 0,4 detik dari salah satunya
atau yang lebih panjang dari 4,5 detik padahal ada frasa baru di dalamnya. Film jadi pertama terasa kaku justru karena
satu sudut ditahan melewati beberapa frasa.

Hidupnya tokoh tidak diserahkan ke model: runner memanggil `setKitClock(t)` sebelum tiap `render(t)`, dan kit menambah
kedip, napas, goyangan kecil, serta mulut yang bergerak (`face(ekspresi, true)`) dari waktu itu, jadi tetap
deterministik. Akibatnya uji "tidak ada yang bergerak" selalu lolos untuk adegan bertokoh; uji kamera diam tetap ada.

Wajah juga diperiksa: kalau di sebagian besar waktu yang menampilkan tokoh tidak ada satu pun kepala yang menghadap
lensa (semua menyamping atau membelakangi), adegan ditolak. Sebagian besar aturan wajah dijalankan `kit.shot` sendiri
dan tidak bergantung pada model: sudut dihitung dari arah hadap tokoh dan dijepit ke kerucut 45 derajat; posisi akhir
tiap gerak diuji terhadap kotak tiap benda di adegan (bukan segitiganya, karena sinar lolos di sela pagar), lalu kamera
bergeser di dalam kerucut atau naik dan menukik; cara yang dipilih dipakai sepanjang gerak supaya lensa tidak melompat.
Untuk pan dan crane, sisi kamera adalah jumlah arah wajah semua tokoh dengan tokoh utama dihitung dua kali; kalau
tokoh saling berhadapan (jumlahnya saling menghapus), lensa mengambil tepi kerucut tokoh utama.

Untuk melihat putaran perbaikan dengan model sungguhan, jalankan mode pengembangan dengan
`STUDIO_OPENMOTION_BREAK=error` (atau `blank`): jawaban pertama dirusak, dan perbaikannya harus lolos. Pada 22 November
2026 model router `cx/gpt-6.1-sol` memperbaiki adegan yang dirusak dengan `error` dan hasilnya terender. Temuan dikirim balik ke model sebagai
`repair.problem` bersama jawaban sebelumnya, paling banyak dua kali. Jawaban yang tidak bisa dibaca (terpotong) ikut
diulang. Percobaan terakhir tetap disimpan supaya bisa dibuka dan diperbaiki lewat **Edit sumber adegan**.

Klip berikutnya menerima `previousScene`: HTML, CSS, dan kode klip sebelumnya (kode sampai 24.000 karakter), dengan
aturan memakai tokoh dan tempat yang sama dan hanya mengganti penataan, kamera, dan aksi.

## Penilaian gambar oleh model

Adegan yang lolos pengukuran masih bisa salah isi: gerobak tidak ada di kalimat tentang gerobak, tokoh tertutup
tiang, dunia kosong. Setelah uji lolos, dua frame (30% dan 65%) dikirim sekali ke model bersama narasinya
(`judgeFrames` di `main/openMotion.ts`). Jawabannya hanya "ada yang jelas salah atau tidak" beserta apa yang harus
diubah; kalau ada, itu jadi `repair.problem`. Satu permintaan tambahan per adegan, dan hanya selama masih ada jatah
perbaikan. Kegagalan permintaan ini tidak membuang adegan yang sudah berjalan. Diuji dengan
`STUDIO_OPENMOTION_BREAK=empty`: adegan berisi batu bergulir lolos semua pengukuran, ditegur model, dan perbaikannya
berisi dua tokoh dan gerobak.

## Model 3D milik pengguna (.glb)

Di dialog rekonstruksi, **Tambah model .glb** menyalin file ke `openmotion-models/` di folder proyek
(`main/openMotionModels.ts`; maksimal 4 file, 12 MB per file, harus diawali byte `glTF`). Nama file jadi nama model
(`gerobak bakso.glb` menjadi `gerobak_bakso`). Kode adegan menerima argumen terakhir `models`: `models.NAMA(tinggi)`
mengembalikan salinan model yang diskalakan ke tinggi itu, berdiri di y = 0 dan berpusat. Daftar namanya dikirim ke
penyusun sebagai `userModels`, dan ikut dalam revisi konteks, jadi menambah atau menghapus model menandai draf basi.

Byte model dibaca main dan diteruskan ke runner untuk pratinjau (lewat `postMessage` ke iframe sandbox), uji otomatis,
dan render. Runner memuatnya dengan `GLTFLoader.parse` sebelum kode adegan jalan. CSP runner mengizinkan
`connect-src blob:` karena loader mengambil gambar tertanam dari alamat blob buatannya sendiri; jaringan tetap tertutup.

Batas: kompresi Draco atau Meshopt tidak didukung, animasi atau rig di dalam file tidak dimainkan (modelnya tampil
diam dan digerakkan sebagai satu benda). Duplikasi proyek menyalin seluruh folder proyek, jadi model ikut ke salinan;
yang tidak ikut adalah draf adegan, karena namanya mengikuti ID klip, jadi salinan menyusun adegannya sendiri.

## Batas integrasi

Ini adapter lokal berdasarkan metode dan pembantu render OpenMotion, bukan pemasangan seluruh Studio upstream.
Model menghasilkan HTML, CSS, JavaScript/Three.js, dan panduan gerak yang dapat ditinjau dan diedit. Sumber bisa
dibuka lewat **Edit sumber adegan**; simpan untuk memuat ulang sandbox dan memeriksa hasilnya sebelum render.

Adegan dapat menggabungkan DOM, Canvas, GSAP dan dunia Three.js, termasuk grup bersendi dan kamera yang bergerak.
Aset visual dibuat prosedural melalui kode atau dari model `.glb` yang diimpor pengguna. Font eksternal, unduhan aset saat playback,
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
