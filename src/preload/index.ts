import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { EVENTS, type StudioApi } from '../shared/api'

const call =
  <T>(channel: string) =>
  (...args: unknown[]): Promise<T> =>
    ipcRenderer.invoke(channel, ...args)

const listen =
  <T>(channel: string) =>
  (cb: (payload: T) => void): (() => void) => {
    const handler = (_e: IpcRendererEvent, payload: T): void => cb(payload)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }

const api: StudioApi = {
  openMotion: {
    draft: call('openMotion:draft'),
    plan: call('openMotion:plan'),
    save: call('openMotion:save'),
    render: call('openMotion:render'),
    models: call('openMotion:models'),
    pickModel: call('openMotion:pickModel'),
    removeModel: call('openMotion:removeModel'),
    modelData: call('openMotion:modelData')
  },
  affiliate: {
    pickPhotos: call('affiliate:pickPhotos'),
    importPhotos: call('affiliate:importPhotos'),
    usePhoto: call('affiliate:usePhoto'),
    pickReferenceVideo: call('affiliate:pickReferenceVideo'),
    analyzeReference: call('affiliate:analyzeReference'),
    cancelReference: call('affiliate:cancelReference'),
    applyReference: call('affiliate:applyReference'),
    saveReferenceGuide: call('affiliate:saveReferenceGuide')
  },
  projects: {
    list: call('projects:list'),
    create: call('projects:create'),
    get: call('projects:get'),
    hadithUsage: call('projects:hadithUsage'),
    save: call('projects:save'),
    remove: call('projects:remove'),
    duplicate: call('projects:duplicate')
  },
  gameplay: {
    pick: call('gameplay:pick'),
    suggestPictures: call('gameplay:suggestPictures'),
    suggestPunchlines: call('gameplay:suggestPunchlines')
  },
  clipper: {
    pickSource: call('clipper:pickSource'),
    importUrl: call('clipper:importUrl'),
    transcribe: call('clipper:transcribe'),
    transcript: call('clipper:transcript'),
    findMoments: call('clipper:findMoments'),
    translate: call('clipper:translate'),
    track: call('clipper:track'),
    sounds: call('clipper:sounds'),
    focusVoice: call('clipper:focusVoice'),
    suggestSounds: call('clipper:suggestSounds'),
    suggestZooms: call('clipper:suggestZooms'),
    loudness: call('clipper:loudness'),
    suggestLayout: call('clipper:suggestLayout'),
    render: call('clipper:render'),
    upload: call('clipper:upload'),
    reveal: call('clipper:reveal'),
    ytdlpStatus: call('clipper:ytdlpStatus'),
    installYtdlp: call('clipper:installYtdlp')
  },
  uploadPost: {
    profiles: call('uploadPost:profiles')
  },
  memes: {
    list: call('memes:list'),
    add: call('memes:add'),
    addAsset: call('memes:addAsset'),
    remove: call('memes:remove'),
    use: call('memes:use')
  },
  audioReference: {
    analyze: call('audioReference:analyze')
  },
  hadiths: {
    lookup: call('hadiths:lookup'),
    list: call('hadiths:list'),
    add: call('hadiths:add'),
    remove: call('hadiths:remove')
  },
  presets: {
    list: call('presets:list'),
    save: call('presets:save'),
    remove: call('presets:remove')
  },
  voiceFx: {
    prepare: call('voiceFx:prepare')
  },
  shorts: {
    suggest: call('shorts:suggest'),
    create: call('shorts:create')
  },
  story: {
    script: call('story:script'),
    visuals: call('story:visuals'),
    pictures: call('story:pictures'),
    allPictures: call('story:allPictures'),
    creativeVisual: call('story:creativeVisual'),
    creativeVideo: call('story:creativeVideo'),
    recommendVideos: call('story:recommendVideos'),
    animationIdeas: call('story:animationIdeas'),
    animationPlan: call('story:animationPlan'),
    cartoonPlan: call('story:cartoonPlan'),
    cartoonShotCamera: call('story:cartoonShotCamera'),
    exportCartoonRoster: call('story:exportCartoonRoster'),
    refineCartoon: call('story:refineCartoon'),
    editCartoon: call('story:editCartoon'),
    undoCartoonEdit: call('story:undoCartoonEdit'),
    importCartoonRoster: call('story:importCartoonRoster'),
    motionAdvice: call('story:motionAdvice'),
    musicPrompt: call('story:musicPrompt'),
    thumbnailIdeas: call('story:thumbnailIdeas'),
    hooks: call('story:hooks'),
    factCheck: call('story:factCheck'),
    similar: call('story:similar'),
    reviewStoryboard: call('story:reviewStoryboard'),
    research: call('story:research'),
    readSource: call('story:readSource'),
    geoIdeas: call('story:geoIdeas'),
    ideas: call('story:ideas'),
    suggestCartoonRoster: call('story:suggestCartoonRoster')
  },
  generate: {
    clipImage: call('generate:clipImage'),
    shotImage: call('generate:shotImage'),
    clipVideo: call('generate:clipVideo'),
    flowVideo: call('generate:flowVideo'),
    animation: call('generate:animation'),
    cartoon: call('generate:cartoon'),
    cookingVideos: call('generate:cookingVideos'),
    clipTts: call('generate:clipTts'),
    characterSheet: call('generate:characterSheet'),
    thumbnail: call('generate:thumbnail'),
    overlayImage: call('generate:overlayImage'),
    missingImages: call('generate:missingImages'),
    missingVideos: call('generate:missingVideos'),
    missingTts: call('generate:missingTts'),
    narration: call('generate:narration'),
    syncCaptions: call('generate:syncCaptions'),
    syncNarrationText: call('generate:syncNarrationText'),
    cancel: call('generate:cancel'),
    estimate: call('generate:estimate')
  },
  clips: {
    animationDraft: call('clips:animationDraft'),
    cartoonDraft: call('clips:cartoonDraft'),
    saveAnimationDraft: call('clips:saveAnimationDraft'),
    adaptAnimationDraft: call('clips:adaptAnimationDraft'),
    split: call('clips:split'),
    detachVoice: call('clips:detachVoice'),
    copyVisual: call('clips:copyVisual'),
    setShots: call('clips:setShots'),
    removeShotVideo: call('clips:removeShotVideo')
  },
  styleRefs: {
    list: call('styles:refs'),
    add: call('styles:addRefs'),
    remove: call('styles:removeRef')
  },
  flowKit: {
    exportKit: call('flow:exportKit'),
    pickVideos: call('flow:pickVideos'),
    importVideos: call('flow:importVideos')
  },
  assets: {
    removeVersion: call('assets:removeVersion'),
    setActive: call('assets:setActive'),
    setWords: call('assets:setWords'),
    pickMusic: call('assets:pickMusic'),
    synthMusic: call('assets:synthMusic'),
    pickSoundEffect: call('assets:pickSoundEffect'),
    prepareMotionSounds: call('assets:prepareMotionSounds'),
    critique: call('assets:critique'),
    setLicense: call('assets:setLicense'),
    analyzeVideoSounds: call('assets:analyzeVideoSounds'),
    pickImage: call('assets:pickImage'),
    pasteImage: call('assets:pasteImage'),
    pickOverlayVideo: call('assets:pickOverlayVideo'),
    pickCartoonReferences: call('assets:pickCartoonReferences'),
    importClip: call('assets:importClip'),
    dataUrl: call('assets:dataUrl'),
    saveAs: call('assets:saveAs'),
    importThumbnailBackground: call('assets:importThumbnailBackground'),
    removeBackground: call('assets:removeBackground'),
    saveThumbnail: call('assets:saveThumbnail')
  },
  settings: {
    get: call('settings:get'),
    set: call('settings:set'),
    keys: call('settings:keys'),
    setKey: call('settings:setKey'),
    setCustom: call('settings:setCustom'),
    setImageEndpoint: call('settings:setImageEndpoint'),
    clearKey: call('settings:clearKey'),
    testKey: call('settings:testKey'),
    voices: call('settings:voices')
  },
  models: {
    list: call('models:list')
  },
  exporter: {
    start: call('export:start'),
    defaultFolder: call('export:defaultFolder'),
    pickFolder: call('export:pickFolder'),
    reveal: call('export:reveal'),
    openUploadKit: call('export:openUploadKit'),
    openSources: call('export:openSources')
  },
  app: {
    openExternal: call('app:openExternal'),
    copyText: call('app:copyText'),
    version: call('app:version')
  },
  clipperSoundLibrary: {
    status: call('clipperSoundLibrary:status'),
    import: call('clipperSoundLibrary:import'),
    update: call('clipperSoundLibrary:update'),
    use: call('clipperSoundLibrary:use'),
    open: call('clipperSoundLibrary:open')
  },
  soundLibrary: {
    status: call('soundLibrary:status'),
    open: call('soundLibrary:open'),
    use: call('soundLibrary:use')
  },
  gflow: {
    install: call('gflow:install'),
    status: call('gflow:status'),
    login: call('gflow:login'),
    openFlow: call('gflow:openFlow')
  },
  whisper: {
    status: call('whisper:status'),
    download: call('whisper:download'),
    cancel: call('whisper:cancel'),
    remove: call('whisper:remove'),
    openFolder: call('whisper:openFolder')
  },
  upscaler: {
    status: call('upscaler:status'),
    download: call('upscaler:download'),
    cancel: call('upscaler:cancel'),
    remove: call('upscaler:remove'),
    openFolder: call('upscaler:openFolder')
  },
  on: {
    whisper: listen(EVENTS.whisper),
    upscaler: listen(EVENTS.upscaler),
    progress: listen(EVENTS.progress),
    job: listen(EVENTS.job),
    clip: listen(EVENTS.clip),
    character: listen(EVENTS.character),
    asset: listen(EVENTS.asset)
  }
}

if (process.isMainFrame) contextBridge.exposeInMainWorld('api', api)
