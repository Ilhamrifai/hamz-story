# cues.json + audio — satu sumber waktu untuk SFX dan narasi

Dokumen ini menjelaskan format `docs/cues.json` (contoh: Episode 1
stickman Ujang & Darto, 50 detik, 16 cue — format yang sama dipakai
proyek Remotion `remotion-stickman`) dan cara memakainya di Bang Story
tanpa mengubah `engine.ts`, `kit.ts`, atau `exporter.ts`.

## Format cues.json

```json
{
  "title": "Episode 1 — Rumputnya Makin Lebat, Lelenya Malah Ngumpet",
  "fps": 30,
  "duration_seconds": 50,
  "total_frames": 1500,
  "cues": [
    { "at_frame": 0, "at_seconds": 0, "kind": "cut", "label": "Beat 1: Ujang crouch di tepi kolam, hook" },
    { "at_frame": 30, "at_seconds": 1, "kind": "whoosh", "label": "Ujang menunjuk vetiver yang lebat" },
    { "at_frame": 60, "at_seconds": 2, "kind": "pop", "label": "Teks layar muncul: Rumput makin lebat?" }
  ]
}
```

Aturan yang dijaga `scripts/check-cues.py`:

- `at_frame = at_seconds × fps` (fps 30 di sini). Jangan tulis detik
  dan frame secara terpisah — frame adalah sumber kebenaran.
- `kind` yang dipakai di contoh ini: `whoosh`, `pop`, `hit`, `cut`,
  `cash`, `build`, `brak`, `ding`, `chime`. `cut` artinya transisi
  potong dan **sengaja hening** (tanpa SFX).
- Cue diurutkan menaik berdasarkan `at_frame`; cue terakhir harus
  masih di dalam durasi (`at_frame < total_frames`).
- Caption yang muncul bersama cue `pop`/`ding` harus menyisakan
  minimal **1,5 detik (45 frame)** sampai akhir beat, supaya sempat
  dibaca.
- Jeda minimum antar SFX yang berbunyi: **30 frame (1 detik)**.

Gerakan kamera, SFX, dan narasi semuanya turun dari file yang sama —
jangan tempel suara manual di luar cues.

## Dari cues.json ke `SoundEffect.startMs`

Bang Story sudah menempatkan SFX per milidetik lewat
`SoundEffect.startMs` + `soundEffectSpan()` di
`src/shared/audioMix.ts` (baris 43). Satu cue menjadi satu
`SoundEffect` (`src/shared/types.ts:115`):

```ts
// startMs dari frame: at_frame / fps * 1000
const startMs = Math.round((cue.at_frame / cues.fps) * 1000)

const effect: SoundEffect = {
  id: `cue-${cue.at_frame}`,
  assetId: assetIdUntukKind(cue.kind), // aset audio di Sound Library
  startMs,
  inMs: 0,
  durationMs: durasiAsetMs,           // dari probe aset (lihat soundEffectSpan)
  volumeDb: VOLUME_DB[cue.kind],       // src/shared/motionSound.ts
  fadeInMs: 10,
  fadeOutMs: 10,
}
```

- `volumeDb` mengikuti `VOLUME_DB` di `src/shared/motionSound.ts`
  (56 jenis), misalnya `whoosh: -19`, `pop: -15`, `click: -18`,
  `thud: -11`.
- `durationMs` dan pemotongan saat clip dipotong ditangani
  `soundEffectSpan(effect, audioMs, total)` — jangan menghitung ulang
  sendiri.
- Cue `cut` dilewati (tidak dibuat `SoundEffect`).

## Loudness: kapan `normalizeAudio` harus menyala

Fakta yang sudah diverifikasi di repo ini (bukan asumsi):

- `ExportOptions.normalizeAudio` adalah `boolean` wajib di
  `src/shared/types.ts:933` — tidak ada default di tipenya.
- **Default sebenarnya: `true` (menyala).** Dialog ekspor
  `src/renderer/src/pages/project/ExportDialog.tsx:59` mengisinya
  `normalizeAudio: true`, dengan label
  "Samakan volume suara — Normalisasi ke −14 LUFS, standar YouTube".
- Filter loudness hanya aktif bila opsi itu menyala, di
  `src/main/exporter.ts:895`:
  `loudnorm=I=-14:LRA=11:TP=-1.5` (lalu `aresample=48000`,
  stereo, `apad`, `atrim`).

Kapan menyala / mati:

- **Biarkan menyala** untuk ekspor final ke YouTube/Shorts yang
  audionya belum di-master — ini perilaku default aplikasi.
- **Matikan** bila audio sudah di-master di luar Bang Story (misalnya
  sudah -16 LUFS untuk Shorts), supaya tidak dinormalisasi dua kali.
  Normalisasi ganda tidak merusak, tapi membuat level akhir tidak
  sesuai target yang sudah diukur.

## Perbedaan -14 LUFS (repo) vs -16 LUFS (Shorts kita)

- Bang Story: **-14 LUFS**, true peak -1,5 dB (`loudnorm=I=-14:LRA=11:TP=-1.5`).
  Ini standar YouTube yang ditulis di dialog ekspor.
- Proyek Shorts stickman (Remotion): **-16 LUFS**, true peak di bawah
  **-4 dBFS**, musik bed -20 LUFS, one-shot -3 dBTP.
- Selisihnya 2 LUFS — hasil -14 LUFS terdengar sedikit lebih keras.
  Bila memakai ulang ekspor Bang Story untuk Shorts, ukur hasilnya
  dengan `ffmpeg ... -af loudnorm=I=-16:TP=-4:LRA=11:print_format=json -f null -`
  dan turunkan ke -16 LUFS bila perlu. Jangan mencampur dua target
  dalam satu video.

## Ducking dan preview

- Ducking (`src/shared/ducking.ts`): musik turun **-9 dB** di bawah VO
  dan **-7 dB** di bawah ambience; attack 0,15 dtk, release 0,5 dtk,
  hold 1 dtk.
- Hati-hati: pratinjau memakai video + `requestAnimationFrame`,
  sedangkan ekspor merender `renderAt(t)` per frame — keduanya bisa
  berbeda sedikit. Timing SFX selalu diukur dari **frame** di cues.json,
  bukan dari yang terlihat di pratinjau.

## Cara cek

```bash
python3 scripts/check-cues.py docs/cues.json
```

Skrip itu memvalidasi frame/detik, kind, urutan, jeda antar SFX,
dan sisa waktu caption — tanpa butuh file audio biner.

## Lisensi suara

Hanya suara berlisensi **CC0 / CC BY / Public Domain** yang dipakai
(misalnya dari Openverse dengan filter `license=cc0`). Lisensi NC / ND /
SA tidak boleh masuk ke video yang dipublikasikan.
