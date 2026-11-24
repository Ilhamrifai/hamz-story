import type { MotionSoundCue, MotionSoundKind, SoundDensity } from './motionSound'
import type { Critique } from './critic'
import type { Hadith } from './hadith'
import type { VoiceFxId } from './voiceFx'
import type { VoiceStyleId } from './speech'
import type { AudioReference } from './audioReference'
import type { GameplaySettings } from './gameplay'
import type { ClipperSettings } from './clipper'
import type { StoryPreset } from './cinematic'
import type { CartoonRoster } from './cartoon'
import type { CartoonReference } from './cartoonReferences'

export type ProjectStatus = 'draft' | 'script' | 'storyboard' | 'editing' | 'exported'
export type AspectRatio = '16:9' | '9:16'
/** A picture's own format: a video frame, or a square one (the pictures that pop up over a Roblox Story). */
export type ImageAspect = AspectRatio | '1:1'
export type TtsProvider = 'gemini' | 'elevenlabs'
export type LlmProvider = 'gemini' | 'anthropic' | 'openrouter' | 'groq' | 'custom' | 'router'
/** Who draws clip images, character sheets and thumbnail backgrounds. */
export type ImageProvider = 'higgsfield' | 'openai' | 'gflow'
/** Who makes AI videos from clip pictures: Higgsfield, or Google Flow through a local browser backend. */
export type VideoProvider = 'higgsfield' | 'gflow'
/**
 * 'gemini-tts' is an optional second Gemini key for narration only; without it narration uses 'gemini'.
 * 'openai-image' is the (optional) key of the OpenAI-compatible image endpoint, e.g. a local 9router.
 * 'upload-post' is the key of app.upload-post.com, which posts finished clips to TikTok, Reels and Shorts.
 */
export type ApiProvider = 'higgsfield' | 'gemini' | 'gemini-tts' | 'elevenlabs' | 'anthropic' | 'openrouter' | 'groq' | 'custom' | 'openai-image' | 'upload-post'
/** Where a live model list comes from: an LLM provider, a TTS catalog, or the OpenAI-compatible image endpoint. */
export type ModelSource = LlmProvider | 'gemini-tts' | 'elevenlabs' | 'openai-image'
export type MotionType = 'camera' | 'video'
export type CameraPresetId = 'zoomin' | 'zoomout' | 'panleft' | 'panright' | 'kenburns' | 'shake' | 'focusin' | 'focusout' | 'static'
/** The point a focus move heads for, as fractions of the frame (0,0 top left). */
export interface CameraFocus {
  x: number
  y: number
}
export type MotionStrength = 'halus' | 'sedang' | 'kuat'
export type TransitionId = 'cut' | 'fade' | 'slideleft' | 'zoomin' | 'fadeblack' | 'fadewhite' | 'slideup' | 'circleopen'
export type CaptionStyleId = 'karaoke' | 'tebal' | 'minimal' | 'subtitle' | 'none'
export type CaptionPosition = 'atas' | 'tengah' | 'bawah'
export type CaptionSize = 'kecil' | 'sedang' | 'besar'
/** 1 idea, 2 script, 3 storyboard, 4 editor, 5 thumbnail */
export type Step = 1 | 2 | 3 | 4 | 5

/** A YouTube thumbnail frame: 1280×720 for a video, 1080×1920 for a Short. */
export type ThumbnailFormat = 'video' | 'shorts'

/** One line of title text on the thumbnail. Positions and sizes are fractions of the frame (16:9, or 9:16 for Shorts). */
export interface ThumbnailText {
  id: string
  text: string
  /** A caption font id (CAPTION_FONTS). */
  font: string
  /** Font size as a fraction of the frame height. */
  size: number
  color: string
  /** Outline color; null draws no outline. */
  outline: string | null
  /** Center of the text block. */
  x: number
  y: number
  uppercase: boolean
  /** Turn in degrees around the block's center; negative rises to the right. Unset is level. */
  tilt?: number
  /** Leans the letters forward like italics, for fonts that have no italic of their own. */
  slant?: boolean
  /** A hard drop shadow down and to the right, so the title looks raised off the picture. */
  shadow?: boolean
  /** Overrides by whitespace-delimited word index, shared by preview and saved image. */
  wordColors?: Record<number, string>
  hidden?: boolean
  locked?: boolean
}

/** The thumbnail being edited (Step 5). Saved versions are assets of kind "thumbnail" holding a copy in meta.design. */
export interface ThumbnailDesign {
  /** The picture behind the text: a clip image, a generated or an imported image. */
  bgAssetId: string | null
  /** Zoom into the picture (1 = cover the frame), and where the crop centers (0–1). */
  zoom: number
  focusX: number
  focusY: number
  /** Dark gradient from the left edge so text stays readable (0 = none, 1 = strong). */
  shade: number
  /** Missing fields retain the gradient of older designs. */
  shadeEnabled?: boolean
  shadeDirection?: 'left' | 'right' | 'top' | 'bottom'
  texts: ThumbnailText[]
  /** Small photos over the picture (a face, an object); drawn under the texts. Missing in older designs. */
  photos?: ThumbnailPhoto[]
  /** Bottom to top, across both photos and texts. Missing ids are appended. */
  layerOrder?: string[]
  /** The version that goes next to the exported video; null uses the newest one. */
  chosenAssetId: string | null
}

/** A small photo on the thumbnail. Position and size are fractions of the frame. */
export interface ThumbnailPhoto {
  id: string
  assetId: string
  /** Centre of the photo. */
  x: number
  y: number
  /** Width as a fraction of the frame width. */
  size: number
  /** circle: a square crop in a round frame; rounded: the whole picture with soft corners. */
  shape: 'circle' | 'rounded' | 'cutout'
  /** Frame colour around the photo; null draws none. */
  border: string | null
  hidden?: boolean
  locked?: boolean
}

export interface SoundEffect {
  id: string
  assetId: string
  startMs: number
  inMs: number
  durationMs: number
  volumeDb: number
  fadeInMs?: number
  fadeOutMs?: number
  /** Derived from a video event or a clip transition; never stored in soundEffects. */
  auto?: { key: string; baseMs: number }
}

/** What the user changed about one sound of a motion video; everything else follows the video. */
export interface MotionSoundEdit {
  removed?: boolean
  shiftMs?: number
  inMs?: number
  durationMs?: number
  volumeDb?: number
  fadeInMs?: number
  fadeOutMs?: number
}

export interface EditorSettings {
  /** Reconstruct reference motion with editable Three.js code; reference storage and script pacing use explainer. */
  openMotion?: {
    /** How far a scene may depart from its reference; balanced when absent. */
    creative?: 'faithful' | 'balanced' | 'creative'
    /** Background people: who decides, how many, whether an odd one may appear and how lively they move. Read with openMotionExtrasOf. */
    extras?: { mode?: 'auto' | 'manual'; density?: 'minimal' | 'balanced' | 'lively'; anomaly?: 'auto' | 'on' | 'off'; activity?: 'subtle' | 'normal' | 'lively'; request?: string }
  }
  /** Optional object-explainer planning and motion art direction; old projects keep their existing pacing. */
  explainer?: ExplainerSettings
  /** Present only for affiliate projects; stored with the other project settings in editor_json. */
  affiliate?: AffiliateBrief
  /** Present only for Motion kartun 3D projects: the script follows that format and clips animate from a scene plan. */
  cartoon?: {
    look?: 'classic' | 'daily' | 'flat'
    /** Project-owned visual evidence, scoped to the chosen clip or picture. */
    references?: CartoonReference[]
    /** Storytelling camera preset (see shared/cinematic.ts); absent or auto reads it from the story's words. */
    camera?: StoryPreset | 'auto'
    /** Narrative style id from CARTOON_APPROACHES (shared/cinematic.ts); unset keeps the format's own story rules. */
    approach?: string
    /** Places and people the user set in the Idea step; the model composes every scene with them. */
    roster?: CartoonRoster
  }
  /** Present only for Masak Anime projects: no narrator, and each clip is one generation continuing the last. */
  cooking?: Record<string, never>
  /**
   * Present only for Peta geografi projects: narrated, and each clip is one generation continuing the last, as in Masak
   * Anime. segmentSec is the generation length the plan was timed for; a voiced clip never gets shorter than it.
   */
  geo?: { segmentSec: number }
  /** Present only for Roblox Story projects: a long gameplay recording plays behind the narration (shared/gameplay.ts). */
  gameplay?: GameplaySettings
  /** Present only for Clipper projects: one long source video cut into vertical shorts (shared/clipper.ts). */
  clipper?: ClipperSettings
  /** Present only for Hikmah hadis projects: the hadith (shared/hadith.ts) the script quotes and the video's card shows. */
  hikmah?: {
    hadithId: string
    /** A copy of a hadith the user imported by reference (shared/hadithImport.ts); library hadiths are looked up by id. */
    hadith?: Hadith
    /** The user's confirmation that they checked the source; `key` is hikmahVerifyKey of the script it covered. */
    verified?: { key: string; at: number }
    /** Narrative approach id from HIKMAH_APPROACHES; unset lets the writer pick one that fits the hadith. */
    approach?: string
    /** Allow one modern-life example when it truly fits. Unset counts as on. */
    modern?: boolean
    /** Show the writer recent Hikmah scripts so it does not repeat their openings and examples. Unset counts as on. */
    fresh?: boolean
    /** What the last script used: the approach (picked or chosen) and why, in the project's language. */
    chosen?: { approach: string; reason: string }
    /** Visual look id from HIKMAH_LOOKS (shared/hikmahLooks.ts); unset is the storybook world. */
    look?: string
  }
  captionStyle: CaptionStyleId
  captionPosition: CaptionPosition
  /** Where the caption was dragged in the preview (centre of the text, fractions of the frame); overrides captionPosition. */
  captionPlace?: { x: number; y: number } | null
  captionSize: CaptionSize
  /** Caption size as a multiple of the style's size (0.5–1.8); overrides captionSize when set. */
  captionScale?: number
  /** Custom look on top of the chosen caption style; unset fields keep the style's own. */
  captionFont?: string
  captionColor?: string
  captionHighlight?: string
  /** Box behind the caption: a color and opacity, or null for no box. */
  captionBg?: { color: string; opacity: number } | null
  /** Most words a caption shows at once (1 for one word at a time); unset is CAPTION_MAX_WORDS. */
  captionWords?: number
  /** Each scene's title as a small box at the top of the picture (sceneLabelOverlays in shared/overlays.ts). */
  sceneLabels?: boolean
  musicAssetId: string | null
  musicVolumeDb: number
  /** Unset preserves the original export fades: no intro, two-second outro. */
  musicFadeInMs?: number
  musicFadeOutMs?: number
  /** Independent, non-looping audio items stored in editor_json. */
  soundEffects?: SoundEffect[]
  /** Sounds that follow videos and clip transitions. Unset enables both with their default mix. */
  motionSound?: { off?: boolean; transitionOff?: boolean; density?: SoundDensity; edits?: Record<string, MotionSoundEdit> }
  duckMusic: boolean
  /** Dip the music while ambience effects play (harbor, underwater, wind…). Unset counts as on. */
  duckAmbience?: boolean
  /** Logos, watermarks and text placed over the video. */
  overlays: Overlay[]
  /** Volume change for all narration, in dB. */
  voiceVolumeDb?: number
  /** Background music on the timeline: from `musicStartMs` to `musicEndMs` (null: the end), `musicInMs` into the song. */
  musicStartMs?: number
  musicEndMs?: number | null
  musicInMs?: number
  /** Last prompt written for making background music in an outside AI (Suno, Udio, …). */
  musicPrompt?: MusicPrompt | null
  /** The video thumbnail; in a 9:16 project it is the Shorts one (1080×1920). */
  thumbnail?: ThumbnailDesign
  /** A 16:9 project's second thumbnail, 9:16 for its Shorts cut (Thumbnail step, Shorts tab). */
  shortsThumbnail?: ThumbnailDesign
  /** Narrator voice effect (shared/voiceFx.ts); unset is natural. */
  voiceFx?: VoiceFxId
  /** How the Gemini narrator reads (VOICE_STYLES in shared/speech.ts, or "reference" for audioReference); unset is natural. */
  voiceStyle?: VoiceStyleId | 'reference'
  /** The last audio reference analysed for this project (shared/audioReference.ts). */
  audioReference?: AudioReference
  /** Speed-up baked into the voice file when it is made (VOICE_PACES in shared/speech.ts); unset is 1. */
  voicePace?: number
  /** The deep second Gemini voice that reads lines marked <berat>…</berat> (shared/punchline.ts); unset is PUNCH_DEFAULT_VOICE. */
  punchVoice?: string
  /** The channel's follow invitation the script ends on (shared/scriptTrack.ts), e.g. "Ikuti terus Arus Kisah"; unset is a generic one. */
  followLine?: string
  /** The last fact check of the script (Naskah step), with the sources the user confirmed. */
  factCheck?: FactCheck
  /** The last AI review of whether each clip's picture follows its narration (Storyboard step). */
  storyboardReview?: StoryboardReview
  /** Facts and sources found for the idea (Ide step, Cari sumber); written next to the exported video. */
  research?: Research
  /**
   * The visual plan may turn some scenes into explainer pictures with a few words in them (comparison, map, diagram;
   * shared/layouts.ts). Unset keeps every picture free of text.
   */
  creativeVisuals?: boolean
  /** Motion kartun renders at 60 frames per second (smoother motion, twice the render time); unset is 30. */
  cartoonFps?: 60
  /** Code animations (Hikmah, explainer, editorial) render at 60 frames per second (twice the render time); unset is 30. */
  animationFps?: 60
}

export interface MusicPrompt {
  /** Suno "Style of Music": comma-separated English tags. */
  style: string
  /** Suno "Exclude styles". */
  exclude: string
  title: string
  /** One paragraph for other music AIs (Udio, ElevenLabs Music, Stable Audio, …). */
  description: string
  /** Why this music fits, in Indonesian, for the user. */
  reason: string
  /** Video length when it was written, in seconds. */
  durationSec: number
}

/**
 * Where an overlay sits: `anchor` is a numpad position on the overlay itself (7 top-left, 5 center,
 * 3 bottom-right, the same numbering as ASS n), and `x`/`y` place that point as a fraction of the frame.
 */
interface OverlayBase {
  id: string
  anchor: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  x: number
  y: number
  /** Seconds on the final timeline; `end` null means until the video ends. */
  start: number
  end: number | null
}

/** How an overlay picture arrives and leaves (shared/overlays.ts overlayMotion); "none" cuts in and out. */
export type OverlayFx = 'rise' | 'drop' | 'left' | 'right' | 'fade' | 'none'

export interface ImageOverlay extends OverlayBase {
  kind: 'image'
  /** A picture, or a video that plays muted from its start while the overlay shows and loops at its end. */
  assetId: string
  /** Unset: a popping picture rises, any other one cuts. */
  fx?: OverlayFx
  /** An overlay video's own sound (shared/motionSound.ts overlayVideoSounds); unset is OVERLAY_VIDEO_DB. */
  volumeDb?: number
  muted?: boolean
  /**
   * Pinned to a spoken word (shared/overlays.ts resolveOverlayCues): `start` follows that word when the narration is
   * re-timed, and the overlay keeps its length. Moving it on the timeline unpins it.
   */
  cue?: { clipId: string; word: number }
  /** A picture popping into a story: it gets a pop sound (shared/motionSound.ts) and, without `fx`, the rise effect. */
  pop?: boolean
  /** Width as a fraction of the frame width. */
  width: number
  opacity: number
}

export type TextOverlayStyle = 'plain' | 'outline' | 'box'

export interface TextOverlay extends OverlayBase {
  kind: 'text'
  text: string
  /** Font size as a fraction of the frame height. */
  size: number
  color: string
  style: TextOverlayStyle
  bold: boolean
}

export type Overlay = ImageOverlay | TextOverlay

export interface Project {
  id: string
  title: string
  synopsis: string
  durationSec: number
  language: string
  aspectRatio: AspectRatio
  styleId: string
  ttsProvider: TtsProvider
  ttsVoice: string
  /** Higgsfield endpoint ids; null falls back to the app default. */
  imageModel: string | null
  videoModel: string | null
  /** One of the video model's resolutions, e.g. "720p"; null or unsupported uses the default (1080p when offered). */
  videoResolution: string | null
  /** Seconds of speech per clip; each scripted scene is split into pieces this long. Null keeps one clip per scene. */
  clipSec: number | null
  status: ProjectStatus
  step: Step
  coverAssetId: string | null
  editor: EditorSettings
  createdAt: number
  updatedAt: number
}

export interface Character {
  id: string
  projectId: string
  name: string
  description: string
  sheetAssetId: string | null
  sort: number
}

/** A further picture shown later in the same clip; shared/timeline.ts (clipShots) says when. */
export interface ClipShot {
  id: string
  /** What this picture shows, in the same labelled lines as Clip.visualPrompt; empty until written. */
  prompt: string
  /** How this picture moves when animated by a video AI (English); empty uses a gentle default (videoPromptFor). */
  videoPrompt: string
  imageAssetId: string | null
  /** A video made elsewhere for this picture (e.g. from the copied video prompt); it plays instead of the image. */
  videoAssetId: string | null
  /** 'video' plays videoAssetId; 'camera' moves the image (the video stays, ready to switch back). */
  motionType: MotionType
  /** The camera move over this picture's image; null alternates the clip's own move (shotCamera). */
  cameraPreset: CameraPresetId | null
  /** null uses the clip's strength. */
  motionStrength: MotionStrength | null
  /** Where a focus move (focusin/focusout) heads; null is the middle. */
  cameraFocus: CameraFocus | null
  /** Which part of a picture wider or taller than the frame shows (0..1 per axis, like CSS object-position); null is the middle. */
  cropPos: CameraFocus | null
}

/** What the storyboard sets on a further picture; its files are set by the main process. */
export type ShotEdit = Omit<ClipShot, 'imageAssetId' | 'videoAssetId'>

export interface Clip {
  id: string
  projectId: string
  sort: number
  title: string
  /** What happens in the scene, in the script's language (the Naskah step). */
  story: string
  visualPrompt: string
  /** The story text the current visual plan was written from; null before any plan. */
  visualSource: string | null
  narration: string
  durationMs: number
  characterIds: string[]
  motionType: MotionType
  cameraPreset: CameraPresetId
  motionStrength: MotionStrength
  /** Where a focus move (focusin/focusout) heads; null is the middle. */
  cameraFocus: CameraFocus | null
  /** Which part of a picture wider or taller than the frame shows (0..1 per axis, like CSS object-position); null is the middle. */
  cropPos: CameraFocus | null
  videoPrompt: string
  transition: TransitionId
  /** Camera move drawn over the AI video ('static' keeps the video as it is). */
  videoCamera: CameraPresetId
  videoStrength: MotionStrength
  /** Length of the transition into the next clip; null uses the default (0.4 s). */
  transitionMs: number | null
  /** Volume change for this clip's narration, in dB. */
  voiceGainDb: number
  /** Where the clip's video starts, in ms into the video file (trimmed from the left on the timeline). */
  mediaInMs: number
  /** The clip's voice trimmed to `voiceInMs`–`voiceOutMs` of its audio (null: to the end), placed `voiceStartMs` into the clip. */
  voiceInMs: number
  voiceOutMs: number | null
  voiceStartMs: number
  imageAssetId: string | null
  videoAssetId: string | null
  audioAssetId: string | null
  /**
   * Pictures after imageAssetId, at most MAX_SHOTS - 1. Owned by the main process (clips:setShots and image
   * jobs), like the asset ids, so an autosave never undoes a picture that just finished.
   */
  shots: ClipShot[]
}

export type AssetKind = 'image' | 'video' | 'audio' | 'music' | 'overlay' | 'export' | 'thumbnail'

/** Scenes the AI picks for a Shorts/Reels cut of a long video. */
export interface ShortsPlan {
  clipIds: string[]
  title: string
  reason: string
}

/** A checkable statement in the script (a date, name, number, place or event), with what the user found. */
export interface FactClaim {
  id: string
  /** 1-based scene number. */
  scene: number
  claim: string
  /** likely: matches common knowledge; check: worth looking up; doubtful: probably wrong or disputed. */
  verdict: 'likely' | 'check' | 'doubtful'
  note: string
  /** What to search for to verify it (the AI never gives links, which it tends to invent). */
  query: string
  /** A link or reference the user confirmed; these go into the upload kit. */
  source: string
  done: boolean
  /** Confirmation covers this claim, source and scene text; edits require another confirmation. */
  verifiedRevision?: string
}

export interface FactCheck {
  checkedAt: number
  claims: FactClaim[]
}

/** A web page found while researching the idea, or a link the user added. */
export interface ResearchSource {
  id: string
  title: string
  url: string
  /** Host name, shown beside the title. */
  site: string
  /** Added by the user; kept when the research is run again. */
  manual?: boolean
  kind?: 'journal' | 'institution' | 'web' | 'encyclopedia'
  year?: number
  doi?: string
  /** What was actually read, rather than the access promised by a search result. */
  readStatus?: 'abstract' | 'page' | 'unavailable'
  readNote?: string
  accessedAt?: number
  /** The endpoint/page from which the quoted text was retrieved. */
  evidenceUrl?: string
}

export interface ResearchFact {
  id: string
  text: string
  /** The pages that back it up; empty when the search found none (shown as "tanpa sumber"). */
  sourceIds: string[]
  /** Ticked facts are the only ones the script may state as fact. */
  use: boolean
  /** Verbatim passages validated against retrieved text before accepting a new fact. */
  evidence?: { sourceId: string; quote: string; scope?: 'direct' | 'background' }[]
  /** A separate evidence review, bound to the idea, statement, quotations and retrieved sources. */
  review?: { verdict: 'direct' | 'background' | 'rejected'; note: string; revision: string }
}

/**
 * Facts gathered from a real web search before the script is written (Ide step), so the narration rests on them
 * instead of on what a language model remembers. The links come from the search itself, never from the model.
 */
export interface Research {
  searchedAt: number
  engine: 'google' | 'wikipedia' | 'academic' | 'mixed' | 'manual'
  facts: ResearchFact[]
  sources: ResearchSource[]
  /** Script writing keeps to the ticked facts. */
  useInScript: boolean
  /** Which facts each clip states, by clip id; filled when the script is written from this research. */
  usage?: Record<string, string[]>
  /** Only reviewed passages matching the current scene can contribute public export references. */
  usageReview?: Record<string, { revision: string; citations: ResearchCitation[] }>
  /** Persistent explanations for unavailable providers and limited article access. */
  notes?: string[]
}

export interface ResearchCitation {
  factId: string
  sourceIds: string[]
  passage: string
  scope: 'direct' | 'background'
}

/** An alternative opening line for scene 1, written to keep viewers past the first seconds. */
export interface HookIdea {
  text: string
  /** The kind of hook, in the project's language (e.g. "Pertanyaan", "Fakta mengejutkan"). */
  kind: string
  why: string
}

/** An idea for the thumbnail from the story LLM. */
export interface ThumbnailIdea {
  /** Big title text, 2 to 5 words. */
  text: string
  /** English prompt for the background picture. */
  prompt: string
  /** Names of recurring characters that should appear. */
  characters: string[]
  /** Why it would make people click, in the project's language. */
  why: string
}

export interface WordTiming {
  text: string
  start: number
  end: number
}

export interface StoryboardReviewItem {
  clipId: string
  verdict: 'match' | 'weak' | 'mismatch'
  /** What does not fit, in the project's language; empty when it matches. */
  issue: string
  /** One concrete change to the picture or its prompt. */
  fix: string
}

export interface StoryboardReview {
  checkedAt: number
  /** storyboardReviewKey of the clips it looked at, so an edited storyboard shows the review as old. */
  key: string
  model: string
  summary: string
  items: StoryboardReviewItem[]
}

/** Another project whose script reads much like this one (Naskah step). */
export interface ScriptMatch {
  projectId: string
  title: string
  /** Share of the shorter script's word sequences found in the other one, 0–1. */
  score: number
  sameHadith: boolean
  updatedAt: number
}

export interface AssetMeta {
  words?: WordTiming[]
  estimatedTimings?: boolean
  voice?: string
  /** On a narration voice: where its punchlines sit, in seconds of the file (shared/punchline.ts). A narrator effect leaves these stretches as they are. */
  punchSpans?: { from: number; to: number }[]
  /** On a motion video: the sounds of its events, relative to the file. */
  motionSounds?: MotionSoundCue[]
  /** On a motion video: the latest independent critique (shared/critic.ts). */
  critique?: Critique
  /** On an audio file: which motion sound it is. */
  motionSound?: MotionSoundKind
  /** On music the app wrote itself: the recipe, so the same piece can be told apart from an imported file. */
  synthMusic?: { mood: string; seed: number }
  /** On a sound library file placed by hand: its kind, which decides whether it dips the music (shared/ducking.ts). */
  soundKind?: MotionSoundKind
  /** On an audio asset: the file path of the video this was taken from. A path survives a project copy, an asset id does not. */
  ownAudioOf?: string
  /** That video is an overlay video the user imported (not an AI video), so its sound needs a license note. */
  overlayAudio?: boolean
  /** On a motion sound: which file of the sound library it was copied from. */
  motionSoundSource?: string
  /** That file has left the library, so this copy no longer takes a turn. Kept in case the file returns. */
  motionSoundRetired?: boolean
  /** On imported music or a sound effect file: where the user got it and under which license (shared/audioLicense.ts). */
  license?: AudioLicense
  [key: string]: unknown
}

export interface AudioLicense {
  /** An id from AUDIO_LICENSES. */
  license: string
  /** Author, title or site, as it should be credited. */
  source: string
  url?: string
}

export interface Asset {
  id: string
  projectId: string
  clipId: string | null
  characterId: string | null
  kind: AssetKind
  provider: string | null
  model: string | null
  prompt: string | null
  remoteId: string | null
  remoteUrl: string | null
  localPath: string
  url: string
  durationMs: number | null
  width: number | null
  height: number | null
  meta: AssetMeta
  createdAt: number
}

/**
 * "narration" voices several scenes in one take and cuts it per scene. "clipper" is a Clipper project's long work; its
 * provider says which: "import" (download or copy, then transcribe), "transcribe", "render" or "upload".
 */
export type JobKind = 'story' | 'image' | 'sheet' | 'video' | 'tts' | 'narration' | 'align' | 'export' | 'clipper'
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled'

export interface Job {
  id: string
  projectId: string
  clipId: string | null
  characterId: string | null
  /**
   * The extra clip picture (ClipShot id) an image job draws; null for the clip's own picture. A Clipper render or
   * upload job keeps the id of its moment here.
   */
  shotId: string | null
  kind: JobKind
  provider: string
  status: JobStatus
  progress: number
  message: string | null
  error: string | null
  resultAssetId: string | null
  createdAt: number
  updatedAt: number
}

export interface ProjectBundle {
  project: Project
  characters: Character[]
  clips: Clip[]
  assets: Asset[]
  jobs: Job[]
}

export interface ProjectSummary {
  id: string
  title: string
  styleId: string
  status: ProjectStatus
  step: Step
  clipCount: number
  totalMs: number
  coverUrl: string | null
  updatedAt: number
}

/** What the renderer sends on save. Asset links are owned by the main process and never overwritten by a save. */
export interface ProjectSnapshot {
  project: Omit<Project, 'createdAt' | 'updatedAt' | 'coverAssetId'>
  characters: Omit<Character, 'sheetAssetId'>[]
  clips: Omit<Clip, 'imageAssetId' | 'videoAssetId' | 'audioAssetId' | 'shots'>[]
}

export interface NewProjectInput {
  affiliate?: AffiliateBrief
  /** Start a Motion kartun 3D project. */
  cartoon?: boolean
  openMotion?: boolean
  /** Start a Masak Anime project. */
  cooking?: boolean
  /** Start a Peta geografi project. */
  geo?: boolean
  /** Start a Roblox Story project: narration and captions over a gameplay recording. */
  gameplay?: boolean
  /** Start a Clipper project: a long video cut into vertical shorts. `synopsis` may hold the video's link. */
  clipper?: boolean
  /** Start a Hikmah hadis project on this hadith id (shared/hadith.ts). */
  hikmah?: string
  /** Visual look for that Hikmah project (HIKMAH_LOOKS id); unknown ids fall back to the default look. */
  hikmahLook?: string
  /** Start a motion graphics project with these settings. */
  explainer?: ExplainerSettings
  /** Temporary IDs returned by the product photo picker; converted to project assets on creation. */
  affiliatePhotoIds?: string[]
  synopsis?: string
  durationSec?: number
  language?: string
  aspectRatio?: AspectRatio
  styleId?: string
  ttsProvider?: TtsProvider
  /** Start from a channel preset: its voice, models, caption look and recurring characters come along. */
  presetId?: string
}

export interface AffiliateBrief {
  productName: string
  benefits: string
  audience: string
  cta: string
  presentation: 'both' | 'product' | 'talent'
  salesStyle?: 'problem-demo' | 'demo' | 'friendly' | 'detail'
  salesPrompt?: string
  productAssetIds?: string[]
  referenceVideoAssetId?: string
}

export interface ExplainerSettings {
  style: 'notebook' | 'diagram' | 'minimal' | 'cutout' | 'editorial' | 'blueprint' | 'pixel' | 'terminal' | 'woodcut' | 'watercolor' | 'glass' | 'flat' | 'journalism' | 'catalog' | 'stage' | 'hikmah'
  scenes?: 'auto' | 2 | 3
  referenceVideoAssetId?: string
}

export interface PickedProductPhoto {
  id: string
  name: string
  preview: string
}

/** The editor settings a channel keeps the same in every video (caption look and sound levels). */
export type PresetEditor = Pick<
  EditorSettings,
  'captionStyle' | 'captionPosition' | 'captionPlace' | 'captionSize' | 'captionScale' | 'captionFont' | 'captionColor' | 'captionHighlight' | 'captionBg' | 'musicVolumeDb' | 'musicFadeInMs' | 'musicFadeOutMs' | 'duckMusic' | 'duckAmbience' | 'voiceVolumeDb' | 'voiceFx' | 'voiceStyle' | 'voicePace' | 'punchVoice' | 'audioReference' | 'followLine'
>

/** A channel's look and voice, saved from a project and reused for new ones (stored in app settings). */
export interface ChannelPreset {
  id: string
  name: string
  createdAt: number
  durationSec: number
  language: string
  aspectRatio: AspectRatio
  styleId: string
  ttsProvider: TtsProvider
  ttsVoice: string
  imageModel: string
  videoModel: string
  editor: PresetEditor
  /** Recurring characters; a sheet is a copy in the preset's own folder, so deleting the project keeps it. */
  characters: { name: string; description: string; sheetFile: string | null }[]
}

export interface KeyStatus {
  provider: ApiProvider
  configured: boolean
  lastOk: boolean | null
  lastMessage: string | null
  checkedAt: number | null
  /** Masked key for display, e.g. "sk-or-v1…9f3c". Null when there is no readable key. */
  preview: string | null
  /** A key is stored but can no longer be decrypted and must be entered again. */
  unreadable: boolean
}

export interface KeyTestResult {
  ok: boolean
  message: string
}

export interface VoiceOption {
  id: string
  name: string
  description: string
  previewUrl?: string | null
}

export interface AppSettings {
  defaultTtsProvider: TtsProvider
  defaultLanguage: string
  exportFolder: string | null
  /** Which LLM writes stories and narration. */
  llmProvider: LlmProvider
  /** Chosen model per LLM provider, so switching providers keeps each choice. */
  llmModels: Record<LlmProvider, string>
  /** Base URL of an OpenAI-compatible endpoint, e.g. http://localhost:11434/v1 */
  customBaseUrl: string
  geminiTtsModel: string
  elevenModel: string
  /** Higgsfield models for new projects: the last ones picked in the Idea step. */
  imageModel: string
  videoModel: string
  imageProvider: ImageProvider
  /** Base URL of the OpenAI-compatible image endpoint, e.g. http://localhost:20128/v1 for 9router. */
  imageBaseUrl: string
  /** Model id on that endpoint, e.g. cx/gpt-image-2. */
  imageApiModel: string
  /** Who animates clip pictures: Higgsfield (API key) or Google Flow through a local browser backend. */
  videoProvider: VideoProvider
  /** gflow-cli video model: veo-fast, veo-lite, veo-quality or omni-flash. */
  gflowModel: string
  gflowImageModel: string
  /** gflow.exe when it is not found by itself; empty finds it. */
  gflowPath: string
  /** Audited bundled runtime, or the separately installed legacy CLI. */
  gflowBackend: 'flow-skill' | 'gflow-cli'
  /** Optional Python executable with the pinned Playwright dependencies. */
  gflowPython: string
  /** A named, dedicated Chrome profile; never a path to a personal browser profile. */
  gflowProfile: string
  gflowResolution: '360p' | '720p'
  /** Refuse a generation when Flow's visible quote exceeds this amount or cannot be read. */
  gflowMaxCredits: number
  /** Time captions against the real voice with Whisper after narration is made (when the model is present). */
  whisperAuto: boolean
  /** Channel presets (Home › new project). */
  channelPresets: ChannelPreset[]
  /** Saved Motion kartun 3D rosters (places and people), reused across projects from the Idea step. */
  cartoonRosters: CartoonRosterEntry[]
  /** Upload-Post: the profile (its "username") clips are posted from, and the networks ticked last time. */
  uploadPostUser: string
  uploadPostPlatforms: string[]
}

/** A named roster in the library. */
export interface CartoonRosterEntry extends CartoonRoster {
  id: string
  name: string
  savedAt: number
}

/** Local Google Flow backend, including an exclusive browser operation already in progress. */
export interface GflowStatus {
  state: 'missing' | 'signedOut' | 'ready' | 'busy'
  message: string
  path?: string
  credits?: number
  plan?: string | null
}

/** What one Higgsfield request would cost, from the API's estimate endpoint. */
export interface CreditEstimate {
  credits: number
  usd: number | null
}

/** The local Whisper model used to time caption words. */
export interface WhisperStatus {
  state: 'missing' | 'downloading' | 'verifying' | 'ready'
  received: number
  total: number
  error: string | null
}

/** Progress of a long request that is not a job (writing visuals in batches), so the button can show "20/55". */
export interface TaskProgress {
  projectId: string
  /** Batched script/visual plans and local thumbnail cutout progress. */
  task: 'script' | 'visuals' | 'pictures' | 'thumbnailCutout' | 'research' | 'videoReference' | 'animationPlan' | 'openMotionPlan' | 'cartoonRefine' | 'clipper'
  clipId?: string
  shotId?: string | null
  message?: string
  done: number
  total: number
}

/** The pictures' story planned for every clip with several pictures. */
export interface PicturesResult {
  bundle: ProjectBundle
  planned: number
  failed: number
  /** The first failure, to show when some clips could not be planned. */
  error: string | null
}

/** The Real-ESRGAN upscaler download: like Whisper's, plus unpacking the zip ("installing"). */
export interface UpscalerStatus {
  state: 'missing' | 'downloading' | 'verifying' | 'installing' | 'ready' | 'unsupported'
  platformLabel: string
  received: number
  total: number
  error: string | null
}

export interface ModelOption {
  id: string
  name: string
  description?: string
  contextLength?: number | null
  /** USD per 1M input / output tokens, when the provider publishes it. */
  priceIn?: number | null
  priceOut?: number | null
  /** Short labels the picker can filter on, e.g. "JSON", "Gratis", "Gambar". */
  tags: string[]
  /** Model family, e.g. "Kling", for a brand mark next to the name. */
  family?: string
  /** Higgsfield credits (and dollars) for one request; undefined while unknown, null when it cannot be estimated. */
  credits?: number | null
  usd?: number | null
  /** What the credits pay for, e.g. "10 dtk". */
  creditUnit?: string
}

export interface ModelList {
  models: ModelOption[]
  fetchedAt: number
}

export interface ExportOptions {
  fileName: string
  resolution: 720 | 1080 | 1440 | 2160
  fps: 30 | 60
  /** Probe GPU encoding for clips and the final MP4; older callers default to automatic detection. */
  hardwareEncoding?: boolean
  burnCaptions: boolean
  writeSrt: boolean
  normalizeAudio: boolean
  duckMusic: boolean
  /** Older callers leave it out and follow the project's setting. */
  duckAmbience?: boolean
  /** Sharpen clip pictures smaller than the output with Real-ESRGAN (when it is installed). */
  upscale: boolean
  /** Also write <name>-upload.txt next to the video: title, description with chapters, tags, AI disclosure. */
  uploadKit: boolean
  folder: string
}

export interface AnimationIdea {
  title: string
  reason: string
  /** The full brief sent to the animator: the story fields below written out, plus composition notes. */
  direction: string
  /** The tension the narration sets up (a question, contrast, problem or before/after); absent on older ideas. */
  conflict?: string
  storyline?: string
  mood?: string
  scenes?: AnimationIdeaScene[]
}

export interface AnimationIdeaScene {
  /** Seconds from the start of this section, taken from the narration cues. */
  at: number
  /** The spoken words that trigger the scene, quoted from the narration. */
  says: string
  show: string
}

export interface ClipPatchEvent {
  clipId: string
  patch: Partial<Clip>
}

export interface CharacterPatchEvent {
  characterId: string
  patch: Partial<Character>
}
