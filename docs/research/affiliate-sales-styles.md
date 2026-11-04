# Foto produk dan gaya jualan affiliate

Riset: 4 November 2026. Tujuan: memilih arahan awal untuk video pendek affiliate Bang Story,
bukan menetapkan satu gaya yang selalu menghasilkan penjualan tertinggi.

## Rekomendasi

Gunakan **masalah → demo → solusi → ajakan membeli**, dengan produk terlihat sejak awal.
Pembuka mengangkat kebutuhan pembeli; bagian tengah menunjukkan satu penggunaan sederhana dan satu
atau dua manfaat yang diberikan pengguna; penutup mengarahkan satu tindakan yang jelas.
Ini sintesis editorial kami dari panduan platform, bukan nama framework resmi atau hasil eksperimen aplikasi.
Durasi 30 detik adalah titik awal produk yang bisa diubah, bukan durasi optimal yang sudah terbukti.

[TikTok Creative best practices](https://ads.tiktok.com/resources/help/article/creative-best-practices?lang=en)
(diperbarui Juni 2025) menyarankan format vertikal, pembuka yang cepat, proposisi konten dalam tiga detik
awal, keunggulan yang jelas, serta CTA. Tampilan creator yang alami sesuai dengan platform.
TikTok juga menyebut panduannya sebagai titik awal dan menganjurkan pengujian berkelanjutan.
Jadi jangan menganggap label “Rekomendasi” sebagai jaminan konversi.

[Google ABCDs](https://support.google.com/google-ads/answer/14783551?hl=en) melengkapi arahan ini:
tarik perhatian, hadirkan produk sejak awal, fokuskan pesan, tunjukkan cara kerja untuk tujuan
pertimbangan, dan berikan ajakan yang konkret. Sumber Google membahas iklan YouTube; penerapannya
untuk affiliate organik merupakan pilihan editorial, bukan bukti performa lintas platform.

## Pilihan di aplikasi

| Gaya | Kapan dipilih | Inti arahan |
|---|---|---|
| Masalah → demo → solusi (bawaan) | Kebutuhan pembeli dan manfaat produk sudah jelas | Pertanyaan relevan, produk sejak awal, satu demo, dua manfaat maksimal, satu CTA |
| Demo langsung | Ada penggunaan sederhana yang bisa ditunjukkan | Produk dan cara pakai lebih dahulu; jangan menyebut animasi sebagai bukti pengujian |
| Rekomendasi santai | Ingin bahasa percakapan dan situasi sehari-hari | Kebutuhan pembeli, fitur yang diketahui, situasi penggunaan, CTA; tanpa pengakuan pengalaman palsu |
| Sorotan detail produk | Punya foto asli bentuk atau kemasan | Satu detail visual per adegan; jangan menyimpulkan bahan, ukuran, atau kinerja dari foto |

Template lengkap ada di `src/shared/affiliate.ts` dan bisa diedit melalui **Prompt gaya jualan**.
Fitur, target, dan CTA tetap diisi pengguna. AI tidak boleh membuat harga, diskon, kelangkaan,
sertifikasi, hasil kesehatan, atau testimoni yang tidak diberikan.

## Foto asli, AI, dan video demo

Upload awal menyimpan maksimal tiga foto asli secara lokal. Saat membuat gambar, foto menjadi referensi
sesuai batas model, dengan acuan utama lebih dahulu. Referensi membantu konsistensi tetapi tidak menjamin
logo/tulisan selalu identik. Untuk mempertahankan piksel produk, pasang foto aslinya pada gambar klip
melalui **Rekomendasi gerak**; zoom/pan lokal tidak membuat ulang barang.

Untuk demonstrasi fungsi, rekomendasi editorial kami adalah merekam produk nyata dan memakai foto
sebagai sisipan detail. Flow dapat membuat variasi gerakan, tetapi animasi tidak membuktikan fungsi produk.

[TikTok Shop US, Requirements for High-Quality Videos and LIVEs](https://seller-us.tiktok.com/university/essay?identity=1&knowledge_id=4581457528243969&role=seller)
(26 Oktober 2026, berlaku untuk Amerika Serikat) membatasi promosi yang terutama memakai gambar statis.
Bagian video meminta visual dinamis dengan orang dan produk fisik. Ketentuan khusus LIVE dibahas terpisah.
Karena itu zoom/pan seluruh video atau menggantinya dengan Flow tidak bisa dijanjikan lolos kebijakan.

[Artikel Still Frame TikTok Shop Singapura](https://seller-sg.tiktok.com/university/essay?knowledge_id=10012536&lang=en)
(10 Mei 2023) secara spesifik membahas LIVE. Artikel itu tidak cukup untuk menyatakan bahwa aturan video
biasa di Indonesia identik. Periksa kebijakan pasar dan format publikasi yang dipakai saat mengunggah;
aplikasi tidak mengklaim telah memvalidasi kelayakan publikasi.

## Pengujian kreatif

Bandingkan pembuka masalah dan demo langsung dengan produk, audiens, dan penawaran yang sama.
Nilai retensi awal, klik produk, dan pesanan dari data akun sendiri. Jangan mencampurkan perubahan
harga dan seluruh visual sekaligus bila ingin mengetahui pengaruh gaya pembukanya.
