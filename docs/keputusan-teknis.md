# Keputusan teknis

## Referensi publik mengikuti kutipan yang mendukung narasi saat ini

Daftar kandidat riset sebelumnya ikut keluar lewat `-sumber.txt`; paket upload juga menerima semua sumber
manual tanpa memastikan sumber itu terbaca atau dipakai. Pemetaan fakta per klip dari model penulis bisa
tertinggal setelah pengguna mengedit narasi. Nama jurnal, DOI atau domain lembaga bukan bukti relevansi.

`shared/research.ts` kini menjadi pemilih yang sama untuk kedua file ekspor dan ringkasan dialog. Ekstraksi
tetap mencocokkan kutipan secara lokal, lalu panggilan AI terpisah menilai dukungan seluruh klaim dan relevansi.
Penilaian dipisahkan menjadi bukti langsung, latar penjelasan, dan ditolak; lokasi, tahun, angka, populasi dan
sebab-akibat tidak boleh diperluas dari studi. Latar tidak boleh dinaikkan menjadi bukti peristiwa tertentu.

Setelah penulisan naskah, dan melalui Cek fakta, model menilai potongan narasi persis dengan bukti yang lolos.
Respons hanya merujuk nomor fakta/kutipan; URL tidak dibuat model. Revisi mengikat ide, narasi dan bukti.
Edit narasi/sumber/fakta membatalkan referensi lama secara lokal. Pemeriksaan gagal mengosongkan pemetaan,
bukan memakai hasil sebelumnya. Ekspor tidak menambah permintaan AI untuk memeriksa sumber. Proyek lama tetap
bisa ditulis, tetapi referensi publik butuh Cari ulang/Baca sumber lalu pemeriksaan naskah.

Kandidat belum terbaca tetap menjadi diagnosis di panel; tidak masuk daftar publik. `-sumber.txt` menampilkan
hanya sumber terpilih, kutipan dan potongan narasinya, dengan nomor yang dirapatkan ulang. Sumber manual di
Cek fakta hanya keluar setelah pengguna mengonfirmasi klaim, sumber dan teks adegan saat ini. Edit sumber
menghapus konfirmasi; hasil pemeriksaan yang datang sesudah konteks berubah tidak diterapkan renderer.
Link yang disisipkan AI ke teks paket upload dibuang di parser, bukan sekadar dilarang dalam prompt.

Uji offline memakai respons pemeriksa yang ditentukan untuk menolak salah scope, kutipan/nomor/potongan
karangan, sumber tidak terpakai, promosi latar menjadi bukti langsung, serta referensi basi. Harness Electron
memakai profil sementara, sumber fiktif `.test`, AI tiruan dan FFmpeg asli. Itu memverifikasi mekanisme dan
filter ekspor, bukan ketepatan penilaian semantik model sungguhan; pengguna tetap perlu meninjau kutipan.

## Clipper: kategori momen mengubah pencarian sumber, bukan filter daftar klip

`momentSearch` adalah pengaturan pencarian di editor JSON, bukan filter renderer atas hasil lama. Tiap klik membaca
ulang seluruh transkrip dalam bagian yang tumpang tindih agar kejadian di batas bagian tetap punya konteks dan payoff.
Kandidat membawa bukti yang dikaitkan ke baris asli; pemeringkatan independen menerima konteks kandidat dan tidak
boleh menganggap kehilangan/menginginkan barang sebagai akuisisi. Pilihan kategori memakai OR, dengan Otomatis sebagai
bawaan eksklusif. Bukti kurang, potongan tanpa payoff, dan kejadian berulang tidak dipakai untuk mengisi kuota.

Gambar opsional dikirim ke model penyusun cerita lewat jalur vision yang sudah ada. Delapan sampel per bagian membantu
penemuan, lalu pemeriksaan lebih rapat dilakukan hanya pada shortlist global (maksimal dua kali kuota klip).
Ini menjaga biaya lebih terkendali untuk video panjang; sampling tidak menjamin semua kejadian visual tertangkap.
Jangan memangkas ujung kandidat yang terlalu panjang karena dapat membuang hasil/reaksi; `completeMomentCut` menolak
kandidat itu, mengutamakan batas kalimat/jeda. Metadata pencarian/kategori tidak masuk kunci render MP4.

Catatan kenapa sesuatu dibuat begitu. Sebagian besar lahir dari bug nyata, jadi baca dulu sebelum mengubah
bagian terkait. Tambahkan entri baru di akhir setiap kali membuat keputusan penting.

### Narasi direkam satu kali utuh, lalu dipotong per adegan
TTS yang dipanggil per klip menghasilkan suara dan intonasi yang berbeda-beda. Satu rekaman utuh lalu dipotong
membuat suaranya konsisten. Jangan menambah tombol "buat suara" per klip.

### Whisper tanpa `--prompt`, dengan DTW
Naskah yang dikirim sebagai prompt membuat Whisper berhalusinasi: dalam uji coba, Whisper mengulang "tidak tidak
tidak..." puluhan kali. Caption klip 1 selesai 2 detik lebih cepat dari suaranya, dan kata-kata awal klip lain
tertumpuk di detik 0. Waktu per kata bawaan whisper.cpp juga kurang presisi. Dari tiga cara yang diuji,
`-nfa -dtw small` tanpa prompt paling akurat: caption hanya meleset sekitar 0,1–0,2 detik dari suara (diuji pada
proyek nyata). Ejaan caption tetap dari naskah (`align.ts`); dari Whisper hanya diambil waktunya.

### Potongan adegan mengikuti kata
Dengan Whisper, adegan dipotong di jeda antara kata terakhir satu adegan dan kata pertama adegan berikutnya
(`cutsFromWords`), jadi potongan tidak pernah jatuh di tengah kata. Tanpa waktu kata, `chooseCuts` memilih dari
jeda yang dideteksi FFmpeg. Gemini diberi `<long pause>` di antara adegan supaya jedanya jelas. ElevenLabs
memakai waktu kata dari API-nya sendiri.

### Sorotan caption bertahan di jeda antar kata
Di jeda antar kata, sorotan tetap di kata terakhir yang sudah diucapkan (`captionAt`), sama seperti ekspor.
Dulu sorotan lompat ke kata terakhir baris lalu balik lagi, sehingga terlihat berkedip.

### Segmen ekspor dibulatkan ke frame + 2 frame cadangan
`xfade` menghentikan seluruh video kalau klip pertama habis sebelum offset transisi. Dengan transisi `cut`
(1 frame) dan durasi klip yang tidak pas di frame, gambar video pernah berhenti setelah klip 1 sementara audio
tetap jalan. `planSegments` membulatkan awal klip ke frame utuh dan menambah 2 frame cadangan.

### Gerak kamera di ekspor memakai filter `perspective`, bukan `zoompan`
`zoompan` membulatkan potongan gambar ke piksel bulat setiap frame, sehingga gerak lambat bergoyang 0,6–0,7 px
per frame (terlihat bergetar, terutama garis tipis). `perspective` (sense=source, cubic) bergerak pecahan piksel:
getarannya 0,02–0,16 px dengan kecepatan hampir sama. Gambar diproses di resolusi aslinya (1×–2× output) lalu
diperkecil, supaya tetap tajam. Catatan: penghitung frame `perspective` mulai dari 1, jadi rumusnya memakai `(on-1)`.

### Kotak caption rounded digambar sendiri
libass hanya bisa membuat kotak bersudut siku. Kotak rounded digambar sebagai drawing ASS di layer bawah teks.
Lebarnya dihitung dari metrik file font (`fontMetrics.ts`), dan baris dipecah dengan fungsi yang sama dengan
pratinjau (`layoutCaptionLines`).

### Ukuran caption memakai metrik `cell` per font
libass mengukur ukuran font dengan winAscent+winDescent, CSS dengan em. Tanpa konversi, caption di ekspor hanya
sekitar 57% ukuran pratinjau. Setiap font di `CAPTION_FONTS` punya nilai `cell` hasil pengukuran file TTF-nya.

### Pratinjau menjaga tiga klip tetap terpasang
Membuat elemen `<video>` baru setiap pindah klip sempat menampilkan frame pertama video (atau poster) sebelum
seek. Akibatnya ada kilasan di sambungan potongan dan di transisi. Klip sebelum/sekarang/sesudah selalu
terpasang dalam urutan timeline. Klip berikutnya menunggu di titik mulainya, dan langsung diputar tanpa seek
ulang (seek ulang menahan video sekitar 150 ms).

### Video overlay hardware dimatikan
Di Windows, Chromium menyerahkan video ke overlay hardware (DirectComposition) yang membulatkan posisi dan
ukuran ke piksel bulat. Gerak kamera di atas video jadi gemetar di pratinjau, padahal gambar halus.
Switch `disable-direct-composition-video-overlays` dan opasitas 0,999 untuk video yang bergerak menahan video
di jalur render biasa. (Pemilik aplikasi masih melihat getaran di pratinjau; lihat masalah-diketahui.md.)

### Suara milik klipnya ("klip tertaut")
Seperti suara bawaan klip video di editor lain: suara bisa dipotong dan digeser di dalam klip, dan terpotong di
akhir klip. Ini menjaga sinkron naskah per adegan dan rekam ulang narasi tetap sederhana.

### Potong klip ikut membelah suara dan naskah
Saat klip dibelah, file suara dipotong di jeda antar kata terdekat, dan teks narasinya dibagi
(`splitNarration`). Dengan begitu tiap bagian punya aset dan naskah yang cocok (tidak dianggap basi), dan bisa
direkam ulang sendiri. Bagian pertama diberi transisi `cut` agar sambungannya mulus.

### Panel Transisi, bukan popup
Popup di timeline menutupi pratinjau, padahal pengguna ingin melihat contoh transisinya. Tombol sambungan
membuka panel di kanan, lalu pratinjau memutar sambungan itu berulang-ulang (audition).

### Prompt visual berlabel dan baris Wardrobe
Model gambar tidak membaca naskah. Prompt yang kurang spesifik menghasilkan latar Bumi dan alien untuk cerita di
Mars, dan baju astronot di semua adegan. Setiap prompt kini menyebut dunia/era dengan jelas, orang disebut
"human", dan baju per adegan ditulis di baris `Wardrobe` (bawaan lembar karakter atau custom).

### Prompt video selalu melarang musik
Beberapa model video (Veo, Grok, MiniMax) membuat musik sendiri tanpa saklar. Setiap prompt diakhiri `NO_MUSIC`,
dan audio dimatikan lewat parameter kalau modelnya punya. Audio dari file video tidak pernah dipakai di ekspor.

### Kunci API dienkripsi safeStorage, kunci kripto dibuat saat startup
Kunci kriptografi `safeStorage` baru tertulis ke `Local State` sekitar 10 detik setelah dibuat. Membuatnya saat
startup (`warmUpEncryption`) mencegah kunci API tidak terbaca setelah aplikasi ditutup paksa.

### YouTube embed diberi Referer berisi ID aplikasi
Halaman dari `file://` tidak mengirim Referer, dan YouTube menolak embed tanpa identitas (Error 153). Header
ditambahkan hanya untuk `https://www.youtube.com/embed/*`.

### Jawaban LLM di-stream dengan batas waktu diam
`chatJson` (`services/llm.ts`) meminta `stream: true`. Tanpa streaming, router seperti 9router tidak mengirim apa pun
sampai jawaban selesai, sehingga model lambat selalu kena batas waktu tetap ("terlalu lama merespons"). Dengan
streaming, setiap potongan (termasuk komentar keep-alive) mengatur ulang batas diam 150 detik; batas total 15 menit.
Server yang menolak `stream` (400/422 menyebut "stream") otomatis dicoba tanpa streaming, dan server yang membalas
JSON biasa tetap terbaca.

### Naskah panjang ditulis bertahap
Video 10 menit berarti ±109 adegan. Dalam satu jawaban, model lambat (misalnya GPT lewat 9router) butuh beberapa
menit, kena batas waktu 4 menit atau batas panjang keluaran, lalu dicoba lagi dengan dua format lain, sehingga
pengguna menunggu sampai ±12 menit sebelum gagal total. Kerangka pendek + narasi per 15 adegan membuat tiap jawaban
kecil, bisa diulang sendiri, dan menunjukkan kemajuan. Rencana visual sudah dipecah dengan alasan yang sama.

### Gambar tambahan klip dimiliki proses utama
`Clip.shots` tidak ikut snapshot autosave, sama seperti `imageAssetId`. Kalau ikut, autosave yang terkirim sebelum
job gambar selesai bisa menimpa gambar yang baru jadi dengan daftar lama. Storyboard hanya mengirim urutan dan prompt
(`clips:setShots`), dan proses utama mempertahankan gambar per `id`. Balasan tidak dikirim sebagai event supaya
ketikan prompt yang lebih baru tidak tertimpa.

### Efek suara narator dirender ke file, bukan Web Audio
Pratinjau dan ekspor harus terdengar sama, jadi efeknya ditulis sekali sebagai rantai filter FFmpeg dan
dirender ke file WAV yang dipakai keduanya. Limiter memakai `alimiter ... latency=1` agar look-ahead-nya tidak
menggeser suara terhadap waktu kata caption (terukur 0 ms). Gema `aecho` di Dramatis hanya menambah ekor ±0,1 detik
yang terpotong oleh panjang klip.

### Klip pendek dipotong dari adegan, bukan ditulis LLM satu per satu
Video 1 menit dengan klip 1 detik berarti ±60 klip berisi 2–3 kata. Kalau LLM diminta menulis 60 adegan sependek
itu, narasinya jadi patah-patah dan jumlah panggilan naskah membengkak (10 menit × 0,5 detik = 1.200 adegan). Jadi
LLM tetap menulis adegan ±5 detik, lalu `splitNarration` memotongnya di antara kata. Potongan tidak diberi
`<long pause>` di antaranya saat direkam (kalimatnya akan terputus), dan batas minimal 1,5 detik per klip bersuara
tidak berlaku untuk proyek ini: batas itu menambah jeda sunyi di antara potongan satu rekaman.

### Teks di gambar hanya lewat baris `Text:`
Semua style menambahkan "No text, no letters" karena model gambar sering menulis huruf acak. Gambar perbandingan,
peta, dan diagram justru butuh label, jadi larangan itu hanya dicabut untuk gambar yang prompt-nya punya baris
`Text:` berisi label yang dikutip. Model gambar diminta menulis persis label itu dan tidak ada tulisan lain. Pilihan
tata letak dan labelnya disimpan sebagai baris di `visualPrompt` (bukan kolom baru), sehingga pengguna bisa
membaca dan mengubahnya di *Edit prompt visual*, dan klip lama tidak perlu migrasi. Label dijauhkan dari seperlima
bawah bingkai supaya tidak tertutup caption.

### Skema JSON selalu ditulis di prompt
9router meneruskan model Codex (`cx/...`) ke API Responses dan membuang `response_format` tanpa error. Model tidak
pernah melihat skemanya, jadi menebak nama dan bentuk field sendiri. Untuk naskah dan visual banyak adegan
tebakannya kebetulan cocok, tapi permintaan satu adegan (*Visual kreatif*) dijawab sebagai satu objek adegan tanpa
`scenes`, lalu dianggap kosong ("Model tidak menghasilkan visual"). `chatJson` sekarang selalu menulis skema di
system prompt, juga di mode `json_schema`, dan `sceneAnswers` menerima satu adegan atau `scenes` berbentuk objek.

### Ekspor panjang digabung dalam kelompok kecil
Proyek 218 klip sepanjang 14 menit pernah gagal di progres 64%: semua segmen H.264 dibuka sekaligus, masing-masing
dengan thread decoder otomatis, lalu FFmpeg gagal mengalokasikan memori. `adelay` setiap suara terhadap awal video
juga menumpuk buffer sepanjang proyek. Video kini digabung maksimal 8 input per proses, berulang bila perlu,
memakai perantara lossless 4:4:4. Narasi dicampur per kelompok lalu disambung sebagai WAV float; potongan dan fade
tetap dari `voiceSpan`, termasuk suara yang melintasi batas kelompok. Jadwal frame, transisi, caption, musik dan
overlay tetap sama. File perantara membutuhkan ruang sementara lebih besar dan dibuang setelah selesai dipakai.

### Encoder GPU diuji sebelum dipakai
Daftar encoder FFmpeg tetap memuat NVENC/QSV/AMF walaupun GPU atau drivernya tidak tersedia. Ekspor sekarang
menguji 12 frame pada resolusi/fps output dengan pengaturan encoder yang sama. Lalu bandingkan 2 detik graph akhir
ke output null dengan CPU; pilih CPU jika minimal 10% lebih cepat. Driver GPU yang berhasil encode belum tentu
lebih cepat saat menerima frame dari filter CPU. Opsi akselerasi aktif secara bawaan
dan bisa dimatikan. Jika sesi GPU gagal saat render MP4 akhir, hanya pass terakhir diulang dengan libx264; pembatalan dan
error input/memori tidak memicu pengulangan. Filter, waktu frame, dan perantara lossless 4:4:4 tetap sama supaya
percepatan tidak menghilangkan transisi atau mengubah sinkron suara. Kualitas kompresi GPU tidak identik dengan CRF
CPU. Decoder tetap 1 thread per input; encoder segmen dibatasi 4 dan CPU akhir 8 sesuai jumlah prosesor logis.

### Google Flow Skill dibundel sebagai sumber yang diaudit

Penghubung gflow-cli lama belum mendukung gambar ke video pada sebagian composer Flow baru. Pilihan bawaan
Google Flow sekarang memakai sumber Google Flow Skill yang dipatok ke satu commit, dengan bridge JSON sempit.
Installer upstream dan auto-update tidak dijalankan. Cookie API hanya di memori; unduhan media tidak membawa
cookie Google dan menolak redirect. Chrome tetap memakai sandbox/Safe Browsing, profil terpisah, tanpa rekaman.
Hash sumber diverifikasi sebelum Python dijalankan dan dependensi dipasang di venv memakai hash wheel tetap.
Harga harus terbaca dan tidak melewati batas pengguna; submit/generasi tidak diulang otomatis karena hasil
timeout mungkin sudah memakai kredit. Audit statis tidak menjamin bebas malware atau kompatibilitas semua UI
akun. Rincian dan per-file hash upstream ada di `docs/audits/google-flow-skill.md`.

### Data dan file sementara render memakai SSD F:

Data Windows sekarang di `F:\Bang Story`; tujuan ekspor bawaan ada di subfolder `exports`. Render FFmpeg,
narasi dan model lokal sudah mengikuti `dataDir()`, sehingga aset sumber, perantara render dan keluaran bisa
memakai SSD yang sama. Migrasi mengutamakan database `D:\Bang Story` sebelum profil AppData; sumber tetap
disimpan, dan folder staging di drive tujuan baru diterbitkan setelah semua file disalin. Profil Chromium dan
`Local State` tetap di AppData supaya kunci API terenkripsi tidak kehilangan kunci pembukanya.

### Encoder GPU juga diuji untuk render per klip

Tahap render klip sebelumnya selalu memakai libx264, sehingga GPU hanya membantu MP4 akhir dan penajaman gambar.
Render klip kini menguji sesi GPU dengan profil kualitas segmen, lalu membandingkan maksimal 2 detik klip pertama
beserta filter kamera terhadap CPU. Pilihan segmen dan MP4 akhir independen; CPU dipilih jika minimal 10% lebih
cepat. Kegagalan sesi GPU mengulang hanya klip terkait dengan CPU dan mengganti encoder klip berikutnya. Dua
worker ditunggu berhenti sebelum folder sementara dibersihkan. Filter kamera/resize tetap sama di CPU agar
pratinjau cocok; penggabungan lossless 4:4:4 tetap di CPU karena encoder GPU H.264 yang dicoba memakai 4:2:0.

### Editor thumbnail memakai satu canvas, layer kompatibel dan penghapus latar lokal

Kontrol baru tetap memakai renderer canvas yang sama untuk pratinjau besar/kecil dan JPEG akhir. `layerOrder`
opsional mempertahankan susunan foto-di-bawah-teks pada desain lama. Field gradasi opsional mempertahankan efek
lama; hanya desain baru memulai efek mati. Riwayat per format mengelompokkan satu drag menjadi satu undo; semua
salinan riwayat menyimpan nilai desain, bukan DOM atau bitmap. Pegangan dan garis bantu hanya dirender saat edit.

Penghapus latar memakai ONNX Runtime (MIT) dan U²-NetP (Apache-2.0), tanpa dependensi Python atau layanan berbayar.
Model kecil diunduh saat pertama dipakai, SHA-256 `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`.
Normalisasi input/output mengikuti [sesi U²-NetP rembg](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py).
Output menjadi PNG baru, tidak menimpa sumber. Alpha dan warna bitmap premultiplied dikalikan bersama agar tepi
tidak hitam. Runtime native dan DLL-nya di-unpack dari asar; biner Linux/macOS/Windows ARM64 tidak dibundel pada
installer Windows x64. Sesi DirectML dijalankan bergiliran, dengan fallback CPU jika perangkat tidak tersedia.
Lisensi model: [U-2-Net](https://github.com/xuebinqin/U-2-Net/blob/master/LICENSE); runtime:
[ONNX Runtime](https://onnxruntime.ai/docs/get-started/with-javascript/node.html).

### Animasi kode dirender ke MP4 dalam renderer terisolasi

Kode Canvas buatan LLM tidak dijalankan di proses utama atau renderer aplikasi. BrowserWindow sementara
memakai sandbox, sesi terpisah, tanpa preload/Node, menolak izin, jendela baru, dan navigasi; jaringan diblokir
kecuali dokumen awal yang dimuat sendiri. `isolatedRenderer.ts` juga menolak semua handler IPC dan event
proyek untuk jendela tersebut. Host mengendalikan waktu setiap frame, dengan batas 8 detik per frame dan
10 menit per render. Pembatalan menghancurkan renderer dan menghentikan FFmpeg.

Canvas ditangkap sebagai PNG dan dipipe ke FFmpeg, 1080p/30 fps. Hasil MP4 menjadi aset video biasa, sehingga
pratinjau dan ekspor memakai piksel yang sama. `plannedShots` menentukan durasi tiap gambar; perubahan naskah,
durasi, format, atau aset sejak permintaan dibuat menolak pemasangan hasil lama. Video dan kode tersimpan
sebagai versi baru; kegagalan tidak mengubah video yang sedang dipakai.

### Cut-out vektor memakai scene JSON dan fungsi gambar bersama

Mode explainer cut-out meminta data layer/transform/jalur/keyframe dari LLM. Validasi membatasi angka,
warna, ukuran, kompleksitas dan siklus parenting. Fungsi `drawMotionScene` yang sama menggambar preview
interaktif dan frame di sandbox render. Semua state berasal dari waktu absolut, sehingga seek acak dan
urutan render tidak mengubah hasil. Jalur terungkap menurut panjang segmen; cabang memiliki track reveal
sendiri. Transform anak mengikuti induk dan mask lewat save/restore bersarang. MP4 tetap menjadi aset
timeline biasa; trim/split video mempertahankan offset pemutaran melalui alur editor yang sudah ada.
Draft disimpan atomik di file terpisah dengan revisi konteks; hasil render mempertahankan scene asal.
Renderer tidak mendapat izin jaringan, preload atau akses filesystem tambahan. Aset cut-out sekarang
berupa vektor tervalidasi; impor bitmap/SVG bebas memerlukan jalur validasi aset tersendiri.

### Efek suara mandiri dan fade audio memakai aturan bersama

Efek suara ada dalam `editor.soundEffects`, terpisah dari narasi tertaut dan musik yang diulang. Item menyimpan
ID aset dan offset sumber sehingga duplikasi tidak menggandakan file. `shared/audioMix.ts` membatasi durasi,
volume, serta fade linear yang dipakai elemen audio pratinjau dan FFmpeg. Dua fade yang bertumpuk dikalikan.
Ekspor memproses efek dalam jendela 30 detik, maksimal 8 input per proses; trim jendela dilakukan sesudah fade
agar efek yang melintasi batas tetap kontinu. Campuran float tidak dinormalisasi per kelompok. Track efek
dicampur sesudah ducking musik, sehingga suara transisi tidak dianggap narator. Bawaan fade musik lama tetap
0/2000 ms; pratinjau kini mengikuti fade akhir yang sebelumnya hanya diterapkan pada ekspor.

### Rencana layer dibagi per tahap dan dapat dilanjutkan

Seluruh geometri/keyframe dalam satu respons pernah melampaui batas 16.384 token Claude. Planner kini
meminta kerangka komposisi/palet/hierarki dulu, kemudian maksimal tiga layer per respons. Maksimal 24 layer
dengan data ringkas menjaga scene akhir di bawah batas validator bersama; draft lama tetap dapat diedit.
Parent dan siklus divalidasi sebelum meminta detail. Hanya error batas keluaran yang mengecilkan kelompok
detail; kegagalan akun, jaringan, atau validasi berhenti tanpa retry berbayar tambahan dari planner.

Checkpoint terpisah dari draft lengkap memakai hash konteks, arahan, dan penyedia/model. Setiap tahap
disimpan atomik; percobaan berikutnya melanjutkan layer yang belum selesai, termasuk setelah aplikasi
dibuka ulang. Perubahan sumber/model diperiksa sebelum/sesudah setiap panggilan. Klik ganda untuk target
dan konteks yang sama berbagi satu promise di proses utama. Draft lengkap diganti hanya sesudah seluruh
scene valid; render dan pratinjau tetap memakai fungsi gambar bersama yang sama.

### Pivot grup yang tidak diimbangi posisi menggeser seluruh ilustrasi

Draft portrait pernah memakai kamera `(x,y)=(0,0)`, pivot `(500,860)`, kemudian grup kapal mengulang kesalahan
yang sama. Renderer sudah mengikuti transform yang benar; mengubah urutannya akan merusak animasi valid.
`shared/motionLayout.ts` mengukur batas gambar lewat `drawMotionScene` pada enam waktu. Kandidat perbaikan
hanya grup berposisi nol dengan pivot besar: posisi dan nilai keyframe translasi ditambah pivot, sementara
geometri, waktu, rotasi dan skala dipertahankan. Kandidat harus menaikkan keterlihatan dengan jelas; entrance
translasi besar di awal dikecualikan. Ini heuristik batas geometri, bukan pemeriksaan artistik atau piksel.

Planner memberi konvensi koordinat dan menerapkan perbaikan pada rencana baru. Draft lama tetap dimuat apa
adanya sampai pengguna menekan Rapikan framing, dengan undo dan autosave. MP4 yang sudah dirender harus
dibuat ulang dari draft; kode render dan ekspor tetap memakai aturan transform bersama yang lama.

### Perubahan suara boleh menyesuaikan waktu draft tanpa memanggil AI

Narasi yang dibuat setelah animasi mengubah durasi dari 18.292 menjadi 21.148 ms. Status stale sebelumnya
mengunci semua edit, sehingga Rapikan framing tidak dapat dipakai. `getAnimationDraft` kini juga mengembalikan
`canAdapt`: bandingkan bidang narasi, gaya animasi, format, visual, urutan/prompt shot dan referensi pada revisi lama
dan terkini. ID aset suara/video, trim dan waktu boleh berbeda. Revisi array lama tetap didukung.

IPC `clips:adaptAnimationDraft` mengharuskan revisi draft yang masih sama, memeriksa kompatibilitas lagi di main,
menyesuaikan waktu lewat `retimeMotionScene` di `shared/motionScene.ts`, lalu opsional merapikan framing dan menyimpan atomik
dengan revisi terkini. Fungsi bersama mempertahankan proporsi waktu keyframe, geometri, nilai dan easing.
Ini bukan sinkronisasi dengan kata narator. Save/render biasa tetap menolak revisi basi; perubahan isi,
format atau gaya tidak boleh diadopsi melalui jalur ini. Undo framing mengembalikan posisi sambil mempertahankan
waktu baru. Penyesuaian ini tidak memanggil AI dan tidak mengubah aset suara maupun MP4 yang sedang aktif.

Yang dimaksud gaya di sini adalah `editor.explainer.style`. Gaya visual proyek (`project.styleId`) tidak dibaca rencana
motion, jadi tidak ikut dihitung: dulu menggantinya memaksa susun ulang berbayar dengan hasil yang sama, dan membuang
render yang sedang berjalan. Slotnya tetap ada sebagai `null` karena revisi dibandingkan per posisi, dan
`getAnimationDraft` mengosongkannya pada draft lama agar draft itu tidak tampak basi.

### Referensi animasi harus membawa frame dan arahan yang tersimpan

Analisis MP4 sebelumnya hanya menjadi ringkasan teks untuk planner; rekomendasi dan Canvas bebas tidak
menerimanya. Panel explainer juga belum menyimpan pilihan shot atau edit prompt. Kini `saveReferenceGuide`
memeriksa sumber/brief/analysisId/editVersion sebelum memperbarui hanya bidang arahan dan seleksi, tanpa
mengganti observasi, waktu atau frame. Panduan teks menyertakan komposisi pembuka dan versi agar perubahan
tetap membatalkan draft/checkpoint walaupun deskripsi panjang perlu diringkas ke JSON maksimal 12.000 karakter.

`animationReference.ts` memuat JPEG lokal dari folder video terpilih, memeriksa containment setelah realpath,
ukuran dan signature, lalu mengirim hingga sembilan frame untuk ide/kerangka/kode dan tiga untuk detail.
Frame hilang atau analisis basi menghentikan jalur AI sebelum memanggil penyedia. Render layer memakai
draft valid tanpa membuka frame lagi. Sampling bersama di `shared/videoReference.ts` menjaga thumbnail dan
batas masukan model konsisten. Bukti visual tetap merupakan acuan gaya/gerak dengan subjek dari narasi;
MP4 tidak menyediakan layer atau keyframe aslinya.

### Detail ilustrasi tidak boleh dibatasi menjadi satu primitif per layer

Walaupun frame referensi sudah terkirim, batas 950 karakter dalam prompt/1.050 karakter pada validasi detail,
16 titik jalur dan satu fill per layer menghasilkan presenter tanpa wajah dan prop poligonal sederhana.
`MotionShape.kind='drawing'` kini menyimpan hingga 32 elemen rect/ellipse/path berwarna, dengan command jalur
M/L/C/Q/Z bernilai numerik yang dibatasi. Tidak menerima SVG/XML, kode atau URL. Transform, opacity dan mask
berlaku pada seluruh bagian; gerak terpisah memakai layer anak. Reveal panjang jalur tetap khusus `path`
berbasis titik. Fungsi gambar bersama menggambar kurva/detail yang sama pada Canvas dan sandbox MP4.

Scene dibatasi 120.000 karakter, 384 elemen dan 2.000 command kurva total; layer planner maksimal 4.500
karakter sehingga 24 layer masih muat. Renderer menerima sampai 160.000 karakter untuk fungsi gambar
bersama + data. Kode bebas dari model tetap dibatasi 40.000 karakter. Pemeriksa framing mencatat control
points untuk batas konservatif kurva. Draft lama tanpa elements tetap valid. Hash checkpoint dinaikkan agar
rencana sederhana lama tidak dilanjutkan dengan kontrak baru. Kerangka menetapkan visualDesign yang
diwariskan semua batch; referensi memandu proporsi/palet/detail di atas preset generik. Ini memperluas
kemampuan menggambar, bukan validasi bahwa hasil model live mirip referensi.

## Motion kartun 3D: rencana JSON, bukan kode dari AI

Animasi kode menjalankan kode buatan AI di kotak pasir. Motion kartun 3D tidak: model hanya mengisi data tervalidasi,
karena kode 3D buatan model mudah menaruh kamera di dalam dinding, dan rencana yang buruk cukup menghasilkan shot yang
kurang bagus, bukan render yang gagal. Kamera memakai kata framing dengan alasan yang sama. Remotion dan Python dari
repo asalnya sengaja tidak dipakai (lisensi, ukuran, dan pengguna tidak bisa dianggap punya Python).

## Hikmah hadis: teks hadis milik aplikasi, bukan tulisan AI

Model bahasa bisa salah mengutip hadis, mengubah nomor riwayat, atau menulis harakat yang keliru, dan di konten agama
kesalahan itu tidak bisa ditoleransi seperti kesalahan gaya. Karena itu teks Arab, terjemahan, dan nomor riwayat disimpan di
`HADITHS` dan diperiksa terhadap sumbernya. AI hanya menulis bagian di sekitarnya. Naskah yang tidak memuat terjemahan kata
per kata ditolak, bukan diperbaiki diam-diam, dan kartu di video digambar `kit.hadith` dari data yang sama. Teks Arab
dibentuk oleh font Amiri yang dibundel, karena Canvas memakai font sistem bila tidak ada font Arab, dan hasilnya berbeda
di tiap komputer.

Riset web disembunyikan di proyek ini, karena satu-satunya sumber agama yang boleh dipakai naskah adalah hadis itu sendiri.
Gaya `hikmah` juga disembunyikan dari pilihan gaya explainer di proyek lain, karena kartunya butuh hadis proyek.

## Hikmah hadis: gaya narasi dipilih per hadis, bukan beat tetap

Rumus awal (ajak membayangkan, kaitkan dengan dua kekhawatiran anak muda, lalu hadis) meniru satu video referensi.
Hasilnya, setiap video membahas tagihan, media sosial, dan rasa tertinggal, sehingga channel terdengar seperti satu template.
Mengganti kalimat contoh tidak menolong, karena model tetap mengikuti urutan beat-nya. Sekarang aturan hanya menetapkan
struktur dan larangan, gaya dipilih sesuai isi hadis, dan model diberi tahu apa yang sudah dipakai video sebelumnya.
Topik modern tidak dilarang total: hadis tentang utang memang boleh membahas utang, jadi yang dilarang hanya topik
yang sudah berulang, dan contoh modern dibatasi satu.

## Pemeriksaan sebelum terbit: dicek mesin, dikonfirmasi manusia

Untuk channel yang membuat puluhan video hadis, kesalahan satu nomor riwayat lebih mahal daripada satu klik tambahan.
Cek otomatis hanya bisa menangkap yang terukur (kutipan berubah, nomor lain, kitab lain, sabda kedua, ayat), jadi ekspor
tetap menunggu centang dari orang yang membuka sumbernya. Centangnya terikat ke isi naskah lewat hash, bukan sekali
untuk selamanya, karena naskah yang diubah sesudahnya belum diperiksa siapa pun. Pemeriksaan dijalankan di dialog dan di
`startExport` dengan fungsi bersama yang sama.

Kemiripan naskah dihitung lokal karena harus murah dan bisa diulang tiap kali pengguna berhenti mengetik. Rangkaian 5 kata
menangkap kalimat yang disalin tanpa ikut menghitung kata umum, dan terjemahan hadis dibuang karena dua video tentang hadis
yang sama memang wajib mengutipnya persis. Lisensi audio tidak memblokir ekspor: suara buatan aplikasi tidak butuh lisensi,
dan pengguna yang lupa mencatat cukup diingatkan di paket upload.

## Musik gratis: petikan senar dari kode, bukan sampel

Skill animated-shorts (lihat [audits/animated-shorts-skill.md](audits/animated-shorts-skill.md)) membuat musiknya sendiri dari kode
agar video bisa dimonetisasi tanpa lisensi. Idenya dipakai, kodenya ditulis ulang di `services/musicSynth.ts` karena skill itu tidak
punya lisensi. Petikan dipilih karena nadanya meluruh sendiri, sehingga musik tidak bertabrakan dengan narasi yang berjalan
sepanjang video. Melodi diambil dari tangga nada pentatonik supaya nada acak tetap cocok dengan akor di bawahnya. Level
diseragamkan ke puncak -1 dB; rata-rata keempat suasana -21 dB ±1, jadi mengganti suasana tidak membuat volume meloncat.

## Motion kartun 3D: gradasi tiga lapis, bukan dua nada keras

Dunia kartun memakai `twoTone` (`cartoon/vendor/shade.ts`): warna dasar dikali warna terang atau warna bayangan. Dengan
terminator sempit (`term` 0,2) dan pengali matahari di atas 1,5, permukaan bulat tidak bergradasi dan rumput jadi neon,
sehingga hasilnya terasa datar dan kaku. Sekarang cahaya membungkus melewati terminator (`uWrap`), peralihannya tiga anak
tangga yang dihaluskan (`uBand`, sesuai "3-band toon gradient" di panduan gaya), ada rim tipis (`uRim`), dan permukaan tegak
menggelap dekat tanah (`uAoMin`/`uAoH`, dari tinggi dunia per verteks). AO dibuat di shader, bukan SSAO, karena tokoh berupa
kartu datar: SSAO akan memberi lingkaran gelap di sekeliling kartu. Bayangan memakai `shadow.radius` PCF, karena
`PCFSoftShadowMap` sudah dihapus three.js. Matahari senja tidak lagi tepat di depan lensa (`az` 6 → 38): dari arah itu kamera
hanya melihat sisi gelap, dan bayangan pohon yang panjang menutup seluruh frame.

## Motion kartun 3D: shot dari balik bahu dihitung dari dua titik layar

Shot `over` meniru video referensi: kepala tokoh dekat di sudut bawah, subjek di atas tengah pada sisi seberangnya.
`overShoulder` (`cartoon/camera.ts`) menghitung empat hal sekaligus dari dua titik layar itu (`OTS_PLACE`): geser kamera
ke samping, putar balik ke garis pandang, tinggi kamera, dan kemiringannya.

- Versi pertama hanya memilih FOV dan kemiringan, lalu membidik lurus ke subjek dari tinggi tetap 2 m. Itu benar untuk
  kapal di cakrawala, tetapi dua orang yang berdiri 3 m berhadapan hampir sama tinggi: kepala tokoh dekat jatuh di
  tengah frame dan menutup wajah lawan bicaranya. Di tes model sungguhan, dua dari tujuh shot satu klip berisi gumpalan
  hitam di tengah.
- Frame 9:16 punya aturan sendiri. Kepala yang berjarak 2,4 m dari lensa lebih lebar dari separuh frame tegak, jadi di
  sana kepala didorong ke pojok (90% ke samping, 86% ke bawah) dan frame tidak pernah lebih sempit dari
  `OTS_TALL_VIEW` (2,6 m di posisi subjek). Closeup dari balik bahu di 9:16 karenanya tampil seukuran medium.
- Tangen setengah sudut lensa dijepit di kedua ujung: batas bawah supaya kepala dekat tidak memenuhi frame saat subjek
  jauh, batas atas supaya subjek tidak mengecil jadi titik.

Tokoh `over` digambar dari belakang (`back` di `bodyFront`); tokoh lain tetap
selalu menghadap kamera, karena arah hadap dari AI sering asal dan wajah adalah tempat ceritanya. Semak atau batu latar
depan ditaruh oleh engine per shot, bukan oleh AI: posisinya dihitung dari kamera pembuka shot dan dilewati bila terlalu
dekat dengan tokoh atau prop, sehingga tidak pernah menutup wajah.

## Transisi Motion kartun 3D mengikuti pengukuran 20 video

Versi baru panduan gaya yang sama mengukur 20 Shorts terpopuler (bukan satu video). Hasilnya: potongan keras justru paling
jarang, kebanyakan setup berganti dengan dissolve 4 sampai 10 frame, 4 sampai 7 detik pertama adalah satu gerak kamera
utuh, dan hanya 3 dari 18 video yang memotong sebelum detik ke-8. Aturan rencana diubah agar `fade` menjadi pilihan utama dan
adegan pertama memakai `glide` di satu set. Dissolve mesin (8 frame) sudah masuk rentang itu. Pivot "You see," (11 dari 16
video) muncul tepat setelah hook atau di sekitar 73% video, dan hook boleh berbentuk lampau lalu adegan diceritakan seolah
sedang terjadi.

## Motion graphic editorial: panduan Nalarka diadaptasi, bukan dijalankan

Panduan aslinya ditulis untuk agen yang merender dengan Python atau Remotion lalu mencampur audio dengan perintah ffmpeg
sendiri. Di aplikasi ini suara, musik, ducking, dan ekspor sudah milik editor, dan aturan pratinjau = ekspor melarang jalur
kedua. Jadi yang dipakai hanya aturan kreatif, batas naskah, dan pemeriksaan file. Pembuka ±1 detik dan penutup ±1,5 detik
dari panduan tidak diterapkan otomatis, karena durasi klip mengikuti suara dan bisa diatur di editor.
Isi folder `motion-graphics-by-nalarka/` tidak dibundel; aturannya ditulis ulang di `shared/editorial.ts`.

## Efek suara motion melekat pada file video, bukan pada posisi timeline

Bunyi otomatis tidak disimpan sebagai item di `editor.soundEffects`. Kejadian di video animasi sudah tetap, jadi daftarnya
disimpan di `meta.motionSounds` pada aset video, lalu posisinya dihitung saat dibaca oleh `allSoundEffects` (dipakai pratinjau
dan ekspor). Dengan begitu bunyi ikut saat klip digeser, dipotong, atau berganti versi tanpa ada data yang ditulis ulang. Render
juga berjalan di proses utama sambil renderer menyimpan `editor_json` miliknya, sehingga menulis ke editor dari job akan tertimpa.

Menanam audio di MP4 animasi tidak berguna, karena ekspor membuang audio klip (`-an`). Bunyinya disintesis di
`services/motionSynth.ts` agar tidak ada lisensi atau unduhan, dan tiap proyek menyimpan salinan WAV sendiri di `sound-effects/`.
Waktu langkah kaki memakai jam langkah yang sama dengan `phase` di `cartoon/actors.ts`. Kalau kecepatannya diubah di sana, ubah
juga `STEP_SEC`.

## Bunyi video AI: model menentukan jenisnya, pengukuran menentukan waktunya

Video Higgsfield dan Flow tidak punya rencana yang bisa dibaca. Model melihat frame kira-kira tiap 0,5 detik, jadi waktunya terlalu
kasar untuk bunyi benturan. Sebaliknya, selisih piksel antar-frame tahu kapan gambar berubah, tetapi tidak tahu apa yang terjadi.
Keduanya digabung: model memilih jenis bunyi, lalu waktunya mengikuti puncak gerak terdekat di `findMotionPeaks`.

Puncak dibandingkan dengan sekitarnya, bukan dengan ambang tetap atau median klip. Pada video asli, gerak yang berlangsung terus
bergoyang cukup besar sampai tampak punya puncak tiap 0,25 detik, sedangkan awal gerak, akhir gerak, dan potongan selalu tenang di
salah satu sisinya. Kilat mengubah gambar dua kali, jadi waktunya memakai perubahan pertama. Gerak jatuh tetap memakai frame
tercepatnya, karena frame itu paling dekat dengan benturan.

Langkah kaki tidak diberikan ke model. Kaki di video tidak bisa diukur dari frame sampel, dan langkah yang meleset lebih mengganggu
daripada tanpa langkah.

## Persetujuan hak gambar Flow tidak diklik otomatis

Unggahan pertama pada profil Chrome Flow meminta pemiliknya menyatakan punya hak atas gambar dan mematuhi kebijakan Google. Itu
pernyataan pengguna sendiri, jadi aplikasi hanya melaporkannya (`FLOW_UPLOAD_CONSENT`) dan meminta pengguna menyetujuinya lewat
Buka Flow. Dialog dikenali dari perannya, bukan teksnya, karena bahasa akun bisa mengalahkan `hl=es-419`.

## Masak Anime memakai frame terakhir, bukan Extend, dan segmennya mengikuti model

Format aslinya menulis segmen 10 detik dan fitur Extend di Flow. Aplikasi hanya mengendalikan gambar ke video, jadi kontinuitas dibuat
dari frame terakhir video sebelumnya sebagai frame awal video berikutnya (`main/cooking.ts`). Rantainya berhenti saat satu video gagal,
karena segmen berikutnya bergantung padanya dan akan membuang kredit.

Veo lewat Flow hanya merender 8 detik, sehingga tanda waktu 10 detik akan terpotong. Panjang segmen diambil dari model aktif
(`cookingSegmentSec`), lalu tanda waktu dihitung di kode agar jumlahnya selalu pas. Durasi akhirnya mendekati pilihan pengguna, misalnya
30 detik menjadi 4 segmen atau 32 detik.

Ekspor membuang audio video (`-an`), jadi suara asli video disalin ke file sendiri dan diputar lewat track efek suara (`ownAudioOf`).
Video Flow yang diperiksa ternyata tidak punya track audio, sehingga cadangannya adalah bunyi masak sintetis dari analisis video.

## Gaya Masak Anime dideskripsikan, bukan menyebut nama studio

Blok gaya menyebut tekniknya (cel, gouache, tinta, grain film), bukan studio atau seniman, dan rencana AI dilarang menulis nama semacam
itu. Kebijakan Google melarang pelanggaran hak kekayaan intelektual, dan menurut ringkasan panduan Badan Urusan Kebudayaan Jepang, gaya
saja tidak dilindungi, tetapi menyebut nama pembuat bisa menjadi bukti ketergantungan pada karyanya.

`style_id` lama (`ghibliCooking`) dipertahankan karena tersimpan di proyek dan tidak pernah dikirim ke penyedia; prompt klip yang tersimpan
diperbarui lewat migrasi.

## Suasana Desa Masak Anime ikut di style_id, satu aksi per segmen

Suasana Desa Indonesia 2D disimpan sebagai `style_id` sendiri (`villageCooking`), bukan kolom baru: gambar pembuka sudah mengambil gaya dari
`style_id`, jadi gambar dan prompt video selalu sepakat tanpa migrasi. `cookingScene()` di `shared/cooking.ts` menurunkan suasana dari id itu.

Mengikuti panduan animasi 2D pedesaan (Google Cloud dan Runway: satu momen per video pendek, prompt image-to-video fokus pada gerak),
segmen desa berisi satu shot berkelanjutan dengan satu aksi utama, paling banyak 2 baris aksi, bukan 3 sampai 5 potongan seperti suasana hutan.
Panduan itu juga menyarankan gambar awal baru saat lokasi berpindah, sedangkan rantai Masak Anime selalu memakai frame terakhir. Karena itu
rencana desa dikunci di satu tungku dan meja, dan suasana desanya dibawa oleh pemandangan jendela.

## Suasana "Dari alam, potong cepat" boleh pindah tempat di dalam segmen

Klip contohnya 5 detik dengan 5 shot (0,9, 0,8, 1,4, 1,4 detik, lalu shot kelima yang terpotong), diukur dengan deteksi
adegan FFmpeg. Karena itu satu segmen berisi sekitar 1,1 sampai 1,6 detik per shot (`wildShotRange`, 5 sampai 7 shot untuk 8 detik),
dan potongannya jatuh tepat di benturan aksi (cipratan, kelapa pecah, golok jatuh). Potongan keras menyembunyikan perpindahan tempat,
jadi shot di dalam segmen boleh pindah dari rawa ke pohon kelapa ke tunggul kayu. Yang harus sama hanya shot terakhir satu segmen dan
shot pertama segmen berikutnya, karena segmen berikutnya mulai dari frame terakhir. Shot pertama tiap segmen setelah yang pertama
juga harus beraksi di framing frame sambungan itu: tanpa aturan ini Veo pernah langsung meminta close-up ikan dari frame tumpukan
bumbu, sehingga aksi menyisik ikan terjadi di atas bumbu. Mengurangi jumlah shot (4 sampai 5 per 8 detik, subjek disebut lebih dulu)
pernah dicoba dan ditolak: aksinya jadi kaku dan tangan jarang terlihat bekerja, jadi ritme 1 sampai 1,5 detik tetap dipakai.

## Prompt Flow selalu diketik satu baris

Playwright `keyboard.type` menekan Enter untuk setiap baris baru, dan Enter mengirim prompt di Flow. Prompt masak punya 8 baris, jadi satu
klip terkirim berkali-kali sebagai potongan: baris gaya tanpa bahan dan arahan shot, baris AUDIO, baris NO, dan seterusnya. Akibatnya kredit
cepat habis, kartu "actividad inusual" muncul berderet, dan video yang tersimpan tidak berisi kepiting. Tandanya: videonya tidak mengikuti
frame awal. `one_line` di `flow_provider/prompt.py` menggabungkan semua baris sebelum diketik.

Kartu "actividad inusual" kini langsung menghentikan job (`FLOW_UNUSUAL_ACTIVITY`) tanpa dicoba lagi, karena sebelumnya teksnya tidak
dikenali dan job menunggu sampai batas waktu. File di `resources/flow-skill/` diperiksa dengan `manifest.json`, jadi hash-nya harus ikut
diperbarui, dan aplikasi perlu dibuka ulang karena manifest ikut dibundel.

## Gagal Flow melapor tahap, bukan teks error

Bridge membuang semua log upstream karena isinya bisa memuat URL media bertanda tangan dan data akun. Akibatnya video yang sudah jadi
di Flow tapi gagal diunduh tampil sebagai "Flow gagal atau tampilannya berubah", dan tidak terlihat langkah mana yang rusak. Sekarang
`flow.PROGRESS` mencatat tahap (`project`, `composer`, `submit`, `wait`, `download_api`, `download_browser`, `save`), dan bridge hanya
mengirim tahap itu plus kode alasan dari daftar tetap di `bridge.py` atau nama kelas exception, tidak pernah teks error-nya. Kalau tahapnya
unduh atau simpan, pesan di aplikasi bilang hasilnya sudah jadi dan jangan dibuat ulang, karena kreditnya sudah terpakai.

## Perpustakaan bunyi diproses saat disalin, dan proyek menyimpan salinannya

File unduhan sering diawali hening dan volumenya beragam, jadi `main/soundLibrary.ts` membuang hening awal, memotong ke 8 detik, dan
menyamakan puncaknya ke -2 dB. Tanpa itu, waktu bunyi meleset dari kejadiannya dan tabel volume per jenis tidak berlaku lagi.

Setiap proyek menyimpan salinan sendiri agar tetap bisa diekspor saat folder berubah. File yang keluar dari folder ditandai
`motionSoundRetired`, bukan dihapus, karena bisa kembali lagi. Varian diurutkan dan digilir di `allSoundEffects`, sehingga pratinjau
dan ekspor memilih file yang sama. Jenis tanpa bunyi sintetis hanya ditawarkan ke AI saat filenya ada, supaya tidak ada bunyi yang hilang.

## Peta geografi memakai rantai Masak Anime, tapi suaranya dari narator aplikasi

Format "Geography Videos" meminta narasi dokumenter dan efek suara di dalam prompt video. Suara buatan model video berbeda di setiap
segmen dan ikut terbuang saat ekspor (`-an`), jadi narasi dibuat oleh Gemini atau ElevenLabs lewat jalur narasi biasa. Dengan begitu
suaranya konsisten dan caption bisa dibuat. Prompt video hanya meminta efek suara, sedangkan bunyi di timeline datang dari analisis
video (`subdrop`, `scan`, `beep`) dan perpustakaan bunyi grup `peta`.

Rencana (`main/geo.ts`) menulis narasi dan prompt video sekaligus, sehingga langkah visual tidak dipakai dan `generateVisuals`
menolak proyek geo agar prompt berantai tidak tertimpa. Video dibuat dengan rantai frame terakhir yang sama (`makeCookingVideos`).

Durasi klip bersuara tidak pernah lebih pendek dari `editor.geo.segmentSec` (`minVoicedClipMs`). Kalau lebih pendek, akhir video
terpotong dan potongan ke adegan berikutnya melompat, padahal adegan itu dimulai dari frame terakhir video penuh. Batas kata narasi
(`geoNarrationWords`, sekitar 2,1 kata per detik) menjaga suara selesai sebelum videonya habis, karena frame terakhir akan ditahan
kalau suaranya lebih panjang.

Prompt peta melarang teks, label, dan angka di layar karena huruf buatan model video hampir selalu rusak. Nama tempat ditampilkan
lewat caption dari narasi. Prompt juga tidak menyebut nama channel, merek, atau produk peta, dengan alasan yang sama seperti Masak Anime.

## Akting kartun lewat transformasi kartu, bukan gambar baru

Squash, stretch dan condong tokoh Motion kartun 3D dihitung oleh `cartoonActing` dari rencana dan waktu saja, lalu dipasang
sebagai skala dan rotasi mesh kartu di sekitar kaki. Gambar tokohnya tidak berubah, sehingga cache gambar per pose tetap
berlaku dan render tidak melambat. Pratinjau dan ekspor memanggil fungsi yang sama dengan waktu yang sama. Lebar mengikuti
kebalikan akar tinggi supaya volume badan terasa tetap. Benturan hanya menggepengkan tokoh yang dituju efek, atau semua tokoh
kalau ia subjek shot atau satu-satunya tokoh, karena guncangan kamera tidak menyebut siapa yang kena.

## Nilai kritikus dari panggilan model yang terpisah

Penyusun adegan tidak menilai hasilnya sendiri. Di make-short, penilaian sendiri rata-rata dua poin lebih tinggi daripada
kritikus baru. Kritikus menerima tersangka hasil ukur untuk dicek, bukan sebagai fakta, karena deteksi lompatan bisa salah
pada potongan yang disengaja di animasi kode. Waktu narasinya masih perkiraan rata, jadi nilai "narasi tampil di layar"
bersifat kasar.

## Periksa ulang video menghapus edit bunyi otomatisnya

Id bunyi otomatis dibuat dari jenis dan urutannya (`thud-1`, `chain-1`), dan edit disimpan per `videoAssetId:cueId`. Daftar baru dari
pemeriksaan ulang bisa memakai id yang sama untuk kejadian lain, sehingga edit lama akan pindah ke bunyi yang salah. Karena itu
`analyzeProjectVideoSounds(projectId, true)` mengembalikan id video yang diperiksa, dan panel menghapus edit milik video itu saja. Video
yang memutar suara aslinya (`ownAudioOf`) tidak ikut diperiksa ulang, karena bunyi sintetis hanya akan menumpuk di atasnya.

## Pengecilan musik memakai satu kurva untuk pratinjau dan ekspor

Dulu pratinjau mengalikan musik dengan 0,35 saat narasi terdengar, sedangkan ekspor memakai `sidechaincompress` yang kedalamannya
mengikuti keras-pelan suara. Hasil ekspor jadi tidak sama dengan yang didengar di editor. Sekarang `shared/ducking.ts` menghitung kurva
dB dari posisi narasi dan efek suasana di timeline. Pratinjau membaca nilainya per frame (`duckDbAt`), dan ekspor memakai kurva yang
sama sebagai ekspresi `volume` sesudah `adelay`, sehingga `t` sama dengan waktu timeline.

Ekspresinya ditulis sebagai jumlah perubahan kemiringan (`c*max(0,t-tk)`), bukan `if()` bersarang, supaya panjangnya sebanding dengan
jumlah titik dan tidak terlalu dalam. Proyek uji 10 menit dengan 1.200 titik tetap tepat (selisih di bawah 0,001 dB). `asetnsamples=n=240`
membuat FFmpeg menghitung volume tiap 5 ms. Dengan blok bawaan sekitar 21 ms, turunan 0,15 detik meleset sekitar 1,4 dB.

Jeda antar kalimat yang kurang dari 1 detik tetap ditahan turun, karena naik-turun di setiap jeda membuat musik terdengar memompa.
Hanya jenis suasana yang panjang (`AMBIENCE_KINDS`) yang memicu pengecilan. Efek pendek seperti whoosh atau pop tidak memicunya, sama
seperti keputusan sebelumnya bahwa efek transisi tidak boleh dianggap narator.

## Suasana Laut Masak Anime memakai aturan montase Dari alam

Suasana Laut & pantai (`seaCooking`) hanya mengganti latar, bunyi, contoh tangkapan, dan alat penyesuaian. Jumlah shot, potongan di
benturan aksi, dan aturan sambungan antar-segmen memakai fungsi yang sama dengan Dari alam (`isFastCut`, `fastCutPlanRules`), sehingga
perbaikan ritme yang pernah ditemukan di Dari alam tidak perlu ditulis dua kali.

Aturan ASMR bersama (`asmrCraft`) mengikuti pola video makanan tanpa suara di feed pendek: gerak di detik pertama, satu momen memuaskan di
setiap segmen, satu bunyi per aksi, dan pengungkapan tekstur di akhir. Bunyi ditulis di teks aksi karena Flow sering mengembalikan video
tanpa audio, dan teks aksi tetap menjadi petunjuk bagi model video yang membuat suara. Baris QUALITY menyebut kerusakan yang biasa muncul
pada video masak buatan AI (jari, alat yang berubah bentuk, potongan yang menyatu lagi), bukan menambah gaya. `PAINTED_LOOK` sengaja tidak
diubah, karena migrasi menyimpan salinan bekunya untuk klip lama.

## Suasana Dapur hujan memakai gaya sendiri, bukan PAINTED_LOOK

Frame contoh pengguna memakai garis rata, warna datar dengan satu bayangan, dan latar tajam. `PAINTED_LOOK` meminta macro, kedalaman
ruang sempit, kilap, cahaya lembut, dan grain film, yang menarik model ke tampilan render. Karena itu suasana Dapur hujan (`kitchenCooking`)
punya `KITCHEN_LOOK` sendiri yang meminta kebalikannya, dan `PAINTED_LOOK` tetap tidak diubah demi salinan beku di migrasi.

Gerak 2D buatan AI paling halus saat aksinya sedikit, utuh, dan pelan dengan kamera diam. Karena itu satu segmen berisi 2 sampai 3 shot
sekitar 3 sampai 4 detik (`cookingMaxShots` 3), bukan montase cepat, dan kedipan serta garis yang bergetar disebut di blok MOTION agar
dihindari. Gaya tetap dideskripsikan lewat tekniknya tanpa menyebut studio, sama seperti suasana lain.

## Bunyi transisi mengikuti sambungan, bukan aset video

Transisi geser dan zoom mendapat whoosh dari `shared/motionSound.ts` (celup hitam, kilat putih, dan lingkaran mendapat bass dalam,
kilat, dan pop), mulai pada awal klip berikutnya seperti aturan gambar. Whoosh dipotong sepanjang transisinya karena ia sapuan
yang menempel pada gerak, sedangkan bunyi hantaman diputar utuh karena ekornya yang membuatnya terdengar alami.
Pudar, potong langsung, dan klip terakhir tetap hening. File perpustakaan didahulukan; semua bunyi transisi bawaan disiapkan meski proyek
baru berisi satu gambar supaya perubahan transisi tidak perlu membuka ulang editor. Tidak ada permintaan AI tambahan.

Kunci edit `transition:<clipId>:<nextClipId>` menjaga perubahan volume, waktu, dan penghapusan tetap melekat pada pasangan klip.
Duplikasi proyek memetakan kedua ID. Pratinjau biasa, percobaan transisi, timeline, dan ekspor memakai daftar bunyi yang sama;
whoosh gerak video yang sudah berada di sambungan mencegah bunyi ganda. Saklar transisi hanya mematikan bunyi sambungan,
sedangkan saklar Efek suara otomatis tetap mematikan seluruh bunyi otomatis.

## Whip dan snap di Motion kartun 3D: gerak cepat lalu diam, blur 2D

Video kartun 3D referensi (55 detik, 1080×1920) jarang memakai dissolve. Pindah tempat atau topik di awal kalimat memakai sapuan
kamera cepat dengan blur. Profil beda-frame menunjukkan pola yang sama di seluruh video: sekitar 0,5 detik bergerak di kata pertama
kalimat, lalu framing diam sementara narasi berlanjut. `whip` meniru polanya: kamera menoleh keluar dengan θ = A·u² selama 0,2 detik,
lalu masuk dengan θ = A·(1−u)³ selama 0,3 detik. Kecepatan sudut di kedua sisi potongan sama (3A/T, sekitar 400°/detik), jadi mata
membacanya sebagai satu sapuan. `snap` mendorong ke framing baru dalam 0,4 detik dengan easing quartic-out.

Blur pertama kali dibuat dari 7 render 3D per frame. Pada 400°/detik, jarak antar-render sekitar 45 px, jadi yang terlihat deretan
salinan, bukan garis gerak. Sekarang frame dirender sekali, lalu `motionSmearAt` menghitung pergeseran (whip) atau perubahan skala
(snap) selama setengah frame (rana 180°). `renderAt` kemudian menumpuk salinan 2D yang berjarak sekitar 2 px. Hasilnya halus dan
render 8 detik hanya bertambah sekitar 2 detik.

Arah matahari dan penyaringan pemandangan per shot memakai kamera tanpa sapuan (`cameraAt(..., swing = false)`). Kalau tidak, sapuan
40° di awal shot ikut mengubah cahaya dan pepohonan sepanjang shot. Rencana tanpa whip atau snap memakai jalur kode yang sama dengan
sebelumnya: sapuan 0 dan tanpa blur, sehingga hasil render lama tetap identik.

## Properti kartun bergerak lewat `changes` per shot, bukan keyframe global

Video referensi kedua (torpedo, 82 detik) bertumpu pada benda, bukan kamera. Gelembung tumbuh dari kecil sampai memenuhi layar
selama kata "mengembang… selebar 18 meter", semburan air naik sementara kapal patah dan miring, dan bola api muncul besar lalu mengecil
ke ukurannya. Selama itu kamera hampir diam. `CartoonShot.changes` menyimpan perubahan ukuran, tinggi, naik-turun, dan kemiringan
satu properti dari `start` ke `end`, dengan easing `smooth`, `out`, `in`, atau `pop` (`propChangeAt` di `shared/cartoon.ts`).

Perubahan hanya berlaku di shot-nya sendiri, sama seperti aktor dan efek. Dengan begitu satu shot bisa dibaca, diuji, dan diubah waktunya
(`retimeCartoonPlan`) tanpa bergantung pada shot lain. Shot berikutnya yang perlu mempertahankan keadaan baru mengulanginya dengan nilai
from dan to yang sama. Properti biasanya digabung jadi satu mesh per material demi kecepatan. Hanya properti yang menjadi target
`changes` yang dibangun di grupnya sendiri, dengan titik putar di dasarnya, jadi rencana tanpa `changes` dirender identik dengan
sebelumnya. Target yang tidak ada di set shot dibuang, dan nilainya dibatasi (ukuran 0,05–6) agar properti yang sedang dibidik kamera
tidak pernah hilang.

## Kapal dan latar laut dibangun di kode, bukan dirakit AI

Proyek kapal zig-zag pertama dengan Motion kartun 3D menunjukkan batasnya. AI harus merakit kapal dari 7–11 kotak, semua adegan memakai
latar `seaside`, dan framing *medium* pada "kapal" sebesar puluhan meter hanya menampilkan dinding abu-abu. Video referensi memakai model
kapal lengkap dan dunia bawah laut. Sekarang kapal perang, kapal kargo, kapal selam, torpedo, periskop, pelampung, dan jangkar menjadi
`KITS` di `sets.ts` (garis air di y = 0, haluan ke +z; kapal selam dan torpedo membujur di sumbu x karena bagian hanya bisa diputar pada
sumbu z). Ada tiga latar baru: `ocean` (air menjadi tanah di y = 0), `underwater` (permukaan 22 m di atas, kabut biru dekat, tanpa langit),
dan `deck` (dek 14 m di y = 0, laut 3 m di bawahnya).

Pola cat (`pattern`) adalah tekstur di atas material toon, jadi garis tinta dan bayangan dua-nada tetap ada. Pola hanya mengenai bagian
berwarna badan, sehingga jendela, pagar, dan garis air tetap terbaca. Pola diulang 4 kali di sisi panjang, karena satu salinan yang
diregangkan sepanjang lambung 22 m hanya menampilkan satu pita.

Shot wide dan full pada kapal memakai panjang kapal (`KIND_SPAN`) dibagi rasio layar, karena layar 9:16 sempit secara horizontal.
Properti yang melayang lebih dari 3 m dibidik di tengah ketinggiannya, sehingga lambung tampak di atas dan dasar laut di bawah. Properti
dan latar lama tidak berubah, dan render rencana lama tetap identik.

## Hikmah hadis: dunia berlapis dari helper kit, bukan gaya baru di prompt saja

Animasi Hikmah awalnya hanya meminta satu benda datar di atas langit gradasi. Hasilnya setiap video terlihat seperti template yang
sama. Skill claude-animated-shorts memperlihatkan apa yang membuat video naratif terasa hidup: dunia berlapis dengan lensa lembut di
belakang, garis tinta dengan sisi bayangan ungu-biru dan tepi hangat, cahaya yang menerangi benda, kamera yang lebih sering diam lalu
meluncur, efek kecil di kata penting, dan setiap kalimat digambar secara harfiah. Menuliskan semua itu di prompt saja tidak cukup,
karena model akan menggambar bayangan dan garis dengan caranya masing-masing di setiap video. Jadi tekniknya ditulis sekali sebagai
helper di kit (`kit.cam`, `kit.view`, `kit.shape`, `kit.glow`, `kit.shaft`, `kit.sky`, `kit.fx`, `kit.grade` di `shared/hadith.ts`),
dan prompt hanya meminta model memakainya. Kodenya ditulis ulang untuk Canvas 2D; tidak ada kode, frame, atau laporan ukur dari repo
itu yang dibawa. Semua helper deterministik (`kit.rnd`, bukan `Math.random`), supaya frame yang sama selalu sama. Blur saat kamera
meluncur baru muncul di atas 20 px per frame, karena luncuran biasa yang ikut kabur membuat benda utama terlihat tidak fokus. Larangan
wajah tetap berlaku: orang biasa hanya boleh tampil tanpa wajah (dari belakang, siluet jauh, atau tangan).

Bayangan dan tepi cahaya `kit.shape` diisi dengan aturan evenodd: area penutup dikurangi bentuk yang digeser. Area penutupnya
sengaja seukuran layar (dihitung dari invers transformasi), bukan persegi raksasa: persegi 200.000 px membuat rasterizer Chromium
meleset dan garis-garis miring bocor di luar bentuk. Animasi kode juga dikodekan dengan kualitas tahap segmen, karena
klipnya dikodekan ulang saat ekspor dan gradasi malam yang gelap pecah jadi bercak pada kualitas akhir (sekitar 1,7 Mbps).

## Kritikus AI: daftar periksa per kalimat dan skala tertulis

Kritikus tidak pernah memberi 10/10 karena tiga hal. (1) Kritikus menerima waktu narasi yang dibagi rata sepanjang video, sementara
animasi dibuat mengikuti waktu kata dari Whisper; gerak yang tepat waktu terlihat terlambat dan nilai Sinkron jatuh ke 3. Sekarang
waktu kalimat yang dipakai saat membuat animasi disimpan di `meta.animation.cues`, dan video lama memakai waktu klip saat ini hanya
kalau narasi dan panjang videonya masih cocok. (2) Prompt berkata "penulis menilai karyanya dua poin terlalu tinggi", jadi model
yang memang sudah terpisah masih memotong dua poin lagi. Kalimat itu diganti skala tertulis untuk setiap tingkat nilai (ide dari
Prometheus): 10 berarti tes terpenuhi di semua frame yang dicek, dan selera kritikus yang tidak diminta tes tidak boleh memotong
nilai. (3) Satu angka 0 sampai 10 untuk sinkron adalah tebakan. Seperti DSG dan TIFA yang memecah penilaian menjadi pertanyaan
ya/tidak, setiap kalimat narasi diberi frame sendiri 0,5 detik setelah kalimat mulai, model menjawab tampil atau belum, dan nilai
Sinkron dihitung aplikasi dari jumlah yang tampil. Kalimat yang lebih dari 14 digabung berpasangan agar jumlah frame tetap sekitar 32.

Metrik ala VBench (RAFT, model estetika) butuh PyTorch dan GPU, jadi tidak dibawa ke aplikasi desktop ini. Filter `blockdetect`
ffmpeg juga dicoba untuk mendeteksi bercak kompresi, tetapi frame PNG tanpa kompresi pun bernilai sekitar 3,2 karena garis tinta
kartun terbaca sebagai tepi blok, jadi angkanya tidak bisa dipakai sebagai batas.

## Ide animasi kode: cerita ditulis per bidang, ingatan dari proyek sendiri

- **Konflik, alur, suasana, dan adegan diminta sebagai bidang terpisah**, lalu `ideaBrief` (`main/animation.ts`) yang
  menuliskannya jadi arahan. Waktu adegan dijepit ke durasi bagian dan diurutkan di kode, jadi kesalahan model tidak
  menaruh adegan di luar klip. Arahan tetap teks biasa (maks. 2000 karakter) supaya bisa diedit dan dipakai ulang oleh
  Kritikus AI; kalau terlalu panjang, catatan komposisi dibuang dulu, baru teks adegan dipendekkan.
- **"Ingatan" adalah isi proyek, bukan riwayat obrolan.** `videoMemory` mengirim narasi semua klip berurutan plus judul
  dan arahan animasi yang sedang dipakai klip lain, ke penyusun ide dan ke pembuat kode. Tidak ada memori lintas proyek
  atau percakapan yang disimpan: yang diingat selalu sama dengan yang ada di timeline, jadi menghapus atau mengganti
  animasi juga mengubah ingatannya.
- **Ide disimpan di `localStorage` renderer**, ditandai hash sumbernya (`textHash`), karena hanya kenyamanan: kalau
  hilang, tombol Rekomendasi AI membuatnya lagi.

## Gaya visual Hikmah: satu kit, aturan inti tetap, gaya hanya menukar arah seni

Gaya Hikmah (`src/shared/hikmahLooks.ts`) bukan gaya penjelasan baru di `EXPLAINER_STYLES`, karena gaya `hikmah`-lah
yang memasang kit, kartu hadis, dan font. Pilihan disimpan di `editor.hikmah.look`; kosong berarti Dunia buku cerita,
jadi proyek lama tidak berubah.

- Aturan dibagi dua: `CORE_RULES` (bukan slide, satu benda perumpamaan, dua tingkat teks, tanpa wajah dan tanpa
  menggambar Nabi/sahabat/malaikat, efek terikat kata) dipakai semua gaya, lalu `craft` milik gaya menambahkan cara
  gambar berubah dan gerak latarnya. Gaya baru tidak boleh mengulang atau melonggarkan aturan inti.
- Penyusun ide (`recommendAnimationIdeas`) dan penulis kode (`generateAnimation`) membaca gaya yang sama lewat
  `artDirection()` dan `hikmahCraftRules()`, supaya ide yang dipilih bisa digambar di gaya itu. Kunci cache ide di
  `AnimationMaker` ikut memuat gaya, tetapi hanya ditambahkan kalau gaya diisi agar ide lama tetap terbaca.
- Helper kit `board`, `stroke`, `figure`, `paper` ada di string `KIT` (`hadith.ts`) dan deterministik (pakai `rnd`,
  tanpa `Math.random`). `stroke` menghitung panjang garis dari array titik supaya animasi "tergambar" berakhir tepat
  saat `p = 1`; untuk path berupa fungsi, panjang hanya perkiraan (`len`) dan semua subpath tergambar bersamaan.
- Kolase kartun, Sketsa vintage, dan Aksi berkelanjutan berasal dari gaya explainer Bang Motion. Di sana gambarnya
  cutout hasil generate dan foto; di sini semuanya digambar kit (`paperBg`, `paper` dengan `border`, `hatch`, `pill`,
  `highlight`), karena renderer tidak punya jaringan dan kartu hadis tetap harus dipasang aplikasi. `HIKMAH_FONTS`
  ditambah Permanent Marker dan DM Serif Display; `kit.headline` menerima `colors` agar judul tetap terbaca di kertas
  terang.
- Gaya Bang Motion lain (Jurnalisme visual, Katalog putih, Panggung kartun) sengaja masuk Motion graphics, bukan
  Hikmah: jurnalisme bergantung pada bukti foto, katalog pada produk, dan panggung kartun memakai tokoh berwajah.
  `EXPLAINER_STYLE_FONTS` memuat font bawaan yang disebut arah gaya itu; jurnalisme tidak pernah memakai foto asli dan
  memberi label "ILUSTRASI".
- `figure` sengaja berkepala bulat kosong: figur garis tanpa wajah tetap memenuhi aturan tanpa wajah, sama seperti
  referensi papan kapur yang dipakai pengguna.

## Jenis ide dan kepadatan visual animasi kode

`src/shared/animationIdeas.ts` menyimpan jenis ide dan kepadatan sebagai aturan prompt berbahasa Inggris. Main hanya
menerima id, lalu mencarinya di tabel (id asing jatuh ke bawaan), jadi teks dari renderer tidak pernah masuk prompt.

- Jenis ide hanya mengarahkan `recommendAnimationIdeas`. Kepadatan juga dikirim ke `generateAnimation` dan
  **menggantikan** baris "generous negative space ... avoid decorative particles". Tanpa itu, ide Ramai tetap dirender
  kosong karena aturan dasar penulis kode melawannya.
- Ramai berarti lebih banyak gambar, bukan lebih banyak teks: batas teks gaya (misalnya dua tingkat teks Hikmah) dan
  zona caption tetap berlaku.
- Pilihan disimpan di `localStorage` (`animation-idea-options`) sebagai selera pengguna, bukan per klip, dan tidak ikut
  kunci cache ide; ide lama tetap terbaca setelah pilihan diganti.

## Satu keluarga animasi per proyek

`allowsCodeAnimation` dan `allowsCartoon` (`src/shared/videoCreative.ts`) memutuskan alat animasi mana yang tersedia:
proyek `editor.cartoon` hanya memakai Motion kartun 3D, proyek `editor.explainer` (Motion graphics, Hikmah) hanya
animasi kode, proyek cerita biasa memakai keduanya. Tombol dan menu di Storyboard, Video kreatif, dan Inspector
membaca aturan ini, dan `recommendAnimationIdeas`, `generateAnimation`, `planCartoon`, serta `generateCartoon` menolak
panggilan yang melanggarnya. Video yang sudah dibuat sebelum aturan ini tetap tersimpan sebagai versi klip.

## Render animasi kode: jepit, coba dulu, perbaiki sekali

Kode dari AI paling sering gagal karena hal kecil: radius yang sesaat negatif, `addColorStop` di luar 0–1, atau
properti dari benda yang belum ada di detik tertentu. Dulu error itu disembunyikan menjadi "Kode animasi gagal
dirender", sehingga pengguna mengulang tiga kali dengan hasil sama.

- `CANVAS_SHIMS` (`services/animationRender.ts`) membungkus `arc`, `ellipse`, `arcTo`, `roundRect`, gradien, dan
  `addColorStop` di sandbox agar nilai negatif atau tak hingga dijepit, bukan melempar error. Berlaku untuk semua
  animasi kode, termasuk Hikmah dan editorial.
- Sebelum encoder dijalankan, `__animationCheck` menggambar kode pada setiap 0,5 detik (`checkTimes`). Error menjadi
  `AnimationCodeError` berisi detik dan pesan Chromium (tanpa kode), yang aman ditampilkan dan dikirim balik ke model.
- **Gambar uji itu memakai kanvas 16x lebih kecil per sisi**, sementara kode tetap menerima `w` dan `h` asli. Jangan
  dikembalikan ke ukuran penuh. Kanvas ukuran penuh digambar oleh GPU tanpa ditunggu, jadi 70-an gambar uji dari
  bagian 35 detik hanya mengantre. Frame pertama yang sungguhan lalu harus menunggu seluruh antrean dan kena batas 8
  detik: "Kode animasi terlalu lama menggambar satu frame", padahal tidak ada frame yang lambat. Gejalanya khas:
  gagal ±8 detik setelah "Memeriksa kode animasi", hanya di 1080x1920, hanya pada bagian panjang dengan adegan
  ramai; kode yang sama lolos di ukuran kecil atau durasi 2 detik. Ditemukan lewat tes model sungguhan: klip hadis
  35,6 detik gaya Kisah perumpamaan gagal dua kali berturut-turut. Pengecualian JavaScript tidak bergantung pada
  jumlah piksel, jadi kanvas kecil menangkap error yang sama; pemeriksaannya sekarang selesai sekitar 1 detik.
- `generateAnimation` memberi model satu putaran perbaikan (`failedAttempt` + `REPAIR_RULES`). Tidak lebih dari satu,
  supaya kuota tidak habis diam-diam; kegagalan kedua dilaporkan dengan pesan error aslinya. Rencana layer (cutout)
  dibuat aplikasi sendiri, jadi tidak ikut diperbaiki AI.

## Ingatan visual antar-bagian animasi kode

Ingatan teks (`videoMemory`: narasi dan arahan bagian lain) tidak cukup: model tahu ceritanya, tetapi tidak tahu
wujud benda yang sudah digambar, sehingga ransel di bagian 1 berwarna kuning gaya kartun dan di bagian 2 sepia gaya
sketsa. `src/main/animationMemory.ts` menambahkan:

- **Frame**: tengah dan terakhir dari bagian beranimasi terdekat sebelumnya, serta frame pertama bagian sesudahnya
  (JPEG 540 px dari FFmpeg). Frame terakhir dipakai supaya pembukaan bagian ini menyambung, bukan sekadar mirip.
- **Kode**: body bagian sebelumnya (`previousSectionCode`). Model diminta memakai ulang fungsi gambar dan konstanta
  palet secara verbatim; ini lebih tepat daripada meniru dari gambar. Spesifikasi animasi baru menyimpan `body`;
  spesifikasi lama dibuka lewat `hikmahBody`/`editorialBody`. Rencana layer (cutout) tidak dikirim sebagai kode.
- `withMemoryImages`: model yang menolak gambar dicoba ulang sekali tanpa frame, karena ingatan kode dan teks tetap
  berguna. Hanya error yang menyebut gambar/vision yang memicu percobaan ulang.

## Hikmah hadis: hadis tambahan diambil dari sumber dan hanya boleh dipotong

Pengguna ingin memakai hadis yang belum ada di daftar bawaan cukup dengan mengetik nomornya ("Sahih Muslim 1914b"). Teksnya tidak
boleh ditulis model, jadi aplikasi mengunduh koleksi dari hadith-api (fawazahmed0, lewat jsDelivr), sumber yang sama dengan nomor
referensi di daftar bawaan; sunnah.com menolak permintaan otomatis. Penomoran Muslim di sunnah.com (Fuad Abdul Baqi plus huruf varian)
tersimpan di sumber itu sebagai arabicnumber "1914.02", bukan nomor urutnya sendiri; Bukhari memakai nomor yang sama.

Hanya sekitar 60% riwayat memakai tanda kutip, jadi pemisahan sanad dan matan berupa tebakan: matan setelah kurung nama perawi
terakhir dan setelah "bersabda:", atau teks Arab setelah "ﷺ" terakhir. Tebakan menghasilkan potongan sah pada 99,6% riwayat;
sisanya hanya berisi sanad dan ditampilkan utuh. Pengguna boleh memotong lebih jauh, tetapi setiap bagian (dipisah " … ") harus potongan
utuh dari teks sumber, berurutan; tanda baca, kutip, dan spasi diabaikan saat membandingkan. Pemeriksaan ini dijalankan lagi di proses
utama terhadap sumber yang diunduh, bukan dipercaya dari renderer.

Hadis tambahan disimpan di hadiths.json di folder data dan disalin utuh ke editor.hikmah.hadith proyek, sehingga proyek, salinannya,
dan semua pemeriksaan membaca kata yang sama walau hadisnya dihapus dari daftar. Ringkasan untuk penulis naskah memakai terjemahan
yang sama, bukan ringkasan buatan AI.

## Sistem kamera sinematik 3D: kosakata, bukan koordinat

Motion kartun 3D mendapat kamera sinematik untuk video penjelasan: framing `extreme` (skala), `macro` (detail kecil), `top`
(tampak atas lurus); gerak `dollyIn`, `dollyOut`, `orbit`, `track`, `crane` di samping `hold`; tampilan `cutaway`, `exploded`,
`xray`; panah gaya dan label. Semuanya tetap berupa kata dalam rencana JSON (`shared/cartoon.ts`), bukan koordinat. Koordinat
kamera dari model adalah penyebab lensa di dalam dinding atau kepala terpotong, dan alasan ini sudah berlaku sejak framing pertama.
Rencana lama tidak berubah: `move` kosong dibaca `hold` (creep pelan yang sudah ada), `view` kosong dibaca `normal`.

Pemilihan kamera berdasarkan narasi ada di `shared/cinematic.ts`. Tabel `CAMERA_RULES` mencocokkan kata pada tiap kalimat
(ukuran, bagian dalam, komponen, gaya, gerakan, posisi, bentuk, detail, kesimpulan) dengan framing, gerak, dan tampilan beserta
alasannya. Urutan tabel adalah prioritasnya. Model menerima `cameraHints` per kalimat dan wajib menulis `reason`. Di daftar shot,
pengguna bisa mengganti kamera sendiri atau menekan **Otomatis** untuk kembali ke rekomendasi (`setCartoonShotCamera`, tanpa AI).
Waktu kalimat berasal dari suara kalau ada (`caption-words`). Tanpa suara, waktunya perkiraan, dan daftar shot mengatakannya.

Kamera (`renderer/src/cartoon/camera.ts`) memperhitungkan ukuran benda dari kotaknya (`propBox`). Shot `full`/`wide` pada benda
panjang memuat lebarnya dari sudut kamera, tetapi kapal tetap memakai framing terukur yang lama. Exploded memberi ruang 1,75 kali,
dan panah mendapat ruang di samping benda. `clearLens` mendorong lensa keluar dari kotak benda dan mengangkatnya kalau salah satu dari
lima garis pandang tertutup benda lain. Near plane tetap 0,2 m karena pass lens blur dan tinta membaca near/far kamera hanya sekali
saat dibuat. Mengubahnya per frame akan menggeser depth of field, jadi jarak lensa minimum (0,6 m) yang dijaga.

Tampilan benda (`renderer/src/cartoon/cinematic.ts`) hanya untuk prop subjek yang tersusun dari bagian. Prop itu dibangun per
bagian dengan material sendiri (`addFeatured` di `sets.ts`), karena material bersama akan membawa bidang potong ke semua benda
berwarna sama. Beberapa catatan per tampilan:
- **Cutaway.** Bidang potong menghadap sudut rencana dan meluncur masuk dari sisi kamera. Kamera berdiri 35° menyamping supaya tebal
  dinding dan rongganya terbaca, dan membidik bagian `inner`. Muka dalam dicat krem seperti gambar potongan. Separuh yang hilang
  tampil sebagai kaca sinar-X (fresnel, gaya Deep Dive yang ditulis ulang). Laut menjadi tembus pandang dengan dasar biru di
  bawahnya.
- **Ink.** Pass normal tinta tidak mengenal clipping plane, jadi bagian yang dipotong pindah ke layer NOINK selama shot itu.
- **Exploded.** Cangkang di poros terangkat berurutan, bagian samping bergeser keluar, alasnya diam, dan bagian dalam hanya
  merenggang sedikit.
- **Kapal bawaan.** Kapal kini punya isi (dasar dalam, sekat, mesin), jadi penampangnya menunjukkan ruang kosong berisi udara.

Setiap properti yang disentuh tampilan diatur ulang tiap frame, sehingga frame tidak bergantung pada frame sebelumnya. Clipping dan
transparansi hanya diganti saat benar-benar berubah, karena keduanya mengganti program shader. Mengganti `transparent` juga wajib
memakai `needsUpdate`: material opaque dikompilasi dengan alpha dipaksa 1, dan tanpa itu air tidak pernah tembus pandang.

Panah gaya digambar tanpa uji kedalaman supaya panah gaya apung di bawah lambung terlihat menembus air. Panah atas mendorong dasar,
panah bawah menggantung dari titik tengah (berat), dan inward adalah tekanan dari dua sisi dan bawah. Label dan nama panah digambar
2D sesudah motion blur, dengan font `sans-serif` agar pratinjau dan ekspor sama, dan dijauhkan dari sepertiga bawah tempat caption.
Semak latar depan hanya dipasang pada shot `hold` atau `dollyOut`, karena lensa yang bergerak menyapu semak itu ke tengah frame.

## Motion kartun 3D: dunia per cerita, gaya kamera cerita, dan tata bahasa film

Semua cerita dulu terlihat di jalan Eropa yang sama, karena dua hal. Pertama, seed pemandangan hanya dari nomor set
(`i * 17 + 3`). Kedua, rumahnya adalah rumah Eropa dari modul vendor. Ada juga dua penyebab "AI slop":
- Bentuk kepala tokoh hanya dari urutan aktor, jadi wajah yang sama muncul lagi di setiap cerita.
- Model cenderung membuat semua shot medium, diam, dan bersudut 0.

Keputusannya:

- **Wilayah adalah kata di rencana**, bukan model 3D buatan model: `region`, `weather`, `dressing` per set (`shared/cartoon.ts`).
  Arsitekturnya ditulis sendiri di `renderer/src/cartoon/world.ts` (tanpa kode vendor) dari bentuk dasar dan material dua-nada
  yang sama, supaya tinta dan pencahayaannya tetap seragam. Rencana lama dibaca `european` dan tetap identik.
- **Seed per proyek dan tempat** (`variant`, diisi proses utama dari hash proyek + setting + region). Ini bukan pilihan model
  karena model tidak bisa memberi angka acak yang stabil. Tempat yang sudah dipakai disimpan di
  `animations/cartoon-world.json` dan dikirim ke model sebagai `existingPlaces`, jadi pasar di klip 1 dan klip 4 sama.
- **Wajah per tokoh** (`face`) juga dari hash proyek + id. Seed ini memperlebar rentang bentuk kepala di `headBlob`, dan cast
  lama (`face` 0) tetap memakai bentuk lamanya.
- **Gaya kamera cerita** (`STORY_PRESET_INFO` di `shared/cinematic.ts`) berupa empat langkah di sepanjang durasi video. Posisi
  klip dihitung dari durasi kumulatif (`storyProgress`). Untuk preset cerita (sedih, inspirasi, aksi, horor),
  `EMOTION_RULES` dibaca sebelum aturan penjelasan, karena "di dalam hatinya" bukan cutaway.
- **Tata bahasa film diterapkan setelah model menjawab** (`directPlan`), bukan diserahkan ke prompt. Yang dijaga: aturan 30°
  dan tidak ada tiga shot diam yang sama berturut-turut.
- **Posisi tokoh diperbaiki di pembaca rencana** (`standClear`, `faceSubject`), jadi berlaku juga untuk rencana lama tanpa
  menyusun ulang. Kotak properti (`CARTOON_PROP_BOX`) pindah ke `shared` untuk keperluan ini.
- **Kamera memilih sudut sekali per shot** (`clearTurn`): sudut terkecil (0, ±25, ±45, ±70°) yang tidak menutup wajah subjek dan
  tidak menaruh orang di dekat lensa. Garis pandang melewati konter dan bawah atap gerobak atau lapak (`SOLID`). `clearLens`
  hanya mengangkat lensa kalau garis tengah tertutup, dan paling tinggi 3 m untuk framing dekat. Sebelumnya lensa terangkat
  sampai 12 m dan memotret tutup gerobak dari atas.
- **Semak latar depan dihapus.** Semak itu meniru referensi, tetapi di frame vertikal jadi gumpalan hijau di tengah gambar.

## Pemeran sinkron dengan klip

- **Masalahnya.** Gambar klip hanya membawa lembar karakter dari `clip.characterIds`. Pemeran yang ditambah atau
  diganti namanya setelah naskah jadi tidak pernah ikut ke gambar, sampai setiap klip dicentang manual.
- **Pencocokan nama** (`shared/cast.ts`) memakai kata utuh dan tidak peka huruf besar. "Adik" cocok dengan "adik,",
  tetapi tidak dengan "adiknya". Nama di bawah 2 huruf diabaikan.
  - Yang dibaca hanya teks gambar (prompt visual, cerita, dan prompt gambar lanjutan), bukan narasi. Narasi sering
    menyebut orang yang tidak tampil di gambar.
  - Pencocokan hanya pernah menambah centang, tidak pernah melepas, jadi pilihan manual pengguna tetap dihormati.
- **Di renderer** (`store/project.ts`), centang diperbarui saat `addCharacter`, saat `updateClip` mengubah teks
  gambar, dan saat `renameCharacter`.
  - `renameCharacter` dipanggil saat kolom nama ditinggalkan (blur), dengan nama sebelum diketik. Kalau dijalankan
    per ketukan, "K", "Ka", dan seterusnya ikut mengganti teks.
- **Di main**, `castForPicture` menyatukan pemeran yang dicentang dengan pemeran yang disebut di prompt gambar yang
  sedang dibuat. Ini jaring pengaman untuk proyek lama dan data dari laptop lain.

## Motion kartun: kamera ikuti target

- `CartoonShot.follow` (`{target, mode}` atau null) dibaca oleh `readFollow`. Target wajib orang yang ada di shot;
  selain itu dianggap tidak mengikuti.
- **3D.** `followCamera` (`renderer/cartoon/camera.ts`) dipanggil paling awal di `baseCamera` dan menggantikan angle
  serta over-the-shoulder shot itu.
  - Arah tokoh diambil dari garis jalannya (`x → toX`), atau dari `facing` kalau diam. Arah ini tidak dihaluskan
    karena gerak tokoh sudah mulus, jadi kamera tidak tertinggal di belokan.
  - Mode lewat bahu memakai `overShoulder` yang sudah ada kalau ada subjek lain minimal 1,5 m dari tokoh. Kalau
    tidak, kamera melihat 6 m ke depan arah jalan.
  - Pose tetap lewat `clearLens`, kecuali di `room` yang sudah dibatasi dinding.
  - Di mode behind dan shoulder, tokoh target digambar dengan `back`.
- **Datar 2D.** Panggung selalu dilihat dari depan, jadi follow berarti kamera menggeser mengikuti tokoh (seperti
  `track`), apa pun modenya.
- **Pilihan Otomatis** di daftar shot menghapus follow, karena kamera otomatis tidak tahu niat perjalanan.
  `CartoonShotCamera.follow` yang tidak diisi berarti follow shot itu tetap.

## Motion kartun: ubah lewat chat

- **Selisih, bukan rencana baru.** Model yang diminta menulis ulang seluruh rencana ikut menggeser tokoh, posisi,
  waktu, wajah, dan shot yang tidak disebut. Jadi `editCartoon` hanya meminta `CARTOON_EDIT_SCHEMA`, berisi daftar
  ubahan dengan nilai `same` atau kosong untuk bagian yang tidak diubah.
- **Penerapan di data bersama.** `applyCartoonEdit` (`shared/cartoonEdit.ts`) menerapkan ubahan, lalu hasilnya dibaca
  ulang lewat `readCartoonPlan`. Akibatnya:
  - jenis benda yang tidak dikenal, waktu di luar shot, dan balon untuk tokoh yang tidak ada di shot dibuang;
  - set yang tidak dikenal dan nomor shot di luar rentang diabaikan;
  - jumlah ubahan yang benar-benar terpasang dikembalikan, supaya jawaban kosong ditandai "Belum", bukan "Jadi".
- **Konteks yang dikirim ke model.** Model hanya melihat `cartoonEditScene`: set, benda, dan shot dalam bentuk
  ringkas (sekitar 2,5 KB untuk 8 shot), ditambah kata narasi beserta waktunya.
- **Riwayat dan batal.**
  - Versi sebelumnya disimpan di `<draft>.history.json` (12 terakhir), dan percakapannya di `draft.edits`
    (20 terakhir).
  - "Batalkan" mengembalikan versi itu.
  - Susun ulang mengosongkan riwayat, supaya batal tidak melompat ke komposisi lama.
- **Semua klip.** "Terapkan juga ke semua klip" mengirim pesan yang sama ke tiap klip lain yang sudah disusun dan
  belum basi, satu per satu (satu permintaan model per klip).

## Motion kartun: gaya Datar 2D

- **Satu rencana, dua pelukis.** `look: 'flat'` tidak membuat format baru.
  - `flatDirection` (shared) menandai rencana dengan `style: 'flat'` dan memaksa kamera lurus dari depan (angle 0,
    roll 0, tanpa over-shoulder, pov, aerial, orbit, atau crane).
  - `makeCartoonEngine` memilih `FlatEngine` (Canvas 2D) atau `CartoonEngine` (three.js). Pratinjau Storyboard dan
    jendela ekspor memakai fungsi yang sama, jadi hasilnya tetap identik.
  - Gaya diterapkan di `getCartoonDraft`, jadi mengganti gaya proyek langsung melukis ulang adegan lama tanpa susun
    ulang.
- **Tokoh tidak digambar dua kali.** `Stage.flatItems` memberi gambar kartu `toon.ts` yang sama (wajah, kedip,
  langkah, aksi, bawaan, kerumunan) dan efeknya tanpa mesh. `FlatEngine` menyimpannya di cache per skala.
- **Latar adalah satu gambar datar di kedalaman tokoh.** Dengan tanah 3D yang menjauh, close-up hanya menyisakan
  langit, karena garis tanah jatuh keluar bingkai. Sekarang latar membesar bersama tokoh seperti zoom pada gambar 2D,
  dengan cakrawala setinggi pinggang (`HORIZON`, `WALL_FOOT`). Awan dan gunung hanya bergeser lebih lambat (parallax),
  tidak mengecil.
- **Papan tulis dan kertas memusatkan kartu.** Shot dengan backdrop `board` atau `paper` yang punya kartu non-balon
  memakai kamera lebar di tengah panggung, jadi tokoh berdiri kecil di sisinya dan tidak tertutup grafik.
- **Kartu ada di data bersama** (`shared/cartoonCards.ts`).
  - Dibaca dan dibatasi seperti chat: maksimal 4 per shot, waktu dijepit ke shot, balon wajib punya pembicara yang
    ada di shot, dan ikut di-retime.
  - Kartu digambar sesudah callout oleh kedua mesin, dan dijaga tetap di atas sepertiga bawah layar (area caption).
  - Skema kartu dan backdrop hanya dikirim ke model untuk gaya datar (`CARTOON_FLAT_PLAN_SCHEMA`), supaya gaya 3D
    tetap memakai skema yang sudah disetel.
- **Hidup seperti kartun panggung** (bang-motion `references/kartun-panggung.md`, MIT).
  - Dekorasi set (`dressing`) dan cuaca dilukis di gambar datar. Ditambah burung, debu di berkas cahaya, dan daun
    yang bergoyang, supaya panggung tidak terasa seperti gambar diam.
  - Glide antar-tempat memakai geser singkat dengan angka dari skill itu: keluar `-d*q^2` 0,28 dtk, masuk
    `+d*(1-q)^3` 0,42 dtk, d sekitar 5% lebar, blur tipis.
  - Frame tanpa geser tetap digambar di bawah salinan yang bergeser, supaya tepi layar tidak hitam.
- **Benda datar terbatas.** Hanya jenis di `CARTOON_FLAT_PROPS` yang dilukis. Benda 3D khusus (kapal detail,
  bagian custom) tidak tampil di gaya datar.

## Saran AI: ide, sudut pandang hadis, serta pemeran & tempat

- **Ide selalu baru.** Kalau diminta "ide" dua kali, model cenderung mengembalikan topik terkenal yang sama.
  - Tiap permintaan membawa tiga *lens* acak dari daftar per jenis di `shared/ideas.ts`.
  - Tiap permintaan juga membawa daftar `avoid` berisi judul yang sudah tampil. `readIdeas` membuang judul yang tetap
    terulang.
  - Ide yang sudah diklik masuk ke kotak ide. Karena itu "Minta saran lain" memakai tema yang diketik pengguna
    sendiri, bukan ide yang baru diklik.
- **Hadis tetap milik aplikasi.** Untuk Hikmah, model hanya menerima `title`, `theme`, `summary`, dan `anchor`, lalu
  menulis sudut pandang penonton. Model tidak menerima teks Arab atau terjemahan untuk ditulis ulang. Aturannya juga
  melarang mengutip, memparafrasekan, atau mengarang hadis, serta menampilkan nabi, sahabat, atau malaikat.
- **Saran pemeran & tempat.**
  - Saran tidak langsung disimpan. Hasilnya lewat `replaceWith` yang meminta konfirmasi bila panel sudah berisi.
  - Model menjawab kumis dan jenggot dengan ya/tidak. Warnanya diambil dari rambut, sama seperti pilihan manual.
  - `readSuggestedRoster` membaca hasil model dengan pembatas yang sama dengan file impor.
- **Isi tempat** (`roster.notes`) dikirim ke perencana sebagai `userPlaces[].around`. Perencana diminta menata props
  sesuai catatan itu. Hasilnya tetap lewat `readCartoonPlan`, jadi catatan apa pun tidak bisa membuat benda di luar
  daftar props.

## Motion kartun 3D: wajah tenang dan rekan kerja di latar (gaya Keseharian)

**Kenapa:** model cenderung berakting berlebihan kalau diminta memberi ekspresi. Wajah `neutral` bawaan sumber juga
berkelopak berat, jadi terlihat cemberut di kepala bulat. Short referensi justru hidup dari wajah tenang dan kantor
yang ramai di belakang tokoh utama.

**Keputusan:**
- **Empat ekspresi baru** di `vendor/toon.ts` dan `CARTOON_EXPRESSIONS`: `calm`, `oh`, `worried`, `tired`.
- **`everydayDirection` di `shared/cartoon.ts`** dijalankan main setelah model menjawab, dan juga saat draf dibaca
  (`getCartoonDraft`). Pratinjau, render, dan kritikus jadi melihat rencana yang sama, dan draf lama ikut berubah.
  Pass ini idempoten.
  - `neutral` diganti `calm`.
  - Tiap tokoh boleh memakai satu wajah besar per adegan (`STRONG_FACES`). Wajah besar berikutnya diredam.
  - Shot di tempat kerja yang belum punya kerumunan diberi dua kerumunan di belakang subjek (dihitung dari `angle`
    kamera), dijepit di dalam ruangan.
- **Kerumunan `walk` pada tokoh bulat** benar-benar lewat melintang di depan kamera, bolak-balik, dan berpindah posisi
  jauh di luar bingkai. Langkahnya tidak dibunyikan.

## Motion kartun 3D: kritikus menutup putaran perbaikan

**Kenapa:** kritikus sudah bekerja, tetapi hasilnya berhenti sebagai catatan. Pengguna harus memindahkannya ke arahan,
lalu menyusun ulang, merender, dan menilai sendiri. Penyusun juga tidak tahu rubrik kritikus dan tidak melihat versi
sebelumnya, jadi susun ulang sering mengulang dari nol dan kehilangan shot yang sudah bagus.

**Keputusan:**
- **Penyusun mendapat rubrik kritikus** (`CRITIC_AWARE` di `main/cartoon.ts`, dibangun dari `CRITIC_RUBRICS.cartoon`).
  Satu sumber untuk penyusun dan penilai, ditambah dua aturan: wajah tidak tertutup dan subjek tetap di bingkai.
- **Revisi melihat percobaan sebelumnya.** Arahan yang memuat `CRITIC_HEADING` membuat `planCartoon` membaca rencana yang
  benar-benar dirender (dari file `.animation.json` di samping video) dan kritiknya (`critiqueForPlanner`, hanya bagian
  yang kehilangan poin). Keduanya dikirim sebagai `previousAttempt`.
- **`refineCartoon` adalah putaran susun, render, nilai,** maksimal `CARTOON_REFINE_ROUNDS` (3).
  - Putaran berhenti begitu lulus.
  - Render memakai job biasa, jadi tombol Batalkan tetap menghentikannya.
  - Kemajuan dikirim sebagai event `cartoonRefine`.
  - Yang dipasang adalah versi terbaik (lulus dulu, lalu nilai rata-rata tertinggi), bukan yang terakhir, karena revisi
    bisa lebih buruk.
- **Kritikus tetap model terpisah** dan tidak melihat rencana sebagai instruksi, jadi nilainya tetap jujur. Putaran
  hanya memakai catatannya sebagai arahan.

## Motion kartun 3D: pemeran & tempat dari pengguna

**Kenapa:** pengguna ingin menentukan sendiri tokoh dan ruangannya, misalnya kantor, ruang bos, dan kamar kos. Setelah itu
AI tinggal menyusun adegan sesuai narasi.

**Keputusan:**
- **Disimpan per proyek** di `editor.cartoon.roster` (`CartoonRoster` di `shared/cartoon.ts`).
  - Isinya tempat yang boleh dipakai dan tokoh. Tokoh berupa `CartoonCharacter` ditambah `role`.
  - Semua sumber dibaca lewat `readCartoonRoster`, dengan batas yang sama seperti rencana adegan: proyek, pustaka, dan
    file impor.
- **Panel menyimpan draf mentah,** termasuk tokoh yang belum bernama, supaya mengetik tidak menghapus kartu. Saat
  menyusun adegan, main hanya memakai tokoh yang bernama.
- **Tokoh rancangan pengguna menang:**
  - Di `planCartoon`, tokoh pengguna ditaruh di depan `existingCharacters` dan menimpa versi tersimpan dengan id yang sama.
  - Wajahnya diberi seed dari proyek.
  - Model mendapat `userPeople` (id, nama, peran) dan aturan untuk memerankan mereka sesuai peran.
- **Tempat dibatasi dua kali.** Model diberi `placeRule`. Set yang tetap ditaruh di luar pilihan dipindah ke tempat
  pertama yang dipilih sebelum `placeSets`, jadi render tidak pernah keluar dari pilihan pengguna.
- **Pustaka ada di pengaturan aplikasi** (`cartoonRosters`), terpisah dari preset channel.
  - Preset channel membawa `editor` ke proyek baru.
  - `createProject` menimpa `cartoon` dengan format yang dipilih, jadi roster di preset channel akan hilang atau malah
    mengubah format proyek.
- **File impor punya penanda** `kind: 'bang-story-cartoon-roster'`. File di atas 512 KB ditolak sebelum dibaca.
- **Bawaan tetap (`carry`) diisi oleh main, bukan renderer.** Setelah rencana dibaca, aktor yang tangannya `none`
  diberi bawaan tokohnya. Draf yang tersimpan sudah memuat bawaan itu, sehingga pratinjau, ekspor, dan suara membaca data
  yang sama. Model juga diberi tahu lewat `alwaysCarries`, jadi tetap bisa memilih barang lain di shot tertentu.
- **Model kacamata dan kumis** ada di `glassesStyle` dan `moustacheStyle` pemeran.
  - `round` dan `thick` adalah gambar lama, sehingga pemeran lama tidak berubah.
  - Model juga bisa memilihnya karena keduanya ada di skema pemeran.
- **Tempat baru** ada di `cartoon/office.ts` dengan cara yang sama seperti kantor:
  - `bossroom`, `pantry`, dan `bedroom` masuk `CARTOON_INDOOR`.
  - `parking` di luar ruangan, dengan langit dan muka gedung bercat, tanpa bukit dan pemandangan wilayah.
  - Meja dan kursi bos hanya dibuang kalau menutupi garis tengah kamera, karena bos memang duduk di belakangnya.
- **Langit-langit memakai `MeshBasic`.** Matahari datang dari atas, jadi langit-langit yang diberi cahaya menghadap ke
  arah lain dan jadi hitam. Bidangnya juga diperpanjang melewati dinding keempat untuk kamera lebar di luar ruangan.

## Motion kartun 3D: gaya Keseharian (kepala bulat, baju per peran, kantor, tag)

**Kenapa:** pengguna ingin video seperti short tentang kehidupan kantor. Tokohnya berkepala bulat putih dengan baju yang
jelas menunjukkan peran (satpam, bos, anak magang), kejadiannya di kantor, dan gaji tergantung di atas kepala. Semuanya
digambar dengan kode sendiri, tanpa menyalin aset video referensi.

**Keputusan:**
- **Gaya tokoh disimpan per proyek** di `editor.cartoon.look = 'daily'`. Main mengisi `skin` putih dan `figure: 'round'`
  pada pemeran setelah AI menjawab, sama seperti gaya klasik. Model tidak pernah memilih bentuk badan.
- **`figure: 'round'`** di `vendor/toon.ts` memakai kepala hampir lingkaran (`roundHead`), proporsi `roundBuild`, kaki lidi,
  dan lengan berwarna baju. Wajah sedikit diturunkan dan dikecilkan, ditambah pipi merah, keringat, dan air mata. Gambar
  tokoh biasa tidak berubah.
- **Baju adalah data:**
  - `outfit`, `cloth`, `clothColor`, dan `lanyard` ada di pemeran.
  - `outfit` per aktor per shot (`'same'` = tetap) untuk ganti baju.
  - Detail baju digambar di dalam klip torso (`outfitDetails`, `clothPrint`), lalu diberi bayangan yang sama dengan kainnya.
- **Tempat kantor** ada di `cartoon/office.ts`.
  - Kotak dinding di sekitar titik asal. Dinding yang menghalangi garis tengah kamera dibuang, seperti dinding keempat di set film.
  - Papan, jendela kota, dan layar memakai panel `MeshBasic`, supaya tulisan dan langit tidak menjadi abu-abu.
  - Setting indoor tidak memakai bukit dan pemandangan wilayah (`CARTOON_INDOOR`).
- **Tag emas digambar di lapisan callout** (`cinematic.ts`), bukan sebagai mesh.
  - Tag dipasang di titik puncak kepala dan diskalakan dari proyeksi 0,22 m, sehingga mengecil sesuai jarak, tetapi tetap tajam.
  - `shotTags` membawa tag seseorang ke shot berikutnya selama orangnya masih ada. Model cukup menulis tag sekali, dan gaji
    tidak hilang di tengah cerita.
  - Close-up dan medium pada tokoh bulat mengangkat bidikan agar tag muat (`camera.ts`).
- **Suara tetap diturunkan dari rencana** (`cartoonSoundCues`): tag berbunyi `pop`, dan tawa berbunyi `laugh` dari
  pustaka. Efek suara jadi selalu jatuh di frame kejadiannya.

## Hikmah hadis: teknik 2D per gaya di kit, dari skill animate (MIT)

Audit render asli pengguna menunjukkan masalah yang sama di semua gaya: gambar utama hanya sekitar 20% tinggi layar di tengah papan atau
langit kosong, dan medium-nya (kapur, kertas, arsiran) tidak terlihat di layar HP. Aturan dasar sekarang meminta adegan mengisi keempat
tepi layar, benda utama minimal 40% lebar layar, satu close-up ekstrem per bagian, dan sesuatu yang baru setiap 2 sampai 4 detik.

Tekniknya diambil dari skill animate oleh cth9191 (MIT, resources/licenses/animate-LICENSE.txt), yang membuat video Canvas 2D satu file
dalam beberapa gaya. Kodenya ditulis ulang untuk kit: tidak ada skrip, gambar contoh, atau berkas lain dari repo itu yang dijalankan atau
dibundel. Yang diambil:
- Garis dari array titik di-resample, digeser sepanjang normalnya oleh dua sinus yang diacak ulang 12 kali per detik (`kit.boil`), lalu
  ditulis secara geometris sehingga ujung pena diketahui. Bentuk garis diikat ke kuncinya, hanya getarannya yang berubah.
- Kapur memakai lintasan kedua yang sengaja tidak sama dengan yang pertama, dan celah kapurnya dicat dengan warna papan. Cara lama
  (`destination-out`) ikut melubangi papan.
- Neon memakai tiga goresan lebar bertumpuk dengan `lighter`, bukan `shadowBlur` per goresan yang mahal.
- Tekstur papan, serat kertas, bintik, dan butiran film dibuat sekali sebagai kanvas kecil di `globalThis` lalu dipakai sebagai pattern.
  Ini perlu karena kit dijalankan ulang setiap frame. Hasilnya tetap deterministik karena semua dibuat dengan `rnd`.
- Arsiran vintage dipatah menjadi garis putus, dibuang atau dipertahankan menurut fungsi kepadatan dari arah cahaya, dan disilangkan
  hanya di bagian gelap; semuanya satu `stroke()`.
- Transisi `kit.iris` membuka gambar berikutnya lewat jendela berbentuk benda yang membesar dalam skala log, sebagai ganti fade layar
  penuh yang sudah dilarang aturan dasar.

Semua helper sekarang mengalikan `globalAlpha`, tidak menimpanya. Sebelumnya aturan "hapus jadi bayangan 15%" dan "redupkan jadi 20%"
tidak pernah berjalan, karena helper memasang alpha-nya sendiri. Gaya dunia buku cerita dirender ulang dari kode pengguna dan hasilnya
sama seperti sebelumnya. Teknik yang mahal (pass cetak riso per piksel, `getImageData`, stipple per bentuk) tidak dibawa.

### Format stereo ditegaskan setelah normalisasi audio ekspor

Campuran narasi dan efek dari WAV float bisa gagal pada FFmpeg bawaan macOS saat normalisasi aktif:
`Cannot select channel layout` di antara `aresample` dan `apad`. Input sintetis langsung (`lavfi`) tidak
mereproduksinya; file WAV float sungguhan mereproduksi error yang sama. Rantai akhir sekarang menetapkan
`aformat=sample_fmts=fltp:channel_layouts=stereo` setelah resample ke 48 kHz, sebelum padding dan trim.
Normalisasi, volume, fade, dan waktu audio tetap memakai aturan sebelumnya. `check-audio-mix.cjs` menguji
AAC dengan narasi, efek, campuran, dan tanpa suara, masing-masing dengan normalisasi aktif/nonaktif.

### Real-ESRGAN memakai paket sistem dan satu antrean GPU

Pemasang lama selalu mengunduh ZIP Windows, memanggil `tar.exe`, dan mencari `.exe`, termasuk di macOS.
Sekarang macOS Intel/Apple Silicon memakai paket universal resmi 20220424 (±52 MB), SHA-256 tersendiri,
`/usr/bin/tar`, dan izin executable 0755. Windows x64 tetap memakai paket/checksum sebelumnya (±45 MB);
sistem lain ditandai belum didukung. Ekstraksi dilakukan di folder sementara dan semua pasangan bin/param
model diperiksa sebelum program dipasang. Arsip parsial Mac memakai nama terpisah dari Windows.

Unduh gambar dan ekspor berbagi satu antrean GPU. Di Mac, tile 128 dan worker `1:1:1` membatasi kebutuhan
memori, termasuk M1 8 GB. Ilustrasi tetap memakai animevideov3 dengan skala terkecil yang cukup (mulai 2×),
foto memakai x4plus. Cache PNG baru diterbitkan setelah proses selesai, supaya pembatalan tidak meninggalkan
gambar separuh jadi yang dianggap siap. Ekspor tetap membuka 1080p, dengan pertajam gambar mati secara bawaan;
pengguna mengaktifkannya saat dibutuhkan. Gambar asli dan aturan framing/waktu tetap dipakai seperti sebelumnya.

### Akting kartun mengikuti peran, aksi bertahap dan jarak langkah

Analisis video kantor pengguna (169,66 detik, 339 sampel visual serta OCR lokal) ada di
`docs/research/office-cartoon-reference.md`. Referensi memperlihatkan figur bergaya 2,5D, wajah sederhana,
peran yang berbeda dan kegiatan kantor pendukung. Narasi menentukan kejadian dan suasana; renderer
menangani detail gerak. Model sekarang mendapat kontrak pembicara/pendengar/ekstra, target perhatian,
urutan tindakan dan pilihan `activity` per shot (`auto`, `busy`, `quiet`, `empty`).

- `CartoonActor.actions` opsional menyimpan aksi berurutan dalam satu shot. Validator membatasi waktu,
  menghapus overlap/target tidak valid, dan retime ikut mengubah semua batas aksi. Draf lama tetap terbaca.
- `cartoonPerformance.ts` menjadi sumber posisi, mode, gestur dan langkah untuk karakter, kamera dan
  bunyi. Fase kaki berasal dari jarak, dengan percepatan/perlambatan pendek; aksi diam menghentikan jalan.
  Bunyi langkah memakai kontak kaki dari fungsi yang sama. Jam palu/gergaji mengikuti segmen aksinya.
- `talk` membuka mulut hanya selama giliran bicara; `listen` menatap target, `nod`/`shake` memberi gerak
  kepala kecil, `type` memakai pose duduk dan gerak tangan. Ini bukan lip-sync fonem atau rig 3D penuh.
- Waktu kata asli dikirim ke penyusun dan dapat merapikan selisih kecil (maksimal 0,12 dtk). Kata
  caption yang masih perkiraan tidak diperlakukan sebagai timing terukur.
- `cartoonBackground.ts` membatasi jalur ekstra ke ruangan/properti dan memakai data kubikel/kursi
  bersama dengan pembangun set. Pejalan berhenti/berbalik tanpa wrap menembus tembok. Ekstra yang
  menutup tokoh utama atau tidak memiliki tempat aman dapat tidak digambar. Rapat tenang dan kantor
  kosong tidak memperoleh arus pejalan otomatis; ruang privat tetap privat.
- `full`/`wide` kini juga memusatkan grup ketika subjeknya tokoh bernama. Sebelumnya lebar grup sudah
  dihitung tetapi kamera tetap membidik anggota di tepi, sehingga lawan bicara dapat keluar bingkai.

Rencana uji memakai cerita/karakter asli dan model tiruan; GPU, pratinjau dan FFmpeg diuji sungguhan.
Tidak ada aset atau layar produk dari video referensi yang dimasukkan ke aplikasi.

### Chat bertahap dan referensi gambar Motion kartun

- `CartoonShot.chat` opsional memakai pesan dengan `sender`, `text`, `side`, `typingAt` dan `at`, waktu
  awal/akhir, posisi kiri/kanan/tengah dan tampilan ponsel/panel. `cartoonChat.ts` memvalidasi maksimal
  12 pesan, membatasi waktunya ke shot, menjaga urutan dan menghitung pesan yang terlihat dari waktu
  absolut. Retime narasi mengubah typing, kedatangan pesan dan masa tampil bersama-sama.
- `cartoonChatLayout` menjaga area caption bawah dan posisi untuk landscape/portrait. Overlay Canvas
  digambar sesudah callout dan smear oleh `CartoonEngine` yang sama untuk pratinjau dan render video.
  Pesan lama terpotong/tergeser ke atas ketika riwayat penuh; tidak ada state ketikan yang tertinggal
  setelah seek mundur. Chat ini ilustrasi cerita, bukan koneksi ke akun WhatsApp.
- `editor.cartoon.references` menyimpan maksimal enam referensi gambar per proyek dengan ID aset,
  ID klip, ID gambar lanjutan (atau null) dan catatan. Tidak ada kolom klip/migrasi baru. Duplikasi
  proyek memetakan ulang ID aset dan klip; ID gambar lanjutan tetap seperti aturan `ClipShot` lama.
- Pemilih baru hanya menerima PNG/JPG hingga 10 MB/12.000 piksel per sisi. Main memeriksa seluruh
  pilihan sebelum menerbitkan aset, mengecilkannya hingga sisi 1.024 dan menulis JPEG terbatas di
  `references/cartoon`. Gambar tidak mengganti media klip. Hapus pilihan hanya melepas referensinya.
- Penyusun mendapat byte gambar yang benar-benar dimiliki proyek serta catatannya, bukan hanya nama
  file. Pembaca menolak aset lintas proyek, jalur luar folder, JPEG palsu dan file terlalu besar.
  Referensi diperlakukan sebagai bukti visual; isi pesan, identitas dan fakta tidak disalin otomatis.
- Draf menyimpan fingerprint pilihan/catatan. Setelah referensi berubah, susun ulang diperlukan;
  render yang sedang berjalan juga menolak memasang hasil jika referensinya berubah.
- Contoh arahan Chat kantor, Kapal perang dan Rapat kantor bisa ditambahkan ke arahan pengguna.
  Kapal perang, kapal kargo dan kapal selam sudah punya bentuk bawaan berbeda; referensi membantu AI
  memilih bentuk/komponen khusus. Foto bukan impor mesh 3D atau jaminan replika sebuah kelas kapal.

Riset, sumber contoh dan panduan pemakaian: `docs/research/chat-and-object-reference.md`.

### Tugboat khusus, lambung kapal berpenampang dan identitas antarklip

Masalah yang terlihat pada video pengguna: kapal tunda digambar sebagai perahu/balok generik,
kapal kontainer memakai kotak dan bola di haluan, dan benda panjang untuk tali terlihat seperti
papan kaku. Sekarang `tugboat` menjadi prop tersendiri. Tidak membutuhkan foto atau unduhan mesh.

- `cartoonVessels.ts` menyimpan bentuk, dimensi, detail dan kontrak desain kapal. Tugboat punya
  kabin depan berjendela, ban bumper, winch dan dek kerja belakang. Kapal kontainer punya haluan
  meruncing, anjungan buritan, pagar dek, alur dan pintu kontainer. Ini model bergaya kartun sendiri,
  bukan replika kelas/produk tertentu. Sumber bentuk umum: halaman resmi Damen ASD Tug 2111,
  https://www.damen.com/vessels/tugs/asd-tugs/asd-tug-2111.
- Lambung berupa loft penampang tertutup, dengan band atas/bawah berpotongan tepat di y=0.
  Tidak ada bola di ujung kapal kontainer. Bentuk internal renderer (`vesselHull`, `ring`) tidak
  menjadi primitif baru yang harus disusun LLM. Batch biasa dan bagian cutaway memakai mesh sama.
  Interior tetap tersedia untuk x-ray/cutaway/exploded. Efek kaca hanya pada selubung lambung kapal
  detail, supaya ratusan rusuk kontainer tidak menumpuk menjadi bidang putih; cache kaca memakai
  kunci set+prop. Model kapal perang/selam lama dipertahankan. Kabut untuk subjek kapal detail
  mengikuti jarak kamera agar framing lebar tidak memudarkan warna identitasnya.
- Dimensi, posisi kapal, kamera dan fitting bersumber dari data bersama. Tampilan full/wide pada
  tugboat/kargo menghitung ujung dekat yang membesar karena perspektif, bukan tinggi badan saja.
  Wide dengan tali juga memusatkan dan memuat kapal yang terhubung; kamera hold dibatasi mendekat
  6% supaya kapal tetap utuh. Kamera yang menyorot kapal tidak beralih memusatkan grup orang.
- `vesselId` dan seed desain disimpan pada prop JSON. `animations/vessels.json` menyimpan desain
  per proyek: jenis, warna lambung, skala, pola dan seed warna kontainer. Model menerima
  `existingVessels`; main menegaskan lagi desain yang sudah dikenal sesudah jawaban datang.
  Pembacaan ulang katalog pada tahap ini mencegah dua penyusunan klip serentak saling menimpa desain.
  ID prop/posisi/yaw bebas berubah; desain kapal yang sama tetap. Kapal lain dapat memakai ID lain.
  Tanpa ID pada draf lama berarti kapal berulang dari jenis itu. Salinan proyek membawa file desain.
- `CartoonShot.tows` opsional menyimpan sambungan dari tugboat ke kapal yang ada di set, waktu,
  pilihan fitting dan kelonggaran. Validator membuang target hilang, sambungan ke diri sendiri dan
  waktu kosong. Retime mengubah waktunya. Auto memilih fitting terdekat pada awal sambungan lalu
  mempertahankannya, supaya tali tidak melompat ke fitting lain saat bergerak.
- `cartoonTow.ts` memakai `propChangeAt` untuk mentransformasi fitting termasuk yaw, skala, lift,
  perubahan tinggi dan tilt. Tali melengkung mengikuti dua ujung itu; geometri GPU dipakai ulang.
  Ini ilustrasi hubungan gerak, bukan simulasi tegangan/kekuatan tali atau prosedur operasi kapal.
- Video yang sudah jadi tetap menyimpan piksel lama. Model baru dipakai pada render berikutnya;
  draf yang memilih custom/boat untuk tugboat perlu disusun ulang agar memilih jenis baru.

Uji memeriksa manifold/winding/UV lambung, semua detail dalam box bersama, desain yang tetap pada
jawaban AI tiruan dua klip, fitting/retime/seek, framing dua kapal pada banyak sudut dan rasio layar.
Dev harness merender tugboat, kapal kontainer, towing dan cutaway, lalu memeriksa UI, seek piksel
identik, ekspor MP4 dan ekspor demo biasa. Semua data sementara; tidak memakai API berbayar.

## Referensi audio: Gemini yang mendengar, aplikasi yang mengukur

Analisis audio butuh model yang menerima audio. Dari penyedia di aplikasi ini hanya Gemini yang bisa, jadi `audioReference.ts` selalu
memanggil Gemini langsung (kunci cerita, atau kunci TTS bila hanya itu yang ada), bukan model aktif. Audio dikirim sebagai MP3 mono
22 kHz 48 kbps, maksimal 3 menit pertama (sekitar 1 MB), karena itu cukup untuk mendengar vokal, musik, dan efek. Loudness tidak
diminta ke model: ffmpeg `ebur128` mengukurnya (LUFS, LRA, true peak), lalu angka itu diberikan ke model sebagai fakta untuk menilai
mixing. File referensi hanya dibaca, tidak disalin ke proyek.

Laporan sound designer tidak berguna kalau tidak bisa dipakai, jadi model juga memetakan apa yang ia dengar ke pengaturan yang memang ada:
gaya baca (natural, mendongeng, bersemangat, atau "reference" dengan arahan TTS yang ditulis dari suara referensi), kecepatan, efek
suara narator, suasana musik gratis, volume musik, ducking, kepadatan efek suara, dan prompt Suno. Semua nilai dibatasi ke pilihan yang
valid sebelum disimpan, dan tidak ada yang berubah sampai pengguna menekan Terapkan. `audioReference` ikut disalin ke preset channel dan
Shorts karena `voiceStyle: "reference"` membaca arahannya dari sana; tanpa itu gaya baca kembali ke Natural.

Panggilan dengar tidak memakai percobaan ulang bawaan SDK. Dengan cara itu, server yang sibuk atau model yang berpikir lama menyembunyikan
semua percobaan di balik satu tunggu lima menit lalu gagal tanpa keterangan. Sekarang tiap percobaan dibatasi 100 detik (maksimal empat
kali, jeda 3 detik saat timeout atau 5xx), model diminta `thinkingLevel: LOW` (dibuang kalau ditolak), skema JSON diganti skema-di-prompt
kalau ditolak, dan kunci cerita yang ditolak atau habis kuotanya diganti kunci suara. Kalau semua gagal, pesan error menyebut tiap
percobaan. Jalur ini diuji dengan server tiruan lewat `STUDIO_GEMINI_URL` dan `STUDIO_LISTEN_MS`.

Model yang baru rilis sering penuh (503 "high demand", 504 "deadline expired") karena kapasitas Google dihitung per model. Setelah dua
percobaan dengan jeda bertambah (2 lalu 6 detik, sesuai saran backoff Google), aplikasi membaca daftar model untuk kunci itu dan mencoba
sampai tiga model Flash lain yang bisa mendengar audio. Flash biasa didahulukan sebelum Flash-Lite, lalu versi terbaru lebih dulu.
Model TTS, image, dan pro dilewati. Model yang akhirnya menjawab disimpan di hasil analisis dan ditampilkan di panel.

## Roblox Story: gameplay sebagai track proyek, bukan gambar klip

Rekaman gameplay satu file panjang yang harus terus berjalan melewati sambungan klip. Kalau dipasang sebagai video tiap klip, setiap klip
mulai dari detik yang ditentukan sendiri dan gampang meloncat. Karena itu rekaman disimpan sebagai track proyek di `editor.gameplay.background`
(seperti musik). Detik rekaman untuk detik timeline mana pun dihitung satu fungsi, `gameplaySourceSec` di `shared/gameplay.ts`: titik mulai
ditambah waktu timeline, diulang di akhir rekaman. Pratinjau memakai satu `<video>` di bawah klip, dan klip tanpa gambar dibiarkan
tembus pandang. Ekspor merender segmen tiap klip dari rekaman itu (`-stream_loop -1 -ss`), jadi pipeline segmen, transisi, overlay, dan
caption tidak berubah. Transisi di antara dua potongan rekaman yang bersambung tidak terlihat karena isinya sama.

Suara game dicampur seperti musik: diulang dari detik yang sama dengan gambarnya, dan turun dengan kurva ducking yang sama dengan musik
di pratinjau maupun ekspor. File yang tidak bisa diputar Chromium (MKV bawaan OBS, WMV, H.265) diubah sekali ke H.264 MP4 saat dipilih,
supaya pratinjau dan ekspor membaca file yang sama. Gambar per kalimat di tengah layar (P2) akan memakai overlay gambar yang sudah ada.

## Gambar per kalimat: menempel ke kata, bukan ke detik

Gambar yang diselipkan ke sebuah kalimat menyimpan `cue: { clipId, word }`, yaitu indeks kata pertama kalimat itu di kata caption klip.
Waktu mulainya dihitung ulang dari kata tersebut setiap kali dibaca (`resolveOverlayCues` di `shared/overlays.ts`), dan durasinya
dipertahankan. Kalau narasi direkam ulang atau temponya berubah, gambar tetap jatuh di kalimatnya. Pratinjau (`useOverlays`) dan ekspor
memakai kata yang sama dengan caption, jadi keduanya selaras. Menggeser atau memotong gambar di timeline melepas `cue`-nya, karena
pengguna sengaja memilih waktu sendiri.

Setiap gambar punya efek muncul dan hilang (`fx`: naik, turun, geser dari kiri, geser dari kanan, pudar, atau tanpa efek), masing-masing
0,3 detik: gambar bergeser ke tempatnya sambil memudar masuk, lalu keluar ke sisi seberangnya sambil memudar. Kurvanya satu, `overlayMotion`
di `shared/overlays.ts` untuk pratinjau dan `overlayMotionExprs` (ekspresi x/y overlay plus `fade` alpha) untuk ekspor. Gambar baru di panel
Kalimat mendapat efek bergiliran (`nextOverlayFx`) supaya pergantian gambar tidak selalu sama; gambar `pop` lama tanpa `fx` dianggap "naik".
Animasi skala tidak dipakai, karena filter overlay FFmpeg tidak menerima ukuran input yang berubah tiap frame. Di ekspor, gambar ber-efek
di-loop sebagai stream supaya `fade` alpha bisa berjalan.

Overlay juga bisa berupa video (`assets:pickOverlayVideo`, disalin atau dikonversi lewat `adoptVideo`). Tipenya tetap `ImageOverlay`; yang
membedakan hanya `kind` asetnya. Video mulai dari detik 0 saat overlay muncul dan diulang selama tampil (`overlayVideoSec`); di ekspor itu
`-stream_loop -1` dengan `setpts` yang digeser ke waktu mulai overlay.

Suara video overlay masuk lewat track efek suara, bukan lewat elemen `<video>` atau input video ekspor. Saat video dipilih
(`importOverlayVideo` di `main/gameplay.ts`), suaranya diekstrak jadi aset audio WAV ber-`meta.ownAudioOf` (path videonya) dan
`meta.overlayAudio`. `overlayVideoSounds` di `shared/motionSound.ts` lalu membuat satu efek per putaran video (mulai saat overlay muncul,
diulang tiap `durationMs` video, dipotong saat overlay hilang, fade 15/40 ms supaya sambungan dan potongannya bersih). Karena daftar efek
itu dibaca pratinjau dan ekspor, keduanya terdengar sama. Volume bawaannya -6 dB (`OVERLAY_VIDEO_DB`) supaya tetap di bawah narator;
`volumeDb` dan `muted` di overlay mengubahnya. Sakelar "bunyi gerak" (`motionSound.off`) tidak mematikannya, karena ini suara videonya
sendiri. Di daftar lisensi audio, suara ini muncul sebagai "Suara video impor" dan perlu catatan sumber.

Perpustakaan meme juga menyimpan video (MP4, WebM, MOV, M4V, hingga 200 MB). Cuplikan frame-nya disimpan di `memes/thumbs/`, folder
terpisah supaya tidak terbaca sebagai meme. Memakai meme video menjalankan `importOverlayVideo`, jadi suaranya ikut diekstrak.

Gambar dari clipboard dibaca di proses utama lewat API clipboard async Electron 44 (`clipboard.read()`), karena renderer tidak bisa membaca
gambar dari clipboard.

Caption "Kalimat" (`captionWords: 99`) memotong per kalimat sampai 16 kata atau 90 karakter, lalu `layoutCaptionLines` memecahnya
jadi beberapa baris. Pratinjau dan ekspor memakai fungsi yang sama.

## Roblox Story P3: ide dulu, gambar hanya saat diminta

Saran gambar dari AI hanya satu permintaan teks: model memilih kalimat yang paling terbantu oleh gambar (maksimal setengah jumlah
kalimat, paling banyak 15) dan menulis ide, kata kunci pencarian, serta prompt. Tidak ada gambar yang dibuat otomatis, karena gambar AI
memakai kredit. Jalur gratisnya adalah mencari di Google Gambar lalu menempel. Ide disimpan di `editor.gameplay.ideas` bersama `jobId`
kalau sedang dibuat, sehingga gambar yang selesai setelah aplikasi dibuka ulang tetap menempel ke kalimatnya. Job-nya memakai jalur
thumbnail (tidak terikat klip), dan panel Kalimat yang memasang hasilnya sebagai overlay ber-`cue`. Prompt-nya tidak menyebut game, merek,
atau karakter berhak cipta; gaya "kartun 3D dengan figur seperti mainan balok" ditulis sebagai deskripsi.

Bunyi pop dibuat di `allSoundEffects` (`shared/motionSound.ts`) dari overlay `pop`, setelah posisinya disesuaikan dengan kalimatnya.
Pratinjau, ekspor, dan daftar lisensi audio membaca daftar efek yang sama. Kuncinya `overlay:<id>`, jadi geser dan hapus di panel Efek
suara memakai mekanisme `motionSound.edits` yang sudah ada. Perpustakaan meme ada di `memes/` di folder data, bukan di proyek, dan
file aslinya disimpan apa adanya supaya PNG transparan tetap transparan. Memakai meme menyalinnya ke proyek, sehingga proyek tetap utuh
walau meme dihapus dari perpustakaan.

Gambar AI untuk kalimat selalu kotak (1:1). Rasio 1:1 diminta langsung ke penyedia yang mendukungnya (GPT Image 1024x1024, atau model
Higgsfield yang punya opsi 1:1). Google Flow hanya bisa membuat 16:9 dan 9:16, jadi gambar Flow dan gambar model yang memakai rasio
bawaannya dipotong ke kotak tengah (`squareCrop` di `generation.ts`) sebelum disimpan. Dengan begitu kotak di video selalu sama, apa pun
penyedianya.

## Suara punchline: dua pembicara, kata demi kata, dengan dentuman bass

Video cerita gameplay memakai dua suara: narator cepat dan suara berat untuk punchline pendek. Kata punchline ditandai
`<berat>…</berat>` langsung di `clip.narration` (aturan dan penghitungnya di `shared/punchline.ts`), sehingga tanda ikut
tersimpan, terduplikasi, dan terdeteksi basi tanpa kolom baru.

- **Tanda per kata, bukan per kalimat.** Suara berat paling kena di 2–4 kata penutup kalimat (`PUNCH_MIN_WORDS`,
  `PUNCH_MAX_WORDS`); satu kalimat penuh terasa terlalu panjang dan efek nada turun kehilangan pukulannya. Panel Kalimat
  menandai kata lewat `setPunchline` dengan indeks kata naskah. Saran AI tidak diminta menghitung indeks kata, karena model
  sering salah hitung: model mengutip frasanya, lalu `phraseSpan` mencarinya di kalimat (tanpa peduli huruf besar dan tanda
  baca) dan memangkasnya ke 2–4 kata. Kutipan yang tidak ditemukan diganti kata penutup kalimat. Saran AI mengganti tanda
  di kalimat yang dipilihnya saja; tanda di kalimat lain tetap.

- **Satu rekaman, dua pembicara.** Dengan Gemini, narasi yang punya tanda direkam lewat `multiSpeakerVoiceConfig`: pembicara
  `Narator` dan `Punchline`, dengan `speechMetadata.style` per bagian (gaya narator, atau `PUNCH_STYLE` untuk punchline). Kalau
  direkam terpisah lalu disambung, jeda dan intonasi di sambungan terdengar patah. Kalau model menolak mode dua pembicara,
  `speakTake` jatuh ke satu suara (tag dibuang) supaya narasi tetap jadi. Suara punchline tidak pernah sama dengan suara
  narator (`punchVoiceFor`).
- **Yang diukur dari video referensi.** Di klip referensi ("Selama 10 menit…"), suara dipisah dari bass-nya dengan
  filter lalu diukur per kata. Hasilnya bukan satu luncuran nada: kata-katanya diucapkan satu per satu dengan jeda
  (0,12 detik, lalu 0,3 detik sebelum kata terakhir), kata pertama di nada suaranya sendiri (130 Hz), kata berikutnya
  lebih rendah (96 Hz, lalu 95 → 83 Hz), dan di bawahnya ada dentuman bass yang mulai tepat di kata kedua, meluncur dari
  80 ke 34 Hz, sekeras suaranya. Pengukuran pertama, tanpa memisahkan bass, mengira luncuran bass itu sebagai nada suara.
- **Suara berat membaca kata demi kata, tapi tidak boleh "lambat".** `wordByWord` menyisipkan `<short pause>` di antara
  kata punchline hanya di teks yang dikirim ke Gemini (naskah dan caption tetap). `PUNCH_STYLE` awalnya meminta suara
  lambat dengan jeda: Gemini lalu menyeret dua kata sampai 2,5 detik. Sekarang gayanya berat, pendek, dan cepat. Kata yang
  berdiri sendiri tetap dibaca terlalu panjang (sekitar 0,9 detik per kata; di referensi 0,3–0,5 detik), jadi tiap kata
  dipercepat dulu tanpa mengubah nada (`atempo`, paling banyak 1,8×) ke panjang wajar menurut jumlah hurufnya
  (`PunchLine.tempo`).
- **Punchline dicari di audionya, bukan dari waktu kata.** Whisper dan pemotongan per adegan berjalan di rekaman asli,
  lalu `bakePunchline` menyusun ulang adegan dengan `punchPlan`. Waktu kata suara berat tidak bisa dipercaya: kata
  terakhirnya sering berakhir terlalu cepat, sehingga sisa kalimat lolos dari efek, dan kata narator berikutnya sering
  diberi waktu di atas sisa kalimat itu. Karena itu:
  - Sebuah punchline adalah semua bunyi (`audibleParts`) di antara kata narator sebelum dan sesudahnya.
  - Kalau nada suara berat dan narator berbeda paling sedikit 3 semiton (`pitchTrack`), nadanya yang memutuskan: bunyi
    bernada narator di tepi dikembalikan ke narator, dan bunyi bernada suara berat sampai 0,5 detik di luar batas ikut
    masuk. Kalau nadanya mirip (misalnya satu suara di ElevenLabs), batas waktu kata yang dipakai.
  - Kata-kata punchline (`units`) adalah bunyi di antara jeda terpanjangnya (paling sedikit 0,14 detik, paling banyak
    sejumlah kata dikurangi satu). Jeda konsonan letup lebih pendek dari itu, jadi tidak membelah kata.
  - Jeda dirapatkan: sekitar 0,15 detik sebelum punchline, dan sesudahnya hanya ekor (`PUNCH_RING_SEC`, 0,5 detik).
    Jeda di awal adegan tidak diubah; setelah punchline yang menutup adegan disisakan 0,25 detik.
  - Kalau tiap kata ketemu, caption kata punchline memakai waktu unitnya; kalau tidak, dibagi menurut panjang huruf
    (`planWords`). Kata narator memakai waktunya sendiri yang digeser. Kata narator yang waktunya jatuh di dalam punchline
    dipindah ke setelah ekor dan mendapat kembali panjangnya.
- **Efeknya per kata (`lineLayout`).** Kata pertama dibiarkan, kata terakhir turun 8 semiton, kata di antaranya di
  tengah-tengah dengan turunan yang cepat di awal (0, -5,3, -8 untuk tiga kata), dan kata terakhir masih turun 2 semiton
  dari awal ke akhirnya. Di antara kata disisipkan jeda sendiri, yang terpanjang sebelum kata terakhir. Tiap kata
  diperlambat seperti piringan hitam (`tapeSlow`), jadi kata yang lebih rendah juga lebih lambat. Punchline yang tidak
  terbaca per kata (satu suara, atau tanpa jeda) meluncur turun utuh dari -2 ke -10 semiton seperti sebelumnya.
  Perlambatan dihitung per sampel di JS dengan interpolasi Hermite, bukan dengan potongan `asetrate` di ffmpeg, karena
  potongan menimbulkan sambungan yang terdengar. Suaranya lalu diberi `PUNCH_VOICE_FILTER` (bass +6 dB di 95 Hz dan gema
  ringan 5 tap, 40–290 ms). Efek dilewati kalau jumlah kata hasil pengenalan tidak sama dengan naskah, karena posisi
  punchline tidak bisa dipastikan.
- **Dentuman bass (`bassDrop`).** Dibuat sendiri, bukan file suara: nada rendah 80 → 34 Hz dengan sedikit distorsi supaya
  nada atasnya masih terdengar di speaker HP, sekeras suara punchline-nya, mulai 0,06 detik sebelum kata kedua dan
  memudar di ekor. Bass dicampur sebagai file kedua (`amix`, `normalize=0`) supaya gema dan EQ suara tidak mengenainya.
  File bass sepanjang punchline plus ekor, jadi panjang campurannya pasti dan caption sesudahnya pas.
- **Efek narator melewati punchline.** Efek suara narator (`shared/voiceFx.ts`) dibuat untuk narator: semuanya memotong
  frekuensi rendah dan "Cepat & Tinggi" menaikkan nada, yang membatalkan suara berat dan bass-nya. Posisi punchline
  disimpan di `asset.meta.punchSpans` (`planSpans`), dan `voiceWithFx` memasang efek hanya di bagian narator; punchline
  hanya dinaikkan 2 dB (`PUNCH_UNDER_FX`). Tiap potongan dikembalikan ke panjang persisnya (`apad` lalu `atrim`), karena
  filter yang mengubah laju sampel bisa mengembalikan potongan beberapa milidetik lebih pendek. `VOICE_FX_VERSION` naik
  ke 3 supaya file efek lama dibuat ulang. Saat klip dibelah (`editing.ts`), `punchSpans` ikut dibagi dan digeser.
- **Adegan yang ditutup punchline dipotong lebih hati-hati.** Di rekaman sungguhan, potongan antaradegan pernah jatuh di
  jeda di dalam punchline, sehingga 1,4 detik suara berat masuk ke awal adegan berikutnya. Untuk adegan seperti itu
  `geminiTake` mencari jeda antaradegan sampai akhir kata pertama adegan berikutnya (akhir kata itu tetap benar walau
  awalnya meleset), dan jeda panjang antaradegan menang atas jeda pendek di dalam punchline.
- **Pratinjau sama dengan ekspor**, karena efeknya sudah ada di file suara klip, bukan dihitung saat diputar.
- **ElevenLabs dan TTS lain** tidak menerima tag ini: `toElevenLabsText` dan `speak()` membuangnya. Punchline-nya lalu
  dibaca narator dalam satu tarikan, jadi efeknya meluncur turun utuh (bukan per kata) dengan dentuman bass yang sama.
- **Mengubah tanda = rekam ulang.** `narrationChange` menganggap perbedaan kata di dalam tanda sebagai perubahan kata, bukan
  sekadar tanda baca, karena sinkron teks tidak bisa mengganti suaranya.
- Efek narator `tinggi` menaikkan nada (`asetrate` 52344/48000) lalu `atempo` 0,917 mengembalikan durasinya persis. Kecepatan
  bicara tetap diatur `voicePace`, tidak ikut berubah karena efek.
- Efek narator `cempreng` menaikkan nada dan forman 6 semiton sekaligus (`asetrate` 67882 lalu `atempo` 0,707107, jadi
  durasinya tetap; selisih waktu terukur paling banyak sekitar 15 ms), lalu EQ. Angkanya dicari dengan mengukur narator
  video referensi, lalu diputuskan telinga pengguna dari contoh-contoh yang dirender:
  - Referensi: nada tengah 182 Hz (rentang 160–276 Hz), forman suara kecil (F1 570, F2 1630, F3 3240 Hz), sekitar 4,4
    suku kata per detik. Suara cowok Gemini tanpa efek ada di F1 390–440, F2 1380–1450, F3 2600–2740 Hz.
  - Nada suara Gemini sangat bergantung pada gaya bicara. Puck: Natural 118 Hz, Mendongeng 168 Hz, Bersemangat 193 Hz
    (pada 1,2×). Dengan gaya Bersemangat semua suara cowok yang diukur sudah di 186–242 Hz (Charon, Puck, Iapetus, Orus,
    Fenrir, Achird), jadi menaikkannya lagi membuat nadanya jauh di atas referensi.
  - Yang dipilih pengguna sebagai paling mirip: Puck, gaya Natural, kecepatan 1×, naik 6 semiton (167 Hz, forman 510,
    1520, 3040 Hz, warna suara selisih sekitar 2 dB per pita). Menurut angka, naik 8 semiton lebih pas lagi (184 Hz,
    forman 540, 1650, 3260 Hz), tapi belum dinilai telinga.
  - Versi pertama efek ini hanya EQ, dan versi kedua naik 3 semiton untuk suara bergaya Bersemangat. Keduanya keliru:
    yang membuat suara terdengar cempreng adalah formannya, dan forman hanya ikut naik kalau suaranya diputar lebih
    tinggi, jadi suara dasarnya harus rendah dan tenang.
  - Menggeser forman tanpa menaikkan nada (`rubberband` dengan `formant=preserved`) sudah dicoba dan tidak dipakai:
    diukur terhadap rekaman yang sama, formannya kembali ke posisi semula.
  - Pengukur forman di sini (LPC orde 18, median per pita) membaca lebih rendah setelah suara digeser, jadi angkanya
    hanya dipakai untuk membandingkan, bukan sebagai nilai mutlak.
- **Pratinjau efek narator pernah tidak berbunyi sama sekali.** Dua penyebab, keduanya di luar `voiceFx.ts`:
  - Pemutar (`editor/engine.ts`) menyimpan elemen audio per `klip|aset` dan tidak menggantinya saat URL berubah, jadi
    suara tanpa efek yang dimuat lebih dulu terus diputar. Sekarang elemen dibuat ulang kalau `src`-nya berbeda.
  - `voiceFx:prepare` membaca efek dari proyek di database, padahal perubahan di editor baru tersimpan sesaat kemudian,
    jadi yang disiapkan adalah efek dari klik sebelumnya. Sekarang editor mengirim efek yang sedang ditampilkannya.
  Cara mengujinya tanpa mendengar: di dev harness, bungkus `window.Audio` sebelum membuka Editor dan hitung URL
  `/audio/` (tanpa efek) dan `/fx/…-<efek>-` yang dibuat setelah tiap klik.

## Render Motion kartun lebih halus: supersampling dan 60 fps, bukan motion blur

Diukur dengan klip 12 detik (1080x1920, kamera mengikuti tokoh berjalan) di laptop pengembang. Render biasa butuh 63 detik.

- **Supersampling selalu aktif saat render** (`renderer/src/cartoon/smooth.ts`, `makeExportEngine`). Dunia 3D dirender
  1,5x (2x untuk output 1280 ke bawah, maksimal tinggi 2880), lalu diperkecil ke ukuran output. Tepi garis tinta, kabel,
  dan tiang tidak lagi bergerigi atau "merayap" antarframe. Ukuran piksel di mesin (tebal tinta, lens blur, grain) sudah
  diskalakan dengan tinggi output, jadi gambarnya tetap sama, hanya lebih halus. Batas tinggi 2880 sesuai radius
  pencarian shader tinta (`RMAX` 9 untuk `pxScale` 1,5). Biayanya sekitar 1,5x (95 detik). Gaya datar 2D tidak
  di-supersample karena Canvas 2D sudah antialias. Pratinjau tetap tanpa supersampling supaya real time.
- **60 fps sebagai pilihan proyek** (`editor.cartoonFps`, chip "Gerak super mulus · 60 fps" di panel Motion kartun).
  Rencana kartun adalah fungsi waktu, jadi 60 fps cukup mengambil frame dua kali lebih rapat. Hasilnya 217 detik untuk
  12 detik, frame di antaranya tajam. Dialog ekspor mulai di 60 fps kalau ada klip kartun 60 fps, karena ekspor 30 fps
  membuang separuh frame-nya.
- **Animasi kode punya sakelar yang sama** (`editor.animationFps`, chip di dialog Animasi dari naskah; berlaku untuk
  Hikmah hadis, motion graphic, dan editorial). Kode Canvas menggambar dari `t` saja, jadi `renderAnimation` cukup
  memanggilnya dua kali lebih rapat. Pemeriksaan jumlah frame (`inspectEditorialVideo`) menerima fps-nya; sebelumnya
  angka 30 tertanam di tiga tempat. Sakelarnya dipisah dari `cartoonFps` karena kedua mesin render tidak berbagi
  kode dan satu proyek hanya memakai salah satunya.
  - Terukur dengan model sungguhan (adegan kampung gaya Kisah perumpamaan, 1080x1920, laptop Intel tanpa GPU
    khusus): sekitar 0,34 detik per frame. Bagian 23,7 detik butuh 11,6 menit di 60 fps (termasuk AI menulis kode),
    bagian 35,6 detik butuh 6 menit di 30 fps.
  - Batas waktu render sekarang mengikuti jumlah frame (`max(10 menit, 1 detik per frame)`). Batas 10 menit yang
    tetap akan memotong bagian di atas 50 detik (atau 25 detik di 60 fps) tepat di akhir render. Macet tetap
    tertangkap oleh batas 8 detik per frame.
- **Motion blur dicoba lalu ditolak**, jangan diulang tanpa cara baru:
  - Rata-rata 5 render penuh dalam shutter 180° butuh 480 detik (7,6x). Garis tipis (lengan, kancing, mata) tetap
    tampak sebagai salinan terpisah, karena lengan berayun jauh lebih dari lebar garis di antara sampel.
  - Jejak dari mesin kedua setengah ukuran yang ditempel di daerah bergerak butuh 173 detik. Tapi seluruh badan ikut
    buram karena tokoh selalu bergoyang sedikit.
  - `tajam + (rata-rata − momen pertama)` butuh 200 detik. Hasilnya bayangan ganda dan garis terang di tepi akibat
    selisih resolusi.

  Gaya bergaris tinta tebal memang lebih cocok tanpa blur per objek. Transisi whip dan snap sudah punya smear sendiri
  (`motionSmearAt`).

## Motion kartun: properti penghalang disembunyikan, kamera depan untuk tokoh berjalan, properti kontekstual

- **Properti yang menutupi wajah disembunyikan per shot** (`blockingProps` di `renderer/src/cartoon/camera.ts`).
  Kamera sudah berusaha memutar (`clearTurn`) dan naik (`clearLens`). Tapi kamera ikuti tidak memakai `clearTurn`, dan
  model kadang menaruh papan atau gerobak tepat di depan kepala. Properti yang masih memotong garis pandang ke kepala
  atau dada subjek dihilangkan dari shot itu. Keputusan diambil sekali per shot dari lima momen, supaya tidak muncul dan
  hilang di tengah shot. Mesin membangun properti seperti itu sebagai grup sendiri (`movers`), jadi bisa disembunyikan.
  Subjek shot dan properti yang dianimasikan shot itu tidak pernah disembunyikan. Pratinjau dan render memakai mesin yang
  sama.
- **Front tracking otomatis untuk tokoh yang berjalan** (`directPlan` di `shared/cinematic.ts`). Syaratnya:
  - subjek shot berjalan minimal 2 m dan lebih dari 1,2 detik di dalam shot;
  - shot itu belum memakai follow atau over, dan framing-nya full, medium, closeup, atau wide.

  Shot seperti itu mendapat `follow {target, mode: 'front'}`. Ini hanya berlaku saat menyusun adegan. Pilihan kamera
  manual dan "Otomatis" per shot tidak diubah. Aturan model juga diperbarui:
  - front tracking jadi pilihan pertama untuk berjalan, menjelaskan sambil bergerak, atau walk and talk;
  - over-the-shoulder juga dipakai saat shot butuh konteks tempat atau benda di sekitar tokoh.
- **Properti kontekstual** (`shared/cartoonContext.ts`). Tabel kata narasi menentukan benda yang tersirat dalam cerita,
  misalnya kurir berarti motor, kardus paket, dan tokohnya memegang paket. Tabel ini dikirim ke model sebagai
  `propHints` per kalimat. Sesudah model menjawab, `addContextProps` menjadi pengaman:
  - set yang belum punya benda kuncinya mendapat paling banyak dua benda;
  - benda ditaruh di belakang atau samping tokoh pertama, menjauhi jalur jalan semua tokoh plus 4 m di depan ujung
    jalannya, karena di situ kamera depan berdiri;
  - tidak menambah benda luar ruang di set dalam ruang, dan tidak ada apa-apa di set laut;
  - subjek yang tangannya kosong mendapat benda bawaannya.

  Hasilnya idempoten, jadi rencana yang sudah lengkap tidak berubah. Benda bawaan baru `parcel` (kotak kardus berlakban
  dengan label) digambar di depan dada.

## Motion kartun: preset "Kisah hikmah" dari analisis video referensi

Satu video referensi (perumpamaan kampung 80 detik, 32 shot) dianalisis Gemini per shot. Hasil analisis berupa JSON berisi
framing, gerak kamera, transisi, kartu di layar, dan ritme. Sebagian besar teknik di video itu sudah ada di mesin: whip, top
shot, push, over-the-shoulder, follow, dan shot penutup yang mengulang pembuka. Yang berbeda dijadikan preset cerita
`parable`, bukan aturan umum. Alasannya, aturan transisi umum (fade sebagai pilihan utama dan pembuka 4–7 detik tanpa
potongan) berasal dari pengukuran 20 video, jadi satu video tidak cukup untuk menggantinya.

Isi preset `parable` (`STORY_PRESET_INFO` di `shared/cinematic.ts`):
- **Langkah kamera.** Dolly mundur dari belakang tokoh, lalu montase whip, lalu top shot untuk mekanisme klimaks, lalu wide
  penutup yang mengulang gambar pembuka dalam cahaya pagi.
- **Aturan.** Kebanyakan potongan keras setiap 1,5–3 detik, dan whip untuk tiap contoh masalah. Aturan preset ini
  menggantikan aturan transisi umum.
- **Kartu kata di dunia 3D.** `cards: true` membuat perencana memakai `CARTOON_CARD_PLAN_SCHEMA` (skema 3D ditambah kartu)
  dan `CARTOON_CARD_RULES`. Kartu dipakai untuk lencana nama saat tokoh disebut pertama kali, kalender atau jam untuk
  waktu menunggu, dan hitungan seperti "3x". Mesin 3D sebelumnya memang sudah menggambar kartu, hanya skemanya yang belum
  memintanya. Preset lain dan rencana lama tidak berubah.
- **Struktur naskah** ada di gaya narasi `parable` (lihat bagian berikutnya), bukan di preset kamera. Bentuknya: benda
  yang dibenci semua orang dan satu pembela yang tidak bisa menjelaskan alasannya, tiga masalah yang makin besar, lalu
  benda itu yang menyelamatkan semua orang, lalu penutup hening dengan satu pertanyaan ironis. Kalau pengguna hanya
  memilih preset kamera `parable`, `cartoonScriptShape` tetap memakai bentuk itu, karena urutan kamera preset ini
  mengandaikan cerita dengan urutan yang sama.

Ada dua hal dari referensi yang ikut dibangun di mesin:
- **Cuaca `storm`.** Hujan lebih gelap ditambah kilat. Waktu sambaran dihitung `lightningStrikes` di `shared/cartoon.ts`
  dengan ritme tetap per shot, jadi gambar 3D, gambar datar, dan bunyi petir (`thunder`, dari pustaka bunyi pengguna)
  membaca momen yang sama. Kilat digambar dengan blend `screen` dalam putih dingin dan alpha 0,45. Alpha 0,7 membuat
  frame jadi kabut putih.
- **Close-up tokoh duduk.** Kamera selalu membidik kepala setinggi orang berdiri (1,47 m), padahal pose duduk di
  `vendor/toon.ts` menurunkan kepala sekitar 0,6 m. Akibatnya close-up tokoh duduk memotong wajahnya di bawah frame.
  `headAt` di `renderer/src/cartoon/camera.ts` mengurangi tinggi itu per bentuk tubuh saat `modeAt` bernilai `sit`.
  Fungsi yang sama dipakai untuk bidikan close-up, over-the-shoulder, POV, dan pemeriksaan wajah tertutup.

Yang tidak diambil dari referensi:
- **Simulasi lumpur.** Butuh fisika cairan, di luar kemampuan mesin.
- **CTA "komen".** Data kanal menunjukkan ajakan komentar hampir tidak mendapat komentar, dan ajakan Ikuti lebih berguna.

## Gaya narasi Motion kartun dan pendekatan "Kisah perumpamaan" di Hikmah

- **Gaya narasi Motion kartun** (`CARTOON_APPROACHES` di `shared/cinematic.ts`, disimpan di `editor.cartoon.approach`).
  Menu ini meniru pilihan Gaya narasi di Hikmah. Pilihannya: kisah perumpamaan, misteri, haru, komedi sehari-hari, dan
  perjuangan. Kalau kosong, aturan bawaan format kartun yang dipakai (paradoks lucu, lalu ironi yang kembali ke awal).
  Aturan gaya ditambahkan setelah `CARTOON_SCRIPT_RULES` dengan catatan bahwa gaya menang kalau berbeda. Ini lebih aman
  daripada menulis ulang aturan bawaan per gaya.
- **Kamera mengikuti gaya narasi.** Kalau gaya kamera Otomatis, `presetReason` memilih preset milik gaya itu
  (`parable`, `mystery`, `sad`, atau `inspiring`) sebelum membaca kata-kata cerita. Naskah ditulis dengan gaya itu,
  jadi kata per kata kurang bisa dipercaya untuk menebaknya. Komedi tidak punya preset, jadi kamera tetap membaca kata.
- **Hikmah: pendekatan `kisah`** (`HIKMAH_APPROACHES` di `shared/hadith.ts`). Isinya kisah perumpamaan rekaan tentang
  orang biasa masa kini sebelum hadis dikutip. Aturan "jangan mengarang orang atau peristiwa" diberi satu pengecualian
  yang sempit:
  - kisahnya harus diucapkan sebagai perumpamaan;
  - tidak boleh berlatar zaman Nabi dan tidak boleh disebut kisah nyata;
  - tidak boleh memberi kata-kata kepada Nabi atau sahabat;
  - pelajarannya harus mengikuti terjemahan yang diberikan.

  Pengecekan kutipan hadis kata per kata tidak berubah. Aturan gambar pendekatan ini (`visual`) dikirim ke penulis
  konsep dan penulis kode animasi lewat `hikmahApproachVisual`. Isinya potongan cepat, tampilan dari atas, kalender
  atau jam, lencana nama, dan penutup yang mengulang pembuka. Tokohnya tetap tanpa wajah. Motion kartun 3D tidak dibuka
  untuk Hikmah, karena tokoh 3D berwajah dan kartu hadis hanya ada di animasi kode.

## Motion kartun: sekeliling selalu diisi dan properti tidak boleh melayang

Satu proyek gaya Kartun harian (kisah kurir di gang kampung) menghasilkan tokoh di dataran abu-abu kosong, dengan papan
yang tiangnya menggantung di udara. Ada tiga penyebab, masing-masing dengan perbaikannya:

- **`scenery: false` dari model.** Model mematikan isi sekeliling tanpa alasan di dua dari enam klip. `readCartoonPlan`
  sekarang selalu membaca `scenery` sebagai `true`. Tidak ada cerita yang butuh dataran kosong sampai horizon, dan
  rencana lama ikut membaik saat dirender ulang.
- **Tempat `parking` untuk gang kampung.** Saran AI di gaya harian hanya menawarkan tempat kantor. Daftar tempat proyek
  jadi berisi `parking`, lalu `placeRule` memaksa perencana memakainya. Aturan saran dan `CARTOON_DAILY_RULES` sekarang
  menyebut `parking` hanya untuk parkiran gedung kantor. Kampung, gang, dan depan rumah memakai `village`, `town`, atau
  `market`.
- **`y` dipakai sebagai "tinggi bagian yang menarik".** Model mengangkat papan (`sign`) supaya setinggi mata, padahal
  papan sudah berdiri di tiangnya sendiri. `settleProps` di `shared/cartoon.ts` menurunkan properti yang terangkat dan
  tidak ditopang. Fungsi ini jalan di pembaca rencana, jadi berlaku untuk pratinjau, render, dan rencana lama. Properti
  dianggap ditopang kalau:
  - ada properti lain di bawah atau di sampingnya yang mencapai sisi bawahnya (meja, gapura);
  - shot menganimasikannya lewat `changes`;
  - untuk `custom`: ada tokoh berdiri di dekatnya (dipegang atau diperlihatkan), atau letaknya tinggi di langit
    (di atas 2,6 m);
  - untuk `sign`: tiangnya tertanam di penopang (papan di atas gapura). Dinding yang lebih tinggi dari papannya tidak
    dihitung, dan papan yang tidak ditopang selalu kembali ke tanah.

  Set laut, bawah air, dek, dan luar angkasa dilewati, karena di sana benda memang boleh mengambang.

## Motion kartun: perbaikan dari tes model sungguhan (cerita batu kampung)

Cerita video referensi (batu di jalan kampung, 80 detik) dijalankan utuh lewat aplikasi dengan model aktif pengguna:
saran pemeran dan tempat, naskah, lalu lima klip disusun dan dirender. Tiap shot diperiksa dari satu frame di
tengahnya. Yang ditemukan dan perbaikannya:

- **Kendaraan rakitan tidak terbaca.** Truk, ambulans, ekskavator, dan arus lumpur tidak ada di daftar properti, jadi
  model merakitnya dari 8–12 kotak `custom`. Di ponsel hasilnya tumpukan kotak. Sekarang bawaan (`KITS` di
  `cartoon/sets.ts`): `truck`, `pickup`, `ambulance` (palang merah di semua sisi dan atap, supaya terbaca juga dari
  atas), `excavator`, `log`, dan `mudflow`. Aturan perencana melarang merakit kendaraan dari bagian.
  - `mudflow` versi pertama berupa lembaran rendah: jelas dari atas, tetapi dari setinggi mata hanya garis cokelat
    tipis. Bagian depannya sekarang gelombang setinggi 2 m.
  - Konteks cerita (`cartoonContext.ts`) untuk benda-benda ini hanya memberi petunjuk, tidak menambah properti
    sesudah perencanaan. Ekskavator yang baru dipesan dalam rapat belum tentu ada di gambar.
  - Properti kontekstual motor dan sepeda dulu dipasang `yaw` 90, padahal keduanya sudah membujur di sumbu x. Dari
    kamera bawaan terlihat dua roda tipis dari depan. Sekarang hanya mobil yang diputar.
- **Enam dari tujuh shot klimaks diambil dari atas.** Langkah ketiga preset "Kisah hikmah" bernama "top shot", dan
  model menjadikannya gaya seluruh bagian itu. Langkahnya diganti "klimaks dekat tanah", aturannya membatasi `top`
  (paling banyak satu untuk masalah terburuk dan tepat satu untuk cara benda itu menyelamatkan), dan `directPlan`
  menjaganya: deretan `top`/`aerial` beruntun hanya menyisakan yang terpanjang (`steadyBirdsEye`), sisanya jadi
  wide, full, atau low dari sudut berganti. Penjagaan ini ada di `directPlan`, bukan di pembaca rencana, supaya
  pilihan kamera manual pengguna tidak ikut diubah.
- **Kendaraan difoto dari ujungnya.** `sideOnVehicles` memindah kamera ke 60 derajat dari sumbu panjang kendaraan
  kalau sudutnya kurang dari 35 derajat, dan melebarkan medium atau closeup kendaraan menjadi full.
- **Kamera berdiri di belakang benda besar.** Model menulis "suara dari arah bukit" sebagai shot low ke bukit rakitan
  dengan sudut 180: lensa berdiri di balik bukit dan seluruh frame satu warna gelap selama dua detik.
  `insideTheSet` mencerminkan sudut ke sisi dalam untuk properti selebar 6 m atau lebih yang berdiri 5 m atau lebih
  dari tengah set. Aturan perencana juga melarang membuat bukit, tanah, atau langit dari bagian `custom`.
- **Shot low dan high ke benda diukur dari tingginya saja**, sehingga batu selebar 5 m memenuhi frame. Keduanya
  sekarang ikut aturan muat-melintang seperti full dan wide.
- **Orang di samping benda terpotong.** Shot wide ke properti, dan full yang mundur (`dollyOut`), sekarang melebar
  sampai 1,8 kali supaya semua tokoh di shot itu masuk, lalu membidik di antara mereka. Itulah gambar pembuka video
  referensi: warga di kiri, batu di tengah, Pak Salim di kanan.
- **Kartu.** `tag` dengan `target` tokoh digantung tepat di atas kepalanya (lebih rendah kalau tokohnya duduk),
  seperti lencana nama di referensi; dulu selalu di tepi atas frame. `calendar` dulu gambar kecil di pojok dengan
  label terpotong sepuluh huruf; sekarang halaman besar di tengah dengan kata sebelum angka di kepala merah, angkanya
  besar, dan kata sesudahnya di bawah.

Hasil tes ulang dengan model yang sama: semua kendaraan memakai properti bawaan, klimaks hanya punya satu shot dari
atas, tidak ada wajah yang tertutup tokoh depan, dan tidak ada frame satu warna.

Putaran kedua menutup empat hal yang tersisa dari tes itu:

- **Duduk di atas kursi.** Mode `sit` menggambar orang duduk di tanah, dan model menaruh tokohnya sekitar 0,7 m di
  depan kursi yang dimaksud, jadi kursinya kosong di belakang orang yang duduk di tanah. `seatActors`
  (`shared/cartoon.ts`, dijalankan pembaca rencana) memindah tokoh `sit` ke tepi depan kursi, kursi kantor, bangku,
  atau sofa terdekat dalam 1,4 m dan mengisi `actor.seat` dengan tinggi dudukannya. `bodyFront` lalu menggambar
  pinggul setinggi dudukan dengan betis turun lurus ke tanah. Kartunya berdiri di tepi depan, bukan di tengah kursi,
  supaya dudukan tidak memotong badan. `seat` tidak pernah dibaca dari JSON; selalu dihitung ulang, jadi rencana
  lama ikut membaik. Kamera dan kartu nama memakai `sitDrop` supaya bidikannya ikut naik.
- **Malam terlalu gelap.** Sisi terang dan bayangan preset `night` (`vendor/lights.ts`) dinaikkan. Batu abu-abu dan
  tokoh berbaju gelap tenggelam di langit malam, apalagi saat badai yang menggelapkan langit lagi.
- **Benda panjang di frame 9:16.** Shot full boleh memotong ujung benda yang panjang dan rendah (sampai 62% dari
  panjangnya) supaya tingginya sekitar seperlima frame. Wide tetap memuat seluruhnya.
- **Rencana lama pengguna.** Dua proyek diperiksa: hampir semua benda terangkat memang ditopang, tetapi dengan celah.
  `settleProps` sekarang:
  - menurunkan benda yang berdiri tepat di atas sebuah permukaan dengan celah 2–30 cm (teko 7 cm di atas meja), apa
    pun benda lebih tinggi di dekatnya. Dulu sandaran kursi di samping meja dihitung sebagai "tempat bergantung",
    jadi tekonya dibiarkan mengambang;
  - membiarkan benda `custom` di dekat dinding ruangan (`WALLS`, sama dengan angka yang diberitahukan ke perencana).
    Versi pertama menjatuhkan foto berbingkai dari dinding kamar ke lantai;
  - menganggap benda di samping orang sebagai "dipegang" hanya kalau tidak ada apa pun tepat di bawahnya dalam 0,8 m.
    Paket teratas sebuah tumpukan ada di tumpukannya, bukan di tangan.

- **Orang di antara lensa dan benda.** `clearTurn` dulu hanya menjaga wajah. Shot ke sebuah benda dengan orang di
  sekitarnya sekarang ikut diperiksa: sudut diputar kalau ada orang di garis lensa ke benda itu atau tepat di depan
  lensa. Di rencana lama pengguna, dolly ke pintu berakhir di wajah buram yang memenuhi separuh frame.

## Motion kartun: supaya tokoh tidak kaku (dari repo skill acuan)

Dua repo skill milik pengguna dibaca sebagai acuan: `bang-motion` (`references/kartun-panggung.md`,
`anti-ppt.md`) dan `faceless-shorts` (`styles/stick-story`). Yang diambil hanya yang cocok dengan mesin kartu ini:

- **Diam bukan berarti beku.** Acuan mengukur badan bergoyang ±1,1° tiap 1,7 detik pada tokoh yang tidak sedang
  melakukan apa-apa. `cartoonActing` menambah goyangan itu ke kemiringan kartu, dengan fase dan periode berbeda per
  tokoh supaya dua orang tidak pernah bergerak serempak, sedikit lebih besar saat tokohnya berbicara, plus pantulan
  kecil mengikuti irama bicara. Semuanya transformasi kartu, jadi gambar tetap di-cache dan pratinjau sama dengan
  ekspor.
- **Goyangan kepala dan lengan tidak ikut diambil.** Di mesin ini keduanya bagian dari gambar yang di-cache per pose.
  Kemiringan kepala yang berubah tiap frame berarti gambar baru tiap beberapa frame, dan nilai bukan nol juga
  memindah tokoh dari gambar samping ke gambar depan (`useSide`), sehingga tokoh berkedip antara dua gambar.
- **Satu aksi kecil per kalimat.** Aturan akting untuk perencana (`CARTOON_PERFORMANCE_RULES`) sekarang meminta
  subjek tiap shot 1,5 detik ke atas melakukan satu hal kecil pada kata yang memicunya, dan lawan bicaranya
  menanggapi dalam satu detik.
- **Tokoh gelap di malam hari.** Catatan `stick-story` ("black figures vanish on night walls") sama dengan temuan
  tes; di sini dijawab dengan menaikkan terang malam, bukan cahaya tepi per tokoh.

Yang masih terbuka: tokoh di shot wide tetap kecil (acuan menjaga tokoh minimal 35% tinggi frame, mesin ini bisa
turun ke 10% saat memuat batu besar dan beberapa orang di frame 9:16).

## Motion kartun: gambar harus memuat benda dan aksi yang dibahas narasi

Kasus nyata: adegan "Aku ajari ulur benangnya. Akhirnya terbang!" di gaya flat tampil sebagai satu anak yang berdiri
dan menunjuk ke udara kosong. Rencana yang tersimpan (`videos/<id>.animation.json`) menunjukkan perencana sudah benar:
ada layangan, gulungan benang, dan burung sebagai properti `custom`. Yang salah ada di empat tempat lain.

- **Gaya flat membuang properti yang tidak dikenalnya.** `flat.ts` hanya menggambar jenis di `CARTOON_FLAT_PROPS` dan
  melewati sisanya tanpa pesan, termasuk semua properti `custom`. Kritikus lalu melapor "tidak ada layangan",
  perencana menambahkannya lagi, dan tetap tidak tergambar: putaran yang tidak bisa menang. Sekarang properti apa pun
  yang punya bagian (rakitan perencana maupun kit 3D tanpa gambar flat) dilukis tampak depan oleh `paintFlatParts`:
  kotak jadi persegi, silinder jadi batang membulat, kerucut jadi segitiga, bola jadi oval, bagian jauh lebih dulu.
  Kendaraan yang memanjang ke z diputar supaya tampak samping (`yawOf`).
- **Shot "berdua" hanya memuat satu orang.** Shot `medium` tanpa `subject` berpusat ke aktor pertama, dan di frame
  9:16 (lebar 1,6 m) tokoh kedua jatuh di luar frame. Sekarang shot tanpa subject adalah shot semua tokoh bernama.
- **Arahan kritikus dibaca sebagai "tulis kalimatnya".** `critiqueAsDirection` menulis "tampilkan "<kalimat>" di
  layar", dan perencana menjawab dengan kartu `line` per kalimat: caption kedua yang melintang di kepala, sementara
  layangannya tetap tidak ada. Kalimatnya sekarang "gambarkan isi kalimat ... lewat benda atau aksinya", aturan kartu
  melarang menulis kalimat utuh, dan `withoutSpokenLines` membuang kartu `line` berisi empat kata atau lebih yang
  persis diucapkan. Pembuangan ini hanya jalan saat menyusun, bukan saat membaca rencana, supaya kalimat yang diminta
  pengguna lewat chat tetap tampil.
- **Barang bawaan tokoh menutup tangan yang dibutuhkan adegan.** Roster menandai Ayah "selalu membawa HP", jadi HP itu
  ada di tangannya sepanjang adegan main layangan. `handsBusy` (konteks bertanda `busy`: layangan, lari, permainan,
  ibadah, sepeda, memancing) membuat barang itu disimpan di seluruh klip, kecuali di kalimat yang memang
  membahasnya (`namesHold`). Ke perencana, kuncinya berganti dari `alwaysCarries` menjadi `usuallyCarries`.

### Kamera flat memuat apa yang dibahas shot

`pose()` di `flat.ts` menghitung frame dari kata framing seperti dulu, lalu melebarkannya untuk tiga tingkat benda:

1. **Yang dibahas shot** (`about`): subject, target aksi dan `lookAt` para tokoh, dan target `changes`. Selalu masuk,
   sampai batas tumbuh.
2. **Layangan yang dipegang tokoh di shot itu**: masuk selama frame masih sanggup.
3. **Benda kecil di samping tokoh** (di shot tanpa subject): masuk hanya kalau frame cukup tumbuh 25%. Tanpa batas
   ini, seekor burung dua meter di kiri membuat dua tokoh menyusut jadi seperlima tinggi frame.

Batas tumbuh 1,6 kali untuk framing dekat dan 1,35 kali untuk yang jauh, supaya kata framing tetap berarti. Tokoh
(atau benda, kalau subject-nya benda) tidak pernah terpotong; yang dikorbankan selalu benda sampingan. Untuk benda
tinggi, tanah di bawah kaki menipis dulu sampai seperdelapan frame sebelum frame membesar. Shot wajah (closeup ke
seorang tokoh) tidak disentuh. Benda yang bergerak diukur di sepanjang shot supaya frame tidak "bernapas" saat
layangan naik, kecuali di shot `track`, yang mengikuti posisinya saat itu. Shot dengan kartu di bagian atas
(`line`, `tag` tanpa pemilik, `calendar`) menurunkan kepala ke bawah kartu.

### Layangan dan burung bawaan

- **Layangan adalah gambar, bukan model.** `drawKites` (`cartoon/kite.ts`) melukisnya di atas gambar jadi, dipakai
  mesin flat dan 3D. Versi pertama adalah kit 3D: talinya berangkat dari titik tetap di samping pemegang dan
  melintang di wajahnya, dan tidak ada yang bergoyang.
- **Tali selalu dari tangan.** `performanceAt` mengembalikan `string` untuk tokoh bernama terdekat dari pangkal
  layangan, dan `actors.ts` merentangkan lengannya ke arah layangan selama ia hanya berdiri. Meminta perencana
  memberi aksi "point" gagal di tes: lengannya ikut menunjuk siapa pun yang bicara berikutnya. Posisi tangan diukur
  dari gambar: lengan terentang berujung 0,6 m ke samping dan 0,52 m di bawah puncak kepala, untuk semua postur.
- **`lift` dan `tilt` hanya menggerakkan layangannya.** Gulungan tetap di tangan saat layangan naik (`fromLift -2.8`
  ke `0`) atau menukik (`toLift -3`, `toTilt 120`).
- **Layangan terbang di atas rombongan.** `aimKites` di pembaca rencana memutar layangan ke sisi tempat orang lain
  berdiri. Perencana menaruh pangkalnya di sisi luar pemegang dan membiarkannya terbang menjauh, sehingga frame 9:16
  harus melebar sampai semua orang kecil.
- **Di gaya 3D kamera tidak ikut memberi ruang.** Kamera 3D membingkai orangnya saja, jadi layangan yang seharusnya
  di atas tepi frame diturunkan ke tepi itu (`frame` di `drawKites`), selama pemegangnya terlihat dan shot cukup
  lebar untuk satu layangan utuh.
- **Burung** adalah properti biasa (kit 3D dan gambar flat yang mengepak), terbang 2,15 m di atas pangkalnya.

### Hasil tes dengan model sungguhan

Dua klip dari proyek pengguna (roster dan naskahnya disalin ke folder data sementara), tiga panggilan model:

| | Sebelum | Sesudah |
|---|---|---|
| "main layangan" | satu anak menunjuk udara, tulisan kalimat di kepala | dua tokoh, gulungan di tangan Ayah, layangan di atas mereka |
| "Akhirnya terbang!" | tidak ada layangan | layangan naik dari tanah tepat di kata itu |
| "menariknya terlalu keras. Nyungsep" | (klip lain) | layangan menukik dan menancap di lumpur |
| "burung juga hidup" | tidak ada burung | burung melintas di samping mereka |
| tangan Ayah | memegang HP sepanjang adegan | kosong, satu lengan memegang benang |

Yang masih terbuka:

- Belum ada aksi lari atau menarik benang yang sebenarnya; "lari" memakai `march` dengan jarak lebih jauh.
- Di shot medium satu tokoh, tangan tokoh lain yang memegang benang bisa terlihat di tepi frame.
- Rencana lama yang dirender ulang sudah menampilkan benda rakitannya, tapi layangan bawaan, tangan kosong, dan
  kartu kalimat yang dibuang baru didapat setelah adegannya disusun ulang.

## Motion kartun: angka menempel pada benda (video acuan satir data)

Acuannya Short penjelasan kebijakan 70 detik: 19 shot, rata-rata 3,7 detik, dunia diorama 3D. Yang membuatnya
bekerja: setiap angka adalah benda yang bisa didatangi tokohnya (papan harga, sisi truk, karung anggaran, papan nama
gedung), bukan tulisan melayang. Sebelum ini hanya `sign` dan `banner` yang bisa membawa kata, jadi angka berakhir
di kartu atau label.

| Di video acuan | Di mesin ini |
|---|---|
| angka di papan harga, sisi truk, karung, papan nama gedung | `text` dilukis pada bendanya lewat `CARTOON_PLATES` |
| papan harga berganti nilai tepat di kata | teks `LAMA>BARU`, berbalik saat `changes` pertama benda itu mulai |
| batang menjulang untuk "81 kali" | `chartbar` 4 m, tumbuh lewat `fromHeight`, kamera `crane` |
| gunung utang, orang kecil di kakinya | `cashpile` skala 3 sampai 6 |
| anggaran sebagai karung raksasa, tabungan sebagai celengan | `moneysack`, `piggybank` |
| satu gerak menyambung beberapa benda, whip antar angka, mundur jauh di akhir | preset kamera `whatIf` |
| "semisal → ini nyata → perubahan → yang rugi → sisi baiknya → masalah besar → balik ke pembuka" | gaya narasi `whatif` |

- **Satu tabel, satu pelukis.** `CARTOON_PLATES` (shared) menyebut di mana tulisan duduk pada tiap jenis benda:
  tinggi, ukuran, dan sisinya (depan saja, depan dan belakang, atau dua sisi panjang kendaraan). `paintPlate`
  (`cartoon/plates.ts`) menggambar pelatnya untuk tekstur bidang 3D dan untuk pelukis flat, jadi tulisannya sama di
  kedua gaya. Gambar flat buatan tangan (rumah, lapak, gerobak, peti) ukurannya lain dari properti 3D-nya, jadi
  posisi pelatnya ada di `PAINTED_PLATE`.
- **Balik nilai memakai `changes` yang sudah ada.** Tidak ada field baru: rencana lama tetap sah dan skema untuk
  model tidak membesar. Perencana cukup menulis `changes` dengan nilai awal dan akhir sama pada kata nilai barunya.
  `cartoonFlipAt` menghitung keadaannya dari seluruh rencana (change pertama benda itu di set yang sama), supaya
  papan tetap menampilkan nilai baru di shot berikutnya; aturan umum "change hanya berlaku di shot-nya" akan
  mengembalikan harga lama.
- **Benda bertulisan difilmkan dari sisi tulisannya.** `frontOnPlates` di `directPlan` memindahkan kamera yang lebih
  dari 40° dari muka pelat ke 25° darinya. Kendaraan sudah diputar ke samping oleh `sideOnVehicles`, dan di sanalah
  pelatnya.
- **Benda yang membawa angkanya di puncak tidak dipotong tingginya** di kamera flat (`KEEP_TOP` tidak berlaku), dan
  `crane` di gaya flat sekarang benar-benar naik dari kaki ke puncak.
- **Kata uang hanya jadi petunjuk.** Konteks `money`, `price`, `budget`, `compare`, `savings` memberi saran ke
  perencana tetapi tidak menambah benda sendiri: kata "bayar" atau "harga" ada di hampir semua cerita, dan karung
  uang di setiap adegan justru salah. Papan kosong yang dulu ditambahkan konteks `money` ikut dihapus.
- **Gaya narasi melarang angka karangan.** Aturan `whatif` hanya memakai angka, nama, dan program yang ditulis
  pengguna di ide, dan mengkritik keputusan serta angka, bukan pribadi orang.
- **Bunyi.** Pelat yang berbalik memberi cue `pop` sepertiga jalan baliknya (`cartoonSoundCues`).

Yang sengaja tidak diambil: twist "seluruh kota ternyata diorama di meja", tokoh tikus, mesin khusus (tangki koin
yang terisi, tungku), dan bunyi khas tiap benda. Mesin khusus tetap bisa dirakit perencana sebagai properti `custom`.

### Hasil tes dengan model sungguhan

Tiga potong narasi video acuan (37 detik) di gaya 3D dengan gaya narasi `whatif`, ditambah satu naskah: empat
panggilan model.

| Narasi | Yang disusun perencana |
|---|---|
| "tiap hari 1,6 triliun", "hampir enam ratus triliun" | karung "BUNGA / hari, Rp 1,6 triliun" dan tumpukan uang skala 3 "BUNGA / tahun, Hampir Rp 600 triliun" |
| "dana pendidikan balik ke sekolah" | truk "DANA PENDIDIKAN, Rp 223 triliun" tiba di gedung "SEKOLAH", lalu tokoh memalu kusen |
| "harga beras turun di bawah lima belas ribu" | papan harga "BERAS / kg, Di bawah Rp 15 ribu" di samping lapak "BERAS" |
| "delapan puluh kali anggaran" | batang grafik skala 2,4 "80 kali" di samping batang kecil, kamera `crane` dari bawah |
| "utang kita sepuluh ribu triliun" | tumpukan uang skala 5 "UTANG, Rp 10.000 triliun", cahaya `golden`, kamera `crane` |

- Perencana tidak memakai balik nilai di tes ini, karena narasinya hanya menyebut harga baru dan aturannya "hanya
  angka yang diucapkan". Balik nilai (`Rp 15.769>Rp 14.900`) diuji lewat rencana buatan di kedua gaya.
- Naskah gaya `whatif` dari ide "gaji UMR" mengikuti urutannya ("Semisal nih…", "angkanya nyata", "Pertama… Habis
  itu… Nggak cuma itu", yang rugi, sisi baiknya, masalah besar, "cuma di video ini") dan semua angkanya dari ide.
- Dua temuan dari tes yang langsung diperbaiki: papan nama gedung ikut warna dinding yang pucat sehingga huruf
  putihnya tidak terbaca (`pale()` memilih warna huruf), dan relief dinding menembus pelat (pelat dimajukan).

Yang masih terbuka: di gaya 3D, shot medium ke benda besar memotong orang di sampingnya, dan truk yang memanjang
tampil kecil di frame 9:16.

## Transisi otomatis memakai aturan kata, bukan model

Tombol "Otomatis semua sambungan" di panel Transisi memanggil `pickTransitions` (`shared/transitionAuto.ts`). Pilihan
dibaca dari sembilan kata pertama narasi klip berikutnya dan dari akhir klip sebelumnya, dengan urutan aturan dari
yang paling spesifik:

| Tanda di narasi | Transisi |
|---|---|
| klip di salah satu sisi lebih pendek dari 1,8 detik | potong langsung |
| mundur ke masa lalu ("dulu", "tahun 1964", "bulan lalu") | kilat putih |
| lompat waktu jauh ("tiga hari kemudian", "akhirnya") | celup hitam |
| ganti waktu yang tenang ("keesokan", "malam itu") | pudar |
| pindah tempat ("sementara itu", "tiba di", atau kalimat dibuka "Di ...") | geser ke kiri |
| jawaban ("jawabannya", "namanya"), atau klip sebelumnya berakhir tanda tanya | zoom tembus |
| kejutan ("ternyata", "tiba-tiba") | kilat putih |
| tokoh atau tempat baru ("ada seorang", "di sebuah") | lingkaran membuka |
| urutan poin ("pertama", "berikutnya") | geser ke atas |
| dibuka ucapan tokoh, atau kata sambung ("dan", "tapi", "karena") | potong langsung |
| selain itu | pudar |

- **Kenapa bukan model.** Hasilnya langsung, gratis, dan sama setiap kali diklik. Dengan model, klik kedua bisa
  mengacak transisi yang baru saja ditonton pengguna, dan tiap percobaan memotong kuota.
- **Hanya kata pembuka yang dibaca.** Kata waktu atau tempat di tengah klip tidak berkata apa-apa tentang sambungan
  menuju klip itu.
- **Efek kuat tidak boleh beruntun.** Zoom tembus, kilat putih, celup hitam, dan lingkaran membuka di dua sambungan
  berturut-turut kehilangan artinya, jadi yang kedua jadi pudar. Geser ke atas boleh beruntun, karena deretan poin
  yang naik satu per satu memang maksudnya.
- **Durasi transisi tidak disentuh**, dan rencana visual dari AI tetap bisa memberi transisinya sendiri; tombol ini
  hanya menimpa jenisnya saat diklik.

## Kartu hadis: hadis panjang tampil per halaman, bukan dikecilkan

`kit.hadith` dulu mengecilkan huruf sampai seluruh teks Arab dan terjemahan muat di satu kartu. Hadis impor yang panjang
(lebih dari sekitar 100 kata) jadi kartu hampir setinggi layar dengan huruf yang tidak terbaca di ponsel. Sekarang kartu
pindah ke mode halaman kalau ukuran huruf hasil pengecilan turun di bawah batas terbaca (terjemahan 2,6% dan Arab 3,8%
dari sisi pendek frame):

- Huruf dikunci di ukuran terbaca. Satu halaman berisi paling banyak 7 baris terjemahan dan 5 baris Arab (6 dan 4 di
  format lebar).
- Halaman yang tampil adalah halaman berisi kata yang sedang diucapkan, dihitung dari `reveal`. Kalau kode animasi tidak
  mengirim `reveal`, halaman mengikuti waktu klip.
- Teks Arab dibagi rata ke jumlah halaman yang sama. Pembagiannya mengikuti urutan, bukan padanan kata, jadi potongan
  Arab di satu halaman tidak selalu persis sepadan dengan terjemahannya. Teksnya tetap utuh dan berurutan.
- Label kartu menampilkan nomor halaman ("HADIS SAHIH · 2/4"), dan tinggi kartu sama di semua halaman supaya tidak
  melompat.

Hadis pendek memakai jalur lama dan tampilannya tidak berubah. Untuk mengujinya tanpa hadis impor, langkah harness
`hikmahRender` menerima `repeat` yang menggandakan teks hadis bawaan.

## Animasi Hikmah yang hampir kosong ditulis ulang satu kali

Model kadang mengembalikan animasi yang lolos semua pemeriksaan error tetapi isinya hanya latar polos dengan satu benda
kecil. `frameEmptiness` (`main/services/editorialRender.ts`) mengukurnya dari file hasil render: delapan frame diperkecil
jadi gambar abu-abu 96×96 dan dibagi jadi 8×8 sel. Sel dihitung kosong kalau piksel bertetangga nyaris tidak berbeda
(warna rata atau gradasi halus). Nilainya diambil dari frame yang lebih kosong (persentil 70), karena kartu hadis mengisi
sebagian frame hanya saat dikutip.

Kalau lebih dari 60% frame kosong, `generateAnimation` meminta model menulis ulang satu kali dengan angka itu sebagai
umpan balik, merender hasilnya, lalu memakai render yang lebih terisi. Kalau penulisan ulang gagal, render pertama tetap
dipakai. Batasnya:
- Hanya untuk Hikmah dan hanya untuk kode buatan model (bukan rencana layer).
- Biayanya satu panggilan AI tambahan saat terpicu.
- Ambang 60% belum dikalibrasi dengan banyak render nyata. Latar polos dengan kartu hadis saja terukur sekitar 50%, jadi
  kasus itu belum tertangkap.

## `kit.drift` menerima piksel, bukan hanya pecahan sisi pendek

Dua proyek Hikmah menghasilkan frame satu warna polos (kuning, lalu krem) padahal kode animasinya lengkap. Penyebabnya
satu baris: `kit.drift('dust', {size: 3, speed: 13, dir: -18})`. `size` dan `speed` di `kit.drift` adalah pecahan dari
sisi pendek frame (bawaan 0,006), sedangkan semua pembantu lain (`clouds`, `birds`, `glow`) memakai piksel dan aturannya
tidak menyebut satuan. Model menulis piksel, jadi tiap butir debu menjadi lingkaran selebar tiga layar yang menutup
seluruh gambar dengan warna debunya.

Sekarang kedua bacaan diterima dan dibatasi:
- `size` 0,2 ke atas dibaca sebagai piksel, di bawahnya sebagai pecahan. Radius paling besar 3% sisi pendek.
- `speed` 1 ke atas dibaca sebagai piksel per detik, dengan batas 30% sisi pendek per detik.
- `dir` hanya dipakai tandanya (naik atau turun), juga di `kit.birds`.

Aturan kit sekarang menyebut satuannya. Bug ini ditemukan dengan merender ulang kode proyek lewat `hikmahRender` lalu
membuang pemanggilan kit satu per satu. Cara yang sama bisa dipakai lagi kalau ada render polos lain.

## Clipper: model memilih nomor baris, bukan detik

OpenShorts meminta model mengembalikan detik awal dan akhir, lalu berpesan panjang agar tidak memotong di tengah kata.
Di sini transkrip dikirim sebagai baris bernomor (satu kalimat atau satu tarikan napas) dan model menjawab nomor baris
pertama dan terakhir. Potongan tidak mungkin jatuh di tengah kata, jawabannya bisa divalidasi (angka di luar jangkauan
ditarik masuk, panjang disesuaikan per baris), dan permintaannya jauh lebih kecil daripada mengirim waktu tiap kata.

## Clipper: teks hook digambar renderer, bukan libass

Hook berisi emoji, dan libass tidak menggambar emoji berwarna. Hook, banner, dan nama channel digambar sekali di kanvas
berukuran frame (`clipper/draw.ts`); pratinjau menampilkan kanvas itu dan render menumpuk piksel yang sama sebagai PNG.
Subtitle tetap lewat libass karena berubah tiap kata, dan sistemnya sudah dipakai editor (pratinjau = ekspor).

## Clipper: tata letak otomatis lewat model vision

OpenShorts memakai MediaPipe dan YOLO untuk mengikuti wajah. Di sini `FaceDetector` bawaan Chromium tidak tersedia di
Electron Windows ("Face Detection not implemented"). Untuk menaruh layar di tempat yang tepat, model cerita melihat tiga
frame dan menjawab posisi webcam, pembicara, atau isi layar; hasilnya jadi titik awal yang digeser pengguna. Model vision
tahu mana webcam dan mana isi layar, hal yang tidak bisa dijawab pendeteksi wajah. Mengikuti orang yang bergerak adalah
urusan lain, lihat entri pelacakan wajah di bawah.

## Clipper: yt-dlp dipasang pengguna, tidak dibundel

Situs video sering berubah dan hanya yt-dlp terbaru yang tetap jalan, jadi versi yang dibundel akan cepat usang.
Aplikasi mengunduh rilis terbaru atas permintaan pengguna, memeriksa SHA-256-nya, dan menyediakan tombol Perbarui.
Subtitle otomatis hanya dipakai kalau berbahasa asli videonya: subtitle hasil terjemahan otomatis bukan yang diucapkan.

## Clipper: klip di folder ekspor adalah hard link

Aplikasi perlu file klip di folder proyek (untuk diputar lewat `studio://` dan diunggah), pengguna perlu file bernama
terbaca di folder ekspor. Hard link memberi dua nama untuk satu file tanpa menggandakan ruang; di drive berbeda baru
disalin. Render ulang menghapus file lama momen itu di kedua tempat. Saat proyek diduplikasi, `exportedPath` tidak ikut,
supaya render ulang di salinan tidak menghapus file milik proyek asal.

## Clipper: posisi hook dan banner mengikuti tata letak tiap klip

Versi pertama menyimpan posisi hook sebagai satu angka dan menggesernya saat bentuk klip diganti. Begitu satu klip diberi
tata letak sendiri (misalnya Utuh + blur), hook dan banner **semua** klip ikut pindah dan semuanya perlu dirender ulang.
Sekarang `hook.y` dan `banner.y` bernilai `null` selama belum digeser pengguna, dan `hookY`/`bannerY` menghitungnya dari
tata letak klip masing-masing: di sambungan untuk dua layar, di atas untuk yang lain.

## Clipper: unggahan memakai request_id buatan aplikasi

Unggahan dikirim dengan `async_upload=true` supaya jejaring yang lambat tidak membuat permintaan habis waktu, lalu
statusnya ditanyakan berkala. `request_id` dibuat aplikasi dan dikirim juga sebagai `Idempotency-Key`, karena jawaban
yang hilang di jalan lalu dikirim ulang bisa membuat klip yang sama terbit dua kali.

## Clipper: kamera mengikuti wajah lewat YuNet, dan jalurnya berupa beberapa ramp

Pendeteksi wajahnya YuNet dari OpenCV Zoo (MIT, 230 KB) lewat `onnxruntime-node` yang sudah dipakai penghapus latar
thumbnail. Di prosesor ia butuh sekitar 12 ms per frame, jadi tidak perlu GPU. Keluarannya dibaca sendiri (`detectFaces`):
per sel grid, skor = akar dari `cls × obj`, pusat kotak = sel + offset, ukuran = eksponen keluaran, semuanya dikali
stride. Cara baca ini dicocokkan dengan frame asli sebelum dipakai.

Jalur kamera tidak disimpan per frame. Kamera "tripod berat" hanya sesekali bergerak, jadi jalurnya cukup titik awal dan
beberapa gerak (`TrackRamp`). Bentuk itu punya dua untung: pratinjau dan FFmpeg menghitung rumus yang sama (jumlah ramp
dengan easing smoothstep), dan ekspresi `crop`-nya tetap pendek berapa pun panjang klipnya.

Dua hal yang ditemukan saat menguji dengan video sungguhan:
- Memilih wajah dari satu frame membuat kamera mulai di deteksi palsu yang kebetulan ada di dalam layar, lalu pindah ke
  wajah asli 0,8 detik kemudian. Sekarang wajah dipilih dari dua detik ke depan: yang terlihat minimal 60% waktu.
- `crop` pada 4:2:0 hanya bisa mulai di piksel genap, sehingga pan pelan bergerak bertangga. Layar yang mengikuti wajah
  dikonversi ke 4:4:4 dulu dan memakai `exact=1`, lalu kembali ke 4:2:0 sebelum ditumpuk.

## Clipper: di sumber multi-kamera, kamera melompat di frame pergantian shot

Diuji dengan podcast 854×480 yang sudah diedit dari tiga kamera (dua close-up dan satu shot lebar). Jalur lama hanya
tahu wajah lima kali per detik: beda posisi wajah antar-close-up yang kecil tidak menggerakkan kamera sama sekali, dan
saat pindah ke shot lebar kamera baru bergeser 0,3 detik setelah potongan, dengan pan 0,9 detik melintasi gambar baru.
Sekarang waktu potong sumber dideteksi sendiri (`select='gt(scene,0.25)'` pada laju render; di video uji semua potongan
bernilai 0,34 sampai 0,51 dan tidak ada nilai lain di atas 0,2), lalu jalur disusun per shot dengan lompatan satu frame.
Deteksinya dijalankan pada `fps=CLIPPER_FPS` karena render juga memotong setelah filter itu: waktu yang didapat adalah
waktu frame render pertama dari shot baru, bukan waktu frame sumber. Kilatan memakai sumber warna 16×16 karena `geq`
menghitung per piksel; pada ukuran penuh ia akan memperlambat seluruh render.

## Clipper: zoom adalah potongan langsung, dan kotak kecil membesar dari pojoknya

Video referensi (gameplay penuh dengan facecam di pojok) menonjolkan reaksi dengan membesarkan facecam seketika, lalu
mengecilkannya lagi. Zoom halus per frame butuh ekspresi `scale` yang dihitung tiap frame dan sulit disamakan dengan
kanvas pratinjau. Potongan langsung cukup dengan dua versi layar dan `overlay ... enable=`, dan pratinjau cukup
bertanya `zoomAt(t)`. Kotak kecil membesar dari pojok terdekatnya supaya tidak pernah meluncur melintasi gambar utama.

## Clipper: AI memilih kata untuk efek suara, bukan detik

Model bahasa buruk dalam menebak detik, tetapi baik dalam menunjuk kata ("pop di angka 1%"). Jawabannya berupa nomor
baris dan kata, lalu waktunya diambil dari transkrip Whisper. Bunyi jadi jatuh tepat di katanya, dan jawaban yang
menunjuk kata yang tidak ada bisa dibuang. "Hening sesaat" bukan file bunyi, melainkan lekukan pada volume musik.

## Clipper: pratinjau menyamakan keseimbangan suara, bukan kerasnya

Render meratakan ucapan dengan `loudnorm`; elemen `<video>` di pratinjau tidak bisa dikeraskan di atas 1. Daripada
memasang Web Audio di jalur video, pratinjau mengukur kerasnya
potongan sekali lewat FFmpeg dan menggeser musik serta efek sebesar selisihnya. Yang terdengar di pratinjau lebih pelan
atau lebih keras daripada file jadinya, tetapi perbandingan ucapan, musik, dan efek sama.

## Clipper: pita judul memesan ruang, bukan menimpa gambar

Gaya hook "Pita atas" bukan sekadar kotak putih di atas video: layar-layar disusun ulang di ruang di bawahnya
(`clipArea`), supaya tidak ada bagian gambar yang tertutup dan pembagian dua layar tetap proporsional. Jalur kamera
(`trackKey`) ikut memuat tinggi ruang itu, karena bentuk layar yang berubah mengubah potongan sumbernya.

## Clipper: Fokus suara menyimpan WAV per potongan, bukan filter terpisah di pratinjau dan ekspor

RNNoise dijalankan sekali di main dengan model kecil yang diverifikasi SHA-256, tanpa mengunggah suara pengguna.
Filter `arnndn` menunda seluruh sinyal 480 sampel pada 48 kHz, termasuk campuran suara aslinya. Uji korelasi rekaman
SAPI + bising menemukan delay 10 ms; buang satu frame setelah filter, lalu pad ujungnya agar panjang klip tetap sama.
WAV diratakan volumenya sekali, lalu dipakai langsung di pratinjau dan ekspor agar kedua jalur tidak berbeda hasil.
Saat WAV diputar, sumber video harus dibisukan; seek dan pergantian pilihan harus menghentikan audio sebelumnya.

Kunci cache memakai path sumber (stabil saat duplikasi proyek), batas potongan, kekuatan, dan versi mesin.
Jangan menulis pilihan aktif dari job main karena autosave renderer bisa menimpanya. Renderer hanya mengaktifkan hasil
jika potongan dan kekuatannya masih cocok. Render yang meminta hasil hilang/basi harus gagal dengan arahan proses
ulang atau pilih Asli, agar pilihan Hasil tidak diam-diam menjadi audio asli saat ekspor.


## Clipper: pilihan efek asli memakai kunci isi, bukan jenis generik

Dua meme bisa sama-sama tergolong `impact` tetapi bunyinya berbeda. Simpan `fileKey` SHA-256 pada
cue dan metadata aset, lalu gunakan `clipperSoundKey` yang sama di audition, pratinjau, timeline,
dan ekspor. `kind` hanya mengatur volume/cadangan proyek lama. Salinan WAV per proyek menjaga
pilihan tetap benar setelah proyek diduplikasi atau folder perpustakaan dihapus. Jangan mengganti
file impor yang hilang dengan bunyi sintetis secara diam-diam.

Rekomendasi kategori berasal dari nama, bisa dikoreksi pengguna; belum analisis suara. AI menerima
katalog file yang siap dan memilih kunci persis; kategori Perlu ditinjau dikecualikan. Kata atau
kunci yang dikarang dibuang. Dialog meme memerlukan jeda sesudah kata sepanjang audionya supaya
tidak menumpuk ucapan. Normalisasi/trim hanya sekali melalui pemroses perpustakaan lokal yang sama.


## OpenMotion: sumber HTML/Three.js dan waktu absolut di sandbox lokal

Mode OpenMotion memakai panduan rekonstruksi dan helper Canvas dari upstream Apache-2.0, dengan adapter proyek,
LLM, suara dan ekspor milik Bang Story. Studio/Hyperframes serta penyimpanan kunci upstream tidak dibundel.
Batas dan asal sumber ada di [openmotion.md](openmotion.md).

- Analisis gerak tidak bergantung pada sinopsis baru. Pengguna boleh mengunggah dan menganalisis referensi dulu,
  kemudian menulis cerita sendiri. Bahasa atau aspect ratio tetap mengubah revisi analisis. Suara referensi tidak dibaca.
- Sumber terdiri dari HTML, CSS, setup JavaScript dan fungsi `render(t)`. Pratinjau serta render menjalankan runner
  yang sama; GSAP selalu paused/seek dan transformasi berasal dari waktu absolut. Jangan memakai delta frame,
  timer atau ticker otonom karena seek mundur dan render offline akan berbeda.
- Render mengambil piksel BrowserWindow setelah dua paint, termasuk DOM dan WebGL. Mengambil hanya canvas
  akan membuang judul HTML dan elemen CSS dari hasil akhir.
- Iframe pratinjau tidak mendapat same-origin. Modul file lokal terblokir pada iframe opaque; solusinya endpoint
  khusus `studio://openmotion/` dengan CORS untuk kode renderer publik, bukan menambah `allow-same-origin`.
  CSP melarang jaringan, worker, frame dan formulir dalam runner. Preload hanya dipasang ke main frame, dan IPC
  menolak subframe maupun WebContents render terisolasi.
- Revisi konteks tidak memasukkan ID video yang baru dibuat: hasil render tidak boleh membuat drafnya sendiri
  basi. Narasi, cue suara, durasi, format dan panduan referensi tetap diperiksa. Hash sumber terpisah menolak edit
  dari versi panel lama, dan byte draf dikunci selama render agar edit di tengah proses tidak memasang hasil lama.
- Fixture HTML/GSAP/Three.js dengan seek maju-mundur, portrait/landscape 30/60 fps, error menjelang akhir dan
  pembatalan diuji dengan Chromium dan FFmpeg asli. Alur UI memakai frame MP4 asli tetapi respons AI tiruan;
  itu tidak membuktikan kemiripan rekonstruksi model sungguhan.

Tambahan dari uji 1080×1920: Windows membatasi tinggi awal BrowserWindow ke monitor (terukur 1032 piksel).
`capturePage` lalu hanya memberi area itu; memperbesarnya ke 1920 membuat video melar dan membuang bagian bawah.
Jendela render sekarang memanggil `setContentSize` lagi setelah konstruksi, dan ukuran capture wajib persis sama
sebelum encoding. Uji footer DOM merah di baris 1900 memastikan bagian bawah benar-benar terekam. Emulasi viewport
saja tidak memperbesar surface capture; capture lewat debugger pada jendela tersembunyi juga sempat macet, sehingga
jalur capture tetap memakai API Electron dengan `stayHidden`/`stayAwake`.

### OpenMotion: dissolve tetap mendapat bagian pengamatan dan ekor audio tidak menggagalkan frame

Video petani/kendi 78,6 detik dari pengguna tidak menghasilkan satu pun kandidat cut pada ambang 0,25, meskipun
jelas memuat banyak sudut dan penampang. Rentang OpenMotion sekarang dibatasi hingga 8 detik, dengan lima frame
analisis per bagian. Penyusun menerima tiga frame dari maksimal 12 bagian pilihan (hingga 36 gambar), sedangkan
mode lain mempertahankan batas semula. Model dan panel menyebut bagian pengamatan, bukan mengklaim shot asli.
Revisi OpenMotion v2 meminta analisis lama diulang agar draf tidak memakai bukti jarang dari versi sebelumnya.

Di file yang sama, frame terakhir berada sekitar 78,467 detik tetapi kontainer berakhir 78,6 detik. Mengambil
gambar pada 78,55 detik menghasilkan sukses FFmpeg tanpa JPEG. Pembaca mencoba waktu lebih awal di bagian yang
sama, lalu merekam waktu yang benar-benar dipakai dalam metadata dan label gambar. Tidak boleh mempertahankan
timestamp semula setelah mengganti frame. Uji FFmpeg asli menghasilkan 10 bagian, 50 frame analisis dalam kelompok
40+10, dan 30 gambar untuk penyusun; jawaban AI pada uji ini tetap tiruan.


### Analisis referensi: batas teks dinyatakan di schema dan hasil parsial bisa dilanjutkan

Model router pilihan pengguna mengirim JSON lengkap dengan pengamatan sepanjang 1.312 dan 1.364 karakter.
Validator lama menolak pengamatan di atas 1.000 karakter, padahal schema tidak menyebut batas itu. Batas teks
sekarang berasal dari satu tabel untuk schema dan parser (pengamatan hingga 2.400 karakter). Teks bermakna tidak
dipotong diam-diam. ID dicocokkan dengan bukti decoder, termasuk normalisasi spasi/huruf; urutan respons tidak
boleh menggeser waktu atau path frame. Narasi/catatan opsional bernilai null diperlakukan sebagai teks kosong.

Permintaan diagnosis berisi delapan bagian menghasilkan JSON terpotong; dua bagian menghasilkan JSON lengkap.
Karena itu OpenMotion mengirim maksimal dua bagian/lima frame per bagian dalam satu permintaan. Tidak ada bukti
bahwa parser SSE umum menjadi penyebab, jadi jalur streaming layanan lain tidak diubah.

Metadata aset `referenceWork` menyimpan frame dan bagian valid setelah ekstraksi serta tiap respons. Bagian rusak
dicoba sekali lagi tanpa mengulang bagian yang valid. Kegagalan berikutnya menyediakan tombol Lanjutkan analisis.
Cache harus cocok dengan revisi brief dan ukuran/waktu perubahan file; path/JPEG diperiksa sebelum dipakai.
Pergantian model mempertahankan frame tetapi membaca ulang hasilnya. Hasil parsial tidak menimpa analisis sukses
sebelumnya. Daftarkan pembatalan sebelum menjalankan proses karena cache bisa langsung mencapai permintaan AI.
