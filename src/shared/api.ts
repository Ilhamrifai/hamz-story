import type { ClipperSearchResult, MomentSearchOptions } from './clipperSearch'
import type { ClipperSoundCatalog, ClipperSoundImport, ClipperSoundGroup } from './clipperSoundLibrary'
import type { SoundLibraryEntry } from './soundLibrary'
import type { FlowVideoFile } from './flowKit'
import type { GeoIdea } from './geo'
import type { IdeaRequest, IdeaSuggestion } from './ideas'
import type { MusicMood } from './musicMoods'
import type { MotionDraft } from './motionScene'
import type { OpenMotionDraft, OpenMotionModel, OpenMotionModelData, OpenMotionSource } from './openMotion'
import type { AnimationIdeaOptions } from './animationIdeas'
import type { CartoonDraft, CartoonRoster, CartoonShotCamera } from './cartoon'
import type { Critique } from './critic'
import type { VisualLayout } from './layouts'
import type { VideoCreativeMode } from './videoCreative'
import type { MotionAdvice } from './motionAdvice'
import type { VideoRecommendation } from './videoSelection'
import type { ReferenceGuideEdit, ReferenceShotEdit } from './videoReference'
import type { StyleRef } from './styles'
import type { Hadith } from './hadith'
import type { HadithImportDraft, HadithImportEdit } from './hadithImport'
import type { AudioReference } from './audioReference'
import type { SentenceIdea } from './gameplay'
import type { PunchlinePick } from './punchline'
import type { ClipperLayers, ClipperLayout, ClipperMoment, ClipperSoundCue, ClipperTrack, ClipperTranscript, ClipperUploadRequest, ClipperUrlOptions, ClipperZoomSpan, UploadPostProfile, VoiceFocusStrength, YtdlpStatus } from './clipper'

/** A picture or short video in the user's meme library (main/memes.ts). */
export interface Meme {
  id: string
  name: string
  thumb: string
  video: boolean
}
import type {
  ApiProvider,
  AnimationIdea,
  AspectRatio,
  AppSettings,
  Asset,
  AudioLicense,
  ChannelPreset,
  CharacterPatchEvent,
  Clip,
  ClipPatchEvent,
  ClipShot,
  CreditEstimate,
  WhisperStatus,
  WordTiming,
  ExportOptions,
  FactCheck,
  ScriptMatch,
  StoryboardReview,
  GflowStatus,
  HookIdea,
  Job,
  KeyStatus,
  KeyTestResult,
  ModelList,
  ModelSource,
  MusicPrompt,
  NewProjectInput,
  PickedProductPhoto,
  PicturesResult,
  ProjectBundle,
  ProjectSnapshot,
  ProjectSummary,
  Research,
  ResearchSource,
  ResearchFact,
  ShortsPlan,
  ShotEdit,
  TaskProgress,
  ThumbnailDesign,
  ThumbnailFormat,
  ThumbnailIdea,
  TtsProvider,
  UpscalerStatus,
  VoiceOption
} from './types'

/** The typed surface the preload script exposes as `window.api`. */
export type SoundLibraryStatus = { dir: string; entries: (SoundLibraryEntry & { files: string[] })[] }

export interface StudioApi {
  openMotion: {
    draft(clipId: string): Promise<OpenMotionDraft | null>
    plan(clipId: string, direction: string): Promise<OpenMotionDraft>
    save(clipId: string, source: OpenMotionSource, expectedRevision: string, expectedSourceRevision: string): Promise<OpenMotionDraft>
    render(clipId: string): Promise<Job>
    /** The project's imported 3D models (.glb), by the name scene code uses. */
    models(projectId: string): Promise<OpenMotionModel[]>
    /** Opens a file picker and copies the .glb into the project; returns the list either way. */
    pickModel(projectId: string): Promise<OpenMotionModel[]>
    removeModel(projectId: string, name: string): Promise<OpenMotionModel[]>
    /** The models' bytes, for the sandboxed preview to load. */
    modelData(projectId: string): Promise<OpenMotionModelData[]>
  }
  affiliate: {
    pickPhotos(): Promise<PickedProductPhoto[]>
    importPhotos(projectId: string, ids: string[]): Promise<Asset[]>
    usePhoto(clipId: string, assetId: string, shotId?: string | null): Promise<Asset>
    pickReferenceVideo(projectId: string): Promise<Asset | null>
    analyzeReference(projectId: string): Promise<Asset>
    cancelReference(projectId: string): Promise<void>
    applyReference(projectId: string, analysisId: string, shots: ReferenceShotEdit[]): Promise<ProjectBundle>
    saveReferenceGuide(projectId: string, input: ReferenceGuideEdit): Promise<Asset>
  }
  projects: {
    list(): Promise<ProjectSummary[]>
    /** Projects per Hikmah hadith id, so the picker shows which hadiths already have a video. */
    hadithUsage(): Promise<Record<string, { projectId: string; title: string }[]>>
    create(input: NewProjectInput): Promise<ProjectBundle>
    get(id: string): Promise<ProjectBundle>
    save(snapshot: ProjectSnapshot): Promise<{ updatedAt: number }>
    remove(id: string): Promise<void>
    duplicate(id: string): Promise<ProjectSummary>
  }
  /** Hadiths the user imports by sunnah.com number, beside the curated library (shared/hadithImport.ts). */
  hadiths: {
    /** The narration from the source with a first guess at the part to quote; downloads the collection once. */
    lookup(query: string): Promise<HadithImportDraft>
    list(): Promise<Hadith[]>
    /** Saves the trimmed text after checking it is only cut from the source, never changed. */
    add(query: string, edit: HadithImportEdit): Promise<Hadith>
    remove(id: string): Promise<void>
  }
  /** The gameplay recording behind a Roblox Story project (shared/gameplay.ts). */
  gameplay: {
    /** Opens a file picker and copies (or converts to MP4) the recording into the project; null when cancelled. */
    pick(projectId: string): Promise<Asset | null>
    /** Picture ideas for the narration's sentences; one request to the active model. */
    suggestPictures(projectId: string): Promise<SentenceIdea[]>
    /** Script sentences worth reading in the deep punchline voice (shared/punchline.ts); one request, nothing is rewritten. */
    suggestPunchlines(projectId: string): Promise<PunchlinePick[]>
  }
  /** Clipper projects: a long video cut into vertical shorts (shared/clipper.ts, main/clipper.ts). */
  clipper: {
    /** Opens a file picker, then copies the video in and transcribes it as a job; null when cancelled. */
    pickSource(projectId: string): Promise<Job | null>
    /** Downloads the link's video with yt-dlp and transcribes it, as one job. */
    importUrl(projectId: string, url: string, options: ClipperUrlOptions): Promise<Job>
    /** Transcribes the source again with local Whisper. */
    transcribe(projectId: string): Promise<Job>
    /** The source's words with their times; null before it was transcribed. */
    transcript(projectId: string): Promise<ClipperTranscript | null>
    /** The story model's pick of moments, best first; not saved. Progress arrives as 'clipper' events. */
    findMoments(projectId: string, count: number, options?: MomentSearchOptions): Promise<ClipperSearchResult>
    /** The spoken words of these moments in the project's translation language, by moment id; not saved. */
    translate(projectId: string, momentIds: string[]): Promise<Record<string, NonNullable<ClipperMoment['translation']>>>
    /**
     * The camera paths of these moments' face-following screens, by moment id; not saved. Runs on this computer (the
     * face model is downloaded on first use) and reports progress as 'clipper' events.
     */
    track(projectId: string, momentIds: string[]): Promise<Record<string, ClipperTrack>>
    /** The project's copy of every Clipper sound effect, made on first use: asset id by sound kind. */
    sounds(projectId: string): Promise<Record<string, string>>
    /** Local RNNoise enhancement of one cut, as a cancellable job that produces a separate audio asset. */
    focusVoice(projectId: string, momentId: string, strength: VoiceFocusStrength): Promise<Job>
    /** Sound effects, where the music enters and a fitting music mood for these moments, by moment id; not saved. One request each. */
    suggestSounds(projectId: string, momentIds: string[]): Promise<Record<string, { sounds: ClipperSoundCue[]; musicStart: number; mood: MusicMood }>>
    /** Stretches worth a zoom for these moments, by moment id; not saved. One request each. */
    suggestZooms(projectId: string, momentIds: string[]): Promise<Record<string, ClipperZoomSpan[]>>
    /** Loudness (LUFS) of a stretch of the source's sound as the render measures it; null for silence. Uses no AI. */
    loudness(projectId: string, startMs: number, endMs: number): Promise<number | null>
    /** Screens suggested by the story model from up to three frames at these source times (one request with pictures). */
    suggestLayout(projectId: string, atMs: number[]): Promise<ClipperLayout>
    /** Renders one moment to MP4 with the text pictures the renderer drew; the job's result asset is the clip. */
    render(projectId: string, momentId: string, layers: ClipperLayers): Promise<Job>
    /** Posts a rendered clip through Upload-Post; the answers are kept on the clip's asset (meta.uploads). */
    upload(projectId: string, assetId: string, request: ClipperUploadRequest): Promise<Job>
    /** Shows a rendered clip in the file manager. */
    reveal(assetId: string): Promise<void>
    ytdlpStatus(): Promise<YtdlpStatus>
    /** Downloads the current yt-dlp release (checked against its published SHA-256), or refreshes it. */
    installYtdlp(): Promise<YtdlpStatus>
  }
  /** Upload-Post (app.upload-post.com); its key is saved and tested like the others, under 'upload-post'. */
  uploadPost: {
    /** The account's profiles and which networks each has connected. */
    profiles(): Promise<UploadPostProfile[]>
  }
  /** The user's meme library, shared by every project (main/memes.ts). */
  memes: {
    list(): Promise<Meme[]>
    /** Opens a file picker (several files at once). */
    add(): Promise<Meme[]>
    addAsset(projectId: string, assetId: string, name: string): Promise<Meme[]>
    remove(id: string): Promise<Meme[]>
    /** Copies the meme into the project as an overlay picture or overlay video. */
    use(projectId: string, id: string): Promise<Asset>
  }
  /** A reference video's soundtrack heard by Gemini and mapped onto this app's audio settings (shared/audioReference.ts). */
  audioReference: {
    /** Opens a file picker; null when the user cancels. One Gemini request. */
    analyze(projectId: string): Promise<AudioReference | null>
  }
  /** Channel presets: a channel look and voice (and recurring characters) reused for new projects. */
  presets: {
    list(): Promise<ChannelPreset[]>
    save(projectId: string, name: string): Promise<ChannelPreset>
    remove(id: string): Promise<void>
  }
  /** Narrator voice effects: every clip voice rendered with the project effect (voice asset id → URL). */
  voiceFx: {
    /** `fxId` is the effect the editor shows; without it the saved project's effect is used. */
    prepare(projectId: string, fxId?: string): Promise<Record<string, string>>
  }
  /** Shorts/Reels: a few scenes of a long video as a new 9:16 project. */
  shorts: {
    suggest(projectId: string): Promise<ShortsPlan>
    /** Returns the new project id. */
    create(projectId: string, clipIds: string[], title: string): Promise<string>
  }
  story: {
    /** Idea → scene-by-scene script (story and voice-over). */
    script(projectId: string): Promise<ProjectBundle>
    /** Ten Peta geografi concepts from the story model, before a project exists. */
    geoIdeas(language: string): Promise<GeoIdea[]>
    /** "Saran AI" for the idea box: story or cartoon ideas, or viewer angles for a hadith, each with its angle and why. */
    ideas(request: IdeaRequest): Promise<IdeaSuggestion[]>
    /** Places (with what is around them) and a cast with their things, designed from the project's idea; not saved. */
    suggestCartoonRoster(projectId: string): Promise<CartoonRoster>
    /** Script → one image plan per scene; "missing" skips scenes whose plan still matches their story. */
    visuals(projectId: string, mode: 'missing' | 'all'): Promise<ProjectBundle>
    /**
     * Rewrites a clip's pictures as one sequence from the narration heard during each, then draws them again
     * (`keepFirst`: picture 1 stays and the others continue from it).
     */
    pictures(clipId: string, keepFirst: boolean): Promise<ProjectBundle>
    /** The same for every clip with several pictures. */
    allPictures(projectId: string, keepFirst: boolean): Promise<PicturesResult>
    /**
     * Redesigns a clip's picture 1 as an explainer picture with a few words ("auto": the AI picks the explainer layout that fits, e.g. comparison, map or
     * diagram), or back to a plain scene with "scene", then draws it again.
     */
    creativeVisual(clipId: string, layout: VisualLayout | 'auto'): Promise<ProjectBundle>
    /** Plans an editable motion prompt for one picture, without generating media. */
    creativeVideo(clipId: string, mode: VideoCreativeMode, shotId?: string | null): Promise<string>
    /** Suggests a selective set of clips; does not generate videos or alter the project. */
    recommendVideos(projectId: string, limit: number): Promise<VideoRecommendation[]>
    /** Suggests editable animation concepts for one picture without creating media. */
    animationIdeas(clipId: string, shotId?: string | null, editorial?: boolean, options?: AnimationIdeaOptions): Promise<AnimationIdea[]>
    animationPlan(clipId: string, direction: string, shotId?: string | null): Promise<MotionDraft>
    /** Asks the active story LLM for a validated Motion kartun 3D scene plan. No code comes back. */
    cartoonPlan(clipId: string, direction: string, shotId?: string | null): Promise<CartoonDraft>
    /** Sets one shot's camera by hand, or back to the narration's recommendation with 'auto'. Uses no AI. */
    cartoonShotCamera(clipId: string, shotId: string | null, index: number, choice: 'auto' | CartoonShotCamera): Promise<CartoonDraft>
    /**
     * Compose, render and critique until the critic passes or the rounds run out; the best version stays on the clip.
     * Progress arrives as 'cartoonRefine' events.
     */
    /** "Ubah lewat chat": applies a short instruction to the saved scene as a small edit; the version before can be restored. */
    editCartoon(clipId: string, shotId: string | null, instruction: string): Promise<CartoonDraft & { reply: string; changes: number }>
    /** Restores the scene as it was before the last chat edit. */
    undoCartoonEdit(clipId: string, shotId: string | null): Promise<CartoonDraft>
    refineCartoon(clipId: string, direction: string, shotId?: string | null): Promise<{ rounds: { mean: number; pass: boolean; assetId: string }[]; best: { mean: number; pass: boolean; assetId: string } }>
    /** Saves places and people as a JSON file the user picks; null when the dialog is canceled. */
    exportCartoonRoster(name: string, roster: CartoonRoster): Promise<string | null>
    /** Reads a roster file the user picks, checked like a plan; null when the dialog is canceled. */
    importCartoonRoster(): Promise<{ name: string; roster: CartoonRoster } | null>
    motionAdvice(clipId: string, shotId?: string | null): Promise<MotionAdvice>
    /** A background-music prompt that fits the finished script, for use in Suno or another music AI. */
    musicPrompt(projectId: string): Promise<MusicPrompt>
    /** Three thumbnail concepts (title text and picture prompt) from the script. */
    thumbnailIdeas(projectId: string): Promise<ThumbnailIdea[]>
    /** Three alternative opening lines for scene 1. */
    hooks(projectId: string): Promise<HookIdea[]>
    /** The script's checkable facts with verdicts and search queries (keeps what the user already checked). */
    factCheck(projectId: string): Promise<FactCheck & { research?: Research }>
    /** Earlier projects whose narration reads like this text (local, no AI), plus those on the same hadith. */
    similar(projectId: string, narration: string): Promise<ScriptMatch[]>
    /** One request to the active model with a frame of every clip: does each picture follow its narration? */
    reviewStoryboard(projectId: string): Promise<StoryboardReview>
    /** Reads publications/web sources and attaches exact supporting quotations. */
    research(projectId: string): Promise<{ research: Research; note: string | null }>
    readSource(projectId: string, url: string): Promise<{ source: ResearchSource; facts: ResearchFact[]; note: string | null }>
  }
  generate: {
    /** The clip picture in the project format, or in `aspect` (kept as a version when it differs from the project). */
    clipImage(clipId: string, aspect?: AspectRatio): Promise<Job>
    /** One of the clip's further pictures; its description is written first when it has none. */
    shotImage(clipId: string, shotId: string): Promise<Job>
    clipVideo(clipId: string, shotId?: string | null): Promise<Job>
    /** Explicit Flow generation for one picture, independent of the global video provider. */
    flowVideo(clipId: string, shotId?: string | null): Promise<Job>
    /** Generates Canvas animation code with the active story LLM and renders a silent MP4 locally. */
    animation(clipId: string, direction: string, shotId?: string | null, draft?: MotionDraft, editorial?: boolean, density?: string): Promise<Job>
    /** Makes the missing Masak Anime videos in order; resolves when they finish or one fails. */
    cookingVideos(projectId: string): Promise<{ made: number; remaining: number; error: string | null }>
    /** Renders the saved cartoon plan locally into a silent MP4. Uses no AI. */
    cartoon(clipId: string, shotId?: string | null): Promise<Job>
    clipTts(clipId: string): Promise<Job>
    characterSheet(characterId: string): Promise<Job>
    /** A thumbnail background (16:9, or 9:16 for Shorts) from a prompt, with these characters' sheets as references; the job's result is the picture. */
    thumbnail(projectId: string, prompt: string, characterIds: string[], aspect?: AspectRatio): Promise<Job>
    /** A landscape picture to pop up over a Roblox Story sentence; the job's result asset is the picture. */
    overlayImage(projectId: string, prompt: string): Promise<Job>
    /** Pictures that are still empty, or with 'all' every picture again (old versions stay). */
    missingImages(projectId: string, mode?: 'missing' | 'all'): Promise<Job[]>
    /** AI videos for the selected clips (or all when omitted), skipping existing videos. */
    missingVideos(projectId: string, clipIds?: string[]): Promise<Job[]>
    missingTts(projectId: string): Promise<Job[]>
    /** Voices scenes in one continuous take and cuts it per scene: those without a voice, or all of them. */
    narration(projectId: string, mode: 'missing' | 'all'): Promise<Job>
    /** Re-times caption words of voiced scenes against the audio with the local Whisper model. */
    syncCaptions(projectId: string, mode?: 'stale' | 'all'): Promise<Job>
    /**
     * Voiced scenes whose script only changed in punctuation, capitals or tags take the new text (captions too)
     * without recording again; `record` counts scenes whose words changed and still need a new recording.
     */
    syncNarrationText(projectId: string): Promise<{ synced: number; record: number }>
    cancel(jobId: string): Promise<void>
    /** Credits for one image, or one video of about `seconds`, with this model. Null without a working key. */
    estimate(kind: 'image' | 'video', modelId: string, aspect: AspectRatio, seconds?: number, resolution?: string | null): Promise<CreditEstimate | null>
  }
  clips: {
    animationDraft(clipId: string, shotId?: string | null): Promise<MotionDraft | null>
    cartoonDraft(clipId: string, shotId?: string | null): Promise<CartoonDraft | null>
    saveAnimationDraft(clipId: string, draft: MotionDraft, shotId?: string | null): Promise<MotionDraft>
    adaptAnimationDraft(clipId: string, revision: string, shotId?: string | null, repairFraming?: boolean): Promise<MotionDraft>
    /** Splits a clip at `atMs` into two clips (picture, voice and narration divided at the nearest pause). */
    split(clipId: string, atMs: number): Promise<ProjectBundle>
    /** Takes the voice off a clip. */
    detachVoice(clipId: string): Promise<void>
    /** Puts the clip picture (and its motion) on the clip before (-1) or after (1) it. */
    copyVisual(clipId: string, direction: -1 | 1): Promise<void>
    /** The clip's further pictures and their descriptions; their images stay as last set by the main process. */
    setShots(clipId: string, shots: ShotEdit[]): Promise<ClipShot[]>
    /** Takes the imported video off one of the clip's further pictures, so its image shows again. */
    removeShotVideo(clipId: string, shotId: string): Promise<void>
  }
  styleRefs: {
    /** The style's example pictures, sent as references with every picture in that style. */
    list(styleId: string): Promise<StyleRef[]>
    /** Lets the user pick PNG/JPG files and adds them (up to MAX_STYLE_REFS); the list after adding. */
    add(styleId: string): Promise<StyleRef[]>
    remove(styleId: string, id: string): Promise<StyleRef[]>
  }
  /** Videos made outside the app (Google Flow in the browser): pictures and prompts out, finished videos back in. */
  flowKit: {
    /** Asks for a folder and writes every picture with its video prompt into a new folder there; null when canceled. */
    exportKit(projectId: string): Promise<{ folder: string; count: number; missing: number } | null>
    /** Lets the user pick any number of MP4 files; empty when canceled. */
    pickVideos(): Promise<FlowVideoFile[]>
    /** Attaches the picked videos to their pictures (`shotId` null: the clip's own picture). */
    importVideos(
      projectId: string,
      items: { path: string; clipId: string; shotId: string | null }[]
    ): Promise<{ bundle: ProjectBundle; imported: number; failed: number; error: string | null }>
  }
  assets: {
    /** Removes a primary clip media choice; shared source files remain available to existing references. */
    removeVersion(clipId: string, assetId: string): Promise<{ asset: Asset; patch: Partial<Clip>; coverAssetId: string | null }>
    setActive(clipId: string, assetId: string): Promise<void>
    /** Caption words of a voice clip, after the text was fixed by hand. */
    setWords(assetId: string, words: WordTiming[]): Promise<Asset>
    pickMusic(projectId: string): Promise<Asset | null>
    /** Writes free background music in a mood (no AI, no download), at least `seconds` long. */
    synthMusic(projectId: string, mood: MusicMood, seconds: number): Promise<Asset>
    pickSoundEffect(projectId: string): Promise<Asset | null>
    /** Gives older motion videos their sounds and creates any sound file the project is missing. */
    prepareMotionSounds(projectId: string): Promise<void>
    /** An independent model scores a finished motion video against a rubric; one request to the active model. */
    critique(assetId: string): Promise<Critique>
    /** Records where an imported or library sound came from; null clears it. */
    setLicense(assetId: string, license: AudioLicense | null): Promise<Asset>
    /** Looks at the footage on the timeline that have no sounds yet; one request to the active model per video. */
    /** `again` rechecks every video on the timeline, one AI request each; videoIds are the ones that got a new list. */
    /** again: true rechecks every video; 'ownAudio' adds sounds on top of videos that play their own soundtrack. */
    analyzeVideoSounds(projectId: string, again?: boolean | 'ownAudio'): Promise<{ videos: number; sounds: number; failed: number; error: string | null; videoIds: string[] }>
    /** A logo or watermark image for an overlay. */
    pickImage(projectId: string): Promise<Asset | null>
    /** The image on the clipboard saved as an overlay picture; throws when the clipboard holds no image. */
    pasteImage(projectId: string): Promise<Asset>
    /** A video shown like an overlay picture (converted to MP4 when the preview cannot play it). */
    pickOverlayVideo(projectId: string): Promise<Asset | null>
    /** Project-owned visual evidence for Motion kartun planning; does not replace clip media. */
    pickCartoonReferences(projectId: string): Promise<Asset[]>
    /** The user's own image or video file as the clip's visual (or as its further picture `shotId`); null when canceled. */
    importClip(clipId: string, kind: 'image' | 'video', shotId?: string): Promise<Asset | null>
    /** An image or full resolution first video frame as a data URL for the thumbnail canvas. */
    dataUrl(assetId: string): Promise<string>
    /** Saves an image or video file wherever the user picks, at its original size; null when canceled. */
    saveAs(assetId: string, fileName: string, scale?: 1 | 2 | 4): Promise<string | null>
    /** A picture from disk as a thumbnail background; null when the dialog is canceled. */
    importThumbnailBackground(projectId: string): Promise<Asset | null>
    /** Creates a transparent PNG locally, preserving the original image. */
    removeBackground(assetId: string): Promise<Asset>
    /** Stores a finished thumbnail (JPEG/PNG data URL) as a new version with its design. */
    saveThumbnail(projectId: string, dataUrl: string, design: ThumbnailDesign, format?: ThumbnailFormat): Promise<Asset>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
    keys(): Promise<KeyStatus[]>
    setKey(provider: ApiProvider, key: string): Promise<KeyTestResult>
    /** Saves an OpenAI-compatible endpoint; the key is optional for local servers. */
    setCustom(baseUrl: string, key: string): Promise<KeyTestResult>
    /** Saves the OpenAI-compatible image endpoint (e.g. 9router); the key is optional for local servers. */
    setImageEndpoint(baseUrl: string, key: string): Promise<KeyTestResult>
    clearKey(provider: ApiProvider): Promise<void>
    testKey(provider: ApiProvider): Promise<KeyTestResult>
    voices(provider: TtsProvider): Promise<VoiceOption[]>
  }
  models: {
    /** Live model list from the provider. Served from cache unless `refresh` is set or the cache is stale. */
    list(source: ModelSource, refresh?: boolean): Promise<ModelList>
  }
  exporter: {
    start(projectId: string, options: ExportOptions): Promise<Job>
    defaultFolder(): Promise<string>
    pickFolder(): Promise<string | null>
    reveal(path: string): Promise<void>
    /** Opens <video>-upload.txt in the default text editor; false when the export wrote none. */
    openUploadKit(videoPath: string): Promise<boolean>
    /** Opens `<video>-sumber.txt` in the default editor; false when the export wrote none. */
    openSources(videoPath: string): Promise<boolean>
  }
  app: {
    openExternal(url: string): Promise<void>
    copyText(text: string): Promise<void>
    version(): Promise<string>
  }
  /** Google Flow images/videos through the selected local browser backend. */
  clipperSoundLibrary: {
    status(): Promise<ClipperSoundCatalog>
    import(mode: 'files' | 'folder'): Promise<ClipperSoundImport | null>
    update(key: string, group: ClipperSoundGroup, hint: string): Promise<ClipperSoundCatalog>
    use(projectId: string, key: string): Promise<Asset>
    open(): Promise<void>
  }
  soundLibrary: {
    /** Creates the folders and the download list if needed, then reports what each folder holds. */
    status(): Promise<SoundLibraryStatus>
    open(): Promise<void>
    /** Copies one library file into the project as an effect the user can place by hand. */
    use(projectId: string, entryId: string, name: string): Promise<Asset>
  }
  gflow: {
    /** Install only the pinned, hash-checked browser dependencies in a private Python environment. */
    install(): Promise<void>
    /** Installed, signed in, and the Flow credits (read-only; it spends nothing). */
    status(): Promise<GflowStatus>
    /** Opens Google sign-in in the backend's dedicated Chrome profile. */
    login(): Promise<void>
    /** Opens Flow on the selected profile, to clear first-run screens by hand. */
    openFlow(): Promise<void>
  }
  whisper: {
    status(): Promise<WhisperStatus>
    download(): Promise<void>
    cancel(): Promise<void>
    remove(): Promise<void>
    openFolder(): Promise<void>
  }
  /** Real-ESRGAN for sharp 2K/4K exports: downloaded once, like the Whisper model. */
  upscaler: {
    status(): Promise<UpscalerStatus>
    download(): Promise<void>
    cancel(): Promise<void>
    remove(): Promise<void>
    openFolder(): Promise<void>
  }
  on: {
    whisper(cb: (status: WhisperStatus) => void): () => void
    upscaler(cb: (status: UpscalerStatus) => void): () => void
    progress(cb: (p: TaskProgress) => void): () => void
    job(cb: (job: Job) => void): () => void
    clip(cb: (e: ClipPatchEvent) => void): () => void
    character(cb: (e: CharacterPatchEvent) => void): () => void
    asset(cb: (asset: Asset) => void): () => void
  }
}

export const EVENTS = {
  job: 'event:job',
  clip: 'event:clip',
  character: 'event:character',
  asset: 'event:asset',
  whisper: 'event:whisper',
  upscaler: 'event:upscaler',
  progress: 'event:progress'
} as const
