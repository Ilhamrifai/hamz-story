# Audit Google Flow Skill — 29 Oktober 2026

Repository: [DiegoLopez0208/google-flow-skill](https://github.com/DiegoLopez0208/google-flow-skill).
Commit yang diperiksa: [`9fc3ccdba58326845ceb608c030e8df93d67e1dc`](https://github.com/DiegoLopez0208/google-flow-skill/tree/9fc3ccdba58326845ceb608c030e8df93d67e1dc), versi runtime 2.3.0, lisensi MIT.

## Kesimpulan dan batasnya

Pada kode sumber commit ini tidak ditemukan implementasi pencurian file, keylogger, miner, persistensi startup,
atau pengiriman data ke server pengembang. Ini adalah temuan audit statis, **bukan sertifikat bebas malware**.
Ada beberapa perilaku berisiko pada versi asli; jangan menyamakan kesimpulan ini dengan persetujuan untuk
menjalankan versi npm/GitHub terbaru tanpa audit lagi.

Semua **51 file terlacak** diinventarisasi dengan ukuran dan SHA-256 di
[`google-flow-skill-upstream.json`](google-flow-skill-upstream.json). Semua file teks dibaca: runtime Python,
installer Python/npm, metadata, workflow CI, skrip rilis/demo, dua modul test, contoh prompt, dokumen dan manual
agent. Tiga gambar promosi diperiksa jenis/magic byte-nya; tidak dibundel atau dieksekusi dalam aplikasi.
Dokumen instruksi upstream dibaca sebagai bahan audit, bukan dijalankan sebagai instruksi agent.
Tidak ada submodule, executable bawaan atau kode terobfuscasi pada tree yang diperiksa.

Audit ini tidak memeriksa seluruh riwayat Git, seluruh sumber Chrome/Python/Playwright atau semua wheel
dependensi. Hash wheel memverifikasi identitas byte, bukan membuktikan paket aman. Isi paket npm/PyPI dan
artefak release upstream tidak dianggap identik dengan sumber; integrasi tidak menggunakannya.
Microsoft Defender lokal melaporkan `AntivirusEnabled=False`. Perintah custom scan selesai, tetapi hasil ini
tidak dianggap pemindaian antivirus aktif yang bersih. Tidak ada sampel diunggah ke layanan pemindai publik.

## Temuan pada sumber asli dan penanganan

| Temuan | Dampak | Penanganan dalam Bang Story |
|---|---|---|
| `flow_provider/api.py` mengekspor cookie dan token Google ke `api_session.json` tanpa enkripsi | Salinan sesi bisa dibaca proses lain yang punya akses file | Cache API hanya di memori; login tetap dalam profil Chrome khusus |
| `api.download()` memakai header autentikasi Flow untuk domain media dan mengikuti redirect urllib | Cookie akun dapat dikirim ke origin yang tidak seharusnya | Unduh hanya HTTPS `flow-content.google`, tanpa Cookie; redirect API/media ditolak |
| `browser.py` mematikan Safe Browsing/unduhan; Linux memakai `--no-sandbox` | Perlindungan browser berkurang | Flag/pengaturan tersebut dibuang; `chromium_sandbox=True` |
| `FLOW_RECORD_DIR`, dotenv dan variabel profil bisa mengubah perilaku | Rekaman dapat menangkap identitas akun; profil lain bisa terpakai | Rekaman/storage-state eksternal dinonaktifkan, dotenv tidak dimuat, nama profil divalidasi |
| Dependensi runtime memakai rentang versi terbuka | Pembaruan dependensi tidak ikut audit | Venv sendiri; empat dependensi versi tetap, wheel-only, `--require-hashes`, index PyPI resmi |
| Pembacaan saldo meninggalkan panel akun terbuka karena Escape tidak menutupnya | Klik berikutnya bisa terhalang sampai timeout pada profil yang terbuka di mode agen | `credits.py` menutup panel lewat tombolnya sendiri |
| Dialog hak gambar pada unggahan pertama tidak dikenali | Unggahan menunggu 60 detik lalu gagal dengan pesan yang menyesatkan | `canvas.py` melaporkan `FLOW_UPLOAD_CONSENT`; persetujuan tidak pernah diklik otomatis |
| Retry generasi dan retry klik submit | Hasil tak pasti bisa menghabiskan kredit lagi | Tidak ada pengiriman ulang generasi; retry unduhan tidak mengirim generasi baru |
| Harga hanya dicetak; estimasi batch bukan batas keras | Model mahal bisa melampaui anggaran | Harga UI wajib terbaca, diperiksa sebelum/sesudah pemasangan frame dan sesudah pengetikan prompt; ditolak jika di atas batas |
| Frame picker memilih gambar pertama jika pencarian gagal; waiter bisa menerima gambar sebagai video | Klip salah bisa diterima dan kredit terbuang | Tolak pilihan ambigu dan hasil beda jenis; validasi jenis file gambar dan MP4 dengan FFmpeg |
| CLI `clean`/`logout` dapat menghapus path yang diberikan; beberapa nama menerima titik | Jika dipanggil dengan path salah, data bisa terhapus | IPC tidak mengekspos perintah tersebut; bridge hanya doctor/status/login/open/image/video |

Profil Chrome masih menyimpan login persisten dan dapat diakses proses dengan hak pengguna yang sama.
Integrasi ini **bukan sandbox OS untuk kode Python**. Proteksi yang dibuat mengurangi akses dan kebocoran
tidak disengaja; tidak menjamin keamanan jika komputer, Python, Chrome atau dependensinya telah disusupi.
Prompt, gambar klip, lembar karakter dan contoh gaya yang dipilih sengaja dikirim ke Google untuk membuat gambar/video. Bang Story tidak mengirim database,
naskah seluruh proyek, API key penyedia lain atau file lain melalui bridge.

## Jalur koneksi dan instalasi yang diperiksa

- Runtime: `flow.google.com` untuk UI/RPC dan `flow-content.google` untuk hasil. Login Chrome memakai
  layanan Google yang diperlukan. Ini bukan pembatas firewall seluruh trafik Chrome.
- Installer asli: GitHub Releases untuk wheel, lalu pip untuk dependensi; launcher memverifikasi satu SHA-256
  wheel, tetapi dependensinya tidak dikunci. Tidak dipakai oleh Bang Story.
- Installer Bang Story: Python yang sudah terpasang membuat venv; pip hanya memasang wheel berhash dari PyPI
  (`pypi.org`, berkas dari `files.pythonhosted.org`). Playwright memakai Chrome yang sudah terpasang;
  tidak ada unduhan Chromium atau executable dari pengembang repository.
- Metadata, badge dan dokumentasi mencantumkan GitHub/npm/skills.sh/PyPI; tidak ada runtime telemetry atau
  webhook pengembang yang ditemukan. Skrip demo memanggil FFmpeg pilihan operator, dan skrip CI menjalankan
  build/publikasi; keduanya tidak dibundel ke runtime aplikasi.

## Integrasi yang dikirim

`resources/flow-skill/` berisi salinan runtime yang diperiksa, lisensi, catatan perubahan lokal, bridge dan lock
dependensi. `manifest.json` mencatat SHA-256 file runtime yang disertakan. Nilainya juga dibundel dalam proses
utama saat build; setiap pemanggilan bridge/pemasangan memverifikasi file sebelum menjalankan Python.
Update sumber atau patch lokal membutuhkan audit, pembaruan hash dan build aplikasi.

Python dipanggil tanpa shell, memakai `-I -B -X utf8`; request dikirim sebagai JSON lewat stdin. Lingkungan
diteruskan dengan daftar variabel OS yang terbatas, bukan semua `process.env`. Profil hanya di
`<data>/tools/flow-skill/profiles/<nama>/chrome`; nama bukan path atau akun Gmail.
Runtime terkelola di `<data>/tools/flow-skill/runtime`. Pilihan Python khusus hanya untuk executable tepercaya.
Keluaran upstream yang dapat memuat URL bertanda tangan atau identitas akun dibuang; IPC hanya menerima
status/angka kredit dan kode error terbatas. Semua operasi Chrome saling mengunci. Pembatalan/timeout Windows
menghentikan pohon proses Python/Playwright/Chrome yang dimulai operasi itu.

Batas kredit adalah pemeriksaan harga yang ditampilkan sebelum permintaan, bukan jaminan tagihan Google atau
pengembalian kredit. Hasil mungkin sudah dibuat ketika timeout/pembatalan terjadi: periksa Flow sebelum
mengulang. UI masih bergantung pada susunan halaman Flow; locale Chrome dan parameter URL `hl` dipasang `es-419` agar sesuai sumber.
Locale Chrome saja ternyata tidak mengalahkan bahasa akun Indonesia. Tombol `Project baru`/`Proyek baru`
diterima sebagai fallback. Kontrol composer, pilihan pengaturan, dan harga wajib terlihat agar salinan
tersembunyi tidak terpilih. Kegagalan membuka proyek dilaporkan terpisah sebelum unggahan atau generasi.
Akun yang menampilkan panel agen dipindahkan ke generasi langsung lewat pengalih **Agente**; keadaan akhir
diverifikasi sebelum unggahan dan diperiksa lagi sebelum prompt diketik. Preferensi konfirmasi generasi agen
tidak diubah. Nama model dicocokkan persis, termasuk Nano Banana 2.1 yang menggantikan 2 pada akun yang diperiksa.
Durasi/resolusi tetap harus cocok dengan ringkasan composer. Jika popover harga tertutup, popover dibuka
untuk membaca kutipan yang terlihat, lalu ditutup lagi; beberapa kutipan yang terlihat sekaligus ditolak.
Mode frame memakai menu unggah proyek jika tombol tambah composer tidak tersedia. Berkas dipasang lewat
file chooser menu yang terlihat, bukan input berkas tersembunyi milik composer lain. Slot/picker frame juga
hanya memakai elemen yang terlihat.
Akun dengan composer yang berbeda dapat tetap memerlukan penyesuaian selector.

## Verifikasi

- `python -I -B scripts/check-flow-skill.py`: 21 pemeriksaan keamanan dan regresi offline, termasuk cookie, redirect,
  origin media, penolakan harga tak terbaca/mahal, frame, referensi gambar, harga gambar nol, klik submit yang tidak diulang,
  navigasi berbahasa tetap, penolakan composer agen sebelum generasi, kecocokan model persis,
  durasi/resolusi tetap, pembacaan ulang harga tertutup, file chooser dengan berkas terpilih,
  serta kegagalan navigasi yang tidak memanggil generasi.
- `node scripts/check-flow-skill.cjs --install`: pemasangan venv asli dengan hash wheel di data sementara,
  pemeriksaan dependensi dan profil belum login; uji adapter dengan respons Flow tiruan dan MP4 sintetis.
  Meliputi JSON/stdin Unicode, tanpa shell, penyaringan environment, hash berubah, traversal profil,
  mutex dan pembatalan pohon proses. Opsi `--install` mengakses PyPI; tanpa opsi ini tes offline memakai
  Python dengan dependensi sesuai lock (atau `FLOW_TEST_PYTHON`).
- `npm run typecheck`, `npm run build`, serta dev harness untuk isi dan screenshot Pengaturan.
- Dev harness terbaru dijalankan pengguna lewat `CEK-AKHIR-FLOW.cmd` setelah peninjauan izin otomatis
  kehabisan waktu. Log dan screenshot diperiksa: data uji kosong, provider Google Flow Skill, profil `utama`,
  Nano Banana 2.1, serta pesan runtime belum dipasang yang sesuai pada folder uji terpisah.
- `scripts/check-flow-dom.py` menguji selector dalam Chrome tanpa jaringan/profil akun: tombol Indonesia,
  kontrol tersembunyi, pengalih agen yang hanya dimatikan sekali, pembacaan harga lewat popover yang dibuka/ditutup,
  dan fallback menu unggah proyek saat composer menampilkan slot frame. Uji DOM terakhir lulus setelah patch unggah.
- Versi akhir patch lulus 21 tes Python, uji adapter Node, `npm run typecheck`, dan `npm run build`.
- Pemeriksaan UI akun langsung mengonfirmasi tombol beranda Indonesia tanpa parameter bahasa, beranda/proyek
  Spanyol dengan `hl=es-419`, salinan kontrol composer tersembunyi, panel preferensi agen, pengalih **Agente**,
  perpindahan ke composer langsung, serta daftar model gambar dan video. Nano Banana 2.1 sudah tersedia dan
  Nano Banana 2 tidak ada di daftar akun yang diperiksa.
- Pengaturan Veo Lite diperiksa langsung pada proyek yang sudah ada: frame awal/akhir, 16:9, satu hasil,
  8 detik dan 720p. Harga yang ditampilkan **10 kredit** terbaca sebelum dan sesudah popover ditutup.
  Nilai ini adalah kutipan untuk akun/setelan saat pemeriksaan, bukan jaminan harga untuk semua akun atau waktu.
- Belum ada unggahan atau generasi langsung dengan akun Google pengguna. Hasil gambar/video belum diverifikasi.
  Tidak ada kredit Flow pengguna dipakai selama pengujian ini.

## Regresi durasi Veo Fast - 30 Oktober 2026

Permintaan Veo Fast 4 detik direproduksi tanpa generasi: Flow hanya menampilkan ringkasan 8 detik,
sehingga verifikasi setelan berhenti sebelum unggahan atau submit. Durasi backend browser kini 8 detik
untuk seluruh Veo, dibagikan ke label storyboard; backend CLI lama mempertahankan aturan durasinya.
Setelan Fast dan Quality 8 detik/720p/satu hasil berhasil diverifikasi langsung, dengan kutipan 20 dan
100 kredit saat pemeriksaan; tidak ada kredit dipakai. Durasi/resolusi yang tidak tersedia memiliki kode
error terkontrol `setting_unavailable`, sehingga tidak lagi disamakan dengan perubahan UI umum.
Tes adapter memeriksa durasi Fast/Lite/Quality, kesesuaian request Fast/Quality, Omni, dan perilaku CLI lama.

## Pemasangan runtime macOS — 14 November 2026

Installer lokal mendukung macOS Intel dan Apple Silicon, selain Windows x64. Versi empat dependensi
tetap sama; `requirements-mac.lock` menambahkan hash wheel macOS dari metadata resmi PyPI
([Playwright](https://pypi.org/pypi/playwright/1.61.0/json),
[greenlet](https://pypi.org/pypi/greenlet/3.5.6/json)). Lock ini ikut manifest SHA-256. Pemasangan tetap
memakai venv privat, index PyPI resmi, wheel-only dan `--require-hashes`; tidak mengunduh kode upstream baru.
Pencarian CPython 3.10–3.14 64-bit mencakup python.org, Homebrew dan PATH; executable yang rusak atau
Python bawaan macOS 3.9 dilewati. Build free-threaded ditolak karena tidak dicakup lock Windows.
Python sistem tidak dipasang atau diubah oleh tombol ini.

`node scripts/check-flow-runtime.cjs` memeriksa kontrak installer kedua arsitektur Mac dan Windows x64,
fallback executable rusak, jalur Python/lock, kegagalan venv/pip/doctor serta penolakan platform lain.
Verifikasi lokal Apple Silicon dengan CPython 3.13.9 di folder sementara lulus pemasangan wheel asli,
doctor, 27 tes Python, uji adapter Node, `npm run typecheck` dan `npm run build`. Dev harness
`check-flow-runtime-ui.cjs` pada 1180×720 lulus klik pemasangan melalui IPC, progres, penyimpanan pilihan
runtime terkelola, arahan login dan penutupan aplikasi; screenshot dan DOM diperiksa. Tidak ada akun
Google dibuka atau kredit dipakai. Instalasi Mac Intel dan Windows hanya diuji lewat kontrak tiruan dalam revisi ini.

Verifikasi akhir: 21 tes Python, uji adapter Node, typecheck dan build lulus. Harness dengan data sementara
menampilkan `Google Flow / Veo Fast / video 8 detik` untuk klip 3 detik; log dan screenshot ada di
`tmp/flow-fast-duration-fix/`. Pengujian hanya setelan, tanpa unggahan atau generasi baru.
