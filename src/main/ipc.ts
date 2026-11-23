import type { MomentSearchOptions } from '@shared/clipperSearch'
import { importCartoonReferences } from './cartoonReferences'
import { analyzeAudioReference, AUDIO_REFERENCE_EXTENSIONS } from './audioReference'
import { importGameplay, importOverlayVideo, suggestPunchlines, suggestSentencePictures } from './gameplay'
import { clipperLoudness, clipperTranscript, ensureClipperSounds, findClipperMoments, focusClipperVoice, suggestClipperSounds, suggestClipperZooms, importClipperFile, importClipperUrl, renderClipperMoment, revealClipperClip, suggestClipperLayout, trackClipperMoments, transcribeClipper, translateClipperMoments, uploadClipperMoment } from './clipper'
import { installYtdlp, ytdlpStatus } from './services/ytdlp'
import * as uploadPost from './services/uploadPost'
import { CLIPPER_EXTENSIONS, type ClipperLayers, type ClipperUploadRequest, type ClipperUrlOptions, type VoiceFocusStrength } from '@shared/clipper'
import { addMemeFromAsset, addMemes, listMemes, MEME_EXTENSIONS, removeMeme, useMeme } from './memes'
import { GAMEPLAY_EXTENSIONS } from '@shared/gameplay'
import { randomInt, randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import { VISUAL_LAYOUTS, type VisualLayout } from '@shared/layouts'
import { MUSIC_MOODS } from '@shared/musicMoods'
import type {
  ApiProvider,
  Asset,
  AppSettings,
  AspectRatio,
  ExportOptions,
  KeyTestResult,
  ModelSource,
  NewProjectInput,
  ProjectSnapshot,
  ThumbnailDesign,
  TtsProvider,
  VoiceOption,
  ShotEdit,
  WordTiming
} from '@shared/types'
import { startExport } from './exporter'
import { importFlowVideos, rememberPicked, writeFlowKit } from './flowKit'
import { addStyleRefs, listStyleRefs, removeStyleRef } from './styleRefs'
import { readResearchSource, researchIdea, sourcesPath } from './research'
import { uploadKitPath } from './uploadKit'
import { createFromPreset, listPresets, removePreset, savePreset } from './presets'
import { createShorts, suggestShorts } from './shorts'
import { prepareVoiceFx } from './voiceFx'
import {
  estimateCredits,
  forgetEstimates,
  generateCharacterSheet,
  generateClipImage,
  generateClipTts,
  generateClipVideo,
  generateFlowVideo,
  generateMissingImages,
  generateShotImage,
  generateMissingVideos,
  generateMissingTts,
  generateThumbnailImage,
  generateOverlayImage,
  IMPORT_EXTENSIONS,
  importClipMedia,
  setActiveAsset,
  useAffiliateProductPhoto
} from './generation'
import { cancelJob } from './jobs'
import { generateNarration, syncCaptions, syncNarrationText } from './narration'
import { cancelDownload, downloadModel, openModelFolder, removeModel, whisperStatus } from './whisper'
import { cancelUpscalerDownload, downloadUpscaler, openUpscalerFolder, removeUpscaler, upscaleBy, upscalerStatus } from './upscaler'
import { getStyle } from '@shared/styles'
import { assetAbsPath, dataDir } from './paths'
import { copyVisual, detachVoice, removeShotVideo, setShots, splitClip } from './editing'
import { creativePicture, planAllPictures, planPictures } from './pictures'
import { writeCreativeVideo } from './videoCreative'
import { recommendVideoClips } from './videoRecommendations'
import { recommendMotion } from './motionAdvice'
import { gflowStatus, openGflowFlow, openGflowLogin } from './services/gflow'
import { installSkill } from './services/flowSkill'
import { emit } from './events'
import {
  createProject,
  duplicateProject,
  getAsset,
  getBundle,
  getProject,
  insertAsset,
  listProjects,
  removeProject,
  patchEditor,
  saveSnapshot,
  updateAssetMeta
} from './repo'
import { clearSecret, keyStatuses, recordCheck, setSecret } from './secrets'
import { dropCache, getSettings, setSettings } from './settings'
import { probeDurationMs, probeSize } from './services/audio'
import { synthMusicWav } from './services/musicSynth'
import * as eleven from './services/elevenlabs'
import * as gemini from './services/gemini'
import * as hf from './services/higgsfield'
import { KEY_OVER_HTTP, sendsKeySafely } from './services/http'
import * as llm from './services/llm'
import * as openaiImage from './services/openaiImage'
import { generateFactCheck, generateHooks, generateScript, generateVisuals, generateMusicPrompt, generateThumbnailIdeas } from './story'
import { assetDataUrl, importThumbnailBackground, saveThumbnail } from './thumbnail'
import { removeThumbnailBackground } from './thumbnailCutout'
import { removeMediaVersion } from './mediaVersions'
import { isIsolatedRenderer } from './isolatedRenderer'
import { cartoonRosterFile, generateCartoon, getCartoonDraft, planCartoon, readCartoonRosterFile, refineCartoon, setCartoonShotCamera, suggestCartoonRoster, editCartoon, undoCartoonEdit } from './cartoon'
import { suggestIdeas } from './ideas'
import type { IdeaRequest } from '@shared/ideas'
import { makeCookingVideos } from './cooking'
import { suggestGeoIdeas } from './geo'
import { prepareMotionSounds } from './motionSounds'
import { critiqueVideo } from './critic'
import { hadithUsage, similarScripts } from './similarity'
import { addImportedHadith, importedHadiths, lookupHadith, removeImportedHadith } from './hadithSource'
import { reviewStoryboard } from './storyboardReview'
import { readAudioLicense } from '@shared/audioLicense'
import { clipperSoundCatalog, importClipperSounds, updateClipperSound, useClipperSound } from './clipperSoundLibrary'
import { ensureSoundLibrary, soundLibraryStatus, useLibrarySound } from './soundLibrary'
import { analyzeProjectVideoSounds } from './videoSounds'
import { generateAnimation, recommendAnimationIdeas, planAnimationScene, getAnimationDraft, saveAnimationDraft, adaptAnimationDraft } from './animation'
import { importProductPhotos, rememberProductPhotos, validateProductPhotoIds } from './affiliatePhotos'
import { analyzeReferenceVideo, applyReferenceShots, cancelReferenceAnalysis, importReferenceVideo, saveReferenceGuide } from './videoReference'
import { generateOpenMotion, getOpenMotionDraft, planOpenMotion, saveOpenMotionDraft } from './openMotion'
import { importOpenMotionModel, listOpenMotionModels, openMotionModelData, removeOpenMotionModel } from './openMotionModels'


type Handler = (...args: any[]) => unknown

/**
 * The window a file picker belongs to. The focused window is null when focus sits elsewhere (another monitor, a devtools
 * pane), and a picker opened for null can stay hidden behind the app, so it falls back to the app window.
 */
function ownerWindow(): BrowserWindow {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
}

function handle(channel: string, fn: Handler): void {
  ipcMain.handle(channel, async (_e, ...args) => {
    if (isIsolatedRenderer(_e.sender) || _e.senderFrame !== _e.sender.mainFrame) throw new Error('Halaman animasi tidak memiliki akses ke aplikasi.')
    try {
      return await fn(...args)
    } catch (e) {
      // Only the message crosses the IPC boundary; keep it readable for the user.
      throw new Error((e as Error)?.message ?? String(e))
    }
  })
}

async function testProvider(provider: ApiProvider, key?: string): Promise<KeyTestResult> {
  if (provider === 'higgsfield') return hf.testCredentials(key)
  if (provider === 'elevenlabs') return eleven.testKey(key)
  if (provider === 'gemini-tts') return gemini.testKey(key, 'tts')
  if (provider === 'openai-image') return openaiImage.testEndpoint(undefined, key)
  if (provider === 'upload-post') return uploadPost.testKey(key)
  return llm.testLlm(provider, key)
}

/** Narration models and voices are listed with whichever Gemini key narration uses, so either key change can alter them. */
function forgetNarrationLists(provider: ApiProvider): void {
  if (provider !== 'gemini' && provider !== 'gemini-tts') return
  dropCache('models:gemini-tts')
  dropCache('voices:gemini')
}

function defaultExportFolder(): string {
  return getSettings().exportFolder ?? join(dataDir(), 'exports')
}

export function registerIpc(): void {
  handle('projects:list', () => listProjects())
  handle('projects:create', async (input: NewProjectInput) => {
    const ids = validateProductPhotoIds(input.affiliatePhotoIds ?? [])
    if (ids.length && !input.affiliate) throw new Error('Pilih mode affiliate untuk memakai foto produk.')
    const project = input.presetId ? await createFromPreset(input) : createProject(input)
    try {
      if (ids.length) {
        const assets = await importProductPhotos(project.id, ids)
        patchEditor(project.id, { affiliate: { ...project.editor.affiliate!, productAssetIds: assets.map((a) => a.id) } })
      }
      return getBundle(project.id)
    } catch (e) {
      removeProject(project.id)
      throw e
    }
  })
  handle('affiliate:pickPhotos', async () => {
    const result = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow()!, {
      title: 'Pilih foto produk (maksimal 3)', filters: [{ name: 'Foto produk', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile', 'multiSelections']
    })
    return result.canceled ? [] : rememberProductPhotos(result.filePaths)
  })
  handle('affiliate:importPhotos', importProductPhotos)
  handle('affiliate:usePhoto', useAffiliateProductPhoto)
  handle('affiliate:pickReferenceVideo', async (projectId: string) => {
    getProject(projectId)
    const result = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow()!, { title: 'Pilih video referensi', filters: [{ name: 'Video MP4', extensions: ['mp4'] }], properties: ['openFile'] })
    return result.canceled || !result.filePaths[0] ? null : importReferenceVideo(projectId, result.filePaths[0])
  })
  handle('affiliate:analyzeReference', analyzeReferenceVideo)
  // The file is only read to send its soundtrack to Gemini; nothing is copied into the project.
  handle('gameplay:suggestPictures', (projectId: string) => suggestSentencePictures(projectId))
  handle('gameplay:suggestPunchlines', (projectId: string) => suggestPunchlines(projectId))
  handle('generate:overlayImage', (projectId: string, prompt: string) => generateOverlayImage(projectId, prompt))
  handle('memes:list', () => listMemes())
  handle('memes:add', async () => {
    const result = await dialog.showOpenDialog(ownerWindow(), { title: 'Tambah meme ke perpustakaan', filters: [{ name: 'Gambar atau video', extensions: MEME_EXTENSIONS }], properties: ['openFile', 'multiSelections'] })
    return result.canceled ? listMemes() : addMemes(result.filePaths)
  })
  handle('memes:addAsset', (projectId: string, assetId: string, name: string) => addMemeFromAsset(projectId, assetId, name))
  handle('memes:remove', (id: string) => removeMeme(id))
  handle('memes:use', (projectId: string, id: string) => useMeme(projectId, id))
  handle('gameplay:pick', async (projectId: string) => {
    getProject(projectId)
    const result = await dialog.showOpenDialog(ownerWindow(), { title: 'Pilih rekaman gameplay', filters: [{ name: 'Video', extensions: GAMEPLAY_EXTENSIONS }], properties: ['openFile'] })
    return result.canceled || !result.filePaths[0] ? null : importGameplay(projectId, result.filePaths[0])
  })
  // Clipper: the source path comes only from this native picker; a link goes to yt-dlp as one argument.
  handle('clipper:pickSource', async (projectId: string) => {
    getProject(projectId)
    const result = await dialog.showOpenDialog(ownerWindow(), { title: 'Pilih video yang mau dipotong', filters: [{ name: 'Video', extensions: CLIPPER_EXTENSIONS }], properties: ['openFile'] })
    return result.canceled || !result.filePaths[0] ? null : importClipperFile(projectId, result.filePaths[0])
  })
  handle('clipper:importUrl', (projectId: string, url: string, opts: ClipperUrlOptions) => importClipperUrl(projectId, String(url ?? ''), opts))
  handle('clipper:transcribe', (projectId: string) => transcribeClipper(projectId))
  handle('clipper:transcript', (projectId: string) => clipperTranscript(projectId))
  handle('clipper:findMoments', (projectId: string, count: number, options?: MomentSearchOptions) => findClipperMoments(projectId, Number(count), options))
  handle('clipper:translate', (projectId: string, momentIds: string[]) => translateClipperMoments(projectId, Array.isArray(momentIds) ? momentIds.map(String) : []))
  handle('clipper:track', (projectId: string, momentIds: string[]) => trackClipperMoments(projectId, Array.isArray(momentIds) ? momentIds.map(String) : []))
  handle('clipper:sounds', (projectId: string) => ensureClipperSounds(projectId))
  handle('clipper:focusVoice', (projectId: string, momentId: string, strength: VoiceFocusStrength) => focusClipperVoice(projectId, momentId, strength))
  handle('clipper:suggestSounds', (projectId: string, momentIds: string[]) => suggestClipperSounds(projectId, Array.isArray(momentIds) ? momentIds.map(String) : []))
  handle('clipper:suggestZooms', (projectId: string, momentIds: string[]) => suggestClipperZooms(projectId, Array.isArray(momentIds) ? momentIds.map(String) : []))
  handle('clipper:loudness', (projectId: string, startMs: number, endMs: number) => clipperLoudness(projectId, Number(startMs), Number(endMs)))
  handle('clipper:suggestLayout', (projectId: string, atMs: number[]) => suggestClipperLayout(projectId, Array.isArray(atMs) ? atMs.map(Number) : []))
  handle('clipper:render', (projectId: string, momentId: string, layers: ClipperLayers) => renderClipperMoment(projectId, momentId, layers))
  handle('clipper:upload', (projectId: string, assetId: string, req: ClipperUploadRequest) => uploadClipperMoment(projectId, assetId, req))
  handle('clipper:reveal', (assetId: string) => revealClipperClip(assetId))
  handle('clipper:ytdlpStatus', () => ytdlpStatus())
  handle('clipper:installYtdlp', () => installYtdlp())
  handle('uploadPost:profiles', () => uploadPost.listProfiles())
  handle('audioReference:analyze', async (projectId: string) => {
    getProject(projectId)
    const result = await dialog.showOpenDialog(ownerWindow(), { title: 'Pilih video atau audio referensi', filters: [{ name: 'Video atau audio', extensions: AUDIO_REFERENCE_EXTENSIONS }], properties: ['openFile'] })
    return result.canceled || !result.filePaths[0] ? null : analyzeAudioReference(projectId, result.filePaths[0])
  })
  handle('affiliate:cancelReference', cancelReferenceAnalysis)
  handle('affiliate:applyReference', applyReferenceShots)
  handle('affiliate:saveReferenceGuide', saveReferenceGuide)
  handle('presets:list', () => listPresets())
  handle('voiceFx:prepare', (projectId: string, fxId?: string) => prepareVoiceFx(projectId, typeof fxId === 'string' ? fxId : undefined))
  handle('shorts:suggest', (projectId: string) => suggestShorts(projectId))
  handle('shorts:create', (projectId: string, clipIds: string[], title: string) =>
    createShorts(projectId, Array.isArray(clipIds) ? clipIds.map(String) : [], String(title ?? ''))
  )
  handle('presets:save', (projectId: string, name: string) => savePreset(projectId, String(name ?? '')))
  handle('presets:remove', (id: string) => removePreset(id))
  handle('projects:get', (id: string) => getBundle(id))
  handle('projects:hadithUsage', () => hadithUsage())
  handle('hadiths:lookup', lookupHadith)
  handle('hadiths:list', () => importedHadiths())
  handle('hadiths:add', addImportedHadith)
  handle('hadiths:remove', removeImportedHadith)
  handle('projects:save', (snap: ProjectSnapshot) => ({ updatedAt: saveSnapshot(snap) }))
  handle('projects:remove', (id: string) => removeProject(id))
  handle('projects:duplicate', (id: string) => duplicateProject(id))

  handle('story:script', (projectId: string) => generateScript(projectId))
  handle('story:musicPrompt', (projectId: string) => generateMusicPrompt(projectId))
  handle('story:thumbnailIdeas', (projectId: string) => generateThumbnailIdeas(projectId))
  handle('story:hooks', (projectId: string) => generateHooks(projectId))
  handle('story:factCheck', (projectId: string) => generateFactCheck(projectId))
  handle('story:similar', (projectId: string, narration: string) => similarScripts(projectId, narration))
  handle('story:reviewStoryboard', (projectId: string) => reviewStoryboard(projectId))
  handle('story:research', (projectId: string) => researchIdea(projectId))
  handle('story:readSource', (projectId: string, url: string) => readResearchSource(projectId, url))
  handle('story:geoIdeas', (language: string) => suggestGeoIdeas(language))
  handle('story:ideas', (request: IdeaRequest) => suggestIdeas(request))
  handle('story:suggestCartoonRoster', (projectId: string) => suggestCartoonRoster(projectId))
  handle('generate:thumbnail', (projectId: string, prompt: string, characterIds: string[], aspect?: string) =>
    generateThumbnailImage(projectId, String(prompt ?? ''), Array.isArray(characterIds) ? characterIds.map(String) : [], aspect === '9:16' ? '9:16' : '16:9')
  )
  handle('assets:dataUrl', (assetId: string) => assetDataUrl(String(assetId)))
  handle('assets:saveAs', async (assetId: string, fileName: string, scale?: number) => {
    const a = getAsset(String(assetId))
    if (!a || !['image', 'video', 'thumbnail'].includes(a.kind)) throw new Error('File tidak ditemukan')
    const by: 1 | 2 | 4 = a.kind === 'image' && (scale === 2 || scale === 4) ? scale : 1
    // Real-ESRGAN writes PNG, so a sharpened copy is saved as PNG whatever the source was.
    const ext = by > 1 ? '.png' : extname(a.localPath).toLowerCase()
    // Only a plain name from the renderer; the folder comes from the save dialog.
    const name = (String(fileName || 'gambar').replace(/[<>:"/\\|?*]+/g, '-').trim() || 'gambar') + (by > 1 ? `-${by}x` : '') + ext
    // Ask where first, so a canceled dialog does not cost an upscale.
    const res = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow()!, {
      title: a.kind === 'video' ? 'Simpan video' : 'Simpan gambar',
      defaultPath: join(app.getPath('downloads'), name),
      filters: [{ name: a.kind === 'video' ? 'Video' : 'Gambar', extensions: [ext.slice(1)] }]
    })
    if (res.canceled || !res.filePath) return null
    const realistic = getStyle(getProject(a.projectId).styleId).category === 'realistis'
    const src = by === 1 ? assetAbsPath(a.projectId, a.localPath) : await upscaleBy(a, by, realistic)
    copyFileSync(src, res.filePath)
    return res.filePath
  })
  handle('assets:saveThumbnail', (projectId: string, dataUrl: string, design: ThumbnailDesign, format?: string) =>
    saveThumbnail(projectId, String(dataUrl), design, format === 'shorts' ? 'shorts' : 'video')
  )
  handle('assets:importThumbnailBackground', async (projectId: string) => {
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih gambar latar thumbnail',
      filters: [{ name: 'Gambar', extensions: [...IMPORT_EXTENSIONS.image] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    return importThumbnailBackground(projectId, res.filePaths[0])
  })
  handle('assets:removeBackground', (assetId: string) => removeThumbnailBackground(String(assetId)))
  handle('assets:removeVersion', removeMediaVersion)
  handle('story:visuals', (projectId: string, mode: 'missing' | 'all') => generateVisuals(projectId, mode === 'all' ? 'all' : 'missing'))
  handle('story:pictures', (clipId: string, keepFirst: boolean) => planPictures(clipId, keepFirst === true))
  handle('story:allPictures', (projectId: string, keepFirst: boolean) => planAllPictures(projectId, keepFirst === true))
  handle('story:creativeVisual', (clipId: string, layout: VisualLayout | 'auto') =>
    creativePicture(clipId, layout === 'auto' || VISUAL_LAYOUTS.some((l) => l.id === layout) ? layout : 'auto')
  )

  handle('story:creativeVideo', writeCreativeVideo)
  handle('story:recommendVideos', recommendVideoClips)
  handle('story:animationIdeas', recommendAnimationIdeas)
  handle('story:animationPlan', planAnimationScene)
  handle('openMotion:draft', getOpenMotionDraft)
  handle('openMotion:plan', planOpenMotion)
  handle('openMotion:save', saveOpenMotionDraft)
  handle('openMotion:render', generateOpenMotion)
  handle('openMotion:models', listOpenMotionModels)
  handle('openMotion:modelData', openMotionModelData)
  handle('openMotion:removeModel', removeOpenMotionModel)
  handle('openMotion:pickModel', async (projectId: string) => {
    getProject(projectId)
    const result = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow()!, { title: 'Pilih model 3D', filters: [{ name: 'Model glTF Binary', extensions: ['glb'] }], properties: ['openFile'] })
    return result.canceled || !result.filePaths[0] ? listOpenMotionModels(projectId) : importOpenMotionModel(projectId, result.filePaths[0])
  })
  handle('story:cartoonPlan', (clipId: string, direction: string, shotId?: string | null) => planCartoon(clipId, direction, shotId ?? null))
  handle('story:editCartoon', (clipId: string, shotId: string | null, instruction: string) => editCartoon(clipId, shotId ?? null, instruction))
  handle('story:undoCartoonEdit', (clipId: string, shotId: string | null) => undoCartoonEdit(clipId, shotId ?? null))
  handle('story:refineCartoon', (clipId: string, direction: string, shotId?: string | null) => refineCartoon(clipId, shotId ?? null, direction))
  handle('story:cartoonShotCamera', setCartoonShotCamera)
  handle('story:exportCartoonRoster', async (name: string, roster: unknown) => {
    // Only a plain name from the renderer; the folder comes from the save dialog.
    const file = (String(name ?? '').replace(/[<>:"/\\|?*]+/g, '-').trim() || 'pemeran-dan-tempat') + '.json'
    const res = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow()!, {
      title: 'Ekspor pemeran & tempat',
      defaultPath: join(app.getPath('documents'), file),
      filters: [{ name: 'Pemeran & tempat', extensions: ['json'] }]
    })
    if (res.canceled || !res.filePath) return null
    writeFileSync(res.filePath, cartoonRosterFile(String(name ?? ''), roster), 'utf8')
    return res.filePath
  })
  handle('story:importCartoonRoster', async () => {
    const res = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow()!, {
      title: 'Impor pemeran & tempat',
      filters: [{ name: 'Pemeran & tempat', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    // A roster is a few kilobytes; anything far bigger is not one, and is not read into memory.
    if (statSync(res.filePaths[0]).size > 512 * 1024) throw new Error('File ini terlalu besar untuk file pemeran & tempat.')
    return readCartoonRosterFile(readFileSync(res.filePaths[0], 'utf8'))
  })
  handle('clips:cartoonDraft', getCartoonDraft)
  handle('clips:animationDraft', getAnimationDraft)
  handle('clips:saveAnimationDraft', saveAnimationDraft)
  handle('clips:adaptAnimationDraft', adaptAnimationDraft)
  handle('story:motionAdvice', recommendMotion)

  handle('generate:clipImage', (clipId: string, aspect?: AspectRatio) =>
    generateClipImage(clipId, aspect === '16:9' || aspect === '9:16' ? aspect : undefined)
  )
  handle('generate:shotImage', (clipId: string, shotId: string) => generateShotImage(clipId, String(shotId)))
  handle('generate:clipVideo', (clipId: string, shotId?: string | null) => generateClipVideo(clipId, shotId))
  handle('generate:flowVideo', generateFlowVideo)
  handle('generate:animation', generateAnimation)
  handle('generate:cartoon', generateCartoon)
  handle('generate:cookingVideos', makeCookingVideos)
  handle('generate:clipTts', (clipId: string) => generateClipTts(clipId))
  handle('generate:characterSheet', (characterId: string) => generateCharacterSheet(characterId))
  handle('generate:missingImages', (projectId: string, mode?: string) => generateMissingImages(projectId, mode === 'all' ? 'all' : 'missing'))
  handle('generate:missingVideos', (projectId: string, clipIds?: string[]) => generateMissingVideos(projectId, clipIds))
  handle('generate:missingTts', (projectId: string) => generateMissingTts(projectId))
  handle('generate:narration', (projectId: string, mode: 'missing' | 'all') => generateNarration(projectId, mode === 'all' ? 'all' : 'missing'))
  handle('generate:syncCaptions', (projectId: string, mode?: 'stale' | 'all') => syncCaptions(projectId, mode === 'all' ? 'all' : 'stale'))
  handle('generate:syncNarrationText', (projectId: string) => syncNarrationText(projectId))

  handle('whisper:status', () => whisperStatus())
  // The download runs in the background and reports through whisper events.
  handle('whisper:download', () => {
    void downloadModel().catch(() => {})
  })
  handle('whisper:cancel', () => cancelDownload())
  handle('whisper:remove', () => removeModel())
  handle('whisper:openFolder', () => openModelFolder())
  handle('upscaler:status', () => upscalerStatus())
  // Like Whisper's: the download runs in the background and reports through upscaler events.
  handle('upscaler:download', () => {
    void downloadUpscaler().catch(() => {})
  })
  handle('upscaler:cancel', () => cancelUpscalerDownload())
  handle('upscaler:remove', () => removeUpscaler())
  handle('upscaler:openFolder', () => openUpscalerFolder())
  handle('generate:cancel', (jobId: string) => cancelJob(jobId))
  handle('generate:estimate', (kind: 'image' | 'video', modelId: string, aspect: AspectRatio, seconds?: number, resolution?: string | null) =>
    estimateCredits(kind, modelId, aspect, seconds, resolution)
  )

  handle('assets:setActive', (clipId: string, assetId: string) => setActiveAsset(clipId, assetId))
  handle('clips:split', (clipId: string, atMs: number) => splitClip(clipId, Number(atMs)))
  handle('clips:detachVoice', (clipId: string) => detachVoice(clipId))
  handle('clips:copyVisual', (clipId: string, direction: number) => copyVisual(clipId, direction < 0 ? -1 : 1))
  handle('clips:removeShotVideo', (clipId: string, shotId: string) => removeShotVideo(clipId, String(shotId)))
  handle('clips:setShots', (clipId: string, shots: ShotEdit[]) => setShots(clipId, Array.isArray(shots) ? shots : []))
  // Caption text fixed by hand in the editor; the words keep their times.
  handle('assets:setWords', (assetId: string, words: WordTiming[]) => {
    const a = getAsset(assetId)
    if (!a || a.kind !== 'audio') throw new Error('Suara klip tidak ditemukan')
    const clean = (Array.isArray(words) ? words : [])
      .filter((w) => w && typeof w.text === 'string' && w.text.trim() && Number.isFinite(w.start) && Number.isFinite(w.end))
      .map((w) => ({ text: w.text.trim(), start: Math.max(0, w.start), end: Math.max(w.start, w.end) }))
    updateAssetMeta(a.id, { ...a.meta, words: clean, editedWords: true })
    const fresh = getAsset(a.id)!
    emit.asset(fresh)
    return fresh
  })
  // Where an imported or library sound came from; null clears it.
  handle('assets:setLicense', (assetId: string, license: unknown) => {
    const a = getAsset(assetId)
    if (!a || (a.kind !== 'audio' && a.kind !== 'music')) throw new Error('File audio tidak ditemukan')
    const clean = readAudioLicense(license)
    if (license != null && !clean) throw new Error('Pilih lisensinya dulu.')
    const { license: _old, ...rest } = a.meta
    updateAssetMeta(a.id, clean ? { ...rest, license: clean } : rest)
    const fresh = getAsset(a.id)!
    emit.asset(fresh)
    return fresh
  })
  const pickAudio = async (projectId: string, effect: boolean): Promise<Asset | null> => {
    getProject(projectId)
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: effect ? 'Pilih efek suara' : 'Pilih musik latar',
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'ogg'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    getProject(projectId)
    const src = res.filePaths[0]
    const rel = `${effect ? 'sound-effects' : 'music'}/${randomUUID()}${extname(src).toLowerCase()}`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    copyFileSync(src, abs)
    const durationMs = await probeDurationMs(abs).catch(() => null)
    if (effect && (!durationMs || durationMs <= 0)) throw new Error('Durasi efek suara tidak terbaca. Coba file MP3 atau WAV lain.')
    return insertAsset({
      projectId,
      kind: effect ? 'audio' : 'music',
      provider: 'local',
      prompt: src.split(/[\\/]/).pop() ?? 'musik',
      localPath: rel,
      durationMs,
      ...(effect ? { meta: { soundEffect: true } } : {})
    })
  }
  handle('assets:pickMusic', (projectId: string) => pickAudio(projectId, false))
  handle('assets:pickSoundEffect', (projectId: string) => pickAudio(projectId, true))
  handle('assets:synthMusic', (projectId: string, mood: unknown, seconds: unknown) => {
    getProject(projectId)
    const choice = MUSIC_MOODS.find((m) => m.id === mood)
    if (!choice) throw new Error('Suasana musik tidak dikenal.')
    // A new seed every time, so pressing the button again gives a different tune in the same mood.
    const seed = randomInt(1, 2 ** 31)
    const { wav, durationMs } = synthMusicWav(choice.id, typeof seconds === 'number' && Number.isFinite(seconds) ? seconds : 60, seed)
    const rel = `music/${randomUUID()}.wav`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, wav)
    return insertAsset({
      projectId,
      kind: 'music',
      provider: 'local',
      prompt: `Musik ${choice.label.toLowerCase()} (dibuat aplikasi)`,
      localPath: rel,
      durationMs,
      meta: { synthMusic: { mood: choice.id, seed } }
    })
  })
  handle('assets:prepareMotionSounds', prepareMotionSounds)
  handle('assets:critique', critiqueVideo)
  handle('clipperSoundLibrary:status', clipperSoundCatalog)
  handle('clipperSoundLibrary:import', async (mode: 'files' | 'folder') => {
    if (mode !== 'files' && mode !== 'folder') throw new Error('Pilih impor file atau folder efek.')
    const options: Electron.OpenDialogOptions = {
      title: mode === 'folder' ? 'Pilih folder efek suara' : 'Pilih file efek suara',
      properties: mode === 'folder' ? ['openDirectory'] : ['openFile', 'multiSelections'],
      filters: [{ name: 'Efek suara', extensions: ['wav', 'mp3', 'ogg', 'm4a', 'aac', 'flac', 'opus'] }]
    }
    const win = BrowserWindow.getFocusedWindow()
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? null : importClipperSounds(result.filePaths)
  })
  handle('clipperSoundLibrary:update', updateClipperSound)
  handle('clipperSoundLibrary:use', useClipperSound)
  handle('clipperSoundLibrary:open', async () => {
    const problem = await shell.openPath(clipperSoundCatalog().dir)
    if (problem) throw new Error('Folder efek tidak bisa dibuka.')
  })
  handle('soundLibrary:status', soundLibraryStatus)
  handle('soundLibrary:open', async () => {
    const problem = await shell.openPath(ensureSoundLibrary())
    if (problem) throw new Error('Folder perpustakaan bunyi tidak bisa dibuka.')
  })
  handle('soundLibrary:use', useLibrarySound)
  handle('assets:analyzeVideoSounds', analyzeProjectVideoSounds)

  handle('assets:importClip', async (clipId: string, kind: 'image' | 'video', shotId?: string) => {
    const video = kind === 'video'
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: video ? 'Pilih video untuk klip ini' : 'Pilih gambar untuk klip ini',
      filters: [{ name: video ? 'Video' : 'Gambar', extensions: [...IMPORT_EXTENSIONS[video ? 'video' : 'image']] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    return importClipMedia(clipId, video ? 'video' : 'image', res.filePaths[0], typeof shotId === 'string' ? shotId : undefined)
  })

  handle('flow:exportKit', async (projectId: string) => {
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih folder untuk gambar dan prompt video',
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || !res.filePaths[0]) return null
    const kit = writeFlowKit(projectId, res.filePaths[0])
    void shell.openPath(kit.folder)
    return kit
  })
  handle('flow:pickVideos', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih video hasil Flow (boleh banyak sekaligus)',
      filters: [{ name: 'Video', extensions: [...IMPORT_EXTENSIONS.video] }],
      properties: ['openFile', 'multiSelections']
    })
    return res.canceled ? [] : rememberPicked(res.filePaths)
  })
  handle('styles:refs', (styleId: string) => listStyleRefs(styleId))
  handle('styles:addRefs', async (styleId: string) => {
    const win = BrowserWindow.getFocusedWindow()
    // nativeImage reads only PNG and JPEG reliably, so the picker offers just those.
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih gambar contoh gaya',
      filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg'] }],
      properties: ['openFile', 'multiSelections']
    })
    return res.canceled ? listStyleRefs(styleId) : addStyleRefs(styleId, res.filePaths)
  })
  handle('styles:removeRef', (styleId: string, id: string) => removeStyleRef(styleId, id))
  handle('flow:importVideos', (projectId: string, items: { path: string; clipId: string; shotId: string | null }[]) =>
    importFlowVideos(projectId, Array.isArray(items) ? items : [])
  )

  handle('assets:pickCartoonReferences', async (projectId: string) => {
    getProject(projectId)
    const result = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow()!, {
      title: 'Pilih gambar referensi adegan (maksimal 6)',
      filters: [{ name: 'Gambar PNG/JPG', extensions: ['png', 'jpg', 'jpeg'] }],
      properties: ['openFile', 'multiSelections']
    })
    return result.canceled ? [] : importCartoonReferences(projectId, result.filePaths)
  })

  handle('assets:pickImage', async (projectId: string) => {
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih gambar logo atau watermark',
      filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    getProject(projectId)
    const src = res.filePaths[0]
    const rel = `overlays/${randomUUID()}${extname(src).toLowerCase()}`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    copyFileSync(src, abs)
    const size = await probeSize(abs).catch(() => null)
    if (!size) throw new Error('Gambar tidak bisa dibaca. Pakai file PNG, JPG, atau WebP.')
    return insertAsset({
      projectId,
      kind: 'overlay',
      provider: 'local',
      prompt: basename(src),
      localPath: rel,
      width: size.width,
      height: size.height
    })
  })
  // A picture copied in a browser or screenshot tool, saved as PNG; the renderer cannot read images from the clipboard itself.
  handle('assets:pasteImage', async (projectId: string) => {
    getProject(projectId)
    const empty = 'Clipboard belum berisi gambar. Salin gambarnya dulu (klik kanan › Salin gambar), lalu tempel lagi.'
    const picture = (t: string): boolean => /^image\/(png|jpeg|webp|gif|bmp)$/.test(t)
    const item = (await clipboard.read()).find((i) => i.types.some(picture))
    const type = item?.types.find(picture)
    if (!item || !type) throw new Error(empty)
    const blob = await item.getType(type)
    const bytes = blob instanceof Blob ? Buffer.from(await blob.arrayBuffer()) : Buffer.alloc(0)
    if (!bytes.length || bytes.length > 40 * 1024 * 1024) throw new Error(bytes.length ? 'Gambar di clipboard terlalu besar.' : empty)
    const ext = type === 'image/jpeg' ? 'jpg' : type.slice(6)
    const rel = `overlays/${randomUUID()}.${ext}`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, bytes)
    const size = await probeSize(abs).catch(() => null)
    if (!size) throw new Error('Gambar di clipboard tidak bisa dibaca. Simpan sebagai PNG lalu pilih filenya.')
    return insertAsset({ projectId, kind: 'overlay', provider: 'local', prompt: 'Gambar tempelan', localPath: rel, width: size.width, height: size.height })
  })
  // A short video (a meme clip, a reaction) shown like an overlay picture, with its own sound on the effects track.
  handle('assets:pickOverlayVideo', async (projectId: string) => {
    getProject(projectId)
    const res = await dialog.showOpenDialog(ownerWindow(), { title: 'Pilih video untuk ditampilkan di atas latar', filters: [{ name: 'Video', extensions: GAMEPLAY_EXTENSIONS }], properties: ['openFile'] })
    return res.canceled || !res.filePaths[0] ? null : importOverlayVideo(projectId, res.filePaths[0])
  })

  handle('settings:get', () => getSettings())
  handle('settings:set', (patch: Partial<AppSettings>) => setSettings(patch))
  handle('settings:keys', () => keyStatuses())
  handle('settings:setKey', async (provider: ApiProvider, key: string) => {
    const clean = key.trim()
    if (!clean) throw new Error('Kunci masih kosong')
    setSecret(provider, clean)
    dropCache(`models:${provider}`)
    forgetNarrationLists(provider)
    if (provider === 'higgsfield') forgetEstimates()
    const result = await testProvider(provider, clean)
    recordCheck(provider, result.ok, result.message)
    return result
  })
  handle('settings:setCustom', async (baseUrl: string, key: string) => {
    const url = baseUrl.trim().replace(/\/+$/, '')
    if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('Alamat endpoint harus diawali http:// atau https://')
    if (key.trim() && !sendsKeySafely(url)) throw new Error(KEY_OVER_HTTP)
    setSettings({ customBaseUrl: url })
    if (key.trim()) setSecret('custom', key.trim())
    dropCache('models:custom')
    const result = await llm.testLlm('custom', key.trim() || undefined, url)
    recordCheck('custom', result.ok, result.message)
    return result
  })
  handle('settings:setImageEndpoint', async (baseUrl: string, key: string) => {
    const url = baseUrl.trim().replace(/\/+$/, '')
    if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('Alamat endpoint harus diawali http:// atau https://')
    if (key.trim() && !sendsKeySafely(url)) throw new Error(KEY_OVER_HTTP)
    setSettings({ imageBaseUrl: url })
    if (key.trim()) setSecret('openai-image', key.trim())
    dropCache(`models:openai-image:${url}`)
    const result = await openaiImage.testEndpoint(url, key.trim() || undefined)
    recordCheck('openai-image', result.ok, result.message)
    return result
  })
  handle('settings:clearKey', (provider: ApiProvider) => {
    clearSecret(provider)
    dropCache(`models:${provider}`)
    forgetNarrationLists(provider)
    if (provider === 'higgsfield') forgetEstimates()
    if (provider === 'custom') setSettings({ customBaseUrl: '' })
    if (provider === 'openai-image') setSettings({ imageBaseUrl: '' })
  })
  handle('models:list', (source: ModelSource, refresh?: boolean) => llm.listModels(source, !!refresh))
  handle('settings:testKey', async (provider: ApiProvider) => {
    const result = await testProvider(provider).catch((e): KeyTestResult => ({ ok: false, message: (e as Error).message }))
    recordCheck(provider, result.ok, result.message)
    return result
  })
  handle('settings:voices', async (provider: TtsProvider): Promise<VoiceOption[]> => {
    if (provider === 'gemini') return gemini.listVoices()
    return eleven.listVoices()
  })

  handle('export:start', (projectId: string, opts: ExportOptions) => startExport(projectId, opts))
  handle('export:defaultFolder', () => defaultExportFolder())
  handle('export:pickFolder', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih folder ekspor',
      defaultPath: defaultExportFolder(),
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || !res.filePaths[0]) return null
    setSettings({ exportFolder: res.filePaths[0] })
    return res.filePaths[0]
  })
  handle('export:reveal', (path: string) => shell.showItemInFolder(path))
  // Only the kit beside an exported video, never an arbitrary path from the renderer.
  handle('export:openUploadKit', async (videoPath: string) => {
    if (!/\.mp4$/i.test(String(videoPath))) return false
    const kit = uploadKitPath(videoPath)
    if (!existsSync(kit)) return false
    return (await shell.openPath(kit)) === ''
  })
  handle('export:openSources', async (videoPath: string) => {
    if (!/\.mp4$/i.test(String(videoPath))) return false
    const file = sourcesPath(videoPath)
    if (!existsSync(file)) return false
    return (await shell.openPath(file)) === ''
  })

  handle('app:version', () => app.getVersion())
  handle('gflow:status', () => gflowStatus())
  handle('gflow:install', () => installSkill())
  handle('gflow:login', () => openGflowLogin())
  handle('gflow:openFlow', () => openGflowFlow())
  handle('app:copyText', (text: string) => clipboard.writeText(String(text)))
  handle('app:openExternal', (url: string) => {
    if (/^https:\/\//i.test(url)) return shell.openExternal(url)
    return undefined
  })
}
