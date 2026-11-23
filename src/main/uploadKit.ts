import { writeFileSync } from 'node:fs'
import { LANGUAGES } from '@shared/models'
import { getStyle } from '@shared/styles'
import type { Asset, ProjectBundle } from '@shared/types'
import { audioCredits, audioInventory } from '@shared/audioLicense'
import { projectHadith, hadithReference, hadithReferenceLines } from '@shared/hadith'
import { confirmedFactClaims, exportResearch } from '@shared/research'
import { generateJson } from './services/llm'

/**
 * The text a creator pastes when uploading to YouTube or Facebook: title, description with chapters, tags and
 * an AI disclosure, written next to the exported video. A failing AI call falls back to the project's own text,
 * so this never fails the export.
 */

interface Chapter {
  start: number
  title: string
}

interface Kit {
  title: string
  description: string
  hashtags: string[]
  tags: string[]
  chapters: Chapter[]
}

// YouTube shows chapters only when there are at least three, the first at 0:00 and each at least 10 seconds long.
const MIN_CHAPTER_SEC = 10
// YouTube's limits for the title and for all tags together.
const TITLE_MAX = 100
const TAGS_MAX = 480

const KIT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', description: 'Video title, at most 90 characters. Curious and specific, honest (no false clickbait), at most one emoji.' },
    description: {
      type: 'string',
      description: '2 to 4 short paragraphs: a hook, what the viewer will see or learn, then an invitation to comment or subscribe. No chapters, hashtags or links.'
    },
    hashtags: { type: 'array', items: { type: 'string' }, description: 'Exactly 3 hashtags, each starting with #, no spaces.' },
    tags: { type: 'array', items: { type: 'string' }, description: '10 to 15 search keywords or short phrases people would type, most specific first.' },
    chapters: {
      type: 'array',
      description: '4 to 8 chapters. scene = the number of the scene where the chapter starts; the first chapter starts at scene 1. Titles of 2 to 5 words.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: { scene: { type: 'integer' }, title: { type: 'string' } },
        required: ['scene', 'title']
      }
    }
  },
  required: ['title', 'description', 'hashtags', 'tags', 'chapters']
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
// Models can ignore the no-links instruction; only the reviewed source section may add generated references.
const withoutLinks = (text: string): string => text.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/gi, '$1')
  .replace(/(?:https?:\/\/|www\.)[^\s<>"']+/gi, '').trim()
// Models behind OpenAI-compatible routers may send text where a list belongs (see story.ts).
const strings = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).map((x) => str(x)).filter(Boolean)

const pad = (n: number): string => String(n).padStart(2, '0')

function stamp(sec: number): string {
  const s = Math.floor(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

/** Keeps chapters YouTube accepts: first at 0:00, increasing, each at least 10 s; fewer than three means none. */
function validChapters(list: Chapter[], total: number): Chapter[] {
  const sorted = list.filter((c) => c.title).sort((a, b) => a.start - b.start)
  if (!sorted.length) return []
  const out: Chapter[] = [{ start: 0, title: sorted[0].title }]
  for (const c of sorted.slice(1)) {
    if (c.start - out[out.length - 1].start >= MIN_CHAPTER_SEC && total - c.start >= MIN_CHAPTER_SEC) out.push(c)
  }
  return out.length >= 3 ? out : []
}

/** Without an AI answer: about one chapter per 45 seconds, each starting at a scene and named after it. */
function evenChapters(scenes: Chapter[], total: number): Chapter[] {
  const count = Math.min(8, Math.max(3, Math.round(total / 45)))
  const out: Chapter[] = []
  for (let k = 0; k < count; k++) {
    const target = (total * k) / count
    const near = scenes.reduce((best, s) => (Math.abs(s.start - target) < Math.abs(best.start - target) ? s : best))
    if (!out.some((c) => c.start === near.start)) out.push(near)
  }
  return validChapters(out, total)
}

/** Which parts of the video an AI made, from the assets the clips actually use. */
function aiParts(bundle: ProjectBundle): { voice: boolean; images: boolean; video: boolean } {
  const byId = new Map<string, Asset>(bundle.assets.map((a) => [a.id, a]))
  const made = (id: string | null): boolean => {
    const a = id ? byId.get(id) : undefined
    return !!a && a.provider !== 'local'
  }
  return {
    voice: bundle.clips.some((c) => made(c.audioAssetId)),
    images: bundle.clips.some((c) => made(c.imageAssetId)),
    video: bundle.clips.some((c) => c.motionType === 'video' && made(c.videoAssetId))
  }
}

function disclosure(bundle: ProjectBundle): string {
  const p = aiParts(bundle)
  const id = bundle.project.language === 'id'
  const parts = id
    ? ['naskah', p.images && 'gambar', p.video && 'video', p.voice && 'suara narator'].filter(Boolean)
    : ['script', p.images && 'images', p.video && 'video', p.voice && 'narrator voice'].filter(Boolean)
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${id ? 'dan' : 'and'} ${parts[parts.length - 1]}` : parts[0]
  return id ? `Video ini dibuat dengan bantuan AI (${joined}).` : `This video was made with the help of AI (${joined}).`
}

async function aiKit(bundle: ProjectBundle, scenes: Chapter[]): Promise<Kit> {
  const { project, clips } = bundle
  const lang = LANGUAGES.find((l) => l.code === project.language)?.english ?? 'Indonesian'
  const system = [
    'You write the upload text for a YouTube / Facebook video: title, description, hashtags, search tags and chapters.',
    `Write everything in ${lang}. Be accurate to the script: never promise anything the video does not show.`,
    'Chapters group neighbouring scenes into parts of the story; each part should last at least 20 seconds.'
  ].join(' ')
  const prompt = [
    `Working title: ${project.title}`,
    `Idea: ${project.synopsis.slice(0, 1500)}`,
    `Scenes (number, start time, title, narration):\n${clips
      .map((c, i) => `${i + 1}. [${stamp(scenes[i].start)}] ${c.title} — ${c.narration.replace(/<[^>]+>/g, '').slice(0, 140)}`)
      .join('\n')}`
  ].join('\n\n')
  const r = await generateJson<Record<string, unknown>>({ system, prompt, schema: KIT_SCHEMA, name: 'upload_kit' })
  const chapters = (Array.isArray(r.chapters) ? r.chapters : [])
    .map((c) => {
      const n = Number((c as { scene?: unknown })?.scene)
      const scene = Number.isInteger(n) ? scenes[n - 1] : undefined
      return scene ? { start: scene.start, title: str((c as { title?: unknown }).title) } : null
    })
    .filter((c): c is Chapter => !!c)
  return {
    title: withoutLinks(str(r.title)),
    description: withoutLinks(str(r.description)),
    hashtags: strings(r.hashtags).map(withoutLinks).filter(Boolean).map((h) => `#${h.replace(/^#+/, '').replace(/\s+/g, '')}`),
    tags: strings(r.tags).map(withoutLinks).filter(Boolean).map((t) => t.replace(/^#+/, '')),
    chapters: chapters.map((c) => ({ ...c, title: withoutLinks(c.title) }))
  }
}

function tagLine(tags: string[]): string {
  const out: string[] = []
  for (const t of [...new Set(tags)]) {
    if ([...out, t].join(', ').length > TAGS_MAX) break
    out.push(t)
  }
  return out.join(', ')
}

/** `<video>-upload.txt` next to the exported video. */
export function uploadKitPath(videoPath: string): string {
  return videoPath.replace(/\.mp4$/i, '') + '-upload.txt'
}

/** Writes the upload text for an exported video. `starts` are the clips' start times in the exported file. */
export async function writeUploadKit(
  bundle: ProjectBundle,
  videoPath: string,
  starts: number[],
  total: number,
  srt: boolean,
  thumbnail: string | null = null
): Promise<void> {
  const scenes: Chapter[] = bundle.clips.map((c, i) => ({ start: starts[i] ?? 0, title: c.title }))
  const notes: string[] = []
  let kit: Kit
  try {
    kit = await aiKit(bundle, scenes)
  } catch (e) {
    notes.push(`AI belum bisa menyusun judul dan deskripsi (${(e as Error).message}). Isinya diambil dari judul dan ide cerita proyek.`)
    kit = { title: '', description: '', hashtags: [], tags: [], chapters: [] }
  }
  const title = (kit.title || bundle.project.title).slice(0, TITLE_MAX)
  const description = kit.description || bundle.project.synopsis.slice(0, 600)
  const chapters = validChapters(kit.chapters, total).length ? validChapters(kit.chapters, total) : evenChapters(scenes, total)

  const style = getStyle(bundle.project.styleId)
  const ai = aiParts(bundle)
  notes.push(
    style.category === 'realistis' && (ai.images || ai.video)
      ? 'YouTube: di bagian "Konten yang diubah atau sintetis", pilih Ya. Gaya visual proyek ini realistis, jadi penonton bisa mengira gambarnya nyata.'
      : 'YouTube: label "Konten yang diubah atau sintetis" wajib kalau ada gambar/suara AI yang tampak nyata atau meniru orang/kejadian nyata. Untuk ilustrasi 2D/kartun biasanya tidak wajib, tapi kalimat pengungkapan AI di deskripsi tetap disarankan.',
    'Facebook: tandai "AI info" kalau ada visual atau suara AI yang terlihat atau terdengar nyata.',
    chapters.length
      ? 'Chapter otomatis muncul di YouTube karena timestamp-nya ada di deskripsi.'
      : 'Video terlalu pendek untuk chapter YouTube (butuh minimal 3 bagian, masing-masing 10 detik).'
  )
  if (srt) notes.push('Unggah juga file .srt di sebelah video sebagai subtitle (YouTube Studio › Subtitle).')
  notes.push(
    thumbnail
      ? `Thumbnail: ${thumbnail} (di folder yang sama). Unggah di YouTube Studio › Thumbnail.`
      : 'Belum ada thumbnail. Buat di langkah 5 Thumbnail, lalu ekspor lagi atau unggah file-nya langsung.'
  )

  // The public description shares the same reviewed, current-scene references as the source notes.
  const claims = bundle.project.editor.factCheck?.claims ?? []
  const research = bundle.project.editor.research
  const selected = exportResearch(bundle)
  const researched = selected.sources.map((s) => {
    const direct = selected.scenes.some((scene) => scene.citations.some((c) => c.scope === 'direct' && c.sourceIds.includes(s.id)))
    return `${direct ? '' : bundle.project.language === 'id' ? '[Latar penjelasan] ' : '[Background] '}${s.title}: ${s.url}`
  })
  const sources = [...new Set([...researched, ...confirmedFactClaims(bundle).map((c) => c.source.trim())])]
  if (research?.sources.some((s) => !selected.sources.some((x) => x.id === s.id)))
    notes.unshift('Kandidat sumber yang belum terbaca, belum diperiksa, atau tidak mendukung narasi saat ini tidak masuk deskripsi. Cari ulang sumber dan jalankan Cek fakta bila diperlukan.')
  const open = claims.filter((c) => c.verdict !== 'likely' && !c.done).length
  if (open) notes.unshift(`Masih ada ${open} klaim di cek fakta (langkah Naskah) yang belum kamu tandai sudah dicek. Periksa dulu sebelum upload.`)
  const audio = audioInventory(bundle.project.editor, bundle.clips, Object.fromEntries(bundle.assets.map((a) => [a.id, a])))
  const unlicensed = audio.filter((u) => u.missing).length
  if (unlicensed) notes.unshift(`${unlicensed} file audio belum dicatat sumber dan lisensinya (dialog ekspor › Lisensi audio). Catat dulu supaya mudah menjawab klaim hak cipta.`)
  const credits = audioCredits(audio)
  // The hadith's reference goes in the description too: viewers who want to check it should not have to pause on the card.
  const hadith = projectHadith(bundle.project.editor.hikmah)
  const hadithLine = hadith ? [`Hadis: ${hadithReference(hadith)}, diriwayatkan oleh ${hadith.narrator}.`, ...hadithReferenceLines(hadith)].join('\n') : ''
  const section = (name: string, body: string): string => `=== ${name} ===\n${body.trim()}\n`
  const descriptionBlock = [
    description,
    chapters.length ? `Chapter:\n${chapters.map((c) => `${stamp(c.start)} ${c.title}`).join('\n')}` : '',
    hadithLine,
    sources.length ? `${bundle.project.language === 'id' ? 'Sumber' : 'Sources'}:\n${sources.map((s) => `- ${s}`).join('\n')}` : '',
    credits.length ? `${bundle.project.language === 'id' ? 'Musik dan efek suara' : 'Music and sound effects'}:\n${credits.map((c) => `- ${c}`).join('\n')}` : '',
    disclosure(bundle),
    kit.hashtags.slice(0, 3).join(' ')
  ]
    .filter(Boolean)
    .join('\n\n')
  const text = [
    section('JUDUL', title),
    section('DESKRIPSI (salin semua di bawah ini)', descriptionBlock),
    section('TAG (kolom Tag YouTube)', tagLine(kit.tags) || '(kosong)'),
    // Viewers who want to check a hadith look in the comments first; a pinned comment keeps the reference above the replies.
    ...(hadithLine ? [section('KOMENTAR SEMATAN (kirim sebagai komentar lalu sematkan)', hadithLine)] : []),
    section('CATATAN UPLOAD', notes.map((n) => `- ${n}`).join('\n'))
  ].join('\n')
  writeFileSync(uploadKitPath(videoPath), text, 'utf8')
}
