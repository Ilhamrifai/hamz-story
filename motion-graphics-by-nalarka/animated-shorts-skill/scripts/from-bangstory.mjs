// Builds an episode's voice and timing from a Bang Story project's narration instead of Kokoro (Kokoro speaks English only).
// node scripts/from-bangstory.mjs <ep> <narr.json> <shot starts...>
// narr.json: the project's clips in order ({ durationMs, audio, words: [{ text, start, end }] }), read from the app's database.
// Each shot starts at a word time (seconds on the joined timeline); its words are the ones until the next shot.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [ep, narrFile, ...starts] = process.argv.slice(2);
const clips = JSON.parse(fs.readFileSync(narrFile, "utf8"));
// The Bang Story app's own ffmpeg (two folders up), else Remotion's copy, else one on PATH.
const ff = [path.resolve("../../node_modules/ffmpeg-static/ffmpeg.exe"), path.resolve("node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe")].find((p) => fs.existsSync(p)) ?? "ffmpeg";

fs.mkdirSync(`public/${ep}`, { recursive: true });
fs.mkdirSync(`episodes/${ep}`, { recursive: true });

// One take: the clips back to back, each padded or cut to its clip length so word times stay where the app put them.
const inputs = clips.flatMap((c) => ["-i", c.audio]);
const chain = clips.map((c, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=mono,apad,atrim=0:${(c.durationMs / 1000).toFixed(3)}[a${i}]`).join(";");
const join = clips.map((_, i) => `[a${i}]`).join("") + `concat=n=${clips.length}:v=0:a=1[out]`;
execFileSync(ff, ["-v", "error", "-y", ...inputs, "-filter_complex", `${chain};${join}`, "-map", "[out]", "-c:a", "pcm_s16le", `public/${ep}/voice.wav`]);

let offset = 0;
const words = [];
for (const c of clips) {
  for (const w of c.words) words.push({ w: w.text, start: +(w.start + offset).toFixed(3), end: +(w.end + offset).toFixed(3) });
  offset += c.durationMs / 1000;
}
const cuts = starts.map(Number).sort((a, b) => a - b);
const shots = cuts.map((s, i) => {
  const next = cuts[i + 1] ?? Infinity;
  const ws = words.filter((w) => w.start >= s - 0.01 && w.start < next - 0.01);
  return { id: i + 1, start: i === 0 ? 0 : s, end: ws.length ? ws[ws.length - 1].end : s + 0.5, words: ws };
});
const timing = { voice: "gemini (Bang Story)", speed: 1, total: +offset.toFixed(3), shots };
fs.writeFileSync(`episodes/${ep}/timing.json`, JSON.stringify(timing, null, 1));
fs.writeFileSync(`episodes/${ep}/shots.json`, JSON.stringify(shots.map((s) => ({ id: s.id, text: s.words.map((w) => w.w).join(" ") })), null, 1));
for (const s of shots) console.log(String(s.id).padStart(2), s.start.toFixed(2), (s.end - s.start).toFixed(2) + "s", s.words.map((w) => w.w).join(" "));
console.log("total", offset.toFixed(2));
