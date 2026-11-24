# Changelog

Semua perubahan penting dicatat di sini. Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/),
dan nomor versi mengikuti [Semantic Versioning](https://semver.org/lang/id/): **mayor** untuk perubahan yang merusak
data atau alur lama, **minor** untuk fitur baru, **patch** untuk perbaikan.

Cara menaikkan versi ada di [docs/pengembangan.md](docs/pengembangan.md#versi-dan-rilis).

## [Belum dirilis]

### Ditambahkan
- **OpenMotion: figuran dan karakter anomali.** Tiap klip sekarang ditimbang apakah perlu orang di latar: yang
  menjalani kehidupan tempat itu, yang bereaksi pada kejadian utama, yang membantu tokoh utama, yang memperagakan
  perbandingan, atau satu karakter unik untuk humor kecil. AI boleh memutuskan klip lebih baik tanpa figuran, dan
  alasannya tertulis di panduan gerak. Figuran digerakkan kit sendiri (berjalan, duduk, menonton, membawa barang,
  mengobrol, bekerja, bereaksi), tidak pernah menutupi wajah tokoh utama, benda yang difilmkan, atau label, dan
  tidak ikut menentukan posisi kamera. Figuran yang sama memakai pakaian yang sama di klip lain. Pengaturan baru di
  panel adegan: Figuran (Otomatis/Manual), Kepadatan (Minim, Seimbang, Ramai), Karakter anomali (Otomatis, Nyala,
  Mati), dan Gerak latar (Halus, Sedang, Hidup). Anomali tidak muncul di narasi duka atau pengingat agama.
  Keputusan figuran berangkat dari isi narasi (tempat, kata yang menyebut orang lain, dan kandidat yang wajar ada di
  sana); figuran yang akan menutupi tokoh utama tidak ikut di segmen itu sejak potongan kamera, jadi tidak hilang di
  tengah shot; figuran yang menembus gerobak, pagar, meja, atau bangunan dikembalikan ke AI; dan sepuluh kelakuan
  anomali dipilih menurut tempat serta riwayat pemakaiannya, tidak diulang dalam satu video.
  Semua kandidat wajib dipertimbangkan beserta alasannya; tabrakan juga diperiksa untuk animasi manual.
  Identitas figuran unik dipertahankan saat klipnya disusun ulang. Draf menyimpan durasi per putaran dan status
  validasi; panel memberi peringatan jika adegan terakhir tersimpan meski uji otomatis belum lolos.
- **OpenMotion: cara menjelaskan dipilih dari isi narasi.** Tiap segmen sekarang punya metode visual dan alasannya:
  peragaan tokoh, potong-buka, layar terbagi, simulasi partikel, selang waktu, ledak-urai, tembus pandang, diorama,
  sebab-akibat, evolusi sejarah, perbandingan skala, atau pengungkapan misteri. Tiap metode punya potongan kit
  sungguhan (`kit.cutaway`, `kit.splitScreen`, `kit.particles`, `kit.explode`, `kit.xray`, `kit.arrow`,
  `kit.highlight`, `kit.timeline`, `kit.measure`, `kit.silhouette`, `kit.daylight`, `kit.callout`) dan gerak kamera baru
  `orbit_showcase`; adegan yang memilih metode tanpa membangunnya dikembalikan ke AI.
- **OpenMotion: Kebebasan visual.** Pilihan baru di panel adegan: Setia referensi, Seimbang (bawaan), atau Kreatif.
- **OpenMotion: tidak mengulang pola yang sama.** Penyusun diberi tahu metode yang dipakai dua klip sebelumnya. Tiga
  klip berturut-turut dengan satu metode yang sama, atau tiga segmen berurutan dengan metode, kamera, dan bingkai yang
  sama, dikembalikan ke AI.
- **OpenMotion: uji mutu gambar baru.** Angka di label yang tidak ada di narasi, gambar pucat (benda hampir sewarna
  latarnya), dan lebih dari empat label sekaligus sekarang ditolak.
- **OpenMotion: bunyi ditulis bersama adegannya.** Saat menyusun adegan, AI sekarang ikut menulis daftar bunyi untuk
  tiap kejadian yang digambar kodenya (whoosh saat kamera pindah tempat, pop saat label atau diagram muncul, tick
  tiap hitungan, thud saat benda diletakkan), dengan waktu yang diambil dari kode itu sendiri. Video hasil render
  langsung punya bunyi yang jatuh tepat di framenya tanpa permintaan AI tambahan, dan jumlahnya mengikuti pilihan
  kepadatan (Tenang, Seimbang, Ramai). Adegan lama yang belum punya daftar bunyi tetap bisa diperiksa dengan melihat
  videonya.
- **OpenMotion: close-up benda di tangan ikut membingkai pemegangnya.** Kamera menghitung sendiri jarak supaya benda
  yang dipegang dan seluruh kepala pemegangnya muat di frame, dari sedikit di atas. Sebelumnya close-up di frame potret
  memotong badan dan kepala tokoh. Uji otomatis juga memeriksa wajah yang terpotong tepi frame tiap detik, termasuk di
  shot dekat, dan ukuran kepala di frame potret kini dihitung dengan benar.
- **OpenMotion: bingkai kamera mengikuti cerita.** Tiap segmen sekarang punya bingkai: `face` (wajah), `both` (tokoh
  bersama benda yang dipegang, shot sedang), `object` (benda besar, wajah di luar gambar), atau `detail` (insert: benda
  saja memenuhi frame). Kamera tidak lagi memaksa kepala dan benda kecil masuk satu close-up di frame potret. Saat
  narasi berlama-lama pada benda, AI memotong dari `both` ke `object`/`detail` lalu kembali ke tokoh, tepat di awal
  frasa narator. Untuk insert, kamera mencari sendiri sudut yang mengeluarkan kepala tokoh dari gambar;
  `person.present()` mengulurkan lengan ke arah lensa supaya itu mungkin.
- **OpenMotion: ukuran benda di tangan menyesuaikan.** `person.hold` mempertahankan ukuran asli benda dan hanya
  membesarkan benda yang terlalu kecil untuk layar ponsel (di bawah sekitar 30 cm), paling banyak 1,6 kali. Benda
  lebar yang dipegang rapat ke dada digeser sedikit di telapak supaya tidak menembus badan.
- **OpenMotion: uji bingkai otomatis.** Adegan dikembalikan ke AI kalau benda yang jadi fokus keluar dari frame atau
  terlalu kecil, kalau shot detail masih memuat kepala tokoh, kalau dua shot berurutan hampir sama (jump cut), atau
  kalau kamera melompat di tengah shot.
- **OpenMotion: benda di tangan selalu tegak.** `person.hold(benda, "L"|"R")` menaruh benda di tangan tokoh, sedikit
  lebih besar dari aslinya supaya terbaca di layar ponsel, dan menjaganya tetap tegak apa pun posisi lengannya
  (mangkuk selalu terbuka ke atas). Sebelumnya mangkuk yang disodorkan terlihat dari bawah.
- **OpenMotion: label harus sempat dibaca.** Uji otomatis adegan sekarang mengukur berapa lama tiap teks `kit.label`
  tampil utuh di frame, menghadap lensa, dan cukup besar. Teks butuh 1 detik ditambah 1 detik per 15 huruf; kalau
  kurang, adegan dikembalikan ke AI untuk diperbaiki. Label yang berhitung (tiga teks atau lebih) dikecualikan, dan
  papan yang hanya hiasan diberi `passing: true`.
- **OpenMotion: efek suara dari video.** Video OpenMotion sekarang ikut diperiksa AI untuk dicari bunyinya seperti
  video Higgsfield, jadi panel Musik menampilkan **Cari bunyi video** dan **Periksa ulang semua video** untuknya.
  Sebelumnya adegan OpenMotion tidak punya bunyi sama sekali dan pilihan kepadatan tidak berpengaruh.
- **Periksa ulang bunyi untuk semua format.** Tombol **Periksa ulang semua video** sekarang muncul untuk semua video di
  timeline, termasuk Motion graphics dan Motion kartun 3D, jadi alur efek suara otomatis sama di semua format. Hanya
  Clipper yang tetap punya alurnya sendiri.
- **OpenMotion: kit model 3D bergaya diorama.** Tokoh berkepala bulat putih dengan badan kapsul (polos, berkancing,
  atau batik), peci, rambut, caping atau hijab, kumis, sembilan ekspresi, lengan dan kaki bersendi, plus kebun siap
  pakai: bedengan, tanaman cabai, kendi tanah liat, pagar bambu, rumah desa, pohon, kelapa, papan bertulisan, cangkul,
  langit dengan empat suasana, serta meja, bangku, mangkuk, gelas, gerobak dorong, dan sepeda motor. AI menyusun
  adegan dari model ini, jadi tokohnya sama di setiap klip.
- **OpenMotion: kamera digerakkan aksi.** Tiap segmen narasi sekarang wajib punya aksi tokoh, benda yang jadi fokus,
  dan gerak kamera: mendekat mengikuti benda di tangan, geser antar tokoh, dorong ke wajah, menukik ke bawah tanah,
  atau naik menjauh. Rencananya tampil di Panduan gerak. Adegan yang kameranya diam ditolak dan diperbaiki dulu.
- **OpenMotion: sisipan penjelas cara kerja.** Saat narasi menjelaskan cara kerja, analogi, atau jumlah yang berubah
  seiring waktu, adegan memotong ke diagram datar seperti halaman cetak: latar bermotif (`kit.explainer`), batu bata
  terbelah yang pori-porinya menyala (`kit.brickSection`), panas atau uap yang naik (`kit.heat`), jarum jam
  (`kit.dial`), dan plat teks yang bisa berhitung (`kit.label`). Gerak kamera baru `explainer_insert` berdiri tegak
  lurus dan mendekat pelan.
- **OpenMotion: aturan penataan dari referensi.** Teks dan angka ditempel di benda adegan, bukan popup melayang; tokoh
  menyingkir ke tepi saat benda di belakangnya beranimasi; shot terluas hanya sekali dan di akhir klip; langit
  mengikuti nada cerita (senja saat cerita berbalik ke sisi pahit).
- **OpenMotion: tokoh dan kamera yang hidup.** Tokoh kit sekarang berkedip, bernapas, dan menggeser berat badan
  sendiri; `face(ekspresi, true)` menggerakkan mulut tokoh yang sedang bicara dan kepalanya ikut mengangguk. Shot
  reaksi mengambil wajah dari dekat dan sedikit dari bawah (kepala dan dada memenuhi frame), tiap shot baru masuk
  dengan sapuan cepat, dan lensa selalu sedikit bergerak seperti kamera tangan.
- **OpenMotion: potongan gambar mengikuti ucapan narator.** Tiap segmen harus mulai tepat saat narator memulai frasa
  baru (setelah koma atau akhir kalimat, dari waktu kata hasil Whisper bila ada), dan satu sudut tidak ditahan lebih
  dari sekitar 4 detik kalau ada frasa baru di dalamnya. Rencana yang memotong di tengah frasa ditolak dan diperbaiki.
- **OpenMotion: kamera selalu mencari wajah.** `kit.shot` menaruh lensa di dalam kerucut 45 derajat di depan wajah
  tokoh (tidak dari samping atau belakang, kecuali `fromBehind: true` karena narasinya memang begitu). Kalau tokoh
  berdiri di balik gerobak, meja, atau pagar, kamera naik dan menukik dari atas. Pan dan crane berhenti di sisi tempat
  wajah tokoh utama menghadap, dan lensa tidak pernah berdiri di dalam rumah atau pohon. Adegan yang semua tokohnya
  terlihat dari samping atau belakang ditolak dan diperbaiki otomatis.
- **OpenMotion: cara jalan yang alami dan benda di tangan.** Kaki tokoh sekarang punya lutut, lengan berayun melawan
  kaki, dan langkah dihitung dari jarak tempuh sehingga kaki tidak meluncur. Ada empat gaya: santai, normal, cepat,
  lari; minta lewat kotak arahan ("jalan santai"). Batu bata dan ember ditambahkan sebagai benda yang bisa dipegang.
- **OpenMotion: pakai model 3D buatanmu.** Di dialog rekonstruksi ada **Tambah model .glb** (dari Blender atau
  unduhan, maksimal 4 file). AI memakai model itu kalau cocok dengan ceritanya, dan model tampil di pratinjau maupun
  video hasil.
- **OpenMotion: dunia kota, ruangan, dan penampang penjelasan** di kit: jalan, ruko bertulisan, lampu jalan, ruangan
  dengan jendela dan pintu, serta tanah terbelah dengan kendi berisi air yang turun, akar, dan aliran air.
- **OpenMotion: gambar dinilai terhadap narasinya.** Setelah adegan lolos uji, dua frame dilihat AI sekali. Kalau
  isinya jelas tidak cocok (benda utamanya tidak ada, tokoh tertutup, dunia kosong), adegan diperbaiki dulu.
- **OpenMotion: adegan diuji sebelum kamu melihatnya.** Setelah AI menulis adegan, aplikasi menjalankannya: kalau
  kodenya error, gambarnya kosong, atau tidak ada yang bergerak, AI diminta memperbaiki sampai dua kali dengan
  menyebut apa yang salah. Jawaban AI yang terpotong ikut diulang, dan kepala tokoh yang terpotong tepi frame serta
  bidang hitam yang menutupi gambar ikut diperiksa.
- **OpenMotion: klip berikutnya meneruskan klip sebelumnya.** Sumber adegan klip sebelumnya ikut dikirim, supaya
  tokoh, tempat, dan warnanya tetap sama.
- **Format baru: Clipper.** Video panjang (stream, podcast, tutorial) dipotong jadi klip vertikal 9:16 siap unggah.
  - Sumbernya file dari komputer atau link (YouTube dan situs lain lewat yt-dlp, dipasang sekali dari halaman Clipper).
  - Ucapan ditranskripsi dengan waktu tiap kata: subtitle otomatis situsnya kalau ada, kalau tidak Whisper lokal. Gratis.
  - AI memilih 3 sampai 15 momen terbaik (15 sampai 60 detik) lengkap dengan judul, teks hook, caption, alasan, dan skor.
    Momen juga bisa ditambah sendiri, dan titik Mulai dan Selesai bisa digeser.
  - Tiga bentuk klip: satu layar, dua layar (misalnya facecam di atas dan game di bawah), atau gambar utuh dengan latar
    buram. Posisi tiap layar diatur dengan menyeret kotak di gambar sumber atau gambarnya di pratinjau; tombol *Atur
    otomatis dengan AI* mencari facecam atau pembicaranya. Satu klip boleh punya tata letak sendiri.
  - **Kamera mengikuti wajah**: nyalakan sakelarnya di Tata letak, lalu layar bergeser sendiri saat orangnya pindah,
    seperti ada kameramen. Wajah dicari di komputermu sendiri (model 230 KB diunduh sekali), tanpa kuota AI. Di klip
    dua layar, pilih layar atas atau bawah yang mengikuti.
  - Teks hook (putih, hitam, atau kuning), subtitle yang menyorot kata yang diucapkan, banner gambar, dan nama channel.
  - **Bentuk klip "Kotak kecil"**: satu gambar memenuhi layar (misalnya game) dan gambar kedua jadi kotak di atasnya
    (misalnya facecam di pojok). Kotaknya bisa diseret, diubah ukuran dan bentuknya, dan isinya bisa ditukar.
  - **Bentuk klip "Utuh + hitam"**: seluruh gambar video di atas latar hitam polos, di samping "Utuh + blur". Di kedua
    bentuk Utuh, gambarnya bisa digeser (seret di pratinjau) dan diubah ukurannya (gulir, atau slider di tab Layar).
  - **Pita judul**: gaya hook "Pita atas" menaruh teks hook sebagai judul di pita putih di atas layar, dengan gambar
    klip disusun di bawahnya.
  - **Zoom**: tandai bagian klip yang di-zoom, atau minta *Saran zoom dari AI*. Gambar melompat lebih dekat di punchline;
    di bentuk Kotak kecil, kotaknya yang membesar saat reaksi lalu kembali kecil.
  - **Tab Suara**: *Saran efek suara dari AI* memasang dentuman, pop, klik, ding, riser, whoosh, atau hening sesaat tepat
    di kata yang cocok, lengkap dengan alasannya. Tiap efek bisa didengar, digeser, diganti, atau dihapus.
  - **Musik latar untuk klip**: buat musik dari aplikasi atau pilih file sendiri. Musik masuk pelan setelah kalimat
    pembuka, menghilang di momen hening, dan mengecil di akhir klip. Pratinjau memutar musik dan efeknya.
  - **Timeline klip** di bawah pratinjau, seperti di editor: baris Subtitle, Zoom, Efek suara, dan Musik. Geser efek dan
    zoom, tarik tepi zoom, geser batang musik untuk mengatur kapan musik masuk, dan klik untuk memindahkan playhead.
  - **Terjemahan**: subtitle bisa diterjemahkan ke bahasa lain dan tampil sebagai baris kedua, atau menggantikan aslinya.
  - Render MP4 1080×1920 per klip atau semuanya sekaligus, tanpa watermark, tersimpan di folder ekspor.
  - **Unggah lewat Upload-Post** (opsional): pasang kuncinya di Pengaturan, pilih profil, lalu terbitkan klip ke TikTok,
    Instagram Reels, YouTube Shorts, dan Facebook Reels dari panel Terbitkan. Hasil per jejaring tercatat di klipnya.
- **Preset cerita "Kisah hikmah / kampung"** untuk Motion kartun, diambil dari analisis video referensi.
  - Pembuka dolly mundur, montase masalah dengan whip, top shot untuk klimaks, dan penutup yang mengulang gambar pembuka.
  - Potongan cepat setiap 1,5–3 detik.
  - Kartu di dunia 3D: lencana nama saat tokoh disebut pertama kali, kalender atau jam untuk waktu menunggu, dan hitungan
    seperti "3x".
  - Kalau dipilih di langkah Ide sebelum menulis naskah, naskah ikut memakai bentuk ceritanya: benda yang dibenci,
    pembela yang diam, tiga masalah, lalu pembalikan dan penutup yang hening.
- **Menu Gaya narasi di Motion kartun** (langkah Ide), seperti di Hikmah. Pilihannya: Kisah perumpamaan / hikmah,
  Misteri, Haru, Komedi sehari-hari, dan Perjuangan. Kalau gaya kamera Otomatis, kamera ikut menyesuaikan gaya narasi.
- **Gaya narasi "Kisah perumpamaan" di Hadis & Hikmah.** Kisah kampung rekaan yang jelas diucapkan sebagai
  perumpamaan, lalu hadis dikutip apa adanya. Kisahnya tidak berlatar zaman Nabi dan tidak memberi kata-kata kepada Nabi
  atau sahabat. Animasinya ikut berpola: potongan cepat, tampilan dari atas, kalender atau jam, lencana nama, dan
  tokoh tetap tanpa wajah.
- **Transisi otomatis sesuai narasi** di panel Transisi (Editor). Satu tombol memilih transisi untuk semua
  sambungan dari kalimat pembuka tiap klip: lompatan waktu, pindah tempat, jawaban, kejutan, urutan poin, atau
  kalimat yang menyambung. Alasannya ditampilkan per sambungan. Tidak memakai kuota AI dan tidak mengubah durasi.
- **Properti bawaan baru di Motion kartun**: truk, pickup, ambulans, ekskavator, batang kayu, dan arus lumpur
  (longsor atau banjir bandang). AI tidak lagi merakit kendaraan dari kotak-kotak yang sulit dikenali.
- **Angka menempel pada benda di Motion kartun** (dari video referensi satir data). Benda baru: papan harga, karung
  uang, celengan, tumpukan uang (bisa dibesarkan jadi gunung uang atau utang), dan batang grafik yang tumbuh. Tulisan
  juga bisa ditaruh di sisi truk, peti, lapak, gerobak, dan papan nama gedung ("SD NEGERI 01"). Nilai yang berubah
  ditulis "lama>baru" dan papannya berbalik tepat di kata narasinya. Berlaku di gaya 3D dan flat.
- **Gaya narasi "Andai-andai (satir data)"** dan pola kamera "Andai-andai / satir data" di langkah Ide Motion kartun:
  dibuka "semisal…", beberapa perubahan nyata, satu masalah besar, lalu kembali ke kenyataan. Kameranya mundur dari
  benda berangka, menyapu antar contoh, naik menyusuri angka raksasa, dan mundur jauh di penutup. AI hanya memakai
  angka yang kamu tulis di ide.
- **Layangan dan burung bawaan di Motion kartun.** Layangan punya benang dan gulungan yang dipegang tokohnya, bisa
  naik dari tanah atau menukik tepat di kata narasinya, dan bergoyang ditiup angin. Burung terbang sambil mengepak.
- **60 fps untuk animasi kode** (Hadis & Hikmah, motion graphic, editorial). Chip "Gerak super mulus · 60 fps" ada di
  dialog Animasi dari naskah. Render jadi 2x lebih lama dan hanya berlaku untuk animasi yang dibuat setelah chip
  dinyalakan. Dialog ekspor otomatis mulai di 60 fps kalau ada klip 60 fps.
- **Cuaca badai** di Motion kartun: hujan lebih gelap dengan kilat yang menyambar. Bunyi petir ikut diputar kalau pustaka
  bunyi kamu punya file Petir. Cuaca ini bisa diminta lewat chat ("jadikan badai").

### Diperbaiki
- **Pratinjau OpenMotion terkunci dengan "Pratinjau terlalu lama menggambar".** Pratinjau tidak lagi menunggu
  penggambaran layar yang tidak pernah datang (panel tertutup, tergulir, atau jendela di latar), dan satu bagian yang
  lambat tidak lagi mengunci seluruh pratinjau: geser ke waktu lain dan ia pulih sendiri.
- **Cari bunyi video gagal pada klip panjang.** Pemeriksaan bunyi kadang meminta satu cuplikan tepat di akhir video,
  yang kosong, sehingga seluruh video gagal dengan pesan "Bukti gambar tidak valid atau terlalu besar". Cuplikan
  sekarang berhenti sedikit sebelum akhir dan cuplikan kosong dilewati.
- **OpenMotion gagal dirender di layar berskala 125% atau 150%** ("Frame OpenMotion tidak sesuai ukuran output").
  Jendela render sekarang menyesuaikan skala layar, jadi ukuran frame selalu pas.
- **Efek narator sekarang benar-benar terdengar di pratinjau.** Sebelumnya, setelah memilih efek di tab Suara, pratinjau
  tetap memutar suara tanpa efek (efeknya baru terdengar di hasil ekspor), walau tulisannya "Efek aktif di pratinjau".
  Sekarang pratinjau langsung berganti begitu efeknya siap, termasuk saat kembali ke Natural.
- **Motion kartun: gambar sekarang mengikuti benda dan aksi di narasi.** Contoh kasusnya adegan main layangan yang
  tampil sebagai tokoh berdiri dan mengobrol:
  - Gaya flat sekarang menggambar semua benda yang disusun AI. Sebelumnya benda rakitan AI (layangan, gulungan
    benang, burung) dibuang diam-diam, jadi yang tersisa hanya tokohnya.
  - Shot berdua memuat kedua tokoh. Di video 9:16, tokoh kedua tadinya jatuh di luar frame.
  - Kamera gaya flat ikut memuat benda yang sedang ditunjuk, dilihat, atau digerakkan di shot itu.
  - Barang yang "selalu dibawa" tokoh (misalnya HP) disimpan di adegan yang tangannya dipakai untuk hal lain: main
    layangan, lari, bermain, ibadah.
  - Kalimat narasi tidak lagi ditulis ulang di layar sebagai kartu yang menimpa kepala tokoh; caption sudah
    menampilkannya. Catatan kritikus sekarang meminta isi kalimatnya digambarkan, bukan ditulis.
  - Kartu tulisan yang terlalu panjang dikecilkan atau dipecah dua baris, dan kepala tokoh turun ke bawah tulisan.
  - Video lama: klik "Buat video" lagi untuk memunculkan benda yang hilang. Untuk layangan bawaan dan tangan kosong,
    klik "Susun ulang" dulu.
- **Motion kartun, dari tes dengan cerita video referensi:**
  - Shot dari balik bahu tidak lagi menutupi wajah lawan bicara dengan gumpalan hitam, terutama di video 9:16.
  - Klimaks tidak lagi berisi shot dari atas berturut-turut; hanya satu yang tersisa, sisanya dari dekat tanah.
  - Kendaraan diambil dari samping dan utuh, bukan dari ujung depannya.
  - Kamera tidak lagi berdiri di belakang benda besar di tepi adegan (frame gelap satu warna).
  - Shot lebar ke sebuah benda ikut memuat orang-orang di sampingnya.
  - Lencana nama menggantung di atas kepala tokohnya, dan kartu kalender sekarang besar dan terbaca.
  - Motor dan sepeda yang ditambahkan otomatis tidak lagi menghadap kamera dari depan.
  - Tokoh yang duduk sekarang duduk di atas kursi, bangku, atau sofa terdekat, bukan di tanah di depannya.
  - Benda di atas meja tidak lagi mengambang beberapa sentimeter, dan pajangan dinding tidak jatuh ke lantai.
  - Adegan malam lebih terang, jadi batu dan tokoh berbaju gelap tetap terbaca.
  - Kamera yang menyorot sebuah benda tidak lagi berakhir di depan wajah buram orang yang berdiri di dekatnya.
  - Benda panjang (arus lumpur, pickup) tampil lebih besar di video 9:16.
  - Tokoh yang diam sekarang bergoyang pelan dan memantul saat berbicara, dan AI diminta memberi tiap shot satu
    aksi kecil, supaya tidak ada yang berdiri mematung.
- **Animasi bagian panjang tidak lagi gagal dengan "terlalu lama menggambar satu frame".** Bagian 25 detik ke atas
  dengan adegan ramai (paling sering klip hadis) dulu gagal beberapa detik setelah "Memeriksa kode animasi", berapa
  kali pun diulang. Penyebabnya pemeriksaan awal, bukan kodenya.
- **Render bagian yang sangat panjang tidak lagi terpotong batas 10 menit** tepat sebelum selesai. Batas waktunya
  sekarang mengikuti panjang bagian.
- **Kartu hadis yang panjang sekarang terbaca.** Hadis panjang tidak lagi dikecilkan sampai jadi tembok teks. Kartunya
  tampil per halaman (misalnya "2/4") dengan huruf besar, dan berganti halaman mengikuti kata yang sedang dibacakan.
  Klip Hikmah lama perlu dirender ulang supaya ikut berubah.
- **Animasi Hikmah yang jadi satu warna polos** (kuning atau krem menutupi seluruh gambar). Penyebabnya butiran debu
  melayang yang ukurannya salah dibaca, sampai tiap butir menutupi layar. Klip yang sudah telanjur polos perlu dibuat
  ulang.
- **Animasi Hikmah yang hampir kosong diperbaiki otomatis.** Sesudah render, aplikasi mengukur seberapa kosong
  gambarnya. Kalau sebagian besar frame hanya latar polos, AI diminta menulis ulang satu kali dan hasil yang lebih terisi
  yang dipakai. Ini memakai satu panggilan AI tambahan saat terpicu.
- **Sekeliling Motion kartun tidak lagi kosong.** Isi sekeliling (rumah, pohon, bukit, tiang) sekarang selalu digambar,
  walaupun AI mematikannya.
- **Properti tidak lagi melayang.** Papan dan benda yang terangkat tanpa penopang otomatis turun ke tanah atau ke benda
  di bawahnya. Berlaku juga untuk adegan lama saat dirender ulang.
- Saran AI gaya Kartun harian tidak lagi memilih **Parkiran kantor** untuk cerita di kampung, gang, atau depan rumah.
- Close-up tokoh yang **duduk** di Motion kartun tidak lagi memotong wajahnya. Kamera sekarang membidik kepala yang lebih
  rendah saat tokoh duduk.

### Ditambahkan
- **Motion kartun lebih rapi komposisinya.**
  - Properti yang menutupi wajah tokoh (papan, gerobak, tanaman) otomatis disembunyikan di shot itu.
  - Tokoh yang berjalan otomatis diikuti kamera dari depan (front tracking), supaya wajahnya tetap terlihat.
  - Over-the-shoulder juga dipakai saat tempat atau benda di sekitar tokoh perlu terlihat.
  - AI menambahkan benda yang tersirat dari narasi tanpa diminta. Contohnya kurir: motor, tumpukan kardus paket, dan
    tokoh memegang kotak paket. Kalau AI lupa, aplikasi menaruhnya sendiri di belakang tokoh.
  - Benda bawaan baru **Kotak paket** di panel pemeran.
- **Motion kartun lebih halus.**
  - Tepi gambar 3D selalu dihaluskan saat render: dirender 1,5x lebih besar lalu diperkecil. Garis tinta dan kabel
    tidak lagi bergerigi. Render sekitar 1,5x lebih lama.
  - Pilihan baru **"Gerak super mulus · 60 fps"** di panel Motion kartun. Gerakan dirender 60 frame per detik, dengan
    waktu render sekitar 2x lebih lama.
  - Dialog ekspor otomatis memilih 60 fps kalau proyek punya klip kartun 60 fps.
- **Gaya visual "Stickman komik".** Komik 2D datar: garis hitam tebal yang rata, warna rata, dan latar sederhana
  yang rapi, tanpa kesan lukisan atau realistis.
  - Kepala putih bulat dengan alis dan mulut yang ekspresif.
  - Rambut, kumis, dan jenggot dari deskripsi pemeran ikut digambar.
  - Baju berwarna rata di badan dan kaki.
  - Lengan garis hitam dengan tangan sarung putih.
- **Menu di tombol "Generate gambar" Storyboard.** Pilihannya:
  - **Yang belum ada:** perilaku lama.
  - **Generate ulang semua:** prompt tetap, versi lama tetap tersimpan.
  - **Visual kreatif semua klip, "Biar AI pilih":** AI menulis ulang visual semua klip dan memilih sendiri klip yang
    jadi perbandingan, peta, diagram, atau angka besar (sekitar 1 dari 4), lalu semua gambar dibuat ulang.
  - **Adegan biasa tanpa teks:** visual semua klip ditulis ulang tanpa tulisan, lalu dibuat ulang.
- **Suara punchline (dua suara dalam satu video).** Beberapa kata yang lucu atau dramatis bisa dibacakan suara kedua
  yang berat, lambat, dan dramatis, seperti punchline di video cerita gameplay.
  - Di tab Kalimat, tombol 🎭 **Berat** di tiap kalimat membuka pemilih kata. Pilihan cepatnya **2 kata terakhir**,
    **4 kata terakhir**, dan **Semua**; tiap kata juga bisa diklik satu per satu. Tombolnya menunjukkan jumlah kata
    yang ditandai ("Berat · 2 kata").
  - "Tandai dengan AI" memilih 2–4 kata paling kuat di kalimat yang cocok (bukan kalimat pertama, tidak dua kalimat
    berturut-turut, sekitar satu tiap 5–8 detik) tanpa mengubah naskah. Naskah Roblox Story baru langsung ditulis AI
    dengan tanda 2–4 kata.
  - Dengan Gemini, narator dan suara berat direkam dalam satu kali jalan (dua pembicara), jadi intonasinya menyambung.
    Pilih suaranya di "Suara berat" (bawaan Algenib). Dengan ElevenLabs, punchline memakai suara narator yang sama.
  - Punchline dibacakan kata demi kata seperti di video referensi: kata pertama masih "besar" di nada suaranya sendiri,
    tiap kata berikutnya lebih rendah dan lebih berat, dengan jeda pendek di antaranya (paling panjang sebelum kata
    terakhir). Waktu kata caption mengikuti tiap kata.
  - Dentuman bass masuk tepat di kata kedua dan meluncur turun sampai punchline selesai, lalu memudar sekitar setengah
    detik sebelum narator lanjut. Suaranya juga diberi bass tebal dan gema ringan.
  - Punchline dicari langsung di suaranya (bunyi dan nada suara berat), bukan dari waktu kata, jadi seluruh punchline
    terkena efek dan suara narator tidak ikut. Jeda di sekitar punchline dirapatkan.
  - Efek narator (misalnya "Cepat & Tinggi") tidak lagi dipasang di punchline, supaya suara berat dan dentuman bass-nya
    tidak ikut dinaikkan nadanya atau dipotong bass-nya.
  - Mengubah tanda punchline membuat narasi perlu direkam ulang (tidak cukup disinkronkan). Tombol "Rekam ulang narasi"
    ada di panel itu juga.
- **Efek narator "Cempreng".** Suara narator dibuat kecil, tinggi, dan tajam seperti narator video cerita gameplay:
  nada dan warna suaranya naik 6 semiton tanpa mengubah kecepatan, lalu ditajamkan. Dibuat untuk suara cowok yang
  tenang: paling mirip dengan Puck, gaya Natural, kecepatan 1×. Punchline suara berat tidak ikut terkena.
- **Efek narator "Cepat & Tinggi".** Nada naik sedikit tanpa mengubah durasi, suara lebih renyah dan padat. Proyek
  Roblox Story baru memakainya bersama gaya "lively" dan kecepatan 1,2×.
- **Referensi audio mengenali suara punchline.** Kalau video referensi memakai suara kedua yang berat untuk kalimat
  pendek, hasil analisis menyarankan suara Gemini yang paling mirip dan ikut diterapkan bersama gaya narator.
- **Gaya visual "Stickman berisi".** Kepala putih bulat khas stickman (mata titik, alis dan mulut sederhana, tanpa
  rambut) di atas badan kartun yang proporsional dengan baju lengkap: jaket, kaos, celana panjang atau rok, sepatu,
  dan tangan bulat putih. Latarnya dilukis detail dengan cahaya hangat. Cocok untuk drama keluarga dan kisah
  sehari-hari.
  - Berbeda dengan gaya stickman lain, umur dan bentuk badan dari deskripsi pemeran (anak, ramping, gemuk, tinggi)
    tetap dipakai, dan pemeran dibedakan dari baju serta aksesorinya.
  - Rambut dari deskripsi pemeran digambar di atas kepala putih (pendek, berantakan, jabrik, panjang, kuncir, sesuai
    warnanya). Pemeran yang deskripsinya tidak menyebut rambut tetap botak.
- **Pemeran otomatis sinkron dengan klip.**
  - Pemeran baru langsung tercentang di "Pemeran di klip ini" pada setiap klip yang prompt visual, cerita, atau gambar
    lanjutannya menyebut namanya.
  - Mengganti nama pemeran mengganti nama itu di prompt visual, cerita, dan gambar lanjutan semua klip setelah kolom
    nama ditinggalkan. Narasi tidak ikut diubah.
  - Mengedit prompt visual yang menyebut nama pemeran juga mencentangnya.
  - Saat gambar dibuat, setiap pemeran yang disebut di prompt gambar itu ikut dikirim sebagai referensi walau belum
    tercentang.
  - Centang tidak pernah dilepas otomatis.
- **Roblox Story: saran gambar AI, perpustakaan meme, dan bunyi pop.** Di tab Kalimat, "Saran gambar dari AI" memilih kalimat yang
  paling terbantu oleh gambar dan memberi idenya. Tiap ide bisa dicari gratis di Google Gambar (salin, lalu Tempel) atau dibuat dengan AI
  gambar; hasilnya otomatis menempel ke kalimatnya. Tombol Meme membuka perpustakaan meme pribadimu yang berlaku untuk semua proyek
  (tambah file sekali, atau simpan gambar tempelan dengan tombol bintang). Setiap gambar yang muncul kini berbunyi pop, dan bunyinya
  bisa digeser atau dihapus di jalur Efek suara seperti efek otomatis lain.
  Gambar yang dibuat dengan AI berbentuk kotak (1:1), seperti kotak gambar di tengah video cerita gameplay.
- **Roblox Story: gambar per kalimat dan caption sekalimat.** Tab Kalimat di Editor menampilkan narasi kalimat demi kalimat dengan
  detiknya. Tiap kalimat bisa diberi gambar atau meme (pilih file, tombol Tempel, atau Ctrl+V untuk kalimat yang sedang diputar) yang
  muncul di tengah layar dengan animasi naik dan memudar, tampil 1 sampai 3 kalimat, dan ikut bergeser kalau narasi direkam ulang.
  Pilihan "Kata per caption" mendapat opsi Kalimat: satu kalimat utuh per caption, bawaan untuk proyek Roblox Story.
- **Format Roblox Story.** Tab baru di beranda: AI menulis naskah bercerita, narator membacakannya, caption tampil di atas dengan huruf
  kartun tebal, dan rekaman gameplay-mu diputar di belakang seluruh video. Rekaman dipilih di Storyboard atau Editor › Latar (MP4, MKV
  dari OBS, MOV, WebM; format yang tidak bisa diputar langsung diubah ke MP4 sekali), lalu atur mulai dari detik berapa, volume suara
  game (ikut turun saat narator bicara), dan bagian mana dari rekaman lebar yang tampil di video vertikal. Rekaman berlanjut dari klip ke
  klip dan diulang kalau lebih pendek dari narasinya; klip yang punya gambar sendiri tetap menampilkannya.
- **Referensi audio.** Di Editor › Musik, pilih video atau file audio yang audionya ingin kamu tiru. Gemini mendengarkannya seperti
  sound designer: karakter vokal (kejernihan, intonasi, tempo, jeda, penekanan, kompresi/EQ/reverb), musik latar (genre, BPM, instrumen,
  perubahan intensitas per detik), daftar efek suara beserta fungsinya, mixing dan ducking, serta psikologi suaranya. Loudness diukur
  langsung oleh aplikasi (LUFS, rentang, puncak). Hasilnya bisa diterapkan per bagian: gaya narator (termasuk gaya baca baru
  "Referensi" yang ditulis dari suara narator video itu), prompt musik untuk Suno, volume musik dan ducking, serta kepadatan efek suara.
- **Kamera "Ikuti target" per shot di Motion kartun.** Di daftar shot ada pilihan "Ikuti <tokoh>" dengan mode Dari
  belakang, Dari depan, Dari samping, atau Lewat bahu.
  - Kamera berjalan bersama tokoh selama shot. Arahnya mengikuti arah jalan tokoh, atau arah hadapnya kalau tokoh
    diam.
  - Mode **Dari belakang** memperlihatkan punggung tokoh dan jalan di depannya, dan tokoh digambar dari belakang.
  - Mode **Dari depan** mendahului tokoh dan menatap wajahnya.
  - Mode **Dari samping** berjalan sejajar dengan tokoh yang terlihat dari samping.
  - Mode **Lewat bahu** menampilkan kepala dan bahu tokoh besar dan buram di pojok, dengan subjek shot tetap tajam,
    atau jalan di depan kalau tidak ada subjek lain.
  - Framing tetap mengatur besar tokoh, dan gerak push atau dolly tetap mendekat atau menjauh.
  - Bisa juga diminta lewat chat, misalnya "shot 2 ikuti Ujang dari belakang".
  - AI penyusun memakainya untuk shot perjalanan.
  - Di gaya Datar 2D, kamera menggeser mengikuti tokoh.
- **Ubah lewat chat di panel Motion kartun.** Ketik pesan singkat seperti "bikin senja keemasan", "tambah bendera
  dan lampion", atau "shot 3 lebih dekat". Adegan yang sudah disusun langsung berubah di pratinjau, sedangkan tokoh,
  gerak, waktu, dan shot lain tetap sama.
  - AI tidak menyusun ulang adegan. AI hanya mengembalikan daftar ubahan kecil, yaitu cahaya per shot, cuaca,
    dekorasi tempat, wilayah, benda baru atau dihapus, kamera per shot (framing, gerak, putar, miring, transisi),
    panggung polos, kartu, efek, dan orang latar. Aplikasi lalu menerapkannya ke rencana yang tersimpan.
  - Tiap pesan ditandai "Jadi" atau "Belum" (kalau permintaannya butuh Susun ulang). Riwayat chat tersimpan per klip,
    dan "Batalkan" mengembalikan versi sebelumnya (sampai 12 langkah).
  - Ada tombol cepat untuk suasana, dekorasi, dan kamera, pilihan "Langsung buat video setelah diubah", dan
    "Terapkan juga ke semua klip".
  - Berlaku untuk gaya 3D maupun Datar 2D.
- **Gaya Datar 2D lebih hidup**, dengan hukum kartun panggung dari skill bang-motion (MIT):
  - Dekorasi dari chat atau AI ikut dilukis: bendera, lampion yang menyala di malam hari, pohon kelapa, pisang,
    tiang listrik, motor dan sepeda parkir, bangku, pot, lapak, dan gerobak.
  - Cuaca juga dilukis: mendung, kabut, dan hujan.
  - Burung lewat, debu di sorot lampu dan papan tulis, serta daun kelapa bergoyang.
  - Senja keemasan menghangatkan seluruh tempat, tidak hanya langitnya.
  - Pindah tempat dengan transisi glide memakai geser singkat (keluar 0,28 dtk, masuk 0,42 dtk, sekitar 5% lebar
    layar, blur tipis).
  - Shot wide dibuat lebih dekat, jadi tokoh sekitar sepertiga tinggi frame.
- **Gaya Datar 2D untuk Motion kartun 3D.** Pilihan keempat di "Gaya tokoh", dibuat dari analisis video cerita
  animasi datar.
  - Rencana adegannya sama dengan gaya 3D (tokoh, Pemeran & tempat, bunyi, chat, label, kritikus, dan Sempurnakan
    otomatis tetap berlaku). Bedanya, gambarnya dilukis 2D di komputer ini: panggung dilihat dari depan lewat lensa
    panjang, tokoh berkepala bulat dengan warna kulit, dan bayangan lembut di kaki.
  - Latar lukisan per tempat:
    - sawah di bawah gunung;
    - jalan kampung dengan rumah, pohon kelapa, dan marka jalan;
    - kamar gelap dengan lampu gantung yang menyorot tokoh;
    - kantor, pasar, kota, pantai, dan hutan.
  - Tiap shot bisa berpindah ke panggung polos: panggung gelap bersorot lampu, papan tulis hijau, atau kertas hangat.
  - Kartu info baru:
    - balon ucapan dan gelembung pikiran (berisi gambar benda);
    - label harga atau waktu ("Rp 30 JUTA", "2 TAHUN KEMUDIAN");
    - grafik naik atau turun yang tergambar sendiri;
    - catatan tempel, kalender musim, dan baris tulisan papan tulis;
    - buku dengan kalimat yang dilingkari, dan perbandingan "ini, bukan itu".
  - Transisi cut, fade, dan whip (sapuan ke samping dengan blur). Caption otomatis diatur tiga kata di sekitar 74%
    tinggi layar.
  - Saran ide AI dan Saran AI pemeran mengikuti gaya ini: cerita kehidupan sehari-hari dengan satu pilihan dan satu
    benda kunci.
- **Saran AI untuk ide, sudut pandang hadis, serta pemeran & tempat.**
  - Tombol "Saran ide dari AI" di bawah kotak ide (Cerita / edukasi dan Motion kartun 3D), di halaman depan dan di
    langkah Ide. Ada enam ide, masing-masing dengan judul, sudut unik, dan alasan penonton mau menonton sampai habis.
    Klik satu ide untuk mengisi kotak ide.
  - Ide Motion kartun 3D mengikuti gayanya: gaya Keseharian mendapat cerita POV kantor, gaya lain mendapat kisah nyata
    yang mengejutkan.
  - "Minta saran lain" tidak mengulang judul yang sudah tampil, dan tiap permintaan memakai tiga sudut acak supaya
    hasilnya selalu baru. Kalau kotak ide sudah berisi, semua saran dibangun dari tema itu.
  - Hikmah hadis mendapat "Saran sudut pandang dari AI" untuk hadis yang dipilih: untuk siapa videonya dan kenapa mereka
    butuh. AI hanya menerima ringkasan dan tema hadis, tidak pernah menulis atau mengubah teks hadis.
  - Panel Pemeran & tempat mendapat tombol "Saran AI". Tombol ini merancang tempat beserta isinya, lalu tokoh dengan
    peran, baju, warna, aksesori (kacamata, kumis, jenggot, tanda pengenal), dan barang bawaan masing-masing. Hasilnya
    ditinjau dulu sebelum menggantikan pilihan yang ada.
  - Kolom baru "Isi tempat" per tempat, misalnya "meja bos dengan piala, kalender GAJIAN". AI menata benda di set
    sesuai catatan itu, supaya kantor di cerita yang satu berbeda dari cerita lain.
- **Ekspresi tenang dan kantor yang hidup untuk gaya Keseharian.**
  - Empat wajah baru yang tenang: calm (mata bulat, mulut kecil), oh (kaget kecil), worried (ragu), dan tired (bosan).
  - AI diminta berakting wajar dan mengikuti narasi kalimat demi kalimat.
  - Kaget, tertawa, menangis, gugup, dan kesakitan hanya sekali per tokoh per adegan. Kalau lebih, sisanya otomatis
    diredam, misalnya kaget kedua menjadi "oh" dan tawa kedua menjadi senyum lebar.
  - Tiap shot di kantor, lobi, pantry, ruang rapat, dan parkiran berisi rekan kerja di belakang tokoh utama: beberapa
    berdiri dan beberapa berjalan lewat. Kalau AI lupa, aplikasi menambahkannya.
  - Tokoh utama tetap paling dekat dan paling besar.
  - Rekan yang berjalan di latar tidak menambah bunyi langkah.
  - Adegan lama ikut berubah saat dirender ulang, tanpa perlu disusun ulang.
- **Sempurnakan otomatis untuk Motion kartun 3D.** Tombol baru di panel Motion kartun 3D.
  - Video sekarang dinilai kritikus AI.
  - Lalu sampai 3 putaran: susun ulang dari catatan kritikus, render, dan nilai lagi. Berhenti begitu lulus.
  - Versi dengan nilai terbaik yang dipasang ke klip. Versi lain tetap ada di riwayat.
- **Penyusun adegan memakai rubrik kritikus sejak awal.** Ini termasuk:
  - wajah tidak tertutup;
  - subjek tetap di dalam bingkai;
  - tiap kalimat narasi tampil saat diucapkan.
- **Susun ulang dengan catatan kritikus memperbaiki, bukan mengulang dari nol.** AI menerima rencana yang dirender beserta
  nilai, kalimat yang belum tampil, dan perbaikan dari kritikus. Shot yang sudah bagus tetap dipertahankan.
- **Pemeran & tempat untuk Motion kartun 3D.** Panel baru di langkah Ide, di bawah gaya kamera.
  - Pilih tempat yang boleh dipakai, maksimal 8. Kalau kosong, AI tetap memilih sendiri.
  - Rancang tokoh sendiri:
    - nama dan perannya di cerita;
    - baju, motif, rambut atau topi, dan badan;
    - warna baju, motif, rambut, dan celana atau rok;
    - tanda pengenal, kacamata, kumis, dan jenggot.
  - Pratinjau tiap tokoh tampil dalam gaya tokoh proyek.
  - AI menyusun setiap adegan sesuai narasi memakai tokoh dan tempat itu. Tempat di luar pilihan dipindah ke tempat pertama
    yang dipilih.
  - Bisa disimpan ke **Pustaka** untuk video berikutnya, atau diekspor dan diimpor sebagai file JSON.
- **Bawaan tetap, kacamata, dan kumis per tokoh** di panel Pemeran & tempat.
  - Bawaan: amplop cokelat, tumpukan berkas, map, papan klip, kertas, laptop, HP, tas kerja, tumbler, gelas kopi, kotak
    bekal, koper, kantong uang, tongkat, atau lentera. Tokoh memegangnya di setiap shot yang tangannya kosong.
  - Kacamata: bulat, kotak, kacamata hitam, atau bingkai tebal.
  - Kumis: tebal, tipis, lengkung (ujung naik), atau lebat. Warna kumis dan jenggot mengikuti warna rambut.
  - Enam bawaan baru juga bisa dipilih AI di rencana adegan: amplop, berkas, papan klip, tas kerja, tumbler, kotak bekal.
- **Empat tempat baru:**
  - **ruang bos**: meja besar, kursi kulit, jendela kota, rak buku, sofa, papan DIREKTUR;
  - **pantry**: meja dapur dengan mesin kopi, kulkas, dispenser, meja kopi, catatan "cuci gelasmu";
  - **kamar kos / rumah**: kasur, lemari, kipas angin, jendela atap tetangga, kalender gajian;
  - **parkiran kantor**: gedung kantor, deretan motor, pos satpam dengan palang.
  - Perabot barunya juga bisa dipakai di rencana adegan.

### Diperbaiki
- Langit-langit ruangan di Motion kartun 3D tidak lagi hitam, dan lantai tidak lagi terputus abu-abu. Keduanya kini
  menyambung melewati dinding keempat, tempat kamera lebar berdiri.

### Diubah
- **Motion kartun 3D tidak lagi selalu di jalan kota Eropa yang sama.** AI memilih wilayah tiap tempat dari cerita
  (Nusantara, Timur Tengah, Asia Timur, modern, Eropa), cuacanya (cerah, mendung, berkabut, hujan), dan isi pinggir jalannya.
  Arsitektur, pohon, tiang listrik, lapak, motor, dan kerumunan dibangun untuk wilayah itu. Setiap proyek mendapat susunan
  kotanya sendiri, dan tempat yang sama tetap sama antarklip dalam satu cerita (`animations/cartoon-world.json`).
- **Tokoh tiap cerita berbeda.** Bentuk kepala per tokoh diambil dari proyek. Ada penutup kepala baru (hijab, peci, caping,
  rambut panjang, sanggul, botak), kacamata, janggut, dan dua bentuk badan (ramping, jangkung). Kerumunan berpakaian sesuai
  wilayah, bukan topi tinggi dan bonnet di mana-mana.
- **Semak buram di depan lensa dihapus.** Semak itu sering menutup seperempat frame.

- **Satu proyek, satu jenis animasi.** Proyek Motion kartun 3D tidak lagi menawarkan Animasi kode dan Motion graphic
  editorial, dan proyek Motion graphics atau Hikmah tidak lagi menawarkan Motion kartun 3D, supaya klip 2D datar tidak
  tercampur dengan klip 3D. Proyek cerita biasa tetap bisa memakai keduanya. Aturan ini juga dijaga di proses utama.

### Ditambahkan
- **Gaya tokoh "Keseharian" untuk Motion kartun 3D.** Dipilih di langkah Ide (Gaya tokoh: Biasa, Klasik, Keseharian).
  - Tokoh berkepala bulat putih besar di badan kecil dengan kaki lidi.
  - Baju sesuai peran yang dipilih AI dari naskah: kemeja, batik, kaos, hoodie, jas, seragam satpam, seragam sekolah, jaket
    ojol, jas dokter, celemek, rompi proyek, baju koko, gamis, daster.
  - Motif kain: batik, garis, polkadot, pinstripe, kotak, bunga.
  - Tanda pengenal bertali dengan nama tokoh.
  - Rambut jabrik, topi satpam, helm proyek, dan rambut samping untuk tokoh botak.
  - Baju bisa berganti per shot.
- **Kantor, lobi, dan ruang rapat.** Tempat baru untuk Motion kartun 3D:
  - kantor terbuka dengan kubikel, lift, jam, dan jendela kota;
  - lobi dengan pintu kaca ke jalan, papan SELAMAT DATANG, dan meja resepsionis;
  - ruang rapat dengan layar laporan, meja panjang, dan lampu gantung.
  - Perabot kantor juga bisa dipakai di rencana adegan: meja, kubikel, kursi kantor, tanaman, layar, meja resepsionis,
    dispenser, dan meja rapat. Tokoh bisa memegang HP, laptop, atau map.
- **Tag emas di atas kepala.** Label bergaya `tag` menggantung di tali di atas kepala tokoh untuk gaji, harga, atau jabatan.
  Ukurannya mengecil sesuai jarak dan muncul dengan efek pop tepat di katanya. Tag tetap ikut di shot berikutnya tanpa
  diulang, dan close-up menyisakan ruang di atas kepala untuknya.
- **Empat ekspresi baru: sedih, sombong, menangis, malu.** Pada gaya Keseharian, wajah juga diberi pipi merah saat senang atau
  malu, tetes keringat saat gugup, dan air mata saat menangis.
- **Efek suara ikut sinkron.** Tag berbunyi pop. Tawa memakai suara tawa kalau pustaka suaramu punya file untuknya.

- **Tujuh gaya kamera cerita untuk Motion kartun 3D.** Ketujuhnya: misteri, cara kerja benda, sedih/haru, motivasi, aksi,
  sejarah, dan horor. Masing-masing berupa urutan empat langkah kamera di sepanjang video. Gayanya dipilih di langkah Ide atau
  dibaca otomatis dari kata cerita. Aturan emosi per kalimat juga ditambahkan: diremehkan memakai high angle, sedih memakai
  close-up dengan dorongan pelan, berhasil memakai low angle, usaha memakai tracking, dan takut memakai dutch angle.
- **Framing `high` dan `pov`, gerak `push` (dorongan pelan) dan `reveal`.**
- **Tata bahasa film otomatis.** Dua shot berturut-turut dengan subjek, ukuran, dan sudut yang sama digeser 35°. Shot diam
  ketiga yang sama berturut-turut didorong pelan.
- **Properti baru:** gerobak dagang, lapak pasar, motor, sepeda, bangku, dan pohon kelapa.

### Diperbaiki
- **Tokoh tidak lagi berdiri di dalam properti** (misalnya penjual "di tengah" gerobak yang hanya tampak kepalanya). Pembaca
  rencana memindahkannya ke sisi terdekat.
- **Kamera mencari sudut yang tidak tertutup.** Kalau wajah subjek tertutup gerobak atau orang lain, atau ada orang lewat
  tepat di depan lensa, kamera berputar sampai 70°. Penentuannya sekali per shot, jadi kamera tidak bergeser-geser.
- **Kamera tidak lagi terangkat sampai tampak dari atas** hanya karena ada konter di bagian bawah frame.
- **Over-the-shoulder:** tokoh di depan selalu membelakangi kamera, kepalanya lebih ke tepi frame, dan bagian belakang
  kepalanya berambut, bukan wajah kosong.
- **Gerobak tangan lebih rendah** (setinggi pinggang), jadi orang di belakangnya tetap terlihat.

- **Semua gaya visual Hikmah hadis kini punya teknik 2D sendiri.** Papan kapur: garis kapur yang bergetar dan berbutir, isi coretan
  emas, tulisan kapur huruf demi huruf, dan gambar lama yang dihapus jadi bayangan. Garis neon: cahaya bertumpuk tanpa blur berat, kepala
  cahaya yang menyusuri garis, kedip saat menyala, lantai grid dengan pantulan, dan tulisan neon. Kertas lapis: tepi kertas dipotong
  tangan, serat kertas, kertas bermotif, label berselotip, dan gerak stop-motion. Siluet senja: rumput, ranting dan sayap dari sapuan
  meruncing, awan, burung, debu di cahaya. Kolase kartun: stiker bertepi sobek, titik halftone, lingkaran, panah, centang dan stabilo
  yang tergambar tangan. Sketsa vintage: arsiran putus-putus yang mengikuti arah cahaya, sisi terang pada benda bulat, bayangan arsir, dan
  pindah gambar lewat iris film tua. Aksi berkelanjutan: lompatan squash and stretch, gerak pegas, sunburst, dan angka yang berputar.
  Semua gaya juga diminta mengisi layar penuh dengan benda yang besar, karena hasil sebelumnya sering berupa gambar kecil di layar kosong.
- **Kamera sinematik 3D untuk Motion kartun 3D.** Kamera kini dipilih dari isi narasi:
  - **Ukuran:** extreme wide dengan kamera naik.
  - **Bagian dalam:** penampang (cutaway).
  - **Komponen:** bagian dipisah (exploded view) sambil kamera mengitari.
  - **Gaya:** kamera diam dengan panah gaya.
  - **Gerakan:** tracking.
  - **Posisi:** tampak atas.
  - **Bentuk:** orbit.
  - **Detail:** close-up.
  - **Kesimpulan:** kamera mundur.

  Ada juga shot makro, tampilan sinar-X, panah gaya yang menyala (misalnya gaya apung dan berat), dan label dengan garis penunjuk.
  Setiap shot menuliskan alasannya, dan di daftar shot kamu bisa mengganti framing, gerak, dan tampilan sendiri atau menekan
  **Otomatis**. Kamera menjaga lensa tetap di luar benda dan menaikkannya kalau pandangan tertutup. Kapal bawaan kini punya sekat
  dan ruang mesin, jadi penampangnya menunjukkan lambung yang berisi udara. Rencana adegan lama tetap ter-render seperti sebelumnya.
- **Jalur naskah per format dan ajakan ikuti.** Setiap format kini menulis naskah dengan nadanya sendiri:
  - **Cerita:** santai, bikin penasaran, ada candaan yang nyambung ke topiknya, dan jawabannya pasti keluar di akhir.
  - **Motion graphics:** guru yang asyik dan ringkas.
  - **Peta:** misteri yang santai.
  - **Kartun 3D:** kocak, dan tanpa ajakan supaya videonya bisa berputar.
  - **Affiliate:** seperti rekomendasi teman, dengan satu ajakan membeli.
  - **Hikmah:** hangat dan khidmat, tanpa candaan.

  Isi **Ajakan ikuti di akhir video** di langkah Ide (misalnya "Ikuti terus" lalu nama channel-mu). AI memakainya
  sebagai kalimat terakhir dengan alasan singkat yang berbeda di tiap video. Ajakan ini ikut tersimpan di preset
  channel. Naskah yang ditempel apa adanya tetap tidak diubah.
- **Ambil hadis langsung dari nomornya.** Ketik misalnya "Sahih Muslim 1914b" atau "Bukhari 6416" di kolom cari hadis, lalu klik Ambil
  dari sumber. Aplikasi mengunduh teks Arab dan terjemahan Indonesia dari Shahih Bukhari/Muslim (sekali unduh, sekitar 15 MB per kitab),
  menebak bagian sabdanya, dan kamu cukup memotong teksnya. Kata tidak bisa diubah atau ditambah; aplikasi menolak teks yang bukan
  potongan utuh dari sumber. Hadis tersimpan di daftarmu dan disalin ke proyek, jadi proyek tetap utuh walau hadisnya dihapus dari daftar.
- **Cari hadis di format Hikmah.** Kolom pencarian di atas kartu hadis mencari judul, tema, nomor (misalnya 6416), perawi,
  terjemahan, dan teks Arab (boleh tanpa harakat). Kalau tidak ada yang cocok, tombol Cari di sunnah.com langsung membuka pencariannya.
- **Gaya baca dan kecepatan suara narator.** Di langkah Ide, di bawah Suara narator, pilih gaya baca Gemini
  (**Natural**, **Mendongeng**, atau **Bersemangat**) dan kecepatan **1×**, **1,1×**, atau **1,2×**. Kecepatan berlaku
  untuk Gemini dan ElevenLabs dan tidak mengubah nada suara. Caption tetap pas karena waktunya diukur dari suara yang
  sudah dipercepat. Keduanya berlaku untuk suara yang dibuat sesudah dipilih, dan ikut tersimpan di preset channel.
- **Ingatan visual antar-klip untuk animasi kode.** Saat membuat ide atau animasi sebuah bagian, AI kini melihat frame
  tengah dan frame terakhir animasi bagian sebelumnya, frame pertama bagian sesudahnya, dan kode gambar bagian
  sebelumnya. Benda yang sama (misalnya ransel) digambar dengan bentuk, warna, dan gaya garis yang sama, dan adegan
  dibuka menyambung dari akhir bagian sebelumnya. Model tanpa dukungan gambar otomatis dicoba ulang tanpa frame.
- **Pilihan jenis ide dan kepadatan visual di Rekomendasi AI animasi kode.** Pilih jenis ide (Campuran yang
  direkomendasikan, Diagram unik, Infografis ramai, Perbandingan, Alur perjalanan, Metafora visual, Tipografi +
  ilustrasi) dan kepadatan visual (Tenang, Seimbang, Ramai). Kepadatan juga dipakai saat animasi dibuat, jadi pilihan
  Ramai benar-benar menambah ikon, callout, garis penghubung, dan detail latar tanpa menambah teks. Pilihan terakhir
  diingat untuk bagian dan proyek berikutnya.
- **Tiga gaya explainer Bang Motion.** Hikmah hadis mendapat **Kolase kartun**, **Sketsa vintage**, dan **Aksi
  berkelanjutan** (total delapan gaya visual). Motion graphics mendapat **Jurnalisme visual**, **Katalog putih**, dan
  **Panggung kartun**. Semuanya ditulis ulang untuk animasi kode: tanpa foto asli atau gambar hasil generate, gambar
  digambar kode dan diberi label ilustrasi. Kit Hikmah mendapat latar kertas, garis arsir ukiran, label pil, stabilo,
  tepi stiker, serta font Permanent Marker dan DM Serif Display; gaya Motion graphics baru memuat font bawaannya sendiri.
- **Gaya visual untuk Hikmah hadis.** Saat membuat proyek Hikmah (dan nanti di langkah Ide) kamu bisa memilih lima
  gaya: **Dunia buku cerita** (gaya lama), **Papan kapur** (garis kapur putih di papan gelap dengan satu cahaya emas),
  **Garis neon**, **Kertas lapis**, dan **Siluet senja**. Rekomendasi AI dan pembuat animasi kode mengikuti gaya yang
  dipilih; aturan hadis (kartu dari aplikasi, tanpa wajah, tanpa menggambar Nabi dan sahabat) tetap sama di semua gaya.
  Kit animasi mendapat helper baru untuk papan kapur, garis kapur/neon yang tergambar bertahap, figur garis tanpa
  wajah, dan lembar kertas berbayang.
- **Ide animasi kode kini bercerita dan ingat seluruh video.** Rekomendasi AI di Animasi dari naskah menuliskan
  **konflik**, **alur cerita**, **suasana**, dan **adegan per detik** (dengan kutipan kata narasi pemicunya) untuk tiap ide,
  lalu menyusunnya jadi arahan animasi. AI penyusun ide dan pembuat animasi kini membaca naskah semua bagian beserta
  animasi yang sudah dibuat di bagian lain, jadi cerita, objek, dan warnanya bersambung dan gambar tidak berulang. Ide yang
  sudah dibuat tetap tersimpan setelah dialog ditutup atau aplikasi dibuka ulang, selama narasinya tidak berubah.
- **Kritikus AI menilai sinkron narasi dengan waktu kata yang asli.** Sebelumnya kritikus membagi narasi rata sepanjang video,
  padahal animasinya mengikuti waktu kata dari suara narasi, sehingga gerak yang sudah tepat waktu dinilai terlambat. Sekarang setiap
  kalimat narasi diperiksa satu per satu pada frame saat kalimat itu mulai diucapkan (tampil atau belum), dan nilai Sinkron dihitung
  dari jumlah kalimat yang tampil. Semua nilai memakai satu skala tertulis, dan aturan lama yang selalu mengurangi dua poin dihapus,
  jadi 10/10 bisa dicapai kalau memang tidak ada yang perlu diperbaiki. Kalimat yang belum tampil ikut masuk ke tombol Pakai sebagai arahan.
- **Animasi Hikmah hadis jadi dunia kecil berlapis.** Bukan lagi satu benda di atas langit gradasi: adegan punya langit, daratan jauh
  yang lembut, set, benda perumpamaan, dan kadang benda dekat lensa. Benda digambar bergaris tinta dengan sisi bayangan ungu-biru dan
  tepi hangat, ada genangan dan berkas cahaya, kamera diam lalu meluncur, efek kecil (kilau, cincin, kepulan, garis) jatuh di kata
  penting, dan setiap kalimat ditunjukkan dengan properti yang nyata. Klik Rekomendasi AI lagi untuk ide baru dengan gaya ini. Garis-garis kecil yang bocor di tepi benda sudah hilang, dan video animasi kode kini dikodekan dengan kualitas antara yang lebih tinggi, jadi gradasi gelap tidak pecah jadi bercak.
- **Hikmah hadis: nomor in-book dan terjemahan Inggris.** Setiap riwayat kini membawa blok referensi seperti di sunnah.com:
  *Reference* (misalnya Sahih Muslim 1014a), *In-book reference* (Book 12, Hadith 79), dan nomor terjemahan Inggris
  (Book 5, Hadith 2211). Tampil di panel Periksa sumber hadis saat ekspor, tooltip link sunnah.com di kartu hadis Home, serta
  deskripsi dan komentar sematan di upload kit.
- **Hikmah hadis: 4 hadis baru dan sumber yang mudah dicek.** Daftar hadis kini 17: sebutir kurma sebesar gunung (Bukhari 1410, Muslim 1014), separuh butir kurma (Bukhari 1417, Muslim 1016), wajah yang ceria (Muslim 2626), dan anak kambing di pasar (Muslim 2957), dengan teks Arab yang dicocokkan dengan sumbernya dan terjemahan yang ditulis dari teks Arab. Saat kamu menempel tema atau hook di kolom sudut pandang, aplikasi menyarankan kartu hadis yang cocok, dan tombol **Cari di sunnah.com** membuka pencarian dengan kata tema yang sudah diterjemahkan ke bahasa Inggris (sunnah.com hanya mencari dalam bahasa Inggris dan Arab). Setiap kartu punya tombol ke halaman riwayatnya di sunnah.com, dan paket upload kini menyertakan teks komentar sematan berisi rujukan hadis dan link-nya.
- **Motion kartun 3D: prop bisa meluncur dari titik A ke B.** Perubahan prop (`changes`) kini punya `fromX`/`toX` dan `fromZ`/`toZ`, sehingga torpedo bisa melaju menuju kapal, peluru meriam terbang, atau mobil pergi. Shot yang subjeknya prop yang bergerak membuat kamera ikut melaju di sampingnya dengan bingkai yang sedikit lebih lebar, prop meninggalkan jejak (gelembung yang naik dan mengecil di bawah laut, kepulan asap tipis di tempat lain), ada bunyi whoosh saat prop mulai meluncur, dan ledakan atau cipratan yang diarahkan ke kapal kini tampil di depan lambung (sebelumnya tertutup badan kapal). Torpedo dibingkai utuh dari ujung ke ujung. Rencana lama tetap dirender sama.
- **Motion kartun 3D: shot dari balik bahu dan lapisan kedalaman.** AI penyusun adegan kini bisa memilih shot dari balik bahu (field `over`): kamera berdiri di belakang seorang tokoh, punggung dan kepalanya tampak besar dan sedikit buram di sudut bawah, sementara yang ditontonnya (kapal, ledakan, tokoh lain) tajam di sepertiga atas. Ini meniru pola video kartun 3D referensi. Tokoh punya gambar tampak belakang (tanpa wajah, kepala tertutup rambut). Shot luar ruangan mendapat semak atau batu buram di sudut bawah, jadi selalu ada lapisan depan, tengah, dan belakang. Shot yang membingkai semua orang kini melebar sampai semua tokoh masuk, tidak terpotong di tepi layar. Kepala tokoh bergradasi seperti bola, geladak kapal punya gulungan tali dan peti, dan AI diarahkan menaruh angka atau nama penting di papan atau spanduk di dalam dunia.
- **Motion kartun 3D lebih bervolume dan warnanya lebih alami.** Peralihan terang-gelap di pohon, semak, batu, dan bangunan kini berupa gradasi lembut tiga lapis, bukan satu garis tajam, jadi bentuknya terbaca bulat dan bukan potongan kertas. Ada sedikit cahaya tepi di siluet, alas benda sedikit menggelap dekat tanah supaya terlihat menapak, dan tepi bayangan dibuat lembut. Matahari siang lebih lembut, bayangan lebih terang, dan saturasi turun, sehingga rumput menjadi hijau padang dan bukan hijau neon. Adegan senja tidak lagi keruh kebiruan: matahari datang dari samping-belakang dan bayangannya hangat. Rencana adegan lama cukup dirender ulang dengan tombol Buat video, tanpa menyusun ulang dengan AI.
- **Transisi whip dan snap di Motion kartun 3D**: whip menyapukan kamera keluar dari shot lama lalu mendarat di shot baru dengan kecepatan yang sama, lengkap dengan motion blur dan bunyi whoosh. Snap mendorong cepat ke framing yang lebih dekat di set yang sama, lalu langsung berhenti. Pola gerak dan diamnya diukur dari video kartun 3D referensi: sekitar 0,5 detik bergerak di kata pertama kalimat, lalu framing ditahan. AI penyusun adegan memakainya untuk perpindahan tempat atau topik dan untuk menyorot detail. Rencana lama dirender sama persis seperti sebelumnya.
- **Benda bergerak di Motion kartun 3D**: properti kini bisa mengembang, tumbuh ke atas, naik atau tenggelam, dan miring dalam satu shot, dengan easing halus, melambat di akhir, mempercepat, atau pop yang sedikit memantul. Contohnya gelembung yang mengembang, semburan air yang naik, atau lambung kapal yang patah. AI menjadwalkan perubahannya dari kata yang menyebutnya sampai kata yang menuntaskannya, sementara kamera diam. Polanya diambil dari video kartun referensi tentang torpedo. Properti yang tidak bergerak tetap digabung seperti sebelumnya, jadi kecepatan render tidak berubah.
- **Dunia laut di Motion kartun 3D**: tiga latar baru, yaitu **laut lepas** (air sampai cakrawala dengan pulau di kejauhan), **bawah laut** (dasar pasir, karang, rumput laut, ikan, sinar cahaya, dan permukaan air di atas), dan **dek kapal** (papan kayu, pagar, dan anjungan). Ada juga properti bawaan: kapal perang, kapal kargo, kapal selam, torpedo, periskop, pelampung, dan jangkar, jadi AI tidak lagi merakit kapal dari kotak abu-abu. Properti bisa diberi pola cat zig-zag (dazzle), garis, atau bintik, dan bisa melayang (misalnya lambung kapal dilihat dari dasar laut). Shot wide dan full pada kapal menampilkan seluruh kapal di layar 9:16.
- **Gaya narasi Hikmah hadis.** Naskah tidak lagi selalu dibuka dengan "bayangkan" lalu dikaitkan dengan tagihan, media sosial, dan rasa tertinggal. Di langkah Ide ada pilihan **Gaya narasi**: Otomatis sesuai hadis (bawaan), reflektif, misterius, sinematik, filosofis, santai, pertanyaan mengejutkan, perumpamaan visual, atau dari suasana riwayat. Dalam mode otomatis, AI memilih gaya yang paling pas dengan isi hadis dan menyebut alasannya. Sakelar **Contoh kehidupan modern kalau relevan** membatasi contoh modern paling banyak satu, atau mematikannya sama sekali. Sakelar **Hindari pola video sebelumnya** membuat AI membaca pembuka, penutup, gaya, dan topik 8 video Hikmah terakhirmu, lalu tidak mengulanginya; topik yang sudah muncul di lebih dari satu video dilarang di video berikutnya. Langkah Naskah menandai frasa klise ("sekarang lihat hidupmu", "tanpa kita sadari", dan sejenisnya) dan topik modern yang masih terselip. Pilihan Pembuka 5 detik ikut gaya naskahnya dan tidak pernah menaruh kata-kata di mulut Nabi.
- **Periksa sumber hadis sebelum ekspor.** Di proyek Hikmah hadis, dialog ekspor menampilkan teks Arab, terjemahan, nomor riwayat, dan link ke sunnah.com, lalu memeriksa naskah secara otomatis: terjemahan dikutip utuh, tidak ada nomor riwayat lain, tidak menyebut kitab hadis lain, tidak ada sabda kedua, dan tidak mengutip ayat tanpa dicek. Ekspor baru bisa dimulai setelah kamu mencentang bahwa sumbernya sudah kamu cocokkan, dan centangnya batal sendiri kalau naskah diubah. Rujukan hadis dan link-nya juga masuk ke deskripsi di paket upload.
- **Peringatan naskah mirip.** Langkah Naskah memberi tahu kalau ceritamu terlalu mirip dengan proyek lain (dihitung di komputer, tanpa AI), dan kartu hadis di Home menandai hadis yang sudah pernah kamu pakai. Kutipan hadis yang sama tidak dihitung sebagai kemiripan.
- **Periksa storyboard.** Tombol baru di Storyboard: AI melihat gambar dan cuplikan video tiap klip lalu menilai apakah visualnya mengikuti narasi, dengan saran perbaikan per klip. Di Hikmah hadis, AI juga menandai gambar yang menampilkan nabi, sahabat, malaikat, atau wajah manusia.
- **Lisensi audio.** Dialog ekspor mendaftar semua musik, efek suara, dan narasi yang dipakai beserta asalnya. Untuk file impor dan perpustakaan efek, kamu bisa mencatat lisensi (Pixabay, Mixkit, CC BY, dan lainnya), sumber, dan link-nya. Lisensi yang mewajibkan kredit otomatis ditulis ke deskripsi di paket upload, dan tombol *Salin kredit* menyalinnya.
- **Format baru: Hikmah hadis.** Tab baru di Home untuk video pengingat islami dari hadis perumpamaan yang sahih. Pilih satu dari 17 hadis (setetes air di jari, sebutir kurma sebesar gunung, anak kambing di pasar, wajah yang ceria, penjual parfum dan pandai besi, sungai di depan rumah, satu tubuh, pohon kurma, kapal yang dilubangi, laron dan api, dan lainnya), tulis sudut pandang untuk penonton bila mau, lalu AI menyusun naskah dengan pembuka, pengembangan, inti hadis, dan penutup reflektif. Terjemahan hadis wajib dikutip apa adanya; naskah yang mengubahnya tidak disimpan. Teks Arab, terjemahan, dan nomor riwayat di kartu hadis dipasang oleh aplikasi (font Amiri), bukan ditulis AI, dan semuanya sudah dicocokkan dengan teks Shahih Bukhari dan Muslim. Animasinya mengikuti aturan anti-slide dari Bang Motion: satu benda perumpamaan sepanjang video, langit yang berganti suasana, dan tanpa wajah manusia, nabi, sahabat, atau malaikat.
- **Musik latar gratis**: tombol **Buat musik gratis** di tab Musik, Editor. Pilih suasana Ceria, Penasaran, Tegang, atau Hangat, lalu komputer ini menyusun musik petikan senar sepanjang video dalam sekitar satu detik. Tidak memakai AI atau internet, dan tidak ada lisensi yang perlu diurus. Tekan lagi untuk versi lain dengan suasana yang sama. Volume, ducking, dan fade bekerja seperti musik impor.
- **Motion kartun 3D lebih mirip channel aslinya**: aturan penyusun adegan diperbarui dari pengukuran 20 Shorts terpopuler. Kebanyakan pergantian shot kini dissolve, bukan potongan keras, dan 4 sampai 7 detik pertama video berupa satu gerak kamera utuh. Naskah memakai pivot "Soalnya," atau "Ternyata," untuk membuka alasan sebenarnya, dan gaya klasik memberi topi atau rambut khas ke hampir semua tokoh. Berlaku untuk naskah dan rencana yang disusun ulang.
- **4 transisi baru dan bunyi transisi**: Celup hitam (lompatan waktu), Kilat putih (kilas balik atau fakta mengejutkan), Geser ke atas (poin berikutnya, gaya Shorts), dan Lingkaran membuka (tempat atau tokoh baru). Bunyi transisi otomatis kini ikut ke transisi baru: geser ke atas dengan whoosh, celup hitam dengan bass dalam, kilat putih dengan kilat, dan lingkaran dengan pop. Bunyi hantaman diputar sampai ekornya habis, tidak dipotong sepanjang transisi seperti whoosh. Tiap pilihan di panel Transisi menampilkan nama bunyinya, dan file di perpustakaan bunyi jenis yang sama menggantikan bunyi bawaannya. AI penyusun visual juga bisa memilih transisi baru ini.
- **8 ide unik di Visual kreatif**: menu Visual kreatif di Storyboard punya grup baru **Ide unik**, yaitu Skala ukuran (benda dijajarkan dengan orang, bus, atau gedung), Garis waktu, Angka besar, Penampang (irisan bagian dalam), Gunung es (yang diketahui di atas, yang tersembunyi di bawah), Urai bagian, Peringkat (podium 1-2-3), dan Papan investigasi (foto dan benang merah, cocok untuk misteri). Setiap pilihan punya keterangan singkat. "Biar AI pilih" dan sakelar Visual kreatif di langkah Naskah juga bisa memakai semuanya. Labelnya tetap paling banyak 3 kata pendek supaya model gambar tidak salah eja.
- **Masak Anime suasana Dapur hujan 2D halus**: tampilan film anime lukis tangan yang bersih. Garis tinta rata, warna datar dengan satu bayangan tegas, detail makanan grafis (sisik berderet, daging ikan berpola melingkar), dan latar gouache yang tetap tajam di dapur kayu tua saat hujan. Kamera diam setinggi meja, dan setiap segmen berisi 2 sampai 3 shot tenang sekitar 3 sampai 4 detik yang dipotong saat aksi selesai, supaya geraknya halus dan tidak berkedip. Ada 5 ide masakan baru di "Coba ide ini".
- **Bunyi lokal di atas suara asli video**: video Masak Anime yang memakai suara aslinya kini bisa ditambah bunyi dari perpustakaan bunyi (atau bunyi bawaan) lewat tombol **Tambah bunyi lokal ke suara asli** di tab Musik, Editor. AI melihat cuplikan videonya lalu menaruh cipratan, potongan pisau, atau desis minyak tepat di kejadiannya. Suara aslinya tetap diputar dan tidak terduplikasi, dan perubahan volume suara aslinya tetap tersimpan.
- **Masak Anime suasana Laut & pantai, potong cepat**: ikan ditangkap di laut (joran melengkung dari perahu kayu, bubu bambu berisi cumi, kerang di kolam karang saat surut), lalu dibersihkan di papan kayu apung dan dibakar di bara sabut kelapa di pasir pantai. Ritmenya sama dengan suasana Dari alam. Ada 5 ide baru di "Coba ide ini" (kakap bakar rica, cumi bakar kecap, kepiting santan kelapa muda, tongkol sambal matah, kerang dan gurita karang surut).
- **Aturan ASMR Masak Anime lebih tajam di semua suasana**: setiap potongan pisau memperlihatkan hasilnya (pisau terangkat, potongan terpisah dengan sisi irisannya menghadap kamera, tangan penahan tidak menutupi irisan), shot pertama video langsung berisi gerak dan bunyi paling kuat (bukan pemandangan diam), setiap segmen punya minimal satu momen yang memuaskan dilihat dari dekat (bahan masuk minyak panas, pisau membelah kulit renyah, uap keluar saat tutup dibuka), setiap aksi menyebut satu bunyinya, dan hero shot ditutup dengan tangan mengangkat sepotong hidangan untuk menunjukkan teksturnya. Prompt video juga mendapat baris QUALITY: lima jari dan sendi tangan yang wajar, alat tetap utuh di genggaman, potongan bahan tidak menyatu lagi, cairan jatuh dengan berat yang nyata, warna dan jumlah bahan tetap sama. Berlaku untuk rencana yang disusun ulang.
- **Kritikus AI untuk Motion kartun 3D dan motion graphic**: tombol **Nilai video ini** di jendela kedua mode. Model terpisah menilai video aktif dengan rubrik enam kriteria, menyebut detik buktinya, memeriksa lompatan gambar dan bagian diam yang diukur otomatis, lalu memberi tiga perbaikan. **Pakai sebagai arahan** mengisi kolom arahan untuk disusun ulang. Diadaptasi dari skill make-short (lihat `docs/audits/make-short.md`).
- **Gaya kartun klasik untuk Motion kartun 3D**: sakelar baru di langkah Ide. Wajah tokoh putih bulat, kamera lebih dramatis, tokoh berpose dan membawa barang, spanduk slogan, dan caption satu kata putih di sekitar dua pertiga tinggi layar. Tokohnya tetap ciptaan sendiri.
- **Pose, barang bawaan, spanduk, dan latar rel di Motion kartun 3D**: tokoh bisa condong miring sampai 15 derajat (kamera ikut bergeser supaya wajah tetap di tengah) dan menunjuk, serta membawa tongkat, karung uang, koper, lentera, kertas, atau cangkir. Ada papan **spanduk** besar untuk slogan sampai 8 kata, dan dua latar baru: **rel kereta** (kerikil, bantalan kayu, rel baja, tiang telegraf) dan **stasiun** (peron batu di bawah atap rangka besi melengkung).
- **Aksi menggergaji dan memalu di Motion kartun 3D**: tokoh bisa memegang gergaji besi dengan dua tangan yang bergerak maju-mundur, atau mengayunkan palu. Bunyi "srek" dan "tok" otomatis jatuh tepat di setiap tarikan dan pukulan. Sebelumnya AI hanya bisa menaruh gergaji kotak-kotak di lantai, jadi adegan menggergaji tidak terlihat.
- **Akting tokoh Motion kartun 3D**: tokoh mengambil ancang-ancang sebelum berjalan, condong saat melangkah, sedikit terdorong maju saat berhenti, gepeng tiga frame saat terkena benturan lalu memantul, melonjak saat wajahnya kaget, dan bernapas saat diam. Penyusun adegan juga mendapat aturan baru: frame lelucon bersih, reaksi ditahan, prop di tangan tokoh, wajah setinggi mata, dan adegan terakhir kembali ke pembuka.
- **Tujuh gaya motion graphic baru**: Cetak biru, Pixel art, Layar terminal, Cukil kayu, Cat air, Kaca patri dan Kartun datar. Label kini tampil cukup lama untuk dibaca.
- **Caption bisa digeser bebas**: buka tab Caption di Editor, lalu seret caption di pratinjau ke mana saja. Posisinya tersimpan, ikut ke hasil ekspor di titik yang sama, tidak pernah terpotong di tepi frame, dan menempel ke garis tengah saat didekatkan. Klik Atas, Tengah, atau Bawah untuk kembali ke posisi tetap.
- **Masak Anime suasana Dari alam, potong cepat**: bahan diambil langsung dari alam (kepiting di rawa bakau, kelapa dibelah di pohon), lalu diperas, dipotong di tunggul kayu, dan dimasak, dalam montase cepat dengan potongan sekitar 1 sampai 1,5 detik per shot. Ritmenya diambil dari klip contoh 5 detik berisi 5 shot. Setiap segmen 8 detik berisi 5 sampai 7 shot. Tombol "Coba ide ini" berganti jadi 5 ide yang dimulai dari menangkap ikan (bubu, tangan di rawa bakau, jala, pancing, tombak bambu), dan klik satu ide mengisi seluruh alurnya ke kotak masakan.
- **Masak Anime suasana Desa Indonesia 2D**: pilihan **Suasana** baru di Beranda dan di langkah Ide. Desa memakai dapur desa dengan tungku kayu dan jendela ke sawah, garis tinta cel dan latar gouache, cahaya sore dari kiri, serta satu shot tenang dengan satu aksi utama per segmen (kamera diam atau satu gerak pelan). Aturan gerak, kamera, dan suaranya diambil dari panduan animasi 2D pedesaan, dan semua segmen tetap di satu tungku supaya frame terakhirnya bisa disambung. Suasana hutan berkabut tetap jadi bawaan.
- **Peta geografi**: tab baru di sebelah Masak Anime untuk Shorts fakta geografi di atas peta satelit 3D yang terang, dengan garis neon dan ikon 3D. AI menulis narasi dokumenter (pembuka, konteks, twist, penutup) beserta prompt peta tiap segmen, dan frame terakhir tiap video menjadi frame awal video berikutnya. Narasi dibuat oleh suara narator aplikasi supaya konsisten dan punya caption, fakta bisa diambil dari riset bersumber, dan tombol **Minta 10 ide dari AI** memberi pilihan topik sebelum kredit terpakai. Perpustakaan bunyi mendapat grup **Peta dan data** (8 jenis), dan bass dalam, pindai digital, serta bip radar sudah punya bunyi bawaan.
- **Perpustakaan bunyi**: folder per jenis efek beserta `DAFTAR-EFEK.md` berisi 57 jenis efek, kata kunci pencarian, dan tempat mengunduhnya. Grup **Kapal dan laut** (rantai jangkar, logam tegang, percikan logam, mesin kapal, air deras, suasana bawah air, ombak kecil, suasana pelabuhan) dan **Kendaraan** (decit rem) ditambahkan untuk video kapal, dan klakson kapal kini juga mencakup klakson kapal tunda. Grup **Musik penutup dan dentuman** menyediakan folder untuk jingle penutup 2–3 detik dan dentuman bass di momen puncak. Tombol **Periksa ulang semua video** di Editor → Musik meminta AI melihat lagi video yang sudah punya bunyi, satu permintaan per video, supaya proyek lama ikut memakai folder yang baru diisi. Perubahan pada bunyi otomatis video itu dikembalikan karena daftar bunyinya diganti. File kamu menggantikan bunyi otomatis jenis yang sama, digilir kalau ada beberapa, dan dipakai di semua format termasuk video lama. Hening di awal file dibuang dan volumenya disamakan supaya bunyi tetap jatuh tepat pada kejadiannya. AI baru memakai jenis tambahan seperti riser atau tawa setelah foldernya terisi.
- **Masak Anime**: tab baru untuk video masak bergaya anime lukisan tanpa narator. AI membagi masakan menjadi segmen dari bahan mentah sampai hidangan jadi, blok gaya masuk utuh ke setiap prompt video dan hanya mendeskripsikan teknik gambarnya tanpa menyebut studio atau seniman, dan frame terakhir tiap video menjadi frame awal video berikutnya. Suara asli video dipakai kalau ada, dan kalau tidak ada, AI menaruh bunyi masak sintetis.
- **Perbaikan Google Flow pada profil yang terbuka di mode agen**: menu akun kini ditutup lewat tombol silangnya setelah saldo dibaca, karena Escape tidak menutupnya dan panel itu menghalangi penutupan panel agen. Persetujuan hak gambar pada unggahan pertama kini muncul sebagai pesan yang jelas, bukan timeout atau "Flow berubah", dan tetap harus disetujui sendiri oleh pengguna.
- **Efek suara otomatis untuk cut-out dan video AI**: gaya cut-out mendapat bunyi dari keyframe rencana layernya, termasuk render lama. Video baru dari Higgsfield dan Google Flow, termasuk impor video manual Flow, diperiksa otomatis oleh model AI aktif (satu permintaan per video), lalu waktunya dicocokkan dengan puncak gerak yang diukur FFmpeg. Video lama dan video impor lain bisa diperiksa lewat tombol **Cari bunyi video** di Editor → Musik.
- **Efek suara otomatis untuk motion**: Motion kartun 3D kini punya bunyi yang jatuh tepat pada kejadiannya (benturan, ledakan, cipratan, langkah kaki, jatuh, kaget, transisi), dan animasi kode serta editorial meminta daftar bunyi dari AI. Bunyinya ikut bergeser, terpotong, dan berganti bersama video klipnya, bisa diatur satu per satu di Editor → Musik, dan ikut terdengar di ekspor. Video kartun lama ikut mendapatkannya.
- **Motion graphics editorial**: tab baru di Home, gaya baru di Penjelasan objek, dan pilihan per klip. Teks besar dan grafis bergerak mengikuti suara, naskah dibatasi 60 detik, dan file hasil render diperiksa (jumlah frame, layar hitam, gerak berhenti). Aturannya diadaptasi dari panduan Motion Graphics by Nalarka.
- **Motion kartun 3D**: tab baru di Home dan pilihan di Video kreatif. AI menyusun adegan sebagai data tervalidasi, lalu komputer merender tokoh 2D di dunia 3D bergaris tinta (three.js) tanpa pembuat video AI. Modul tampilan diadaptasi dari claude-animated-shorts (MIT).

### Diperbaiki
- **Efek suara otomatis tidak lagi kosong di video yang tenang.** Sebelumnya AI hanya memberi bunyi pada kejadian fisik
  yang jelas, jadi video seperti tokoh yang menunjuk kapal tidak mendapat bunyi sama sekali. Sekarang, kalau folder
  perpustakaan **Suasana pelabuhan**, **Ombak kecil**, **Suasana bawah air**, atau **Dengung latar** terisi, tiap video
  boleh mendapat satu suasana latar yang cocok dengan tempatnya. Suasana itu dimulai di awal klip dan memudar di
  akhirnya, jadi tidak lagi terbawa ke klip berikutnya. Klik **Periksa ulang semua video** untuk proyek lama.
- **Animasi kode tidak lagi gagal karena error kecil di kodenya.** Sebelum dirender, kode dicoba digambar tiap setengah
  detik. Kalau error, AI menerima pesan error aslinya dan memperbaiki kodenya sekali secara otomatis. Radius negatif,
  titik gradien di luar 0–1, dan nilai tak hingga, yang dulu menggagalkan render, kini dijepit otomatis. Kalau masih
  gagal, pesan error menyebut detik dan penyebabnya, bukan lagi "Kode animasi gagal dirender".
- **Animasi kode dengan Claude terbaru tidak lagi terpotong di 16.384 token.** Claude generasi 5 (Sonnet 5.5, Opus 5.5, Haiku 5.5) dan Fable selalu berpikir dulu sebelum menjawab, dan token berpikir itu ikut memakan jatah jawaban, jadi kode animasi yang panjang habis di tengah jalan. Sekarang model-model itu mendapat ruang tambahan untuk berpikir, dan batas jawaban Claude 4 ke atas naik mengikuti kemampuan modelnya. Biaya tetap dihitung dari token yang benar-benar dipakai.
- **Musik dikecilkan dengan cara yang sama di pratinjau dan ekspor.** Pratinjau menurunkan musik dengan angka tetap saat narasi, sedangkan ekspor memakai kompresor yang kedalamannya mengikuti keras-pelan suara, jadi hasil ekspor bisa berbeda dari yang didengar. Sekarang keduanya memakai satu kurva: turun −9 dB saat narasi, tetap turun di jeda antar kalimat yang kurang dari 1 detik, dan naik pelan setelahnya. Sakelar baru **Kecilkan saat efek suasana** di panel Musik dan dialog ekspor ikut menurunkan musik −7 dB saat suasana pelabuhan, bawah air, angin, hujan, mesin, air deras, ombak kecil, atau dengung diputar, termasuk file perpustakaan yang ditaruh manual. Efek pendek seperti whoosh tidak memicunya.
- **Prompt Google Flow berbaris banyak tidak lagi terkirim berkali-kali.** Baris baru sebelumnya menekan Enter, sehingga satu klip masak bisa mengirim hingga 8 generasi dari potongan prompt, membuang kredit, dan menyimpan video yang tidak sesuai. Kartu "aktivitas tidak biasa" dari Flow kini langsung menghentikan job dengan pesan yang jelas.
- Mengganti **Gaya visual** tidak lagi membuat rencana motion di Penjelasan objek kedaluwarsa, tidak memaksa susun ulang berbayar, dan tidak membuang render atau penyusunan yang sedang berjalan. Langkah Ide kini menjelaskan bahwa gaya ini hanya untuk gambar buatan AI di proyek motion.

## [1.0.0] - 2026-10-02

Rilis pertama Bang Story (sebelumnya bernama Studio Cerita).

### Alur produksi
- Empat langkah: **Ide cerita → Naskah → Storyboard → Editor**, tersimpan otomatis di database lokal.
- Penyusun cerita memakai Gemini, OpenRouter, Groq, atau endpoint custom yang kompatibel dengan OpenAI. Daftar
  modelnya diambil langsung dari penyedia.
- Naskah bisa diubah, ditambah, dihapus, dan diurutkan ulang. Narasi boleh memuat tag ekspresi suara.
- Rencana visual dibuat dari naskah final: prompt gambar berlabel (dunia dan era, aksi, baju per adegan, hal yang
  harus dihindari), pemeran beserta lembar karakter, gerak kamera, transisi, dan arahan gerak video.
- 14 model gambar dan 34 model video Higgsfield, dengan perkiraan kredit dari endpoint `estimate`. Resolusi video
  bisa dipilih per proyek.
- Narasi dibuat dalam satu rekaman utuh (Gemini TTS atau ElevenLabs), lalu dipotong otomatis per adegan.
- Caption akurat dengan Whisper lokal (mode DTW). Klip lama bisa disinkronkan ulang dari tab Caption.
- Panel Musik bisa membuat prompt musik latar untuk Suno atau AI musik lain.

### Editor
- Pratinjau langsung dengan gerak kamera, transisi, caption karaoke, musik latar, dan overlay (logo, watermark,
  teks) yang bisa digeser di pratinjau.
- Timeline seperti editor video:
  - tarik tepi klip untuk mengatur panjangnya (video tidak bisa melebihi panjang aslinya);
  - geser dan potong suara, caption, musik, dan overlay;
  - **Potong** (S atau Ctrl+B) dan **Hapus** (Delete);
  - snap ke playhead dan sambungan;
  - overlay bertumpuk di baris masing-masing.
- Transisi diatur per sambungan dari tombol di antara klip. Panelnya punya pratinjau yang diputar berulang, durasi
  0,2–2 detik, dan tombol terapkan ke semua.
- Gerak kamera bisa diatur untuk klip gambar maupun video. Pratinjaunya diputar tanpa menggeser playhead.
- Caption:
  - 4 gaya dan pilihan tanpa caption;
  - 15 font (4 tegas, 9 kartun/komik, 2 tulisan tangan/elegan) dengan contoh di daftar;
  - ukuran, posisi, warna, dan kotak latar rounded;
  - teksnya bisa diedit langsung dan tersimpan otomatis.
- Suara: volume per klip dan volume narasi. Musik: volume, otomatis mengecil saat narasi, dipotong, dan digeser.

### Ekspor
- MP4 dirender dengan FFmpeg di komputer pengguna. Hasilnya sama dengan pratinjau karena aturan gerak, transisi,
  caption, dan potongan suara dipakai bersama (`src/shared/`).
- Gerak kamera halus memakai filter `perspective`. Caption memakai libass dengan kotak rounded, dan ukurannya
  sama dengan pratinjau.
- Proyek bisa diekspor berulang kali setelah diedit.

### Lainnya
- Kunci API milik pengguna (BYOK), disimpan terenkripsi dengan DPAPI Windows (`safeStorage`).
- Halaman About menampilkan versi aplikasi, tautan ke channel Bang Tutorial, dan video tutorial.
- Salinan siap jalan dengan skrip START untuk Windows dan macOS.
- Dokumentasi pengembang: [AGENTS.md](AGENTS.md) dan folder [docs/](docs/README.md).

### Batasan yang diketahui
Lihat [docs/masalah-diketahui.md](docs/masalah-diketahui.md). Yang paling terasa:
- gerak kamera di atas video masih bergetar di pratinjau (hasil ekspor halus);
- belum ada undo/redo;
- Whisper dan installer baru tersedia untuk Windows.
