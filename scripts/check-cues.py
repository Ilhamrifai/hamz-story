#!/usr/bin/env python3
"""check-cues.py — validasi cues.json (format yang sama dengan proyek
Remotion stickman) sebelum dipakai untuk generate SoundEffect.startMs.

Mengecek, tanpa file audio biner:
1. at_frame = at_seconds x fps (toleransi 0,01 detik).
2. kind valid (whoosh/pop/hit/cut/cash/build/brak/ding/chime).
3. Cue terurut menaik berdasarkan at_frame; cue terakhir masih di dalam
   total_frames bila ada.
4. Jeda minimum antar SFX yang berbunyi: 30 frame (1 detik @ 30fps).
5. Caption dari cue pop/ding menyisakan >= 45 frame (1,5 detik) sampai
   akhir beat — dicek bila file script.json bersebelahan tersedia
   (opsional, dilewati bila tidak ada).
Pakai: python3 scripts/check-cues.py docs/cues.json
Keluar 0 bila semua lolos, 1 bila ada yang gagal.
"""
import json
import sys
from pathlib import Path

KNOWN_KINDS = {"whoosh", "pop", "hit", "cut", "cash", "build", "brak", "ding", "chime"}
MIN_SFX_GAP_FRAMES = 30
MIN_CAPTION_FRAMES = 45


def main():
    if len(sys.argv) != 2:
        print("Pakai: python3 scripts/check-cues.py <cues.json>")
        return 2
    path = Path(sys.argv[1])
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:
        print(f"GAGAL: {path} tidak bisa dibaca sebagai JSON: {e}")
        return 1

    failures = []

    def check(name, cond, detail=""):
        print(f"[{'OK ' if cond else 'GAGAL'}] {name}" + (f": {detail}" if detail else ""))
        if not cond:
            failures.append(name)

    fps = data.get("fps", 30)
    cues = data.get("cues", [])
    total = data.get("total_frames")
    check("fps ada dan > 0", isinstance(fps, (int, float)) and fps > 0, str(fps))
    check("cues tidak kosong", len(cues) > 0, f"{len(cues)} cue")

    frames = []
    for i, c in enumerate(cues):
        frame = c.get("at_frame")
        sec = c.get("at_seconds")
        check(f"cue {i}: at_frame bilangan bulat >= 0",
              isinstance(frame, int) and frame >= 0, str(frame))
        check(f"cue {i}: at_seconds == at_frame / fps",
              isinstance(sec, (int, float)) and abs(sec - frame / fps) < 0.01,
              f"{sec} vs {frame / fps:.2f}")
        check(f"cue {i}: kind valid", c.get("kind") in KNOWN_KINDS, str(c.get("kind")))
        check(f"cue {i}: label tidak kosong",
              isinstance(c.get("label"), str) and bool(c["label"].strip()))
        frames.append(frame)
    check("cues terurut menaik berdasarkan at_frame", frames == sorted(frames))
    if total is not None and frames:
        check("cue terakhir di dalam total_frames",
              frames[-1] < total, f"{frames[-1]} < {total}")
    sounding = [c for c in cues if c.get("kind") != "cut"]
    for a, b in zip(sounding, sounding[1:]):
        check(f"jeda SFX f{a['at_frame']} -> f{b['at_frame']} >= {MIN_SFX_GAP_FRAMES} frame",
              b["at_frame"] - a["at_frame"] >= MIN_SFX_GAP_FRAMES,
              f"{b['at_frame'] - a['at_frame']} frame")

    # Keterbacaan caption bila script.json bersebelahan ada (opsional).
    script_path = path.with_name(path.name.replace("cues", "script"))
    if script_path.exists():
        script = json.loads(script_path.read_text(encoding="utf-8"))
        for i, beat in enumerate(script.get("beats", []), start=1):
            dur = (beat["end_seconds"] - beat["start_seconds"]) * fps
            if beat.get("screen_text") in (None, "—"):
                continue
            for p in [c for c in cues if c["kind"] in ("pop", "ding")
                      and beat["start_frame"] <= c["at_frame"] < beat["start_frame"] + dur]:
                left = beat["start_frame"] + dur - p["at_frame"]
                check(f"beat {i}: caption dari f{p['at_frame']} sisa >= {MIN_CAPTION_FRAMES} frame",
                      left >= MIN_CAPTION_FRAMES, f"sisa {left} frame")
    else:
        print(f"(info) {script_path.name} tidak ada — cek caption dilewati)")

    print()
    if failures:
        print(f"GAGAL: {len(failures)} cek tidak lolos")
        return 1
    print("SEMUA CEK CUES LOLOS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
