import { castForPicture } from '@shared/cast'
import { nativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, dirname, extname } from 'node:path'
import { estimateWordTimings } from '@shared/captions'
import { clipCaptionWords, clipShots, usesShots } from '@shared/timeline'
import { creativeVideoTarget } from '@shared/videoCreative'
import { VOICE_PAD_MS, minVoicedClipMs, splitAvoid, videoPromptFor } from '@shared/script'
import { stripVoiceTags, voicePaceOf, voiceStyleOf } from '@shared/speech'
import { hasAnimationVisual } from '@shared/animation'
import { selectedVideoClips } from '@shared/videoSelection'
import { productPhotosOf } from './affiliatePhotos'
import { getImageModel, soundRuleFor, getVideoModel, imageBody, maxRefs, promptLimit, videoBody } from '@shared/higgsfield'
import { labelRule, textLabels } from '@shared/layouts'
import { NO_TEXT, getStyle, type VisualStyle } from '@shared/styles'
import type { AspectRatio, Asset, ImageAspect, AssetMeta, Character, Clip, CreditEstimate, Job, Project, WordTiming } from '@shared/types'
import { getDb } from './db'
import { emit } from './events'
import { runJob, type TaskCtx } from './jobs'
import { queueVideoSounds } from './videoSounds'
import { assetAbsPath } from './paths'
import {
  activeJobFor,
  charactersOf,
  clipsOf,
  getAsset,
  getCharacter,
  getClip,
  getJob,
  getProject,
  insertAsset,
  insertJob,
  patchClip,
  referenceFrameOf,
  setCharacterSheet,
  touchProject,
  unfinishedJobs,
  updateAssetMeta,
  updateJob
} from './repo'
import { dropCache, getSettings, readCache, writeCache } from './settings'
import { probeDurationMs, probeSize, speedUp } from './services/audio'
import * as eleven from './services/elevenlabs'
import * as gemini from './services/gemini'
import * as hf from './services/higgsfield'
import * as gflow from './services/gflow'
import * as openaiImage from './services/openaiImage'
import { skillGenerateImage } from './services/flowSkill'
import { downloadTo, sleep } from './services/http'
import { writeShotPrompts } from './story'
import { styleRefDataUrl, styleRefPaths, styleRefPublicUrl } from './styleRefs'

const DAY = 24 * 60 * 60 * 1000

function extFromType(contentType: string, url: string, fallback: string): string {
  if (/png/.test(contentType)) return '.png'
  if (/jpe?g/.test(contentType)) return '.jpg'
  if (/webp/.test(contentType)) return '.webp'
  if (/mp4/.test(contentType)) return '.mp4'
  const m = /\.(png|jpe?g|webp|mp4|mov)(\?|$)/i.exec(url)
  return m ? `.${m[1].toLowerCase()}` : fallback
}

function saveFile(projectId: string, folder: string, ext: string, bytes: Buffer): string {
  const rel = `${folder}/${randomUUID()}${ext}`
  const abs = assetAbsPath(projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, bytes)
  return rel
}

/** A URL Higgsfield can fetch for a stored asset: its own recent result URL, or a fresh upload. */
async function publicUrlFor(asset: Asset, signal: AbortSignal): Promise<string> {
  if (asset.remoteUrl && asset.provider === 'higgsfield' && Date.now() - asset.createdAt < 6 * DAY) return asset.remoteUrl
  const up = asset.meta.uploadedUrl as string | undefined
  const at = asset.meta.uploadedAt as number | undefined
  if (up && at && Date.now() - at < 0.5 * DAY) return up
  const url = await hf.uploadFile(assetAbsPath(asset.projectId, asset.localPath), signal)
  updateAssetMeta(asset.id, { ...asset.meta, uploadedUrl: url, uploadedAt: Date.now() })
  return url
}

function imageProgress(ctx: TaskCtx, what: string) {
  return (status: hf.HfStatus, elapsed: number): void => {
    if (status === 'queued') ctx.progress(0.12, 'Mengantre di Higgsfield')
    else ctx.progress(0.15 + 0.75 * (1 - Math.exp(-elapsed / 45_000)), what)
  }
}

// ---------- prompts ----------

function characterLine(c: Character): string {
  return `${c.name}: ${c.description}`
}

/**
 * The image prompt for a clip. The scene comes first so the model gets the content right, then who the
 * characters are, then the art style. Clothing follows the scene's Wardrobe line when it has one, so a
 * character can change out of the outfit on their reference sheet (no spacesuit indoors).
 */
function clipPrompt(
  project: Project,
  clip: Clip,
  chars: Character[],
  refNames: string[],
  limit: number,
  aspect: AspectRatio = project.aspectRatio,
  /** The first reference image is picture 1 of this clip (for its further pictures). */
  sceneRef = false,
  /** How many of the last reference images are the style's example pictures. */
  styleRefs = 0,
  productRefs = 0,
  referenceLayout = false
): string {
  const style = getStyle(project.styleId)
  const { scene, avoid } = splitAvoid(clip.visualPrompt)
  const wardrobe = /^\s*wardrobe\s*:/im.test(scene)
  const figure = figureRule(style)
  // A creative picture (comparison, map, diagram) shows its own labels, so the style's "no text" rule gives way to
  // exactly those words; every other picture keeps it.
  const labels = textLabels(scene)
  const styleText = labels.length || productRefs ? style.prompt.replace(NO_TEXT, '').trim() : style.prompt
  const words = labels.length ? labelRule(labels) : ''
  // A detailed scene read first pulls the picture toward realism; a fixed figure design has to lead instead.
  const parts = figure ? [`Art style: ${styleText}`, `Scene:\n${scene}`] : [`Scene:\n${scene}`]
  const productRule = productRefs
    ? `Reference images ${sceneRef ? `2 to ${1 + productRefs}` : `1 to ${productRefs}`} are PHOTOS OF THE ACTUAL PRODUCT, not style examples or character sheets. Preserve that exact product's visible shape, packaging, colors, logo and readable markings. Do not invent components, variants or specifications. Fit it into the requested scene; do not replace it with a generic product. Product fidelity takes precedence over art-style changes to the product itself. These photos do not prove performance claims.`
    : ''
  if (productRule) parts.unshift(productRule)
  if (chars.length)
    parts.push(
      `Recurring characters in this scene. ${figure ?? `Keep each one's body, face, hair and skin exactly as described${refNames.length ? ' and as on their reference sheet' : ''}.`}` +
        (figure
          ? ''
          : wardrobe
            ? ' Their clothing follows the Wardrobe line of the scene: the default outfit only where it says so, otherwise the custom outfit.'
            : ' They wear their default outfit.') +
        `\n${chars.map(characterLine).join('\n')}`
    )
  if (sceneRef)
    parts.push(
      referenceLayout ? 'The FIRST image is the opening frame of a reference video, used ONLY for framing, camera angle, composition, staging and lighting. Replace its product and any source brand with the actual product in the following product photos. Do not copy source captions, watermarks, logos or packaging. The resulting image must show the user\'s actual product. Follow the supplied presentation preference for people and hands.' :
      'The first reference image is an earlier picture of this same scene. Keep its place, background, time of day, lighting, colors, props and ' +
        "every character's look exactly the same, as if filmed by the same camera a moment later. Show only the new action and framing described " +
        'above; do not copy its composition or camera angle.'
    )
  if (refNames.length)
    parts.push(
      `${productRefs ? 'The reference images after the product photos' : sceneRef ? 'The other reference images' : 'Reference images'} are character sheets, in this order: ${refNames.join(', ')}. ` +
        // Sheets drawn before the figure rule existed may show full outfits; the rule wins over them.
        (figure
          ? "Use them only for each character's colors and headwear; the figure design and clothing rule above win over the sheet. "
          : "Use them for each character's identity, proportions and colors. " +
            (wardrobe ? 'Copy the costume from a sheet only for characters whose Wardrobe line says "default outfit". ' : 'Match the costume to the sheet. ')) +
        'Do not copy the sheet layout, poses or plain background.'
    )
  if (styleRefs) parts.push(styleRefRule(styleRefs))
  if (!figure) parts.push(`Art style: ${styleText}`)
  if (words) parts.push(words)
  if (avoid) parts.push(`Must not appear in the image: ${avoid}.`)
  parts.push(
    aspect === '9:16'
      ? 'Frame format 9:16 (vertical, for Shorts/Reels), full-bleed composition with the main subject in the middle of the frame.'
      : `Frame format ${aspect}, full-bleed composition.`
  )
  const full = parts.join('\n\n')
  if (full.length <= limit) return full
  // Models with short prompt limits get the scene first, so trimming only loses style detail.
  return [productRule, referenceLayout && 'First image: composition reference only. Replace its product/brand with the actual product photos. Do not copy source text.', scene, words, chars.map(characterLine).join('; '), chars.length && figure, avoid && `Must not appear: ${avoid}.`, styleRefRule(styleRefs), styleText]
    .filter(Boolean)
    .join('\n\n')
}

/** For styles that draw everyone as one stylized figure: what of the cast descriptions still applies. */
function figureRule(style: VisualStyle): string | null {
  if (!style.figure) return null
  // A clothed figure keeps each person's build and is told apart by the whole outfit; a stick figure only by colours.
  if (style.keepsBuild) return (
    `Draw EVERY character as ${style.characterHint}, exactly in the art style. The skin tone and face shape` +
    `${style.keepsFacialHair ? '' : ' and facial hair'} in the descriptions do NOT apply to this head; their hair (style and color, drawn on top of the white head)` +
    `${style.keepsFacialHair ? ', moustache or beard' : ''}, age and body build (child, slim, stout, tall) DO. ${style.figure} ` +
    'Tell the characters apart by their hair, outfits, build, headwear and accessories.'
  )
  return (
    `Draw EVERY character as ${style.characterHint}, exactly in the art style. The skin tone, face shape, hair, ` +
    `facial hair and body build in the descriptions do NOT apply to this figure. ${style.figure} ` +
    'Tell the characters apart only by these colors, headwear and props.'
  )
}

function sheetPrompt(project: Project, c: Character, styleRefs = 0): string {
  const style = getStyle(project.styleId)
  const figure = figureRule(style)
  return [
    style.prompt,
    `Character reference sheet for "${c.name}": ${c.description}. The character is ${style.characterHint}.${figure ? ` ${figure}` : ''}`,
    'Show the SAME character three times side by side: front view, three-quarter view and side view, full body, neutral standing pose, evenly spaced, on a plain light neutral background (this overrides any background instruction above). Consistent proportions, costume and colors in all three views.',
    // A sheet's only references are style examples, so "the last" means all of them.
    styleRefRule(styleRefs).replace(/^The last (\d+ )?/, 'The ')
  ]
    .filter(Boolean)
    .join('\n\n')
}

// ---------- waiting for character sheets ----------

async function waitForSheets(characterIds: string[], signal: AbortSignal): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < 15 * 60 * 1000) {
    const pending = characterIds.some((id) => activeJobFor({ characterId: id }, 'sheet'))
    if (!pending) return
    await sleep(2000, signal)
  }
}

/**
 * Up to `limit` character sheets (after any that are still being drawn), in the order of `chars`, each turned
 * into whatever the image service reads: a public URL for Higgsfield, a data URL for the OpenAI endpoint.
 */
async function collectSheets(
  limit: number,
  chars: Character[],
  signal: AbortSignal,
  toRef: (sheet: Asset) => Promise<string>,
  serialQueue = false
): Promise<{ urls: string[]; names: string[] }> {
  if (limit === 0) return { urls: [], names: [] }
  // A Flow job holds the only queue slot; a dependency queued behind it cannot progress.
  if (serialQueue && chars.some((c) => activeJobFor({ characterId: c.id }, 'sheet')?.status === 'queued'))
    throw new Error('Lembar karakter masih mengantre. Selesaikan lembar karakter dulu, lalu buat gambar ini lagi.')
  await waitForSheets(
    chars.map((c) => c.id),
    signal
  )
  const urls: string[] = []
  const names: string[] = []
  for (const c of chars) {
    const fresh = getCharacter(c.id)
    const sheet = getAsset(fresh.sheetAssetId)
    if (!sheet || urls.length >= limit) continue
    urls.push(await toRef(sheet))
    names.push(fresh.name)
  }
  return { urls, names }
}

interface PictureRefs {
  urls: string[]
  /** Characters whose sheets are in `urls`, in order. */
  names: string[]
  /** How many of the last `urls` are the style's example pictures. */
  styleCount: number
  productCount: number
}

/**
 * Keep references in the order named by the prompt: scene, actual product, character sheets, then style examples.
 * Product identity takes priority, while preserving room for a presenter when the model has enough slots.
 */
async function pictureRefs(
  limit: number,
  project: Project,
  chars: Character[],
  signal: AbortSignal,
  via: 'data' | 'higgsfield' | 'local',
  first: Asset | null = null,
  includeProduct = false
): Promise<PictureRefs> {
  const toRef = (a: Asset): Promise<string> => (via === 'local' ? Promise.resolve(assetAbsPath(a.projectId, a.localPath)) : via === 'data' ? sheetDataUrl(a) : publicUrlFor(a, signal))
  const examples = limit > 0 ? styleRefPaths(project.styleId) : []
  const headRoom = Math.max(0, limit - (first ? 1 : 0))
  const products = includeProduct ? productPhotosOf(project).slice(0, Math.max(0, headRoom - (chars.length && headRoom > 1 ? 1 : 0))) : []
  const room = Math.max(0, headRoom - products.length)
  const sheets = await collectSheets(Math.max(0, room - (products.length ? 0 : Math.min(1, examples.length))), chars, signal, toRef, via === 'local')
  const style = await Promise.all(
    examples.slice(0, room - sheets.urls.length).map((p) => (via === 'local' ? p : via === 'data' ? styleRefDataUrl(p) : styleRefPublicUrl(p, signal)))
  )
  const head = first ? [await toRef(first)] : []
  const productUrls = await Promise.all(products.map(toRef))
  return { urls: [...head, ...productUrls, ...sheets.urls, ...style], names: sheets.names, styleCount: style.length, productCount: products.length }
}

/** Tells the model what the style's example pictures (the last references) are for. */
function styleRefRule(count: number): string {
  if (!count) return ''
  const which = count === 1 ? 'The last reference image is a STYLE EXAMPLE' : `The last ${count} reference images are STYLE EXAMPLES`
  return (
    `${which}: draw this picture exactly in that drawing style, with the same line weight, outlines, colors, shading, ` +
    `character design and proportions. Do not copy ${count === 1 ? 'its' : 'their'} subjects, scene, layout, text or composition.`
  )
}

const IMAGE_MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }

/** The OpenAI endpoint (usually 9router on this machine) takes sheets inline, so nothing is uploaded anywhere. */
async function sheetDataUrl(sheet: Asset): Promise<string> {
  const bytes = await readFile(assetAbsPath(sheet.projectId, sheet.localPath))
  return `data:${IMAGE_MIME[extname(sheet.localPath).toLowerCase()] ?? 'image/png'};base64,${bytes.toString('base64')}`
}

// ---------- finishing a Higgsfield request (also used to resume after a restart) ----------

interface HfPayload {
  target: 'clip-image' | 'sheet' | 'clip-video' | 'thumbnail' | 'overlay'
  model: string
  prompt: string
  /** Frame format of a picture; a clip picture in another format than the project's is kept as a version only. */
  aspect?: AspectRatio
  /** Preserve newer source edits even if a queued video finishes after an app restart. */
  videoRevision?: string
}

async function finishHiggsfield(ctx: TaskCtx, job: Job, requestId: string, payload: HfPayload): Promise<string> {
  const isVideo = payload.target === 'clip-video'
  const result = await hf.waitForResult(
    requestId,
    imageProgress(ctx, isVideo ? 'Membuat video' : payload.target === 'sheet' ? 'Membuat lembar karakter' : 'Membuat gambar'),
    ctx.signal,
    isVideo ? 30 * 60 * 1000 : 15 * 60 * 1000
  )
  const url = isVideo ? result.video?.url : result.images?.[0]?.url
  if (!url) throw new Error('Higgsfield selesai tanpa file hasil')
  ctx.progress(0.93, 'Mengunduh hasil')
  const downloaded = await downloadTo(url, ctx.signal)
  // A pop-up picture is square even when the model drew its own default frame.
  const { bytes, contentType } = payload.target === 'overlay' ? squareCrop(downloaded.bytes, downloaded.contentType) : downloaded
  const rel = saveFile(job.projectId, isVideo ? 'videos' : 'images', extFromType(contentType, url, isVideo ? '.mp4' : '.png'), bytes)
  const abs = assetAbsPath(job.projectId, rel)
  const size = await probeSize(abs)
  const durationMs = isVideo ? await probeDurationMs(abs).catch(() => null) : null
  const asset = insertAsset({
    projectId: job.projectId,
    clipId: job.clipId,
    characterId: job.characterId,
    kind: isVideo ? 'video' : 'image',
    provider: 'higgsfield',
    model: payload.model,
    prompt: payload.prompt,
    remoteId: requestId,
    remoteUrl: url,
    localPath: rel,
    durationMs,
    width: size?.width ?? null,
    height: size?.height ?? null,
    meta: imageMeta(job, payload.aspect)
  })
  emit.asset(asset)
  if (!payload.videoRevision || videoSourceMatches(getClip(job.clipId!), job.shotId ?? null, payload.videoRevision)) attachResult(job, asset)
  if (isVideo) queueVideoSounds(asset.id)
  return asset.id
}

/** A clip picture's format, and whether it is one of the clip's further pictures (kept out of its version list). */
function imageMeta(job: Job, aspect?: AspectRatio): AssetMeta | undefined {
  if (!aspect && !job.shotId) return undefined
  return { ...(aspect ? { aspect } : {}), ...(job.shotId ? { shot: true } : {}) }
}

/** A finished image or video becomes its character's sheet or its clip's visual. */
function attachResult(job: Job, asset: Asset): void {
  if (job.characterId) {
    setCharacterSheet(job.characterId, asset.id)
    emit.character({ characterId: job.characterId, patch: { sheetAssetId: asset.id } })
  } else if (job.clipId && job.shotId) {
    attachToShot(job.clipId, job.shotId, asset)
  } else if (job.clipId) {
    // A picture made in the other frame format (9:16 for Shorts in a 16:9 video, or the reverse) is kept as a
    // version to download or use in a copy of the project; swapping it in would crop it badly in this video.
    const aspect = asset.meta.aspect
    if (!(asset.kind === 'image' && aspect && aspect !== getProject(job.projectId).aspectRatio)) attachToClip(job.projectId, job.clipId, asset)
  }
  touchProject(job.projectId)
}

// GPT Image reads long prompts; 4000 also fits DALL·E 3, the shortest common limit on these endpoints.
const OPENAI_PROMPT_LIMIT = 4000

/** Share prompts and result attachment across providers that return a local image. */
function startLocalImage(job: Job, build: (ctx: TaskCtx) => Promise<{ prompt: string; aspect: ImageAspect; refs?: string[] }>): Job {
  emit.job(job)
  return runJob(job, job.provider === 'gflow' ? 'gflow' : 'image', async (ctx) => {
    ctx.progress(0.05, 'Menyiapkan prompt')
    const { prompt, aspect, refs } = await build(ctx)
    // One request with no progress reports; GPT Image usually takes 30–90 seconds.
    ctx.progress(0.15, 'Membuat gambar')
    const generate = async () => {
      if (job.provider !== 'gflow') return openaiImage.generate(prompt, aspect, ctx.signal, refs)
      const out = assetAbsPath(job.projectId, `images/.flow-${randomUUID()}.png`)
      // Flow draws only video frames; a square picture is cut from the middle of a landscape one below.
      try { return await skillGenerateImage({ prompt, aspect: aspect === '1:1' ? '16:9' : aspect, refs: refs ?? [], out, signal: ctx.signal }) }
      finally { rmSync(out, { force: true }) }
    }
    const made = await generate()
    const { bytes, contentType } = aspect === '1:1' ? squareCrop(made.bytes, made.contentType) : made
    const model = made.model
    ctx.progress(0.93, 'Menyimpan hasil')
    const rel = saveFile(job.projectId, 'images', extFromType(contentType, '', '.png'), bytes)
    const size = await probeSize(assetAbsPath(job.projectId, rel))
    if (!size) throw new Error('Endpoint gambar mengirim file yang bukan gambar.')
    const asset = insertAsset({
      projectId: job.projectId,
      clipId: job.clipId,
      characterId: job.characterId,
      kind: 'image',
      provider: job.provider,
      model,
      prompt,
      localPath: rel,
      width: size.width,
      height: size.height,
      meta: imageMeta(job, aspect === '1:1' ? undefined : aspect)
    })
    emit.asset(asset)
    attachResult(job, asset)
    return asset.id
  })
}

/** The middle square of a picture, as PNG; a picture that is already square, or cannot be read, is kept as it is. */
function squareCrop(bytes: Buffer, contentType: string): { bytes: Buffer; contentType: string } {
  const img = nativeImage.createFromBuffer(bytes)
  if (img.isEmpty()) return { bytes, contentType }
  const { width, height } = img.getSize()
  if (Math.abs(width - height) <= 2) return { bytes, contentType }
  const side = Math.min(width, height)
  return { bytes: img.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side }).toPNG(), contentType: 'image/png' }
}

const usesLocalImages = (): boolean => getSettings().imageProvider !== 'higgsfield'
const localReferenceLimit = (provider: string): Promise<number> => provider === 'gflow' ? Promise.resolve(3) : openaiImage.referenceLimit()
const localReferenceKind = (provider: string): 'local' | 'data' => provider === 'gflow' ? 'local' : 'data'

/** Makes a new image or video the clip's visual; shared by Higgsfield results and imported files. */
export function attachToClip(projectId: string, clipId: string, asset: Asset): void {
  if (asset.kind === 'image') {
    patchClip(clipId, { imageAssetId: asset.id })
    emit.clip({ clipId, patch: { imageAssetId: asset.id } })
    const project = getProject(projectId)
    const first = clipsOf(projectId)[0]
    if (!project.coverAssetId || first?.id === clipId) touchProject(projectId, { coverAssetId: asset.id })
  } else if (asset.kind === 'video') {
    const patch = { videoAssetId: asset.id, motionType: 'video' as const, mediaInMs: 0 }
    patchClip(clipId, patch)
    emit.clip({ clipId, patch })
  }
}

/**
 * Makes an image (or an imported video, which then plays instead of the image) the clip's further picture `shotId`;
 * nothing happens when that picture was removed meanwhile.
 */
export function attachToShot(clipId: string, shotId: string, asset: Asset): void {
  const clip = getClip(clipId)
  if (!clip.shots.some((s) => s.id === shotId)) return
  // A new video is what the user wants to see, so the picture switches to video motion.
  const patch = asset.kind === 'video' ? { videoAssetId: asset.id, motionType: 'video' as const } : { imageAssetId: asset.id }
  const shots = clip.shots.map((s) => (s.id === shotId ? { ...s, ...patch } : s))
  patchClip(clipId, { shots })
  emit.clip({ clipId, patch: { shots } })
}

/** Only formats both the preview (Chromium) and the export (FFmpeg) handle. */
export const IMPORT_EXTENSIONS = { image: ['png', 'jpg', 'jpeg', 'webp'], video: ['mp4'] } as const

/**
 * A picture or video made elsewhere (e.g. in ChatGPT) becomes the clip's visual, exactly like a generated one;
 * with `shotId`, the picture becomes that further picture of the clip instead.
 */
export async function importClipMedia(clipId: string, kind: 'image' | 'video', src: string, shotId?: string): Promise<Asset> {
  const clip = getClip(clipId)
  const ext = extname(src).toLowerCase()
  if (!(IMPORT_EXTENSIONS[kind] as readonly string[]).includes(ext.slice(1)))
    throw new Error(kind === 'video' ? 'Pakai file video MP4.' : 'Pakai file gambar PNG, JPG, atau WebP.')
  const rel = `${kind === 'video' ? 'videos' : 'images'}/${randomUUID()}${ext}`
  const abs = assetAbsPath(clip.projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  copyFileSync(src, abs)
  const size = await probeSize(abs).catch(() => null)
  const durationMs = kind === 'video' ? await probeDurationMs(abs).catch(() => null) : null
  if (!size || (kind === 'video' && !durationMs)) {
    rmSync(abs, { force: true })
    throw new Error(kind === 'video' ? 'Video tidak bisa dibaca. Coba ekspor ulang sebagai MP4.' : 'Gambar tidak bisa dibaca. Pakai file PNG, JPG, atau WebP.')
  }
  const asset = insertAsset({
    projectId: clip.projectId,
    clipId,
    kind,
    provider: 'local',
    prompt: basename(src),
    localPath: rel,
    durationMs,
    width: size.width,
    height: size.height,
    meta: shotId ? { shot: true } : undefined
  })
  emit.asset(asset)
  if (shotId) attachToShot(clipId, shotId, asset)
  else attachToClip(clip.projectId, clipId, asset)
  touchProject(clip.projectId)
  return asset
}

function startHiggsfield(job: Job, build: (ctx: TaskCtx) => Promise<{ endpoint: string; body: Record<string, unknown>; payload: HfPayload }>): Job {
  emit.job(job)
  return runJob(job, 'higgsfield', async (ctx) => {
    ctx.progress(0.04, 'Menyiapkan prompt')
    const { endpoint, body, payload } = await build(ctx)
    ctx.progress(0.08, 'Mengirim ke Higgsfield')
    const requestId = await hf.submit(endpoint, body, ctx.signal)
    ctx.setRemote(requestId)
    updateJobPayload(job.id, payload)
    return finishHiggsfield(ctx, job, requestId, payload)
  })
}

function updateJobPayload(jobId: string, payload: HfPayload): void {
  getDb().prepare('UPDATE jobs SET payload_json = ? WHERE id = ?').run(JSON.stringify(payload), jobId)
}

// ---------- public entry points ----------

/** The clip's picture in the project's format, or in `aspect` (e.g. a 9:16 version for Shorts, kept as a version). */
export function generateClipImage(clipId: string, aspect?: AspectRatio): Job {
  const existing = activeJobFor({ clipId }, 'image')
  if (existing) return existing
  const clip = getClip(clipId)
  if (usesLocalImages()) {
    const job = insertJob({ projectId: clip.projectId, clipId, kind: 'image', provider: getSettings().imageProvider })
    return startLocalImage(job, async (ctx) => {
      const fresh = getClip(clipId)
      const project = getProject(fresh.projectId)
      const chars = castForPicture(charactersOf(project.id), fresh.characterIds, fresh.visualPrompt)
      const limit = await localReferenceLimit(job.provider)
      const opening = referenceFrameOf(clipId)
      if (opening && (limit < 2 || !productPhotosOf(project).length)) throw new Error('Tambahkan foto produk dan pilih model gambar yang mendukung minimal dua referensi untuk membuat versi produk kamu.')
      const refs = await pictureRefs(limit, project, chars, ctx.signal, localReferenceKind(job.provider), opening, true)
      const frame = aspect ?? project.aspectRatio
      return { prompt: clipPrompt(project, fresh, chars, refs.names, OPENAI_PROMPT_LIMIT, frame, !!opening, refs.styleCount, refs.productCount, !!opening), aspect: frame, refs: refs.urls }
    })
  }
  const job = insertJob({ projectId: clip.projectId, clipId, kind: 'image', provider: 'higgsfield' })
  return startHiggsfield(job, async (ctx) => {
    const fresh = getClip(clipId)
    const project = getProject(fresh.projectId)
    const model = getImageModel(project.imageModel)
    const chars = castForPicture(charactersOf(project.id), fresh.characterIds, fresh.visualPrompt)
    const opening = referenceFrameOf(clipId)
    if (opening && (maxRefs(model) < 2 || !productPhotosOf(project).length)) throw new Error('Tambahkan foto produk dan pilih model gambar yang mendukung minimal dua referensi untuk membuat versi produk kamu.')
    const refs = await pictureRefs(maxRefs(model), project, chars, ctx.signal, 'higgsfield', opening, true)
    const frame = aspect ?? project.aspectRatio
    const prompt = clipPrompt(project, fresh, chars, refs.names, promptLimit(model), frame, !!opening, refs.styleCount, refs.productCount, !!opening)
    return {
      endpoint: model.id,
      body: imageBody(model, prompt, frame, refs.urls),
      payload: { target: 'clip-image', model: model.id, prompt, aspect: frame }
    }
  })
}

/**
 * One of the clip's further pictures: the same scene, characters and style as the clip, showing its part of the
 * narration. Its description is written first (story model) when it has none yet.
 */
/**
 * Picture 1 of a clip, sent along when drawing its further pictures so place, light and props match. When picture 1
 * is being redrawn (e.g. after the pictures' story was rewritten), its new version is awaited first.
 */
async function sceneReference(clipId: string, ctx: TaskCtx): Promise<Asset | null> {
  const started = Date.now()
  while (activeJobFor({ clipId }, 'image') && Date.now() - started < 15 * 60 * 1000) {
    if (getJob(ctx.jobId)?.provider === 'gflow' && activeJobFor({ clipId }, 'image')?.status === 'queued')
      throw new Error('Gambar 1 masih mengantre. Selesaikan gambar 1 dulu, lalu buat gambar lanjutan ini lagi.')
    ctx.progress(0.08, 'Menunggu gambar 1 selesai')
    await sleep(2000, ctx.signal)
  }
  const image = getAsset(getClip(clipId).imageAssetId)
  return image?.kind === 'image' ? image : null
}

export function generateShotImage(clipId: string, shotId: string): Job {
  const existing = activeJobFor({ clipId, shotId }, 'image')
  if (existing) return existing
  const clip = getClip(clipId)
  if (!clip.shots.some((s) => s.id === shotId)) throw new Error('Gambar ini sudah dihapus dari klip.')
  const scene = async (): Promise<{ clip: Clip; project: Project; chars: Character[] }> => {
    const shot = (await writeShotPrompts(clipId)).find((s) => s.id === shotId)
    if (!shot) throw new Error('Gambar ini sudah dihapus dari klip.')
    const fresh = getClip(clipId)
    const project = getProject(fresh.projectId)
    const chars = castForPicture(charactersOf(project.id), fresh.characterIds, shot.prompt)
    return { clip: { ...fresh, visualPrompt: shot.prompt }, project, chars }
  }
  if (usesLocalImages()) {
    const job = insertJob({ projectId: clip.projectId, clipId, shotId, kind: 'image', provider: getSettings().imageProvider })
    return startLocalImage(job, async (ctx) => {
      const { clip: c, project, chars } = await scene()
      const limit = await localReferenceLimit(job.provider)
      const first = limit > 0 ? await sceneReference(clipId, ctx) : null
      const refs = await pictureRefs(limit, project, chars, ctx.signal, localReferenceKind(job.provider), first, true)
      return {
        prompt: clipPrompt(project, c, chars, refs.names, OPENAI_PROMPT_LIMIT, project.aspectRatio, !!first, refs.styleCount, refs.productCount),
        aspect: project.aspectRatio,
        refs: refs.urls
      }
    })
  }
  const job = insertJob({ projectId: clip.projectId, clipId, shotId, kind: 'image', provider: 'higgsfield' })
  return startHiggsfield(job, async (ctx) => {
    const { clip: c, project, chars } = await scene()
    const model = getImageModel(project.imageModel)
    const limit = maxRefs(model)
    const first = limit > 0 ? await sceneReference(clipId, ctx) : null
    const refs = await pictureRefs(limit, project, chars, ctx.signal, 'higgsfield', first, true)
    const prompt = clipPrompt(project, c, chars, refs.names, promptLimit(model), project.aspectRatio, !!first, refs.styleCount, refs.productCount)
    return {
      endpoint: model.id,
      body: imageBody(model, prompt, project.aspectRatio, refs.urls),
      payload: { target: 'clip-image', model: model.id, prompt, aspect: project.aspectRatio }
    }
  })
}

/**
 * The picture behind a thumbnail's title: the user's (or the AI idea's) prompt in the project's style, with room
 * left for the big text that is drawn on top later.
 */
function thumbnailPrompt(
  project: Project,
  prompt: string,
  chars: Character[],
  refNames: string[],
  limit: number,
  styleRefs = 0,
  aspect: AspectRatio = '16:9'
): string {
  const style = getStyle(project.styleId)
  const shorts = aspect === '9:16'
  const parts = [`${shorts ? 'YouTube Shorts cover picture, vertical 9:16' : 'YouTube thumbnail picture, 16:9'}.\n${prompt.trim()}`]
  if (chars.length)
    parts.push(
      `Recurring characters. ${figureRule(style) ?? `Keep each one's body, face, hair and outfit exactly as described${refNames.length ? ' and as on their reference sheet' : ''}.`}\n${chars.map(characterLine).join('\n')}`
    )
  if (refNames.length)
    parts.push(`Reference images are character sheets, in this order: ${refNames.join(', ')}. Do not copy the sheet layout, poses or plain background.`)
  if (styleRefs) parts.push(styleRefRule(styleRefs))
  parts.push(
    'Composition: one clear focal subject with a strong, readable emotion, high contrast and saturated colors that still read at a small size. ' +
      (shorts
        ? 'Keep the top quarter calmer, a big title is added there later, and keep the subject above the bottom fifth, which the Shorts player covers.'
        : 'Keep the left third calmer, a big title is added there later.'),
    `Art style: ${style.prompt}`,
    'No text, no letters, no logos.'
  )
  const full = parts.join('\n\n')
  return full.length <= limit ? full : [prompt.trim(), chars.map(characterLine).join('; '), style.prompt].filter(Boolean).join('\n\n')
}

/** A new thumbnail background (16:9, or 9:16 for Shorts) from a prompt; the job's result asset is the picture. */
export function generateThumbnailImage(projectId: string, prompt: string, characterIds: string[], aspect: AspectRatio = '16:9'): Job {
  if (!prompt.trim()) throw new Error('Tulis dulu prompt gambar thumbnail-nya.')
  const project = getProject(projectId)
  const pick = (): Character[] => charactersOf(projectId).filter((c) => characterIds.includes(c.id))
  if (usesLocalImages()) {
    const job = insertJob({ projectId, kind: 'image', provider: getSettings().imageProvider })
    return startLocalImage(job, async (ctx) => {
      const chars = pick()
      const refs = await pictureRefs(await localReferenceLimit(job.provider), project, chars, ctx.signal, localReferenceKind(job.provider))
      return { prompt: thumbnailPrompt(project, prompt, chars, refs.names, OPENAI_PROMPT_LIMIT, refs.styleCount, aspect), aspect, refs: refs.urls }
    })
  }
  const job = insertJob({ projectId, kind: 'image', provider: 'higgsfield' })
  return startHiggsfield(job, async (ctx) => {
    const model = getImageModel(project.imageModel)
    const chars = pick()
    const refs = await pictureRefs(maxRefs(model), project, chars, ctx.signal, 'higgsfield')
    const full = thumbnailPrompt(project, prompt, chars, refs.names, promptLimit(model), refs.styleCount, aspect)
    return { endpoint: model.id, body: imageBody(model, full, aspect, refs.urls), payload: { target: 'thumbnail', model: model.id, prompt: full } }
  })
}

/**
 * A picture that pops up over a Roblox Story (shared/gameplay.ts SentenceIdea): square, one clear subject, no text.
 * Like a thumbnail background it belongs to no clip; the Kalimat panel pins the finished asset to its sentence.
 */
export function generateOverlayImage(projectId: string, prompt: string): Job {
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1200) throw new Error('Prompt gambar kalimat ini kosong atau terlalu panjang.')
  const project = getProject(projectId)
  const full = `${prompt.trim()}\n\nA square picture (1:1) shown in a box in the middle of a vertical storytelling video: one clear focal subject filling the square, high contrast, readable at phone size, simple background. No text, no letters, no logos, no watermark.`
  if (usesLocalImages()) {
    const job = insertJob({ projectId, kind: 'image', provider: getSettings().imageProvider })
    return startLocalImage(job, async () => ({ prompt: full.slice(0, OPENAI_PROMPT_LIMIT), aspect: '1:1' }))
  }
  const job = insertJob({ projectId, kind: 'image', provider: 'higgsfield' })
  return startHiggsfield(job, async () => {
    const model = getImageModel(project.imageModel)
    const text = full.slice(0, promptLimit(model))
    return { endpoint: model.id, body: imageBody(model, text, '1:1', []), payload: { target: 'overlay', model: model.id, prompt: text } }
  })
}

export function generateCharacterSheet(characterId: string): Job {
  const existing = activeJobFor({ characterId }, 'sheet')
  if (existing) return existing
  const c = getCharacter(characterId)
  if (usesLocalImages()) {
    const job = insertJob({ projectId: c.projectId, characterId, kind: 'sheet', provider: getSettings().imageProvider })
    return startLocalImage(job, async (ctx) => {
      const project = getProject(c.projectId)
      const refs = await pictureRefs(await localReferenceLimit(job.provider), project, [], ctx.signal, localReferenceKind(job.provider))
      return { prompt: sheetPrompt(project, getCharacter(characterId), refs.styleCount), aspect: '16:9', refs: refs.urls }
    })
  }
  const job = insertJob({ projectId: c.projectId, characterId, kind: 'sheet', provider: 'higgsfield' })
  return startHiggsfield(job, async (ctx) => {
    const project = getProject(c.projectId)
    const model = getImageModel(project.imageModel)
    const refs = await pictureRefs(maxRefs(model), project, [], ctx.signal, 'higgsfield')
    const prompt = sheetPrompt(project, getCharacter(characterId), refs.styleCount)
    return {
      endpoint: model.id,
      body: imageBody(model, prompt, '16:9', refs.urls),
      payload: { target: 'sheet', model: model.id, prompt }
    }
  })
}

/** How long the clip's AI video has to run: the whole clip, or only picture 1's turn when it shows further pictures. */
function videoSeconds(clip: Clip, shotId: string | null = null): number {
  if (!usesShots(clip)) return clip.durationMs / 1000
  const audio = getAsset(clip.audioAssetId)
  const words = audio ? clipCaptionWords(clip, audio.meta.words ?? [], audio.durationMs ?? 10 * 60 * 1000).words : []
  const span = clipShots(clip, words).find((s) => s.shotId === shotId)
  return span ? span.end - span.start : clip.durationMs / 1000
}

/** Track only this picture's source so other pictures can generate independently. */
function videoSourceOf(clip: Clip, shotId: string | null): string {
  return JSON.stringify([
    creativeVideoTarget(clip, shotId),
    shotId === null ? clip.videoAssetId : clip.shots.find((s) => s.id === shotId)?.videoAssetId
  ])
}

function videoSourceMatches(clip: Clip, shotId: string | null, revision: string): boolean {
  return (shotId === null || clip.shots.some((s) => s.id === shotId)) && videoSourceOf(clip, shotId) === revision
}

/** Flow reports no progress during rendering, so the bar creeps on its own. */
function startGflowVideo(clip: Clip, shotId: string | null = null): Job {
  const revision = videoSourceOf(clip, shotId)
  const job = insertJob({ projectId: clip.projectId, clipId: clip.id, shotId, kind: 'video', provider: 'gflow' })
  emit.job(job)
  return runJob(job, 'gflow', async (ctx) => {
    const fresh = getClip(clip.id)
    const target = creativeVideoTarget(fresh, shotId)
    if (!videoSourceMatches(fresh, shotId, revision)) throw new Error('Gambar atau arahan berubah saat menunggu antrean. Periksa bagian ini lalu buat video lagi.')
    const image = getAsset(target.imageAssetId)
    if (!image) throw new Error('Gambar klip tidak ditemukan')
    const project = getProject(fresh.projectId)
    const rel = `videos/${randomUUID()}.mp4`
    const abs = assetAbsPath(project.id, rel)
    mkdirSync(dirname(abs), { recursive: true })
    const direction = videoPromptFor(target.visualPrompt, target.videoPrompt)
    const prompt = `${direction} ${soundRuleFor(direction)}`.trim()
    ctx.progress(0.05, 'Membuka Google Flow')
    const started = Date.now()
    const tick = setInterval(() => ctx.progress(Math.min(0.9, 0.08 + ((Date.now() - started) / 180_000) * 0.82), 'Membuat video di Google Flow'), 5000)
    try {
      await gflow.imageToVideo({
        image: assetAbsPath(project.id, image.localPath),
        prompt,
        aspect: project.aspectRatio,
        seconds: videoSeconds(fresh, shotId),
        out: abs,
        signal: ctx.signal
      })
    } finally {
      clearInterval(tick)
    }
    ctx.progress(0.95, 'Menyimpan video')
    const size = await probeSize(abs).catch(() => null)
    const durationMs = await probeDurationMs(abs).catch(() => null)
    const asset = insertAsset({
      projectId: project.id,
      clipId: clip.id,
      kind: 'video',
      provider: 'gflow',
      model: getSettings().gflowModel,
      prompt,
      localPath: rel,
      durationMs,
      width: size?.width ?? null,
      height: size?.height ?? null,
      meta: imageMeta(job)
    })
    emit.asset(asset)
    const latest = getClip(clip.id)
    // Keep a result as a version when the user edited or removed its source while Flow was rendering.
    if (videoSourceMatches(latest, shotId, revision)) attachResult(job, asset)
    queueVideoSounds(asset.id)
    return asset.id
  })
}

/** Explicit per-picture Flow action; it never changes the user's global provider. */
export function generateFlowVideo(clipId: string, shotId: string | null = null): Job {
  if (typeof clipId !== 'string' || !clipId || (shotId !== null && (typeof shotId !== 'string' || !shotId))) throw new Error('Gambar yang dipilih tidak valid.')
  const clip = getClip(clipId)
  const target = creativeVideoTarget(clip, shotId)
  if (!target.imageAssetId) throw new Error('Buat atau impor gambar bagian ini dulu.')
  const existing = activeJobFor({ clipId, shotId }, 'video')
  if (existing) return existing
  return startGflowVideo(clip, shotId)
}

/** Reuse original pixels without generation; the product reference stays independent of clip versions. */
export function useAffiliateProductPhoto(clipId: string, assetId: string, shotId: string | null = null): Asset {
  if (typeof clipId !== 'string' || typeof assetId !== 'string' || (shotId !== null && typeof shotId !== 'string')) throw new Error('Pilihan foto produk tidak valid.')
  const clip = getClip(clipId)
  creativeVideoTarget(clip, shotId)
  if (activeJobFor({ clipId, shotId }, 'image') || activeJobFor({ clipId, shotId }, 'video')) throw new Error('Tunggu pembuatan gambar atau video bagian ini selesai dulu.')
  const photo = productPhotosOf(getProject(clip.projectId)).find((a) => a.id === assetId)
  if (!photo) throw new Error('Foto produk ini tidak ada di proyek kamu.')
  const asset = insertAsset({ projectId: clip.projectId, clipId, kind: 'image', provider: 'local', prompt: photo.prompt,
    localPath: photo.localPath, width: photo.width, height: photo.height, meta: { productOriginal: true, ...(shotId ? { shot: true } : {}) } })
  emit.asset(asset)
  if (shotId === null) {
    attachToClip(clip.projectId, clipId, asset)
    patchClip(clipId, { motionType: 'camera' })
    emit.clip({ clipId, patch: { motionType: 'camera' } })
  } else {
    attachToShot(clipId, shotId, asset)
    const shots = getClip(clipId).shots.map((s) => s.id === shotId ? { ...s, motionType: 'camera' as const } : s)
    patchClip(clipId, { shots })
    emit.clip({ clipId, patch: { shots } })
  }
  return asset
}

export function generateClipVideo(clipId: string, shotId: string | null = null): Job {
  if (typeof clipId !== 'string' || !clipId || (shotId !== null && (typeof shotId !== 'string' || !shotId))) throw new Error('Gambar yang dipilih tidak valid.')
  const clip = getClip(clipId)
  const target = creativeVideoTarget(clip, shotId)
  if (!target.imageAssetId) throw new Error('Buat atau impor gambar bagian ini dulu sebelum membuat video AI.')
  const existing = activeJobFor({ clipId, shotId }, 'video')
  if (existing) return existing
  if (getSettings().videoProvider === 'gflow') return startGflowVideo(clip, shotId)
  const revision = videoSourceOf(clip, shotId)
  const job = insertJob({ projectId: clip.projectId, clipId, shotId, kind: 'video', provider: 'higgsfield' })
  return startHiggsfield(job, async (ctx) => {
    const fresh = getClip(clipId)
    const source = creativeVideoTarget(fresh, shotId)
    if (!videoSourceMatches(fresh, shotId, revision)) throw new Error('Gambar atau arahan berubah saat menunggu antrean. Periksa bagian ini lalu buat video lagi.')
    const image = getAsset(source.imageAssetId)
    if (!image) throw new Error('Gambar klip tidak ditemukan')
    const project = getProject(fresh.projectId)
    const model = getVideoModel(project.videoModel)
    ctx.progress(0.05, 'Menyiapkan gambar awal')
    const url = await publicUrlFor(image, ctx.signal)
    if (!videoSourceMatches(getClip(clipId), shotId, revision)) throw new Error('Gambar atau arahan berubah saat menyiapkan video. Periksa bagian ini lalu buat video lagi.')
    let prompt = videoPromptFor(source.visualPrompt, source.videoPrompt)
    if (model.input.mode === 'reference')
      prompt = `Open on the exact scene of the reference image and keep its art style, characters and composition. ${prompt}`
    return {
      endpoint: model.id,
      body: videoBody(model, prompt, url, videoSeconds(fresh, shotId), project.aspectRatio, project.videoResolution),
      payload: { target: 'clip-video', model: model.id, prompt, videoRevision: revision }
    }
  })
}

export function generateClipTts(clipId: string): Job {
  const existing = activeJobFor({ clipId }, 'tts')
  if (existing) return existing
  const clip = getClip(clipId)
  const project = getProject(clip.projectId)
  const job = insertJob({ projectId: clip.projectId, clipId, kind: 'tts', provider: project.ttsProvider })
  emit.job(job)
  return runJob(job, 'tts', async (ctx) => {
    const fresh = getClip(clipId)
    const p = getProject(fresh.projectId)
    const text = fresh.narration.trim()
    if (!text) throw new Error('Naskah klip ini masih kosong')
    ctx.progress(0.2, 'Membuat suara')
    let rel: string
    let words: WordTiming[] | undefined
    let estimated = false
    const voice = p.ttsVoice || (p.ttsProvider === 'gemini' ? 'Charon' : '')
    if (p.ttsProvider === 'elevenlabs') {
      if (!voice) throw new Error('Pilih suara ElevenLabs dulu di langkah Ide cerita.')
      const out = await eleven.speak(text, voice, p.language, ctx.signal)
      rel = saveFile(p.id, 'audio', '.mp3', out.audio)
      words = out.words
    } else {
      const wav = await gemini.speak(text, voice, p.language, ctx.signal, voiceStyleOf(p.editor).style)
      rel = saveFile(p.id, 'audio', '.wav', wav)
    }
    const pace = voicePaceOf(p.editor)
    if (pace !== 1) {
      // The same speed-up as a full narration take (narration.ts), so a re-voiced clip matches its neighbours.
      const src = assetAbsPath(p.id, rel)
      const sped = rel.replace(/\.\w+$/, '-paced.wav')
      await speedUp(src, pace, assetAbsPath(p.id, sped), ctx.signal)
      rmSync(src, { force: true })
      rel = sped
      words = words?.map((w) => ({ ...w, start: w.start / pace, end: w.end / pace }))
    }
    ctx.progress(0.85, 'Mengukur durasi')
    const audioMs = await probeDurationMs(assetAbsPath(p.id, rel))
    if (!words?.length) {
      words = estimateWordTimings(stripVoiceTags(text), audioMs / 1000)
      estimated = true
    }
    const asset = insertAsset({
      projectId: p.id,
      clipId,
      kind: 'audio',
      provider: p.ttsProvider,
      model: p.ttsProvider === 'gemini' ? getSettings().geminiTtsModel : getSettings().elevenModel,
      prompt: text,
      localPath: rel,
      durationMs: audioMs,
      meta: { words, estimatedTimings: estimated, voice }
    })
    emit.asset(asset)
    const durationMs = Math.max(minVoicedClipMs(p.clipSec, p.editor), audioMs + VOICE_PAD_MS)
    const patch = { audioAssetId: asset.id, durationMs, voiceInMs: 0, voiceOutMs: null, voiceStartMs: 0 }
    patchClip(clipId, patch)
    emit.clip({ clipId, patch })
    touchProject(p.id)
    return asset.id
  })
}

/** `all` draws every picture again (a new version; the old ones stay in the clip's versions), `missing` only the empty ones. */
export async function generateMissingImages(projectId: string, mode: 'missing' | 'all' = 'missing'): Promise<Job[]> {
  const every = mode === 'all'
  const jobs: Job[] = []
  const project = getProject(projectId)
  // Sheets come first, but only when the image model takes them as references; clip jobs then wait for them.
  const refs = usesLocalImages() ? await localReferenceLimit(getSettings().imageProvider).catch(() => 0) : maxRefs(getImageModel(project.imageModel))
  if (refs > 0) {
    const needed = new Set(clipsOf(projectId).flatMap((c) => c.characterIds))
    for (const c of charactersOf(projectId)) {
      if (needed.has(c.id) && !c.sheetAssetId) jobs.push(generateCharacterSheet(c.id))
    }
  }
  for (const clip of clipsOf(projectId)) {
    const video = getAsset(clip.videoAssetId)
    if ((every || !clip.imageAssetId) && !hasAnimationVisual(clip, video ? { [video.id]: video } : {})) jobs.push(generateClipImage(clip.id))
    // A further picture with an imported video needs no image.
    for (const s of clip.shots) if ((every || !s.imageAssetId) && !s.videoAssetId) jobs.push(generateShotImage(clip.id, s.id))
  }
  return jobs
}

/** Only the validated selection is queued; existing videos are kept. */
export function generateMissingVideos(projectId: string, clipIds?: string[]): Job[] {
  return selectedVideoClips(clipsOf(projectId), clipIds).map((c) => generateClipVideo(c.id))
}

export function generateMissingTts(projectId: string): Job[] {
  return clipsOf(projectId)
    .filter((c) => !c.audioAssetId && c.narration.trim())
    .map((c) => generateClipTts(c.id))
}

/** After a restart, keep polling Higgsfield requests that were already submitted; fail the rest. */
export function resumeJobs(): void {
  for (const row of unfinishedJobs()) {
    const payload = JSON.parse(row.payload_json || '{}') as Partial<HfPayload>
    if (row.provider === 'higgsfield' && row.remote_id && payload.target) {
      const job = getJob(row.id)!
      runJob(job, 'higgsfield', (ctx) => finishHiggsfield(ctx, job, row.remote_id, payload as HfPayload))
    } else {
      emit.job(updateJob(row.id, { status: 'failed', error: 'Terhenti karena aplikasi ditutup. Coba lagi.', message: null }))
    }
  }
}

export async function setActiveAsset(clipId: string, assetId: string): Promise<void> {
  const asset = getAsset(assetId)
  if (!asset || asset.clipId !== clipId || asset.meta.hiddenFromVersions) throw new Error('Aset tidak cocok dengan klip ini atau versinya sudah dihapus.')
  const patch: Partial<Clip> =
    asset.kind === 'image'
      ? { imageAssetId: asset.id }
      : asset.kind === 'video'
        ? { videoAssetId: asset.id, mediaInMs: 0 }
        : asset.kind === 'audio'
          ? {
              audioAssetId: asset.id,
              durationMs: Math.max(minVoicedClipMs(getProject(asset.projectId).clipSec, getProject(asset.projectId).editor), (asset.durationMs ?? 0) + VOICE_PAD_MS),
              voiceInMs: 0,
              voiceOutMs: null,
              voiceStartMs: 0
            }
          : {}
  patchClip(clipId, patch)
  emit.clip({ clipId, patch })
}

/** Estimates that failed recently (no key, or a model the account cannot use), so pickers do not keep asking. */
const failedEstimates = new Map<string, number>()

/**
 * Credits for one image, or one clip video of about `seconds`. The model pickers ask for every model,
 * so answers are kept for a day and failures for ten minutes.
 */
export async function estimateCredits(
  kind: 'image' | 'video',
  modelId: string,
  aspect: AspectRatio,
  seconds = 5,
  resolution?: string | null
): Promise<CreditEstimate | null> {
  const model = kind === 'image' ? getImageModel(modelId) : getVideoModel(modelId)
  const body =
    kind === 'image'
      ? imageBody(model, 'estimate', aspect, [])
      : videoBody(model, 'estimate', 'https://example.com/frame.png', seconds, aspect, resolution)
  const key = `estimate:${model.id}:${JSON.stringify(body)}`
  const hit = readCache<CreditEstimate>(key)
  if (hit && Date.now() - hit.updatedAt < DAY) return hit.value
  const failedAt = failedEstimates.get(key)
  if (failedAt && Date.now() - failedAt < 10 * 60 * 1000) return null
  const value = await hf.estimate(model.id, body)
  if (value) writeCache(key, value)
  else failedEstimates.set(key, Date.now())
  return value
}

/** Prices can differ per account, so a new Higgsfield key starts from fresh estimates. */
export function forgetEstimates(): void {
  failedEstimates.clear()
  dropCache('estimate:')
}
