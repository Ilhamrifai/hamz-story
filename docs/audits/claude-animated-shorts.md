# Audit: mromidev/claude-animated-shorts

Diperiksa 5 November 2026, commit `e3b817b` (MIT, satu penulis, dua commit, dibuat 1 November 2026). Repo di-clone ke
folder terpisah dan **tidak ada skripnya yang dijalankan**.

## Hasil keamanan

Tidak ditemukan pengambilan data pribadi atau kunci API.

| Yang diperiksa | Temuan |
|---|---|
| Kode jaringan (`fetch`, `requests`, `curl`, soket, dsb.) | Tidak ada. Satu-satunya URL adalah tautan ke situs Remotion di README |
| Baca kunci/rahasia (`api_key`, `token`, `.ssh`, `.aws`, `.claude`, cookie) | Tidak ada. Tidak ada kunci yang dibaca. `process.env` hanya `REMOTION_TMP` dan `BRIDGE_ENTRY` |
| Menjalankan program | `subprocess` di `mix.py` dan `short_qa.py`, hanya memanggil `ffmpeg` dengan argumen tetap |
| Kode tersamar (`eval`, base64, `pickle`, `exec`) | Tidak ada |
| Karakter tersembunyi dan komentar HTML (bisa menyisipkan perintah ke AI) | Tidak ada |
| Hook, `package.json`, skrip pasang | Tidak ada |
| Gambar | 58 file semuanya JPEG, tanpa data setelah penanda akhir file |

Pemindaian ini statis dan bukan jaminan mutlak, tetapi kode yang disalin juga sudah dibaca langsung.

## Yang sengaja tidak diambil

- **`references/frames` dan `references/sheets`**: potongan video channel lain. Lisensi MIT repo itu tidak mencakup
  frame tersebut ("for style study only"), jadi tidak boleh ikut dalam aplikasi yang dibagikan.
- **`SKILL.md`**: berisi instruksi untuk agen (misalnya memakai "Opus max" di setiap pemeriksaan dan banyak subagen)
  yang boros biaya API. Tidak dipakai sebagai instruksi. Yang diambil hanya rumus naskahnya, ditulis ulang.
- **Remotion**: lisensinya punya ketentuan komersial, dan tiap render menyalin folder aset besar. Render memakai
  three.js langsung lewat jendela tersembunyi.
- **Skrip Python** (`templates/audio`, `templates/scripts`): pengguna aplikasi tidak bisa dianggap punya Python, numpy
  dan scipy. Belum diporting: musik sintetis dan QA frame. Efek suaranya ditulis sendiri di `services/motionSynth.ts`, bukan dari repo ini.
- **Aset Kenney**: tidak ada di repo, pohon dan benda dibuat prosedural.

## Yang disalin

`templates/bridge/{toon,paint,shade,cardshade,ink,lensblur,grade,lights}.ts` dan sebagian `build.ts`, ke
`src/renderer/src/cartoon/vendor/`. Lisensi: `resources/licenses/claude-animated-shorts-LICENSE.txt`.
